// The accelerator: what the car does with your right foot down, and what a rival does with theirs.
//
// Three faults, all measured, all invisible from the cards. A 0-100 time was
// right on nearly every car while the pull underneath it fell into a hole at
// every gear change: 0.48 g to 0.09 in the car everybody starts with. The
// engine drove its wheels on a quarter more grip than the launch solver knew
// about, so the strongest cars beat their cards and could not spin a tyre.
// And a rival found speed at 1.3 g whatever it was driving, so a driver who
// made no mistake lost to all eight of them in sixteen seconds.
//
//   npm run test:gas
import { readFileSync } from "node:fs";
import { HANDLING as H } from "../src/game/handling.ts";
import { driveCap, gripAtSpeed, newLoadState, solveLoad } from "../src/game/grip.ts";
import { GEARS, revFractionIn, upshiftAt } from "../src/game/gears.ts";
import { ENGINES, landingRev, torqueInGear, torqueShape } from "../src/game/engines.ts";
import { CARS, computeEffects, freshBuild, showroomTune } from "../src/game/mods.ts";
import { pullAt } from "../src/game/accel.ts";
import { PACE, leadPace, rivalPull, solvePace } from "../src/game/pedal.ts";
import { solveTow } from "../src/game/slipstream.ts";
import { RIVALS, rivalCar } from "../src/game/rivals.ts";

const fail = [];
const check = (c, m) => { if (!c) fail.push(m); return c ? "ok" : "FAIL"; };
const DT = 1 / 120;

/** Flat out, on engine.ts's own longitudinal expressions. */
const drive = (t, fromKmh, toKmh) => {
  let v = fromKmh / 3.6, g = 0, shift = 0, from = 0, rev = 0.12, boost = 0, time = 0, spin = 0;
  while (g < GEARS.length - 2 && fromKmh >= upshiftAt(g, t.engine.shiftAt)) g++;
  const springs = newLoadState();
  let squat = 1;
  const trace = [];
  const top = t.topSpeedKmh / 3.6;
  while (v * 3.6 < toKmh && time < 120) {
    const kmh = v * 3.6;
    const limiter = Math.min(1, Math.max(0, (rev - H.limiterRevStart) / (1 - H.limiterRevStart)));
    if (g < GEARS.length - 2 && (kmh >= upshiftAt(g, t.engine.shiftAt) + H.shiftHysteresisKmh || limiter > 0.5)) { g++; shift = H.shiftUpTime; from = rev; }
    let gear = revFractionIn(g, kmh, landingRev(t.engine, g));
    if (shift > 0) { shift = Math.max(0, shift - DT); const k = 1 - shift / H.shiftUpTime; gear = from + (gear - from) * k * k * (3 - 2 * k); }
    rev = gear + (t.engine.peakAt - gear) * Math.max(0, 1 - kmh / 24);
    if (t.boostMult) boost += ((v > 4 ? 1 : 0) - boost) * Math.min(1, DT * t.spoolRate);
    const cut = shift > 0 ? 1 - (1 - H.shiftTorqueCut) * (shift / H.shiftUpTime) : 1;
    const hold = g >= GEARS.length - 2 ? 1 : 1 - (1 - H.limiterTorqueCut) * limiter;
    const power = t.launchThrust * (t.accelMult / t.stockAccelMult) * torqueInGear(t.engine, g, rev, t.ownEngine) * cut * hold * (1 + boost * t.boostMult);
    const room = 1 - ((H.dragA * top * top + H.dragB) * 0.35) / power;
    const engine = Math.max(0, power * (1 - v / Math.max(H.ceiling, room > 0.08 ? top / room : top * 12)));
    const cap = driveCap({ grip: gripAtSpeed(t.gripAccel, t.downforce, v), speed: v, tractionMult: t.tractionMult, driveShare: t.driveShare, driveScale: squat });
    if (engine - cap > 1) spin += DT;
    const a = Math.min(engine, cap) - (H.dragA * v * v + H.dragB) * 0.35;
    squat = solveLoad(springs, { dt: DT, aLong: a, drive: t.drive, throttle: 1 }).driveScale;
    v = Math.min(top, v + a * DT);
    time += DT;
    trace.push({ kmh, a, g, shifting: shift > 0 });
    if (v >= top) break;
  }
  return { time, trace, spin, reached: v * 3.6 >= toKmh - 0.01 };
};

