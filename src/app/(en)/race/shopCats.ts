/** The shelves of the mod shop, in the order the rail shows them. Every
 *  category in mods.ts has to be here: `npm run check:parts` reads this file. */
export interface ShopCat { cat: string; label: string; ar: string }

export const PERFORMANCE_CATS: ShopCat[] = [
  { cat: "engine", label: "ENGINE", ar: "المكينة" },
  { cat: "aspiration", label: "INDUCTION", ar: "التيربو" },
  { cat: "cooler", label: "COOLING", ar: "الإنتركولر" },
  { cat: "intake", label: "INTAKE", ar: "الفلتر" },
  { cat: "internals", label: "INTERNALS", ar: "القطع الداخلية" },
  { cat: "cams", label: "CAMS", ar: "الكامات" },
  { cat: "exhaust", label: "EXHAUST", ar: "الدبة" },
  { cat: "brakes", label: "BRAKES", ar: "البريكات" },
  // Straight after the brakes: a kit is how much they can do, pads are how
  // they behave, and the two are chosen together.
  { cat: "pads", label: "BRAKE PADS", ar: "الفحمات" },
  { cat: "brakekit", label: "BRAKE KIT", ar: "عدة البريك" },
  { cat: "tires", label: "TYRES", ar: "التواير" },
  { cat: "gearbox", label: "GEARBOX", ar: "القير" },
  // The diff sits under the gearbox and beside the tyres on purpose: what it
  // does is decide how much of the engine the tyres get.
  { cat: "diff", label: "DIFF", ar: "الدفرنس" },
  { cat: "chassis", label: "CHASSIS", ar: "الهيكل" },
  // The carbon rear wings. The rail leaves a shelf out while it has no parts.
  { cat: "wing", label: "WINGS", ar: "الأجنحة" },
  { cat: "aero", label: "AERO", ar: "الهوائيات" },
  { cat: "lightness", label: "WEIGHT", ar: "الوزن" },
  { cat: "bottle", label: "NITROUS", ar: "النيترو" },
  { cat: "extras", label: "EXTRAS", ar: "الإضافات" },
];

export const STYLE_CATS: ShopCat[] = [
  { cat: "paint", label: "PAINT", ar: "الصبغ" },
  { cat: "finish", label: "FINISH", ar: "اللمعة" },
  { cat: "carbon", label: "CARBON", ar: "الكاربون" },
  { cat: "rims", label: "RIMS", ar: "الرنجات" },
  // Which carbon the fitted wing is made of: looks, so it is on this side.
  { cat: "wingskin", label: "WING CARBON", ar: "كاربون الجناح" },
  { cat: "cover", label: "COVER", ar: "غطاء المكينة" },
  { cat: "lamps", label: "LAMPS", ar: "الشمعات" },
  { cat: "grille", label: "GRILLE", ar: "الشبك" },
  // The lens and the source are two different purchases: a smoked lens dims
  // whatever is behind it.
  { cat: "bulbs", label: "BULBS", ar: "اللمبات" },
  { cat: "glow", label: "GLOW", ar: "الليتات" },
  { cat: "sidewall", label: "LETTERING", ar: "حروف التواير" },
  // The roll is the purchase; how dark it is cut is the free slider under it.
  { cat: "film", label: "FILM", ar: "فيلم الزجاج" },
  { cat: "horn", label: "HORN", ar: "الهرن" },
];

/** Shelves where nothing on sale moves a number the car drives with. */
export const LOOKS_ONLY: ReadonlySet<string> = new Set([
  "paint", "finish", "rims", "cover", "lamps", "grille", "glow", "sidewall", "film", "horn", "wingskin",
]);
