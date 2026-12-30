// Every car goes where it is pointed.
//
//   npm run test:handling-accuracy      (no browser, no dev server)
//
// All seventeen cars, at 60, 120 and 200 km/h and near their own top speed,
// at 30, 60 and 120 frames a second, on a key or a phone button. Each measure
// has a limit no car may pass, and the cars must still feel different from
// each other. It drives the same functions the engine does, in the same order
// (src/game/steering.ts, tyres.ts).
import { readFileSync } from "node:fs";
import { CARS, computeEffects, freshBuild } from "../src/game/mods.ts";
import { HANDLING as H } from "../src/game/handling.ts";
import { gripAtSpeed } from "../src/game/grip.ts";
import { shareOf, stepSteering } from "../src/game/steering.ts";
import { newSlipState } from "../src/game/tyres.ts";

const fail = [];
const check = (c, m) => { if (!c) fail.push(m); return c ? "ok" : "FAIL"; };
const F = (x, d = 2) => x.toFixed(d), DEG = 180 / Math.PI;
const FPS = [30, 60, 120], BEND = 1 / 165;

/** What no car may pass. */
const LIMIT = {
  /** m off the line in 3 s of the tightest bend on the lap, steering held steady. */
  bend: 0.45,
  /** ...and with nobody steering at all, as m/s of drift. */
  bendDrift: 1.7,
  /** Seconds for a 3.5 m lane change to be over, to within 15 cm; m past it. */
  laneTime: 1.6,
  laneOver: 0.02,
  /** m of difference one 60th of a second on the button makes to it. */
  laneFrame: 0.24,
  /** m the car goes on moving across after 0.4 s of button, and ms until the
   *  nose is within a degree of straight. */
  goOn: 2.8,
  goOnMs: 1000,
  /** A tenth of a second on the button: m across, and how far the cars may be
   *  from each other at one speed. */
  tapLeast: 0.12,
  tapMost: 0.6,
  tapSpread: 1.35,
  laneSpread: 1.35,
  /** m of difference frame rate may make to any of it. */
  fps: 0.06,
};

const tuneOf = (id) => computeEffects({ kd: 0, cars: [id], car: id, builds: { [id]: freshBuild(id) } });

/** The car's own step, as engine.ts takes it at a steady speed. */
const drive = (t, kmh, secs, fps, steer, curvature = 0, button = true) => {
  const v = kmh / 3.6, dt = 1 / fps, s = { steerSmooth: 0, heading: 0, slipVel: 0 }, slip = newSlipState(), tr = [];
  const grip = gripAtSpeed(t.gripAccel * H.cornerGripScale, t.downforce, v);
  let lat = 0;
  for (let k = 0; k < Math.round(secs * fps); k++) {
    const want = steer(k / fps);
    lat += stepSteering(s, slip, {
      dt, want, button: button && Math.abs(want) === 1, speed: v, grip, rate: t.steerRate, spec: t.steer, tyre: t.tyre, drive: t.drive,
      curvature, slipMult: t.slipMult, wetness: 0, rearLight: 0, wheelspin: 0, tail: 0, scale: 1,
    }).across;
    tr.push([lat, s.heading, s.steerSmooth]);
  }
  return tr;
};
const last = (tr) => tr.at(-1)[0];
const half = (fn, lo, hi, n = 22) => { for (let i = 0; i < n; i++) { const m = (lo + hi) / 2; if (fn(m) > 0) hi = m; else lo = m; } return (lo + hi) / 2; };
const press = (h) => (t) => (t < h - 1e-9 ? 1 : 0);

