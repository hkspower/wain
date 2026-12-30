// The Night Racer data API payloads.
//
// One builder per resource, all reading the same modules the web game
// runs on — so the JSON an Unreal client fetches can never disagree with
// what the browser is playing. `scripts/export-unreal-data.mjs` bakes the
// same values into GRNTypes.h for offline play; the API is the live path.

import { CONTROL_POINTS, LANES, ROAD_HALF_WIDTH, COAST_U, STATIONS, FORECOURT } from "./track";
import { RIVALS, rivalCarName } from "./rivals";
import {
  QUESTS, TOGETHER_M, MET_M, MATCHED_KMH, MATCHED_FLOOR_KMH,
} from "./quests";
import { CAR_POWER } from "./carpower";
import { CARS, PARTS, PAINT_COLORS, GLOW_COLORS, classLabel } from "./mods";
import { PAINTS, GLOWS, COVERS, CARBON_KG, NOMINAL_CAR_KG, swatch } from "./paints";
import {
  ENGINES,
  SUHAIL_V12,
  FUEL_RATE,
  FUEL_FILS_PER_LITRE,
  PUMP_LITRES_PER_SEC,
  PUMP_MAX_KMH,
  AIR_G_PER_L,
  AFR,
  FUEL_G_PER_L,
} from "./engines";
import { HANDLING } from "./handling";
import { STYLE_REAL, WIDTH_FOLLOWS_LENGTH, TIRE_RADIUS } from "./cars";
import { RIG } from "./rig";
import { NAME } from "@/lib/gameSite";

/** Bump when a payload shape changes incompatibly. Clients compare it. */
export const GRN_API_VERSION = 1;

/**
 * What every v1 route sends as its Cache-Control, in one place.
 *
 * All five carried the same string typed out separately, which is how
 * four of them end up agreeing and the fifth quietly does not. It is one
 * constant now, and tests/caching.mjs fails if a route stops using it.
 *
 * The payload is `force-static`: it is baked at build time and cannot
 * change until the next deploy. max-age=300 alone therefore had every
 * client re-downloading 39 KB of unchanged JSON 288 times a day, and
 * doing it in front of whatever was waiting on it, because these routes
 * send no ETag and there is no 304 to be had. stale-while-revalidate
 * moves that refresh behind the player: for a day after it goes stale
 * the cached copy is served immediately and the update happens after.
 *
 * A client that needs to know whether it is holding an old shape reads
 * X-GRN-Api-Version, which every route also sends.
 */
export const GRN_CACHE_CONTROL =
  "public, max-age=300, stale-while-revalidate=86400";

const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;

export function buildTrack() {
  return {
    // One unit = one metre. Unreal multiplies by 100 and swaps axes.
    units: "metres",
    roadHalfWidth: ROAD_HALF_WIDTH,
    lanes: LANES,
    coast: COAST_U,
    /** Petrol stations: metres from the line, and how far off the
     *  centreline the apron sits. The road opens by `forecourt` at each
     *  one, which is what makes them drivable. */
    stations: STATIONS.map((st) => ({ s: st.s, lat: st.lat })),
    forecourt: FORECOURT,
    controlPoints: CONTROL_POINTS.map(([x, y, z]) => ({ x, y, z })),
  };
}

export function buildRivals() {
  return RIVALS.map((r, i) => ({
    index: i,
    id: r.id,
    name: r.name,
    arabicName: r.arabicName,
    crew: r.crew,
    area: r.area,
    country: r.country ?? "Kuwait",
    flag: r.flag ?? "🇰🇼",
    car: rivalCarName(r),
    bodyStyle: r.bodyStyle ?? "sedan",
    /**
     * The showroom car this rival brings.
     *
     * The silhouette alone is not the car: the Sahara V12 and the Zeta
     * 300 are both `zx`, and 310 mm apart. The Unreal port had only the
     * silhouette, so it built every rival at the silhouette's reference
     * length — which matters most to imported art, since the factory
     * fits a Fab or Megascans body to exactly that number.
     */
    carId: r.carId ?? null,
    bodyColor: hex(r.bodyColor),
    accentColor: hex(r.accentColor),
    /** The crew's emblem, or null for the one crew that has no name. */
    crest: r.crest ?? null,
    topSpeedKmh: r.topSpeedKmh,
    taunt: r.taunt,
    rejectLine: r.rejectLine ?? null,
    lines: r.lines,
    voice: r.voice,
    /** Payout for beating them, mirroring the engine's formula. */
    prizeKd: 400 + i * 300,
  }));
}

/** The six engines, with the shape of each torque curve. A port that
 *  has the cars and not these builds every machine with the same
 *  personality. */
