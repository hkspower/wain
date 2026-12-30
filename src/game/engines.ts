/**
 * The six engines.
 *
 * Two fours, two sixes and two V8s — and the cylinder count is not a label
 * on a spec sheet here. It is the thing the car sounds like and the
 * shape of the shove it gives you, because those are the two ways a
 * driver actually meets an engine.
 *
 * WHAT MAKES THEM DIFFERENT
 *
 * A torque curve, not a power number. Every engine below makes the same
 * AREA under its curve — each one is normalised so its mean torque
 * across the usable rev range is exactly 1.0 — so swapping the block
 * does not hand you free performance. What it changes is WHERE that
 * torque lives. The 1.6 has almost nothing until the last third of the
 * tacho and then goes berserk; the 5.7 has everything at once and is
 * finished by the time the little four is waking up. On paper they are
 * worth the same. On the road they are completely different cars, and
 * which one is faster depends entirely on the corner you just left.
 *
 * That normalisation is deliberate and it is tested. An engine swap in
 * a game where every swap is a straight upgrade is a shop, not a
 * choice — you buy the biggest one you can afford and never think about
 * it again. `powerMult` is the small separate knob that says one block
 * is genuinely better than another, and it stays small on purpose.
 *
 * WHAT MAKES THEM SOUND DIFFERENT
 *
 * A four-stroke fires `cylinders / 2` times per crank revolution, so
 * the note you hear is not the engine speed — it is the FIRING rate,
 * and at the same rpm a V8 fires twice as often as a four. That is why
 * the eight sounds an octave up from the four at the same revs, and why
 * it still sounds deeper in practice: it gets there at 6,200 rpm while
 * the little four is at 8,400. Both facts come out of the same formula,
 * which is the whole argument for using the real one.
 *
 * The V8 also lopes. A cross-plane crank fires unevenly WITHIN each
 * bank — two of the eight pulses land on the wrong side of the beat —
 * and the half-order modulation that produces is the entire character
 * of the sound. Nothing else here does it: an inline six is the most
 * naturally balanced layout ever built, and a flat-six with equal
 * headers is smooth too. The lope belongs to one engine only.
 */

import { GEARS, type GearBox } from "./gears";

export type EngineLayout = "inline" | "flat" | "vee";
export type EngineId =
  | "i4-16"
  | "i4-20t"
  | "f6-25"
  | "i6-30tt"
  | "v8-57"
  | "v8-40fp";
/** ...and the one that is not for sale: it only comes in the car built
 *  around it. See SUHAIL_V12. */
export type CarEngineId = EngineId | "v12-40";

/** A turbo the engine was built with, as opposed to a kit bolted on. */
export interface FactoryTurbo {
  /** Share of the torque that only comes with the boost, 0..1. */
  share: number;
  /** 1/s. How fast the boost builds with your foot down. */
  rate: number;
  /** How late it arrives in that build: 1 is a steady swell, 3 is nothing,
   *  nothing, and then all of it. */
  kick: number;
}