const rows = CARS.map((c) => {
  const t = tuneOf(c.id), top = Math.floor(t.topSpeedKmh - 10), at = {};
  for (const kmh of [60, 120, 200, top]) {
    if (kmh > top) continue;
    const r = {}, many = (fn) => FPS.map(fn);
    const drift = drive(t, kmh, 3, 60, () => 0, BEND);
    r.bendDrift = (last(drift) - drift[119][0]) / 1;
    const q = half((x) => -last(drive(t, kmh, 3, 60, () => -x, BEND, false)), 0, 1);
    r.bend = Math.max(...many((fps) => Math.max(...drive(t, kmh, 3, fps, () => -q, BEND, false).map((x) => Math.abs(x[0])))));
    const h = half((x) => last(drive(t, kmh, x + 3.5, 120, press(x))) - 3.5, 0.03, 2.5), lane = drive(t, kmh, h + 3.5, 120, press(h));
    r.laneTime = (lane.findLastIndex((x) => Math.abs(x[0] - last(lane)) > 0.15) + 1) / 120;
    r.laneOver = Math.max(...lane.map((x) => x[0])) - last(lane);
    r.laneFrame = last(drive(t, kmh, h + 3.5, 120, press(h + 1 / 60))) - last(drive(t, kmh, h + 3.5, 120, press(h)));
    r.wander = Math.max(...many((fps) => Math.max(...drive(t, kmh, 5, fps, () => 0).map((x) => Math.abs(x[0])))));
    const go = many((fps) => { const tr = drive(t, kmh, 3, fps, press(0.4)), k = Math.round(0.4 * fps) - 1; return [last(tr) - tr[k][0], ((tr.findLastIndex((x) => Math.abs(x[1]) > 0.0175) - k) / fps) * 1000, Math.min(...tr.map((x) => x[1]))]; });
    r.goOn = Math.max(...go.map((x) => x[0])); r.goOnMs = Math.max(...go.map((x) => x[1])); r.goBack = -Math.min(...go.map((x) => x[2])) * DEG;
    const taps = many((fps) => last(drive(t, kmh, 2.5, fps, press(0.1)))); r.tap = taps[1];
    const mix = many((fps) => last(drive(t, kmh, 3, fps, (x) => (x < 0.6 - 1e-9 ? 1 : x < 1.2 - 1e-9 ? -1 : 0), BEND)));
    r.fps = Math.max(Math.max(...taps) - Math.min(...taps), Math.max(...mix) - Math.min(...mix));
    at[kmh === top && ![60, 120, 200].includes(top) ? "top" : kmh] = r;
  }
  return { id: c.id, top, at, t };
});

console.log("car               km/h  bend, held   drift   lane 3.5 m   a frame   go on after   tap    fps");
for (const c of rows) for (const [k, r] of Object.entries(c.at)) {
  const n = `${c.id} at ${k === "top" ? c.top : k} km/h`;
  console.log(`${c.id.padEnd(16)} ${String(k === "top" ? c.top : k).padStart(5)}   ${F(r.bend)} m     ${F(r.bendDrift)}    ${F(r.laneTime)} s      ${F(r.laneFrame * 100, 0).padStart(2)} cm    ${F(r.goOn)} m ${F(r.goOnMs, 0).padStart(4)} ms  ${F(r.tap)} m  ${F(r.fps, 3)}`);
  check(r.bend < LIMIT.bend, `${n}: steering held steady in a bend it goes ${F(r.bend)} m off the line`);
  check(Math.abs(r.bendDrift) < LIMIT.bendDrift, `${n}: with nobody steering it drifts ${F(r.bendDrift)} m/s in a bend`);
  check(r.laneTime < LIMIT.laneTime, `${n}: a lane change takes ${F(r.laneTime)} s to be over`);
  check(r.laneOver < LIMIT.laneOver, `${n}: a lane change goes ${F(r.laneOver)} m past`);
  check(r.laneFrame < LIMIT.laneFrame, `${n}: one frame more on the button is ${F(r.laneFrame * 100, 0)} cm`);
  check(r.wander === 0, `${n}: it wanders ${r.wander} m with nobody steering`);
  check(r.goOn < LIMIT.goOn && r.goOnMs < LIMIT.goOnMs, `${n}: let go and it still moves ${F(r.goOn)} m, nose off for ${F(r.goOnMs, 0)} ms`);
  check(r.goBack < 0.05, `${n}: let go and the nose swings ${F(r.goBack)} deg past straight`);
  check(r.tap > LIMIT.tapLeast && r.tap < LIMIT.tapMost, `${n}: a tap moves it ${F(r.tap)} m`);
  check(r.fps < LIMIT.fps, `${n}: frame rate moves it ${F(r.fps, 3)} m`);
}

// --- the same on all seventeen -------------------------------------------
for (const k of ["60", "120", "200"]) {
  const got = rows.filter((c) => c.at[k]), of = (f) => got.map((c) => c.at[k][f]), spread = (v) => Math.max(...v) / Math.min(...v);
  console.log(`at ${k.padStart(3)}    a tap is ${F(Math.min(...of("tap")))} to ${F(Math.max(...of("tap")))} m over ${got.length} cars, a lane ${F(Math.min(...of("laneTime")))} to ${F(Math.max(...of("laneTime")))} s  ` +
    check(spread(of("tap")) < LIMIT.tapSpread, `at ${k} km/h a tap is worth ${F(spread(of("tap")))}x as much on one car as on another`) + " " +
    check(spread(of("laneTime")) < LIMIT.laneSpread, `at ${k} km/h one car needs ${F(spread(of("laneTime")))}x as long to change lane as another`));
}

