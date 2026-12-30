"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import LiveMap, { type LiveView } from "@/components/LiveMap";
import MapMarks, { nameSize } from "@/components/MapMarks";
import PlaceIcon from "@/components/PlaceIcon";
import SearchMap from "@/components/SearchMap";
import { IconPinSolid, IconStar } from "@/components/icons";
import { IconLocate, IconRoute } from "@/components/icons-rare";
import { at } from "@/lib/app-view";
import { directionsLink } from "@/lib/directions";
import { haptic } from "@/lib/haptics";
import type { MapFrame } from "@/lib/map-frame";
import { PIN_GROWN, layMarks, markAt, type Mark, type Spot } from "@/lib/map-marks";
import { liveMapEnabled } from "@/lib/map-tiles";
import { PLACES_COUNT, PLACE_TINT, countAr, distanceAr, distanceKm, toArabicNumber } from "@/lib/place-kit";
import type { Place } from "@/lib/places";

/**
 * «الخريطة»: every place, or the ones asked for, on a map that fills the
 * screen, with their cards at its foot (beside it on a computer).
 *
 * The cards and the pins are one selection: a pin brings its card forward, and
 * the card the row stops on brings its pin into view. Opening this view is the
 * visitor asking for the live map, which is the condition map-tiles.ts sets for
 * using those tiles at all.
 *
 * «موقعي» is asked for by its own button and by nothing else. The answer stays
 * in this module, in memory: it puts the visitor on the map, orders the cards
 * from the nearest, and is gone with the page. /privacy says so.
 */

/** Kuwait City and Salmiya, where most of the guide is. All 52 places at once
 *  is a country of dots; a question is always shown whole. */
const TOWN = [47.905, 29.275, 48.105, 29.4] as const;

/** What stands on the map: the row of cards on a phone, their column on a computer. */
const ROW_PX = 116;
const COLUMN_PX = 360;

/** Further than this from every place, «nearest first» would be a joke. */
const FAR_KM = 120;

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const WIDE = "(min-width: 64rem)";

/** The view that holds these places, as LiveMap reads one. */
function frameOf(places: Place[], whole: boolean): MapFrame {
  const lng = places.map((p) => p.lng);
  const lat = places.map((p) => p.lat);
  const [w, s, e, n] = whole
    ? TOWN
    : [Math.min(...lng) - 0.012, Math.min(...lat) - 0.012, Math.max(...lng) + 0.012, Math.max(...lat) + 0.012];
  return { bbox: `${w},${s},${e},${n}` } as MapFrame;
}

interface Me {
  lat: number;
  lng: number;
  /** How sure the phone is, in metres. */
  within: number;
}
let lastMe: Me | null = null;