export interface EngineSpec {
  id: CarEngineId;
  name: string;
  ar: string;
  /** 4, 6, 8 or 12. Sets the firing rate and half the personality. */
  cylinders: 4 | 6 | 8 | 12;
  layout: EngineLayout;
  litres: number;
  idleRpm: number;
  redlineRpm: number;
  /**
   * How far up its own rev band the gearbox lets this engine go before
   * it changes up, as a fraction of idle-to-redline.
   *
   * This is what makes a high-revving car a high-revving car, and the
   * game did not have it. The gearbox shifted at fixed SPEEDS —
   * GEARS = [0, 55, 95, 145, 200, 260, 320] — identical for every
   * engine, so a 1.6 that spins to 8,400 and a 5.7 that stops at 6,200
   * both ran to the top of every gear and both bounced off their
   * limiter in every one. The dial's numbers differed and nothing else
   * did: "high revving" was a label on the tacho rather than something
   * the car does.
   *
   * Gearing is chosen FOR an engine, and that is the physical reason
   * this belongs here. A short-stroke screamer with nothing below 6,000
   * is geared to be held to the limiter, because that is the only place
   * it makes power. A 5.7 with a flat torque curve is geared long and
   * short-shifted, and a driver who revved it out would just be making
   * noise — it is already past its peak.
   *
   * 1.0 means the box takes it to the redline. Below that it changes up
   * early, the needle never reaches the red arc, and the limiter never
   * fires — which is the whole point: only the engines that should
   * scream, scream.
   */
  shiftAt: number;
  /** Torque curve shape, in rev-range fraction (0 = idle, 1 = redline).
   *  `peakAt` is where it makes the most, `breadth` how wide that peak
   *  is, `floor` what is left down at idle. */
  peakAt: number;
  breadth: number;
  floor: number;
  /** The one honest "this block is better" knob. Kept small — the
   *  curve shape is supposed to be the interesting part. */
  powerMult: number;
  /** Mass against the 2.0T benchmark, kg. A V8 is a lot of iron over
   *  the front axle and the tyres know about it. */
  massKg: number;
  /** Sound: how much of the mix sits on the sub-octave. Big engines
   *  are felt as much as heard. */
  subMix: number;
  /** Cross-plane lope depth, 0..1, modulating the exhaust at half
   *  crank order. Only the cross-plane V8 has one — the flat-plane fires
   *  evenly and has none, which is most of what separates the two. */
  lopeDepth: number;
  /** Draw the rev counter as a race cluster: the whole scale red rather
   *  than a red segment at the end of it.
   *
   *  This is presentation and not simulation, and it belongs on the
   *  engine anyway, because a cluster is chosen FOR an engine. A road
   *  car marks the last of its scale in red to say "not past here"; an
   *  engine geared to sit on its limiter in every gear is being used
   *  correctly at the top of the dial, so marking the top as the
   *  forbidden part says the wrong thing. The ports ignore this — they
   *  draw their own instruments. */
  redCluster?: boolean;
  price: number;
  desc: string;

  // What a CAR adds to its engine (carpower.ts). None of the six on the
  // shelf carries any of these: an engine out of a crate is a plain one.
  /** Where the clutch holds the revs off the line, 0..1. Absent is the
   *  torque peak, which is a perfect start. */
  clutchAt?: number;
  /** The turbo it was built with, if the driver should feel it arrive. */
  turbo?: FactoryTurbo;
  /** The gearbox it drives through. Absent is GEARS. */
  box?: GearBox;
  /** Whose voice it speaks with (voices.ts), when not its own. */
  voice?: EngineId;
}