// --- three lanes at 200 --------------------------------------------------
{
  let worst = 0, slow = 0;
  for (const c of rows) {
    const kmh = Math.min(200, c.top), h = half((x) => last(drive(c.t, kmh, x + 3.5, 120, press(x))) - 10.5, 0.05, 3);
    const tr = drive(c.t, kmh, h + 3.5, 120, press(h)), over = Math.max(...tr.map((x) => x[0])) - last(tr), done = (tr.findLastIndex((x) => Math.abs(x[0] - last(tr)) > 0.2) + 1) / 120;
    worst = Math.max(worst, over); slow = Math.max(slow, done);
    check(over < 0.05 && done < 2.4, `${c.id}: three lanes at ${kmh} km/h goes ${F(over)} m past and takes ${F(done)} s`);
  }
  console.log(`three     three lanes at 200 km/h in one press, over in at most ${F(slow)} s, never more than ${F(worst * 100, 0)} cm past  ok`);
}

// --- and still seventeen cars --------------------------------------------
{
  const answer = (id) => { const t = tuneOf(id), tr = drive(t, 120, 1.2, 240, () => 1); return (tr.findIndex((x) => x[2] >= 0.9 * tr.at(-1)[2]) / 240) * 1000; };
  const ms = Object.fromEntries(CARS.map((c) => [c.id, answer(c.id)]));
  const order = ["black-demon", "sharq-hatch", "deera-sedan", "jahra-pickup"];
  console.log(`answers   to 90% of the wheel: ${order.map((id) => `${id} ${F(ms[id], 0)}`).join(" < ")} ms  ` +
    check(order.every((id, i) => !i || ms[id] > ms[order[i - 1]] * 1.08), `the cars answer in ${order.map((id) => F(ms[id], 0)).join(", ")} ms: they are not told apart`) + " " +
    check(Math.max(...Object.values(ms)) < 380, `the slowest car takes ${F(Math.max(...Object.values(ms)), 0)} ms: that is vague`));
  const s = (id) => tuneOf(id).steer;
  check(s("sahara-v12").push > s("falcon-720").push * 1.4 && s("falcon-720").loose > s("zeta-300-gtr").loose * 1.8 && s("sharq-hatch").tuck > s("jahra-pickup").tuck * 2,
    "the nose-heavy, tail-happy and tucking cars have been made the same");
  check(s("black-demon").push === Math.max(...CARS.map((c) => s(c.id).push)), "one front tyre should run wide first");
  // Around the middle a car is quick and never nervous: the first tenth of
  // lock is worth the same everywhere, less at the top of the range.
  const slope = (v, g) => shareOf(0.1, g, v) * g / 0.1;
  console.log(`middle    ${F(slope(33, 15), 1)} m/s2 a unit of lock on the pickup, ${F(slope(33, 29), 1)} on the GTR; ${F(slope(95, 29), 1)} at 340 km/h  ` +
    check(slope(33, 29) / slope(33, 15) < 1.02 && slope(95, 29) < slope(33, 29) * 0.85, "the middle of the wheel is not the same on every car, or is as sharp at 340 as at 120"));
  let up = true; for (const g of [7, 10, 15, 22, 30]) for (const v of [10, 40, 90]) { let was = 0; for (let x = 0.02; x <= 1.0001; x += 0.02) { const y = shareOf(x, g, v); if (y <= was) up = false; was = y; } check(Math.abs(shareOf(1, g, v) - 1) < 1e-9, `full lock asks for ${shareOf(1, g, v)} of ${g} m/s2`); }
  check(up, "more lock turns the car less somewhere on the way to full");
  // No line in it: a hair more stick is a hair more turn, all the way.
  const t = tuneOf("deera-sedan"); let step = 0, was = 0;
  for (let x = 0; x <= 0.4; x += 0.005) { const y = last(drive(t, 120, 1, 60, () => x, 0, false)); if (x) step = Math.max(step, y - was); was = y; }
  console.log(`stick     from the middle out, a two-hundredth more stick is never more than ${F(step * 100, 1)} cm more road  ` + check(step < 0.12, `somewhere the stick jumps ${F(step)} m`));
}

// --- and the game drives with it -----------------------------------------
{
  const engine = readFileSync(new URL("../src/game/engine.ts", import.meta.url), "utf8");
  check(/const steered = stepSteering\(this, this\.slip, \{/.test(engine) && /p\.lat \+= steered\.across;/.test(engine), "the engine does not steer with stepSteering");
  check(!/this\.(steerSmooth|heading|slipVel) \+= [^;]*\* dt/.test(engine.replace(/this\.heading \+= bk\.yaw[^;]*;/, "")), "a second copy of the steering is back in the engine");
}

if (fail.length) { console.log(`\n${fail.length} FAILED\n  ` + fail.slice(0, 60).join("\n  ")); process.exit(1); }
console.log("\nseventeen cars go where they are pointed");
