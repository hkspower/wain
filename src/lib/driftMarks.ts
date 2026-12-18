/**
 * The tyre marks a sliding car leaves, as SVG path data, for the homepage hero.
 *
 * The car's centre follows an S: it starts in one lane, crosses to another and
 * straightens out again. Its tail swings to the outside of each bend, so the four
 * wheels do not follow each other: the rear pair run wide of the front pair, and the
 * two pairs cross where the S changes direction. Each rear tyre leaves one line per
 * rib of its tread; each front tyre, which is rolling more than sliding, leaves one.
 *
 * Pure, and run on the server when the page is built: the browser only gets the paths.
 */
export interface DriftSpec {
  /** The axis the car travels along: "x" is left to right, "y" is bottom to top. */
  axis: "x" | "y";
  /** How far the S moves the car sideways, either side of the middle. */
  swing: number;
  /** How long the S takes: the car is two thirds of the way over after this distance. */
  width: number;
  /** The length of the marks along the axis, centred on the middle of the S. */
  length: number;
  /** The most the tail swings out, in radians. */
  slip: number;
  wheelbase: number;
  track: number;
  /** Where each rib of a rear tyre sits across the tyre, from its centre line. */
  ribs: number[];
  /** Points computed along each line; the curve between them is fitted. */
  samples: number;
}

type Point = [number, number];

const n1 = (n: number) => (Math.round(n * 10) / 10).toString();

/** A smooth line through the points: Catmull-Rom, written as cubic Beziers. */
function smooth(points: Point[]): string {
  let d = `M${n1(points[0][0])} ${n1(points[0][1])}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    d += `C${n1(p1[0] + (p2[0] - p0[0]) / 6)} ${n1(p1[1] + (p2[1] - p0[1]) / 6)}`;
    d += ` ${n1(p2[0] - (p3[0] - p1[0]) / 6)} ${n1(p2[1] - (p3[1] - p1[1]) / 6)}`;
    d += ` ${n1(p2[0])} ${n1(p2[1])}`;
  }
  return d;
}

/** The largest value of t(1 - t^2) for t in 0..1, at t = 1/sqrt(3). */
const BEND_PEAK = 2 / (3 * Math.sqrt(3));

export function driftMarks(spec: DriftSpec): { front: string; rear: string } {
  const { axis, swing, width, length, slip, wheelbase, track, ribs, samples } = spec;
  // The drawing's y runs down the page, so "up the page" is -y.
  const centre = (s: number): Point => {
    const across = swing * Math.tanh(s / width);
    return axis === "y" ? [across, -s] : [s, -across];
  };
  // How hard the S is bending at s, from -1 to 1: zero in the middle and at both ends.
  const bend = (s: number) => {
    const t = Math.tanh(s / width);
    return (t * (1 - t * t)) / BEND_PEAK;
  };
  // The tail goes to the outside of the bend, so the nose turns in further than the path.
  const turn = axis === "y" ? -1 : 1;
  const front: Point[][] = [[], []];
  const rear: Point[][] = ribs.flatMap(() => [[], []]);
  for (let k = 0; k <= samples; k++) {
    const s = -length / 2 + (k / samples) * length;
    const [x, y] = centre(s);
    const [ax, ay] = centre(s - 1);
    const [bx, by] = centre(s + 1);
    const yaw = Math.atan2(by - ay, bx - ax) + turn * slip * bend(s);
    const hx = Math.cos(yaw);
    const hy = Math.sin(yaw);
    // a point of the car: `along` its length from the centre, `side` across it
    const at = (along: number, side: number): Point => [x + hx * along - hy * side, y + hy * along + hx * side];
    front[0].push(at(wheelbase / 2, -track / 2));
    front[1].push(at(wheelbase / 2, track / 2));
    ribs.forEach((rib, i) => {
      rear[2 * i].push(at(-wheelbase / 2, -track / 2 + rib));
      rear[2 * i + 1].push(at(-wheelbase / 2, track / 2 + rib));
    });
  }
  return { front: front.map(smooth).join(""), rear: rear.map(smooth).join("") };
}
