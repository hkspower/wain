"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import MapMarks, { nameSize, pressMarks } from "@/components/MapMarks";
import MapPin from "@/components/MapPin";
import { PIN_EDGE_PX, PIN_PX, layMarks, markAt, pinHeadroom, pinSide, type Mark, type Spot } from "@/lib/map-marks";
import { IconMap, IconPinSolid } from "@/components/icons";
import { at as address } from "@/lib/app-view";
import { liveMapEnabled } from "@/lib/map-tiles";
import { PLACES_COUNT, countAr, toArabicDigits } from "@/lib/place-kit";
import type { Place } from "@/lib/places";
import {
  calloutSide,
  embedUrl,
  fitFrame,
  pinShiftCap,
  project,
  spreadPins,
} from "@/lib/map-frame";
import { useFrameWidth } from "@/lib/useFrameWidth";
import { useLiveMap } from "@/lib/useLiveMap";

/**
 * Where the places of a list actually are: the whole guide's, a category's, an
 * answer's, or a shortlist's (/pick).
 *
 * The site is called وين — "where" — and search answered it with a list only.
 * This puts them on a map, and the two stay in step: pointing at a pin
 * highlights its row, and pointing at a row highlights its pin.
 *
 * The frame takes its shape from the results rather than the results being
 * squeezed into a fixed one. Kuwait's places run wide and shallow, so a fixed
 * 3:2 frame left the pins occupying as little as 4% of it. See lib/map-frame
 * for the fitting, and for why the frame's aspect must match the bbox exactly.
 *
 * The basemap is deliberately non-interactive: the embed would pan under the
 * overlay and desync every pin, and each pin is already a link. `LiveMap` is the
 * one that moves: Leaflet takes the view and the pins are re-projected as it
 * does. It costs 42.4K, so it is fetched only when somebody taps to move the
 * map, and this static frame remains what everyone else gets.
 *
 * «افتح الخريطة الكبيرة» is the app's own «الخريطة», with the same places. It
 * was openstreetmap.org until 23 December, on the middle of this frame: another
 * site, with none of our places and a marker where there is no place.
 */

/** Frame width below which a wide frame has too little height left to read. */
const PHONE_FRAME_PX = 520;
/** Hovering tells this visitor nothing, so a tap has to (MapPin). */
const finger = () => window.matchMedia("(hover: none)").matches;

/**
 * What a tall frame shares the screen with before anything scrolls: the app's
 * two rows at the top, the map's own header row and a margin below. The frame
 * starts at 158px on a computer since the list, the search and the map became
 * one screen (23 December); at the old page's 120 it ran 38px off a 720 screen.
 */
const TALL_CHROME_PX = 174;
/** The narrowest shape a frame filling its column is drawn: 432px wide it is
 *  960px tall, more than a 1080 screen has room for. A phone's tall frame and
 *  MapView's still one stop at 0.7. */
const FILL_NARROWEST = 0.45;


