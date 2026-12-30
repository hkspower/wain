// The garage — parts catalog, owned/equipped state (localStorage), and
// the tuning effects the engine applies to the handling model.
// Currency is KD, earned by defeating rivals.

// The two type-only names are imported as types, which is not a style
// preference: node's --experimental-strip-types erases them at runtime,
// so a value import of `EngineId` makes this module unloadable outside a
// bundler. That blocked every node-side test of anything downstream of
// mods.ts — the drivetrain and area-guide tests both hit it — for a
// reason that had nothing to do with what they were testing.
import { getEngine } from "./engines";
import { launchThrustFor } from "./accel";
import { ATTITUDE } from "./attitude";
import type { EngineId, EngineSpec } from "./engines";
import { loadCrew, type Crew } from "./teams";
import { driveShareFor, type Drivetrain } from "./grip";
import { HANDLING } from "./handling";
import type { TyreSticker, WheelFinish, Livery, FaceSpec } from "./cars";
import type { Bulb } from "./bulbs";
import type { TintFilm } from "./tint";
import { writeJSON } from "./storage";
// mod shop >>>
import { shopEffects, type NosKit } from "./shopParts";
import type { PadSpec } from "./brakePads";
import { defaultHorn, type HornId } from "./horns";
// <<< mod shop
import {
  PAINTS, PAINT_HEX, GLOW_HEX, COVER_HEX, CARBON_KG, NOMINAL_CAR_KG, RETIRED_PAINTS,
  swatch, type PaintFamily, type CarbonLevel,
} from "./paints";

export type ExclusiveCat =
  | "engine"
  | "lamps"
  | "grille"
  | "finish"
  | "aspiration"
  | "intake"
  | "brakes"
  | "exhaust"
  | "tires"
  | "gearbox"
  | "paint"
  | "glow"
  | "cover"
  | "sidewall"
  | "bulbs"
  | "film"
  | "diff"
  | "carbon"
  | "pads" | "cooler" | "cams" | "bottle" | "rims" | "horn"; // mod shop
export type Category = ExclusiveCat | "internals" | "chassis" | "extras"
  | "brakekit" | "aero" | "lightness"; // mod shop

/** Slots where equipping one part unequips the previous one. */
export const EXCLUSIVE_CATS: ReadonlySet<string> = new Set([
  "engine",
  "aspiration",
  "intake",
  "brakes",
  "exhaust",
  "tires",
  "gearbox",
  "paint",
  "glow",
  "lamps",
  "grille",
  "finish",
  "cover",
  // Sidewall lettering, in a slot of its own rather than inside "tires":
  // the compound is what the car drives on and this is what the tyre says
  // on the side of it, and a player who bought slicks should not have to
  // give them up to keep their stickers.
  "sidewall",
  // What is behind the lens, as opposed to what the lens is doing. A
  // smoked lens dims whatever bulb is fitted; taking a lamp out removes
  // one of them. Those are the "lamps" slot. This is the source.
  "bulbs",
  // The film on the windows. One roll goes on a car; how dark it is cut
  // stays the free slider it has always been, because darkness is a
  // continuum and the product is not.
  "film",
  // The differential. One axle, one diff, and which one is fitted is the
  // whole decision — a welded spool and a clutch pack are opposite
  // answers to the same question, so owning both and running both is not
  // a thing a car can do. It was a single always-on tick-box before this
  // (buy the LSD or do not), which made a 1300 KD part with no
  // alternative and no downside.
  "diff",
  "carbon",
  // mod shop: each a choice between answers. None comes with the car, so taking
  // one off leaves the slot empty and the car as it was.
  "pads", "cooler", "cams", "bottle", "rims", "horn",
]);

export interface Part {
  id: string;
  cat: Category;
  name: string;
  ar: string;
  price: number;
  desc: string;
}

