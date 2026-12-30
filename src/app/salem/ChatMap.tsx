"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import MapMarks, { nameSize, pressMarks } from "@/components/MapMarks";
import MapPin from "@/components/MapPin";
import { line } from "@/components/icon-kit";
import { DOORS, STREETS, reachOf, stands, stripFrame, type Strip } from "@/app/salem/strip-frame";
import { embedUrl, project } from "@/lib/map-frame";
import { layMarks, markAt, type Spot } from "@/lib/map-marks";
import { PLACES_COUNT, countAr } from "@/lib/place-kit";
import type { Place } from "@/lib/places";
import { WAIN_AI_CHAT_COPY } from "@/lib/salem-copy";
import { useFrameWidth } from "@/lib/useFrameWidth";

/**
 * The map under an answer in سالم's chat: a strip with the places on it and one
 * button, «كبّر الخريطة», to the app's own map.
 *
 * It was /search's map, and that one's heading, two controls and link stood
 * 100px over a 224px frame: an answer was taller than the phone it was read on
 * (23 December, «improve chat layout»). What this one shows, and how it is kept
 * clear of the button, is strip-frame.ts.
 *
 * The places are drawn as on the site's other maps (map-marks.ts): pins where
 * there is room, dots where there is not, and one place picked, with its name on
 * black. That is the one he names until the visitor points at another, so the
 * name comes from here and MapPin's own callout stays off: 50px of label on a
 * strip this short is cut or covers the next pin.
 */

/** Drawn here and not in icons-rare.tsx: that file comes whole with any icon of
 *  it, 1.4K on a page that needs this one. */
const IconExpand = /* @__PURE__ */ line("M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7");

/** A phone's short side, in CSS px. */
const PHONE_SHORT_SIDE_PX = 500;
/** Hovering tells this visitor nothing, so a tap has to (MapPin). */
const finger = () => window.matchMedia("(hover: none)").matches;

/**
 * A phone held sideways, whose chat is 190px tall.
 *
 * Read off the SCREEN, not the window: Android shrinks the window for its
 * keyboard (interactive-widget=resizes-content), and a height keyed on that
 * drew every map in the chat again as the keyboard came and went (15 October).
 * `screen.orientation` does not move for a keyboard; where it is missing (iOS
 * before 16.4) the window's orientation does not either.
 */
function sideways(): boolean {
  const { width, height, orientation } = window.screen;
  if (Math.min(width, height) > PHONE_SHORT_SIDE_PX) return false;
  return orientation?.type ? orientation.type.startsWith("landscape") : window.matchMedia("(orientation: landscape)").matches;
}

/** 136px (112 on a phone on its side), in rem: at 200% text the button is twice
 *  the size, and on a strip that stayed 136px it covered the pins. */
function size() {
  if (typeof window === "undefined") return { h: 134, rem: 16 };
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  return { h: (sideways() ? 7 : 8.5) * rem - 2, rem };
}