export default function SearchMap({
  places,
  active = null,
  onActive,
  compact = false,
  tall = false,
  fill = false,
  maxHeight,
  onCollapse,
}: {
  places: Place[];
  /** /search: a frame taller than it is wide (aspect 0.7–1.0 instead of 1.7–2.4).
   *  Kuwait's places run wide and shallow, so the fitted frame is a letterbox
   *  by default — 245px high in a desktop column that is empty below it, 218px
   *  on a phone. The bbox simply takes more land north and south; every pin is
   *  still projected from the same frame, so nothing about the fitting changes. */
  tall?: boolean;
  /** With `tall`: as tall as the screen has room for, whatever the results' own
   *  shape — the computer's map column, which had a third of a 800px window
   *  empty under it. Down to FILL_NARROWEST. */
  fill?: boolean;
  /** Draws «إخفاء» in the header. The phone's /search opens this map from a
   *  bar under the result count and gives the visitor the same way back. */
  onCollapse?: () => void;
  /** سالم's chat: a short map under each reply rather than a column of its
   *  own. Wider frames (so shorter), and no margin under the section — the
   *  card it sits in already has one. */
  compact?: boolean;
  /** The most height the frame may take, in px (0: no cap) — a function, so
   *  it is asked at each fit rather than fixed when the caller last rendered.
   *  Its own code stays with the one caller that needs it, off /search. */
  maxHeight?: () => number;
  /** Highlighted slug, shared with the result list so the two stay in step. */
  active?: string | null;
  onActive?: (slug: string | null) => void;
}) {
  // The basemap is a cross-origin iframe: with no network it paints the
  // browser's own error page inside our frame. Offline the pins and the ground
  // still answer the question, so only mount it when there is a network.
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync();
    addEventListener("online", sync);
    addEventListener("offline", sync);
    return () => {
      removeEventListener("online", sync);
      removeEventListener("offline", sync);
    };
  }, []);

  // A pin is a fixed 32px, so how much of the frame it covers depends on how
  // wide the frame actually is — 4% on a desktop column, 9% on a phone.
  // Measure it, or the spreading under-corrects on small screens. The width is
  // measured rather than assumed: see useFrameWidth for the two basemap loads
  // and the layout shift that assuming it cost on every phone visit.
  const [frameRef, frameW] = useFrameWidth<HTMLDivElement>();
  // One heading id per map in سالم's chat, which draws one under every reply:
  // a shared id would label each with the first one's count. /search keeps its
  // fixed id — it has one map, and its suites find it by that name.
  const uid = useId();
  const headingId = compact ? `map-${uid.replace(/:/g, "")}` : "search-map-heading";
  const live = useLiveMap();

  /**
   * The places of a crowd the visitor pressed: the static frame refits to
   * just them, which is the static map's way of zooming — a new view from
   * the same embed, no 42K of Leaflet. Cleared when the results change.
   */
  const [focus, setFocus] = useState<string[] | null>(null);
  const resultsKey = places.map((p) => p.slug).join(",");
  useEffect(() => setFocus(null), [resultsKey]);
  const framed = useMemo(
    () => (focus ? places.filter((p) => focus.includes(p.slug)) : places),
    [places, focus]
  );

  // سالم's chat map was 2.1:1 on a phone — about 175px, a strip with a handful
  // of pins in it. 1.6:1 is the place page's own phone shape. The default —
  // /pick's — was 1.7:1, a 230px strip under three cards; 1.25:1 (~295px) is
  // what the place page moved to on 7 October.
  const maxAspect = tall
    ? 1.0
    : compact
      ? frameW < PHONE_FRAME_PX ? 1.6 : 2.2
      : frameW < PHONE_FRAME_PX ? 1.25 : 2.4;
  // A tall frame never outgrows the screen. With many results the desktop's
  // sticky map grew to 686px, taller than a 1280×720 laptop's window, so its
  // bottom — and whatever pins were there — sat under the fold of a column
  // that cannot scroll. The frame's shape is the bbox's, so the cap is an
  // aspect, not a CSS height: no wider ratio than the room allows.
  // Read in render: a frame is only fitted once it has been measured, which is
  // after mount, and a change of width re-measures it anyway. A filled one must
  // hear the height too: a window made shorter, and not narrower, left the frame
  // as tall as before, its foot under the screen of a column that cannot scroll.
  const [, setResized] = useState(0);
  useEffect(() => {
    if (!fill) return;
    const bump = () => setResized((n) => n + 1);
    addEventListener("resize", bump);
    return () => removeEventListener("resize", bump);
  }, [fill]);
  const roomH = tall && typeof window !== "undefined" ? window.innerHeight - TALL_CHROME_PX : 0;
  // سالم's chat on a phone held sideways: no taller than its window, the
  // same way (SalemChat's `sidewaysRoom`). Asked here, at each fit, because
  // this is what re-renders when the phone turns — its width changes.
  const capH = maxHeight?.() ?? 0;
  const minAspect = tall
    ? Math.max(fill ? FILL_NARROWEST : 0.7, roomH > 0 && frameW > 0 ? frameW / roomH : 0)
    : Math.max(1.2, capH > 0 && frameW > 0 ? frameW / capH : 0);
  // Filling, the room decides the shape and the results only the view.
  const maxAspectFit = fill ? minAspect : Math.max(maxAspect, minAspect);
  const f = useMemo(
    () =>
      framed.length && frameW > 0
        ? // The pins stand above their coordinates, so the frame has to leave
          // them somewhere to stand — otherwise the northernmost result, which
          // the search just decided was worth showing, is drawn with its head
          // cut off by the frame's own border.
          fitFrame(framed, {
            minAspect, maxAspect: maxAspectFit, headroom: pinHeadroom(PIN_PX), frameW,
            // Room at the sides and under the lowest tip too, in pixels.
            side: pinSide(PIN_PX) + PIN_EDGE_PX,
            // An approximate place is a round head CENTRED on its point, so
            // half of it hangs below the coordinate; the foot covers that too.
            foot: PIN_PX / 2 + PIN_EDGE_PX,
          })
        : null,
    [framed, minAspect, maxAspectFit, frameW]
  );
  const pins = useMemo(() => {
    if (!f) return [];
    const at = places.map((p) => project(f, p));
    // Only once zoomed into a crowd: on the wide view, places closer than a
    // pin are dots instead, and the nudge — capped at 60m on the ground —
    // moved them half a pixel on a country-wide frame while costing O(n²).
    if (!focus) return at;
    const size = PIN_PX / frameW;
    // Bound the anti-overlap nudge on the ground too. A result set spanning
    // the whole country makes one pin width worth kilometres, and a pin that
    // far from its place is worse than one that overlaps its neighbour.
    return spreadPins(at, size, f.aspect, pinShiftCap(f, size));
  }, [places, f, frameW, focus]);

  /** What was drawn last, and where: what a finger on the map is read against. */
  const drawn = useRef<{ spots: Spot[]; marks: Mark[]; on: number }>({ spots: [], marks: [], on: -1 });

  if (places.length === 0) return null;

  /**
   * The places, drawn the same whichever map is underneath them.
   *
   * Pins are links here (MapPin), with their callout, because this map stands
   * in a page: a finger on one points at it and the next opens it. A dot is too
   * small to be one, so the frame, or Leaflet, says where the finger landed and
   * `pressed` below reads it.
   */
  const draw = (at: { x: number; y: number }[], w: number, h: number) => {
    const on = places.findIndex((p) => p.slug === active);
    const spots: Spot[] = places.map((p, i) => ({
      ...at[i],
      approx: !!p.coordsUnverified,
      // The one being pointed at says its name in its callout.
      name: i === on ? undefined : nameSize(p.nameAr),
    }));
    const marks = layMarks(spots, on, 1, { w, h });
    drawn.current = { spots, marks, on };
    return (
      <MapMarks
        places={places}
        spots={spots}
        marks={marks}
        active={on}
        grown={1}
        pin={(p, s) => {
          // The frame clips its overflow, so a callout centred on a pin near an
          // edge would lose the half with the name on it.
          const side = calloutSide(s.x, s.y, w);
          return (
            <MapPin
              place={p}
              active={active === p.slug}
              onActive={(slug) => onActive?.(slug)}
              size={PIN_PX}
              align={side.align}
              below={side.below}
              // Written out: with neither side given, a right-to-left page hangs
              // the pin by its right edge, a whole head west of its place.
              // On a touch screen the frame reads every finger (`pressed`): a
              // phone's browser pulls a tap onto the nearest link, so a dot ten
              // pixels from the picked pin opened that pin's place.
              style={{ left: 0, top: 0, pointerEvents: finger() ? "none" : "auto" }}
            />
          );
        }}
      />
    );
  };
  const meant = (x: number, y: number) => markAt(drawn.current.spots, drawn.current.marks, x, y, drawn.current.on);
  /** A tap or a click that no pin took. `closer` brings a crowd nearer. */
  const pressed = (x: number, y: number, closer: ((crowd: Place[]) => void) | null) => {
    const hit = meant(x, y);
    if (!hit) return;
    if (closer && hit.crowd.length > 2) return closer(hit.crowd.map((i) => places[i]));
    const p = places[hit.i];
    // The second tap opens, as on every map; a mouse has pointed at it already.
    const pin = (p.slug === active || !finger()) && frameRef.current?.querySelector<HTMLElement>(`[data-slug="${p.slug}"] a`);
    if (pin) pin.click();
    else onActive?.(p.slug);
  };
  const pointed = (at: { x: number; y: number } | null) => {
    const hit = at && meant(at.x, at.y);
    const slug = hit ? places[hit.i].slug : null;
    if (slug !== active) onActive?.(slug);
    return !!hit;
  };

  return (
    <section className={compact ? "" : "mb-4"} aria-labelledby={headingId}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2
          id={headingId}
          className="flex shrink-0 items-center gap-2 whitespace-nowrap text-sm font-semibold text-ink-700"
        >
          <IconMap className="size-4 text-ink-900" />
          {toArabicDigits(places.length)} على الخريطة
        </h2>
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
          {/* Offered only while there is a frame to hand over, a network to
              fetch tiles on, and tiles configured at all. Not offered once
              the live map is up: it would be a button that does nothing, and
              the map itself is then the evidence that it worked. */}
          {onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              className="flex min-h-tap items-center rounded-full border border-line-control bg-white px-3 py-1 text-xs font-semibold text-ink-700 transition hover:border-ink-900 hover:text-ink-900"
            >
              سكّرها
            </button>
          )}
          {focus && (
            <button
              type="button"
              onClick={() => setFocus(null)}
              className="flex min-h-tap items-center rounded-full border border-line-control bg-white px-3 py-1 text-xs font-semibold text-ink-700 transition hover:border-ink-900 hover:text-ink-900"
            >
              شوف الكل
            </button>
          )}
          {f && online && live.available && !live.live && (
            <button
              type="button"
              onClick={live.enable}
              // The approach pays for the tap — see useLiveMap's `warm`. Four
              // events because no one of them covers both kinds of visitor:
              // a pointer arrives seconds early on a desktop and never fires
              // on a phone, where `touchstart` is the 100–300ms of warning a
              // finger gives. `focus` is the keyboard's version of the same.
              onMouseEnter={live.warm}
              onFocus={live.warm}
              onTouchStart={live.warm}
              onPointerDown={live.warm}
              disabled={live.loading}
              className="flex min-h-tap items-center gap-1.5 rounded-full border border-line-control bg-white px-3 py-1 text-xs font-semibold text-ink-700 transition hover:border-ink-900 hover:text-ink-900 disabled:opacity-60"
            >
              <IconMap className="size-3.5" />
              {live.loading ? "لحظة…" : "حرّك الخريطة"}
            </button>
          )}
          {/* Only on the app's own list: a shortlist (/pick) is not on that map.
              And only where that map is more than this one. */}
          {f && tall && liveMapEnabled && (
            <Link href={address.map} className="flex min-h-tap items-center rounded-full border border-line-control bg-white px-3 py-1 text-xs font-semibold text-ink-700 transition hover:border-ink-900 hover:text-ink-900">
              كبّر الخريطة
            </Link>
          )}
        </div>
      </div>

      {/* Said out loud rather than left as a control that stopped responding.
          The static map below is still the answer to «where are these», so
          this is a missing upgrade, not a broken page. */}
      {live.failed && (
        <p className="mb-3 text-xs text-ink-500">
          الخريطة المتحركة ما فتحت. اللي تحت ثابتة، بس أماكنها صح.
        </p>
      )}

      <div
        ref={frameRef}
        data-map-frame=""
        // The shape comes from the results, so it has to be inline. It must
        // stay exactly the aspect the bbox was grown to, or every pin shifts.
        // Until the box has been measured there is no bbox and nothing is put
        // inside it — that measurement happens in a layout effect, so this
        // state is never painted.
        style={f ? { aspectRatio: String(f.aspect) } : undefined}
        {...pressMarks((x, y) => {
          const hit = meant(x, y);
          return hit ? places[hit.i].slug : null;
        })}
        {...(!live.live && {
          onClick: (e) => {
            if ((e.target as Element).closest("a, button")) return;
            const r = e.currentTarget.getBoundingClientRect();
            pressed(e.clientX - r.left, e.clientY - r.top, focus ? null : (crowd) => setFocus(crowd.map((p) => p.slug)));
          },
          onMouseMove: (e) => {
            if ((e.target as Element).closest("a, button") || finger()) return;
            const r = e.currentTarget.getBoundingClientRect();
            e.currentTarget.style.cursor = pointed({ x: e.clientX - r.left, y: e.clientY - r.top }) ? "pointer" : "";
          },
          onMouseLeave: () => !finger() && pointed(null),
        })}
        className="relative isolate w-full overflow-hidden rounded-3xl border border-line bg-sand-100 shadow-xs"
      >
        {/* Ground for before the box is measured. Offline the pins carry the
            answer on their own, and this one stood among them as another. */}
        {!f && (
          <span aria-hidden="true" className="absolute inset-0 grid place-items-center text-sand-700">
            <IconPinSolid className="size-8" />
          </span>
        )}

        {live.live && live.LiveMap && f ? (
          <live.LiveMap
            frame={f}
            points={places}
            // countAr: a bare «مكان» after the digits is wrong for 3–10, and a
            // screen reader is the one visitor who hears the whole phrase.
            ariaLabel={`خريطة ${countAr(places.length, PLACES_COUNT)}، تقدر تحركها`}
            // At street level every dot is as far apart as it will get.
            onTap={(x, y, view) => pressed(x, y, (view.zoom ?? 0) < 16 ? (crowd) => view.fitTo(crowd) : null)}
            onHover={pointed}
          >
            {(at, box) => at && draw(at, box.w, box.h)}
          </live.LiveMap>
        ) : (
          <>
            {online && f && (
              <iframe
                // A new frame for a new area. The same one sent elsewhere is a step
                // in the browser's history: Back then moved the streets under the
                // pins and nothing else, and the app's own Back did too.
                key={embedUrl(f)}
                src={embedUrl(f)}
                title="خريطة الأماكن"
                loading="lazy"
                tabIndex={-1}
                aria-hidden="true"
                // Third-party frame. allow-scripts is what the map needs to draw;
                // withholding allow-same-origin, allow-popups, allow-forms and
                // allow-top-navigation means it cannot reach its own cookies,
                // open windows, or navigate the page out from under the visitor.
                sandbox="allow-scripts"
                referrerPolicy="no-referrer"
                className="map-tone pointer-events-none absolute inset-0 block h-full w-full border-0"
              />
            )}

            {f && draw(pins.map((p) => ({ x: p.x * frameW, y: (p.y * frameW) / f.aspect })), frameW, frameW / f.aspect)}
          </>
        )}
      </div>
    </section>
  );
}