export default function MapView({
  places: asked,
  whole,
  settling,
  active,
  onActive,
}: {
  places: Place[];
  /** Nothing was asked and no category chosen. */
  whole: boolean;
  settling: boolean;
  active: string | null;
  onActive: (slug: string | null) => void;
}) {
  const [me, setMe] = useState<Me | null>(lastMe);
  const [locating, setLocating] = useState(false);
  const [trouble, setTrouble] = useState("");
  const places = useMemo(
    () => (me ? [...asked].sort((a, b) => distanceKm(me, a) - distanceKm(me, b)) : asked),
    [asked, me]
  );

  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  useEffect(() => {
    const mq = window.matchMedia(WIDE);
    const sync = () => setWide(mq.matches);
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  const cover = useMemo(() => (wide ? { right: COLUMN_PX } : { bottom: ROW_PX }), [wide]);

  const rail = useRef<HTMLUListElement>(null);
  const view = useRef<LiveView | null>(null);
  const key = places.map((p) => p.slug).join(",");
  const frame = useMemo(() => (places.length ? frameOf(places, whole) : null), [places, whole]);
  // Something is always picked, or nothing would say that the card in front and
  // the big pin are the same place.
  const current = Math.max(0, places.findIndex((p) => p.slug === active));
  const now = useRef(current);
  now.current = current;

  /** Scrolls this view made itself, which must not be read as a swipe. */
  const mine = useRef(0);
  const cardOf = (slug: string) => rail.current?.querySelector<HTMLElement>(`[data-card="${slug}"]`);
  const bring = useCallback((slug: string, glide = true) => {
    const card = cardOf(slug);
    if (!card) return;
    mine.current = performance.now() + (glide ? 700 : 200);
    card.scrollIntoView({ inline: "center", block: "nearest", behavior: glide && !calm() ? "smooth" : "auto" });
  }, []);

  // A new set of results starts at its first card, or at the one already meant.
  useEffect(() => {
    const p = places[now.current];
    if (p) bring(p.slug, false);
    // Only for a new set: `places` is a new array on every render above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // The row, stopped: the card in the middle of it is the one meant.
  useEffect(() => {
    const row = rail.current;
    if (!row || wide) return;
    let t: ReturnType<typeof setTimeout>;
    const onScroll = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        if (performance.now() < mine.current) return;
        const r = row.getBoundingClientRect();
        const mid = r.left + r.width / 2;
        let best: { slug: string; d: number } | null = null;
        for (const card of row.querySelectorAll<HTMLElement>("[data-card]")) {
          const c = card.getBoundingClientRect();
          const d = Math.abs(c.left + c.width / 2 - mid);
          if (!best || d < best.d) best = { slug: card.dataset.card!, d };
        }
        const p = best && places.find((x) => x.slug === best!.slug);
        if (!p) return;
        onActive(p.slug);
        view.current?.show(p);
      }, 140);
    };
    row.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(t);
      row.removeEventListener("scroll", onScroll);
    };
  }, [places, onActive, wide]);

  /* ── a finger on the map ──────────────────────────────────────────────── */

  const drawn = useRef<{ spots: Spot[]; marks: Mark[] }>({ spots: [], marks: [] });
  const meant = (x: number, y: number) => markAt(drawn.current.spots, drawn.current.marks, x, y, now.current, PIN_GROWN);
  const onTap = (x: number, y: number, live: LiveView) => {
    const hit = meant(x, y);
    if (!hit) return;
    // Three dots under one finger are not a choice. Closer, they are.
    if (hit.crowd.length > 2 && (live.zoom ?? 0) < 16) return live.fitTo(hit.crowd.map((i) => places[i]));
    const p = places[hit.i];
    // The second tap opens, as on every map; a mouse has pointed already.
    if (hit.i === now.current || window.matchMedia("(hover: hover)").matches) return cardOf(p.slug)?.querySelector("a")?.click();
    haptic("tap");
    onActive(p.slug);
    bring(p.slug);
  };
  const onHover = (p: { x: number; y: number } | null) => {
    const hit = p && meant(p.x, p.y);
    if (hit && hit.i !== now.current) onActive(places[hit.i].slug);
    return !!hit;
  };

  /* ── «موقعي» ──────────────────────────────────────────────────────────── */

  const near = useCallback((from: Me, all: Place[]) => {
    const first = [...all].sort((a, b) => distanceKm(from, a) - distanceKm(from, b)).slice(0, 3);
    if (!first.length) return;
    onActive(first[0].slug);
    view.current?.fitTo([from, ...first], 15);
    requestAnimationFrame(() => bring(first[0].slug, false));
  }, [onActive, bring]);

  const locate = () => {
    if (locating) return;
    haptic("tap");
    setTrouble("");
    const fail = (why: string) => {
      setLocating(false);
      setTrouble(why);
    };
    if (!navigator.geolocation) return fail("جهازك ما يعطينا موقعك.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const here = { lat: coords.latitude, lng: coords.longitude, within: coords.accuracy };
        if (!asked.some((p) => distanceKm(here, p) < FAR_KM)) return fail("أنت بعيد عن الأماكن اللي عندنا، فخلّينا الخريطة على الكويت.");
        setLocating(false);
        lastMe = here;
        setMe(here);
        near(here, asked);
      },
      (e) =>
        fail(
          e.code === 1
            ? "ما عندنا إذن الموقع. افتحه من إعدادات المتصفح وجرّب مرة ثانية."
            : "ما قدرنا نعرف موقعك الحين. جرّب مرة ثانية."
        ),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 }
    );
  };
  useEffect(() => {
    if (!trouble) return;
    const t = setTimeout(() => setTrouble(""), 7000);
    return () => clearTimeout(t);
  }, [trouble]);

  const label = `خريطة ${countAr(places.length, PLACES_COUNT)}`;

  return (
    <section data-map-view="" aria-label={label} className="fixed inset-x-0 bottom-(--tabbar) top-(--app-top) z-10 bg-sand-100">
      {!liveMapEnabled && places.length > 0 ? (
        // A build with no tiles of its own keeps the still map.
        <div className="mx-auto max-w-3xl gutter py-3">
          <SearchMap places={places} active={active} onActive={onActive} tall />
        </div>
      ) : (
        frame && (
          <div data-map-frame="" className={`absolute inset-0 isolate overflow-hidden transition-opacity duration-150 ${settling ? "opacity-60" : ""}`}>
            <LiveMap
              whole
              cover={cover}
              frame={frame}
              points={me ? [...places, me] : places}
              ariaLabel={`${label}، تقدر تحركها`}
              onTap={onTap}
              onHover={onHover}
              focus={places[current]}
              tools={
                <button
                  type="button"
                  onClick={locate}
                  aria-label="موقعي: رتّب الأماكن من الأقرب لي"
                  aria-busy={locating}
                  className={`grid size-11 place-items-center rounded-xl border shadow-sm transition ${me ? "border-ink-900 bg-ink-900 text-white hover:bg-ink-700" : "border-line bg-white text-ink-900 hover:bg-sand-100"}`}
                >
                  <IconLocate className={`size-6 ${locating ? "animate-spin motion-reduce:animate-none" : ""}`} />
                </button>
              }
            >
              {(pos, _box, live) => {
                view.current = live;
                if (!pos) return null;
                const spots = places.map((p, i) => ({ ...pos[i], approx: !!p.coordsUnverified, name: nameSize(p.nameAr) }));
                const marks = layMarks(spots, current, PIN_GROWN);
                drawn.current = { spots, marks };
                const here = me && pos[places.length];
                return (
                  <>
                    {here && <Here x={here.x} y={here.y} me={me} zoom={live.zoom ?? 0} />}
                    <MapMarks places={places} spots={spots} marks={marks} active={current} />
                  </>
                );
              }}
            </LiveMap>
          </div>
        )
      )}

      {places.length === 0 && !settling && (
        <div className="absolute inset-x-0 top-1/3 z-20 px-4 text-center">
          <div className="mx-auto max-w-xs rounded-3xl border border-line bg-white p-5 shadow-xs">
            <p className="font-semibold text-ink-900">ما فيه مكان على الخريطة لهالكلمة</p>
            <Link href={at.list} className="mt-3 inline-flex min-h-11 items-center rounded-full bg-ink-900 px-5 text-sm font-semibold text-white transition hover:bg-ink-700">
              شوف جواب شوق
            </Link>
          </div>
        </div>
      )}

      {trouble && (
        <p role="status" className="absolute inset-x-4 z-30 mx-auto w-fit max-w-sm rounded-2xl bg-ink-900 px-4 py-2.5 text-center text-sm font-semibold text-white shadow-lg" style={{ bottom: (cover.bottom ?? 0) + 8 }}>
          {trouble}
        </p>
      )}

      {liveMapEnabled && (
        <ul
          ref={rail}
          role="list"
          aria-label={me ? "الأماكن على الخريطة، من الأقرب لك" : "الأماكن على الخريطة"}
          className="absolute inset-x-0 bottom-0 z-20 flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain px-[calc(50%-min(9.5rem,50vw-2.25rem))] pb-3 pt-2 [scrollbar-width:none] lg:inset-x-auto lg:inset-y-0 lg:right-0 lg:w-90 lg:snap-none lg:flex-col lg:overflow-y-auto lg:p-3 [&::-webkit-scrollbar]:hidden"
        >
          {places.map((p, i) => (
            <Card key={p.slug} place={p} on={i === current} me={me} onPoint={wide ? onActive : undefined} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** The visitor, and the ring they may be anywhere in. */
function Here({ x, y, me, zoom }: { x: number; y: number; me: Me; zoom: number }) {
  // A tile is 256px of a world 156,543 metres to the pixel at step 0.
  const r = me.within / ((156_543 * Math.cos((me.lat * Math.PI) / 180)) / 2 ** zoom);
  return (
    <span data-here="" role="img" aria-label="أنت هني" className="absolute" style={{ left: x, top: y, zIndex: 0 }}>
      {r > 14 && <span className="absolute rounded-full border border-sea-600/40 bg-sea-500/15" style={{ width: r * 2, height: r * 2, left: -r, top: -r }} />}
      <span className="absolute -left-2.5 -top-2.5 size-5 rounded-full border-[3px] border-white bg-sea-600 shadow-md" />
    </span>
  );
}

function Card({ place: p, on, me, onPoint }: { place: Place; on: boolean; me: Me | null; onPoint?: (slug: string) => void }) {
  return (
    <li
      data-card={p.slug}
      onMouseEnter={onPoint && (() => onPoint(p.slug))}
      className={`relative flex h-23 w-[min(19rem,calc(100vw-4.5rem))] shrink-0 snap-center items-center gap-2.5 rounded-2xl border bg-white p-2.5 shadow-md transition lg:w-full ${on ? "border-ink-900 ring-2 ring-sun-300" : "border-line"}`}
    >
      <span aria-hidden="true" className={`grid size-17 shrink-0 place-items-center rounded-xl ${PLACE_TINT}`}>
        <PlaceIcon slug={p.slug} colour className="size-12" />
      </span>
      <div className="min-w-0 flex-1">
        {/* The link's box is the whole card; the directions stand over it. */}
        <Link href={`/places/${p.slug}/`} prefetch={false} aria-current={on ? "true" : undefined} className="after:absolute after:inset-0 after:rounded-2xl">
          <h3 className="truncate font-display text-base font-semibold text-ink-900">{p.nameAr}</h3>
        </Link>
        <p className="mt-0.5 flex items-center gap-1 text-xs text-ink-600">
          <IconPinSolid className="size-3 shrink-0 text-coral-600" />
          <span className="truncate">{p.areaAr}</span>
        </p>
        <p className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-ink-800">
          {me && <span data-away="">{distanceAr(distanceKm(me, p), p.coordsUnverified)}</span>}
          {me && p.rating !== undefined && <span aria-hidden="true" className="text-ink-400">·</span>}
          {p.rating !== undefined && (
            <span role="img" aria-label={`التقييم ${toArabicNumber(p.rating)} من ٥`} className="flex items-center gap-0.5">
              <IconStar className="size-3 text-sun-500" />
              {toArabicNumber(p.rating)}
            </span>
          )}
        </p>
      </div>
      <a
        href={directionsLink(p)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`الاتجاهات إلى ${p.nameAr}`}
        className="relative z-10 grid size-11 shrink-0 place-items-center rounded-full bg-ink-900 text-white transition hover:bg-ink-700"
      >
        <IconRoute className="size-5" />
      </a>
    </li>
  );
}