export const PARTS: Part[] = [
  // Engine — exclusive, and the deepest choice in the garage. Written
  // out rather than generated from ENGINES: a spread is invisible to
  // every static tool that reads this file, and check:parts caught
  // exactly that — five parts in the catalogue that it could not see and
  // therefore could not tell you were unreachable. The drift risk that
  // buys is covered instead by an assertion, in check-catalogue.mjs,
  // that these ids and engines.ts agree in both directions.
  { id: "engine-i4-16", cat: "engine", name: "Sadu 1.6 VTC · I4", ar: "سدو ١٫٦", price: 900, desc: "1.6 four to 8,400 rpm. −7% power, 42 kg lighter: a touch more grip and bite. Dead until the cam wakes." },
  { id: "engine-i4-20t", cat: "engine", name: "Bahri 2.0T · I4", ar: "بحري ٢٫٠ تيربو", price: 2200, desc: "2.0 turbo four to 6,800. The 1.00× power benchmark, zero mass tax. Big shove mid-gear, flat up top." },
  { id: "engine-f6-25", cat: "engine", name: "Nejma 2.5 · F6", ar: "نجمة ٢٫٥", price: 3800, desc: "2.5 flat-six to 7,800. +5% power, +12 kg (−0.3% grip/braking). Pulls from mid-revs to the limiter." },
  { id: "engine-i6-30tt", cat: "engine", name: "Sahil 3.0 TT · I6", ar: "ساحل ٣٫٠", price: 5200, desc: "3.0 twin-turbo six to 7,000. +10% power, +48 kg (−1.2% grip/braking). Flat torque, any gear works." },
  { id: "engine-v8-57", cat: "engine", name: "Ghazi 5.7 · V8", ar: "غازي ٥٫٧", price: 5000, desc: "5.7 V8 to 6,200. +12% power, but +115 kg costs 2.9% grip and braking. Torque from idle, lopey idle." },
  // 34,000 KD, against 6,500 for the engine under it and 6,000 for the
  // cheapest car in the showroom. That is the intended shape of it: this
  // is a race engine, it costs more than most of the cars it could go
  // in, and nothing else in the catalogue is within five times of it.
  { id: "engine-v8-40fp", cat: "engine", name: "Saqr 4.0 FP · V8", ar: "صقر ٤٫٠", price: 34000, desc: "4.0 flat-plane V8 to 9,000. +30% power, +42 kg (−1% grip/braking). Nothing under 6,500, then it shrieks." },
  // Aspiration — exclusive; the heart of the build
  { id: "turbo-street", cat: "aspiration", name: "Street Turbo", ar: "تيربو شارع", price: 450, desc: "A small turbo that spools almost at once: up to +12% power, +8 km/h on the governor. Little lag, little top end." },
  { id: "turbo", cat: "aspiration", name: "Turbo Kit", ar: "تيربو", price: 900, desc: "Up to +25% power once boost builds, +20 km/h on the governor. Pssh on every lift." },
  { id: "turbo-big", cat: "aspiration", name: "Big Single Turbo", ar: "تيربو كبير", price: 1900, desc: "A big single: up to +35% power on full boost and +30 km/h on the governor, but it spools slowly (about 1.7× slower than the kit). Wait for it, then it goes." },
  { id: "supercharger", cat: "aspiration", name: "Supercharger", ar: "سوبرتشارجر", price: 1500, desc: "+30% power at every rev, no lag, +14 km/h on the governor. The whine comes free." },
  { id: "twin-turbo", cat: "aspiration", name: "Twin Turbo", ar: "تيربو مزدوج", price: 2800, desc: "Up to +45% on full boost, spools ~1.7× faster than the single, +40 km/h on the governor." },
  // Internals — additive, always active once owned
  { id: "ecu", cat: "internals", name: "ECU Tune", ar: "برمجة", price: 550, desc: "+8% power from a remap. Stacks with every other part, always on." },
  // Exhaust — exclusive tiers. Every one of them is audible before it is
  // visible, which is the point of buying one.
  { id: "exhaust", cat: "exhaust", name: "Sport Cat-Back", ar: "دبة رياضية", price: 350, desc: "+7% power. Deeper voice, louder (×1.3), and it pops when you lift." },
  { id: "exhaust-square", cat: "exhaust", name: "Square Twin-Tip", ar: "دبة مربعة", price: 420, desc: "+8% power. Two square tips, a bit louder than the sport can (×1.35). Looks mean from behind." },
  { id: "exhaust-race", cat: "exhaust", name: "Race Straight-Pipe", ar: "دبة سباق", price: 900, desc: "+11% power. No silencer: raw rasp, ×1.7 louder, and the biggest pops after titanium. Spits flame." },
  { id: "exhaust-twin", cat: "exhaust", name: "Twin-Tube Split", ar: "دبة مزدوجة", price: 1050, desc: "+12% power. Four tips, two a side. Sharp, high bark (loud ×1.6, pop ×2)." },
  { id: "exhaust-ti", cat: "exhaust", name: "Titanium Quad", ar: "دبة تيتانيوم", price: 1800, desc: "+14% power, the most of any exhaust. Four burnt-blue tips, loudest and rawest rasp (×2.3)." },
  // Intake — exclusive tiers. The basic one is free and comes fitted to
  // every new car, so the very first thing a player sees in the shop is
  // something they already own rather than a wall of things they cannot
  // afford. It also gives the Cold Intake something to be better THAN,
  // which a lone 250 KD part never had.
  { id: "intake-basic", cat: "intake", name: "Panel Filter", ar: "فلتر عادي", price: 0, desc: "+2% power. The stock panel filter, already fitted and yours for free." },
  { id: "intake", cat: "intake", name: "Cold Intake", ar: "فلتر مفتوح", price: 250, desc: "+5% power, 3 points more than the stock filter. Open cone and a growl you can hear." },
  // Brakes — exclusive tiers
  { id: "brakes-sport", cat: "brakes", name: "Sport Brakes", ar: "بريكات رياضية", price: 500, desc: "+6 braking on top of your car's own, fade resistance ×1.4, ABS kept." },
  { id: "brakes-race", cat: "brakes", name: "Racing Brakes", ar: "بريكات سباق", price: 1000, desc: "+12 braking on top of your car's own, fade ×2.1, but NO ABS: turn hard while braking and the wheels lock." },
  { id: "brakes-carbon", cat: "brakes", name: "Carbon Ceramic", ar: "بريكات سيراميك", price: 1800, desc: "+18 braking on top of your car's own, fade ×3.4, the heat never wins. No ABS: brake in a straight line, then turn." },
  // Tyres — exclusive tiers (grip + curve stability)
  { id: "tires-sport", cat: "tires", name: "Sport Tyres", ar: "تواير رياضية", price: 400, desc: "+1.5 grip and 14% less slide in long bends. A calmer car on the sweepers." },
  { id: "tires-race", cat: "tires", name: "Racing Tyres", ar: "تواير سباق", price: 900, desc: "+3 grip and 27% less slide. Serious bite through every corner." },
  { id: "tires-slick", cat: "tires", name: "Slicks", ar: "سليك", price: 1600, desc: "+4.5 grip and 41% less slide, the most there is. Glued to the corniche." },
  { id: "tires-drift", cat: "tires", name: "Drift Tyres", ar: "تواير تفحيط", price: 1100, desc: "−1.2 grip and 10% more slide on purpose, with 45% more drift angle. Built for style points." },
  // Gearbox — exclusive. The same engine, geared for a different fight.
  { id: "gearbox-close", cat: "gearbox", name: "Close-Ratio Box", ar: "قير قصير", price: 2600, desc: "×1.2 acceleration at every speed, but the governor drops 16 km/h. Made for the corniche." },
  { id: "gearbox-tall", cat: "gearbox", name: "Tall Final Drive", ar: "قير طويل", price: 900, desc: "−12% acceleration for +16 km/h on the governor. For the long inland run." },
  // Differential — exclusive. One axle, one diff.
  //
  // What is on sale here is a TRADE, not a ladder of strictly better
  // parts: everything that puts more torque on the road also makes the
  // car less willing to turn, and the expensive one is expensive because
  // it is the one that does not. The spool out-drags the clutch pack for
  // a third of the money and will not go round a roundabout.
  //
  // The descriptions say when a diff is worth buying, out loud, because
  // measurement says it usually is not yet. A diff only pays once the
  // engine can out-pull the tyres: on a standard car every one of these
  // is worth exactly nothing off the line — the thrust never reaches the
  // traction cap, so raising the cap changes nothing — and on the same
  // car with the power roughly doubled the spool is worth half a second
  // to 100. Selling that as "far less wheelspin off the line" with no
  // condition attached, which is what the old single LSD said, is a
  // 1300 KD part that does nothing for the player most likely to buy it.
  { id: "diff-open", cat: "diff", name: "Open Diff", ar: "دفرنس عادي", price: 0, desc: "Stock diff: 1.00× traction, 1.00× understeer. One wheel spins, the other waits. Free and fitted." },
  { id: "diff-spool", cat: "diff", name: "Welded Spool", ar: "دفرنس ملحوم", price: 900, desc: "+34% traction, but 55% more understeer. Only pays once the engine out-pulls the tyres." },
  { id: "lsd", cat: "diff", name: "Limited-Slip Diff", ar: "دفرنس", price: 1300, desc: "+16% traction and 5% less understeer. A slide you can steer. Pays once power beats grip." },
  { id: "diff-clutch", cat: "diff", name: "Clutch-Pack LSD", ar: "دفرنس كلتشات", price: 2400, desc: "+30% traction and 15% less understeer, no downside. Pays once the engine out-pulls the tyres." },
  // Chassis — additive, always active once fitted. These are the parts
  // that argue with the tire model rather than the engine.
  { id: "coilovers", cat: "chassis", name: "Coilovers", ar: "مساعدات", price: 900, desc: "+0.4 grip, 45% less understeer under braking, less body roll. The nose turns in, even on the brakes." },
  { id: "cage", cat: "chassis", name: "Roll Cage", ar: "قفص حماية", price: 1100, desc: "Shrugs off 55% of crash damage, speed and SP lost. +0.3 grip, but −3% power from the weight." },
  { id: "rack", cat: "chassis", name: "Quick Steering Rack", ar: "دركسون سريع", price: 700, desc: "Steering answers 1.4× faster: 127 ms to bite instead of 177. Quick hands, quick car." },
  // Extras — additive
  { id: "weight", cat: "extras", name: "Weight Reduction", ar: "تخفيف الوزن", price: 1300, desc: "Less car to move: +10% power, +3 braking, and the brakes take 15% more heat before they fade." },
  { id: "nos", cat: "extras", name: "NOS Kit", ar: "نيترو", price: 1000, desc: "Hold N: +14 m/s² of shove for up to 3 s. The bottle takes about 17 s to refill." },
  { id: "spoiler", cat: "extras", name: "GT Wing", ar: "جناح", price: 300, desc: "+0.8 m/s² downforce at 250 km/h, growing with speed. +0.1 grip, 8% less slide." },
  { id: "gold-rims", cat: "extras", name: "Gold Rims", ar: "رنجات ذهب", price: 600, desc: "Gold wheels, pure Salmiya energy. Cosmetic: they change nothing about how the car drives." },
  // Gloss-black trim: the mirror caps, grille surrounds and window frames go
  // from chrome to gloss black. Owned, it applies to the car like stickers do.
  { id: "trim-gloss", cat: "extras", name: "Gloss Black Trim", ar: "كروم أسود", price: 500, desc: "Mirror caps, grille surrounds and window frames in gloss black instead of chrome. Cosmetic." },
  // The package: Show Gloss and gloss-black trim together, for less than the
  // two bought apart (2000 KD). Owning it gives both.
  { id: "pack-gloss", cat: "extras", name: "Gloss Package", ar: "باكيج اللمعة", price: 1800, desc: "Show Gloss lacquer plus gloss-black trim, 200 KD under buying them apart. Cosmetic." },
  { id: "stickers", cat: "extras", name: "Rally Sticker Pack", ar: "ملصقات", price: 450, desc: "Rally livery: door roundels, stripes, bonnet decal, fender flag. Cosmetic." },
  { id: "sticker-full", cat: "extras", name: "Full-Length Side Graphic", ar: "ملصق جانبي كامل", price: 380, desc: "One graphic, nose to tail, cut to the body. Works with the rally pack too. Cosmetic." },
  // Tyre sidewall lettering. Its own slot, so it survives a change of
  // compound — and purely cosmetic, which the descriptions say out loud
  // rather than leaving a player to work out what they bought in a shop
  // where the part above it buys real grip.
  { id: "sidewall-rwl", cat: "sidewall", name: "Raised White Letters", ar: "حروف بيضاء بارزة", price: 220, desc: "Raised white letters, twice round each tyre. Cosmetic: grip comes from the compound." },
  { id: "sidewall-retro", cat: "sidewall", name: "Amber Sidewall Lettering", ar: "حروف كهرمانية", price: 240, desc: "Retro lettering in amber on every sidewall. Cosmetic: no change to grip." },
  { id: "sidewall-moulded", cat: "sidewall", name: "Moulded Lettering", ar: "حروف مصبوبة", price: 120, desc: "Unpainted letters in the rubber, catching the light. Cosmetic, and the cheapest lettering." },
  // Headlamps. Exclusive, because a lamp is either tinted, missing or
  // neither — you cannot smoke a headlight you have taken out.
  //
  // The last two are not lens treatments, they are new faces: the
  // housings come out and something else goes in the hole. That is why
  // they cost what they do, and why they change the car's front end on
  // every silhouette rather than restyling the lamp it was drawn with.
  { id: "lamps-smoked", cat: "lamps", name: "Smoked Headlights", ar: "شمعات مدخنة", price: 550, desc: "Tinted lenses: dark by day, dull amber at night, and your beam drops to 75% of its light." },
  { id: "lamps-single", cat: "lamps", name: "One-Eye Delete", ar: "شمعة وحدة", price: 700, desc: "One headlight out, mesh over the hole. You really do drive the night on one beam." },
  { id: "lamps-round", cat: "lamps", name: "Round Headlights", ar: "شمعات دائرية", price: 900, desc: "Seven-inch round lamps in chrome rings. A new old-school face that fits every car. Looks only." },
  { id: "lamps-laser", cat: "lamps", name: "Laser Line", ar: "خط ليزر", price: 1600, desc: "One cold white light bar across the nose. A new face. Beam reach comes from the bulbs." },
  { id: "grille-mesh", cat: "grille", name: "Mesh Race Grille", ar: "شبك سباق", price: 450, desc: "Fine mesh across the nose behind a chrome surround, in place of the factory mouth. Cosmetic." },
  // What is behind the lens. NOT cosmetic: the game runs from midnight to
  // ten to six and on most of the lap the only light is the one the car
  // is carrying, so how far the beam throws is how far ahead you can read
  // the road. Reach is quoted against halogen, and the ratios come from
  // what these things actually do — see bulbs.ts.
  // Window film. The price is the roll, not the darkness: all of these
  // are sold down to limo black, and what separates them is how much of
  // the cabin still shows through and what the glass does with the light
  // on the way. None of them changes how the car drives. A fourth roll
  // was cut for looking identical to one of these — see the note in
  // src/game/tint.ts before adding one.
  { id: "film-dyed", cat: "film", name: "Dyed Film", ar: "فيلم ملوّن", price: 180, desc: "Cheapest tint, any darkness. Flat and a bit warm, and it goes purple in the summer. Cosmetic." },
  { id: "film-carbon", cat: "film", name: "Carbon Film", ar: "فيلم كاربون", price: 520, desc: "Properly dark, stays charcoal, no metal. The cabin disappears behind it. Cosmetic." },
  { id: "film-mirror", cat: "film", name: "Mirrored Film", ar: "فيلم عاكس", price: 950, desc: "Metallised mirror tint: the glass shows the street behind you, not the cabin. Cosmetic." },

  { id: "bulb-halogen", cat: "bulbs", name: "Halogen Bulbs", ar: "شمعات هالوجين", price: 90, desc: "Factory 3200K warm filament. Base reach (1.0×), 1.6× on main beam. The cheap way back." },
  { id: "bulb-xenon", cat: "bulbs", name: "Xenon HID", ar: "زينون", price: 520, desc: "4300K xenon: 1.2× the light, 1.25× the reach, 1.65× on main beam. Flickers blue as it strikes." },
  { id: "bulb-led", cat: "bulbs", name: "LED Conversion", ar: "تحويل إل إي دي", price: 850, desc: "5800K cool white: 1.35× the light, 45% more reach, 1.75× on main beam. Instant on." },
  { id: "bulb-laser", cat: "bulbs", name: "Laser High Beam", ar: "إضاءة ليزر", price: 2400, desc: "6500K: 1.9× reach, a tighter cone. On main beam above 60 km/h the laser lights for 2.6× reach." },
  // Paint — exclusive, equip freely once owned
  { id: "paint-white", cat: "paint", name: "Factory Finish", ar: "لون الوكالة", price: 0, desc: "The car's own factory colour. Free. Cosmetic." },
  { id: "paint-black", cat: "paint", name: "Midnight Black", ar: "أسود", price: 150, desc: "Midnight black, full respray. Cosmetic: no effect on speed or grip." },
  // Eight found in the gaps by tools/paint-space.mjs — see the note on
  // PAINTS in paints.ts. Priced the way the wall already prices: quiet
  // colours at 200, the ones bought to be seen at 300.
  { id: "paint-molasses", cat: "paint", name: "Date Molasses", ar: "دبسي", price: 200, desc: "Deep date-molasses brown, full respray. Cosmetic." },
  { id: "paint-mudbrick", cat: "paint", name: "Old Town Beige", ar: "طيني", price: 200, desc: "Old-town mudbrick beige, full respray. Cosmetic." },
  { id: "paint-diver", cat: "paint", name: "Pearl Diver Green", ar: "أخضر الغوص", price: 250, desc: "Pearl-diver green, full respray. Cosmetic." },
  { id: "paint-sage", cat: "paint", name: "Sage", ar: "مريمي", price: 200, desc: "Soft sage green, full respray. Cosmetic." },
  { id: "paint-indigo", cat: "paint", name: "Dawn Indigo", ar: "نيلي", price: 250, desc: "Dawn indigo, full respray. Cosmetic." },
  { id: "paint-mauve", cat: "paint", name: "Ash Mauve", ar: "بنفسجي رمادي", price: 200, desc: "Ash mauve, full respray. Cosmetic." },
  { id: "paint-violet", cat: "paint", name: "Neon Violet", ar: "بنفسجي نيون", price: 300, desc: "Neon violet, bought to be seen. Cosmetic." },
  { id: "paint-signal", cat: "paint", name: "Signal Green", ar: "أخضر إشارة", price: 300, desc: "Signal green, loud on purpose. Cosmetic." },
  { id: "paint-red", cat: "paint", name: "Falcon Red", ar: "أحمر", price: 150, desc: "Falcon red, full respray. Cosmetic." },
  { id: "paint-gold", cat: "paint", name: "Desert Gold", ar: "ذهبي", price: 250, desc: "Desert gold, full respray. Cosmetic." },
  { id: "paint-teal", cat: "paint", name: "Towers Teal", ar: "فيروزي", price: 200, desc: "Towers teal, full respray. Cosmetic." },
  { id: "paint-silver", cat: "paint", name: "Corniche Silver", ar: "فضي", price: 150, desc: "Corniche silver, full respray. Cosmetic." },
  { id: "paint-gunmetal", cat: "paint", name: "Gunmetal", ar: "رصاصي", price: 200, desc: "Gunmetal grey, full respray. Cosmetic." },
  { id: "paint-navy", cat: "paint", name: "Deep Navy", ar: "كحلي", price: 200, desc: "Deep navy, full respray. Cosmetic." },
  { id: "paint-orange", cat: "paint", name: "Sunset Orange", ar: "برتقالي", price: 250, desc: "Sunset orange, full respray. Cosmetic." },
  { id: "paint-purple", cat: "paint", name: "Salmiya Red", ar: "أحمر سلمية", price: 250, desc: "Salmiya red, full respray. Cosmetic." },
  { id: "paint-lime", cat: "paint", name: "Acid Lime", ar: "ليموني", price: 300, desc: "Acid lime, bought to be seen. Cosmetic." },
  { id: "paint-sand", cat: "paint", name: "Desert Sand", ar: "رملي", price: 200, desc: "Desert sand, full respray. Cosmetic." },
  { id: "paint-maroon", cat: "paint", name: "Maroon", ar: "عنابي", price: 200, desc: "Maroon, full respray. Cosmetic." },
  // The rest of the booth. Every one of these had to clear a CIEDE2000
  // floor against every colour already here before it was allowed in —
  // see tests/paints.mjs. Two of them did not on the first try: the
  // yellow was nine units from Desert Gold and the coral nine from
  // Sunset Orange, which is one colour sold twice.
  { id: "paint-slate", cat: "paint", name: "Slate Grey", ar: "رمادي", price: 200, desc: "Slate grey, full respray. Cosmetic." },
  { id: "paint-bronze", cat: "paint", name: "Bronze", ar: "برونزي", price: 200, desc: "Bronze, full respray. Cosmetic." },
  { id: "paint-olive", cat: "paint", name: "Olive Drab", ar: "زيتي", price: 200, desc: "Olive drab, full respray. Cosmetic." },
  { id: "paint-palm", cat: "paint", name: "Palm Green", ar: "أخضر النخل", price: 250, desc: "Palm green, full respray. Cosmetic." },
  { id: "paint-gulf", cat: "paint", name: "Gulf Blue", ar: "أزرق الخليج", price: 250, desc: "Gulf blue, full respray. Cosmetic." },
  { id: "paint-mint", cat: "paint", name: "Mint", ar: "نعناعي", price: 250, desc: "Mint, full respray. Cosmetic." },
  { id: "paint-ice", cat: "paint", name: "Ice Blue", ar: "ثلجي", price: 250, desc: "Ice blue, full respray. Cosmetic." },
  { id: "paint-rose", cat: "paint", name: "Rose", ar: "وردي", price: 250, desc: "Rose, full respray. Cosmetic." },
  { id: "paint-coral", cat: "paint", name: "Coral", ar: "مرجاني", price: 250, desc: "Coral, full respray. Cosmetic." },
  { id: "paint-yellow", cat: "paint", name: "Sun Yellow", ar: "أصفر", price: 250, desc: "Sun yellow, full respray. Cosmetic." },
  { id: "paint-amber", cat: "paint", name: "Amber", ar: "كهرماني", price: 250, desc: "Amber, full respray. Cosmetic." },
  { id: "paint-cobalt", cat: "paint", name: "Cobalt", ar: "كوبالت", price: 250, desc: "Cobalt, full respray. Cosmetic." },
  { id: "paint-jade", cat: "paint", name: "Jade", ar: "يشمي", price: 250, desc: "Jade green, full respray. Cosmetic." },
  { id: "paint-crimson", cat: "paint", name: "Crimson", ar: "قرمزي", price: 250, desc: "Crimson, full respray. Cosmetic." },
  { id: "paint-plum", cat: "paint", name: "Plum", ar: "برقوقي", price: 250, desc: "Deep plum, full respray. Cosmetic." },
  { id: "paint-lilac", cat: "paint", name: "Lilac", ar: "ليلكي", price: 200, desc: "Lilac, full respray. Cosmetic." },
  { id: "paint-oud", cat: "paint", name: "Oud Dark", ar: "عود داكن", price: 200, desc: "Oud Dark, full respray. Cosmetic." },
  { id: "paint-sunsetcoral", cat: "paint", name: "Sunset Coral", ar: "مرجاني غروب", price: 300, desc: "Sunset Coral, full respray. Cosmetic." },
  { id: "paint-orchid", cat: "paint", name: "Orchid", ar: "أوركيد", price: 300, desc: "Orchid, full respray. Cosmetic." },
  { id: "paint-antique", cat: "paint", name: "Antique Gold", ar: "ذهبي عتيق", price: 250, desc: "Antique Gold, full respray. Cosmetic." },
  { id: "paint-lagoon", cat: "paint", name: "Lagoon Teal", ar: "تيل اللاغون", price: 250, desc: "Lagoon Teal, full respray. Cosmetic." },
  { id: "paint-datepalm", cat: "paint", name: "Date Palm", ar: "أخضر النخيل", price: 200, desc: "Date Palm, full respray. Cosmetic." },
  { id: "paint-terracotta", cat: "paint", name: "Terracotta", ar: "طيني محروق", price: 200, desc: "Terracotta, full respray. Cosmetic." },
  { id: "paint-coffee", cat: "paint", name: "Coffee", ar: "قهوة", price: 200, desc: "Coffee, full respray. Cosmetic." },
  // Finish — exclusive, and orthogonal to colour. Any colour can be had
  // in any of the three.
  { id: "finish-gloss", cat: "finish", name: "Gloss Lacquer", ar: "لمعة", price: 0, desc: "Mirror clearcoat over any colour, the showroom finish. Free. Cosmetic." },
  { id: "finish-highgloss", cat: "finish", name: "Show Gloss", ar: "لمعة معرض", price: 1500, desc: "A deeper mirror than the showroom gloss: sharper lamp reflections and a hotter shine on every panel. Cosmetic." },
  { id: "finish-satin", cat: "finish", name: "Satin / Low Gloss", ar: "نص لمعة", price: 700, desc: "Soft satin sheen. Reflections spread and follow the panels. Works on any colour. Cosmetic." },
  { id: "finish-matte", cat: "finish", name: "Matte Wrap", ar: "مطفي", price: 1100, desc: "Flat matte, no clearcoat: just pigment and the shape of the body. Cosmetic." },
  // Underglow — exclusive
  { id: "glow-none", cat: "glow", name: "No Underglow", ar: "بدون", price: 0, desc: "No underglow: the road stays dark under the car. Free." },
  { id: "glow-cyan", cat: "glow", name: "Gold Glow", ar: "ذهبي", price: 200, desc: "Gold neon under the car. Cosmetic." },
  { id: "glow-green", cat: "glow", name: "Green Glow", ar: "أخضر", price: 200, desc: "Green neon under the car. Cosmetic." },
  { id: "glow-purple", cat: "glow", name: "Crimson Glow", ar: "قرمزي", price: 200, desc: "Crimson neon under the car. Cosmetic." },
  { id: "glow-red", cat: "glow", name: "Red Glow", ar: "أحمر", price: 200, desc: "Red neon under the car. Cosmetic." },
  { id: "glow-amber", cat: "glow", name: "Amber Glow", ar: "كهرماني", price: 200, desc: "Amber neon under the car. Cosmetic." },
  { id: "glow-pink", cat: "glow", name: "Ivory Glow", ar: "عاجي", price: 200, desc: "Ivory neon under the car. Cosmetic." },
  { id: "glow-white", cat: "glow", name: "White Glow", ar: "أبيض", price: 250, desc: "Bright white neon under the car. Cosmetic." },
  { id: "glow-white-2", cat: "glow", name: "Pearl Glow", ar: "لؤلؤي نيون", price: 200, desc: "Pearl neon under the car. Cosmetic." },
  { id: "glow-olive", cat: "glow", name: "Olive Drab Glow", ar: "زيتي نيون", price: 200, desc: "Olive Drab neon under the car. Cosmetic." },
  { id: "glow-gulf", cat: "glow", name: "Gulf Blue Glow", ar: "أزرق الخليج نيون", price: 200, desc: "Gulf Blue neon under the car. Cosmetic." },
  { id: "glow-ice", cat: "glow", name: "Ice Blue Glow", ar: "ثلجي نيون", price: 200, desc: "Ice Blue neon under the car. Cosmetic." },
  { id: "glow-diver", cat: "glow", name: "Pearl Diver Green Glow", ar: "أخضر الغوص نيون", price: 200, desc: "Pearl Diver Green neon under the car. Cosmetic." },
  { id: "glow-sage", cat: "glow", name: "Sage Glow", ar: "مريمي نيون", price: 250, desc: "Sage neon under the car. Cosmetic." },
  { id: "glow-indigo", cat: "glow", name: "Dawn Indigo Glow", ar: "نيلي نيون", price: 200, desc: "Dawn Indigo neon under the car. Cosmetic." },
  { id: "glow-rose", cat: "glow", name: "Rose Glow", ar: "وردي نيون", price: 200, desc: "Rose neon under the car. Cosmetic." },
  { id: "glow-lime", cat: "glow", name: "Acid Lime Glow", ar: "ليموني نيون", price: 200, desc: "Acid Lime neon under the car. Cosmetic." },
  { id: "glow-mauve", cat: "glow", name: "Ash Mauve Glow", ar: "بنفسجي رمادي نيون", price: 250, desc: "Ash Mauve neon under the car. Cosmetic." },
  { id: "glow-oud", cat: "glow", name: "Oud Dark Glow", ar: "عود داكن نيون", price: 200, desc: "Oud Dark neon under the car. Cosmetic." },
  { id: "glow-coffee", cat: "glow", name: "Coffee Glow", ar: "قهوة نيون", price: 200, desc: "Coffee neon under the car. Cosmetic." },
  // Engine covers — exclusive. The cam cover is the only part of an
  // engine anybody outside the car ever sees, and buying one cuts the
  // vents in the bonnet that let you see it: a cover under a sealed
  // bonnet is money spent on a thing that is not there.
  { id: "cover-none", cat: "cover", name: "Stock Cover", ar: "غطاء عادي", price: 0, desc: "Black plastic, bonnet sealed over it. Free." },
  { id: "cover-red", cat: "cover", name: "Crackle Red", ar: "أحمر مجعد", price: 350, desc: "Crackle-red cam cover, with vents cut in the bonnet to show it off. Cosmetic." },
  { id: "cover-blue", cat: "cover", name: "Cobalt Cover", ar: "أزرق", price: 350, desc: "Cobalt cam cover, shown through new bonnet vents. Cosmetic." },
  { id: "cover-black", cat: "cover", name: "Wrinkle Black", ar: "أسود مجعد", price: 300, desc: "Wrinkle-black cam cover, shown through new bonnet vents. Cosmetic." },
  { id: "cover-gold", cat: "cover", name: "Gold Cam Cover", ar: "ذهبي", price: 450, desc: "Gold cam cover, shown through new bonnet vents. Cosmetic." },
  { id: "cover-alloy", cat: "cover", name: "Polished Alloy", ar: "ألمنيوم ملمع", price: 400, desc: "Polished alloy cam cover, shown through new bonnet vents. Cosmetic." },
  { id: "cover-green", cat: "cover", name: "Racing Green Cover", ar: "أخضر", price: 350, desc: "Racing-green cam cover, shown through new bonnet vents. Cosmetic." },
  { id: "cover-slate", cat: "cover", name: "Slate Grey Cover", ar: "رمادي غطاء", price: 350, desc: "Slate Grey cam cover, shown through the bonnet vents. Cosmetic." },
  { id: "cover-white", cat: "cover", name: "Pearl Cover", ar: "لؤلؤي غطاء", price: 350, desc: "Pearl cam cover, shown through the bonnet vents. Cosmetic." },
  { id: "cover-maroon", cat: "cover", name: "Maroon Cover", ar: "عنابي غطاء", price: 300, desc: "Maroon cam cover, shown through the bonnet vents. Cosmetic." },
  { id: "cover-bronze", cat: "cover", name: "Bronze Cover", ar: "برونزي غطاء", price: 350, desc: "Bronze cam cover, shown through the bonnet vents. Cosmetic." },
  { id: "cover-olive", cat: "cover", name: "Olive Drab Cover", ar: "زيتي غطاء", price: 350, desc: "Olive Drab cam cover, shown through the bonnet vents. Cosmetic." },
  { id: "cover-red-2", cat: "cover", name: "Falcon Red Cover", ar: "أحمر غطاء", price: 350, desc: "Falcon Red cam cover, shown through the bonnet vents. Cosmetic." },
  { id: "cover-gold-2", cat: "cover", name: "Desert Gold Cover", ar: "ذهبي غطاء", price: 350, desc: "Desert Gold cam cover, shown through the bonnet vents. Cosmetic." },
  { id: "cover-sand", cat: "cover", name: "Desert Sand Cover", ar: "رملي غطاء", price: 350, desc: "Desert Sand cam cover, shown through the bonnet vents. Cosmetic." },
  { id: "cover-palm", cat: "cover", name: "Palm Green Cover", ar: "أخضر النخل غطاء", price: 350, desc: "Palm Green cam cover, shown through the bonnet vents. Cosmetic." },
  { id: "cover-teal", cat: "cover", name: "Towers Teal Cover", ar: "فيروزي غطاء", price: 350, desc: "Towers Teal cam cover, shown through the bonnet vents. Cosmetic." },
  { id: "cover-sage", cat: "cover", name: "Sage Cover", ar: "مريمي غطاء", price: 350, desc: "Sage cam cover, shown through the bonnet vents. Cosmetic." },
  { id: "cover-indigo", cat: "cover", name: "Dawn Indigo Cover", ar: "نيلي غطاء", price: 350, desc: "Dawn Indigo cam cover, shown through the bonnet vents. Cosmetic." },
  { id: "cover-purple", cat: "cover", name: "Salmiya Red Cover", ar: "غطاء أحمر سلمية", price: 350, desc: "Salmiya Red cam cover, shown through the bonnet vents. Cosmetic." },
  { id: "cover-rose", cat: "cover", name: "Rose Cover", ar: "وردي غطاء", price: 350, desc: "Rose cam cover, shown through the bonnet vents. Cosmetic." },
  { id: "cover-orange", cat: "cover", name: "Sunset Orange Cover", ar: "برتقالي غطاء", price: 350, desc: "Sunset Orange cam cover, shown through the bonnet vents. Cosmetic." },
  { id: "cover-coral", cat: "cover", name: "Sunset Coral Cover", ar: "مرجاني غروب غطاء", price: 350, desc: "Sunset Coral cam cover, shown through the bonnet vents. Cosmetic." },
  { id: "cover-violet", cat: "cover", name: "Neon Violet Cover", ar: "بنفسجي نيون غطاء", price: 350, desc: "Neon Violet cam cover, shown through the bonnet vents. Cosmetic." },
  { id: "cover-signal", cat: "cover", name: "Signal Green Cover", ar: "أخضر إشارة غطاء", price: 350, desc: "Signal Green cam cover, shown through the bonnet vents. Cosmetic." },
  { id: "cover-mauve", cat: "cover", name: "Ash Mauve Cover", ar: "بنفسجي رمادي غطاء", price: 350, desc: "Ash Mauve cam cover, shown through the bonnet vents. Cosmetic." },
  { id: "cover-cobalt", cat: "cover", name: "Deep Cobalt Cover", ar: "كوبالت داكن غطاء", price: 350, desc: "Deep Cobalt cam cover, shown through the bonnet vents. Cosmetic." },
  // Carbon — exclusive, and the only mod in the game that is bought for
  // what it TAKES OFF the car. Every car can wear it; nothing is
  // reserved for a class.
  { id: "carbon-none", cat: "carbon", name: "Steel Panels", ar: "حديد", price: 0, desc: "Factory steel panels. No weight saved. Free." },
  { id: "carbon-panels", cat: "carbon", name: "Carbon Package", ar: "باكيج كاربون", price: 700, desc: "Carbon bonnet, boot and mirror caps: 22 kg off, about +1.6% power, braking and grip. Weave on show." },
  { id: "carbon-full", cat: "carbon", name: "Full Dry Carbon", ar: "كاربون كامل", price: 1300, desc: "The package plus roof and aero panels: 38 kg off, about +2.7% power, braking and grip." },
  // mod shop >>> what the bigger shop sells. What each part is worth is in shopParts.ts.
  // Pads, exclusive, and separate from the brake kits: a kit is how much the brakes can do, a pad is how they behave (brakePads.ts). The figures are the game's own stops; tests/brakepads.mjs reads them back. The free one is what every car has already.
  { id: "pads-street", cat: "pads", name: "Street Organic Pads", ar: "فحمات شارع", price: 0, desc: "Quiet, with its full bite stone cold. First to fade: about 5% longer after five hard stops from 200. Every car has these." },
  { id: "pads-ceramic", cat: "pads", name: "Ceramic Pads", ar: "فحمات سيراميك", price: 260, desc: "+5% bite, the same cold or hot, and clean. Barely fades: about 1% longer after five hard stops from 200." },
  { id: "pads-sport", cat: "pads", name: "Semi-Metal Pads", ar: "فحمات رياضية", price: 480, desc: "+13% bite once warm, −7% on the very first touch. The all-rounder for a car that is driven hard." },
  { id: "pads-drift", cat: "pads", name: "Drift Rear Pads", ar: "فحمات تفحيط", price: 540, desc: "The back lets go first: 70% more turn on the brakes, for about 4% more stopping distance. For the tail, not the lap." },
  { id: "pads-track", cat: "pads", name: "Track Pads", ar: "فحمات حلبة", price: 880, desc: "+26% bite hot, but −19% stone cold: the first stop from 100 is the longer one, and every stop after it the shortest." },
  { id: "pads-endurance", cat: "pads", name: "Endurance Pads", ar: "فحمات تحمّل", price: 1250, desc: "+16% bite warm, −10% cold, and next to no fade: after five hard stops from 200 it stops shorter, not longer." },
  // Brake extras: owned, they work with any pads and any kit.
  { id: "brake-lines", cat: "brakekit", name: "Steel Brake Lines", ar: "ليات بريك ستيل", price: 120, desc: "+0.5 braking. The pedal stops swelling and starts working. Works with any brakes, always on." },
  { id: "brake-ducts", cat: "brakekit", name: "Brake Cooling Ducts", ar: "تبريد البريكات", price: 380, desc: "The brakes take 35% more heat before they fade. For long nights, not for one stop. Always on." },
  { id: "brake-discs", cat: "brakekit", name: "Bigger Discs", ar: "هوبات كبيرة", price: 420, desc: "+1 braking and 10% more heat before fade. Works with any pads and any kit, always on." },
  // Two more brake kits.
  { id: "brakes-street", cat: "brakes", name: "Street Pads", ar: "قماشات شارع", price: 220, desc: "+3 braking on top of your car's own, fade ×1.2, ABS kept. The cheap first step." },
  { id: "brakes-track", cat: "brakes", name: "Track Kit with ABS", ar: "بريكات حلبة", price: 1500, desc: "+11 braking on top of your car's own, fade ×2.3, and the ABS stays: a point less bite than racing brakes, no locked wheels." },
  // Four more tyres.
  { id: "tires-touring", cat: "tires", name: "Touring Tyres", ar: "تواير طرق", price: 180, desc: "+0.7 grip and 6% less slide, and rain takes a third less grip from them. The cheap first step." },
  { id: "tires-rain", cat: "tires", name: "Rain Tyres", ar: "تواير مطر", price: 650, desc: "+0.4 grip in the dry, but rain takes only a quarter of the grip it takes from the others." },
  { id: "tires-wide", cat: "tires", name: "Wide Sport Tyres", ar: "تواير عريضة", price: 650, desc: "+2.2 grip and 20% less slide, for 3 km/h off the governor: more rubber, more drag." },
  { id: "tires-semi", cat: "tires", name: "Semi-Slicks", ar: "نص سليك", price: 1250, desc: "+3.8 grip and 34% less slide on a dry road. In the rain they lose a third more grip than the others." },
  // The core that cools what a turbo makes, and honest about the cars it does nothing for.
  { id: "cooler-side", cat: "cooler", name: "Side-Mount Intercooler", ar: "إنتركولر جانبي", price: 180, desc: "Cooler air for a turbo: it builds boost 12% faster. Does nothing on a car without a turbo." },
  { id: "cooler-front", cat: "cooler", name: "Front-Mount Intercooler", ar: "إنتركولر أمامي", price: 260, desc: "2% more boost, but the long pipes make the turbo spool 10% slower. Turbo cars only." },
  { id: "cooler-water", cat: "cooler", name: "Water-Cooled Intercooler", ar: "إنتركولر ماي", price: 520, desc: "2% more boost and no added lag, for twice the money of the front mount. Turbo cars only." },
  // Inside the engine: owned, always on.
  { id: "fuel-pump", cat: "internals", name: "High-Flow Fuel Pump", ar: "طرمبة بانزين", price: 90, desc: "+2% power on an engine with no turbo or supercharger; behind one, nothing. The cheapest gain under the bonnet." },
  { id: "flywheel", cat: "internals", name: "Light Flywheel", ar: "فلايويل خفيف", price: 120, desc: "+2% power on an engine with no turbo or supercharger; behind one, nothing. Less metal to spin up." },
  { id: "headers", cat: "internals", name: "Race Headers", ar: "هدرز", price: 260, desc: "+4% power on an engine with no turbo or supercharger; behind one, nothing. It breathes out sooner." },
  { id: "injectors", cat: "internals", name: "Big Injectors", ar: "بخاخات كبيرة", price: 180, desc: "+3% power on an engine with no turbo or supercharger; behind one, nothing. More fuel up top." },
  { id: "turbo-bearing", cat: "internals", name: "Ball-Bearing Turbo Kit", ar: "بلي للتيربو", price: 900, desc: "The turbo builds boost 35% faster. The answer to a lazy big single; nothing without a turbo." },
  { id: "head-port", cat: "internals", name: "Ported Head", ar: "راس مفتوح", price: 420, desc: "+5% power on an engine with no turbo or supercharger; behind one, nothing. Opened up by hand." },
  { id: "pistons", cat: "internals", name: "Forged Pistons", ar: "بساتم سباق", price: 520, desc: "+6% power on an engine with no turbo or supercharger; behind one, nothing. Higher compression." },
  // Cams, exclusive: one profile at a time.
  { id: "cam-street", cat: "cams", name: "Street Cams", ar: "كامات شارع", price: 230, desc: "+4% power on an engine with no turbo or supercharger, nothing behind one, and +2 km/h on the governor for all. Easy to live with." },
  { id: "cam-race", cat: "cams", name: "Race Cams", ar: "كامات سباق", price: 620, desc: "+9% power on an engine with no turbo or supercharger, nothing behind one, and +4 km/h on the governor for all. The lumpy one." },
  // Two more exhausts; their voices are in EXHAUSTS below.
  { id: "exhaust-oval", cat: "exhaust", name: "Big Oval Cat-Back", ar: "دبة بيضاوية", price: 620, desc: "+9% power. The deepest voice in the shop: all boom, little rasp, ×1.45 louder." },
  { id: "exhaust-screamer", cat: "exhaust", name: "Screamer Pipe", ar: "دبة صراخ", price: 1450, desc: "+13% power, one point under titanium. High and hard, ×1.9 louder, with the biggest pops of all (×2.6)." },
  // Three more boxes.
  { id: "gearbox-long", cat: "gearbox", name: "Highway Final Drive", ar: "قير خط", price: 450, desc: "−6% acceleration for +8 km/h on the governor. Half the tall drive, for half the money." },
  { id: "gearbox-street", cat: "gearbox", name: "Short-Shift Box", ar: "قير شارع", price: 1200, desc: "×1.08 acceleration at every speed, for 6 km/h off the governor. The mild one." },
  { id: "gearbox-seq", cat: "gearbox", name: "Sequential Race Box", ar: "قير سباق متتابع", price: 3900, desc: "×1.2 acceleration like the close box, but only 10 km/h off the governor instead of 16." },
  // One between the plain limited-slip and the clutch pack.
  { id: "diff-helical", cat: "diff", name: "Helical LSD", ar: "دفرنس تروس", price: 1800, desc: "+22% traction and 10% less understeer, between the plain limited-slip and the clutch pack. Pays once power beats grip." },
  // The parts that argue with the body and the wheel.
  { id: "strut-brace", cat: "chassis", name: "Strut Brace", ar: "بار شاصي", price: 160, desc: "One bar across the front towers: steering answers 6% faster. Stacks with the rack." },
  { id: "bushes", cat: "chassis", name: "Solid Bushes", ar: "جلب قوية", price: 150, desc: "5% less understeer: the wheels stay where you point them. Always on." },
  { id: "wheel-small", cat: "chassis", name: "Small Steering Wheel", ar: "سكان صغير", price: 290, desc: "Less to turn: steering answers 10% faster. Stacks with the quick rack." },
  { id: "arb-front", cat: "chassis", name: "Front Anti-Roll Bar", ar: "بار توازن أمامي", price: 340, desc: "12% less body roll, but 8% more understeer. For a car whose tail is too lively." },
  { id: "arb-rear", cat: "chassis", name: "Rear Anti-Roll Bar", ar: "بار توازن خلفي", price: 340, desc: "12% less body roll and 10% less understeer, for 4% more slide. The nose comes round." },
  { id: "springs", cat: "chassis", name: "Stiff Springs", ar: "سبرنقات قوية", price: 380, desc: "+0.15 grip and 15% less body roll. Coilovers replace them: no extra once those are on." },
  // Aero that sits low on the car: it shows in the numbers and barely on the body.
  { id: "aero-canards", cat: "aero", name: "Canards", ar: "زعانف أمامية", price: 180, desc: "+0.15 m/s² downforce at 250 km/h, for 1 km/h off the governor. Small, cheap, always on." },
  { id: "aero-skirts", cat: "aero", name: "Side Skirts", ar: "سكيرتات", price: 240, desc: "+0.15 m/s² downforce at 250 km/h and 4% less slide. Always on." },
  { id: "aero-splitter", cat: "aero", name: "Front Splitter", ar: "سبليتر أمامي", price: 360, desc: "+0.35 m/s² downforce at 250 km/h and 6% less understeer, for 2 km/h off the governor." },
  { id: "aero-diffuser", cat: "aero", name: "Rear Diffuser", ar: "دفيوزر خلفي", price: 420, desc: "+0.3 m/s² downforce at 250 km/h, and it costs no speed at all. Always on." },
  { id: "aero-floor", cat: "aero", name: "Flat Floor", ar: "أرضية مسطحة", price: 780, desc: "+0.25 m/s² downforce at 250 km/h, and +3 km/h on the governor from the cleaner air. Always on." },
  // Real kilos off a 1,400 kg car, so each is worth the same share of power, braking and grip.
  { id: "light-battery", cat: "lightness", name: "Small Battery", ar: "بطارية صغيرة", price: 80, desc: "4 kg off: about +0.3% power, braking and grip. Already out if you have Weight Reduction." },
  { id: "light-seats", cat: "lightness", name: "Racing Seats", ar: "كراسي سباق", price: 120, desc: "6 kg off: about +0.4% power, braking and grip. Already out if you have Weight Reduction." },
  { id: "light-glass", cat: "lightness", name: "Thin Glass", ar: "جام خفيف", price: 120, desc: "4 kg off, up high: about +0.3% power, braking and grip, 4% less body roll. Already out if you have Weight Reduction." },
  { id: "light-strip", cat: "lightness", name: "Stripped Cabin", ar: "كبينة فاضية", price: 170, desc: "11 kg off, carpets and back seat: about +0.8% power, braking and grip. Already out if you have Weight Reduction." },
  { id: "light-wheels", cat: "lightness", name: "Forged Wheels", ar: "رنجات فورج", price: 340, desc: "5 kg off: about +0.4% power, braking and grip, and steering answers 5% faster. Already out if you have Weight Reduction." },
  // Nitrous, exclusive. Each is a whole kit: no need to own the first one.
  { id: "nos-long", cat: "bottle", name: "Big Bottle", ar: "غرشة نيترو كبيرة", price: 1700, desc: "A complete kit: the same +14 m/s² shove for up to 5 s instead of 3. Takes about 22 s to refill." },
  { id: "nos-shot", cat: "bottle", name: "Big Shot Jets", ar: "طلقة نيترو", price: 2100, desc: "A complete kit: +20 m/s² of shove, the hardest hit there is, but only 2.2 s of it. Refills in about 17 s." },
  { id: "nos-twin", cat: "bottle", name: "Twin Bottles", ar: "غرشتين نيترو", price: 3600, desc: "A complete kit: +16 m/s² for up to 6 s, twice the first bottle. Takes about 24 s to refill." },
  { id: "nos-heater", cat: "extras", name: "Bottle Warmer", ar: "سخان النيترو", price: 650, desc: "Any nitrous refills in 40% less time. Does nothing without a kit." },
  // Wheels, exclusive and cosmetic: the finish goes on the car's own rim design.
  { id: "rims-steel", cat: "rims", name: "Steel Wheels", ar: "رنجات حديد", price: 120, desc: "Plain covered steelies: look slow, be quick. Cosmetic." },
  { id: "rims-silver", cat: "rims", name: "Silver Rims", ar: "رنجات فضية", price: 380, desc: "Bright cast alloy on every corner. Cosmetic." },
  { id: "rims-bronze", cat: "rims", name: "Bronze Rims", ar: "رنجات برونزية", price: 450, desc: "Matte forged bronze, not jewellery gold. Cosmetic." },
  { id: "rims-black", cat: "rims", name: "Black Rims", ar: "رنجات سوداء", price: 450, desc: "Satin black that still catches a street lamp. Cosmetic." },
  { id: "rims-white", cat: "rims", name: "White Rims", ar: "رنجات بيضاء", price: 480, desc: "Rally white: the first thing anyone sees at night. Cosmetic." },
  { id: "rims-red", cat: "rims", name: "Red Rims", ar: "رنجات حمراء", price: 520, desc: "Deep red under the arches. Cosmetic." },
  // Horns, exclusive, sound only. Written out because the backend and the engine exports read this list as text; horns.ts holds the voices and tests/modshop.mjs holds the two lists together.
  { id: "horn-stock", cat: "horn", name: "Factory Horn", ar: "هرن الوكالة", price: 0, desc: "The horn this car left the factory with. Free, and always there to go back to. Sound only." },
  { id: "horn-single", cat: "horn", name: "Single Tone", ar: "هرن نغمة وحدة", price: 40, desc: "One note, no opinion. The horn every old saloon on the ring road still has." },
  { id: "horn-beep", cat: "horn", name: "Little Beep", ar: "هرن صغير", price: 40, desc: "Small, high and polite. Clears a pigeon." },
  { id: "horn-twin", cat: "horn", name: "Twin Tone", ar: "هرن نغمتين", price: 80, desc: "Two trumpets a third apart. The sound of a green light somebody has not noticed." },
  { id: "horn-deep", cat: "horn", name: "Deep Pickup", ar: "هرن وانيت", price: 90, desc: "Low and wide, for something with a tray on the back." },
  { id: "horn-sport", cat: "horn", name: "Sport Dual", ar: "هرن سبورت", price: 150, desc: "Sharp, bright and quick off the button. Two notes with an edge on them." },
  { id: "horn-classic", cat: "horn", name: "Old Classic", ar: "هرن قديم", price: 180, desc: "A motor winding up against a steel plate and running down again. Older than the road." },
  { id: "horn-gulf3", cat: "horn", name: "Gulf Three-Note", ar: "ثلاث نغمات خليجي", price: 240, desc: "Three notes in a Gulf rhythm. Hold it and it goes round." },
  { id: "horn-trumpets", cat: "horn", name: "Trumpet Pair", ar: "بوق مزدوج", price: 280, desc: "Two long chrome trumpets, tuned. Loud the way expensive things are loud." },
  { id: "horn-zaffa", cat: "horn", name: "Zaffa Convoy", ar: "هرن الزفّة", price: 300, desc: "The wedding convoy, on one button. Hold it and the whole street knows." },
  { id: "horn-air", cat: "horn", name: "Truck Air Horn", ar: "هرن تريلة", price: 320, desc: "Three trumpets and a tank of air. People move first and look second." },
  { id: "horn-airlong", cat: "horn", name: "Long Air Horn", ar: "هرن تريلة طويل", price: 380, desc: "Five trumpets that take a moment to fill and a moment to let go." },
  { id: "horn-demon", cat: "horn", name: "Demon Growl", ar: "زمجرة الشيطان", price: 600, desc: "Two low notes that do not agree with each other, and something behind them. Comes on Demon Hunter." },
  // <<< mod shop
];