/** Showroom order: cheapest first. */
export const ENGINES: EngineSpec[] = [
  {
    id: "i4-16",
    name: "Sadu 1.6 VTC",
    ar: "سدو ١٫٦",
    cylinders: 4,
    layout: "inline",
    litres: 1.6,
    idleRpm: 850,
    redlineRpm: 8400,
    // To the limiter, every gear. Peak power sits at 0.88 of the band
    // and there is nothing underneath it: short-shifting this engine
    // drops it straight out of the only place it works.
    shiftAt: 1.0,
    // Nothing down low and everything at the top: a small naturally
    // aspirated four only makes power where it can breathe.
    peakAt: 0.88,
    breadth: 0.24,
    floor: 0.26,
    powerMult: 0.93,
    massKg: -42,
    subMix: 0.2,
    lopeDepth: 0,
    price: 900,
    desc: "Naturally aspirated four. Dead below half revs, then it screams to 8,400 — keep it on the cam or it does nothing at all.",
  },
  {
    id: "i4-20t",
    name: "Bahri 2.0T",
    ar: "بحري ٢٫٠ تيربو",
    cylinders: 4,
    layout: "inline",
    litres: 2.0,
    idleRpm: 800,
    redlineRpm: 6800,
    // A turbo four is done before the redline — boost is up early and
    // the top of the band is just heat. Changed up short, the way
    // anybody who has driven one does it.
    shiftAt: 0.9,
    // A boosted four is all mid-range and then it is over.
    peakAt: 0.5,
    breadth: 0.3,
    floor: 0.5,
    powerMult: 1.0,
    massKg: 0,
    subMix: 0.3,
    lopeDepth: 0,
    price: 2200,
    desc: "Boosted four. A hard shove through the middle of every gear and nothing left up top — the everyday street weapon.",
  },
  {
    id: "f6-25",
    name: "Nejma Flat-Six",
    ar: "نجمة ٢٫٥",
    cylinders: 6,
    layout: "flat",
    litres: 2.5,
    idleRpm: 900,
    redlineRpm: 7800,
    // The other screamer. Naturally aspirated and long-legged, and the
    // last thousand revs are the reason to own it.
    shiftAt: 1.0,
    peakAt: 0.72,
    breadth: 0.34,
    floor: 0.44,
    powerMult: 1.05,
    massKg: 12,
    subMix: 0.34,
    lopeDepth: 0,
    price: 3800,
    desc: "Flat-six, slung low. Pulls hard from the middle and keeps going to 7,800 — and it sits lower in the car than anything else here.",
  },
  {
    id: "i6-30tt",
    name: "Sahil 3.0 TT",
    ar: "ساحل ٣٫٠",
    cylinders: 6,
    layout: "inline",
    litres: 3.0,
    idleRpm: 750,
    redlineRpm: 7000,
    // This one revs out, and the showroom already said so: "flat as a
    // table from 2,000 TO THE LIMITER — no gear is the wrong gear".
    // Measured at 0.92 it brushed the limiter at 0.12 and lit the alert
    // for a fraction of a second, which is the worst of both — neither
    // a car that screams nor one that does not. Existing copy beats a
    // number I invented, so it goes all the way.
    shiftAt: 1.0,
    // The flattest curve in the game. An inline six is perfectly
    // balanced and a pair of small turbos fill in everything else.
    peakAt: 0.58,
    breadth: 0.46,
    floor: 0.66,
    powerMult: 1.1,
    massKg: 48,
    subMix: 0.38,
    lopeDepth: 0,
    price: 5200,
    desc: "Twin-turbo inline six. Flat as a table from 2,000 to the limiter — no gear is the wrong gear.",
  },
  {
    id: "v8-57",
    name: "Ghazi 5.7 V8",
    ar: "غازي ٥٫٧",
    cylinders: 8,
    layout: "vee",
    litres: 5.7,
    idleRpm: 700,
    redlineRpm: 6200,
    // Never sees its redline in an intermediate gear, and does not need
    // to: 5.7 litres makes its torque everywhere, and revving it out is
    // noise rather than speed. This is the engine that proves the
    // point — its needle stops short of the red arc, and the limiter
    // that every car used to hit never fires.
    shiftAt: 0.84,
    // Everything, immediately, and then it runs out of breath. Near
    // enough the mirror image of the 1.6 above, which is the point: the
    // two of them are the argument this whole file is making.
    peakAt: 0.24,
    breadth: 0.36,
    floor: 0.46,
    powerMult: 1.12,
    massKg: 115,
    subMix: 0.5,
    // Cross-plane crank: the uneven bank firing that makes the burble.
    lopeDepth: 0.24,
    price: 6500,
    desc: "Cross-plane V8. Torque from idle, done by 6,200, and it lopes at every traffic light on the corniche.",
  },
  {
    id: "v8-40fp",
    name: "Saqr 4.0 FP",
    ar: "صقر ٤٫٠",
    cylinders: 8,
    layout: "vee",
    litres: 4.0,
    // The highest idle in the game, and not for effect: a flat-plane
    // race crank has no counterweights worth the name and will not run
    // smoothly down where a road V8 sits.
    idleRpm: 1150,
    // NINE THOUSAND. The number this engine exists for, and the reason
    // the rev counter had to learn a second face — see redCluster.
    redlineRpm: 9000,
    // To the limiter in every gear, like the 1.6 and unlike everything
    // between them. With peak power at 0.94 of the band there is nowhere
    // else to be: short-shifting this drops it off the cam entirely.
    shiftAt: 1.0,
    // The most extreme curve in the file, deliberately. The 1.6 peaks at
    // 0.88 and keeps 0.26 at idle; this peaks at 0.94 and keeps 0.16,
    // over the narrowest band here. It is the 5.7's exact opposite: that
    // engine gives you everything at once and is finished by 6,200, this
    // one gives you nothing until 6,500 and then goes off.
    peakAt: 0.94,
    breadth: 0.18,
    floor: 0.16,
    powerMult: 1.3,
    // Four litres of aluminium against the 5.7's 115 kg of iron. Still
    // eight cylinders, so it is no featherweight — the point of the
    // engine is the rev range, not the scales.
    massKg: 42,
    // A flat-plane V8 fires evenly and screams; it has almost nothing on
    // the sub-octave, which is the whole audible difference between this
    // and the Ghazi. The lowest in the game.
    subMix: 0.14,
    // And no lope at all. The 5.7's burble is a CROSS-plane artefact —
    // the uneven firing of two banks sharing a 90-degree crank. Give
    // this one a lope and it stops being a flat-plane, which is the only
    // thing it is.
    lopeDepth: 0,
    // The face goes red. A UI flag rather than a simulation one, and it
    // rides on the engine because the cluster is chosen for the engine:
    // a race dial is fitted to a car that needs the whole scale, not
    // bought separately to make a road car look fast. The ports ignore
    // it — they draw their own instruments.
    redCluster: true,
    price: 34000,
    desc: "Flat-plane V8. Nothing at all under 6,500, then it goes to 9,000 and does not stop screaming until it gets there.",
  },
];