export default function ChatMap({
  places,
  active,
  onPoint,
  onChoose,
  query,
}: {
  /** In the answer's order: the first is the one he names. */
  places: Place[];
  /** The place pointed at or chosen, here or on its card; null for neither. */
  active: string | null;
  /** The one under the mouse or the focus, and null when it leaves. */
  onPoint?: (slug: string | null) => void;
  /** Pressed: the choice, on every device. */
  onChoose?: (slug: string) => void;
  /** What the big map is opened on. */
  query: string;
}) {
  const [frameRef, w] = useFrameWidth<HTMLDivElement>();
  // The embed is another site's page: with no network the browser would draw
  // its own error in the strip. The places on their ground still answer.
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

  /** Another view than the answer's own: the dots that were pressed together, or
   *  (`follows`) one place the answer's view does not show whole. */
  const [view, setView] = useState<{ of: Place[]; deepest: number; widest?: number[]; follows?: true } | null>(null);

  const { h, rem } = size();
  const spot = (p: Place, x = 0, y = 0, named = true): Spot => ({
    x,
    y,
    approx: !!p.coordsUnverified,
    name: named ? nameSize(p.nameAr) : undefined,
  });
  const strip: Strip<Place> = {
    w,
    h,
    reach: (p, named) => reachOf(spot(p, 0, 0, named)),
    // The button's own box, 110px by 40, and the 10 it stands from the corner.
    corner: { w: 7.75 * rem, h: 3.25 * rem },
  };
  const f = useMemo(
    () => (w > 0 ? stripFrame(view?.of ?? places, strip, view?.deepest, view?.widest) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- by name: `places` and `strip` are new on every render of the chat, which draws every answer again at each letter typed
    [places.map((p) => p.slug).join(), w, h, rem, view]
  );
  const at = f ? places.map((p) => project(f, p)).map((q) => ({ x: q.x * w, y: q.y * h })) : [];
  const spots = at.map((q, i) => spot(places[i], q.x, q.y));
  /** Whether a place's pin, and its name with it, is whole and off the button. */
  const whole = (i: number, named = false) => stands(places[i], at[i].x, at[i].y, strip, named);

  const on = Math.max(0, places.findIndex((p) => p.slug === active));
  // Who gets a pin is decided among those that can have one: a head cut by the
  // edge took the room of a whole one beside it.
  const turn = spots.map((_, i) => i).sort((a, b) => Number(whole(b)) - Number(whole(a)));
  const laid = layMarks(turn.map((i) => spots[i]), turn.indexOf(on), 1, { w, h });
  // The rest are dots, off the strip too: a pin is a link, and the browser would
  // slide the strip's insides to a link the Tab key reached outside it.
  const marks = spots.map((_, i) => {
    const m = laid[turn.indexOf(i)];
    return { pin: m.pin && whole(i), name: m.name && whole(i, true) };
  });

  const closer = !!view && !view.follows;
  // A place pointed at or chosen that the strip does not show whole brings the
  // strip to it, and the answer's own view comes back when nothing is pointed at.
  // Under a finger «whole» is its name too: which place the dot was is what the
  // press asked. Closer already, it slides and stays as close.
  //
  // Once the pointer has rested: each view is a page asked of OpenStreetMap, and
  // a mouse crossing eight cards on its way to the box asks for none. Not for a
  // dot the mouse is on: the map would slide from under it.
  const fromHere = useRef<string | null>(null);
  const off = f !== null && active !== null && active !== fromHere.current && !whole(on, finger());
  const back = active === null && !!view?.follows;
  useEffect(() => {
    if (!off && !back) return;
    const t = setTimeout(() => {
      const p = places.find((x) => x.slug === active);
      if (!p || !f) return setView(null);
      const of = [p, ...places.filter((x) => x !== p)];
      setView(closer ? { of, deepest: f.zoom, widest: [f.zoom] } : { of, deepest: STREETS, follows: true });
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `places` is a new array on every render of the chat, and a letter typed in the box must not restart this
  }, [off, back, active]);

  const point = (slug: string | null) => {
    fromHere.current = slug;
    onPoint?.(slug);
  };
  const choose = (slug: string) => {
    fromHere.current = null;
    onChoose?.(slug);
  };
  const meant = (x: number, y: number) => markAt(spots, marks, x, y, on);
  /** A press that landed on no link: a dot, a pin's tail, a name, or a finger. */
  const pressed = (x: number, y: number) => {
    const hit = meant(x, y);
    // The way back from the closer view is the map itself.
    if (!hit) return closer ? setView(null) : undefined;
    // Three dots under one finger are not a choice. Closer, they are: by a step or
    // two, round the nearest.
    if (f && !closer && hit.crowd.length > 2) {
      const of = [hit.i, ...hit.crowd.filter((i) => i !== hit.i)].map((i) => places[i]);
      return setView({ of, deepest: DOORS, widest: [f.zoom + 2, f.zoom + 1] });
    }
    const { slug } = places[hit.i];
    // The second tap opens, as on every map; a mouse has pointed at it already.
    const pin = (slug === active || !finger()) && frameRef.current?.querySelector<HTMLElement>(`[data-slug="${slug}"] a`);
    if (pin) pin.click();
    else choose(slug);
  };
  const place = (e: React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as const;
  };
  const onLink = (e: React.MouseEvent) => (e.target as Element).closest<HTMLElement>('a[href^="/places/"]');

  return (
    <div
      role="group"
      aria-label={`${countAr(places.length, PLACES_COUNT)} على الخريطة`}
      className="relative overflow-hidden rounded-3xl border border-line bg-sand-200"
    >
      {/* The border is on the box around it: the embed fits its view to its own
          size, and 2px lost to a border is a whole step out on a frame this
          short, with every pin off its place. */}
      <div
        ref={frameRef}
        data-map-frame=""
        style={{ height: h }}
        // A pin's click is the choice, on every device, read before the pin's own:
        // on a computer that click opens the place, and the place a visitor opened
        // from the map never reached the job (the review of the C8 change).
        onClickCapture={(e) => {
          const slug = onLink(e)?.closest<HTMLElement>("[data-slug]")?.dataset.slug;
          if (slug) choose(slug);
        }}
        {...pressMarks((x, y) => {
          const hit = meant(x, y);
          return hit ? places[hit.i].slug : null;
        })}
        onClick={(e) => !onLink(e) && pressed(...place(e))}
        onMouseMove={(e) => {
          if (finger() || onLink(e)) return;
          const hit = meant(...place(e));
          const slug = hit ? places[hit.i].slug : null;
          if (slug !== active) point(slug);
          e.currentTarget.style.cursor = hit ? "pointer" : closer ? "zoom-out" : "";
        }}
        onMouseLeave={() => !finger() && point(null)}
        // Off: MapPin's callout (above), and the clip on a name (MapMarks keeps two
        // lines of it): it cut the dots under a last ي, and «مقاهي» read «مقاهى».
        className="relative isolate [&_a+span]:hidden [&_[data-name]>*]:overflow-visible"
      >
        {f && online && (
          <iframe
            // A new frame for a new view. The same one sent elsewhere is a step in
            // the browser's history, and Back then went through the map's views
            // before it left the chat.
            key={f.bbox}
            src={embedUrl(f)}
            title={WAIN_AI_CHAT_COPY.mapTitle}
            loading="lazy"
            tabIndex={-1}
            aria-hidden="true"
            // As /search's: scripts only, nothing of ours or of its own to reach.
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            className="map-tone pointer-events-none absolute inset-0 block size-full border-0"
          />
        )}
        {f && (
          <MapMarks
            places={places}
            spots={spots}
            marks={marks}
            active={on}
            grown={1}
            pin={(p) => (
              <MapPin
                place={p}
                active={active === p.slug}
                onActive={point}
                // Written out: with neither side given, a right-to-left page hangs
                // the pin by its right edge, a whole head west of its place. And on
                // a touch screen the strip reads every finger (`pressed`): a
                // phone's browser pulls a tap onto the nearest link.
                style={{ left: 0, top: 0, pointerEvents: finger() ? "none" : "auto" }}
              />
            )}
          />
        )}
      </div>
      <Link
        href={`/map/?q=${encodeURIComponent(query)}`}
        className="absolute bottom-2.5 left-2.5 inline-flex min-h-10 items-center gap-1.5 rounded-full border border-line-control bg-white px-3.5 text-xs font-semibold text-ink-900 shadow-sm transition hover:border-ink-900"
      >
        <IconExpand className="size-4" />
        {WAIN_AI_CHAT_COPY.bigMap}
      </Link>
    </div>
  );
}