export function buildEngines() {
  // The six on sale, and the twelve that only comes in the Sahara.
  return [...ENGINES, SUHAIL_V12].map((e) => ({
    id: e.id,
    name: e.name,
    arabicName: e.ar,
    cylinders: e.cylinders,
    layout: e.layout,
    litres: e.litres,
    idleRpm: e.idleRpm,
    redlineRpm: e.redlineRpm,
    peakAt: e.peakAt,
    breadth: e.breadth,
    floor: e.floor,
    powerMult: e.powerMult,
    massKg: e.massKg,
    subMix: e.subMix,
    lopeDepth: e.lopeDepth,
    price: e.price,
    desc: e.desc,
  }));
}

export function buildCars() {
  return CARS.map((c) => ({
    id: c.id,
    name: c.name,
    arabicName: c.ar,
    cls: c.cls,
    classLabel: classLabel(c.cls),
    price: c.price,
    power: c.power,
    topSpeedKmh: c.topSpeedKmh,
    grip: c.grip,
    brake: c.brake,
    tankLitres: c.tankLitres,
    /** Overall length, metres. The shell is fitted to this number, so a
     *  port that ignores it ships a fleet of different cars. */
    lengthM: c.lengthM,
    // The launch, as DATA rather than as a label. accel.ts solves the
    // thrust until a forward integration of the game's own longitudinal
    // model lands on this, so a port that reads it builds a car whose
    // card and stopwatch agree — which is the whole reason the number
    // exists.
    zeroTo100s: c.zeroTo100s,
    color: hex(c.color),
    bodyStyle: c.style ?? "sedan",
    /** Which wheels the engine drives. Not a trim detail: front and rear
     *  do opposite things under power, so a port that does not carry
     *  this ships a fleet that all behaves like rear-drive whatever the
     *  showroom says. The generated header has had it since the
     *  drivetrain work; this side had not, and the sync check could not
     *  say so because its car pattern had stopped matching any row. */
    drive: c.drive ?? "rwd",
    kit: c.kit,
    accent: c.accent ?? null,
    stripes: c.stripes ?? null,
    finish: c.finish ?? null,
    // The rest of what a car LOOKS like as delivered. Published beside
    // the paint for the same reason the paint is: anything rendering
    // this roster from the API — the press shots, a port's showroom —
    // otherwise draws the car the record does not describe. The press
    // renders were exactly that: a black car on bronze wheels behind
    // clear glass, wearing the kit's stock rally stripe.
    rims: c.rims ?? null,
    livery: c.livery ?? null,
    face: c.face ?? null,
    // ...including how many wheels it has, which is not the joke it
    // sounds like. The Black Demon runs a single front wheel, and the
    // paragraph above was written before it did — so the press render
    // it describes went on being the car the record does not describe,
    // just on a different field. A four-wheeled Demon on its own
    // showroom card is the one the fix above was for, one wheel along.
    trike: c.trike ?? false,
    glassTint: c.glass?.tint ?? 0,
    glassFilm: c.glass?.film ?? null,
    engine: c.engine,
    /** What this car does to that engine, its gears and the pedal. */
    carPower: CAR_POWER[c.id] ?? null,
    // A car nobody can buy yet is a rule, not a decoration, so it
    // travels with the car. A port that ships the showroom without this
    // sells the one machine the career exists to earn.
    lockedRivals: c.locked?.rivals ?? 0,
    // The other half of the same rule: a car that is not sold until a
    // particular machine is already in the driveway. Published beside
    // the count rather than folded into it, because they are different
    // questions — "how far have you got" and "what did you get there
    // in" — and a port that only reads the count sells the last car in
    // the game to anyone who has finished the roster.
    lockedCar: c.locked?.car ?? null,
    // Parts fitted before it leaves the lot, in catalogue order.
    factoryBuild: c.factoryBuild ?? [],
    desc: c.desc,
    pulls: c.pulls,
  }));
}

export function buildParts() {
  return PARTS.map((p) => ({
    id: p.id,
    cat: p.cat,
    name: p.name,
    arabicName: p.ar,
    price: p.price,
    desc: p.desc,
    paintColor: PAINT_COLORS[p.id] !== undefined ? hex(PAINT_COLORS[p.id]) : null,
    glowColor: GLOW_COLORS[p.id] !== undefined ? hex(GLOW_COLORS[p.id]) : null,
  }));
}

