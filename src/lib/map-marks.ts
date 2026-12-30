/**
 * Which places a map draws as pins, which as dots, and which it names.
 *
 * Fifty-two pins do not fit on a phone. They used to be gathered into black
 * discs with a number: at the size the map opens on, «٢٥» stood over the whole
 * of Kuwait City, a pin stood over the «٢٥», and no place said its name until
 * it was tapped («improve map», 23 December). Now every place is always drawn
 * where it is. The ones with room are the logo's pin, with the name under it
 * when that has room too; the rest are a red dot, which becomes a pin as the
 * map comes closer. Who gets the room is the caller's order: the place being
 * pointed at, then the first answer, then the next. And a pin takes no room
 * that is another place's dot: only the one being pointed at may cover one.
 *
 * Pure, and in container PIXELS: what collides is a drawing, not the ground.
 * Moving the map moves every point by the same amount, so nothing changes
 * under a finger that only pans it. Ported to the app (map_marks.dart).
 */

/** The pin's drawing, in the logo's own units: a head 304 across, and a tail
 *  that ends at TIP, down and to the left of it (MapPin.tsx has the path). */
export const PIN_HEAD = 304;
export const PIN_TIP = [44, 442] as const;

/** From the head's top left corner to the tip, for a head `size` px across. */
export const pinTip = (size: number) => ({ x: (size * PIN_TIP[0]) / PIN_HEAD, y: (size * PIN_TIP[1]) / PIN_HEAD });

/** How much taller a pin gets under `hover:scale-110` / `focus-visible`. */
const HOVER_SCALE = 1.1;

/**
 * How far a pin of this size reaches ABOVE the coordinate it names, in px.
 *
 * The pin points at its place rather than sitting on it, so the frame that
 * draws it has to reserve this much above the northernmost point or the top
 * pin's head is cut off against the frame's own clipped border — which is what
 * used to happen to 79 of 438 drawn pins, the worst losing 23 of its 32px.
 *
 * Read off the drawing the pin is made of, so the frame cannot quietly stop
 * matching the thing it is making room for. Hovering grows it about the tip.
 */
export const pinHeadroom = (size: number) => pinTip(size).y * HOVER_SCALE;

/** And to the side: the head stands to the right of its tip. */
export const pinSide = (size: number) => size - pinTip(size).x;

/**
 * The clear room kept between a pin and the frame's side and bottom borders.
 *
 * The frames used to keep 15% of the spread at the sides and 2% at the foot,
 * which in pixels came to almost nothing on a phone: measured on the live
 * build, /search «قهوة» drew a pin 10px from the border with half of it over
 * the edge, and /pick's lowest pin had its tip on the frame's own line.
 */
export const PIN_EDGE_PX = 12;

/** How wide a pin's head is, on every map. Below the tap floor on purpose: a
 *  pin's position is its meaning (WCAG 2.5.8's exception). `markAt` is what a
 *  finger really meets, and it reaches further. */
export const PIN_PX = 32;
/** How much bigger the place being pointed at is, where a pin can grow. */
export const PIN_GROWN = 1.4;
export const DOT_PX = 11;

export interface Spot {
  x: number;
  y: number;
  /** The coordinate is the right area, not the right door: a round head on it. */
  approx?: boolean;
  /** The name's drawn size, or nothing to leave it unnamed. */
  name?: { w: number; h: number };
}

export interface Mark {
  /** A pin, or only a dot. */
  pin: boolean;
  /** Its name is written beside it. */
  name: boolean;
}

/** Between a pin's foot and the name under it. */
const NAME_GAP = 4;
/** Around the name being pointed at, which is written on a box of its own. */
export const NAME_PAD = 6;

/** The middle and the reach of a pin's head, for a pin `k` times its size. */
export function headOf(s: Spot, k = 1): { x: number; y: number; r: number } {
  const r = (PIN_PX * k) / 2;
  if (s.approx) return { x: s.x, y: s.y, r };
  const tip = pinTip(PIN_PX * k);
  return { x: s.x + r - tip.x, y: s.y + r - tip.y, r };
}

/** Where a spot's name is written: centred under the pin's foot. */
export function nameBox(s: Spot, k = 1): { x: number; y: number; w: number; h: number } {
  const { w, h } = s.name ?? { w: 0, h: 0 };
  const head = headOf(s, k);
  return { x: (s.x + head.x) / 2 - w / 2, y: s.y + (s.approx ? head.r : 0) + NAME_GAP, w, h };
}

/** The tail as it is drawn, two circles up from the tip, in head radii: it
 *  comes straight down from the head and swings left to its point. */
const TAIL = [[0.69, -1, 0.75], [0.38, -0.41, 0.44]] as const;

/**
 * Whether the pin at `s` would hide the dot at `q`: under its head, with room
 * for the whole dot, or under its tail.
 *
 * Heads were kept off each other and off the tips, and laid over the dots: on
 * the map a phone opens, 13 of 28 stood under a pin, سوق المباركية among them.
 */
