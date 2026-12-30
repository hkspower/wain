// How each car pulls. One record per car, all of it in this file.
//
// THE PROBLEM
//
// The cards said seventeen different things and the seat of your trousers
// said four. Every car's 0-100 and top speed were its own, but the push in
// between came straight off the engine, and the nine cars in the showroom
// shared four of those: one V8 drove the Demon Hunter, the Sahara, the
// Falcon and the pickup truck. They changed up at the same speeds, took
// the same fifth of a second over it, answered the gas on the same frame
// and slowed the same way when you let go.
//
// WHAT A RECORD CHANGES
//
//   engine   this car's own version of its engine: where in the revs the
//            push lives, where the revs stop, and the turbo it was built
//            with. It belongs to the block, so an engine out of the shop
//            replaces it and brings its own curve.
//   box      the gearbox: where each gear ends, and how much harder the low
//            ones pull than the tall ones.
//   answer   how the car takes the pedal: how fast the push follows your
//            foot, how fast the revs move, how hard it slows on a lift, how
//            long a change takes. These stay with the car whatever engine
//            goes into it.
//
// WHAT IT DOES NOT CHANGE
//
// The card. accel.ts solves the thrust WITH all of this in it, so a car
// with a second of lag is given the thrust to make its 0-100 anyway, and
// the governor still ends the run at the speed on the card. A record moves
// the push around. It never hands any out.

import type { GearBox } from "./gears";
import { getEngine, type EngineSpec } from "./engines";

export interface Answer {
  /** 1/s. How fast the push follows the pedal down; 90% is there in 2.3 of
   *  these. Lifting off is instant in every car: a pedal that kept pushing
   *  after you let go would be a fault, and it would spoil the brakes. */
  pickup: number;
  /** How quickly the revs move against the fleet's old figure: over 1 is a
   *  light flywheel, under 1 a heavy one. What you see and hear, not push. */
  flywheel: number;
  /** Engine braking on a lift, against HANDLING.engineBrakeK. Not over 1.4:
   *  past that a lift reads as a brake light to everyone else (pedal.ts). */
  engineBrake: number;
  /** Seconds an upshift takes. */
  shift: number;
  /** How much faster than its catalogue figure a turbo KIT builds boost in
   *  this car. Only the cars that are delivered with a kit say anything. */
  kit?: number;
}

/** What a car may change about its engine. Not the power, the weight or the
 *  price: those are what the card, the grip and the shop are built on. */
type OwnVersion = Partial<
  Pick<
    EngineSpec,
    | "name" | "ar" | "litres" | "idleRpm" | "redlineRpm" | "shiftAt"
    | "peakAt" | "breadth" | "floor" | "clutchAt" | "turbo"
    | "subMix" | "lopeDepth" | "voice"
  >
>;

export interface CarPower {
  engine: OwnVersion;
  box: GearBox;
  answer: Answer;
}

/** A car with no record: what every car did before this file. */
export const PLAIN_ANSWER: Answer = { pickup: Infinity, flywheel: 1, engineBrake: 1, shift: 0.22 };

