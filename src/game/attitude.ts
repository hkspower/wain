// How a shell moves on its springs. One law, every car, each with its own
// numbers.
//
// The player's body, a rival's and the forty-six civilians' all go through
// this. The numbers are the car's own (chassis.ts): how far it leans per g,
// how fast, how well damped, and where it stops.
//
// What the old law got wrong, all of it visible from the chase camera:
//
//   ONE SPEED    one spring and damper for every car, so a pickup and a
//                hypercar rocked at the same 1.55 Hz.
//   A HARD STOP  the lean was clamped at 1.43 g. The fast cars corner at
//                two and three times that, so they sat at a flat limit and
//                the body said nothing about how hard they were working.
//   THE TARMAC   the shell turned about a line on the road, which dragged
//                every wheel sideways with it. A body rolls about an axis
//                of its own, well above the road.
//   THE CLOCK    the step was clamped at 1/30 s, so at 20 fps every body
//                moved in slow motion.

import type { RollSpec } from "./chassis";
import { HANDLING } from "./handling";

export interface Attitude {
  /** Body roll, radians, as written to the shell's rotation.z. Leans OUT
   *  of the corner: the sign is asserted in tests/body.mjs. */
  roll: number;
  /** Body pitch, radians, as written to the shell's rotation.x. Positive
   *  is the nose down. */
  pitch: number;
  rollVel: number;
  pitchVel: number;
  /** How far the tyres and bushes have let the shell move sideways, metres
   *  along its own +x. Outward, like the lean. */
  sway: number;
}

/**
 * The constants every car shares, named once.
 */
export const ATTITUDE = {
  /** The stop itself, over the limit: what an overshoot may use. */
  rollOver: 1.1,
  /** Radians of pitch per m/s² of longitudinal acceleration. */
  pitchPerAccel: 0.0039,
  /** The nose-down clamp: braking. */
  pitchDiveMax: 0.045,
  /** The nose-up clamp: launching. Less than the dive, because squat is
   *  stiffer than dive on any car with an engine over the driven axle. */
  pitchSquatMax: -0.033,
  /** Slowing or pulling in a corner puts a second load on a wheel that is
   *  already carrying the corner, and the spring under it gives more than
   *  the two would one at a time. Per g of the other. */
  rollPerLongG: 0.1,
  pitchPerLatG: 0.12,
  /** Travel kept back from the suspension's stroke, metres. */
  strokeKeep: 0.006,
  /** The longest step taken, seconds: a hitch, not a frame rate. */
  maxStep: 0.25,
} as const;

const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);

/** How the springs run out. `u` is the lean the force asks for over the most
 *  this car has: the answer follows it while there is travel left, bends
 *  over as the limit comes, and never quite stops growing. */
export function softLimit(u: number): number {
  const a = Math.abs(u);
  return u / Math.cbrt(1 + a * a * a);
}

/**
 * Lateral acceleration from what a car is doing: the rate at which its
 * direction of TRAVEL turns, times its speed. The road's curvature and
 * the change in slip angle are the two halves, and both are bookkeeping
 * a car already has rather than a new force.
 */
export function lateralAccel(curvature: number, speed: number, betaRate: number): number {
  return (curvature * speed + betaRate) * speed;
}

/**
 * A damped spring over one frame, solved rather than stepped: the same
 * answer at 20 frames a second as at 144. `out` carries the position and
 * then the velocity.
 */
const out = { x: 0, v: 0 };
function spring(x: number, v: number, target: number, w: number, zeta: number, dt: number): void {
  const wd = w * Math.sqrt(1 - zeta * zeta);
  const decay = Math.exp(-zeta * w * dt);
  const c = Math.cos(wd * dt);
  const s = Math.sin(wd * dt) / wd;
  const x0 = x - target;
  out.x = target + decay * (x0 * c + (v + zeta * w * x0) * s);
  out.v = decay * (v * c - (w * w * x0 + zeta * w * v) * s);
}

/**
 * One frame of the body.
 *
 * `diveMax` is how far this car's nose may drop, radians, where it is not
 * the fleet's `pitchDiveMax`. All of it is visual: the load transfer that
 * decides grip is its own state (grip.ts pitchG), which this does not touch.
 */
export function stepAttitude(
  a: Attitude,
  latAccel: number,
  longAccel: number,
  spec: RollSpec,
  dt: number,
  diveMax: number = ATTITUDE.pitchDiveMax
): void {
  const A = ATTITUDE;
  const step = Math.min(dt, A.maxStep);
  if (!(step > 0)) return;
  const latG = latAccel / 9.81;
  const longG = longAccel / 9.81;

  const pitchTarget = clamp(
    -longAccel * A.pitchPerAccel * (1 + A.pitchPerLatG * Math.min(1, Math.abs(latG))),
    A.pitchSquatMax,
    diveMax
  );
  spring(a.pitch, a.pitchVel, pitchTarget, spec.pitchW, spec.pitchZeta, step);
  a.pitch = out.x;
  a.pitchVel = out.v;

  // The outside corner carries the lean and the dive on one spring, so a
  // nose that is down leaves less of it for the corner.
  const room = HANDLING.suspStrokeM - A.strokeKeep - Math.abs(Math.sin(a.pitch)) * spec.halfBase;
  const max = Math.min(spec.max, room / (spec.halfTrack * A.rollOver));
  const want = (-latG * (1 + A.rollPerLongG * Math.min(1, Math.abs(longG))) * spec.perG) / max;
  const rollTarget = softLimit(want) * max;
  spring(a.roll, a.rollVel, rollTarget, spec.w, spec.zeta, step);
  a.roll = out.x;
  a.rollVel = out.v;
  // The stop. Only a hard flick in a soft car gets here, near the top of
  // its swing where it is barely moving.
  const stop = max * A.rollOver;
  if (Math.abs(a.roll) > stop) {
    a.roll = Math.sign(a.roll) * stop;
    if (a.rollVel * a.roll > 0) a.rollVel = 0;
  }

  // Sideways give, on the force the springs feel and taken up sooner than
  // the lean: the body steps out, then leans.
  a.sway += ((-rollTarget / spec.perG) * spec.sway - a.sway) * (1 - Math.exp(-spec.swayRate * step));
}

/**
 * How far the shell stands off the car's centreline, metres along its own
 * +x. The shell is drawn turning about a line on the road; this moves it to
 * where turning about the car's own roll axis would leave it, plus the give.
 * The wheels do not go with it (suspension.ts `shift`).
 */
export function shellShift(a: Attitude, spec: RollSpec): number {
  return spec.centre * Math.sin(a.roll) + a.sway;
}

/**
 * The peak a step input reaches, as a multiple of the target:
 * 1 + exp(−πζ/√(1−ζ²)). The suspension stroke has to cover the overshoot,
 * so the test derives it here rather than assuming the target is the peak.
 */
export function overshootOf(zeta: number): number {
  if (zeta >= 1) return 1;
  return 1 + Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta));
}