/**
 * The Sahara's twelve, and nobody else's.
 *
 * Kept out of ENGINES because that list is the shop's shelf: every entry
 * in it has a part you can buy, a price to argue with and a voice of its
 * own. This one comes in one car. Four litres and very high revs is a real
 * kind of twelve, and it burns what the 5.7 it replaces burned.
 *
 * Two smooth sixes on one crank, so it speaks with the flat-six's voice an
 * octave up: each bank is an even six, and the pair of them is the howl.
 */
export const SUHAIL_V12: EngineSpec = {
  id: "v12-40",
  name: "Suhail 4.0 V12",
  ar: "سهيل ٤٫٠",
  cylinders: 12,
  layout: "vee",
  litres: 4.0,
  idleRpm: 1000,
  redlineRpm: 10000,
  shiftAt: 1.0,
  // It never stops climbing, and it is never empty on the way.
  peakAt: 0.9,
  breadth: 0.42,
  floor: 0.34,
  // The 5.7's, both of them: the car's grip, its brakes and what a swap is
  // worth in it stay exactly what they were.
  powerMult: 1.12,
  massKg: 115,
  subMix: 0.3,
  lopeDepth: 0,
  voice: "f6-25",
  price: 0, // not sold
  desc: "Naturally aspirated twelve. No step and no peak, just more, all the way to 10,000.",
};

export const ENGINE_BY_ID: Record<string, EngineSpec> = Object.fromEntries(
  [...ENGINES, SUHAIL_V12].map((e) => [e.id, e])
);

/** The engine a car has if nothing has been swapped into it. */
export const DEFAULT_ENGINE: EngineId = "i4-20t";

export function getEngine(id: string | undefined): EngineSpec {
  return ENGINE_BY_ID[id ?? ""] ?? ENGINE_BY_ID[DEFAULT_ENGINE];
}

/**
 * Lowest rev fraction the sim ever asks about. The gearbox model floors
 * in-gear revs here, so normalising over [0, 1] would average in a
 * stretch of the curve no car ever uses and quietly make the peaky
 * engines stronger than intended everywhere the driver can feel.
 */
export const MIN_REV_FRACTION = 0.12;

