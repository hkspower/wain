// Gearbox shift points by speed (km/h) — single source of truth for the
// HUD tach/gear readout, the engine-sound RPM model, and the torque
// curve the physics reads. Deliberately free of three.js imports so the
// HUD can use it without pulling in the engine.
export const GEARS = [0, 55, 95, 145, 200, 260, 320];

/**
 * A car's own gearbox. Six gears like GEARS, cut for the car (carpower.ts).
 */
export interface GearBox {
  /** km/h each gear starts at, and where the last one ends: GEARS' shape. */
  at: readonly number[];
  /** How hard each gear pulls against the others, first to top. A short
   *  gear multiplies the engine more than a tall one; how much more is the
   *  spread. Absent is 1 in every gear, which is what the game had. */
  pull?: readonly number[];
}

/**
 * The speed at which the box changes UP out of gear `g`, in km/h.
 *
 * GEARS gives every gear the same span for every car. What differs is
 * how far up its own rev band an engine is taken before the change —
 * see EngineSpec.shiftAt — so the shift point is the bottom of the gear
 * plus that fraction of its span. At shiftAt 1 this is exactly
 * GEARS[g + 1], which is what the box did for every engine before it
 * had any opinion about them.
 */
export function upshiftAt(gear: number, shiftAt = 1, gears: readonly number[] = GEARS): number {
  const g = Math.min(Math.max(gear, 0), gears.length - 2);
  return gears[g] + (gears[g + 1] - gears[g]) * Math.min(1, Math.max(0.5, shiftAt));
}

/** Which gear the box would be in at this speed. 0-indexed: 0 is first. */
export function gearAt(speedKmh: number): number {
  let g = 0;
  while (g < GEARS.length - 2 && speedKmh >= GEARS[g + 1]) g++;
  return g;
}

/**
 * Where the needle sits inside the current gear, 0..1 — idle-ish at the
 * bottom of a gear, on the limiter at the top.
 *
 * This lives here, once, because three separate places need the answer
 * and they must not disagree: the tacho the player reads, the note the
 * engine makes, and the torque the sim applies. Two of those used to
 * carry their own copy of the arithmetic.
 *
 * The floor is not zero. A gearbox never lets an engine fall to idle
 * while it is driving — that is what a clutch and a first gear are for —
 * so the bottom of every gear is a genuine 12% of the range, and the
 * torque curve is never asked about revs the car cannot actually be at.
 */
export function revFraction(speedKmh: number): number {
  return revFractionIn(gearAt(speedKmh), speedKmh);
}

/**
 * The same answer for a gear the caller already knows it is in.
 *
 * The engine holds its own gear, because a box that re-derives the gear
 * from speed every frame changes its mind twice a frame when the car
 * sits on a boundary — and once a shift costs time and torque, that
 * flutter stops being a cosmetic wobble on the needle and becomes a car
 * that cannot accelerate through 55 km/h. So the engine keeps the gear
 * with hysteresis and asks for the revs in THAT gear, and this stays the
 * one place the arithmetic lives.
 *
 * `land` is where the engine sits as the gear is taken, 0..1. It is the
 * engine's business (engines.ts landingRev), the way the change UP is:
 * a 1.6 that only pulls near its redline comes with a box that keeps it
 * there. Left at 0, every gear starts from the 12%.
 *
 * `gears` is the box of the car that is asking (carpower.ts). Left out, it
 * is the GEARS every car used to share.
 */
export function revFractionIn(gear: number, speedKmh: number, land = 0, gears: readonly number[] = GEARS): number {
  const g = Math.min(Math.max(gear, 0), gears.length - 2);
  const through = (speedKmh - gears[g]) / (gears[g + 1] - gears[g]);
  return Math.min(1, Math.max(0.12, land, land + (1 - land) * through));
}
