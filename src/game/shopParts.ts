/**
 * What the bigger mod shop's parts do.
 *
 * The parts themselves are listed in mods.ts, where every tool that reads the
 * catalogue looks for them. What each one is WORTH is here, summed into one
 * object that computeEffects folds in at a handful of marked lines, so a new
 * part is a line in this file and not another branch in that one.
 *
 * The sizes are held by tests/modshop.mjs: fitted all at once they still leave
 * every car under 30,000 KD at least 3% behind a standard Demon Hunter in 0-100,
 * stopping, grip and top speed.
 */
import type { WheelFinish } from "./cars";
import { PADS, STREET_PAD, type PadSpec } from "./brakePads";

/** What a nitrous kit does: the shove in m/s², how long a full bottle
 *  lasts, and how much of it comes back each second. */
export interface NosKit { shove: number; seconds: number; refill: number }
/** The first kit, and what the engine did for everybody before there was
 *  a choice: 14 m/s² for 3 s, back in about 17. */
export const NOS_KIT: NosKit = { shove: 14, seconds: 3, refill: 0.06 };
export const NOS_BOTTLES: Readonly<Record<string, NosKit>> = {
  "nos-long": { shove: 14, seconds: 5, refill: 1 / 22 },
  "nos-shot": { shove: 20, seconds: 2.2, refill: 0.06 },
  "nos-twin": { shove: 16, seconds: 6, refill: 1 / 24 },
};

/** The finish each set of wheels puts on the car's own rim design. */
export const RIMS_OF_PART: Readonly<Record<string, WheelFinish>> = {
  "rims-steel": "steel",
  "rims-silver": "silver",
  "rims-bronze": "bronze",
  "rims-black": "black",
  "rims-white": "white",
  "rims-red": "red",
};

/**
 * What an EMPTY slot is running, where the shop sells the same thing by name.
 * Not in a save and never bought: a car with nothing in "pads" is on the
 * street pads, so the shop shows them fitted instead of offering them, and
 * choosing them again just takes the other set off.
 */
export const SLOT_DEFAULT: Readonly<Record<string, string>> = {
  pads: "pads-street",
  carbon: "carbon-none",
  horn: "horn-stock",
  // The wing set's two slots (its items are the wings worker's, in mods.ts).
  wing: "wing-stock",
  wingskin: "wingskin-twill",
};

export interface ShopFx {
  /**
   * Added to the power multiplier, on an engine that breathes for itself.
   * Cams, headers and a ported head are how you get air into an engine with
   * nothing pushing it; one that a turbo or a supercharger already fills gets
   * nothing from them. That is what keeps the two ways to build a car two
   * ways, and not one very long shopping list.
   */
  power: number;
  /** What the finished power is multiplied by. */
  accel: number;
  /** km/h on the governor. */
  top: number;
  /** On what the turbo makes, and how fast it makes it. */
  boost: number;
  spool: number;
  brake: number;
  brakeHeat: number;
  grip: number;
  slip: number;
  understeer: number;
  traction: number;
  downforce: number;
  steer: number;
  roll: number;
  /** Kilos off, on top of the carbon. */
  kg: number;
  /** How much of what rain takes from a tyre this one keeps: 0 is every
   *  ordinary tyre, 0.75 a rain tyre, and below 0 loses more than most. */
  wetKeep: number;
  hasBottle: boolean;
  nos: NosKit;
  pad: PadSpec;
  rims?: WheelFinish;
}

/** One part's share. `add` fields sum; the rest multiply. */
type Bit = Partial<Pick<ShopFx, "power" | "accel" | "top" | "boost" | "spool" | "brake" | "brakeHeat" | "grip" | "slip" | "understeer" | "traction" | "downforce" | "steer" | "roll" | "kg" | "wetKeep">>;
const SUMS = ["power", "top", "brake", "grip", "downforce", "kg", "wetKeep"] as const;
const MULTS = ["accel", "boost", "spool", "brakeHeat", "slip", "understeer", "traction", "steer", "roll"] as const;