/**
 * An exhaust system, as the car and the ear see it.
 *
 * Every field here is consumed somewhere: `tips`/`bore`/`finish` by the
 * geometry in cars.ts, `pitch`/`rasp`/`loud` by the exhaust voice in
 * sound.ts, `pop` by the backfire — its crack and the size of the flame.
 * The old build had a single `exhaustLevel: 0 | 1` that nothing read at
 * all, so the part that advertised "+7% power, deeper voice" delivered
 * the power and none of the voice.
 */
export interface ExhaustSpec {
  id: "stock" | "sport" | "race" | "titanium" | "square" | "twin"
    | "oval" | "screamer"; // mod shop
  /** Tips out the back, and how wide each bore is in metres. */
  tips: number;
  bore: number;
  /**
   * The shape of the tip itself.
   *
   * Every exhaust in this game used to be a round cylinder and only the
   * count, the bore and the finish changed — which is not how exhausts
   * differ. A squared-off quad and a stack of round tubes read as
   * completely different cars from ten metres behind, and that view is
   * the one a rival spends the whole race looking at.
   */
  shape: "round" | "square" | "oval";
  /**
   * Tubes per exit. One is a tip; two is a pair clustered on each side
   * of the car, the way a straight-through system that has been split
   * comes out. `tips` is the total, so four tips at two per side is two
   * clusters and not four separate holes across the bumper.
   */
  perSide: number;
  finish: "steel" | "chrome" | "ceramic" | "titanium";
  /** Multiplier on the exhaust band's centre frequency. Under one is a
   *  deeper car; a straight pipe drops further than a cat-back can. */
  pitch: number;
  /** Resonance and level of the rasp, against stock. */
  rasp: number;
  loud: number;
  /**
   * The balance of the three bands the pipe speaks in, against stock.
   *
   * An exhaust is not one sound with a volume knob. It is a boom you
   * feel in the floor, a bark in the middle of your hearing, and a rasp
   * on top — and what makes a straight pipe different from a titanium
   * quad is not that one is louder, it is WHICH of those three it leans
   * on. A single band could only ever say "more exhaust"; three can say
   * deep, or hard, or metallic, which is the difference a player is
   * actually buying.
   *
   * low  — the boom. Rises with LOAD, not revs: an engine pulling hard
   *        at 2,000 rpm booms, and the same engine free-revving does not.
   * mid  — the bark. The old single band, and still where the cross-plane
   *        lope is applied, because that is where it is audible.
   * high — the rasp. Rises with revs; this is the metallic edge that only
   *        arrives near the top of a gear.
   */
  tone: { low: number; mid: number; high: number };
  /** How hard it barks on a lift: the crack, and the flame with it. */
  pop: number;
  /** Power, as a fraction added to the accel multiplier. */
  power: number;
}

