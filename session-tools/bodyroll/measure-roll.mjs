// Drives the real law (attitude.ts) with the real per-car numbers (mods.ts): steady, step steer, 1 Hz slalom, braking into a corner.
const root = process.cwd(); const A = await import(root + "/src/game/attitude.ts"); const M = await import(root + "/src/game/mods.ts");
const G = 9.81, DEG = 180 / Math.PI, HZ = Number(process.env.FPS ?? 60), dt = 1 / HZ;
const ids = process.argv[2] === "all" ? M.CARS.map((c) => c.id) : ["jahra-pickup", "sharq-hatch", "zeta-300-gtr", "sahara-v12", "black-demon"];
const rows = [];
for (const id of ids) {
  const t = M.computeEffects({ kd: 0, cars: [id], car: id, builds: { [id]: M.freshBuild(id) } });
  const fresh = () => ({ roll: 0, pitch: 0, rollVel: 0, pitchVel: 0, sway: 0 });
  const step = (a, lat, lng, d = dt) => t.roll ? A.stepAttitude(a, lat, lng, t.roll, d, t.diveMax) : A.stepAttitude(a, lat, lng, t.rollMax, d, t.diveMax);
  const steady = [0.3, 0.5, 0.8, 1.0, 1.2, 1.43, 1.6, 2.5, 4].map((g) => { const a = fresh(); for (let i = 0; i < 6 * HZ; i++) step(a, -g * G, 0); return a.roll * DEG; });
  // step steer to 0.8 g: time to 90 %, time until it stays within 5 %, overshoot
  const a = fresh(), end = steady[2] / DEG; let t90 = 0, settle = 0, pk = 0; for (let i = 1; i <= 4 * HZ; i++) { step(a, -0.8 * G, 0); if (!t90 && a.roll >= 0.9 * end) t90 = i / HZ; if (Math.abs(a.roll - end) > 0.05 * end) settle = (i + 1) / HZ; pk = Math.max(pk, a.roll); }
  // flick: held at -0.9 g, thrown to +0.9 g in 0.15 s: time to cross level, overshoot past the new set
  const f = fresh(); for (let i = 0; i < 4 * HZ; i++) step(f, 0.9 * G, 0); let cross = 0, fpk = 0, jerk = 0, pv = f.rollVel; for (let i = 1; i <= 3 * HZ; i++) { const k = Math.min(1, i / HZ / 0.15); step(f, (0.9 - 1.8 * k) * G, 0); if (!cross && f.roll > 0) cross = i / HZ; fpk = Math.max(fpk, f.roll); pv = Math.max(pv, f.rollVel); }
  const g9 = fresh(); for (let i = 0; i < 6 * HZ; i++) step(g9, -0.9 * G, 0);
  // slalom: 1 Hz at 100 km/h, +-0.9 g
  const s = fresh(); let spk = 0, sAt = 0; const tr = []; for (let i = 0; i < 8 * HZ; i++) { const T = i / HZ; step(s, -0.9 * G * Math.sin(2 * Math.PI * T), 0); if (T > 4) { if (s.roll > spk && T < 5) { spk = s.roll; sAt = T; } tr.push(s.roll); } } const lag = ((sAt - 4.25 + 1) % 1) * 1000;
  // braking into a corner: 0.9 g stop, 0.6 g corner fed in over 0.4 s from 0.6 s, then power out at 0.5 g
  const b = fresh(); const W = t.roll?.halfTrack ?? 0.86, B = t.roll?.halfBase ?? 1.45; let of = 0, brakeOnly = 0, turnOnly = 0, orr = 0; const run = (lng, lat, n, cb) => { for (let i = 0; i < n * HZ; i++) { step(b, lat(i / HZ), lng); cb(); } };
  const c1 = fresh(); for (let i = 0; i < 4 * HZ; i++) step(c1, 0, -0.9 * G); brakeOnly = Math.sin(c1.pitch) * B; const c2 = fresh(); for (let i = 0; i < 4 * HZ; i++) step(c2, -0.6 * G, 0); turnOnly = Math.sin(c2.roll) * W;
  run(-0.9 * G, () => 0, 0.6, () => {}); run(-0.9 * G, (T) => -0.6 * G * Math.min(1, T / 0.4), 3, () => {}); of = Math.sin(b.roll) * W + Math.sin(b.pitch) * B; run(0.5 * G, () => -0.6 * G, 3, () => {}); orr = Math.sin(b.roll) * W - Math.sin(b.pitch) * B;
  rows.push({ id, steady, t90, settle, over: (pk / end - 1) * 100, cross, fover: (fpk / g9.roll - 1) * 100, slalom: spk * DEG, lag, of: of * 1000, brakeOnly: brakeOnly * 1000, turnOnly: turnOnly * 1000, orr: orr * 1000, rate: pv * DEG, spec: t.roll });
}
const f = (n, d = 1) => n.toFixed(d).padStart(6);
console.log("car".padEnd(16) + "lean at g:   0.3   0.5   0.8   1.0   1.2  1.43   1.6   2.5   4.0 |  t90ms settle over%  | flick cross-ms over% rate | slalom deg lag-ms | outer front mm in braked turn (brake+turn alone) | outer rear mm power out");
for (const r of rows) console.log(r.id.padEnd(16) + "          " + r.steady.map((x) => f(x, 2)).join("") + " |" + f(r.t90 * 1000, 0) + f(r.settle, 2) + f(r.over) + "  |     " + f(r.cross * 1000, 0) + f(r.fover) + f(r.rate, 0) + "   | " + f(r.slalom, 2) + f(r.lag, 0) + "    | " + f(r.of, 0) + " (" + (r.brakeOnly + r.turnOnly).toFixed(0) + ")  | " + f(r.orr, 0));
if (process.env.JSON) (await import("node:fs")).writeFileSync(process.env.JSON, JSON.stringify(rows));