export function buildGameData() {
  return {
    apiVersion: GRN_API_VERSION,
    game: NAME.en,
    generatedAt: null as string | null, // static payload: no build stamp
    track: buildTrack(),
    rivals: buildRivals(),
    engines: buildEngines(),
    cars: buildCars(),
    parts: buildParts(),
    handling: HANDLING,
    /**
     * How big a car of each silhouette is.
     *
     * Published because both ports were guessing, and guessing
     * differently. Unity carried a hand-typed table of four shapes and
     * built every car of a style at one size, so a 3.95 m hatch and a
     * 4.70 m saloon came out identical — and the hatch and the pony were
     * not in the table at all, so they fell through to the saloon. Unreal
     * was blunter still: one width, 1.9 m before its presence factor, for
     * every car in the game.
     *
     * The web fits each car to the length on its own card and then fits
     * the WIDTH to this law, because width is not a constant per class
     * and not a slave to length either — a longer car in a class is a
     * little wider, and the exponent is the whole of that claim. Sending
     * the law rather than a table of answers means a car added to the
     * roster is sized correctly by a port that has never heard of it.
     */
    bodyShape: {
      reference: STYLE_REAL,
      lengthExponent: WIDTH_FOLLOWS_LENGTH,
      /**
       * The tyre's rolling radius, metres, before a silhouette's own
       * presence scale is applied to it.
       *
       * Published because all three builds need it and all three had a
       * different one: the web derived it (TIRE_RADIUS x scale), Unity
       * typed 0.33 by hand and Unreal typed 0.40, so the same car rolled
       * on three sizes of wheel and spun them at three different rates.
       * A number a port cannot look up is a number a port will invent.
       */
      tyreRadiusM: TIRE_RADIUS,
    },
    /** Everything about burning and buying petrol that a port has to
     *  agree with. The burn model itself is displacement x revs x
     *  throttle — see engines.ts — so only its scaling and its price
     *  need publishing. */
    fuel: {
      rateMultiplier: FUEL_RATE,
      filsPerLitre: FUEL_FILS_PER_LITRE,
      pumpLitresPerSecond: PUMP_LITRES_PER_SEC,
      pumpMaxKmh: PUMP_MAX_KMH,
      airGramsPerLitre: AIR_G_PER_L,
      airFuelRatio: AFR,
      petrolGramsPerLitre: FUEL_G_PER_L,
    },
    /**
     * The online runs: what they are called, what they ask for, and how
     * close two cars have to be for any of it to count.
     *
     * Published as targets and thresholds rather than as progress,
     * because progress belongs to a save and this payload is the same
     * for everybody. A port that wires up its own hub needs the numbers
     * to agree — two clients that disagree about what "together" means
     * would credit the same two cars differently for the same drive.
     */
    /**
     * The paint booth as a palette rather than as a shopping list.
     *
     * buildParts already carries a paintColor on each tin, which is
     * enough to render a shop and not enough to build one: it says
     * nothing about which colours belong together, and a port reading it
     * has to guess an order. This is the palette in the order a swatch
     * grid wants, grouped the way the garage groups it, with the two
     * finishes of the same fact — the integer a renderer wants and the
     * CSS string a UI wants — rather than each port writing its own
     * conversion and one of them getting the padding wrong.
     */
    palette: {
      paints: PAINTS.map((p) => ({
        id: p.id,
        family: p.family,
        color: hex(p.hex),
        css: swatch(p.hex),
      })),
      glows: GLOWS.map((g) => ({ id: g.id, color: hex(g.hex), css: swatch(g.hex) })),
      /** Cam-cover colours. Their own short list, and stronger than any
       *  body colour: a cover is seen in shadow through a vent. */
      covers: COVERS.map((c) => ({ id: c.id, color: hex(c.hex), css: swatch(c.hex) })),
      /**
       * The floor every pair of paints clears, as CIEDE2000 in CIELAB.
       * Published because it is the rule a port has to keep when it adds
       * a colour of its own, and because "no two of these look alike" is
       * a claim worth stating in units rather than leaving to taste.
       */
      minPerceptualDistance: 12,
    },
    /**
     * Carbon bodywork, published as the kilograms it takes off rather
     * than as a percentage.
     *
     * A percentage would make a carbon bonnet worth more on a heavy car
     * than on a light one, which is backwards, and it would leave each
     * port to pick its own. The saving and the mass it is divided by are
     * both here, so every build agrees what a bonnet is worth.
     */
    carbon: {
      savedKg: CARBON_KG,
      nominalCarKg: NOMINAL_CAR_KG,
    },
    runs: {
      togetherM: TOGETHER_M,
      metM: MET_M,
      matchedKmh: MATCHED_KMH,
      matchedFloorKmh: MATCHED_FLOOR_KMH,
      list: QUESTS.map((q) => ({
        id: q.id,
        name: q.name,
        arabicName: q.ar,
        hint: q.hint,
        arabicHint: q.hintAr,
        metric: q.metric,
        target: q.target,
        unit: q.unit,
        rewardKd: q.reward,
      })),
    },
    // The skeletons every port has to reproduce to pose its people the
    // same way: bone lengths, joint offsets, grip angles, pedal travel,
    // and how far a neck turns before the shoulders take over.
    rig: RIG,
  };
}

export type GameData = ReturnType<typeof buildGameData>;