// --- 1. No hole after a gear change ---
{
  // The pull just before each change against the pull once the change is
  // over. Drag has grown a little in between, and nothing else should have.
  let worst = 1, at = "", old = 1;
  for (const car of CARS) {
    const { trace } = drive(showroomTune(car.id), 0, car.topSpeedKmh - 4);
    for (let i = 1; i < trace.length; i++) {
      if (trace[i].g === trace[i - 1].g || trace[i].kmh > car.topSpeedKmh * 0.75) continue;
      let j = i; while (j < trace.length - 1 && trace[j].shifting) j++;
      const kept = trace[j].a / trace[i - 1].a;
      if (kept < worst) { worst = kept; at = `${car.id} into gear ${trace[i].g + 1} at ${trace[i].kmh.toFixed(0)} km/h`; }
    }
  }
  const w = showroomTune("wain-special").engine;
  old = torqueShape(w, 0.12) / torqueShape(w, w.shiftAt);
  console.log(`gears       a change leaves at least ${(worst * 100).toFixed(0)}% of the pull (${at}); the free car's engine used to keep ${(old * 100).toFixed(0)}%  ` +
    check(worst > 0.5, `the pull falls to ${(worst * 100).toFixed(0)}% at a gear change: ${at}`));
  for (const e of ENGINES) for (let g = 1; g < GEARS.length - 1; g++) {
    const land = landingRev(e, g), ratio = GEARS[g] / GEARS[g + 1];
    check(land <= ratio + 1e-9, `${e.id} lands at ${land.toFixed(2)} in gear ${g + 1}, above what the ratio allows (${ratio.toFixed(2)})`);
    check(revFractionIn(g, GEARS[g + 1], land) === 1, `${e.id} does not reach its redline at the top of gear ${g + 1}`);
  }
  // ...and a box is not power. Swapped into the same car, every engine
  // averages what that car's own does, so what a swap buys is the shape of
  // the push and the figure on its card.
  let off = 0;
  const host = showroomTune("efreet-rx-kai").engine;
  for (const e of ENGINES) for (let g = 1; g < GEARS.length - 1; g++) {
    const land = Math.max(0.12, landingRev(e, g));
    let sum = 0;
    for (let k = 0; k < 400; k++) sum += torqueInGear(e, g, land + ((1 - land) * (k + 0.5)) / 400, host);
    let mine = 0;
    const from = Math.max(0.12, landingRev(host, g));
    for (let k = 0; k < 400; k++) mine += torqueShape(host, from + ((1 - from) * (k + 0.5)) / 400);
    off = Math.max(off, Math.abs(sum / mine - 1));
  }
  const fifth = (id, r) => torqueInGear(ENGINES.find((e) => e.id === id), 5, r, host);
  console.log(`engines     swapped into one car, each averages the same in every gear (worst ${(off * 100).toFixed(1)}% off); entering fifth the V8 gives ${fifth("v8-57", 0.12).toFixed(2)} to the 1.6's ${fifth("i4-16", landingRev(ENGINES.find((e) => e.id === "i4-16"), 5)).toFixed(2)}, at the top ${fifth("v8-57", 0.95).toFixed(2)} to ${fifth("i4-16", 0.95).toFixed(2)}`);
  check(off < 0.01, `a swapped engine's gearbox adds or takes ${(off * 100).toFixed(1)}% of an engine's power`);
  check(fifth("v8-57", 0.12) > fifth("i4-16", 0.76) && fifth("i4-16", 0.95) > fifth("v8-57", 0.95), "the V8 and the 1.6 no longer pull at opposite ends");
  const f = drive(showroomTune("wain-special"), 80, 120).time;
  console.log(`rolling     the free car from 80 to 120 km/h: ${f.toFixed(1)} s (it was 8.5)  ` + check(f < 7, `80 to 120 takes ${f.toFixed(1)} s`));
}

// --- 2. Every car posts the time on its card, and the strong ones spin ---
{
  let worst = 0, id = "", spins = [];
  for (const c of CARS) {
    const r = drive(showroomTune(c.id), 0, 100), off = Math.abs(r.time - c.zeroTo100s) / c.zeroTo100s;
    if (off > worst) { worst = off; id = c.id; }
    if (r.spin > 0.1) spins.push(c.id);
  }
  console.log(`cards       worst ${(worst * 100).toFixed(1)}% off, on ${id}  ` + check(worst < 0.08, `${id} is ${(worst * 100).toFixed(1)}% off its card`));
  console.log(`wheelspin   off the line on ${spins.join(", ") || "nothing"}  ` + check(spins.length >= 2, "no car the showroom sells can spin a wheel off the line"));
}