// Written together, because every figure here is only worth anything against
// the ones around it. tests/carpower.mjs drives all of them and fails when
// two cars in the showroom come within ten percent of each other on more
// than two of the nine things it measures. The lines a player reads are in
// mods.ts (pulls), beside each car.
export const CAR_POWER: Readonly<Record<string, CarPower>> = {
  // Blown: the boost is there before the foot is down, the curve is flat,
  // and the tall gears pull harder than the short ones. Its slicks hold all
  // of it on a dry road, just. In the rain they do not.
  "black-demon": {
    engine: { redlineRpm: 6400, idleRpm: 850, shiftAt: 0.96, peakAt: 0.4, breadth: 0.5, floor: 0.75 },
    box: { at: [0, 88, 146, 212, 288, 372, 475], pull: [1, 1.14, 1.34, 1.4, 1.38, 1.36] },
    answer: { pickup: 30, flywheel: 1.25, engineBrake: 1.35, shift: 0.12, kit: 5 },
  },
  // Four driven wheels and a first gear cut for them, then two turbos that
  // land in the middle of the revs. Changes faster than you can hear.
  "zeta-300-gtr": {
    engine: { redlineRpm: 7400, peakAt: 0.55, breadth: 0.24, floor: 0.5, turbo: { share: 0.2, rate: 7, kick: 2 } },
    box: { at: [0, 66, 116, 176, 246, 330, 465], pull: [1.32, 1, 1.04, 1.06, 1.06, 1.06] },
    answer: { pickup: 24, flywheel: 1.1, engineBrake: 1.1, shift: 0.09 },
  },
  // First gear goes to 122. It leaves gently, climbs all the way up it, and
  // coasts when you lift.
  "sahara-v12": {
    engine: { clutchAt: 0.5 },
    box: { at: [0, 122, 186, 248, 312, 380, 455], pull: [1, 1.02, 1.06, 1.1, 1.14, 1.16] },
    answer: { pickup: 17, flywheel: 1.35, engineBrake: 0.8, shift: 0.18 },
  },
  // The same V8, small, light and flat-plane: no wait at all, more first gear
  // than two tyres can hold, and 8,800 at the top of every one.
  "falcon-720": {
    engine: { litres: 4.2, redlineRpm: 8800, idleRpm: 950, shiftAt: 1, peakAt: 0.88, breadth: 0.34, floor: 0.6, subMix: 0.16, lopeDepth: 0, voice: "v8-40fp" },
    box: { at: [0, 62, 104, 152, 208, 275, 425], pull: [1.8, 1.1, 1.08, 1.18, 1.28, 1.3] },
    answer: { pickup: 48, flywheel: 1.6, engineBrake: 1.25, shift: 0.07 },
  },
  // The big single. A second and more of nothing, then six tenths of the
  // engine at once. The boost holds through a change and goes on a lift.
  "kaiju-r": {
    engine: { redlineRpm: 7800, peakAt: 0.74, breadth: 0.24, floor: 0.34, turbo: { share: 0.6, rate: 2.2, kick: 2.6 } },
    box: { at: [0, 62, 106, 156, 212, 276, 374], pull: [1.1, 0.95, 0.88, 0.86, 0.85, 0.85] },
    answer: { pickup: 14, flywheel: 0.95, engineBrake: 1.1, shift: 0.22 },
  },
  // Long gears, a curve like a table, and a clutch foot in no hurry.
  "zeta-300": {
    engine: { redlineRpm: 6700, peakAt: 0.5, breadth: 0.5, floor: 0.74, shiftAt: 0.95, turbo: { share: 0.18, rate: 6, kick: 1 } },
    box: { at: [0, 78, 132, 190, 248, 300, 360] },
    answer: { pickup: 10, flywheel: 0.8, engineBrake: 0.85, shift: 0.3 },
  },
  // A small turbo with a bump in the middle and a shelf either side of it.
  "hawally-2t": {
    engine: { redlineRpm: 6300, shiftAt: 0.9, peakAt: 0.42, breadth: 0.17, floor: 0.6, turbo: { share: 0.35, rate: 4.4, kick: 1.5 } },
    box: { at: [0, 52, 94, 142, 192, 246, 315], pull: [1.1, 1, 1, 1, 1, 1] },
    answer: { pickup: 13, flywheel: 0.9, engineBrake: 0.95, shift: 0.24 },
  },
  // A truck's 5.7: all of it at idle, none of it past 4,900, and a first gear
  // that lights the back tyres once it has thought about it.
  "jahra-pickup": {
    engine: { redlineRpm: 4900, idleRpm: 650, shiftAt: 0.86, peakAt: 0.14, breadth: 0.32, floor: 0.4 },
    box: { at: [0, 40, 72, 110, 154, 206, 270], pull: [2, 1.2, 1.02, 1.12, 1.35, 1.35] },
    answer: { pickup: 4.7, flywheel: 0.6, engineBrake: 1.3, shift: 0.36 },
  },
  // Nothing under half revs, off the line or anywhere else. Short gears, so
  // it is never long until the good part.
  "sharq-hatch": {
    engine: { redlineRpm: 8600, peakAt: 0.93, breadth: 0.24, floor: 0.38, clutchAt: 0.55 },
    box: { at: [0, 46, 80, 116, 154, 194, 264], pull: [1.15, 1, 0.92, 0.88, 0.9, 1] },
    answer: { pickup: 15, flywheel: 1.15, engineBrake: 1.2, shift: 0.26 },
  },
  // The lightest flywheel but the Falcon's, and the push at the far end.
  "efreet-rx-kai": {
    engine: { redlineRpm: 8300, peakAt: 0.82, breadth: 0.26, floor: 0.4, turbo: { share: 0.3, rate: 5, kick: 1.6 } },
    box: { at: [0, 80, 132, 188, 250, 325, 464] },
    answer: { pickup: 26, flywheel: 1.4, engineBrake: 0.85, shift: 0.12 },
  },
  // A big saloon on an automatic: early, wide and unhurried.
  "storm-s8": {
    engine: { redlineRpm: 6600, shiftAt: 0.92, peakAt: 0.4, breadth: 0.5, floor: 0.72, turbo: { share: 0.12, rate: 6, kick: 1 } },
    box: { at: [0, 58, 98, 146, 200, 266, 396], pull: [1.2, 1.05, 1, 1, 1, 1] },
    answer: { pickup: 12, flywheel: 0.75, engineBrake: 0.8, shift: 0.16 },
  },
  // A pony car: short first gear, live axle, slow lever, and a big engine
  // that holds the car back the moment you lift.
  "anniversary-30": {
    engine: { redlineRpm: 6500, shiftAt: 0.92, peakAt: 0.5, breadth: 0.34, floor: 0.5 },
    box: { at: [0, 66, 112, 166, 224, 285, 362], pull: [1.45, 1.05, 1, 1, 1, 1] },
    answer: { pickup: 16, flywheel: 0.85, engineBrake: 1.35, shift: 0.3 },
  },
  // No turbo and nothing in the way of the pedal. More with every rev.
  "efreet-rx": {
    engine: { redlineRpm: 8200, peakAt: 0.8, breadth: 0.36, floor: 0.42 },
    box: { at: [0, 60, 100, 148, 204, 264, 356] },
    answer: { pickup: 26, flywheel: 1.35, engineBrake: 1.15, shift: 0.2 },
  },
  // The Hawally's engine with the wick up: harder, sooner, through the front.
  "gulf-coupe-rs": {
    engine: { redlineRpm: 6900, shiftAt: 0.94, peakAt: 0.5, breadth: 0.2, floor: 0.5, turbo: { share: 0.35, rate: 6, kick: 1.4 } },
    box: { at: [0, 54, 94, 142, 196, 252, 346] },
    answer: { pickup: 19, flywheel: 1.1, engineBrake: 1.05, shift: 0.17 },
  },
  // More turbo than engine. The Kaiju's trick, on front wheels.
  "salmiya-turbo": {
    engine: { redlineRpm: 7200, shiftAt: 0.95, peakAt: 0.62, breadth: 0.2, floor: 0.42, turbo: { share: 0.5, rate: 2.8, kick: 2.2 } },
    box: { at: [0, 58, 100, 150, 204, 258, 320] },
    answer: { pickup: 14, flywheel: 0.95, engineBrake: 1, shift: 0.22 },
  },
  // Half asleep, on purpose.
  "deera-sedan": {
    engine: { redlineRpm: 6000, shiftAt: 0.82, peakAt: 0.36, breadth: 0.36, floor: 0.66, turbo: { share: 0.15, rate: 5, kick: 1 } },
    box: { at: [0, 50, 88, 134, 184, 236, 300] },
    answer: { pickup: 6.5, flywheel: 0.7, engineBrake: 0.75, shift: 0.32 },
  },
  // The free car. Old, heavy to spin up, and best near the top of the dial.
  "wain-special": {
    engine: { redlineRpm: 7300, peakAt: 0.84, breadth: 0.3, floor: 0.36, clutchAt: 0.7 },
    box: { at: [0, 52, 92, 136, 184, 224, 262], pull: [1, 1, 1.05, 1.08, 1.08, 1.08] },
    answer: { pickup: 9, flywheel: 0.85, engineBrake: 1.1, shift: 0.3 },
  },
};

