/**
 * Brake pads: how the brakes behave, as opposed to how much they can do.
 *
 * The kits in the "brakes" slot are discs and calipers: they set the force
 * and how much heat the metal takes. A pad sits between that and the foot,
 * and it is a trade every time. What works stone cold gives up when it is
 * hot, and what laughs at the heat does nothing on the first stop.
 *
 * Two temperatures, because they are two different things:
 *
 *   the pad's own face   warms inside a single stop and cools in seconds.
 *                        It decides BITE. It does not care how big the disc
 *                        is, so a track pad wakes up on any car.
 *   the disc             warms over several stops (brakes.ts, s.temp), and
 *                        a bigger kit warms slower. It decides FADE.
 *
 * All of it goes through solveBrakes, so a stop in the game, the foot on the
 * pedal and the shop's numbers cannot disagree.
 */
export interface PadSpec {
  /** Force once the pad is working, against the free pad. */
  bite: number;
  /** The share of that bite it has stone cold. 1 is all of it. */
  cold: number;
  /** Face temperature, °C above ambient, where the full bite arrives. */
  warmAt: number;
  /** Disc temperature where it starts to fade, and where it is finished. */
  fadeStart: number;
  fadeFull: number;
  /** The most it can lose. */
  fadeMax: number;
  /** How much of the work the back wheels are given beyond their share:
   *  0 for every ordinary pad. It turns the car, and it costs distance. */
  rear: number;
}

/** What every car comes with, and what an empty slot means. Cold, a stop on
 *  it is the stop the game always had; it is the first to go off when hot. */
export const STREET_PAD: PadSpec = { bite: 1, cold: 1, warmAt: 1, fadeStart: 135, fadeFull: 340, fadeMax: 0.5, rear: 0 };

export const PADS: Readonly<Record<string, PadSpec>> = {
  "pads-street": STREET_PAD,
  "pads-ceramic": { bite: 1.05, cold: 1, warmAt: 1, fadeStart: 175, fadeFull: 520, fadeMax: 0.4, rear: 0 },
  "pads-sport": { bite: 1.13, cold: 0.82, warmAt: 85, fadeStart: 190, fadeFull: 520, fadeMax: 0.42, rear: 0 },
  "pads-track": { bite: 1.26, cold: 0.64, warmAt: 200, fadeStart: 165, fadeFull: 400, fadeMax: 0.5, rear: 0 },
  "pads-endurance": { bite: 1.16, cold: 0.78, warmAt: 120, fadeStart: 420, fadeFull: 1000, fadeMax: 0.2, rear: 0 },
  "pads-drift": { bite: 1.02, cold: 0.95, warmAt: 60, fadeStart: 200, fadeFull: 620, fadeMax: 0.42, rear: 0.7 },
};

/** Face heat per m²/s³ of braking, and the share of it lost each second. */
const FACE_HEAT = 0.25;
const FACE_COOL = 0.045;
/** Distance the rear bias costs: tyres asked to do the wrong share. */
const REAR_COST = 0.07;

/** The pad's bite right now, as a multiple of the kit's force. */
export function biteNow(p: PadSpec, face: number): number {
  return p.bite * (p.cold + (1 - p.cold) * Math.min(1, Math.max(0, face) / p.warmAt));
}
export function padFade(p: PadSpec, disc: number): number {
  return Math.min(1, Math.max(0, (disc - p.fadeStart) / (p.fadeFull - p.fadeStart))) * p.fadeMax;
}
export function rearCost(p: PadSpec): number {
  return 1 - p.rear * REAR_COST;
}
export function warmFace(face: number, decel: number, speed: number, dt: number): number {
  return Math.max(0, face + (decel * speed * FACE_HEAT - face * FACE_COOL) * dt);
}