/** The raw bump, before normalisation. Gaussian on a floor: a floor
 *  that is nearly the peak is a flat engine, a floor near zero is a
 *  cammy one, and `peakAt` decides which half of the tacho it lives in. */
function rawTorque(e: EngineSpec, rev: number): number {
  const d = rev - e.peakAt;
  return e.floor + (1 - e.floor) * Math.exp(-(d * d) / (2 * e.breadth * e.breadth));
}

/** Worked out once per engine. By the record and not by its id: a car's
 *  own version of an engine shares the id and nothing else that matters. */
function perEngine<T>(work: (e: EngineSpec) => T): (e: EngineSpec) => T {
  const seen = new WeakMap<EngineSpec, T>();
  return (e) => {
    let v = seen.get(e);
    if (v === undefined) seen.set(e, (v = work(e)));
    return v;
  };
}

/** Mean raw torque over the usable range, per engine. */
const norm = perEngine((e) => {
  const N = 256;
  let sum = 0;
  for (let i = 0; i < N; i++) {
    sum += rawTorque(e, MIN_REV_FRACTION + ((1 - MIN_REV_FRACTION) * (i + 0.5)) / N);
  }
  return sum / N;
});

/**
 * Torque delivered at a given point in the rev range, as a multiplier
 * on the car's power. Averages to EXACTLY 1.0 across the usable range
 * for every engine — the shape is all this function carries.
 *
 * `powerMult` deliberately does not appear here. It belongs to the
 * car's power figure, where the garage's spec bar can see it; folding
 * it in here as well would count it twice, once in the shop and once
 * again on the road.
 */
export function torqueShape(e: EngineSpec, rev: number): number {
  const r = Math.min(1, Math.max(0, rev));
  return rawTorque(e, r) / norm(e);
}

/** The speeds this engine's gears change at: its car's box, or GEARS. */
export function gearsOf(e: EngineSpec): readonly number[] {
  return e.box?.at ?? GEARS;
}

/** Where the clutch holds the engine off the line, 0..1. */
export function clutchRev(e: EngineSpec): number {
  return e.clutchAt ?? e.peakAt;
}

const landings = perEngine((e) => {
  const gears = gearsOf(e);
  return gears.slice(0, -1).map((from, i) => {
    if (i === 0) return 0; // first is taken from a standstill, on the clutch
    const pullAtChange = torqueShape(e, e.shiftAt);
    const ratio = from / gears[i + 1];
    let r = MIN_REV_FRACTION;
    while (r < ratio && torqueShape(e, r) < pullAtChange) r += 0.005;
    return r <= MIN_REV_FRACTION ? 0 : Math.min(r, ratio);
  });
});

/**
 * Where in its rev range an engine lands when it takes this gear, 0..1.
 *
 * It was 12% for all of them, which is the bottom of the dial. On an
 * engine that pulls from low down that is nothing: the 5.7 pulls hardest
 * there. On one that makes its power at the top it was a hole in the
 * road. The free car went from 0.48 g to 0.09 at every change and took
 * 8.5 s from 80 to 120, and the dearest engine in the shop, which has
 * nothing at all under 6,500, was given exactly that five times a run.
 *
 * So the box is geared for the engine: it lands where the next gear pulls
 * as hard as the last one was pulling when it was let go, which is the
 * rule a gearbox is designed by. Never higher than the ratio between the
 * two gears allows, because that much of the drop is arithmetic. Engines
 * that already pulled that hard at the bottom land where they always did.
 */
export function landingRev(e: EngineSpec, gear: number): number {
  const lands = landings(e);
  return lands[Math.min(Math.max(gear, 0), lands.length - 1)];
}

/** km/h the clutch is home by: engine.ts and accel.ts blend over the same. */
const CLUTCH_KMH = 24;

