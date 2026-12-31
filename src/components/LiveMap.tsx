"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import L, { type LatLngBoundsExpression, type Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";
import type { MapFrame } from "@/lib/map-frame";
import { IconMinus, IconPlus } from "@/components/icons";
import { ATTRIBUTION_AR, MAX_ZOOM, MIN_ZOOM, TILE_URL } from "@/lib/map-tiles";

/**
 * The map that moves: a map in a page once somebody asks to move it, and
 * «الخريطة», which is the whole screen (MapView), from the start.
 *
 * A map in a page draws an OpenStreetMap embed in a sandboxed iframe and paints
 * its own pins on top, from a Web Mercator projection that has to agree with the
 * embed's bbox exactly. That design bought a map for next to no JavaScript, and
 * it cost one thing, written up in `SearchMap`: the embed would pan under the
 * pins and leave them behind, so it cannot be moved.
 *
 * This is that limitation answered rather than worked around. Leaflet owns the
 * basemap and the view; the pins stay exactly what they were — React, with
 * their names and their two-way highlight with the result list — and they
 * are placed from the view rather than from a bbox of their own, through
 * `latLngToContainerPoint` when it settles and one transform while it moves
 * (see `project` and `paint`). The overlay cannot desync because it no longer
 * has its own opinion about where the map is looking.
 *
 * ## Why it is not simply the default
 *
 * 42.4K gzipped, and `/search` sits at 159.3K against a 175K budget. Loading
 * it eagerly would put the busiest route over, so this module is reached by a
 * runtime `import()` and nothing fetches it until a visitor taps «حرّك
 * الخريطة» or opens «الخريطة». `npm run audit:js` counts it separately for that
 * reason — a chunk no page's HTML references is invisible to a per-route total,
 * and 46K that the one check guarding weight cannot see is worse than 46K it can.
 *
 * **Leaflet is imported statically, and that is what makes the tap one round
 * trip instead of two.** It used to be a second `await import("leaflet")`
 * inside the effect below, which reads as consistent — the map is lazy, so
 * Leaflet is lazy — and is not: this module is ALREADY only reachable from a
 * runtime `import()`, so a nested one bought no laziness at all and cost a
 * serial request. Traced on the built export: the tap fetched a 2.2K chunk,
 * waited for it to arrive and be evaluated, and only then asked for the 41K
 * one that is the actual download. On localhost that gap is 5ms and invisible;
 * on a phone in Kuwait it is a whole round trip of nothing, in front of the
 * thing the visitor tapped for. One static import puts both in one chunk.
 *
 * The static frame is therefore not a fallback that is on its way out. It is
 * what a visitor gets for free, it is what still draws its pins with no
 * network, and it is what keeps tile requests to a fraction of page views —
 * see `map-tiles.ts` for why that last one is an obligation and not a saving.
 * It is NOT a map without JavaScript, though this said so: the frame measures
 * its own width before it knows its bbox (see useFrameWidth), so the exported
 * HTML holds no map at all, on /search or on a place page.
 */
/** What a caller can do with the view, and where it stands. */
export interface LiveView {
  /** Bring these places into view — what a crowd of dots does when pressed. */
  fitTo: (points: { lat: number; lng: number }[], closest?: number) => void;
  /** Slide the map to this place, at the zoom it is on, if it is out of sight
   *  or under what `cover` says is covered. `glide` false puts it there at once. */
  show: (point: { lat: number; lng: number }, glide?: boolean) => void;
  zoom: number | null;
}

/** Pixels of the map that something of the caller's stands on. */
export interface Cover {
  bottom?: number;
  right?: number;
}

/** The least of the map a fit is given to put the places in. */
const LEAST_PX = 140;

/** Positions depend on the coordinates and nothing else, so they are the key. */
const pointsKey = (points: { lat: number; lng: number }[]) =>
  points.map((p) => `${p.lat},${p.lng}`).join(";");

