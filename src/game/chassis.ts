// What each car is made of, and how that makes it lean.
//
// Every car used to roll on one spring and one damper: a two-tonne pickup
// and a race-kitted hypercar swung over at the same speed, reached the
// same hard stop at 1.43 g, and differed only in how far they had gone.
// A body is a mass on springs, and one set of numbers decides both how
// far it goes and how fast it gets there:
//
//     lean per g  = g·h / (w²·k²)      w = 2π × its roll frequency
//
// h is how high the weight stands over the axis it rolls about and k how
// far from that axis it is spread. A car on stiffer springs is flatter AND
// quicker, a heavier one on the same springs leans further AND slower, and
// neither can be tuned without the other following. So the table below
// holds the car, and the lean falls out of it.

import type { KitLevel } from "./mods";

export type RollStyle = "sedan" | "zx" | "gtr" | "rx7" | "hatch" | "pony" | "pickup" | "super" | "suv" | "trike";

const G = 9.81;
const DEG = Math.PI / 180;

/** How much further than the real car the body goes. Real figures are read
 *  from the seat; these are read from six metres behind. */
const CHASE_GAIN = 1.3;

interface Body {
  /** Kerb mass this body's springs are sized for, kg. */
  kg: number;
  /** Height of the weight, and of the axis the body rolls about, metres. */
  cg: number;
  centre: number;
  /** How far the sprung mass is spread from its own middle, in roll, m. */
  spread: number;
  /** Roll frequency, Hz, and damping ratio, as it leaves the factory. */
  hz: number;
  zeta: number;
  /** The most it can lean before the springs are solid, degrees. */
  stop: number;
  /** Half the track and half the wheelbase, metres: what turns an angle
   *  into spring travel at a corner. */
  halfTrack: number;
  halfBase: number;
}

const BODY: Record<RollStyle, Body> = {
  // Tall, on springs sized for a load it is not carrying, with dampers to
  // match: the furthest over, the last to get there, and it rocks once.
  pickup: { kg: 1950, cg: 0.7, centre: 0.25, spread: 0.7, hz: 1.32, zeta: 0.53, stop: 9.3, halfTrack: 0.89, halfBase: 1.67 },
  suv: { kg: 2000, cg: 0.7, centre: 0.2, spread: 0.68, hz: 1.48, zeta: 0.56, stop: 8.3, halfTrack: 0.9, halfBase: 1.45 },
  // Road cars, which take a set you can see.
  sedan: { kg: 1520, cg: 0.55, centre: 0.13, spread: 0.6, hz: 1.64, zeta: 0.6, stop: 7.9, halfTrack: 0.93, halfBase: 1.51 },
  hatch: { kg: 1200, cg: 0.54, centre: 0.12, spread: 0.57, hz: 1.78, zeta: 0.62, stop: 7.4, halfTrack: 0.91, halfBase: 1.35 },
  pony: { kg: 1560, cg: 0.52, centre: 0.15, spread: 0.6, hz: 1.85, zeta: 0.61, stop: 5.9, halfTrack: 0.97, halfBase: 1.28 },
  // Low, wide coupes.
  zx: { kg: 1520, cg: 0.47, centre: 0.1, spread: 0.57, hz: 2.05, zeta: 0.64, stop: 4.9, halfTrack: 0.86, halfBase: 1.47 },
  rx7: { kg: 1270, cg: 0.46, centre: 0.1, spread: 0.55, hz: 2.15, zeta: 0.64, stop: 4.7, halfTrack: 0.94, halfBase: 1.1 },
  gtr: { kg: 1550, cg: 0.49, centre: 0.11, spread: 0.58, hz: 2.05, zeta: 0.64, stop: 5, halfTrack: 0.86, halfBase: 1.4 },
  // The weight low and between the axles.
  super: { kg: 1450, cg: 0.43, centre: 0.09, spread: 0.55, hz: 2.2, zeta: 0.68, stop: 4.3, halfTrack: 1.05, halfBase: 1.28 },
  // Three wheels, two metres of rear track, and the whole car carried on tyres
  // over a metre across, so the axis it rolls about is high. Its stop is what
  // its bodywork allows: past three degrees a rear tyre reaches the well and
  // the nose tyre its own arms (tests/demonhunter.mjs).
  trike: { kg: 1280, cg: 0.53, centre: 0.25, spread: 0.56, hz: 2.1, zeta: 0.7, stop: 3.75, halfTrack: 0.99, halfBase: 2.05 },
};

