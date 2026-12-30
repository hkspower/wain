// Prototype of the hero drawing: a top-down street and the tyre marks of a drift.
// Units: 1 u = 2.5 cm, origin at the centre of the logo, y down.

const f1 = (n) => (Math.round(n * 10) / 10).toString();

/** Catmull-Rom through the points, written as cubic Beziers. */
export function smooth(points) {
  let d = `M${f1(points[0][0])} ${f1(points[0][1])}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${f1(c1[0])} ${f1(c1[1])} ${f1(c2[0])} ${f1(c2[1])} ${f1(p2[0])} ${f1(p2[1])}`;
  }
  return d;
}

/**
 * The marks a sliding car leaves. Its centre follows an S of the given `swing` and
 * `width` along one axis, and its tail swings to the outside of each bend by up to
 * `slip` radians. Each rear tyre leaves one line per rib; each front tyre one line.
 */
export function driftMarks({ axis, swing, width, length, slip, wheelbase, track, ribs, samples }) {
  const centre = (s) => {
    const lateral = -swing * Math.tanh(s / width);
    return axis === "y" ? [lateral, -s] : [s, lateral];
  };
  // the turn rate of an S drawn with tanh, normalised to +-1 at its two peaks
  const bend = (s) => {
    const t = Math.tanh(s / width);
    return (t * (1 - t * t)) / 0.3849;
  };
  const sign = axis === "y" ? -1 : 1;
  const lines = { front: [[], []], rear: ribs.flatMap(() => [[], []]) };
  for (let k = 0; k <= samples; k++) {
    const s = -length / 2 + (k / samples) * length;
    const [x, y] = centre(s);
    const [ax, ay] = centre(s - 1);
    const [bx, by] = centre(s + 1);
    const yaw = Math.atan2(by - ay, bx - ax) + sign * slip * bend(s);
    const h = [Math.cos(yaw), Math.sin(yaw)];
    const n = [-h[1], h[0]];
    const at = (along, across) => [x + h[0] * along + n[0] * across, y + h[1] * along + n[1] * across];
    lines.front[0].push(at(wheelbase / 2, -track / 2));
    lines.front[1].push(at(wheelbase / 2, track / 2));
    ribs.forEach((rib, i) => {
      lines.rear[2 * i].push(at(-wheelbase / 2, -track / 2 + rib));
      lines.rear[2 * i + 1].push(at(-wheelbase / 2, track / 2 + rib));
    });
  }
  return { front: lines.front.map(smooth).join(""), rear: lines.rear.map(smooth).join("") };
}
