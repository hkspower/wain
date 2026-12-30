// The eight carbon rear wings: what each one does, in numbers.
//
// The shop's text (mods.ts, PARTS) says the same numbers in words, and
// tests/wings.mjs holds the two together. How a wing looks and how it is
// bolted on is wings.ts and wingfit.ts; this file is only the figures, and
// imports nothing, so the shop, the tune and the tests can all read it.
//
// A wing does three things here, all through systems the game already had:
//
//   downforce   grip that grows with the square of speed (grip.ts), quoted in
//               m/s² at 250 km/h. A slow car hardly feels it, which is what
//               keeps a big wing on a cheap car from making it a fast one.
//   slide       a steadier tail in long bends (slipMult).
//   top speed   air pushed down is air pushed: the big ones cost km/h.
//
// And one of them moves. It stands up under the brakes (aero.ts), and that
// is worth braking the tyres never have to find.

export interface WingSpec {
  /** Its node in public/models/wings.glb. */
  model: "ducktail" | "street" | "gt" | "swan" | "double" | "attack" | "active" | "demon";
  /** m/s² of grip at 250 km/h, growing with speed squared. */
  downforce: number;
  /** Flat grip. Only the old GT Wing has any: it was sold with it. */
  grip: number;
  /** Share of the slide it takes away: 0.1 is 10 % less. */
  slide: number;
  /** km/h off the top speed. */
  drag: number;
  /** m/s² of extra braking at 250 km/h with the pedal down, on the wing that moves. */
  airbrake: number;
}

/** By part id. "spoiler" is the id the GT Wing has always had, kept so an
 *  old save still owns it. */
export const WINGS: Readonly<Record<string, WingSpec>> = {
  "wing-ducktail": { model: "ducktail", downforce: 0.3, grip: 0, slide: 0.03, drag: 0, airbrake: 0 },
  "wing-street": { model: "street", downforce: 0.5, grip: 0, slide: 0.05, drag: 0, airbrake: 0 },
  spoiler: { model: "gt", downforce: 0.8, grip: 0.1, slide: 0.08, drag: 2, airbrake: 0 },
  "wing-swan": { model: "swan", downforce: 1.1, grip: 0, slide: 0.1, drag: 3, airbrake: 0 },
  "wing-double": { model: "double", downforce: 1.5, grip: 0, slide: 0.12, drag: 6, airbrake: 0 },
  "wing-attack": { model: "attack", downforce: 1.9, grip: 0, slide: 0.15, drag: 10, airbrake: 0 },
  "wing-active": { model: "active", downforce: 1.2, grip: 0, slide: 0.1, drag: 3, airbrake: 2 },
  "wing-demon": { model: "demon", downforce: 1.4, grip: 0, slide: 0.12, drag: 5, airbrake: 0 },
};

/**
 * What the wing an attack-kit car is built with is worth: its share of the
 * 1.6 the whole kit makes, the rest being the splitter, the skirts and the
 * diffuser. A shop wing goes on in its place, so this comes off first.
 * Without it a ducktail on the Zeta 300 GTR would ADD downforce to a car
 * that had just lost a wing the size of a table.
 */
export const FACTORY_WING_DOWNFORCE = 0.6;

/** The finished models that come with a wing (a node named "wing"). */
const WINGED_MODELS: ReadonlySet<string> = new Set(["whole-demon", "whole-r35", "whole-r34", "whole-supra"]);

/** Does this car's kit downforce include a rear wing? The attack kit draws
 *  one on every body it builds itself; a finished model has one or has not. */
export function hasFactoryWing(car: { kit?: string; whole?: string }): boolean {
  return car.kit === "attack" && (!car.whole || WINGED_MODELS.has(car.whole));
}