/** Kerb mass of each car in the showroom, kg, from the real machine it
 *  stands for. A car not listed weighs what its body style does. */
export const KERB_KG: Readonly<Record<string, number>> = {
  "black-demon": 1280,
  "zeta-300-gtr": 1720,
  "efreet-rx-kai": 1240,
  "sahara-v12": 1890,
  "falcon-720": 1430,
  "storm-s8": 1520,
  "anniversary-30": 1560,
  "kaiju-r": 1590,
  "efreet-rx": 1290,
  "zeta-300": 1560,
  "gulf-coupe-rs": 1330,
  "salmiya-turbo": 1500,
  "hawally-2t": 1780,
  "deera-sedan": 1480,
  "jahra-pickup": 2050,
  "sharq-hatch": 1130,
  "wain-special": 1650,
};

/** Roll stiffness of a wide-body kit, whose springs and bars come with
 *  it, and of coilovers. 1.54 is 35% less lean and 24% quicker. */
const KIT_STIFFNESS: Record<KitLevel, number> = { street: 1, sport: 1.18, attack: 1.39 };
const COILOVER_STIFFNESS = 1.54;
/** Their dampers are matched to them. */
const KIT_DAMPING: Record<KitLevel, number> = { street: 0, sport: 0.04, attack: 0.08 };
const COILOVER_DAMPING = 0.06;
const ZETA_MAX = 0.82;

/** How one car's body moves, solved once and read every frame. */
export interface RollSpec {
  /** Lean per g while the springs are free, radians. */
  perG: number;
  /** The most the lean closes on however hard it corners, radians. */
  max: number;
  /** Roll: natural frequency in rad/s and damping ratio. */
  w: number;
  zeta: number;
  /** The same for the nose going down and coming up. */
  pitchW: number;
  pitchZeta: number;
  /** Height of the roll axis over the road, metres. */
  centre: number;
  /** Sideways give of the tyres and bushes, metres per g, and how fast it
   *  is taken up, 1/s. */
  sway: number;
  swayRate: number;
  halfTrack: number;
  halfBase: number;
}

/** The part of a car record this reads. */
export interface RollCar {
  id?: string;
  style?: Exclude<RollStyle, "trike">;
  kit?: KitLevel;
  trike?: boolean;
  factoryBuild?: readonly string[];
}

const stiffness = (kit: KitLevel, coilovers: boolean) => KIT_STIFFNESS[kit] * (coilovers ? COILOVER_STIFFNESS : 1);

/**
 * How far a body style can lean, radians. Stiffer springs run shorter
 * travel, so a kit or coilovers bring the stop in as well as the lean.
 */
export function rollMaxFor(style: RollStyle = "sedan", kit: KitLevel = "street", coilovers = false): number {
  return BODY[style].stop * DEG * Math.pow(stiffness(kit, coilovers), -0.4);
}

/**
 * How this car leans: the body it is built on, what it weighs, its kit and
 * its suspension. One law for the player's tune, every rival, the traffic
 * and every remote player, each from their own car. `coilovers` left out is
 * whatever the car is sold with.
 */
export function rollSpecFor(car: RollCar = {}, coilovers = car.factoryBuild?.includes("coilovers") ?? false): RollSpec {
  const style: RollStyle = car.trike ? "trike" : car.style ?? "sedan";
  const kit = car.kit ?? "street";
  const b = BODY[style];
  const s = stiffness(kit, coilovers);
  const load = (KERB_KG[car.id ?? ""] ?? b.kg) / b.kg;
  const arm = b.cg - b.centre;
  const w0 = 2 * Math.PI * b.hz;
  const w = w0 * Math.sqrt(s / load);
  const zeta = Math.min(ZETA_MAX, (b.zeta + KIT_DAMPING[kit] + (coilovers ? COILOVER_DAMPING : 0)) / Math.sqrt(load));
  // Sideways, a body is three and a half times as stiff as it is in roll.
  const wSway = 3.5 * w;
  return {
    perG: (CHASE_GAIN * G * arm) / (w * w * (b.spread * b.spread + arm * arm)),
    max: rollMaxFor(style, kit, coilovers),
    w,
    zeta,
    pitchW: 2 * Math.PI * 1.25 + 0.3 * w,
    pitchZeta: Math.min(0.85, zeta + 0.12),
    centre: b.centre,
    sway: G / (wSway * wSway),
    swayRate: wSway,
    halfTrack: b.halfTrack,
    halfBase: b.halfBase,
  };
}
