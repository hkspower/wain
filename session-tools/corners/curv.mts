import { Track, LAP_LENGTH } from "/home/user/wain/src/game/track.ts";
const t = new Track();
const N = 4000, L = t.length;
const P = (s: number) => { const v = t.curve.getPointAt(((s % L) + L) % L / L); return { x: v.x, z: v.z }; };
const h = 2;
const pts: { s: number; k: number; r: number }[] = [];
for (let i = 0; i < N; i++) {
  const s = (i / N) * L;
  const a = P(s - h), b = P(s), c = P(s + h);
  const ux = b.x - a.x, uz = b.z - a.z, vx = c.x - b.x, vz = c.z - b.z;
  const cross = ux * vz - uz * vx; const dot = ux * vx + uz * vz;
  const ang = Math.atan2(cross, dot); const ds = 2 * h;
  const k = Math.abs(ang) / ds;
  pts.push({ s, k, r: k > 1e-9 ? 1 / k : 1e9 });
}
// local minima of radius (sharpest points), separated by more than 80 m
const sorted = [...pts].sort((p, q) => p.r - q.r);
const picked: typeof pts = [];
for (const p of sorted) {
  if (p.r > 400) break;
  if (picked.every((q) => Math.abs(q.s - p.s) > 80 && Math.abs(q.s - p.s) < L - 80)) picked.push(p);
  if (picked.length >= 8) break;
}
console.log("LAP_LENGTH", L.toFixed(0), "m");
for (const p of picked) console.log(`s ${p.s.toFixed(0).padStart(5)} m  radius ${p.r.toFixed(0).padStart(5)} m  at x ${P(p.s).x.toFixed(0)} z ${P(p.s).z.toFixed(0)}`);
const hist = [0, 40, 60, 80, 120, 200, 400, 1e9].map((lim, i, arr) => i ? `${arr[i-1]}-${lim}: ${pts.filter((p) => p.r >= arr[i-1] && p.r < lim).length}` : "").filter(Boolean);
console.log("radius counts:", hist.join("  "));