// --- 3. Power you buy is power you feel ---
{
  const built = (id, parts) => {
    const b = structuredClone(freshBuild(id));
    for (const [cat, p] of parts) { b.owned.push(p); if (cat) b.equipped[cat] = p; }
    return computeEffects({ kd: 0, cars: [id], car: id, builds: { [id]: b } }, id);
  };
  for (const id of ["wain-special", "gulf-coupe-rs"]) {
    const s = drive(showroomTune(id), 60, 160).time;
    const rungs = [[["aspiration", "turbo-street"]], [["aspiration", "turbo-big"], [null, "ecu"]]].map((p) => drive(built(id, p), 60, 160).time);
    console.log(`upgrades    ${id} 60 to 160: stock ${s.toFixed(1)} s, small turbo ${rungs[0].toFixed(1)}, big turbo and ECU ${rungs[1].toFixed(1)}`);
    check(rungs[0] < s * 0.96 && rungs[1] < rungs[0] * 0.96, `turbos bought for ${id} do not make it pull harder`);
  }
}

// --- 4. A race against every rival is a race ---
{
  /** You flat out from the rolling start, keeping `skill` of your speed, against a rival. Your points left minus theirs. */
  const race = (id, i, skill, pullOf) => {
    const rv = RIVALS[i], t = showroomTune(id), rt = showroomTune(rivalCar(rv).id), top = t.topSpeedKmh / 3.6;
    const { trace } = drive(t, 14 * 3.6, t.topSpeedKmh + 5);
    const match = Math.min(rv.topSpeedKmh / 3.6, top * 1.02);
    let r = 14, on = false, gap = 0, me = 100, he = 100, far = 0, d = 0, k = 0;
    for (; d < 5000 && me > 0 && he > 0; k++) {
      const mine = 14 + (trace[Math.min(k, trace.length - 1)].kmh / 3.6 - 14) * skill;
      const tow = solveTow({ gap: -gap - 4.5, lat: 0, speed: r }).drag;
      const want = gap > 0 ? match * leadPace(gap) : Math.min((match * 1.05) / Math.sqrt(tow), 90);
      const p = solvePace(r, want, on, pullOf(rt, t, r, i), DT);
      r = p.speed; on = p.braking; gap += (r - mine) * DT; d += mine * DT; far = Math.max(far, gap);
      const drain = (1.7 + Math.min(Math.abs(gap), 160) * 0.04 + (Math.abs(gap) > 230 ? 16 : 0)) * DT;
      if (gap > 4) me -= drain; else if (gap < -4) he -= drain;
    }
    return { won: me > he, secs: k * DT, far };
  };
  const now = (own, yours, v, i) => rivalPull(pullAt(own, v), pullAt(yours, v), i / (RIVALS.length - 1));
  const old = race("wain-special", 0, 1, () => 13), clean = race("wain-special", 0, 1, now), sloppy = race("wain-special", 0, 0.92, now);
  console.log(`first race  the free car, flat out: ${clean.won ? "won" : "lost"} in ${clean.secs.toFixed(0)} s, never more than ${clean.far.toFixed(0)} m behind (it was lost in ${old.secs.toFixed(0)} s, ${old.far.toFixed(0)} m behind)`);
  check(!old.won && old.secs < 20, "this test cannot see the fault it is for");
  check(clean.won, "a new player who drives a perfect race still loses to the first rival");
  check(!sloppy.won, "the first rival loses to a driver who throws away a twelfth of their speed");
  let shortest = 1e9, who = "", mirror = 0;
  RIVALS.forEach((rv, i) => {
    const r = race(rivalCar(rv).id, i, 0.97, now);
    if (r.secs < shortest) { shortest = r.secs; who = rv.name; }
    if (race(rivalCar(rv).id, i, 1, now).won) mirror++;
  });
  console.log(`same car    against each rival in their own model: ${mirror} of ${RIVALS.length} won flat out, the shortest close race ${shortest.toFixed(0)} s (${who})`);
  check(mirror >= 4, `only ${mirror} rivals can be beaten in the car they drive`);
  check(shortest > 25, `${who} ends a race in ${shortest.toFixed(0)} s against the same car driven at 97%`);
  const quick = race("black-demon", 0, 0.95, now);
  check(quick.won && quick.secs < 30, "the dearest car no longer walks away from the first rival");
  check(PACE.matchFirst < PACE.matchLast && PACE.matchLast <= 1, "rivals are no longer in order of difficulty");
}

// --- 5. ...and the engine drives on all of it ---
{
  const e = readFileSync(new URL("../src/game/engine.ts", import.meta.url), "utf8");
  check(/revFractionIn\(this\.gearHeld, kmh, landingRev\(/.test(e), "the engine's gears do not land where the solver's do");
  check(/driveCap\(\{\s*grip: gripAtSpeed\(tyre, /.test(e), "the driven wheels are on the cornering grip again");
  check(/rivalPull\(\s*pullAt\(r\.tune, r\.speed\)/.test(e), "the rival no longer pulls like its car");
}

console.log(fail.length ? `\nFAILURES (${fail.length}):\n- ${fail.join("\n- ")}` : "\nPASS");
process.exit(fail.length ? 1 : 0);