/** Mean torqueShape over the revs an engine uses in a gear. */
const gearMeans = perEngine((e) =>
  gearsOf(e).slice(0, -1).map((_, i) => {
    if (i === 0) {
      // First is driven from a standstill, and a car spends longest where it
      // pulls least. So it is the mean that keeps the TIME through the gear,
      // clutch and all: on the plain one the 9,000 rpm engine, the dearest
      // thing in the shop, left a car with a long first gear slower than it
      // was delivered.
      const N = 128, top = gearsOf(e)[1];
      let slow = 0;
      for (let k = 0; k < N; k++) {
        const x = (k + 0.5) / N;
        const rev = Math.max(MIN_REV_FRACTION, x);
        const slip = Math.max(0, 1 - (x * top) / CLUTCH_KMH);
        slow += 1 / torqueShape(e, rev + (clutchRev(e) - rev) * slip);
      }
      return N / slow;
    }
    const land = landingRev(e, i);
    if (land === 0) return 1;
    const N = 128;
    let sum = 0;
    for (let k = 0; k < N; k++) sum += torqueShape(e, land + ((1 - land) * (k + 0.5)) / N);
    return sum / N;
  })
);
function gearMean(e: EngineSpec, gear: number): number {
  const means = gearMeans(e);
  return means[Math.min(Math.max(gear, 0), means.length - 1)];
}

/**
 * Torque in a gear, as a multiplier on the car's power, for the engine
 * fitted to a car that was built with `own`.
 *
 * torqueShape averages 1 across the whole dial. An engine that lands half
 * way up it is only ever in its strong half, and the car it was built for
 * was solved with that box (accel.ts), so there it reads as it is. Put the
 * same engine in another car and the box alone would be power: the 1.6
 * out-pulled the 5.7 at every speed in fifth. So a swap is held to what
 * the car's own engine averages in that gear. Where the push comes is the
 * engine's; how much of it there is stays with its powerMult. The gearbox
 * is the car's either way, and so is how hard each of its gears pulls.
 */
export function torqueInGear(e: EngineSpec, gear: number, rev: number, own: EngineSpec = e): number {
  const pull = e.box?.pull;
  const t = torqueShape(e, rev) * (pull ? pull[Math.min(Math.max(gear, 0), pull.length - 1)] : 1);
  return e === own ? t : (t * gearMean(own, gear)) / gearMean(e, gear);
}

/** What is left of the torque with this much of the boost in, 0..1. An
 *  engine with no turbo of its own has all of it, always. */
export function boostShare(e: EngineSpec, spool: number): number {
  const t = e.turbo;
  return t ? 1 - t.share * (1 - Math.pow(Math.min(1, Math.max(0, spool)), t.kick)) : 1;
}

/** The engine as the sound should hear it: its own rev range, speaking
 *  with the voice it was given (voices.ts has one per engine on sale). */
export function asHeard(e: EngineSpec): Omit<EngineSpec, "id"> & { id: EngineId } {
  return { ...e, id: e.voice ?? (e.id as EngineId) };
}

/** Crank speed at a point in the rev range. */
export function rpmAt(e: EngineSpec, rev: number): number {
  return e.idleRpm + (e.redlineRpm - e.idleRpm) * Math.min(1, Math.max(0, rev));
}

/**
 * The note. A four-stroke fires once per cylinder every TWO crank
 * revolutions, so the firing rate — which is what the ear hears as the
 * engine's pitch — is rev/s × cylinders / 2.
 */
export function firingHz(e: EngineSpec, rev: number): number {
  return (rpmAt(e, rev) / 60) * (e.cylinders / 2);
}

/** How the layout reads on a spec line: I4, F6, V8. */
export function layoutTag(e: EngineSpec): string {
  const letter = e.layout === "inline" ? "I" : e.layout === "flat" ? "F" : "V";
  return `${letter}${e.cylinders}`;
}

