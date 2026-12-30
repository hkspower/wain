// A car flat out, on engine.ts's own longitudinal expressions, and the nine
// numbers a driver could tell two cars apart by. No browser.
//
// The game is handed in rather than used straight from the import, so the
// same drive can be run on another copy of it: that is how "before" was
// measured. GAME is this one.
import { HANDLING } from "../../src/game/handling.ts";
import * as grip from "../../src/game/grip.ts";
import * as gears from "../../src/game/gears.ts";
import * as engines from "../../src/game/engines.ts";
import * as carpower from "../../src/game/carpower.ts";

export const GAME = { H: HANDLING, ...grip, ...gears, ...engines, ...carpower };

const DT = 1 / 120;

/**
 * `g` holds the game: H (HANDLING), and the functions named below.
 * `foot(t)` is the pedal at a time, 0..1. Default is flat from the start.
 */
export function drive(g, t, { from = 0, to = Infinity, metres = Infinity, hold, foot = () => 1, until = 240 } = {}) {
  const { H } = g;
  const e = t.engine, gears = g.gearsOf(e), last = gears.length - 2, a = t.answer;
  const top = t.topSpeedKmh / 3.6;
  let v = from / 3.6, gear = 0, shift = 0, was = 0.12, rev = 0.12, boost = 0, time = 0, dist = 0;
  if (hold !== undefined) gear = hold;
  else while (gear < last && from >= g.upshiftAt(gear, e.shiftAt, gears)) gear++;
  const springs = g.newLoadState(), push = g.newPush();
  let squat = 1;
  const trace = [];
  while (time < until && v * 3.6 < to && dist < metres) {
    const kmh = v * 3.6, gas = foot(time);
    const limiter = gas > 0.6 ? Math.min(1, Math.max(0, (rev - H.limiterRevStart) / (1 - H.limiterRevStart))) : 0;
    if (hold === undefined && gear < last &&
        (kmh >= g.upshiftAt(gear, e.shiftAt, gears) + H.shiftHysteresisKmh || (limiter > 0.5 && shift <= 0))) { gear++; shift = a.shift; was = rev; }
    let r = g.revFractionIn(gear, kmh, g.landingRev(e, gear), gears);
    if (shift > 0) { shift = Math.max(0, shift - DT); const k = 1 - shift / a.shift; r = was + (r - was) * k * k * (3 - 2 * k); }
    rev = r + (g.clutchRev(e) - r) * Math.max(0, 1 - kmh / 24) * gas;
    if (t.boostMult) boost += ((gas > 0.5 && v > 4 ? 1 : 0) - boost) * Math.min(1, DT * t.spoolRate);
    g.stepPush(push, gas, DT, a, e);
    const cut = shift > 0 ? 1 - (1 - H.shiftTorqueCut) * (shift / a.shift) : 1;
    const stop = gear >= last ? 1 : 1 - (1 - H.limiterTorqueCut) * limiter;
    const power = t.launchThrust * (t.accelMult / t.stockAccelMult) *
      g.torqueInGear(e, gear, rev, t.ownEngine) * g.boostShare(e, push.spool) * cut * stop * (1 + boost * t.boostMult);
    const room = 1 - ((H.dragA * top * top + H.dragB) * 0.35) / power;
    const engine = push.gas * Math.max(0, power * (1 - v / Math.max(H.ceiling, room > 0.08 ? top / room : top * 12)));
    const cap = g.driveCap({ grip: g.gripAtSpeed(t.gripAccel, t.downforce, v), speed: v, tractionMult: t.tractionMult, driveShare: t.driveShare, driveScale: squat });
    const thrust = Math.min(engine, cap);
    const back = gas > 0 ? 0 : H.engineBrakeK * a.engineBrake * Math.min(1, v / 12);
    const acc = thrust - back - (H.dragA * v * v + H.dragB) * (gas > 0 ? 0.35 : 1);
    squat = g.solveLoad(springs, { dt: DT, aLong: acc, drive: t.drive, throttle: gas }).driveScale;
    v = Math.min(top, Math.max(0, v + acc * DT));
    dist += v * DT;
    time += DT;
    trace.push({ time, kmh, a: acc, thrust, engine, cap, gear, rev, shifting: shift > 0 });
    if (v >= top && metres === Infinity) break;
  }
  return { time, dist, kmh: v * 3.6, trace, reached: v * 3.6 >= to - 0.01, spin: trace.filter((x) => x.engine - x.cap > 1).length * DT };
}

/** The nine numbers. null where the car cannot do it at all. */
export function measure(g, t) {
  const all = drive(g, t, { to: t.topSpeedKmh - 1 });
  const cross = (kmh) => all.trace.find((x) => x.kmh >= kmh)?.time ?? null;
  // The hardest it ever shoves, and how fast it is going when it does.
  // Within one percent of the best counts as there: a cap that is flat for
  // forty km/h should not have its peak decided by the last decimal.
  const best = Math.max(...all.trace.map((x) => x.thrust));
  const peak = all.trace.find((x) => x.thrust >= best * 0.99);
  // Rolling: from a steady 80 with the foot off and the boost gone, in the
  // gear the car is in. The box is automatic, so that is third in most of
  // them and second in the two with the longest legs.
  const roll = drive(g, t, { from: 80, to: 120 });
  return {
    t60: cross(60), t100: cross(100), t200: cross(200),
    t80120: roll.time,
    m1000: drive(g, t, { metres: 1000 }).time,
    peak: best, peakAt: peak.kmh,
    answer: answerTime(g, t),
    limiter: g.rpmAt(t.engine, 1),
  };
}

/** Closed to full thrust: seconds until the car gives nine tenths of what it
 *  gives with everything up. */
export function answerTime(g, t) {
  const a = t.answer, p = g.newPush();
  let boost = 0;
  for (let i = 1; i < 120 * 8; i++) {
    g.stepPush(p, 1, DT, a, t.engine);
    if (t.boostMult) boost += (1 - boost) * Math.min(1, DT * t.spoolRate);
    const now = p.gas * g.boostShare(t.engine, p.spool) * (1 + boost * t.boostMult);
    if (now >= 0.9 * (1 + t.boostMult)) return i * DT;
  }
  return Infinity;
}
