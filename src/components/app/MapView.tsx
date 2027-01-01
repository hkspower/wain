"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import LiveMap, { type LiveView } from "@/components/LiveMap";
import MapMarks, { nameSize, pressMarks } from "@/components/MapMarks";
import PlaceIcon from "@/components/PlaceIcon";
import SearchMap from "@/components/SearchMap";
import { IconPinSolid, IconStar } from "@/components/icons";
import ClosedPill from "@/components/ClosedPill";
import { IconLocate, IconNear, IconRoute } from "@/components/icons-rare";
import { at } from "@/lib/app-view";
import { directionsLink } from "@/lib/directions";
import { haptic } from "@/lib/haptics";
import type { MapFrame } from "@/lib/map-frame";
import { PIN_GROWN, layMarks, markAt, nameBox, type Mark, type Spot } from "@/lib/map-marks";
import { liveMapEnabled } from "@/lib/map-tiles";
import { PLACES_COUNT, PLACE_TINT, countAr, distanceAr, distanceKm, toArabicNumber } from "@/lib/place-kit";
import type { Place } from "@/lib/places";

/**
 * «الخريطة»: every place, or the ones asked for, on a map that fills the
 * screen, with their cards at its foot, or beside it on a computer and on a
 * phone held sideways.
 *
 * The cards and the pins are one selection: a pin brings its card forward, and
 * the card the row stops on brings its pin into view. Opening this view is the
 * visitor asking for the live map, which is the condition map-tiles.ts sets for
 * using those tiles at all.
 *
 * «موقعي» is asked for by its own button and by nothing else. The answer stays
 * in this module, in memory: it puts the visitor on the map, orders the cards
 * from the nearest, and is gone with the page, or in ten minutes. /privacy says
 * where it goes: nowhere.
 */

/** Kuwait City and Salmiya, where most of the guide is. All 52 places at once
 *  is a country of dots; a question is always shown whole. As narrow as its
 *  outermost places, so the smallest phones open a step closer. */
const TOWN = [47.92, 29.29, 48.096, 29.4] as const;
/** The same on a phone held sideways, whose map is 170px tall: the city and the
 *  coast to Salmiya. The whole town was a step further out, and the picked
 *  place's name covered fifteen others. */
const COAST = [47.92, 29.33, 48.096, 29.395] as const;

/** What stands on the map: the row of cards on a phone, their column on a
 *  computer, and a narrower one on a phone held sideways, where the row alone
 *  was two thirds of the map. */
const ROW_PX = 116;
const COLUMN_PX = 360;
const SIDE_PX = 304;
/** The buttons in the map's lower corner, and the room round them (LiveMap). */
const TOOLS_PX = { w: 64, h: 156 };
/** The column's width; 0 for the row. A window only 390 wide that a keyboard has
 *  made short keeps its row, hence the least width. */
const columnNow = () =>
  window.matchMedia("(min-width: 64rem)").matches
    ? COLUMN_PX
    : window.matchMedia("(min-width: 35rem) and (max-height: 30rem)").matches
      ? SIDE_PX
      : 0;

/** Further than this from every place, «nearest first» would be a joke. */
const FAR_KM = 120;

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The view that holds these places, or this box, as LiveMap reads one. */
function frameOf(places: Place[], box: readonly number[] | null): MapFrame {
  const lng = places.map((p) => p.lng);
  const lat = places.map((p) => p.lat);
  const [w, s, e, n] = box ?? [Math.min(...lng) - 0.012, Math.min(...lat) - 0.012, Math.max(...lng) + 0.012, Math.max(...lat) + 0.012];
  return { bbox: `${w},${s},${e},${n}` } as MapFrame;
}

interface Me {
  lat: number;
  lng: number;
  /** How sure the phone is, in metres. */
  within: number;
  /** When it said so. */
  at: number;
}
let lastMe: Me | null = null;
/** An installed app stays open for days, and «أنت هني» stayed where the button
 *  was once pressed. Older than this, it is forgotten. */