export const EXHAUSTS: Record<string, ExhaustSpec> = {
  stock: { id: "stock", tips: 2, perSide: 1, bore: 0.05, shape: "round", finish: "steel", pitch: 1, rasp: 1, loud: 1, pop: 1, power: 0, tone: { low: 1, mid: 1, high: 1 } },
  // A cat-back keeps the catalyst and the silencer: deeper and louder,
  // still civil.
  exhaust: { id: "sport", tips: 2, perSide: 1, bore: 0.068, shape: "round", finish: "chrome", pitch: 0.88, rasp: 1.35, loud: 1.3, pop: 1.45, power: 0.07, tone: { low: 1.5, mid: 1.15, high: 0.8 } },
  // Squared tips, one a side. A different car from the back for the
  // same money as the round one, which is the point of it — the tone is
  // a cat-back's tone because the plumbing ahead of the tip is a
  // cat-back's plumbing.
  "exhaust-square": { id: "square", tips: 2, perSide: 1, bore: 0.082, shape: "square", finish: "chrome", pitch: 0.86, rasp: 1.4, loud: 1.35, pop: 1.5, power: 0.08, tone: { low: 1.5, mid: 1.15, high: 0.8 } },
  // Nothing left in the pipe to quieten it. Biggest bore, hardest bark.
  "exhaust-race": { id: "race", tips: 2, perSide: 1, bore: 0.09, shape: "round", finish: "ceramic", pitch: 0.76, rasp: 1.9, loud: 1.7, pop: 2.2, power: 0.11, tone: { low: 1.7, mid: 1.5, high: 1.9 } },
  // Twin tubes each side: one straight-through split into two, so four
  // holes in two clusters. Two smaller bores flow like one big one and
  // resonate higher, which is why a twin-tube system barks rather than
  // booms.
  "exhaust-twin": { id: "twin", tips: 4, perSide: 2, bore: 0.062, shape: "round", finish: "chrome", pitch: 0.82, rasp: 2.0, loud: 1.6, pop: 2.0, power: 0.12, tone: { low: 1.05, mid: 1.6, high: 1.7 } },
  // Four thin-wall tips. Lighter than the race system and higher-strung
  // with it — the rasp is metallic rather than deep.
  "exhaust-ti": { id: "titanium", tips: 4, perSide: 1, bore: 0.058, shape: "round", finish: "titanium", pitch: 0.86, rasp: 2.3, loud: 1.75, pop: 2.4, power: 0.14, tone: { low: 0.6, mid: 1.25, high: 2.4 } },
  // mod shop >>>
  // One big oval a side: a straight, wide bore with the silencer kept. The
  // deepest of them, and the least rasp for its volume.
  "exhaust-oval": { id: "oval", tips: 2, perSide: 1, bore: 0.086, shape: "oval", finish: "steel", pitch: 0.74, rasp: 1.15, loud: 1.45, pop: 1.6, power: 0.09, tone: { low: 2.0, mid: 1.1, high: 0.6 } },
  // A short open pipe. Small bore, no box, and pitched above the titanium.
  "exhaust-screamer": { id: "screamer", tips: 2, perSide: 1, bore: 0.056, shape: "round", finish: "titanium", pitch: 1.06, rasp: 2.2, loud: 1.9, pop: 2.6, power: 0.13, tone: { low: 0.5, mid: 1.7, high: 2.2 } },
  // <<< mod shop
};

/**
 * How far a body leans, in degrees per g of cornering force.
 *
 * Body roll used to be one static constant in engine.ts, so a Jahra
 * Pickup leaned exactly as far as a race-kitted Zeta 300 GTR: 3.15
 * degrees at 1.43 g, every car in the fleet, which is about 2.2 deg/g.
 * That is a well-sorted sports car's figure handed to a pickup.
 *
 * Real roll gradients run from about 1 deg/g on a stiff track car to 6
 * or more on something tall on soft springs, and the physics is no
 * mystery: roll goes as the centre of gravity's height over the roll
 * stiffness. The two things this build knows that stand in for those are
 * the silhouette and what has been bolted to it.
 *
 * Known limit, stated rather than hidden: the Jahra Pickup is built on
 * the `sedan` silhouette, so it takes the saloon's 4.2 rather than the 6
 * or 7 a real pickup would lean. Fixing that properly means the pickup
 * getting a body style of its own, which is a bigger change than this.
 */
const ROLL_DEG_PER_G: Record<"sedan" | "zx" | "gtr" | "rx7" | "hatch" | "pony" | "pickup" | "super" | "suv", number> = {
  // The low, wide coupes. Stiff by construction.
  zx: 2.4,
  rx7: 2.4,
  gtr: 2.6,
  // A long-nosed pony coupe sits higher and softer than a mid-engined car.
  pony: 3.0,
  // Road cars, and the ones that should visibly take a set in a corner.
  hatch: 4.0,
  sedan: 4.2,
  // The softest thing on the road, and by some way. A half-tonne truck
  // carries its mass high on springs sized for a load it is not
  // carrying, so it leans harder than anything else here — which is a
  // handling fact and not a decoration: this number is what the body
  // roll solver reads, so the pickup now visibly takes a set the way it
  // should have been doing since it was drawn as a saloon.
  pickup: 5.4,
  // Tall and heavy, but sprung for its own weight rather than a load, so
  // it sits between the saloon and the truck.
  suv: 4.8,
  // The stiffest thing here, and by construction rather than by tune:
  // a mid-engined car carries its mass low and between the axles.
  super: 2.2,
};

/** What a wide-body kit does to that: arches come with the springs and
 *  bars to match. */
const ROLL_KIT_MULT: Record<KitLevel, number> = {
  street: 1,
  sport: 0.85,
  attack: 0.72,
};

/** Coilovers. Less lean is the single most VISIBLE thing stiffer springs
 *  do, and until now the part changed understeer and grip while the body
 *  went on leaning exactly as far as it had before. */
const ROLL_COILOVER_MULT = 0.65;

/** Degrees per g to the radians the renderer wants, at the 1.43 g the
 *  roll target saturates against (attitude.ts, read rather than copied:
 *  this was a second 14 that could drift from the engine's). */
const ROLL_REF_G = ATTITUDE.rollRefAccel / 9.81;
const rollMaxRad = (degPerG: number) => (degPerG * ROLL_REF_G * Math.PI) / 180;

export type RollStyle = keyof typeof ROLL_DEG_PER_G;

/** The roll gradient, degrees per g, of a silhouette with a kit and
 *  optionally coilovers on it. One law for the player's tune and for
 *  every AI car: a rival in a race-kitted coupe leans as that coupe
 *  does, and traffic — built on the street sedan — as a sedan does. */
export function rollGradientFor(style: RollStyle = "sedan", kit: KitLevel = "street", coilovers = false): number {
  // Every style leans a fifth further than its table figure: the bodies read as
  // stiff, and the lean is what sells a corner.
  return ROLL_DEG_PER_G[style] * 1.2 * ROLL_KIT_MULT[kit] * (coilovers ? ROLL_COILOVER_MULT : 1);
}

/** That gradient as the radians the renderer leans the shell at the
 *  14 m/s² the roll target saturates against (engine.ts). */
export function rollMaxFor(style: RollStyle = "sedan", kit: KitLevel = "street", coilovers = false): number {
  return rollMaxRad(rollGradientFor(style, kit, coilovers));
}

/**
 * How far a car's nose may dive, radians, where that is not the fleet's
 * (attitude.ts pitchDiveMax, 0.045 = 2.6 degrees), or undefined for the
 * fleet's.
 *
 * A three-wheeler's one front tyre stands in the nose, its top 52 mm under
 * the bonnet's skin. The body dives on its springs and the tyre stays on
 * the road, so the tyre rises through the bonnet by (nose axle 2.05 m) x
 * (dive): at 1.45 degrees it touches, and the fleet's 2.6 put it 43 mm
 * above the bonnet in a 200 km/h stop (measured, tests/demon.mjs section 9).
 * 0.0225 rad, 1.3 degrees, leaves 5 mm under overshoot.
 */
export const TRIKE_DIVE_MAX = 0.0225;
export function diveMaxFor(trike?: boolean): number | undefined {
  return trike ? TRIKE_DIVE_MAX : undefined;
}

/**
 * id to hex, for the renderer.
 *
 * Re-exported rather than defined here: the swatches live in paints.ts,
 * which owns nothing but colour, and this file owns nothing but what a
 * thing costs. Two files each holding half a paint was how the hub ended
 * up with a second, anonymous palette that did not match this one.
 */
export const PAINT_COLORS: Record<string, number> = PAINT_HEX;

/**
 * The palette, with its names, for anything that shows swatches outside
 * the garage — the hub's cruise-colour picker, chiefly.
 *
 * The join lives here rather than in paints.ts so that paints.ts imports
 * nothing: it is the bottom of the stack, and a colour that had to know
 * about the shop to know its own name would put a cycle in it.
 *
 * Picking a colour to be seen in online is not buying a tin, so this
 * carries no price and implies no ownership. What it fixes is that the
 * hub used to hold eight anonymous hexes of its own, which meant the
 * colour a player chose to be seen in was one the game could not name
 * and did not sell.
 */
/**
 * Is this part on the shelf for this garage? Everything is, except a
 * retired paint (paints.ts, Paint.retired) the garage does not already
 * own: those are not sold any more, and the people who have one keep
 * seeing it.
 */
export function onShelf(part: { id: string }, owned: readonly string[]): boolean {
  return !RETIRED_PAINTS.has(part.id) || owned.includes(part.id);
}

export const PAINT_SWATCHES: Array<{
  id: string;
  hex: number;
  css: string;
  name: string;
  ar: string;
  family: PaintFamily;
}> = PAINTS.map((p) => {
  const part = PARTS.find((x) => x.id === p.id);
  return {
    id: p.id,
    hex: p.hex,
    css: swatch(p.hex),
    name: p.asColor ?? part?.name ?? p.id,
    ar: p.asColorAr ?? part?.ar ?? "",
    family: p.family,
  };
});

/**
 * How the lacquer is finished — and it is a separate axis from colour.
 *
 * Every car in this game has been a mirror, because there was one paint
 * material and its clearcoat was pinned at 1 with a near-zero roughness.
 * That is a gloss finish and it is only one of the three anybody
 * actually orders.
 *
 * - `gloss` — clearcoat over metallic base. What a car leaves a
 *   showroom in, and what this game has always drawn.
 * - `satin` — a low-gloss lacquer. Reflections are there but spread
 *   out; the horizon band becomes a soft sweep down the flank instead
 *   of a hard line. This is the finish that flatters bodywork, because
 *   a diffuse highlight follows a curve where a sharp one skips across
 *   it.
 * - `matte` — no clearcoat at all. Reads as pigment, kills the
 *   reflection almost entirely, and is the only finish where the SHAPE
 *   of a panel does all the work.
 *
 * Numbers, not adjectives: each is a clearcoat strength, a clearcoat
 * roughness and a basecoat roughness, so "low gloss" means something a
 * renderer can act on.
 */
export type PaintFinish = "gloss" | "highgloss" | "satin" | "matte";

export interface FinishSpec {
  clearcoat: number;
  clearcoatRoughness: number;
  /** Added to the basecoat's own roughness. */
  roughnessAdd: number;
  /** Scales the environment contribution. */
  envScale: number;
  /**
   * Scales the basecoat's metalness — the axis the first three knobs
   * cannot reach, and the one that decides whether a finish is a mirror
   * or a pigment.
   *
   * In a metalness workflow a metal has NO diffuse term: its colour is
   * entirely its reflection, tinted by the base. The finish system was
   * built as if killing the clearcoat and starving the envmap made a
   * surface matte, but a mid-tone matte car still carried the paint's
   * full 0.95 metalness — so it had no diffuse to fall back on, and it
   * rendered as a dim, rough mirror of a suppressed environment. Under
   * this game's blue night that is a dim BLUE mirror, whatever colour
   * was bought.
   *
   * Real matte paint is the opposite object: the flat wrap buries the
   * flake, and what you see is pigment — diffuse first, a whisper of
   * sheen second. So matte pulls the metalness down to a remnant and
   * lets the diffuse carry the actual colour; satin sits between; gloss
   * is untouched, because gloss is the finish the metalness curve was
   * measured against and its numbers are load-bearing.
   */
  metalScale: number;
}

export const FINISHES: Record<PaintFinish, FinishSpec> = {
  // clearcoatRoughness 0.06: the "more clear" half. The lacquer's own
  // reflection is what a clearcoat IS, and at 0.13 it was soft enough to
  // blur the lamp it was reflecting into a smudge. Swept with the
  // basecoat roughness — see cars.ts for the table — and 0.06 is where
  // the highlight becomes an image of a light rather than a glow near
  // one. Not 0.03: nothing sprayed by a human is an optical mirror, and
  // a flawless one reads as a neon strip rather than as a reflection of
  // one.
  //
  // 0.06 -> 0.045. The "neon strip" at 0.03 was never seen: three clamps
  // clearcoatRoughness to 0.0525 in the shader, so 0.03 rendered as
  // 0.0525 — sharper than 0.06, not a mirror. And 0.06 was itself below
  // what Ultra's 512 probe could show: it asks the env map for mip 7.69,
  // a 207-texel face, so the 512 cube bought the lacquer nothing.
  // 0.045 asks for mip 8.52, which only a 512 face holds; cars.ts
  // (PAINT_UNIFORMS) lowers the shader's floor to match the probe, so on
  // Ultra this renders as 0.045 and everywhere else at the 0.0525 floor —
  // still sharper than the 0.06 it replaces. Measured on gloss #c1272d
  // at metalness 0.95 under the lamps (a scratch sweep using paint.mjs's
  // segmentation, one session), 0.045 with the floor at 0.038 on a 512
  // probe against the shipped 0.06 on 256: roof detail — the luma
  // gradient where the buildings reflect — went 2.79 -> 3.33 (+19%) and
  // the reflected windows resolve from one blob into separate windows;
  // the highlight came out a touch smaller and dimmer (8.1% -> 7.7% of
  // the panel, spec 182.5 -> 178.8) and no more than 0.07% of the body
  // clipped. What High gets — 0.0525, env mip 8 against 7.69 — is
  // predicted from the same arithmetic, not measured. Satin and matte
  // are untouched; their lacquer is far above any floor.
  // Glossier default: the basecoat's roughness comes down by 0.08 (0.24 to
  // 0.16) and the environment reflects 10% harder, so the lamps and the
  // buildings sharpen on every free car. Satin and matte add to the same
  // base, so they keep their own numbers; only gloss moved.
  gloss: { clearcoat: 1, clearcoatRoughness: 0.045, roughnessAdd: -0.08, envScale: 1.1, metalScale: 1 },
  // The show lacquer: a mirror over the gloss. The basecoat goes to 0.10
  // (roughnessAdd -0.14) and the environment reflects 35% harder. The
  // clearcoat floor is the shader's own, so its roughness is a request.
  highgloss: { clearcoat: 1, clearcoatRoughness: 0.03, roughnessAdd: -0.14, envScale: 1.35, metalScale: 1 },
  // roughnessAdd 0.16 -> 0.10 and 0.38 -> 0.32: the base they add to
  // (cars.ts PAINT_BASE_ROUGHNESS) went 0.18 -> 0.24 for gloss, and these
  // came down by the same 0.06 so satin still totals 0.34 and matte 0.56,
  // the roughnesses they were measured at.
  satin: { clearcoat: 0.45, clearcoatRoughness: 0.42, roughnessAdd: 0.1, envScale: 0.62, metalScale: 0.8 },
  matte: { clearcoat: 0, clearcoatRoughness: 1, roughnessAdd: 0.32, envScale: 0.3, metalScale: 0.25 },
};

/** The garage part id for each finish, and back again. */
/**
 * The aftermarket mesh grille: the car's own mouth, re-meshed and chromed. The
 * game fits the mouth into the nose band it has (cars.ts faceSpec), so this
 * only has to say what the mouth is made of. Cars with no mouth of their own
 * get a plain mesh the size of a sedan's.
 */
function meshGrille(car: { face?: FaceSpec; style?: string }): FaceSpec {
  const base: FaceSpec = car.face ?? { w: car.style === "pickup" || car.style === "suv" ? 1.3 : 1.1, h: 0.2, pattern: "mesh", pitch: 0.03, surround: "chrome" };
  return { ...base, pattern: "mesh", pitch: 0.026, surround: "chrome" };
}

export const FINISH_OF_PART: Record<string, PaintFinish> = {
  "finish-gloss": "gloss",
  "finish-highgloss": "highgloss",
  "finish-satin": "satin",
  "finish-matte": "matte",
};

export const GLOW_COLORS: Record<string, number> = GLOW_HEX;

// ---------------------------------------------------------------- cars

export type CarClass = "supercar" | "sport" | "normal";

/**
 * How far a car is built. One step per band, and every car has one.
 *
 * - `street` — the basic shelf. A lip, a modest set of over-fenders,
 *   a stripe and a number. What a first car looks like after a month.
 * - `sport` — high performance. A real wing on posts, a splitter,
 *   skirts, arches you can see from the front, and a full livery.
 * - `attack` — supercars. The time-attack build: swan-neck wing,
 *   splitter, canards, vented hood, diffuser, the widest arches in the
 *   game, bronze wheels and teal calipers.
 *
 * Ordered, and the order is used — `kitAtLeast` compares by index rather
 * than by a chain of string equalities, so a part that belongs on sport
 * AND attack is written once.
 */
export type KitLevel = "street" | "sport" | "attack";

/** The ladder, weakest first. Index is the comparison. */
export const KIT_ORDER: KitLevel[] = ["street", "sport", "attack"];

/** Is `kit` at least `want`? The whole reason KitLevel is ordered. */
export function kitAtLeast(kit: KitLevel, want: KitLevel): boolean {
  return KIT_ORDER.indexOf(kit) >= KIT_ORDER.indexOf(want);
}

