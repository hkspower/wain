import { bboxOf, deg, invMercY, mercY, rad, type LatLng, type MapFrame } from "@/lib/map-frame";
import { NAME_PAD, headOf, nameBox, type Spot } from "@/lib/map-marks";

/**
 * The view for the map strip under an answer (ChatMap.tsx).
 *
 * A view of every place was often a view of nothing: the strip is 134px tall
 * and the street pictures come in whole zoom steps, so 11 of 78 answers drew the whole Gulf
 * with Kuwait the size of a pin. The strip shows the first place, the one he
 * names, and the places near it, and leaves the far ones to its button. Over
 * those answers it still holds nine places in ten.
 *
 * Not `fitFrame`: that one keeps its margins as shares of the frame, which on a
 * strip this short is less than a pin, and knows nothing of the button lying on
 * the map. Here everything is px at one of the map's whole zoom steps.
 */

/** How far a place's drawing reaches from the point it is at, in px. */
export interface Reach {
  up: number;
  left: number;
  right: number;
  down: number;
}

export interface Strip<P extends LatLng> {
  w: number;
  h: number;
  /** `named`: its name too, and not only its pin. */
  reach: (p: P, named: boolean) => Reach;
  /** The button's corner, from the bottom left: nothing is drawn under it. */
  corner: { w: number; h: number };
}

/** The streets round one place: a lone pin's view, and the closest an answer's gets. */
export const STREETS = 15;
/** The closest a crowd of dots is brought. The guide's two closest places are 68m
 *  apart: here that is 65px, and no finger is on both. */
export const DOORS = 17;
/** A town; and the country, for an answer that is spread over it. */
const WIDEST = [10, 8];

/** Between a drawing and the edge of the strip, or of the button. */
const AIR = 4;

/** What a spot's pin takes, and its name with it when it has one (map-marks). */
export function reachOf(s: Spot): Reach {
  const head = headOf(s);
  const box = s.name && nameBox(s);
  // The name of the place pointed at stands on a box of its own (NAME_PAD).
  const [left, right, foot] = box
    ? [Math.min(head.x - head.r, box.x - NAME_PAD), Math.max(head.x + head.r, box.x + box.w + NAME_PAD), box.y + box.h]
    : [head.x - head.r, head.x + head.r, s.approx ? head.y + head.r : s.y];
  return { up: s.y - (head.y - head.r) + AIR, left: s.x - left + AIR, right: right - s.x + AIR, down: foot - s.y + AIR };
}

/** Is this place, at (x, y), drawn whole and clear of the button? */
export function stands<P extends LatLng>(p: P, x: number, y: number, s: Strip<P>, named = false): boolean {
  const r = s.reach(p, named);
  const e = 0.01;
  return (
    x - r.left >= -e && x + r.right <= s.w + e && y - r.up >= -e && y + r.down <= s.h + e &&
    (x - r.left >= s.corner.w - e || y + r.down <= s.h - s.corner.h + e)
  );
}

/**
 * `widest`: the steps to stop at, in turn, while the places furthest from the
 * first are left off. The first that keeps more than half of them is taken.
 */
export function stripFrame<P extends LatLng>(places: P[], s: Strip<P>, deepest = STREETS, widest = WIDEST): MapFrame & { zoom: number } {
  const first = places[0];
  const away = (p: P) => Math.hypot(rad(p.lng) - rad(first.lng), mercY(p.lat) - mercY(first.lat));
  const byDistance = [first, ...places.slice(1).sort((a, b) => away(a) - away(b))];
  let near = byDistance;
  let zoom = 0;
  for (const step of widest) {
    near = byDistance;
    while ((zoom = closest(near, s, deepest)) < step && near.length > 1) near = near.slice(0, -1);
    if (near.length * 2 > places.length) break;
  }
  const at = placed(near, zoom, s) ?? { x: s.w / 2 - px(zoom) * rad(first.lng), y: s.h / 2 + px(zoom) * mercY(first.lat) };
  const cx = (s.w / 2 - at.x) / px(zoom);
  const cy = (at.y - s.h / 2) / px(zoom);
  const hx = s.w / 2 / px(zoom);
  const hy = s.h / 2 / px(zoom);
  return { cx, cy, hx, hy, zoom, aspect: s.w / s.h, bbox: bboxOf(cx, cy, hx, hy), centre: { lat: invMercY(cy), lng: deg(cx) } };
}

/** Pixels to a radian of longitude: the world is 256px round at step 0. */
const px = (zoom: number) => (256 * 2 ** zoom) / (2 * Math.PI);

/** The closest step at which these places all stand. */
function closest<P extends LatLng>(places: P[], s: Strip<P>, deepest: number): number {
  let zoom = deepest;
  while (zoom > 1 && !placed(places, zoom, s)) zoom--;
  return zoom;
}

/**
 * Where the map lies under the strip at this step, or null where some pin, or
 * the first place's name, would be cut or covered: the places in the middle, or
 * as little off it as gets them out from under the button.
 */
function placed<P extends LatLng>(places: P[], zoom: number, s: Strip<P>): { x: number; y: number } | null {
  const pins = places.map((p, i) => ({ p, named: i === 0, r: s.reach(p, i === 0), x: px(zoom) * rad(p.lng), y: -px(zoom) * mercY(p.lat) }));
  const left = Math.max(...pins.map((q) => q.r.left - q.x));
  const right = Math.min(...pins.map((q) => s.w - q.r.right - q.x));
  const top = Math.max(...pins.map((q) => q.r.up - q.y));
  const foot = Math.min(...pins.map((q) => s.h - q.r.down - q.y));
  if (left > right || top > foot) return null;
  const mid = { x: (left + right) / 2, y: (top + foot) / 2 };
  const across = [mid.x, ...pins.map((q) => s.corner.w + q.r.left - q.x)].filter((x) => x >= left && x <= right);
  const down = [mid.y, ...pins.map((q) => s.h - s.corner.h - q.r.down - q.y)].filter((y) => y >= top && y <= foot);
  let best: { x: number; y: number; by: number } | null = null;
  for (const x of across)
    for (const y of down) {
      const by = Math.abs(x - mid.x) + Math.abs(y - mid.y);
      if (best && by >= best.by) continue;
      if (pins.every((q) => stands(q.p, q.x + x, q.y + y, s, q.named))) best = { x, y, by };
    }
  return best;
}