/**
 * FUEL
 *
 * An engine is an air pump. A four-stroke swallows half its displacement
 * every crank revolution, and at the mixture a petrol engine actually
 * runs — roughly fourteen and a half parts air to one of fuel by mass —
 * the fuel it burns follows directly from the air it moved. So there is
 * nothing to invent here: displacement and revs are already on the spec
 * sheet above, and the throttle says how much of that swallow is air
 * rather than vacuum.
 *
 * That matters because it makes the V8's torque cost something. Flat
 * out, the 5.7 pulls about 107 litres an hour against the 1.6's 42 —
 * two and a half times the thirst for the privilege of all that shove
 * off the bottom, which is exactly the trade a driver should be making
 * when they choose it. None of that is balanced by hand; it falls out of
 * 5.7 divided by 1.6 and the revs each one is turning.
 */

/** Air density at the sort of temperature Kuwait manages at night, g/L. */
export const AIR_G_PER_L = 1.2;
/** Stoichiometric air-fuel ratio for petrol, by mass. */
export const AFR = 14.7;
/** Petrol, g/L. */
export const FUEL_G_PER_L = 745;

/**
 * Volumetric efficiency: how much of each swallow is actually air.
 *
 * A closed throttle is mostly vacuum, which is why an idling engine
 * burns about a litre an hour instead of thirty. Wide open it is most of
 * the way to full, and it tails off at the very top where the engine
 * cannot breathe fast enough — which is a real reason the 1.6 does not
 * simply drink forever as it revs.
 */
function volumetricEfficiency(throttle: number, rev: number): number {
  const open = 0.22 + 0.73 * Math.min(1, Math.max(0, throttle));
  return open * (1 - 0.12 * Math.max(0, rev - 0.75));
}

/**
 * Real-time fuel burn, litres per second, before the game's own scaling.
 * `rev` is the rev fraction the sim is running at.
 */
export function fuelLitresPerSecond(e: EngineSpec, throttle: number, rev: number): number {
  const revsPerSecond = rpmAt(e, rev) / 60;
  // Half the displacement per revolution: that is what "four-stroke"
  // means — one intake stroke every two turns of the crank.
  const airLitres = (e.litres / 2) * revsPerSecond * volumetricEfficiency(throttle, rev);
  return (airLitres * AIR_G_PER_L) / (AFR * FUEL_G_PER_L);
}

/**
 * How much faster the game burns fuel than the world does.
 *
 * Real consumption puts a 50-litre tank about seventy-five minutes away
 * from empty at full throttle, which in a game means a gauge nobody ever
 * looks at and a petrol station nobody ever visits. At eight times life
 * a tank is a session: roughly ten minutes of hard driving, half an hour
 * of cruising, and a decision on the way past a forecourt.
 *
 * Stated as one number in one place rather than smuggled into the
 * physics, so the model above stays honest and this stays a game-design
 * choice that can be argued with.
 */
export const FUEL_RATE = 8;

/** Litres per hour at a given throttle and revs — the number a spec
 *  sheet would quote, before FUEL_RATE. */
export function fuelLitresPerHour(e: EngineSpec, throttle: number, rev: number): number {
  return fuelLitresPerSecond(e, throttle, rev) * 3600;
}

/**
 * What petrol costs, in fils per litre.
 *
 * 85 fils is Kuwait's 91-octane pump price — the grade on the green
 * hose that almost everybody uses. A thousand fils to the dinar, so a
 * dry 60-litre tank refills for a little over five KD. Against a rival
 * purse of several hundred that is deliberately trivial: fuel is meant
 * to be an errand that interrupts a lap, not a second economy.
 */
export const FUEL_FILS_PER_LITRE = 85;

/**
 * Pump flow, litres per second.
 *
 * A real forecourt pump manages about three quarters of a litre a
 * second, which would park the player for eighty seconds to fill a
 * tank. Eight litres a second fills the same tank in under ten — long
 * enough to be a stop, short enough to be worth making. Compressed for
 * the same reason FUEL_RATE is, and stated here rather than hidden in
 * the sim for the same reason.
 */
export const PUMP_LITRES_PER_SEC = 8;

/** Fast enough to be leaving, slow enough to be arriving. Above this
 *  the forecourt is something you drove past. */
export const PUMP_MAX_KMH = 12;