export interface CarModel {
  id: string;
  name: string;
  ar: string;
  cls: CarClass;
  price: number;
  /** Body silhouette (cars.ts): sedan, zx wedge, gtr coupe, or rx7. */
  style?: "sedan" | "zx" | "gtr" | "rx7" | "hatch" | "pony" | "pickup" | "super" | "suv";
  /**
   * How far the car is built, as a body kit. Every machine on this road
   * has been got at — nobody on the corniche at two in the morning is
   * driving something the way it left the showroom — so this is not
   * optional and there is no "stock" step in it.
   *
   * The three steps are the three bands, and they read from ten metres
   * away, which is the point: you should be able to tell what class of
   * thing has pulled alongside you before you can read its badge.
   */
  kit: KitLevel;
  /**
   * Which wheels it drives.
   *
   * Absent means rear, because that is what every car in this game was
   * until the physics could tell the difference — and one of them said
   * "AWD monster" in its own catalogue text while driving exactly like
   * the rear-driver parked beside it.
   *
   * It is not a performance number. It decides which axle's load the
   * engine may use, and the load transfer already being solved does the
   * rest: a rear-driver squats onto its driven wheels and finds grip, a
   * front-driver squats off them and loses it, and an all-wheel-drive
   * car barely notices pitch at all and pays a transfer case for the
   * privilege.
   */
  drive?: Drivetrain;
  /** A second colour, for cars that wear one from the factory. Drives
   *  the racing stripes; absent means the car is one colour. */
  accent?: number;
  /** Which stripes, when there is an accent. Absent is the centre bar. */
  stripes?: "single" | "twin";
  /** The finish it leaves the showroom in. Absent is gloss. */
  finish?: PaintFinish;
  /** What the car left the factory with. Every machine on the corniche
   *  has a heart before anybody opens the bonnet, and the showroom is
   *  where you meet it. */
  engine: EngineId;
  /**
   * Overall length, in metres. Nose to tail, the way a spec sheet
   * quotes it.
   *
   * This is DATA, not decoration: the shell is scaled until it measures
   * this, so the number on the card and the car in the mirror are the
   * same car. It replaced a hand-tuned scale factor per silhouette plus
   * a flat 1.12 "presence" multiplier over the whole fleet — which made
   * every machine in the game 12% longer than the one it evokes, and
   * meant the only way to know how long a car was was to measure it.
   */
  lengthM: number;
  /** Body width as a multiple of the width its style and length give (default 1).
   *  Wider than the silhouette it evokes, for the cars that are drawn that way. */
  widthMul?: number;
  /** Tank, litres. Real sizes for the shape of car: a three-door
   *  carries forty-odd, a pickup eighty. With the burn model in
   *  engines.ts this is what decides how far the machine goes between
   *  forecourts — and it is why the V8 pickup is not the free lunch its
   *  torque curve makes it look. */
  tankLitres: number;
  /** Base handling before garage mods. */
  power: number; // accel multiplier
  /** The car's governed top speed in km/h — an absolute limiter, not a
   *  bonus. Every car in the showroom has its own, 180 through 405, and
   *  the engine tunes its thrust curve so the number is the real
   *  terminal speed rather than an advertisement. */
  topSpeedKmh: number;
  /**
   * Zero to a hundred, in seconds. Stock, as the showroom sells it.
   *
   * The same kind of number as topSpeedKmh and lengthM, and added for
   * the same reason: it is DATA the simulation is solved to hit, not a
   * label. accel.ts bisects the launch thrust until a forward
   * integration of the game's own longitudinal model lands on this
   * figure, so the card and the stopwatch agree.
   *
   * Before this, acceleration was `power` alone — a multiplier between
   * 0.98 and 1.85 that appeared on no card and, measured, did not bind
   * on anything: thrust came out above the traction cap on every car in
   * the game, so all seventeen launched at their own GRIP figure and
   * the power number was decoration. The Black Demon pulled 2.44 g and
   * a 195 km/h pickup out-dragged four sports cars.
   *
   * `power` is still here and still means something — it is what parts
   * multiply, so a built car beats its card, which is what a garage is
   * for.
   */
  zeroTo100s: number;
  grip: number; // lateral grip m/s²
  brake: number; // braking m/s²
  color: number; // factory paint
  desc: string;
  /**
   * Legends you have to beat before the showroom will sell it.
   *
   * Rarity had exactly one meaning here until now, and that meaning was
   * "expensive" — every machine on the corniche was for sale on the
   * first screen to anyone with the money, so the rarest car in the game
   * was a number with more zeros on it. A car nobody can have yet is a
   * different thing from a car nobody can afford yet.
   */
  /**
   * What the showroom will not sell until you have it.
   *
   * `rivals` is how many legends must be beaten. `car` is a machine that
   * must already be in the driveway, and it exists because `rivals` had
   * run out of room: there are eight legends, one car already asks for
   * all eight, and a second car behind the same gate is not rarer than
   * the first — it is the same car's rarity written twice.
   *
   * So the second key is a different question. Not "how far have you
   * got" but "what did you get there in". A car you can only buy once
   * another specific car is yours is the end of a road rather than a
   * higher number on the same one.
   */
  locked?: { rivals: number; car?: string };
  /**
   * The glass it leaves the factory in.
   *
   * Tint is normally a slider plus a bought film (tint.ts), and that is
   * right for a car somebody tints. It is wrong for a car that was
   * DELIVERED behind black glass — that is not a modification, it is
   * what the machine is, and making the player buy a roll of film to
   * see the car as it is sold would be the shop overruling the
   * showroom. Absent means factory clear glass, which is every other
   * car on the road.
   */
  glass?: { tint: number; film: TintFilm };
  /** The headlamp shape the car is delivered with (a bought lamp set overrides it). */
  lamps?: "stock" | "smoked" | "single" | "round" | "laser";
  /**
   * The wheel it is delivered on, when the car came with its own.
   *
   * Absent means the kit decides — steel on a street car, silver above
   * it, forged bronze on the full attack kit. A car with this in its
   * record overrules that, because a wheel a machine was built around
   * is part of the machine, not a stage of tune.
   */
  rims?: WheelFinish;
  /**
   * Rim diameter in inches, when this car runs a bigger wheel than its
   * body style's default (cars.ts RIM_INCH_BY_STYLE). The tyre's outside
   * size never changes — a bigger rim means a thinner sidewall — so the
   * arches, ride height and skid marks are untouched.
   */
  rimInch?: number;
  /**
   * A livery the car was painted with, as opposed to stickers bought
   * for it. The rally pack is a garage part and stays one; this is for
   * the machine that only comes one way.
   */
  livery?: Livery;
  /** Three wheels: one steering on the centreline, two driving at the
   *  back and bigger than it. A fact about the machine, not a kit. */
  trike?: boolean;
  /** A finished imported model (public/models/<name>.glb) that is the whole car: see wholecar.ts. */
  whole?: string;
  /** A whole-model car keeps its model's own wheels (an off-road truck's) instead of the game's. */
  wholePackWheels?: boolean;
  /**
   * This car's own face: the aperture, what is behind it, what frames
   * it, and whether it has ducts and a lower mouth.
   *
   * Per CAR rather than per silhouette, and that is the point. Six
   * bodies carry seventeen machines, so up to four cars were the same
   * shape in a different colour and the front of every one of them was
   * the same 1050 x 170 dark rectangle. A face is the one part of a car
   * you see for the whole of a race — it is what a rival shows you in
   * your mirror and what the shop card leads with — and it was the part
   * that said least about which car you were looking at.
   */
  face?: FaceSpec;
  /**
   * Parts fitted before it leaves the lot, on top of the factory basics.
   *
   * For a machine that is sold already built. Bought, not free: the
   * price of the car IS the price of the build, which is why the one car
   * that has this costs more than the two next most expensive combined.
   */
  factoryBuild?: string[];
  // mod shop: how the car pulls, in one line, for its card in the showroom.
  pulls?: string; pullsAr?: string;  // mod shop
}

/** The showroom, richest metal first. */
export const CARS: CarModel[] = [
  {
    // THE ONE BEHIND THE ONE YOU CANNOT BUY
    //
    // Black paint, black glass, black wheels, and the horned mark on
    // every side of it. Nobody sells this car and nobody admits to
    // building it; it is the thing that goes past you at four in the
    // morning while you are still congratulating yourself.
    //
    // It is the hammer to the GTR's scalpel and that is deliberate —
    // two end-game cars that are the same car is one end-game car with
    // two prices. The GTR is all-wheel drive, a turbo six and the
    // highest grip and brake figures in the game: it goes where it is
    // pointed. This is rear-wheel drive with a blown 5.7 in the nose,
    // more power and more speed than anything else on the road, and
    // less grip and less brake than the car it is parked next to. It
    // will do 415 and it will also put you in the sea.
    //
    // WHY IT IS RARE
    //
    // Not the price. Rarity in this game already means "beat the
    // legends", and the GTR asks for all eight of them — the whole
    // roster — so there is no larger number left to ask for. A second
    // car behind the same gate is not rarer than the first, it is the
    // same rarity charged twice.
    //
    // So this one asks a different question. Not how far you have got,
    // but what you got there in: the showroom will not sell it until
    // the GTR is already in your driveway. You finish the road, you buy
    // the prize, and only then does the road show you what was behind
    // it.
    id: "black-demon",
    // Demon Hunter: the whole body is a model of its own, built on this car's three wheels by
    // tools/blender/build_demon_hunter.py.
    whole: "whole-demon",
    // Rear-drive and blown: it makes more power than it can put down, which is what a hypercar without four driven wheels does.
    zeroTo100s: 2.6,
    // A mouth and two ducts, all honeycomb, no brightwork anywhere on it.
    face: { w: 1.22, h: 0.24, pattern: "honeycomb", pitch: 0.038, surround: "carbon", ducts: true, lower: true, badge: false },
    drive: "rwd",
    finish: "gloss",
    name: "Demon Hunter",
    ar: "صائد الشياطين",
    cls: "supercar",
    kit: "attack",
    style: "gtr",
    price: 420000,
    locked: { rivals: 8, car: "kaiju-r" },
    engine: "v8-57",
    lengthM: 4.66,
    widthMul: 1.1,
    // Its own stripe colour. Without one it took the fleet default, flag
    // green, which read as a stray green strip on a black-and-ember car.
    accent: 0x7a1208,
    tankLitres: 82,
    power: 1.85,
    topSpeedKmh: 415,
    grip: 17.2,
    brake: 44,
    // Not 0x000000. A car at true black has no shading left to describe
    // its own shape with — it stops being bodywork and becomes a hole
    // in the picture, which is a thing this game has already had to fix
    // once on a dark blue. This is black enough that nobody would call
    // it anything else, and light enough that the sodium lamps still
    // find the shoulder line.
    color: 0x0b0a0d,
    // Delivered behind black glass and on black forged wheels. Both are
    // in the record rather than in the shop because they are not
    // modifications — you cannot buy this car without them, and making
    // the player buy a roll of film to see it as it is sold would be
    // the garage overruling the showroom.
    glass: { tint: 95, film: "carbon" },
    rims: "black",
    livery: "demon",
    // THREE WHEELS. One on the centreline steering, two at the back
    // driving. The front one is the giant, 1.72 times the fleet's wheel
    // (0.583 m rolling, 1.17 m across), and the rear pair are 1.4 times
    // it (0.475 m). Nothing else in the game is shaped like this, which
    // is the point of the car you cannot buy until everything else is
    // already yours.
    trike: true,
    desc: "Rear-drive, blown 5.7, and the fastest thing on the corniche. Black paint, black glass, black wheels and the horned mark on all four sides. The showroom will not sell it until the Kaiju R is already yours.",
    factoryBuild: [
      "twin-turbo",
      "intake",
      "ecu",
      "exhaust-ti",
      "brakes-carbon",
      "tires-slick",
      "lsd",
      "coilovers",
      "cage",
      "rack",
      "weight",
      "nos",
    ],
  },
  {
    // THE ONE YOU CANNOT BUY
    //
    // The GTR homologation of the Zeta 300: the same long-nose wedge,
    // rebuilt around the twin-turbo six with the whole outside of the
    // car turned into aerodynamics — swan-neck wing, splitter, canards,
    // dive planes, skirts and a diffuser — and delivered with the full
    // house already bolted in. Nothing else in the game stops harder or
    // holds on longer — the Black Demon above is faster in a straight
    // line and does not do either, which is the whole difference
    // between the two of them.
    //
    // Its price is not what makes it rare. The showroom will not sell it
    // at any price until every legend on the roster has been beaten,
    // which is the only thing in this game that money cannot buy.
    id: "zeta-300-gtr",
    rims: "gold",
    rimInch: 20,
    // The whole body is an imported model, not the shared profile.
    whole: "whole-r35",
    // All four wheels driven and a factory launch: the quickest thing here off the line, which is the half of the argument the Demon loses.
    zeroTo100s: 2.4,
    // The Z32's grille-less nose kept, with the homologation car's ducts cut into it.
    face: { w: 1.3, h: 0.1, dy: -0.03, pattern: "mesh", pitch: 0.028, surround: "carbon", ducts: true, lower: true },
    drive: "awd",
    finish: "gloss",
    name: "Zeta 300 GTR",
    ar: "زيتا ٣٠٠ جي تي آر",
    cls: "supercar",
    kit: "attack",
    style: "zx",
    price: 240000,
    locked: { rivals: 8 },
    engine: "i6-30tt",
    lengthM: 4.7,
    tankLitres: 70,
    power: 1.7,
    topSpeedKmh: 405,
    grip: 18,
    brake: 46,
    color: 0x3b2a5a, // midnight purple, and only ever midnight purple
    desc: "The homologation car. Full aero shell, twin-turbo six, and the entire catalogue fitted at the factory. Beat every legend on the road and it is yours to buy — until then it is not for sale.",
    // Everything that is strictly an upgrade. Both gearboxes are
    // deliberately absent: close-ratio trades 16 km/h of governor for
    // acceleration and tall trades the other way, so neither is an
    // improvement on a car built to do both — they are choices, and
    // this one is delivered with the factory's.
    factoryBuild: [
      "twin-turbo",
      "intake",
      "ecu",
      "exhaust-ti",
      "brakes-carbon",
      "tires-slick",
      "lsd",
      "coilovers",
      "cage",
      "rack",
      "weight",
      "nos",
    ],
  },
  {
    id: "efreet-rx-kai",
    // Design signature: its own wheel, lamps and details.
    rims: "black",
    rimInch: 19,
    lamps: "smoked",
    // A rotary makes its power high up, so it is quicker down the road than away from the line.
    zeroTo100s: 3.0,
    // A rotary breathes through its bumper: small mouth, big lower, no frame.
    face: { w: 0.94, h: 0.13, pattern: "mesh", pitch: 0.026, surround: "none", ducts: true, lower: true },
    drive: "rwd",
    finish: "satin",
    name: "Efreet RX Kai",
    ar: "عفريت آر إكس كاي",
    cls: "supercar",
    kit: "attack",
    style: "rx7",
    price: 120000,
    engine: "i6-30tt",
    lengthM: 4.42,
    tankLitres: 55,
    power: 1.66,
    topSpeedKmh: 400,
    grip: 17.5,
    brake: 44,
    color: 0x6e5530, // dark bronze (was a vivid factory colour: the lineup is muted)
    desc: "One-off time-attack build on the twin-turbo six — swan-neck wing, canards, bronze forged wheels. The fastest thing on Gulf Road that money alone can buy.",
  },
  {
    id: "sahara-v12",
    // The whole body is an imported model, not the shared profile.
    whole: "whole-bugatti",
    // Design signature: its own wheel, lamps and details.
    rims: "black",
    rimInch: 20,
    lamps: "round",
    glass: { tint: 35, film: "mirror" },
    // A grand tourer: fast, and not trying to break your neck about it.
    zeroTo100s: 3.2,
    // Fine slats behind chrome — the grand tourer of the three wedges.
    face: { w: 1.16, h: 0.13, pattern: "slat", pitch: 0.026, surround: "chrome", lower: true, badge: true },
    drive: "rwd",
    finish: "gloss",
    name: "Sahara V12",
    ar: "صحارى في ١٢",
    cls: "supercar",
    kit: "attack",
    style: "zx",
    price: 70500,
    engine: "v8-57",
    lengthM: 4.6,
    tankLitres: 90,
    power: 1.62,
    topSpeedKmh: 385,
    grip: 16.4,
    brake: 42,
    color: 0xd8c9a0, // desert sand (was a vivid factory colour: the lineup is muted)
    desc: "Big-block V8 hypercar. Nothing on the corniche leaves a corner harder.",
  },
  {
    id: "falcon-720",
    // The whole body is an imported model, not the shared profile.
    whole: "whole-porsche",
    // Design signature: its own wheel, lamps and details.
    rims: "silver",
    rimInch: 20,
    lamps: "laser",
    zeroTo100s: 3.4,
    // Two heavy blades, painted surround: the blunt one.
    face: { w: 1.24, h: 0.16, pattern: "bar", pitch: 0.075, surround: "body", lower: true },
    drive: "rwd",
    finish: "matte",
    name: "Falcon 720",
    ar: "الصقر ٧٢٠",
    cls: "supercar",
    kit: "attack",
    style: "zx",
    price: 65000,
    engine: "v8-57",
    lengthM: 4.5,
    tankLitres: 72,
    power: 1.5,
    topSpeedKmh: 360,
    grip: 15.8,
    brake: 40,
    color: 0x742d3a, // wine (was a vivid factory colour: the lineup is muted)
    desc: "Mid-engine V8, feather light, screams past 300.",
  },
  {
    id: "storm-s8",
    // Design signature: its own wheel, lamps and details.
    rims: "bronze",
    rimInch: 21,
    lamps: "smoked",
    glass: { tint: 45, film: "carbon" },
    // A supercar-class saloon carries saloon weight.
    zeroTo100s: 3.8,
    style: "super",
    // The big saloon's face: the widest mouth in the game, framed.
    face: { w: 1.3, h: 0.26, pattern: "mesh", pitch: 0.042, surround: "chrome", ducts: true, badge: true },
    drive: "awd",
    finish: "gloss",
    name: "Storm S8",
    ar: "عاصفة إس ٨",
    cls: "supercar",
    kit: "attack",
    price: 54000,
    engine: "i6-30tt",
    lengthM: 4.8,
    tankLitres: 68,
    power: 1.4,
    topSpeedKmh: 335,
    grip: 15.2,
    brake: 38,
    color: 0x1f2933,
    desc: "All-wheel-drive missile. Launches like a catapult.",
  },
  {
    id: "anniversary-30",
    // Design signature: its own wheel, lamps and details.
    rims: "steel",
    rimInch: 16,
    lamps: "round",
    // A pony car: all of it at the back, none of it in the tyres.
    zeroTo100s: 4.8,
    // Three chrome blades across a full-width mouth. Nothing subtle about it.
    face: { w: 1.34, h: 0.26, pattern: "bar", pitch: 0.11, surround: "chrome", badge: true },
    drive: "rwd",
    finish: "gloss",
    name: "Bareed 30 Anniversary",
    ar: "بريد ٣٠ الذكرى",
    cls: "sport",
    kit: "sport",
    style: "pony",
    price: 35000,
    engine: "v8-57",
    // 4.92 m of it, and almost none of that behind the driver.
    lengthM: 4.92,
    tankLitres: 61,
    power: 1.31,
    topSpeedKmh: 300,
    // Live rear axle and a lot of torque: it goes where it is pointed
    // until it does not, and then it goes sideways.
    grip: 12.4,
    brake: 33,
    color: 0xf2f2ee, // arctic white, and it wears the stripes
    accent: 0xf04b16, // the orange over the top
    stripes: "twin",
    desc: "Anniversary white with twin orange over the top. Long nose, live axle, 5.7 V8 — it turns in like a boat and leaves like a train.",
  },
  {
    id: "kaiju-r",
    // The whole body is an imported model, not the shared profile.
    whole: "whole-r34",
    // Design signature: its own wheel, lamps and details.
    rims: "bronze",
    rimInch: 18,
    lamps: "stock",
    stripes: "single",
    accent: 0xf2f4f7,
    zeroTo100s: 4.4,
    // Slats and ducts, body-coloured frame — the box-arched coupe.
    face: { w: 1.18, h: 0.2, pattern: "slat", pitch: 0.034, surround: "body", ducts: true },
    drive: "awd",
    finish: "gloss",
    name: "Kaiju R",
    ar: "كايجو آر",
    cls: "supercar",
    kit: "attack",
    style: "gtr",
    price: 73500,
    engine: "i6-30tt",
    lengthM: 4.6,
    tankLitres: 74,
    power: 1.34,
    topSpeedKmh: 310,
    grip: 16.2, // AWD monster — nothing in the class sticks like it
    brake: 38,
    color: 0x4a68a8, // slate blue (was a vivid factory colour: the lineup is muted)
    desc: "Four round tails, boxed arches, AWD bite. Add the GT Wing to complete the legend.",
  },
  {
    id: "efreet-rx",
    // Design signature: its own wheel, lamps and details.
    rims: "silver",
    rimInch: 17,
    lamps: "single",
    zeroTo100s: 5.2,
    // The same small mouth as the Kai, in chrome and without the ducts.
    face: { w: 0.9, h: 0.1, pattern: "slat", pitch: 0.024, surround: "chrome", lower: true },
    drive: "rwd",
    finish: "satin",
    name: "Efreet RX",
    ar: "عفريت آر إكس",
    cls: "sport",
    kit: "sport",
    style: "rx7",
    price: 31000,
    engine: "f6-25",
    lengthM: 4.3,
    tankLitres: 60,
    power: 1.3,
    topSpeedKmh: 295,
    grip: 14.8,
    brake: 35,
    color: 0xb06a52, // rotary brick (was a vivid factory colour: the lineup is muted)
    desc: "Flat-six curves — pop-ups up, first light on the horizon, nothing else on the road.",
  },
  {
    id: "zeta-300",
    // The whole body is an imported model (the Supra shape), not the zx profile.
    whole: "whole-supra",
    // Design signature: its own wheel, lamps and details.
    rims: "gold",
    rimInch: 17,
    lamps: "stock",
    zeroTo100s: 5.8,
    // The stock Z32 slot: nothing above the bumper at all.
    face: { w: 1.22, h: 0.07, dy: -0.02, pattern: "slat", pitch: 0.028, surround: "none", lower: true },
    drive: "awd",
    finish: "gloss",
    name: "Zeta 300",
    ar: "زيتا ٣٠٠",
    cls: "sport",
    kit: "sport",
    style: "zx",
    price: 27500,
    engine: "i6-30tt",
    lengthM: 4.31,
    tankLitres: 70,
    power: 1.26,
    topSpeedKmh: 275,
    grip: 13.9,
    brake: 34,
    color: 0x1f4a3f, // Z32 deep green (was a vivid factory colour: the lineup is muted)
    desc: "Twin-turbo wedge from the golden era — one light bar, no grille, all nose.",
  },
  {
    id: "gulf-coupe-rs",
    // Design signature: its own wheel, lamps and details.
    rims: "silver",
    rimInch: 17,
    lamps: "round",
    stripes: "single",
    accent: 0x007a3d,
    // Front-driven, so it spends the first metre pushing its own nose up.
    zeroTo100s: 5.6,
    // Honeycomb in a painted frame, under the hot hatch's nose stripe.
    face: { w: 1.0, h: 0.15, pattern: "honeycomb", pitch: 0.036, surround: "body", badge: true },
    drive: "fwd",
    finish: "gloss",
    name: "Gulf Coupe RS",
    ar: "كوبيه الخليج آر إس",
    cls: "sport",
    kit: "sport",
    style: "hatch",
    price: 33000,
    engine: "i4-20t",
    lengthM: 4.28,
    tankLitres: 50,
    power: 1.28,
    topSpeedKmh: 285,
    grip: 14.6,
    brake: 35,
    // The colour a fast three-door is supposed to be.
    color: 0x3f6b72, // petrol (was a vivid factory colour: the lineup is muted)
    desc: "Three-door hot hatch: short, upright, red stripe across the nose. Small car, big hurry."
  },
  {
    id: "salmiya-turbo",
    // Design signature: its own wheel, lamps and details.
    rims: "silver",
    rimInch: 18,
    lamps: "smoked",
    glass: { tint: 25, film: "dyed" },
    zeroTo100s: 6.6,
    // The tuned saloon: the shopping car's face with a mouth cut under it.
    face: { w: 1.1, h: 0.17, pattern: "slat", pitch: 0.036, surround: "chrome", badge: true, lower: true },
    drive: "fwd",
    finish: "gloss",
    name: "Salmiya Turbo GT",
    ar: "تيربو السالمية جي تي",
    cls: "sport",
    kit: "sport",
    price: 24000,
    engine: "i4-20t",
    lengthM: 4.64,
    tankLitres: 60,
    power: 1.2,
    topSpeedKmh: 255,
    grip: 13.8,
    brake: 32,
    color: 0x96819e, // dusty mauve (was a vivid factory colour: the lineup is muted)
    desc: "The street favourite. Boost from every corner exit.",
  },
  {
    id: "hawally-2t",
    // The whole body is an imported model, not the shared profile.
    whole: "whole-dodge",
    // Design signature: its own wheel, lamps and details.
    rims: "black",
    rimInch: 18,
    lamps: "round",
    zeroTo100s: 8.2,
    // Two bars and a badge. A car from a rental fleet.
    face: { w: 1.06, h: 0.16, pattern: "bar", pitch: 0.07, surround: "chrome", badge: true },
    drive: "fwd",
    finish: "satin",
    name: "Hawally Sport 2T",
    ar: "حولي سبورت ٢ تي",
    cls: "normal",
    kit: "street",
    price: 22500,
    engine: "i4-20t",
    lengthM: 4.8,
    tankLitres: 55,
    power: 1.12,
    topSpeedKmh: 240,
    grip: 13.2,
    brake: 30,
    color: 0xa88c4a, // dusty gold (was a vivid factory colour: the lineup is muted)
    desc: "Cheap thrills with a real chassis under them.",
  },
  {
    id: "deera-sedan",
    // Design signature: its own wheel, lamps and details.
    rims: "steel",
    rimInch: 16,
    lamps: "stock",
    zeroTo100s: 9.5,
    // The finest slats in the game, which is what a cheap radiator grille is.
    face: { w: 1.04, h: 0.14, pattern: "slat", pitch: 0.022, surround: "chrome", badge: true },
    drive: "fwd",
    finish: "gloss",
    name: "Deera Sedan",
    ar: "سيدان الديرة",
    cls: "normal",
    kit: "street",
    price: 8500,
    engine: "i4-20t",
    lengthM: 4.7,
    tankLitres: 60,
    power: 1.05,
    topSpeedKmh: 220,
    grip: 12.6,
    brake: 28,
    color: 0x34495e,
    desc: "Comfortable, quiet, quicker than it looks.",
  },
  {
    id: "jahra-pickup",
    // The whole body is an imported model, not the shared profile.
    whole: "whole-ford",
    // The truck keeps the off-road wheels its model came with.
    wholePackWheels: true,
    // Design signature: its own wheel, lamps and details.
    rims: "black",
    rimInch: 17,
    lamps: "stock",
    // A V8 in a truck is genuinely quick in a straight line and nowhere else, which is the whole joke of this vehicle.
    zeroTo100s: 8.0,
    style: "pickup",
    // A truck: the tallest, widest aperture here, two fat chrome blades.
    face: { w: 1.4, h: 0.3, pattern: "bar", pitch: 0.13, surround: "chrome", badge: true },
    drive: "rwd",
    finish: "matte",
    name: "Jahra Pickup",
    ar: "ونيت الجهراء",
    cls: "normal",
    kit: "street",
    price: 6000,
    engine: "v8-57",
    // 5.16, and the number is a treaty between three measurements. This
    // car has no authored profile — it rides the sedan shell, and a
    // uniform scale carries width along with length, so at 5.35 m it
    // came out 2.27 m across, the widest thing in the game by 28 cm.
    // But the fleet-spread rule needs the pickup to stay the long end
    // of the range (a supermini and a pickup should not be within 1.2 m
    // of each other), which pins the length above 5.15. 5.16 lands the
    // width at 2.19 — a truck's honest share of a lane, banded as such
    // in the fitment tool — while keeping the spread the roster claims.
    // The real fix is an authored pickup profile, longer and narrower
    // than the sedan it borrows; until then this is the best the shell
    // can be.
    lengthM: 5.0,
    tankLitres: 80,
    power: 1.0,
    topSpeedKmh: 195,
    grip: 12.0,
    brake: 27,
    color: 0x6e7f8d,
    desc: "Heavy, honest, and it never dies.",
  },
  {
    id: "sharq-hatch",
    // The whole body is an imported model, not the shared profile.
    whole: "whole-mini",
    // Design signature: its own wheel, lamps and details.
    rims: "silver",
    rimInch: 15,
    lamps: "round",
    // The slowest thing here after the one you are given.
    zeroTo100s: 10.8,
    // The smallest face on the road, and painted rather than chromed.
    face: { w: 0.88, h: 0.11, pattern: "slat", pitch: 0.028, surround: "body", badge: true },
    drive: "fwd",
    finish: "gloss",
    name: "Sharq Hatch",
    // It is called a hatch and it was built as a saloon. The hatch
    // profile is authored shorter and proportionally wider, which is
    // also the only way a 3.95 m car comes out 1.65 m wide instead of
    // 1.51 — a uniform scale carries width along with length.
    style: "hatch",
    ar: "شرق هاتش",
    cls: "normal",
    kit: "street",
    price: 0,
    engine: "i4-16",
    lengthM: 3.9,
    tankLitres: 42,
    power: 0.98,
    topSpeedKmh: 203,
    grip: 12.4,
    brake: 27,
    color: 0x6f8a6a, // sage (was a vivid factory colour: the lineup is muted)
    desc: "Tiny, tossable, easy on the wallet.",
  },
  {
    id: "wain-special",
    // The car you start with. It is not supposed to win anything.
    zeroTo100s: 11.5,
    style: "pickup",
    // One blade, no frame. The car you are given.
    face: { w: 1.0, h: 0.15, pattern: "bar", pitch: 0.08, surround: "none", badge: true },
    drive: "rwd",
    finish: "satin",
    name: "Wain Special",
    ar: "وين سبيشال",
    cls: "normal",
    kit: "street",
    price: 0,
    engine: "i4-16",
    lengthM: 4.45,
    tankLitres: 50,
    power: 1.0,
    topSpeedKmh: 180,
    grip: 12.0,
    brake: 26,
    color: 0xf2f4f7,
    desc: "The car you showed up in. It owes you nothing.",
  },
];