const own = new Map<string, EngineSpec>();
/** The engine a car is built with, in this car's own version of it. */
export function ownEngineOf(car: { id: string; engine: string }): EngineSpec {
  let e = own.get(car.id);
  if (!e) {
    const p = CAR_POWER[car.id];
    const base = getEngine(car.engine);
    e = p ? { ...base, ...p.engine, box: p.box } : base;
    own.set(car.id, e);
  }
  return e;
}

/** An engine out of the shop, as it runs in this car: its own curve and its
 *  own redline, through the gearbox that is already there. */
export function swappedInto(car: { id: string; engine: string }, id: string): EngineSpec {
  const e = getEngine(id);
  const p = CAR_POWER[car.id];
  return p ? { ...e, box: p.box } : e;
}

export function answerOf(carId: string): Answer {
  return CAR_POWER[carId]?.answer ?? PLAIN_ANSWER;
}

// ------------------------------------------------ the pedal, each frame

export interface Push {
  /** 0..1 of the pedal that has reached the wheels. */
  gas: number;
  /** 0..1 of the factory turbo's boost. */
  spool: number;
}

export function newPush(): Push {
  return { gas: 0, spool: 0 };
}

/**
 * One frame of the engine answering the pedal, exact over the frame so a
 * phone at 30 and a desktop at 144 get the same car.
 *
 * The boost holds through a gear change (the foot never moved) and goes
 * twice as fast as it came when you lift, which is why a car like the
 * Kaiju is quick for the driver who keeps their foot in it.
 */
export function stepPush(p: Push, throttle: number, dt: number, a: Answer, e: EngineSpec): Push {
  if (!(dt > 0)) return p;
  p.gas = throttle <= p.gas ? throttle : throttle + (p.gas - throttle) * Math.exp(-a.pickup * dt);
  if (e.turbo) {
    const want = Math.min(1, throttle * 2);
    p.spool = want + (p.spool - want) * Math.exp(-e.turbo.rate * (want < p.spool ? 2 : 1) * dt);
  }
  return p;
}
