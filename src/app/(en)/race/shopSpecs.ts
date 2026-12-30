import { zeroTo100For } from "@/game/accel";
import { handlingRating } from "@/game/handlingRating";
import type { TuneEffects } from "@/game/mods";
import { STREET_PAD } from "@/game/brakePads";

/**
 * The numbers the garage shows, and the bar each one is drawn on. `max` is
 * the best build in the game, measured, so a bar never pins at full while
 * there is still something to buy; on the inverted ones (0-100, weight) the
 * bar still grows as the car gets better.
 */
export interface Spec { key: SpecKey; label: string; short: string; min: number; max: number }
export type SpecKey =
  | "power" | "launch" | "top" | "brakes" | "grip" | "handling" | "weight"
  | "cold" | "rear" | "heat" | "slide" | "traction" | "roll" | "downforce" | "rain" | "damage" | "nos" | "spool" | "light";

export const SPECS: readonly Spec[] = [
  { key: "power", label: "POWER", short: "PWR", min: 0.6, max: 5.6 },
  { key: "launch", label: "0-100", short: "0-100", min: 12, max: 1.8 },
  { key: "top", label: "TOP SPEED", short: "TOP", min: 160, max: 460 },
  { key: "brakes", label: "BRAKING", short: "BRK", min: 15, max: 74 },
  { key: "grip", label: "GRIP", short: "GRIP", min: 8, max: 25.5 },
  // 1-10, from grip, downforce, steering response and understeer.
  { key: "handling", label: "HANDLING", short: "HDL", min: 1, max: 10 },
];
/** Kilos against the car as sold: the shop's seventh number. */
export const WEIGHT: Spec = { key: "weight", label: "WEIGHT", short: "KG", min: 120, max: -100 };

/** What a part can change that is not one of the seven. Shown only when it moves. */
export const EXTRA: readonly Spec[] = [
  { key: "cold", label: "COLD BITE", short: "COLD", min: 0.7, max: 1.15 },
  { key: "heat", label: "FADE LIMIT", short: "HEAT", min: 1, max: 9 },
  { key: "rear", label: "TURN-IN", short: "TURN", min: 0, max: 1 },
  { key: "traction", label: "TRACTION", short: "TRAC", min: 0.9, max: 1.4 },
  { key: "downforce", label: "DOWNFORCE", short: "AERO", min: 0, max: 3.8 },
  { key: "slide", label: "LESS SLIDE", short: "SLIDE", min: 1.2, max: 0.4 },
  { key: "roll", label: "LESS ROLL", short: "ROLL", min: 6.6, max: 1 },
  { key: "rain", label: "RAIN GRIP", short: "RAIN", min: -0.4, max: 0.8 },
  { key: "damage", label: "CRASH", short: "CRASH", min: 0, max: 0.6 },
  { key: "nos", label: "NITROUS", short: "NOS", min: 0, max: 100 },
  { key: "spool", label: "SPOOL", short: "SPOOL", min: 0.6, max: 3.8 },
  { key: "light", label: "LIGHT", short: "LIGHT", min: 1, max: 1.9 },
];

const REACH: Record<string, number> = { halogen: 1, xenon: 1.25, led: 1.45, laser: 1.9 };

/**
 * What the build will actually reach. The governor is the answer when the
 * car has the power to get there, so this reports whichever comes first.
 */
function topSpeedKmh(power: number, governorKmh: number): number {
  const limit = governorKmh / 3.6;
  const dragAtLimit = (0.0012 * limit * limit + 1.2) * 0.35;
  const headroom = 1 - dragAtLimit / (19 * power);
  const ceiling = Math.max(115, headroom > 0.08 ? limit / headroom : limit * 12);
  let lo = 0;
  let hi = ceiling;
  for (let i = 0; i < 40; i++) {
    const v = (lo + hi) / 2;
    const thrust = 19 * power * (1 - v / ceiling);
    const drag = (0.0012 * v * v + 1.2) * 0.35;
    if (thrust > drag) lo = v;
    else hi = v;
  }
  return Math.min(lo * 3.6, governorKmh);
}

export type SpecValues = Record<SpecKey, number>;

/** Every number, for any set of effects: the build as it stands, or the
 *  build with a part on it that has not been bought yet. */