/**
 * The three bands, in the words the showroom uses for them.
 *
 * Read from the cheap end, the fleet now runs five basic, four high
 * performance and six supercars. It used to be four, six and five, which
 * put a 16,000 KD saloon in the same band as a 38,000 KD coupe and left
 * the top of the showroom looking thin — two cars into the supercar
 * shelf and you had already met most of it.
 *
 * "SPORT CARS" became HIGH PERFORMANCE because the middle band is what
 * it is by what it does, not by what it looks like: a Salmiya Turbo is
 * not a sports car, it is a fast saloon, and so is most of that shelf.
 */
/*
 * Two scripts, two strings.
 *
 * These were one string each — "SUPERCARS · سوبر كار" — set in a label
 * class that letterspaces at 0.16em. Latin letterspacing is a typographic
 * choice; Arabic letterspacing is a typographic ERROR, because the script
 * is cursive and the letters join. Spacing them apart does not track the
 * word, it breaks it into disconnected glyphs. In one text node there is
 * no way to say so — the tracking applies to the whole run — so the two
 * halves are separate now and the Arabic half is set in .grn-ar, which
 * puts the spacing back to normal and reaches for the Arabic face.
 */
export const CLASS_LABELS: Record<CarClass, { en: string; ar: string }> = {
  supercar: { en: "SUPERCARS", ar: "سوبر كار" },
  sport: { en: "HIGH PERFORMANCE", ar: "أداء عالي" },
  normal: { en: "BASIC", ar: "أساسي" },
};

/** The pair as one string, for anywhere that can only carry one — the
 *  public API's `classLabel`, which is a data field and not type. */
export function classLabel(cls: CarClass): string {
  return `${CLASS_LABELS[cls].en} · ${CLASS_LABELS[cls].ar}`;
}

export function getCar(id: string): CarModel {
  return CARS.find((c) => c.id === id) ?? CARS[CARS.length - 1];
}

/**
 * How far the career has got — the number of legends beaten.
 *
 * The engine has owned this key since the day it was written and kept it
 * to itself, which was fine while nothing else needed to know. The
 * showroom needs to know now, and two files each holding their own copy
 * of a storage key is how a save ends up with two answers to the same
 * question. It lives here, next to the cars it gates.
 */
export const PROGRESS_KEY = "gulf-road-nights-progress";

export function rivalsBeaten(): number {
  try {
    const v = parseInt(localStorage.getItem(PROGRESS_KEY) ?? "0", 10);
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch {
    return 0;
  }
}

export function saveRivalsBeaten(n: number): void {
  try {
    localStorage.setItem(PROGRESS_KEY, String(n));
  } catch {}
}

/** How many more legends stand between the player and this car, or 0 if
 *  the showroom will sell it. */
export function lockedBy(car: CarModel, beaten = rivalsBeaten()): number {
  return Math.max(0, (car.locked?.rivals ?? 0) - beaten);
}

/**
 * The car that has to be in the driveway first, or null.
 *
 * The second half of the lock, and a separate function rather than a
 * second return value from the one above because they are asked in
 * different places: the showroom card needs both, the buy path needs
 * both, and the tools that dump the roster only ever wanted the count.
 *
 * Returns the MODEL rather than the id so every caller can say the
 * car's name without looking it up — a locked card that says "you need
 * zeta-300-gtr" is the save file talking, not the showroom.
 */
export function lockedByCar(car: CarModel, owned: string[]): CarModel | null {
  const need = car.locked?.car;
  if (!need || owned.includes(need)) return null;
  return CARS.find((c) => c.id === need) ?? null;
}

/** Whether the showroom will sell this car at all — both keys, in one
 *  place, so the button and the rule behind the button cannot disagree
 *  about what is for sale. */
export function forSale(car: CarModel, owned: string[], beaten = rivalsBeaten()): boolean {
  return onShowroom(car, owned) && lockedBy(car, beaten) === 0 && lockedByCar(car, owned) === null;
}

/**
 * The cars the showroom shows and sells right now: the free starter and the
 * cars with the new bodies. Every other car stays in the catalogue — its
 * model, renders, rival entries and saved games all keep working — it is
 * just not on the floor. A garage that already owns one keeps seeing it
 * and keeps driving it. To put a car back on sale, add its id here.
 */
export const SHOWROOM_ROSTER: ReadonlySet<string> = new Set([
  // The nine cars that wear the new bodies (their records set whole:). Sharq Hatch is the free car.
  "black-demon", "sharq-hatch", "jahra-pickup", "hawally-2t", "zeta-300", "kaiju-r", "falcon-720", "sahara-v12", "zeta-300-gtr",
]);

export function onShowroom(car: { id: string }, owned: readonly string[]): boolean {
  return SHOWROOM_ROSTER.has(car.id) || owned.includes(car.id);
}

/** Stake tiers offered before a race; higher rivals allow bigger money. */
export const WAGERS = [250, 500, 1000, 2500, 5000, 10000, 25000];

/**
 * What has been bought for ONE car, and what that car is wearing.
 *
 * Parts belong to a machine, not to a player. A turbo in the Zeta is not
 * a turbo in the Deera — you buy it again, for that car, the way you
 * would have to. The garage used to hold a single owned list that
 * followed you into whatever you drove, so the first turbo upgraded all
 * fourteen cars at once and every car after your first arrived fully
 * built. That left the shop with nothing to sell and the driveway with
 * no reason to hold more than one machine.
 */
export interface CarBuild {
  owned: string[];
  equipped: Partial<Record<ExclusiveCat, string>>;
  /** Litres left in the tank, saved with the car.
   *
   * Fuel that resets on every load is fuel nobody has to think about,
   * and a petrol station nobody has to visit. Saved, it is a thing you
   * left in a state — which is the point of having it at all.
   *
   * Undefined means "never driven": a car leaves the lot full. */
  fuel?: number;
  /**
   * Window tint, 0 to 100 per cent.
   *
   * A slider rather than a part, because tint is not a thing you own —
   * it is a thing you chose, anywhere on a continuum, and three
   * purchasable steps would be a worse answer to the same question. 0
   * is factory glass; 100 is limo black, where you cannot make out the
   * driver at all.
   *
   * Per CAR rather than per save: tint is bodywork, and a player with
   * two cars has two opinions about it. Optional, so every save written
   * before this existed still loads as factory.
   */
  tint?: number;
}

/** Which film each shop part puts on the glass. */
export const FILM_OF_PART: Record<string, TintFilm | undefined> = {
  "film-dyed": "dyed",
  "film-carbon": "carbon",
  "film-mirror": "mirror",
};

/** Factory glass, for a build that has never been to the tint shop. */
export const DEFAULT_TINT = 0;

/** Clamp whatever a save or a slider hands us into 0..100. */
export function clampTint(v: number | undefined): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return DEFAULT_TINT;
  return Math.max(0, Math.min(100, Math.round(v)));
}

export interface GarageState {
  kd: number;
  /** Cars in the driveway, and the one currently being driven. */
  cars: string[];
  car: string;
  /** One build per car, keyed by car id. */
  builds: Record<string, CarBuild>;
}

/** A car as it leaves the lot: factory paint, no glow, nothing fitted —
 *  unless the car is sold already built, in which case its factory kit
 *  is bolted in and equipped here rather than left as a list somebody
 *  has to remember to apply. */
export function freshBuild(carId?: string): CarBuild {
  const build: CarBuild = {
    // The basic panel filter comes with the car, like the paint does —
    // and so does the open diff, because a car without a differential
    // does not roll out of a showroom. Both are free and both are
    // fitted, so the slot is never empty and the shop always has a
    // "this is what you have now" to argue against.
    owned: ["paint-white", "glow-none", "intake-basic", "diff-open"],
    equipped: {
      paint: "paint-white",
      glow: "glow-none",
      intake: "intake-basic",
      diff: "diff-open",
    },
  };
  const factory = carId ? CARS.find((c) => c.id === carId)?.factoryBuild : undefined;
  for (const id of factory ?? []) {
    const part = PARTS.find((p) => p.id === id);
    if (!part || build.owned.includes(id)) continue;
    build.owned.push(id);
    // An exclusive part is not fitted by owning it, which is exactly the
    // trap here: a "fully built" car whose parts were all in the boot.
    if (EXCLUSIVE_CATS.has(part.cat)) {
      build.equipped[part.cat as keyof CarBuild["equipped"]] = id;
    }
  }
  return build;
}

/**
 * Litres in the tank right now.
 *
 * The floor is the kind part. A car saved bone dry would load stranded
 * on the hard shoulder with no way to reach a pump and no way to earn
 * the KD for one — a save file that has locked itself. Anything below a
 * tenth of a tank comes back with a tenth, which is a few kilometres:
 * enough to reach a forecourt and not enough to pretend nothing
 * happened.
 */