/** Parts that work by being fitted in their slot. */
export const SLOT_BITS: Readonly<Record<string, Bit>> = {
  "brakes-street": { brake: 3, brakeHeat: 1.2 },
  "brakes-track": { brake: 11, brakeHeat: 2.3 },
  "tires-touring": { grip: 0.7, slip: 0.94, wetKeep: 1 / 3 },
  "tires-rain": { grip: 0.4, wetKeep: 0.75 },
  "tires-wide": { grip: 2.2, slip: 0.8, top: -3 },
  "tires-semi": { grip: 3.8, slip: 0.66, wetKeep: -1 / 3 },
  // The core cools what a turbo makes, so with no turbo it scales nothing. A
  // supercharger's gain is not boost here, and stays as it was.
  "cooler-side": { spool: 1.12 },
  "cooler-front": { boost: 1.02, spool: 0.9 },
  "cooler-water": { boost: 1.02 },
  "cam-street": { power: 0.04, top: 2 },
  "cam-race": { power: 0.09, top: 4 },
  "gearbox-long": { accel: 0.94, top: 8 },
  "gearbox-street": { accel: 1.08, top: -6 },
  "gearbox-seq": { accel: 1.2, top: -10 },
  "diff-helical": { traction: 1.22, understeer: 0.9 },
};

/** Parts that work by being owned. */
export const OWNED_BITS: Readonly<Record<string, Bit>> = {
  "fuel-pump": { power: 0.02 },
  headers: { power: 0.04 },
  injectors: { power: 0.03 },
  "head-port": { power: 0.05 },
  pistons: { power: 0.06 },
  flywheel: { power: 0.02 },
  "turbo-bearing": { spool: 1.35 },
  "brake-lines": { brake: 0.5 },
  "brake-ducts": { brakeHeat: 1.35 },
  "brake-discs": { brake: 1, brakeHeat: 1.1 },
  "strut-brace": { steer: 1.06 },
  "wheel-small": { steer: 1.1 },
  bushes: { understeer: 0.95 },
  "arb-front": { roll: 0.88, understeer: 1.08 },
  "arb-rear": { roll: 0.88, understeer: 0.9, slip: 1.04 },
  "aero-canards": { downforce: 0.15, top: -1 },
  "aero-skirts": { downforce: 0.15, slip: 0.96 },
  "aero-splitter": { downforce: 0.35, understeer: 0.94, top: -2 },
  "aero-diffuser": { downforce: 0.3 },
  "aero-floor": { downforce: 0.25, top: 3 },
  // Kilos are a share of a 1,400 kg car, the way the carbon panels are, so
  // one is worth the same wherever it came from.
  "light-battery": { kg: 4 },
  "light-seats": { kg: 6 },
  "light-glass": { kg: 4, roll: 0.96 },
  "light-strip": { kg: 11 },
  "light-wheels": { kg: 5, steer: 1.05 },
};

/** Everything this file's parts add to one car. */
export function shopEffects(owned: readonly string[], slots: Readonly<Partial<Record<string, string>>>): ShopFx {
  const bottle = NOS_BOTTLES[slots.bottle ?? ""];
  const fx: ShopFx = {
    power: 0, accel: 1, top: 0, boost: 1, spool: 1, brake: 0, brakeHeat: 1, grip: 0, slip: 1,
    understeer: 1, traction: 1, downforce: 0, steer: 1, roll: 1, kg: 0, wetKeep: 0,
    hasBottle: !!bottle,
    nos: { ...(bottle ?? NOS_KIT) },
    pad: PADS[slots.pads ?? ""] ?? STREET_PAD,
    rims: RIMS_OF_PART[slots.rims ?? ""],
  };
  const take = (b: Bit | undefined) => {
    if (!b) return;
    for (const k of SUMS) fx[k] += b[k] ?? 0;
    for (const k of MULTS) fx[k] *= b[k] ?? 1;
  };
  for (const id of Object.values(slots)) take(SLOT_BITS[id ?? ""]);
  for (const id of new Set(owned)) take(OWNED_BITS[id]);
  // Weight Reduction is the whole car stripped, so these five are the steps to
  // it and not more on top of it: their kilos are already out. What else they
  // do (the steering, the roll) still counts.
  if (owned.includes("weight")) fx.kg = 0;
  // Springs are what coilovers come with: one or the other, never both.
  if (owned.includes("springs") && !owned.includes("coilovers")) take({ grip: 0.15, roll: 0.85 });
  if (owned.includes("nos-heater")) fx.nos.refill /= 0.6;
  return fx;
}
