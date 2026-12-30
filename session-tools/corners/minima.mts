import { Track } from "/home/user/wain/src/game/track.ts";
const t = new Track(); const L = t.length; const step = 4;
const R: { s: number; r: number }[] = [];
for (let s = 0; s < L; s += step) {
  const a = t.curve.getPointAt((s / L)), b = t.curve.getPointAt(((s + step) % L) / L), c = t.curve.getPointAt(((s + 2 * step) % L) / L);
  const u = [b.x - a.x, b.z - a.z], v = [c.x - b.x, c.z - b.z];
  const ang = Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]));
  R.push({ s, r: ang > 1e-9 ? step / ang : 1e9 });
}
// local minima of radius below 900 m, one per cluster
const mins: { s: number; r: number }[] = [];
for (let i = 0; i < R.length; i++) {
  const p = R[i], prev = R[(i - 1 + R.length) % R.length].r, next = R[(i + 1) % R.length].r;
  if (p.r < 900 && p.r <= prev && p.r <= next) mins.push(p);
}
mins.sort((a, b) => a.r - b.r);
console.log("lap", L.toFixed(0), "m; local minima under 900 m radius:");
for (const m of mins.slice(0, 10)) console.log(`  s ${m.s.toFixed(0).padStart(5)}  radius ${m.r.toFixed(0).padStart(5)} m`);
