// How exactly each of the 17 cars goes where it is pointed, in the real engine (node), buttons only. One row a car, one column block a speed.
import { writeFileSync } from "node:fs"; const { e, CARS, tuneOf, set, place, step, wet, holdSpeed } = await import("./drive.mjs"); wet(0);
let straight = 2400, least = 9; for (let s = 1500; s < e.track.length; s += 20) { let k = 0; for (let d = -60; d <= 200; d += 20) k = Math.max(k, Math.abs(e.curvatureAt(e.track.wrap(s + d)))); if (k < least) { least = k; straight = s; } }
const BEND = 3060; const f = (x, d = 2) => x.toFixed(d);
/** Pinned at one place on the road so the bend is a constant radius; steer(t) in, sideways out. */
const run = (kmh, s, secs, fps, steer) => { place(kmh, s); const tr = []; for (let i = 0; i < Math.round(secs * fps); i++) { e.player.s = s; holdSpeed(kmh); step({ throttle: 0.25, brake: 0, steer: steer(i / fps) }, 1 / fps); tr.push([e.player.lat, e.heading]); } return tr; };
const room = e.maxLatAt; e.maxLatAt = () => 1e3; // no walls: this is about the steering
const best = (fn, lo, hi, n = 11) => { for (let i = 0; i < n; i++) { const m = (lo + hi) / 2; if (fn(m) > 0) hi = m; else lo = m; } return (lo + hi) / 2; };
const out = []; const ids = process.env.CARS ? process.env.CARS.split(",") : CARS.map((c) => c.id);
for (const id of ids) { set(tuneOf(id)); const top = Math.floor(e.tune.topSpeedKmh - 10); const row = { id, top, at: {} };
  for (const kmh of [60, 120, 200, top]) { if (kmh > top) continue; const R = {};
    // bend: hands off, then the best steady steer (a stick), and how far off the line it still goes in 3 s
    const off = run(kmh, BEND, 3, 60, () => 0); R.bendOff = off.at(-1)[0]; const dir = -Math.sign(R.bendOff || 1);
    const err = (q) => run(kmh, BEND, 3, 60, () => dir * q).at(-1)[0] * dir; const q = best(err, 0, 1); const held = run(kmh, BEND, 3, 60, () => dir * q).map((x) => x[0]); R.bendSteer = q; R.bendErr = Math.max(...held.map(Math.abs));
    // lane change: 3.5 m on a button, held for h then let go
    // The road is never quite straight, so everything is judged against the same car with nobody steering.
    const free = run(kmh, straight, 6.2, 60, () => 0); const lane = (h) => run(kmh, straight, h + 3.5, 60, (t) => (t < h - 1e-9 ? 1 : 0)).map((x, i) => x[0] - free[i][0]); const h = best((x) => lane(x).at(-1) - 3.5, 0.05, 2.5, 9); const L = lane(h), end = L.at(-1); R.laneHold = h; let settle = 0; L.forEach((x, i) => { if (Math.abs(x - end) > 0.15) settle = (i + 1) / 60; }); R.laneTime = settle; R.laneOver = Math.max(...L.map((x) => x - end)); R.lanePerFrame = Math.abs(lane(h + 1 / 60).at(-1) - lane(h).at(-1));
    // hands off on the straight for 5 s
    const w = run(kmh, straight, 5, 60, () => 0); R.wander = Math.max(...w.map((x) => Math.abs(x[0]))); R.wanderHead = Math.abs(w.at(-1)[1]) * 57.3;
    // letting go: 0.4 s of button, then how far it still goes and how long the nose stays off
    const g = run(kmh, straight, 3, 60, (t) => (t < 0.4 - 1e-9 ? 1 : 0)); const at = g[23]; R.goOn = g.at(-1)[0] - free[179][0] - (at[0] - free[23][0]); R.goOnMs = g.findLastIndex((x) => Math.abs(x[1]) > 0.0175) * 1000 / 60 - 400; R.goOver = Math.max(0, ...g.slice(24).map((x) => -Math.sign(at[1]) * x[1])) * 57.3;
    // a tap: 0.1 s
    const tap = (fps) => run(kmh, straight, 2.5, fps, (t) => (t < 0.1 - 1e-9 ? 1 : 0)).at(-1)[0] - free[149][0]; const taps = [30, 60, 120].map(tap); R.tap = taps[1]; R.tapFps = Math.max(...taps) - Math.min(...taps);
    // the same second of driving at 30, 60 and 120
    const same = [30, 60, 120].map((fps) => run(kmh, straight, 3, fps, (t) => (t < 0.6 - 1e-9 ? 1 : t < 1.2 - 1e-9 ? -1 : 0)).at(-1)[0]); R.fps = Math.max(...same) - Math.min(...same);
    row.at[kmh === top && kmh !== 200 && kmh !== 120 ? "top" : kmh] = R; }
  out.push(row); const z = Object.entries(row.at).map(([k, r]) => `${k === "top" ? top : k}: bend off ${f(r.bendOff)} held ${f(r.bendErr)} | lane ${f(r.laneTime)}s over ${f(r.laneOver)} ${f(r.lanePerFrame * 100, 0)}cm/fr | wander ${f(r.wander)} | go on ${f(r.goOn)}m ${f(r.goOnMs, 0)}ms | tap ${f(r.tap)} | fps ${f(r.tapFps)}/${f(r.fps)}`); console.log(id + "\n   " + z.join("\n   ")); }
e.maxLatAt = room; if (process.env.JSON) writeFileSync(process.env.JSON, JSON.stringify(out)); process.exit(0);
