import { load } from "./game.mjs";
import { measure, drive } from "./repo/tests/lib/pull.mjs";
const dir = process.argv[2], G = await load(dir);
const shop = ["black-demon","zeta-300-gtr","kaiju-r","sahara-v12","falcon-720","zeta-300","hawally-2t","jahra-pickup","sharq-hatch"];
const ids = process.argv[3] === "all" ? G.CARS.map((c) => c.id) : shop;
const f = (x, d = 2) => x === null || !Number.isFinite(x) ? "—" : x.toFixed(d);
const M = {};
console.log("car".padEnd(16), "card  0-60  0-100  0-200 80-120  1000m  peak  at km/h  answer limiter | 5km   top");
for (const id of ids) {
  const t = G.showroomTune(id), m = M[id] = measure(G, t), c = G.getCar(id);
  const r5 = drive(G, t, { metres: 5000 }), top = drive(G, t, { until: 240 });
  console.log(id.padEnd(16), String(c.zeroTo100s).padStart(4), f(m.t60).padStart(5), f(m.t100).padStart(6), f(m.t200).padStart(6), f(m.t80120).padStart(6), f(m.m1000).padStart(6), f(m.peak).padStart(6), f(m.peakAt, 0).padStart(6), f(m.answer, 3).padStart(8), String(Math.round(m.limiter)).padStart(6), "|", f(r5.time, 1), f(top.kmh, 1) + "/" + t.topSpeedKmh, "spin", f(r5.spin, 1));
}
const keys = ["t60","t100","t200","t80120","m1000","peak","peakAt","answer","limiter"];
const near = (a, b) => (a === null) !== (b === null) ? false : a === null ? true : Math.abs(a - b) <= 0.1 * Math.max(a, b);
let bad = 0;
for (let i = 0; i < shop.length; i++) for (let j = i + 1; j < shop.length; j++) {
  const same = keys.filter((k) => M[shop[i]] && near(M[shop[i]][k], M[shop[j]][k]));
  if (same.length > 2 || process.argv.includes("pairs") && same.length) { if (same.length > 2) bad++; console.log(same.length > 2 ? "SAME" : "    ", shop[i], shop[j], same.join(" ")); }
}
console.log(bad, "pairs too close");