export function fuelOf(g: GarageState, carId: string = g.car): number {
  const car = getCar(carId);
  const saved = buildOf(g, carId).fuel;
  if (saved === undefined) return car.tankLitres;
  return Math.max(car.tankLitres * 0.1, Math.min(car.tankLitres, saved));
}

/** Write the tank back. Called when a race ends and at the pump. */
export function setFuel(litres: number, carId?: string): number {
  const g = loadGarage();
  const id = carId ?? g.car;
  const capped = Math.max(0, Math.min(getCar(id).tankLitres, litres));
  editBuild(g, id).fuel = capped;
  saveGarage(g);
  return capped;
}

/** A car's build, for reading. Never writes: the shop asks about cars it
 *  has not bought yet, and a read should not conjure a driveway entry. */
export function buildOf(g: GarageState, carId: string = g.car): CarBuild {
  return g.builds[carId] ?? freshBuild(carId);
}

/** The stored build, created on demand — for code that is about to
 *  change it, so a newly bought machine needs no special case. */
export function editBuild(g: GarageState, carId: string = g.car): CarBuild {
  let b = g.builds[carId];
  if (!b) {
    b = freshBuild(carId);
    g.builds[carId] = b;
  }
  return b;
}

/** What a new save starts with, in KD. Also the referral bonus — see
 *  REFERRAL_KD — because doubling a new player's money is a real
 *  welcome and 10 KD to somebody with 4,000 is not. */
export const STARTING_KD = 10;

const KEY = "gulf-road-nights-garage";

/**
 * The racing number on each car's door. Most cars take a number from a
 * hash of their id, which is unique but arbitrary; these are the numbers
 * the cars are meant to carry. Any car not listed keeps the hash.
 */
export const DOOR_NUMBERS: Readonly<Record<string, number>> = {
  "anniversary-30": 30,
  "zeta-300": 31,
  "gulf-coupe-rs": 28,
  "wain-special": 29,
  "sharq-hatch": 32,
};

/** The door number for a car id: its listed number, else the id's hash
 *  in 10..99 (the same hash the game always used). */
export function doorNumberFor(carId: string): number {
  const listed = DOOR_NUMBERS[carId];
  if (listed !== undefined) return listed;
  let h = 0;
  for (const ch of carId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return (h % 90) + 10;
}

export function loadGarage(): GarageState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const g = JSON.parse(raw) as GarageState;
      // A save from before builds were per-car carried one owned list at
      // the top level. It belongs to whatever was being driven when it
      // was written — nobody loses a part they paid for, and the rest of
      // the driveway starts clean, which is what it should have been.
      const legacy = g as unknown as Partial<CarBuild>;
      if (typeof g.kd === "number" && (Array.isArray(legacy.owned) || g.builds)) {
        // Saves from before the dealership existed start in the freebie
        if (!Array.isArray(g.cars) || g.cars.length === 0) g.cars = ["wain-special"];
        if (!g.car || !g.cars.includes(g.car)) g.car = g.cars[0];
        g.builds = g.builds ?? {};
        if (Array.isArray(legacy.owned)) {
          g.builds[g.car] = {
            owned: legacy.owned,
            equipped: legacy.equipped ?? {},
          };
          delete legacy.owned;
          delete legacy.equipped;
        }
        for (const id of g.cars) editBuild(g, id);
        for (const b of Object.values(g.builds)) {
          b.owned = b.owned ?? [];
          b.equipped = b.equipped ?? {};
          // The exhaust used to be an always-on internals part; it is an
          // exclusive slot now. A player who bought the old one keeps it,
          // fitted, rather than finding their car quiet and their money
          // gone.
          if (b.owned.includes("exhaust") && !b.equipped.exhaust) {
            b.equipped.exhaust = "exhaust";
          }
          // The same thing has now happened to the intake: it was an
          // always-on internals part and is an exclusive tier now. A
          // player who paid 250 KD for the Cold Intake keeps it fitted;
          // everybody else gets the free basic filter they would have
          // started with, so no existing save is left with an empty
          // slot and less power than a brand new one.
          if (!b.owned.includes("intake-basic")) b.owned.push("intake-basic");
          if (!b.equipped.intake) {
            b.equipped.intake = b.owned.includes("intake") ? "intake" : "intake-basic";
          }
          // And once more for the windows. Tint was a free slider before
          // the shop sold film, so a save can be carrying 70% tint and
          // own no roll to have got it from — and reading that save now
          // would put the car back on factory glass and quietly undo a
          // choice the player made. They keep it, on the cheap film,
          // free: nobody pays twice for something they already had, and
          // dyed is the roll a free tint job was.
          // And the diff. It was an always-on chassis tick-box — own the
          // LSD and every car you own had one — and it is an exclusive
          // slot now, with a free open diff underneath it and two other
          // answers beside it. A player who paid 1300 KD for the LSD
          // keeps it fitted; everybody else gets the open diff their car
          // has always actually had, so no save loads with an empty axle
          // and less traction than a brand new one.
          if (!b.owned.includes("diff-open")) b.owned.push("diff-open");
          if (!b.equipped.diff) {
            b.equipped.diff = b.owned.includes("lsd") ? "lsd" : "diff-open";
          }
          if (clampTint(b.tint) > 0 && !b.equipped.film) {
            if (!b.owned.includes("film-dyed")) b.owned.push("film-dyed");
            b.equipped.film = "film-dyed";
          }
        }
        return g;
      }
    }
  } catch {}
  return {
    // Ten dinars and the car you showed up in.
    //
    // It used to be 2,500, which bought the cheapest machine in the
    // showroom and a set of tyres before the player had turned a wheel —
    // and a game that hands you the shop on the first screen has spent
    // its progression before the first race. Ten buys nothing at all.
    // The first rival is worth 400, which is the point: the money comes
    // from the road.
    kd: STARTING_KD,
    // The Black Demon is the game's main car, so a new save starts in it
    // (delivered built, as the showroom sells it) with the free Wain Special
    // beside it in the driveway. Existing saves are untouched.
    cars: [MAIN_CAR_ID, "wain-special"],
    car: MAIN_CAR_ID,
    builds: { [MAIN_CAR_ID]: freshBuild(MAIN_CAR_ID), "wain-special": freshBuild("wain-special") },
  };
}

/** The car a new save starts in. */
export const MAIN_CAR_ID = "black-demon";

export function saveGarage(g: GarageState): void {
  // The one save that is the player's actual progress: KD, every car
  // they own, every part on every one of them, and the fuel in the tank.
  // writeJSON reports a failure instead of swallowing it, so a session
  // that is not persisting can say so once rather than being discovered
  // at the next reload.
  writeJSON(KEY, g);
}

export function addKd(amount: number): number {
  const g = loadGarage();
  g.kd += amount;
  saveGarage(g);
  return g.kd;
}

// ------------------------------------------------------------ the shop
//
// Buying has been here since the showroom existed; this is the other
// half of a dealership. Selling is what turns a driveway into an
// economy: the choice between keeping the built-up Salmiya Turbo and
// trading it against the Falcon is a real decision only if the trade
// pays something, and it is only a DECISION if it pays less than you
// put in — a dealer who refunds the sticker is an undo button, and an
// undo button makes every purchase weightless.

/** What the dealer pays against the sticker price of the car itself. */
export const RESALE_CAR_FRAC = 0.62;

/** ...and against the aftermarket parts bolted to it. Lower, because a
 *  used mod is worth less than a used car: the next owner did not
 *  choose it. */
export const RESALE_PART_FRAC = 0.4;

/**
 * What the dealer will pay for this car, as it stands, parts included.
 *
 * Factory-fitted parts are deliberately NOT counted: on the one machine
 * that ships built — the GTR arrives with twelve parts bolted in — the
 * sticker price already paid for them, and pricing them again on the
 * way out would make buy-and-flip profitable, which is a money printer
 * wearing a dealership sign. Free launch parts price at zero and fall
 * out on their own.
 */
export function tradeInValue(g: GarageState, carId: string): number {
  const car = getCar(carId);
  const b = buildOf(g, carId);
  const factory = new Set(car.factoryBuild ?? []);
  let parts = 0;
  for (const id of b.owned) {
    if (factory.has(id)) continue;
    const p = PARTS.find((x) => x.id === id);
    if (p) parts += p.price;
  }
  return Math.round(car.price * RESALE_CAR_FRAC + parts * RESALE_PART_FRAC);
}

/**
 * Sell a car back to the dealer. Mutates `g`; the caller saves.
 *
 * Two refusals, both rules of the game rather than of the UI:
 * a car you do not own is not yours to sell, and the driveway can
 * never be empty — this is a driving game, and a player who sells
 * their last car has softlocked themselves out of it. Selling the car
 * being driven is allowed; the seat moves to the first machine left.
 * The build goes with the car — buying it back later delivers a fresh
 * one, the way a dealership works and a pawnbroker does not.
 */
export function sellCar(
  g: GarageState,
  carId: string
): { ok: boolean; paid: number; reason?: string } {
  if (!g.cars.includes(carId)) return { ok: false, paid: 0, reason: "not owned" };
  if (g.cars.length <= 1) return { ok: false, paid: 0, reason: "last car" };
  const paid = tradeInValue(g, carId);
  g.cars = g.cars.filter((id) => id !== carId);
  delete g.builds[carId];
  g.kd += paid;
  if (g.car === carId) g.car = g.cars[0];
  return { ok: true, paid };
}

export type Aspiration = "none" | "turbo" | "super" | "twin";

export interface TuneEffects {
  carId: string;
  carName: string;
  /** The car's name in Arabic, for the flank wordmark decal. */
  carNameAr: string;
  accelMult: number; // multiplies base acceleration
  /**
   * The launch thrust, in m/s², solved so the STOCK car reaches 100
   * km/h in the time on its card. See accel.ts.
   *
   * This replaced a bare 19 in engine.ts — a constant that made every
   * car's engine stronger than its own tyres, so the traction cap was
   * always the binding one and the whole fleet launched at its grip
   * figure instead of its power.
   */
  launchThrust: number;
  /** The card's own 0-100, carried through so a readout can show what
   *  the car is supposed to do beside what it just did. */
  zeroTo100s: number;
  /**
   * accelMult as the car left the showroom.
   *
   * The ratio of the live accelMult to this is what PARTS have added,
   * and that ratio is what multiplies the solved thrust — so a stock
   * car makes its card exactly and a built one beats it, which is the
   * whole point of a garage. Without it the parts would have to be
   * re-solved into the thrust and a turbo would buy nothing.
   */
  stockAccelMult: number;
  /** Governed top speed in km/h after mods — the engine will not let
   *  the car past it, and tunes its thrust curve to reach it. */
  topSpeedKmh: number;
  brakeForce: number; // m/s²
  /** Heat the discs take before they fade, relative to stock pads. */
  brakeThermalMult: number;
  /** Anti-lock fitted: pressure is modulated instead of locking. */
  hasAbs: boolean;
  gripAccel: number; // lateral grip for yaw authority (base 12)
  /** Which wheels this build drives. Rear unless the car says otherwise. */
  drive: Drivetrain;
  /** Aerodynamic grip, in m/s² delivered at HANDLING.downforceRefSpeed
   *  (70 m/s, about 250 km/h) and scaling with v² either side of it.
   *  Quoted at a speed rather than as a coefficient so the number in the
   *  catalogue means something you can check against a corner. */
  downforce: number;
  slipMult: number; // scales centrifugal slip (base 1)
  /** Scales what the driven axle can transmit — an LSD puts both rear
   *  tires to work, so less torque is wasted as wheelspin. */
  tractionMult: number;
  /** The fraction of the car's grip the DRIVEN wheels can deliver, from
   *  the drivetrain — see DRIVE_SHARE in grip.ts. Read by the engine's
   *  traction cap and by the launch solver, which have to agree or a
   *  card becomes a promise the car misses. */
  driveShare: number;
  /** Scales how much braking/wheelspin blunts turn-in (base 1). */
  understeerMult: number;
  /** Scales the drift angle cap: drift tires let the tail out further. */
  driftAngleMult: number;
  /** Steering smoothing rate — higher is a faster-answering rack. */
  steerRate: number;
  /** Body lean at full cornering force, radians — see ROLL_DEG_PER_G. */
  rollMax: number;
  /** How far the nose may dive, radians; undefined is the fleet's limit. */
  diveMax?: number;
  /** The same thing before conversion, for tools that want to read it. */
  rollDegPerG: number;
  /** Fraction of impact damage a cage absorbs (0 = none, 1 = all). */
  crashResist: number;
  /** The fitted engine. The sim reads its torque curve every frame and
   *  the sound engine reads its cylinder count — see engines.ts. */
  engine: EngineSpec;
  /** The engine the car was built with: what its gearbox is cut for. */
  ownEngine: EngineSpec;
  /** Tank size, litres — the car's, not the engine's. */
  tankLitres: number;
  /** Overall length in metres — the shell is fitted to it. */
  lengthM: number;
  /** Body width multiple (see Car.widthMul). */
  widthMul: number;
  aspiration: Aspiration;
  /** How fast turbo boost builds under throttle (1/s-ish): the engine's spool rate for this kit. */
  spoolRate: number;
  boostMult: number; // extra accel fraction at full boost
  hasNos: boolean;
  // mod shop >>>
  /** The nitrous in the boot. Only read while hasNos is true. */
  nos: NosKit;
  /** The pads in the calipers: bite, warm-up and fade. See brakePads.ts. */
  pad: PadSpec;
  /** How much of what rain takes from a tyre this one keeps (shopParts.ts). */
  wetKeep: number;
  /** Kilos taken out by the carbon and the weight parts together. */
  kgOff: number;
  /** What the button plays: the horn bought, or the one the car came with. */
  horn: HornId;
  // <<< mod shop
  spoiler: boolean;
  goldRims: boolean;
  /** Sidewall lettering, or undefined for a bare tyre. Cosmetic. */
  tyreSticker?: TyreSticker;
  /** What is behind the headlamp lens. Halogen unless bought otherwise —
   *  and NOT cosmetic: it decides how far ahead the driver can see. */
  bulb: Bulb;
  /** What has been done to the headlamps — see cars.ts CarColors. */
  headlamps: "stock" | "smoked" | "single" | "round" | "laser";
  /** Window tint, 0-100 per cent. */
  tint: number;
  /** Which film is on the glass, or undefined for bare factory glass.
   *  The darkness above is free; this is the part that was paid for,
   *  and without it the slider does nothing. */
  tintFilm?: TintFilm;
  /** The wheel this car is delivered on, or undefined for the one its
   *  kit implies. A bought set of gold rims still wins over it — see
   *  cars.ts, where the order is argued. */
  rims?: WheelFinish;
  /** Rim diameter in inches, when the record overrides the style's. */
  rimInch?: number;
  /** A livery the car was built wearing, as opposed to a sticker pack
   *  bought for it. */
  livery?: Livery;
  /** Three wheels — carried from the car record so createCar can build
   *  the layout the machine actually has. */
  trike?: boolean;
  /** A finished imported model (public/models/<name>.glb) that is the whole car: see wholecar.ts. */
  whole?: string;
  /** A whole-model car keeps its model's own wheels (an off-road truck's) instead of the game's. */
  wholePackWheels?: boolean;
  /** This car's own front face. */
  face?: FaceSpec;
  /** Factory second colour and which stripes it draws, or undefined. */
  accent?: number;
  stripes?: "single" | "twin";
  /** Lacquer finish — a bought part wins over the factory one. */
  finish: PaintFinish;
  /** Gloss-black trim on the car (trim-gloss, or the gloss package). */
  trimGloss: boolean;
  /** Full time-attack aero built into the car (cars.ts raceKit). Kept
   *  as a boolean because a lot of call sites only ever asked "is this
   *  the full kit"; `kit` below is the real answer. */
  raceKit: boolean;
  /** How far this car is built, as a body kit — street, sport or
   *  attack. Comes from the car, not from the garage: a body kit is
   *  what the machine IS, the way its silhouette is. */
  kit: KitLevel;
  /** Rally livery: roundels, stripes, hood decal, quarter flags. */
  stickers: boolean;
  /** The full-length side graphic, bought on its own. */
  fullStripe: boolean;
  /** The crew this save flies, or null for a privateer. Not a bought
   *  part and not per-car — it is who you are, so every car you own
   *  wears it. The car build reads it for the roof livery. */
  crew: Crew | null;
  /** The fitted system — geometry, voice and bark in one object. */
  exhaust: ExhaustSpec;
  paint: number;
  glow: number | null;
  /** The cam cover's colour, or null for the stock black plastic. */
  engineCover: number | null;
  /** How much of the bodywork is cloth rather than steel. */
  carbon: CarbonLevel;
  bodyStyle: "sedan" | "zx" | "gtr" | "rx7" | "hatch" | "pony" | "pickup" | "super" | "suv";
}

/** A car as the showroom sells it, with nothing bought. */
export function showroomTune(carId: string): TuneEffects {
  return computeEffects(
    { kd: 0, cars: [carId], car: carId, builds: { [carId]: freshBuild(carId) } },
    carId
  );
}

// mod shop >>>
/**
 * The launch solve, remembered. It is a pure function of the car as
 * delivered, so every part the shop previews on one car asks for the same
 * answer, and solving it is by far the slowest line in computeEffects: a
 * shelf of cards took a second without this. Keyed on every number that goes
 * in; a few hundred entries is every car stripped every way.
 */
const launchSolved = new Map<string, number>();
function launchThrustOnce(target: number, car: Parameters<typeof launchThrustFor>[1]): number {
  const key = JSON.stringify([target, car]);
  let v = launchSolved.get(key);
  if (v === undefined) {
    if (launchSolved.size > 400) launchSolved.clear();
    launchSolved.set(key, (v = launchThrustFor(target, car)));
  }
  return v;
}
// <<< mod shop

/** The numbers a car actually races with: its own base, plus the parts
 *  bought for IT. Pass a carId to price up a machine you are not
 *  currently sitting in. */