const FRESH_MS = 10 * 60_000;
const fresh = (me: Me | null) => (me && Date.now() - me.at < FRESH_MS ? me : null);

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
  const [me, setMe] = useState<Me | null>(() => fresh(lastMe));
  const [locating, setLocating] = useState(false);
  const [trouble, setTrouble] = useState("");
  const places = useMemo(
    () => (me ? [...asked].sort((a, b) => distanceKm(me, a) - distanceKm(me, b)) : asked),
    [asked, me]
  );

  const [column, setColumn] = useState(columnNow);
  useEffect(() => {
    const sync = () => setColumn(columnNow());
    addEventListener("resize", sync);
    return () => removeEventListener("resize", sync);
  }, []);
  const rail = useRef<HTMLUListElement>(null);
  // The row grows with the visitor's letters, and stood over the buttons and the
  // names that were laid out above 116px.
  const [row, setRow] = useState(ROW_PX);
  useLayoutEffect(() => {
    const el = rail.current;
    if (!el || column) return;
    const seen = new ResizeObserver(() => setRow(Math.max(ROW_PX, el.offsetHeight)));
    seen.observe(el);
    return () => seen.disconnect();
  }, [column]);
  const cover = useMemo(() => (column ? { right: column } : { bottom: row }), [column, row]);

  const view = useRef<LiveView | null>(null);
  const key = places.map((p) => p.slug).join(",");
  const opening = whole ? (column === SIDE_PX ? COAST : TOWN) : null;
  const frame = useMemo(() => (places.length ? frameOf(places, opening) : null), [places, opening]);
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

  // A new set of results starts at its first card, or at the one already meant,
  // and the map with it: it opens on the town, and coming back to it with a place
  // in الفحيحيل picked lit that card over a map the place was not on. So does a
  // phone turned round, which changes what of the map the cards leave.
  useEffect(() => {
    const p = places[now.current];
    if (!p) return;
    bring(p.slug, false);
    view.current?.show(p, false);
    // Only for a new set: `places` is a new array on every render above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, column]);

  // The row, stopped: the card in the middle of it is the one meant.
  useEffect(() => {
    const row = rail.current;
    if (!row || column) return;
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
  }, [places, onActive, column]);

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

  /** Which press is being answered, and whether the map has still to go there. */
  const press = useRef(0);
  const going = useRef(false);
  /** What «far from every place» is measured against, when the answer comes. */
  const list = useRef(asked);
  list.current = asked;

  const locate = () => {
    haptic("tap");
    setTrouble("");
    if (!navigator.geolocation) return setTrouble("جهازك ما يعطينا موقعك. دوّر باسم المنطقة، مثل «السالمية».");
    const n = ++press.current;
    const stop = (why = "") => {
      if (press.current !== n) return false;
      clearTimeout(limit);
      setLocating(false);
      setTrouble(why);
      return true;
    };
    const unknown = "ما قدرنا نعرف موقعك الحين. جرّب مرة ثانية.";
    // A browser whose question is waved away may never answer at all. The button
    // stops here, takes another press at any time, and a late answer still counts.
    const limit = setTimeout(() => stop(unknown), 20_000);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const here = { lat: coords.latitude, lng: coords.longitude, within: coords.accuracy, at: Date.now() };
        const far = list.current.length > 0 && !list.current.some((p) => distanceKm(here, p) < FAR_KM);
        if (!stop(far ? "أنت بعيد عن الأماكن اللي عندنا، فخلّينا الخريطة على الكويت." : "") || far) return;
        lastMe = here;
        going.current = true;
        setMe(here);
      },
      (e) => stop(e.code === 1 ? "ما عندنا إذن الموقع. افتحه من إعدادات المتصفح وجرّب مرة ثانية." : unknown),
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 }
    );
  };

  // In an effect and not in the answer: «the nearest» are of the list that is on
  // the screen by then, in its new order.
  useEffect(() => {
    if (!me || !going.current) return;
    going.current = false;
    const first = places.slice(0, 3);
    if (!first.length) return;
    onActive(first[0].slug);
    view.current?.fitTo([me, ...first], 15);
    requestAnimationFrame(() => bring(first[0].slug, false));
    // Once per answer: `places` is new on every render above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me]);

  // Left open and come back to.
  useEffect(() => {
    if (!me) return;
    const back = () => !document.hidden && setMe(fresh);
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [me]);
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
          <div
            data-map-frame=""
            {...pressMarks((x, y) => {
              const hit = meant(x, y);
              return hit ? places[hit.i].slug : null;
            })}
            className={`absolute inset-0 isolate overflow-hidden transition-opacity duration-150 ${settling ? "opacity-60" : ""}`}
          >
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
                  className={`grid size-11 place-items-center rounded-xl border shadow-sm transition ${me ? "border-coral-600 bg-coral-600 text-white hover:bg-coral-700" : "border-line bg-white text-ink-900 hover:bg-sand-100"}`}
                >
                  <IconLocate className={`size-6 ${locating ? "animate-spin motion-reduce:animate-none" : ""}`} />
                </button>
              }
            >
              {(pos, box, live) => {
                view.current = live;
                if (!pos) return null;
                const spots = places.map((p, i) => ({ ...pos[i], approx: !!p.coordsUnverified, name: nameSize(p.nameAr) }));
                const marks = layMarks(spots, current, PIN_GROWN);
                // Half a name, out from under the cards or the buttons, is worse
                // than none. The picked one's is never dropped: `show` makes room.
                const foot = box.h - (cover.bottom ?? 0);
                marks.forEach((m, i) => {
                  if (!m.name || i === current) return;
                  const n = nameBox(spots[i]);
                  const low = n.y + n.h;
                  m.name =
                    (column ? n.x + n.w < box.w - column : low < foot) &&
                    (low < foot - TOOLS_PX.h || (column ? n.x > TOOLS_PX.w : n.x + n.w < box.w - TOOLS_PX.w));
                });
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
          <div className="mx-auto max-w-xs rounded-3xl border border-line bg-white p-4 shadow-xs sm:p-5">
            <p className="font-semibold text-ink-900">ما فيه مكان على الخريطة لهالكلمة</p>
            <Link href={at.list} className="mt-3 inline-flex min-h-11 items-center rounded-full bg-coral-600 px-5 text-sm font-semibold text-white transition hover:bg-coral-700">
              شوف جواب شوق
            </Link>
          </div>
        </div>
      )}

      {trouble && (
        // Kept off the buttons, on whichever side they stand (LiveMap): it
        // covered the zoom buttons on a phone, and they took no tap under it.
        <p
          role="status"
          className="absolute z-30 mx-auto w-fit max-w-sm rounded-2xl bg-ink-900 px-4 py-2.5 text-center text-sm font-semibold text-white shadow-lg"
          style={{
            bottom: (cover.bottom ?? 0) + 8,
            left: column ? "calc(3.25rem + max(0.75rem, env(safe-area-inset-left)))" : 16,
            right: column ? column + 16 : "4rem",
          }}
        >
          {trouble}
        </p>
      )}

      {liveMapEnabled && (
        <ul
          ref={rail}
          role="list"
          aria-label={me ? "الأماكن على الخريطة، من الأقرب لك" : "الأماكن على الخريطة"}
          // Held sideways, a phone may have its notch on this side.
          style={column ? { width: `calc(${column}px + env(safe-area-inset-right))` } : undefined}
          className={`absolute z-20 flex gap-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
            column
              ? "inset-y-0 right-0 flex-col overflow-y-auto overscroll-y-contain p-3 pr-[max(0.75rem,env(safe-area-inset-right))]"
              : "inset-x-0 bottom-0 snap-x snap-mandatory overflow-x-auto overscroll-x-contain px-[calc(50%-min(9.5rem,50vw-36px))] pb-3 pt-2"
          }`}
        >
          {places.map((p, i) => (
            <Card key={p.slug} place={p} on={i === current} me={me} beside={column > 0} onPoint={column ? onActive : undefined} />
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

function Card({
  place: p,
  on,
  me,
  beside,
  onPoint,
}: {
  place: Place;
  on: boolean;
  me: Me | null;
  /** In the column beside the map, not in the row at its foot. */
  beside: boolean;
  onPoint?: (slug: string) => void;
}) {
  return (
    <li
      data-card={p.slug}
      onMouseEnter={onPoint && (() => onPoint(p.slug))}
      className={`relative flex h-23 shrink-0 items-center gap-2.5 rounded-2xl border bg-white p-2.5 shadow-md transition ${beside ? "w-full" : "w-[min(19rem,calc(100vw-72px))] snap-center"} ${on ? "border-coral-600 ring-2 ring-coral-200" : "border-line"}`}
    >
      {/* These two are in px: twice their size, with large letters, they left the
          name between them no room at all. */}
      <span aria-hidden="true" className={`grid size-[68px] shrink-0 place-items-center rounded-xl ${PLACE_TINT}`}>
        <PlaceIcon slug={p.slug} colour className="size-[48px]" />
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
          {me && (
            <span data-away="" className="flex items-center gap-0.5">
              <IconNear className="size-3.5" />
              {distanceAr(distanceKm(me, p), p.coordsUnverified)}
            </span>
          )}
          {me && !p.closed && p.rating !== undefined && <span aria-hidden="true" className="text-ink-400">·</span>}
          {/* Found by its name and nobody's outing: it says so, and is no way there. */}
          {p.closed ? (
            <ClosedPill />
          ) : (
            p.rating !== undefined && (
              <span role="img" aria-label={`التقييم ${toArabicNumber(p.rating)} من ٥`} className="flex items-center gap-0.5">
                <IconStar className="size-3 text-coral-600" />
                {toArabicNumber(p.rating)}
              </span>
            )
          )}
        </p>
      </div>
      {!p.closed && (
        <a
          href={directionsLink(p)}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`الاتجاهات إلى ${p.nameAr}`}
          className="relative z-10 grid size-[44px] shrink-0 place-items-center rounded-full bg-coral-600 text-white transition hover:bg-coral-700"
        >
          <IconRoute className="size-[20px]" />
        </a>
      )}
    </li>
  );
}