const hides = (h: { x: number; y: number; r: number }, s: Spot, q: Spot) =>
  Math.hypot(q.x - h.x, q.y - h.y) < h.r + DOT_PX / 2 ||
  (!s.approx && TAIL.some(([x, y, r]) => Math.hypot(q.x - s.x - x * h.r, q.y - s.y - y * h.r) < r * h.r));

type Box = ReturnType<typeof nameBox>;
const boxesMeet = (a: Box, b: Box) => a.x < b.x + b.w + 2 && b.x < a.x + a.w + 2 && a.y < b.y + b.h && b.y < a.y + a.h;
const boxMeets = (b: Box, x: number, y: number, r: number) =>
  Math.hypot(x - Math.min(Math.max(x, b.x), b.x + b.w), y - Math.min(Math.max(y, b.y), b.y + b.h)) < r;

/**
 * One mark per spot, in the spots' own order, which is also who goes first.
 *
 * `active` is the spot being pointed at (-1 for none), drawn `grown` times the
 * size and always named. `frame` keeps names inside a map that cannot be moved;
 * on one that can, a name at the edge would come and go with every pan.
 */
export function layMarks(spots: Spot[], active = -1, grown = 1, frame?: { w: number; h: number }): Mark[] {
  const marks: Mark[] = spots.map(() => ({ pin: false, name: false }));
  const turn = spots.map((_, i) => i);
  if (active >= 0) turn.splice(0, 0, ...turn.splice(active, 1));
  const size = (i: number) => (i === active ? grown : 1);

  // The name being pointed at is read before anything else is drawn, so no
  // other pin may stand in it.
  const said = active >= 0 && spots[active].name ? nameBox(spots[active], grown) : null;

  const heads: { i: number; x: number; y: number; r: number }[] = [];
  for (const i of turn) {
    const s = spots[i];
    const h = headOf(s, size(i));
    if (i !== active) {
      if (said && boxMeets(said, h.x, h.y, h.r + NAME_PAD)) continue;
      // Two heads that touch, or this one's tip under another's head: the tip is
      // the place, and a pin whose tip is covered points at nothing.
      const clear = heads.every(
        (o) => Math.hypot(h.x - o.x, h.y - o.y) >= h.r + o.r + 2 && Math.hypot(o.x - s.x, o.y - s.y) >= o.r + 1
      );
      if (!clear || spots.some((q, j) => j !== i && hides(h, s, q))) continue;
    }
    marks[i].pin = true;
    heads.push({ i, ...h });
  }

  const names: Box[] = [];
  for (const { i } of heads) {
    if (!spots[i].name) continue;
    const box = nameBox(spots[i], size(i));
    const room =
      i === active ||
      (heads.every((o) => o.i === i || !boxMeets(box, o.x, o.y, o.r + 1)) &&
        names.every((o) => !boxesMeet(box, o)) &&
        spots.every((s, j) => marks[j].pin || !boxMeets(box, s.x, s.y, DOT_PX / 2)) &&
        (!frame || (box.x >= 4 && box.x + box.w <= frame.w - 4 && box.y + box.h <= frame.h - 2)));
    if (!room) continue;
    marks[i].name = true;
    names.push(box);
  }
  return marks;
}

/** How far from a place's point a finger may land and still mean it. */
const REACH = 22;

/**
 * What a finger, or a pointer, at (x, y) means: the pin under it, the name, or
 * the place whose point is nearest. `crowd` is every place within reach, because
 * three under one finger are not a choice: the caller brings the map closer.
 *
 * A pin's point counts like a dot's. The dot under a finger becomes a pin once
 * it is picked, and its head stands 30px higher: the second tap on the same spot
 * then opened a neighbour or nothing, and a resting mouse lit two places in turn.
 */
export function markAt(
  spots: Spot[],
  marks: Mark[],
  x: number,
  y: number,
  active = -1,
  grown = 1,
  reach = REACH
): { i: number; crowd: number[] } | null {
  let best = -1;
  let dist = Infinity;
  const meet = (i: number, d: number) => {
    if (d < dist) [best, dist] = [i, d];
  };
  spots.forEach((s, i) => {
    if (!marks[i]?.pin) return;
    const h = headOf(s, i === active ? grown : 1);
    // The head and a little round it, or the tail down to the tip.
    const d = Math.hypot(x - h.x, y - h.y);
    const tail = Math.hypot(x - (h.x + s.x) / 2, y - (h.y + s.y) / 2);
    // The one on top wins where two overlap.
    if (d <= h.r + 6 || tail <= h.r * 0.8) meet(i, i === active ? 0 : Math.min(d, tail));
  });
  if (best >= 0) return { i: best, crowd: [] };
  spots.forEach((s, i) => {
    if (!marks[i]?.name) return;
    const b = nameBox(s, i === active ? grown : 1);
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) best = i;
  });
  if (best >= 0) return { i: best, crowd: [] };
  const crowd: number[] = [];
  spots.forEach((s, i) => {
    const d = Math.hypot(x - s.x, y - s.y);
    if (d > reach) return;
    crowd.push(i);
    meet(i, d);
  });
  // The one already pointed at has been chosen, whoever stands beside it.
  return best < 0 ? null : { i: best, crowd: best === active ? [] : crowd };
}