export function computeEffects(
  g: GarageState,
  carId: string = g.car,
  /**
   * Internal. Set on the one recursive pass that works out what this
   * car's accelMult is AS THE SHOWROOM SELLS IT, so the launch solve
   * has something to be a multiple of.
   *
   * A recursion rather than a second copy of the arithmetic: accelMult
   * accumulates from ten places — the engine, the ECU, the exhaust, the
   * intake, weight reduction, the aspiration, the gearbox, the cage and
   * carbon — and a helper that re-derived "what would this be stock"
   * would be that list written twice, which is how the two copies of
   * the wheel rule came to disagree.
   */
  stockPass = false
): TuneEffects {
  const build = buildOf(g, carId);
  const has = (id: string) => build.owned.includes(id);
  const eq = build.equipped;
  const car = getCar(carId);
  const shop = shopEffects(build.owned, eq);  // mod shop

  // The block itself, before anything is bolted to it. A swap replaces
  // the car's factory engine; with nothing bought, you race what it came
  // with.
  const engine = getEngine(eq.engine?.replace(/^engine-/, "") ?? car.engine);
  // Engine mass, against the 2.0T benchmark. A hundred and fifteen kilos
  // of V8 over the front axle is not free, and the tyres and the brakes
  // are where it gets charged. Small numbers on purpose — this is a tax
  // on the big engines, not a reason to avoid them.
  const massTax = 1 - engine.massKg / 4000;
  // Carbon, charged the other way round: kilos OFF rather than on.
  //
  // Its own line rather than a share of massTax, because massTax is
  // calibrated against engine mass alone and folding a body panel into
  // it would silently rescale every engine. And expressed as kilos over
  // a nominal car rather than as a flat percentage, because a percentage
  // would make a carbon bonnet worth more on a heavy car than on a light
  // one, which is exactly backwards.
  //
  // It is a small number and it is meant to be. Twenty-two kilos off
  // fourteen hundred is one and a half per cent, which is what carbon
  // panels are actually worth — the reason to buy them is that you can
  // see the weave.
  const carbonLevel: CarbonLevel =
    eq.carbon === "carbon-full" ? "full" : eq.carbon === "carbon-panels" ? "panels" : "none";
  const kgOff = CARBON_KG[carbonLevel] + shop.kg;  // mod shop
  const lightness = 1 + kgOff / NOMINAL_CAR_KG;
  let accelMult = car.power * engine.powerMult;
  if (has("ecu")) accelMult += 0.08;
  const exhaust = EXHAUSTS[eq.exhaust ?? ""] ?? EXHAUSTS.stock;
  accelMult += exhaust.power;
  if (eq.intake === "intake") accelMult += 0.05;
  else if (eq.intake === "intake-basic") accelMult += 0.02;
  if (has("weight")) accelMult += 0.1;
  if (!eq.aspiration) accelMult += shop.power;  // mod shop

  // Mods move the governor in km/h, so the showroom number and the
  // garage number are the same units the speedo reads.
  let aspiration: Aspiration = "none";
  let boostMult = 0;
  let topSpeedKmh = car.topSpeedKmh;
  // How fast boost builds under throttle, per kit. The small turbo is quick and weak, the big
  // single slow and strong; the twin spools fastest of the strong ones.
  let spoolRate = 1.5;
  if (eq.aspiration === "turbo-street") { aspiration = "turbo"; boostMult = 0.12; topSpeedKmh += 8; spoolRate = 2.4; }
  else if (eq.aspiration === "turbo-big") { aspiration = "turbo"; boostMult = 0.35; topSpeedKmh += 30; spoolRate = 0.9; }
  else if (eq.aspiration === "turbo") { aspiration = "turbo"; boostMult = 0.25; topSpeedKmh += 20; }
  else if (eq.aspiration === "supercharger") { aspiration = "super"; accelMult += 0.3; topSpeedKmh += 14; }
  else if (eq.aspiration === "twin-turbo") { aspiration = "twin"; boostMult = 0.45; topSpeedKmh += 40; spoolRate = 2.6; }
  boostMult *= shop.boost; spoolRate *= shop.spool; topSpeedKmh += shop.top;  // mod shop

  // Brakes buy three separate things, and the tiers spend differently on
  // each: how hard they bite, how much heat they take before they stop
  // biting, and whether they will let a wheel stop turning at all.
  let brakeForce = car.brake;
  let brakeThermalMult = 1;
  // Every road car leaves the factory with anti-lock. Race hardware does
  // not, on purpose: the extra bite and the heat capacity come at the
  // price of a pedal that will lock a wheel if you ask it to. Upgrading
  // past sport is a decision about who is modulating the brakes, you or
  // the car — which is the only reason the cheaper part stays on the list.
  let hasAbs = true;
  if (eq.brakes === "brakes-sport") { brakeForce += 6; brakeThermalMult = 1.4; }
  else if (eq.brakes === "brakes-race") { brakeForce += 12; brakeThermalMult = 2.1; hasAbs = false; }
  else if (eq.brakes === "brakes-carbon") { brakeForce += 18; brakeThermalMult = 3.4; hasAbs = false; }
  if (has("weight")) {
    // Less car to stop: the same pads bite harder and heat slower.
    brakeForce += 3;
    brakeThermalMult *= 1.15;
  }
  brakeForce += shop.brake; brakeThermalMult *= shop.brakeHeat;  // mod shop
  brakeForce *= massTax; // the same kilos, charged again where they stop

  let gripAccel = car.grip;
  let slipMult = 1;
  let driftAngleMult = 1;
  if (eq.tires === "tires-sport") { gripAccel += 1.5; slipMult = 0.86; }
  else if (eq.tires === "tires-race") { gripAccel += 3; slipMult = 0.73; }
  else if (eq.tires === "tires-slick") { gripAccel += 4.5; slipMult = 0.59; }
  else if (eq.tires === "tires-drift") {
    // Not a worse slick — a different tool. Less grip to hold the line,
    // much more angle once the tail is out, and it stays out.
    gripAccel -= 1.2;
    slipMult = 1.1;
    driftAngleMult = 1.45;
  }
  // Aero is a v² term now, not a constant. The GT wing used to add a
  // flat +0.5 m/s² of grip — the same +0.5 parked in the garage as at
  // 300 km/h, which is not a wing. Sized so it delivers roughly the old
  // figure at 200 km/h, nothing at walking pace, and twice as much on
  // the coastal sweepers. A splitter does a little mechanical work at
  // any speed, and that little is what is left flat.
  let downforce = 0;
  if (has("spoiler")) { gripAccel += 0.1; downforce += 0.8; slipMult *= 0.92; }
  gripAccel += shop.grip; slipMult *= shop.slip; downforce += shop.downforce;  // mod shop
  gripAccel *= massTax;

  // Real downforce: the attack kit's wing and splitter plant the car
  if (car.kit === "attack") { gripAccel += 0.2; downforce += 1.6; slipMult *= 0.88; }

  // Gearing: the same engine, aimed at a different part of the road.
  // The ceiling is in m/s, so these numbers are small on purpose: the
  // close box pulls harder at every speed it can still reach, the tall
  // one gives that up for a higher terminal speed.
  if (eq.gearbox === "gearbox-close") { accelMult *= 1.2; topSpeedKmh -= 16; }
  else if (eq.gearbox === "gearbox-tall") { accelMult *= 0.88; topSpeedKmh += 16; }
  accelMult *= shop.accel;  // mod shop

  // Chassis
  let tractionMult = 1;
  let understeerMult = 1;
  // Read from HANDLING, not copied out of it. This was `= 7` with a
  // comment naming its source, which is a value that drifts silently the
  // first time the source moves — and it did: HANDLING said 13 while
  // this still said 7, so nothing in the game would have felt the change.
  let steerRate: number = HANDLING.steerSmoothRate;
  let crashResist = 0;
  const rollDegPerG = rollGradientFor(car.style ?? "sedan", car.kit ?? "street", has("coilovers")) * shop.roll;  // mod shop
  if (has("coilovers")) { understeerMult = 0.55; gripAccel += 0.4; }
  // The diff, read from the SLOT and applied after the coilovers, so the
  // two compose instead of overwriting each other. Coilovers assign
  // understeerMult; a diff scales whatever it has become, which is the
  // only order in which "stiff platform AND a welded axle" means both.
  //
  // The traction figures stop at 1.34 rather than climbing to a round
  // 1.5 because that is where they stop being worth anything: measured
  // across the roster at double power, going 1.34 -> 1.45 buys between
  // 0.00 and 0.07s to 100 while 1.16 -> 1.34 buys up to 0.25s. Past the
  // point where thrust no longer exceeds the cap, more cap is free
  // nothing, and a shop should not price it as if it were not.
  const DIFFS: Record<string, { traction: number; understeer: number }> = {
    "diff-open": { traction: 1, understeer: 1 },
    "diff-spool": { traction: 1.34, understeer: 1.55 },
    lsd: { traction: 1.16, understeer: 0.95 },
    "diff-clutch": { traction: 1.3, understeer: 0.85 },
  };
  const diff = DIFFS[eq.diff ?? "diff-open"] ?? DIFFS["diff-open"];
  tractionMult *= diff.traction;
  understeerMult *= diff.understeer;
  tractionMult *= shop.traction; understeerMult *= shop.understeer;  // mod shop
  if (has("cage")) { crashResist = 0.55; gripAccel += 0.3; accelMult *= 0.97; }
  // The quick rack is a MULTIPLE of the standard one, so it stays a
  // genuine upgrade whatever the base becomes. 1.4x of 13 is 18.2, which
  // is 127 ms to 90% against the standard rack's 177.
  if (has("rack")) steerRate = HANDLING.steerSmoothRate * 1.4;
  steerRate *= shop.steer;  // mod shop

  // Carbon, applied last.
  //
  // It is a fraction of the whole car, so it has to multiply the finished
  // numbers rather than an intermediate one. Applied where it was first
  // written — beside massTax, before the aspiration bonus and the
  // suspension parts are added — a supercharged car on coilovers got
  // proportionally less out of its carbon than a stock one, because the
  // biggest terms were added after the multiply. Less mass helps all of
  // the power, not the part of it that happened to be computed first.
  //
  // massTax is deliberately NOT moved down here with it. It has the same
  // shape and the same flaw, and it is also the number every engine in
  // the game is balanced against; correcting its placement would rescale
  // all five of them, which is a different job than adding a body panel.
  accelMult *= lightness;
  brakeForce *= lightness;
  gripAccel *= lightness;

  // ------------------------------------------------------ the launch
  //
  // The thrust that makes this car reach 100 km/h in the time on its
  // card. Solved here rather than in the engine because it depends on
  // nothing that changes between frames — grip, traction and the
  // governor are all settled by the time a tune exists — and solving it
  // per frame would be forty bisection steps sixty times a second for
  // an answer that cannot have moved.
  //
  // SOLVED STOCK, ON PURPOSE. The card is what the showroom sells, so
  // the target is met by the car as delivered; what the garage adds is
  // then a MULTIPLE of that, which is why stockAccelMult is carried
  // alongside. A player who fits a turbo should beat the card, and a
  // solve that folded the turbo in would leave them exactly on it.
  // What this car's accelMult is with its factory build and nothing
  // bought — which for most cars is just the engine, and for the two
  // that are sold already built is the engine plus the twelve parts
  // they come with.
  const stockRef = stockPass
    ? null
    : computeEffects(
        { kd: 0, cars: [carId], car: carId, builds: { [carId]: freshBuild(carId) } },
        carId,
        true
      );
  const stockAccelMult = stockRef ? stockRef.accelMult : accelMult;
  // The boost the car is DELIVERED with, for the same reason: a car sold
  // with a twin turbo makes its card with the turbo, and one that has a
  // turbo bought for it beats the card. Reading the live values here
  // would fold the purchase into the target and the upgrade would buy
  // the owner nothing at all.
  const stockBoostMult = stockRef ? stockRef.boostMult : boostMult;
  const stockAspiration = stockRef ? stockRef.aspiration : aspiration;
  // Two passes, because the two numbers depend on each other: the
  // thrust curve's asymptote is solved from the governor AND the
  // thrust, and the thrust is solved against the asymptote. The
  // coupling is weak — at 100 km/h the car is a quarter of the way to
  // the asymptote at most — so one round trip settles it to well under
  // a hundredth of a second, and the second pass is there because
  // "weak" is not "absent" and the cost is nothing.
  const limitMs = car.topSpeedKmh / 3.6;
  const launchCar = {
    ceiling: Math.max(115, limitMs * 1.25),
    // The traction as DELIVERED too. These used to be the live numbers, so
    // a diff, tyres or coilovers raised the cap the solver met the card
    // against and it solved a LOWER thrust: the car with the better diff
    // launched slower (0-100 4.62 s -> 4.73 s on the Anniversary).
    // Never MORE than delivered (an upgrade must not lower the solved thrust),
    // but a car with less than delivered (a factory-built car with its parts
    // stripped) is still solved against what it has, as it always was.
    gripAccel: stockRef ? Math.min(gripAccel, stockRef.gripAccel) : gripAccel,
    downforce: stockRef ? Math.min(downforce, stockRef.downforce) : downforce,
    tractionMult: stockRef ? Math.min(tractionMult, stockRef.tractionMult) : tractionMult,
    driveShare: driveShareFor(car.drive),
    // The block as DELIVERED, not as swapped: the card describes the
    // car the showroom sells, so a player who fits a different engine
    // should beat it or miss it, not redefine it.
    engine: getEngine(car.engine),
    boostMult: stockBoostMult,
    twinTurbo: stockAspiration === "twin",
  };
  let launchThrust = stockPass ? 0 : launchThrustOnce(car.zeroTo100s, launchCar);
  if (!stockPass) {
    const dragAtLimit = (0.0012 * limitMs * limitMs + 1.2) * 0.35;
    const headroom = 1 - dragAtLimit / launchThrust;
    launchCar.ceiling = Math.max(115, headroom > 0.08 ? limitMs / headroom : limitMs * 12);
    launchThrust = launchThrustOnce(car.zeroTo100s, launchCar);
  }

  return {
    carId: car.id,
    carName: car.name,
    carNameAr: car.ar,
    drive: car.drive ?? "rwd",
    bodyStyle: car.style ?? "sedan",
    accelMult,
    stockAccelMult,
    zeroTo100s: car.zeroTo100s,
    launchThrust,
    topSpeedKmh,
    brakeForce,
    brakeThermalMult,
    hasAbs,
    gripAccel,
    downforce,
    slipMult,
    tractionMult,
    driveShare: driveShareFor(car.drive),
    understeerMult,
    driftAngleMult,
    steerRate,
    rollMax: rollMaxRad(rollDegPerG),
    diveMax: diveMaxFor(car.trike),
    rollDegPerG,
    crashResist,
    engine,
    ownEngine: getEngine(car.engine),
    tankLitres: car.tankLitres,
    lengthM: car.lengthM,
    widthMul: car.widthMul ?? 1,
    aspiration,
    spoolRate,
    boostMult,
    hasNos: has("nos") || shop.hasBottle,  // mod shop
    // mod shop >>>
    nos: shop.nos,
    pad: shop.pad,
    wetKeep: shop.wetKeep,
    kgOff,
    horn: eq.horn && eq.horn !== "horn-stock" ? (eq.horn.replace(/^horn-/, "") as HornId) : defaultHorn(car),
    // <<< mod shop
    spoiler: has("spoiler"),
    goldRims: has("gold-rims") && !shop.rims, // mod shop: wheels bought by name go on over the gold ones
    bulb:
      eq.bulbs === "bulb-xenon" ? "xenon"
        : eq.bulbs === "bulb-led" ? "led"
        : eq.bulbs === "bulb-laser" ? "laser"
        : "halogen",
    tyreSticker:
      eq.sidewall === "sidewall-rwl"
        ? "rwl"
        : eq.sidewall === "sidewall-retro"
          ? "retro"
          : eq.sidewall === "sidewall-moulded"
            ? "moulded"
            : undefined,
    headlamps:
      eq.lamps === "lamps-smoked"
        ? "smoked"
        : eq.lamps === "lamps-single"
          ? "single"
          : eq.lamps === "lamps-round"
            ? "round"
            : eq.lamps === "lamps-laser"
              ? "laser"
              : car.lamps ?? "stock",
    // The film gates the darkness. A slider with nothing bought behind
    // it leaves the car on factory glass — which is also what makes the
    // shop entry mean anything.
    // A car delivered behind black glass keeps it whatever the slider
    // says and whether or not a roll was ever bought. A film that WAS
    // bought wins, because then the player has chosen — including
    // choosing to go lighter than the factory did.
    tint: FILM_OF_PART[eq.film ?? ""] ? clampTint(build.tint) : car.glass?.tint ?? 0,
    tintFilm: FILM_OF_PART[eq.film ?? ""] ?? car.glass?.film,
    rims: shop.rims ?? car.rims,  // mod shop
    rimInch: car.rimInch,
    livery: car.livery,
    trike: car.trike,
    whole: car.whole,
    wholePackWheels: car.wholePackWheels,
    face: eq.grille === "grille-mesh" ? meshGrille(car) : car.face,
    accent: car.accent,
    stripes: car.stripes,
    // A bought finish beats the factory one; otherwise the car wears
    // what it was built with.
    finish:
      FINISH_OF_PART[eq.finish ?? ""] ??
      (has("pack-gloss") ? "highgloss" : car.finish ?? "gloss"),
    trimGloss: has("trim-gloss") || has("pack-gloss"),
    raceKit: car.kit === "attack",
    kit: car.kit,
    stickers: has("stickers"),
    fullStripe: has("sticker-full"),
    // Read here rather than passed in, because a crew is not part of a
    // car build: it is saved beside the garage and belongs to the save,
    // so every caller that asks what this car races with gets it without
    // having to know it exists.
    crew: loadCrew(),
    exhaust,
    // An explicitly bought paint wins; otherwise the car's factory colour
    paint:
      eq.paint && eq.paint !== "paint-white"
        ? PAINT_COLORS[eq.paint] ?? car.color
        : car.color,
    glow: eq.glow && eq.glow !== "glow-none" ? GLOW_COLORS[eq.glow] ?? null : null,
    /** The cam cover's colour, or null for the stock black plastic —
     *  which is also the signal not to cut the bonnet vents. */
    engineCover: eq.cover && eq.cover !== "cover-none" ? COVER_HEX[eq.cover] ?? null : null,
    /** How much of the bodywork is cloth rather than steel. */
    carbon: carbonLevel,
  };
}

/**
 * The part a slot falls back to when what is in it comes off. These came
 * with the car (see freshBuild), so they cannot be removed, only
 * replaced: a car without an intake or a differential does not roll.
 */
export const SLOT_STOCK: Readonly<Partial<Record<ExclusiveCat, string>>> = {
  intake: "intake-basic",
  diff: "diff-open",
  paint: "paint-white",
  glow: "glow-none",
};

/** True for a part that came with the car and can only be replaced. */
export function isStockPart(id: string): boolean {
  return Object.values(SLOT_STOCK).includes(id);
}

/**
 * Fit (on) or take off (off) an OWNED part in an exclusive slot. Taking
 * a part off puts the slot's stock part back where there is one, and
 * leaves the slot empty where there is not. A stock part cannot come
 * off. Mutates the build; returns whether anything changed.
 */
export function fitPart(build: CarBuild, p: Part, on: boolean): boolean {
  if (!EXCLUSIVE_CATS.has(p.cat) || !build.owned.includes(p.id)) return false;
  const key = p.cat as ExclusiveCat;
  if (on) {
    if (build.equipped[key] === p.id) return false;
    build.equipped[key] = p.id;
    return true;
  }
  if (build.equipped[key] !== p.id || isStockPart(p.id)) return false;
  const stock = SLOT_STOCK[key];
  if (stock && build.owned.includes(stock)) build.equipped[key] = stock;
  else delete build.equipped[key];
  return true;
}

/**
 * The numbers the car on the ramp WOULD race with if this part were
 * fitted (on) or taken off (off). Pure: works on a copy of the build,
 * so the shop can show a before/after without spending anything. It
 * runs the same computeEffects the race does, so mass tax, lightness
 * and every other multiplier are in it.
 */
export function previewEffects(g: GarageState, carId: string, p: Part, on = true): TuneEffects {
  const b = buildOf(g, carId);
  const next: CarBuild = { ...b, owned: [...b.owned], equipped: { ...b.equipped } };
  if (on && !next.owned.includes(p.id)) next.owned.push(p.id);
  if (EXCLUSIVE_CATS.has(p.cat)) fitPart(next, p, on);
  else if (!on) next.owned = next.owned.filter((id) => id !== p.id);
  return computeEffects({ ...g, builds: { ...g.builds, [carId]: next } }, carId);
}