export function specsOf(fx: TuneEffects): SpecValues {
  // Effective power counts the blower at full boost: what you feel.
  const power = fx.accelMult * (1 + fx.boostMult);
  return {
    power,
    // What THIS build does to a hundred, not what the card says.
    launch: zeroTo100For(fx),
    top: topSpeedKmh(power, fx.topSpeedKmh),
    // The kit's force with the pads working: what the brakes do once warm.
    brakes: fx.brakeForce * fx.pad.bite,
    grip: fx.gripAccel,
    handling: handlingRating(fx),
    weight: fx.engine.massKg - fx.ownEngine.massKg - fx.kgOff,
    // How much heat before fade: the disc's capacity times the pad's own limit.
    heat: fx.brakeThermalMult * (fx.pad.fadeStart / STREET_PAD.fadeStart),
    cold: fx.pad.bite * fx.pad.cold,
    rear: fx.pad.rear,
    slide: fx.slipMult,
    traction: fx.tractionMult,
    roll: fx.rollDegPerG,
    downforce: fx.downforce,
    rain: fx.wetKeep,
    damage: fx.crashResist,
    // The whole bottle, m/s: how hard times how long.
    nos: fx.hasNos ? fx.nos.shove * fx.nos.seconds + fx.nos.refill * 60 : 0,
    spool: fx.aspiration === "turbo" || fx.aspiration === "twin" ? fx.spoolRate : 0,
    light: REACH[fx.bulb] ?? 1,
  };
}

const pc = (v: number) => `${Math.round(v * 100)}%`;
export const FMT: Record<SpecKey, (v: number) => string> = {
  power: (v) => `${v.toFixed(2)}×`,
  launch: (v) => `${v.toFixed(1)}s`,
  top: (v) => `${Math.round(v)} km/h`,
  brakes: (v) => v.toFixed(1),
  grip: (v) => v.toFixed(1),
  handling: (v) => v.toFixed(1),
  weight: (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(Math.round(v))} kg`,
  heat: (v) => `×${v.toFixed(1)}`,
  cold: pc,
  rear: pc,
  slide: pc,
  traction: pc,
  roll: (v) => `${v.toFixed(1)}°`,
  downforce: (v) => v.toFixed(1),
  rain: pc,
  damage: pc,
  nos: (v) => String(Math.round(v)),
  spool: (v) => `×${v.toFixed(1)}`,
  light: (v) => `×${v.toFixed(2)}`,
};
/** The size of a change, without its sign. */
const STEP: Record<SpecKey, (v: number) => string> = {
  ...FMT,
  power: (v) => v.toFixed(2),
  launch: (v) => `${v.toFixed(2)}s`,
  top: (v) => String(Math.round(v)),
  weight: (v) => `${Math.round(v)} kg`,
  heat: (v) => v.toFixed(1),
  spool: (v) => v.toFixed(1),
  light: (v) => v.toFixed(2),
};

/** 0..1 along the spec's bar, whichever way round the bar runs. */
export const frac = (v: number, s: Spec) => Math.min(1, Math.max(0, (v - s.min) / (s.max - s.min)));

export interface Change { spec: Spec; from: number; to: number; text: string; better: boolean; size: number }

/** What moves between two builds, biggest first. */
export function changes(a: SpecValues, b: SpecValues, specs: readonly Spec[]): Change[] {
  const out: Change[] = [];
  for (const spec of specs) {
    const from = a[spec.key];
    const to = b[spec.key];
    const d = to - from;
    const text = STEP[spec.key](Math.abs(d));
    if (text === STEP[spec.key](0)) continue;
    const move = d / (spec.max - spec.min);
    out.push({ spec, from, to, text: `${d > 0 ? "+" : "−"}${text}`, better: move > 0, size: Math.abs(move) });
  }
  return out.sort((x, y) => y.size - x.size);
}

/** How much better a car is after a change, as one number, on this car's own
 *  bars. What "best for this car" is ranked by. */
export function gainOf(a: SpecValues, b: SpecValues): number {
  const W: Partial<Record<SpecKey, number>> = { power: 1, launch: 1, top: 0.6, brakes: 0.8, grip: 1, handling: 0.5 };
  let sum = 0.25 * (b.cold - a.cold); // a pad that is worse on the first stop has to pay for it
  for (const s of SPECS) sum += (W[s.key] ?? 0) * (frac(b[s.key], s) - frac(a[s.key], s));
  return sum;
}