export default function LiveMap({
  /** The view the static frame was showing, so the switch does not jump. */
  frame,
  points,
  ariaLabel,
  whole = false,
  cover,
  onTap,
  onHover,
  focus,
  tools,
  children,
}: {
  frame: MapFrame;
  /** In the caller's own order; `children` is handed positions in that order. */
  points: { lat: number; lng: number }[];
  ariaLabel: string;
  /** The map is the whole screen («الخريطة»): there is no page behind it for a
   *  finger to scroll, so it moves the map from the start, and a wheel zooms. */
  whole?: boolean;
  /** Places are fitted into what is left of the map, and the controls stand
   *  clear of it. */
  cover?: Cover;
  /** A tap, or a click, that was not a drag, in the pixels the pins are placed
   *  in. With it the pins need no hands of their own, so a drag may start on
   *  one: a link under the finger swallowed it, and with 52 places on a phone
   *  that was most of the map. */
  onTap?: (x: number, y: number, view: LiveView) => void;
  /** Where the mouse is, or null when it has left. True asks for the hand. */
  onHover?: (at: { x: number; y: number } | null) => boolean;
  /** The place being pointed at. The zoom buttons close in on it while it is in
   *  view: about the middle of the map, one press pushed it off the edge. */
  focus?: { lat: number; lng: number };
  /** The caller's own buttons, above the zoom. */
  tools?: React.ReactNode;
  /**
   * The pins. Positions are container pixels, and `null` until Leaflet has
   * measured itself — drawing at 0,0 for one frame stacks every pin in the
   * corner and then scatters them, which reads as a glitch rather than a load.
   */
  children: (
    pos: { x: number; y: number }[] | null,
    size: { w: number; h: number },
    view: LiveView
  ) => React.ReactNode;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const pinsRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  /**
   * Positions, and the set of points they were computed FOR.
   *
   * They used to be a bare array, recomputed only when the map moved, while
   * the points came fresh from the parent on every render. So a new search
   * with the live map open handed the pins an array for the OLD results:
   * growing from four coffee places to twelve in Salmiya read `pos[4].x` off
   * the end and the whole page became «Application error»; shrinking drew
   * every pin where a different place had been, until a drag re-projected
   * them. The key is the coordinates themselves, because positions depend on
   * nothing else — and a projection whose key is not the current one is
   * handed out as `null`, which every caller already treats as «not yet».
   */
  const [projected, setProjected] = useState<{ key: string; pos: { x: number; y: number }[] } | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState<number | null>(null);
  /**
   * On a touch screen, one finger scrolls the PAGE until the visitor asks for
   * it to move the map. `null` where there is no touch screen and so nothing
   * to ask.
   *
   * Leaflet's dragging sets `touch-action: none` on the whole map, so the
   * moment «حرّك الخريطة» swapped the frame for this, a swipe that landed on
   * the map — most of the width of a phone — panned it instead of scrolling,
   * and the results below it could not be reached by the thumb that had just
   * opened it. With dragging off Leaflet leaves `pan-x pan-y`: the page
   * scrolls, a pinch still zooms the map, and the buttons still move it.
   */
  const [touchLocked, setTouchLocked] = useState<boolean | null>(null);

  // `points` is rebuilt by the parent on every render, so it cannot be a
  // dependency without tearing the map down and back up on each drag frame.
  // The ref is read inside the handler, which always wants the current one.
  const pointsRef = useRef(points);
  pointsRef.current = points;
  const frameRef = useRef(frame);
  frameRef.current = frame;
  const key = pointsKey(points);
  const pos = projected?.key === key ? projected.pos : null;

  /**
   * Re-apply the pan offset after React has committed new pin positions.
   *
   * Owned by the effect below, which is where the map it reads from lives;
   * called from the layout effect at the bottom. See `paint`.
   */
  const paintRef = useRef<() => void>(() => {});
  /** Fit a new set's frame and project it. Owned by the effect below too. */
  const refitRef = useRef<() => void>(() => {});
  const fitToRef = useRef<LiveView["fitTo"]>(() => {});
  const showRef = useRef<LiveView["show"]>(() => {});
  // Both stable, so a caller may keep them past the render that got them.
  const show = useCallback<LiveView["show"]>((p, glide) => showRef.current(p, glide), []);
  const fitTo = useCallback<LiveView["fitTo"]>((pts, closest) => fitToRef.current(pts, closest), []);
  const callsRef = useRef({ onTap, onHover, cover });
  callsRef.current = { onTap, onHover, cover };
  /** No street picture has arrived: no network, or the tile server is down. */
  const [bare, setBare] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !TILE_URL) return;

    const [west, south, east, north] = frame.bbox.split(",").map(Number);
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    // Leaflet's zoom and fade animations and its fling inertia are all motion
    // the visitor asked not to have; the site's own reset reaches CSS
    // animations, not a library that moves its panes from script.
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const map = L.map(host, {
      // Ours are drawn in the site's own type and colours, below. Leaflet's
      // are a left-to-right corner box on a document that is `dir="rtl"`.
      zoomControl: false,
      attributionControl: false,
      // The pins are links and the callouts are ours; a scroll that zooms
      // the map instead of scrolling the page is the single most complained
      // about behaviour an embedded map has. Pinch and the buttons zoom.
      scrollWheelZoom: whole,
      dragging: whole || !coarse,
      inertia: !reduced,
      zoomAnimation: !reduced,
      fadeAnimation: !reduced,
      markerZoomAnimation: !reduced,
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
    });

    const streets = L.tileLayer(TILE_URL, { maxZoom: MAX_ZOOM, minZoom: MIN_ZOOM }).addTo(map);
    let missed = 0;
    streets.on("tileload", () => {
      missed = 0;
      setBare(false);
    });
    // Two, not one: a single tile goes missing on a good line too.
    streets.on("tileerror", () => {
      if (++missed === 2) setBare(true);
    });
    /** The room the caller leaves, as Leaflet's fit reads it. A map in a page is
     *  handed a frame with the pins' own room already in it; on the whole
     *  screen it is only the places, and the northernmost pin stood with its
     *  head against the bar. */
    const covered = (edge = whole ? 28 : 0) => {
      const { right = 0, bottom = 0 } = callsRef.current.cover ?? {};
      const [top, foot] = [whole ? edge + 36 : edge, edge + bottom];
      // Room for the pins gives way to room for the places. On a phone held
      // sideways it was more than the map is tall, and Leaflet answers a
      // negative height with its closest zoom: one street, and no place on it.
      const k = Math.min(1, Math.max(0, map.getSize().y - LEAST_PX) / (top + foot || 1));
      return {
        paddingTopLeft: [edge, top * k] as [number, number],
        paddingBottomRight: [edge + right, foot * k] as [number, number],
      };
    };
    /* A map that is the whole screen has its buttons over its lower corner, 44px
       wide and 12px in, and a place under them can be neither seen nor tapped:
       on a 375×667 phone the zoom buttons hid half of a pin, on a 360×640 one two
       of them sat on it. So the fit keeps that much clear on the right, but never
       at the cost of a zoom step — at 320 wide the whole town would come out half
       the size, and most of its pins would turn into dots. Beside the cards the
       buttons are on the left, and no measured screen had a place under them. */
    const TOOLS_CLEAR = 44;
    const fit = (bounds: LatLngBoundsExpression, edge?: number, closest = Infinity) => {
      const plain = covered(edge);
      if (!whole || callsRef.current.cover?.right) return plain;
      const [x, y] = plain.paddingBottomRight;
      const clear = { ...plain, paddingBottomRight: [x + TOOLS_CLEAR, y] as [number, number] };
      const zoomAt = (p: typeof plain) =>
        Math.min(closest, map.getBoundsZoom(bounds, false, L.point(p.paddingTopLeft).add(L.point(p.paddingBottomRight))));
      return zoomAt(clear) < zoomAt(plain) ? plain : clear;
    };

    // The view the visitor was already looking at. `fitBounds` rather than a
    // centre and a zoom: the static frame's bbox was grown to the frame's
    // aspect precisely so everything fits, and re-deriving a zoom from it
    // would round to Leaflet's integer levels and crop what it fitted.
    const opened: LatLngBoundsExpression = [
      [south, west],
      [north, east],
    ];
    map.fitBounds(opened, { animate: false, ...fit(opened) });

    // Typed optional because `getPane` also takes a name that may not exist.
    // This one is built by the map's own constructor, so a missing pane would
    // mean Leaflet had changed underneath us — say so rather than translate by
    // (0,0) for ever, which would look exactly like the bug being fixed here.
    const pane = map.getPane("mapPane");
    if (!pane) throw new Error("LiveMap: Leaflet built no mapPane");

    /**
     * Where the map pane stood, and at what zoom, when `pos` was last computed.
     *
     * A container point is a layer point plus the map pane's own offset, and a
     * PAN moves only the pane — every pin's layer point is unchanged. So the
     * whole overlay can follow a drag with one transform, and the result is
     * not an approximation of re-projecting: it is the same number, arrived at
     * by addition instead of by trigonometry and a React render.
     */
    let base = L.DomUtil.getPosition(pane);
    let baseZoom = map.getZoom();

    /**
     * Re-project every pin. This is the expensive path and it runs when the
     * view SETTLES, not while it moves.
     *
     * It used to run on every `move`, which is once per animation frame, and
     * it is not one projection — it is a React render of every pin, each with
     * a fresh `style` object and the callout, the halo and the nose under it.
     * Measured on the built export at 390px with 30 results and the CPU
     * throttled 6×, one second of dragging cost 3.5 SECONDS of long tasks:
     * a median frame of 33ms against 60fps' 16.7, and a worst of 150ms. The
     * map moved smoothly — Leaflet moves its own panes on the compositor —
     * and the pins stuttered across it, which is the one thing this component
     * exists to make look like one object.
     */
    const project = () => {
      const box = map.getSize();
      // A fresh object every frame defeats React's bail-out even when the two
      // numbers have not changed, and during a drag they never do.
      setSize((s) => (s.w === box.x && s.h === box.y ? s : { w: box.x, h: box.y }));
      setZoom(map.getZoom());
      const points = pointsRef.current;
      setProjected({
        key: pointsKey(points),
        pos: points.map((p) => {
          const pt = map.latLngToContainerPoint([p.lat, p.lng]);
          return { x: pt.x, y: pt.y };
        }),
      });
      base = L.DomUtil.getPosition(pane);
      baseZoom = map.getZoom();
    };

    /**
     * Carry the pins with a pan, in one style write and no React at all.
     *
     * `project` does not clear the transform; the layout effect below calls
     * this instead, after the new `left`/`top` have been committed and before
     * they are painted. The difference from simply zeroing it there is that
     * this RECOMPUTES the delta: against a freshly re-based `base` that is the
     * identity, and against a map that moved again in between it is the offset
     * that is actually wanted. So there is no ordering it can be wrong for.
     *
     * The seam that would argue for it was looked for and does NOT reproduce:
     * `project` runs inside a DOM event, React flushes that before the paint,
     * and zeroing the transform there turned out to be seamless too. Measured
     * on a settled release and on a fling, throttled and not. So this is not a
     * bug being fixed, and there is no assertion for it — an assertion that
     * cannot go red is worse than none, and this file already carries one
     * lesson about that. It is here because it costs a line and does not
     * depend on a flush order nothing here controls.
     *
     * The zoom guard is the case a translate cannot answer: a pinch changes
     * every layer point, so there is no single offset that fixes them. Those
     * frames take `project` instead — a pinch is short, and it is what this
     * did on every frame of everything until now.
     */
    const paint = () => {
      const layer = pinsRef.current;
      if (!layer || map.getZoom() !== baseZoom) return;
      const now = L.DomUtil.getPosition(pane);
      layer.style.transform = `translate3d(${now.x - base.x}px, ${now.y - base.y}px, 0)`;
    };
    paintRef.current = paint;

    // The cheap path while it moves, the real one when it stops. A pinch fires
    // `move` too and changes the zoom with it, which is the branch — `paint`
    // repeats that guard because the layout effect reaches it another way.
    map.on("move", () => (map.getZoom() === baseZoom ? paint() : project()));
    map.on("moveend zoomend viewreset resize", project);

    /**
     * A different set of results: show where THEY are.
     *
     * The static frame is refitted to every new set, and the live map has to
     * do the same or a new answer can land entirely off-screen — «قهوة» is
     * the old town, «الخيران» is ninety kilometres south. Only on a new SET:
     * re-fitting on every parent render would yank the map back the moment
     * the visitor dragged it, which is why the frame is otherwise the
     * starting view only. And a set in a new order is the same set: «موقعي»
     * sorts it, and the map went back to the town as it was leaving for the
     * visitor. From الفحيحيل it stayed there.
     */
    let fitted = frame.bbox;
    refitRef.current = () => {
      // A map in a page takes its shape from the results, so a new set changed
      // its height too, and Leaflet only hears of the window changing size.
      map.invalidateSize({ animate: false, pan: false });
      if (frameRef.current.bbox !== fitted) {
        fitted = frameRef.current.bbox;
        const [w, s, e, n] = fitted.split(",").map(Number);
        const next: LatLngBoundsExpression = [
          [s, w],
          [n, e],
        ];
        map.fitBounds(next, { animate: false, ...fit(next) });
      }
      project();
    };

    fitToRef.current = (pts, closest = 17) => {
      if (!pts.length) return;
      const near = L.latLngBounds(pts.map((p) => [p.lat, p.lng] as [number, number]));
      // Not all the way down: two places at one address would otherwise zoom to
      // the tiles' limit and still stand on each other.
      map.fitBounds(near, { ...fit(near, 48, closest), maxZoom: closest, animate: !reduced });
    };

    showRef.current = (p, glide = true) => {
      // Asked as a phone turns, before Leaflet has heard of it.
      map.invalidateSize({ animate: false });
      const at = map.latLngToContainerPoint([p.lat, p.lng]);
      const box = map.getSize();
      const { bottom = 0, right = 0 } = callsRef.current.cover ?? {};
      // Room for a grown pin above the point, and for its name under it.
      const room = { left: 48, right: box.x - right - 48, top: 68, bottom: box.y - bottom - 28 };
      // At the height of the buttons, clear of them too: they stood on its name.
      if (at.y > room.bottom - 160) {
        if (right) room.left += 72;
        else room.right -= 72;
      }
      const past = (v: number, lo: number, hi: number) => (v < lo ? v - lo : v > hi ? v - hi : 0);
      const [x, y] = [past(at.x, room.left, room.right), past(at.y, room.top, room.bottom)];
      if (!x && !y) return;
      // Under a card or against an edge: only as far as it takes, and the rest of
      // the map stays. Off the map altogether: to the middle of it.
      const on = at.x >= 0 && at.x <= box.x && at.y >= 0 && at.y <= box.y;
      map.panBy(on ? [x, y] : [at.x - (room.left + room.right) / 2, at.y - (room.top + room.bottom) / 2], { animate: glide && !reduced });
    };

    /** Where that was among the pins, which stand where the view last settled:
     *  a map still gliding has carried them on by a transform since. */
    const among = (e: L.LeafletMouseEvent) =>
      e.containerPoint.subtract(L.DomUtil.getPosition(pane).subtract(base));
    map.on("click", (e) => {
      const at = among(e);
      callsRef.current.onTap?.(at.x, at.y, { fitTo, show, zoom: map.getZoom() });
    });
    if (window.matchMedia("(hover: hover)").matches) {
      map.on("mousemove", (e) => {
        host.style.cursor = callsRef.current.onHover?.(among(e)) ? "pointer" : "";
      });
      map.on("mouseout", () => {
        host.style.cursor = "";
        callsRef.current.onHover?.(null);
      });
    }

    mapRef.current = map;
    if (coarse && !whole) setTouchLocked(true);
    project();

    return () => {
      map.remove();
      mapRef.current = null;
      paintRef.current = () => {};
      refitRef.current = () => {};
      fitToRef.current = () => {};
      showRef.current = () => {};
    };
    // The frame is the starting view only; see `refitRef` for a new set.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A layout effect, so the new set's positions are committed in the same
  // frame as the set itself: the render in between hands the pins `null`,
  // and nothing is painted from it.
  useLayoutEffect(() => {
    if (mapRef.current && projected && projected.key !== key) refitRef.current();
  }, [key, projected]);

  // Before the paint that shows the new positions, never after. See `paint`.
  useLayoutEffect(() => {
    paintRef.current();
  }, [pos]);

  const toggleTouch = () => {
    const m = mapRef.current;
    if (!m || touchLocked === null) return;
    if (touchLocked) m.dragging.enable();
    else m.dragging.disable();
    setTouchLocked(!touchLocked);
  };

  const nudge = (by: number) => {
    const m = mapRef.current;
    if (!m) return;
    const on = focus && m.getBounds().contains([focus.lat, focus.lng]);
    if (on) m.setZoomAround([focus.lat, focus.lng], m.getZoom() + by);
    else m.setZoom(m.getZoom() + by);
  };

  // 42px inside its 1px border is the 44px of the locate button above it.
  const zoomButton = `grid place-items-center text-ink-900 transition hover:bg-sand-100 disabled:opacity-40 ${whole ? "h-11 w-10.5" : "size-8"}`;
  const off = { bottom: (cover?.bottom ?? 0) + (whole ? 8 : 12) };

  return (
    <>
      <div ref={hostRef} className="map-tone absolute inset-0 z-0 h-full w-full" aria-label={ariaLabel} role="application" />

      {/* The pins, over Leaflet's own panes. `pointer-events-none` on the
          layer and not on the pins: the layer must not swallow the drag that
          pans the map, and a pin must still be tappable.

          `transform` on this element is written by the effect above and by
          nothing else — it is how the whole set follows a pan without a
          render. `will-change` so the browser keeps it on its own layer for
          the length of the drag rather than promoting it afresh each time. */}
      <div ref={pinsRef} style={{ willChange: "transform" }} className="pointer-events-none absolute inset-0 z-20">
        {children(pos, size, { fitTo, show, zoom })}
      </div>

      {/* Zoom, in the site's own shapes rather than Leaflet's. Physical sides:
          the page is RTL, geography is not, and a logical inset would put these
          over the map's east edge on one page and its west on another. 32px in
          a map inside a page, not the 40px tap floor: they sit ON the map, where
          40px buttons covered a pin near the corner and made it untappable
          (search-plan caught it, 3 October) — and a finger zooms by pinching
          anyway. Exempt the way the pins are ([data-map-frame]). A map that is
          the whole screen has the room, and a thumb to reach them with. */}
      <div className={`absolute z-30 flex flex-col gap-2 ${cover?.right ? "left-[max(0.75rem,env(safe-area-inset-left))]" : "right-3"}`} style={off}>
        {tools}
        <div className="flex flex-col overflow-hidden rounded-xl border border-line bg-white shadow-sm">
          <button
            type="button"
            onClick={() => nudge(1)}
            disabled={zoom !== null && zoom >= MAX_ZOOM}
            aria-label="تكبير الخريطة"
            className={zoomButton}
          >
            <IconPlus className="size-5" />
          </button>
          <span aria-hidden="true" className="h-px bg-line" />
          <button
            type="button"
            onClick={() => nudge(-1)}
            disabled={zoom !== null && zoom <= MIN_ZOOM}
            aria-label="تصغير الخريطة"
            className={zoomButton}
          >
            <IconMinus className="size-5" />
          </button>
        </div>
      </div>

      {/* Only on a touch screen. Off, one finger scrolls the page past the map;
          on, it moves the map — and says how to give the page back. */}
      {touchLocked !== null && (
        <button
          type="button"
          onClick={toggleTouch}
          aria-pressed={!touchLocked}
          className="absolute right-3 top-3 z-30 rounded-full border border-line-control bg-white/95 px-3 py-1.5 text-xs font-semibold text-ink-700 shadow-sm"
        >
          {touchLocked ? "حرّكها بإصبعك" : "ثبّت الخريطة"}
        </button>
      )}

      {/* Required, and so rendered by the map rather than by whoever remembers
          to. See map-tiles.ts: using the tiles directly is what makes this an
          obligation, where the iframe embed carried its own. */}
      <p
        className={`absolute z-30 rounded-full bg-white/90 px-2 py-0.5 text-2xs leading-tight text-ink-600 ${cover?.right ? "left-[calc(3.25rem+max(0.75rem,env(safe-area-inset-left)))]" : "left-2"}`}
        style={{ bottom: (cover?.bottom ?? 0) + 8 }}
      >
        {/* Linked, which the licence asks for: in a page it was words only. */}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" dir={whole ? "ltr" : undefined}>
          {whole ? "© OpenStreetMap" : ATTRIBUTION_AR}
        </a>
      </p>

      {bare && (
        // At the foot, over the credit for a picture that is not there: at the
        // top it covered «رجّع التمرير للصفحة», the way out of a map in a page.
        // Beside the buttons where they stand on this side too (the cards beside
        // the map): there it hid the zoom-out button, on every computer.
        <p
          role="status"
          className={`pointer-events-none absolute z-30 rounded-xl border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink-700 shadow-sm ${cover?.right ? "left-[calc(3.25rem+max(0.75rem,env(safe-area-inset-left)))]" : "left-2 max-w-[70%]"}`}
          style={{
            bottom: (cover?.bottom ?? 0) + 8,
            maxWidth: cover?.right ? `calc(100% - ${cover.right + 8}px - 3.25rem - max(0.75rem, env(safe-area-inset-left)))` : undefined,
          }}
        >
          صورة الشوارع ما وصلت، بس الدبابيس بمكانها
        </p>
      )}
    </>
  );
}
