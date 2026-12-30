import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { pixelRatioFor, bufferFor, type Resolution } from "./render";
import { DEFAULT_SETTINGS } from "./settings";
import { HANDLING } from "./handling";
import { nextView, viewSpec, type CameraView } from "./views";
import { SceneMsaaPass } from "./scenepass";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { FXAAShader } from "three/examples/jsm/shaders/FXAAShader.js";
import { Track, ROAD_HALF_WIDTH, LANES, DRIFT_PLAZA, COAST_U, COAST_FADE_M, STATIONS, FORECOURT, PAINT_SHOPS, PAINT_BAY, LAP, TUNNEL_BOX, LAP_LENGTH, spanU } from "./track";
import { MARKINGS, junctions } from "./markings";
import { STREET_DETAIL } from "./street";
import { currentPaintHex } from "./paints";
import { buildWorld, areaAt, roadAt, nextAreaAt, AREAS, LANDMARK_S, STREETS, SKY_DOME_RADIUS, WorldHandle } from "./world";
import { worldDraws } from "./rand";
import type { Wake } from "./plants";
import { createCar, setCarNightFloors, crownShell, CROWN, paintMetalness, paintParams, PAINT_UNIFORMS, clearcoatFloorFor, TAIL, setBrakeLamps, setMaxDecalPx, STYLE_REAL, POLICE, policeLamps } from "./cars";
// A patrol car that notices. The law is pure and lives on its own so it
// can be checked without a renderer, the way policeLamps is.
import { provokes, patienceAfter, pursuitSpeed, PATIENCE } from "./police";
import { RIVALS, RivalDef, rivalCar as rivalCarOf, rivalCarName } from "./rivals";
import { VoiceBox } from "./voice";
import { SoundEngine } from "./sound";
import { ParticleSystem, radialSprite, billowAtlas, smokeLight } from "./vfx";
import { BLOOM, BRIGHT_PASS_FRAG, HEAD_FLARE, SPARK, setFlareBack, sparkShower } from "./flare";
import { solveTwoBone } from "./ik";
import { solveSuspension, steerAngles } from "./suspension";
import { lateralAccel, stepAttitude, type Attitude } from "./attitude";
import { solveWing } from "./aero";
import { newWeatherState, solveWeather, type WeatherState, type WeatherResult } from "./weather";
import { BULBS, bulbColor, highBeamOf, kelvinColor, warmupOf } from "./bulbs";
import { LOW_BEAM, bakeCookie, lampTargetY } from "./lowbeam";
import { dayEnvironment, nightEnvironment } from "./env";
import { RIG } from "./rig";
import { paceDelta, newPaceState, refreshFromIntervals, type PaceState } from "./pacing";
import { textTexture, arabicUI } from "./text";
import { GradeShader, AutoExposure, ExposurePass } from "./grade";
import type { DriverRig } from "./characters";
// The driver pose lives in its own module now: the menu's rolling intro
// and the showroom put a rigged driver in the seat too, and a private
// method is only available to whoever already has an engine running.
import { solveDriverRig, lookAheadFor } from "./driver";
// The exact first-order lag the rig's own eases use. The AI paths that
// feed the rig — the rival's and the traffic's visible steer and pedals
// — are the same kind of filter and were the same linearisation.
import { lagK } from "./spring";
// The camera's laws. Pure, and tested without a browser in tests/camera.mjs.
import {
  chaseArm, decay, easeAspect, filmExit, filmFov, filmTimeScale, fovTarget, lagTo, lensFov,
  rollTarget as camRollTarget, seedFollow, stepFollow, trailing,
  FOV_RATE, RACE_FRAME_RATE, ROLL_RATE, type Follow,
} from "./camera";
import { FLAGS, FLAG_IDS, flagTexture } from "./flags";
import { RACE_DOLLY } from "./aspect";
import { driveCap, gripAtSpeed, newLoadState, solveLoad, type LoadResult } from "./grip";
import { bestTow, solveTow, NO_TOW, TOW_REACH, type TowInput, type TowResult } from "./slipstream";
import { buildRoadMap, nextStation, type RoadMap } from "./roadmap";
import {
  kuwaitHours,
  RACE_OPEN_H as CLOCK_RACE_OPEN_H,
  RACE_CLOSE_H as CLOCK_RACE_CLOSE_H,
} from "./clock";
import { CHANNELS, Music, musicIntensity } from "./music";
import { Radio } from "./radio";
import {
  solveDrift,
  newDriftState,
  breakChain,
  spinFromImpact,
  type DriftState,
} from "./drift";
import { solveWallImpact, solveTrafficImpact, scrapeDrag } from "./crash";
import {
  solveBrakes,
  newBrakeState,
  brakeCeiling,
  pedalAtLimit,
  type BrakeState,
  type BrakeResult,
} from "./brakes";
import {
  PACE,
  cruisePace,
  gasCut,
  leadPace,
  looksLikeBraking,
  newFoot,
  rivalPull,
  solveFoot,
  solvePace,
  type Foot,
} from "./pedal";
import { GEARS, revFractionIn, upshiftAt } from "./gears";
import { pullAt } from "./accel";
import { newJolt, newSpin, stepJolt, stepSpin } from "./revs";
import { PAD } from "./pads";
import { playerId, inviteCode, normaliseCode, isCodeShaped } from "./community";
import { distanceById, distanceMetres, DEFAULT_DISTANCE } from "./distances";
import {
  EMPTY_PROGRESS, MATCHED_KMH, MATCHED_FLOOR_KMH, MET_M, TOGETHER_M,
  loadProgress, newlyDone, questLabel, questFraction, saveProgress,
  QUESTS, type Quest, type QuestProgress,
} from "./quests";
import { loadCrew, type TeamLogo } from "./teams";
import {
  ENGINES,
  landingRev,
  torqueInGear,
  torqueShape,
  firingHz,
  fuelLitresPerSecond,
  fuelLitresPerHour,
  FUEL_RATE,
  FUEL_FILS_PER_LITRE,
  PUMP_LITRES_PER_SEC,
  PUMP_MAX_KMH,
  rpmAt,
} from "./engines";
import { loadGarage, saveGarage, computeEffects, showroomTune, addKd, fuelOf, setFuel, TuneEffects, CARS, rivalsBeaten, saveRivalsBeaten, EXHAUSTS, FINISHES, rollMaxFor, diveMaxFor, doorNumberFor, WAGERS } from "./mods";
import { levelInfo, recordRace, recordLap, loadProfileStats, LevelInfo } from "./profile";
import { reportRace } from "./cloud";
import { num } from "./format";

// Tokyo-Xtreme-Racer-style rules, Kuwait edition: cruise the loop, find the
// rival, flash your headlights (F) to start a battle. Both drivers have SP
// (Spirit Points); the one trailing bleeds SP, crashes bleed more. Empty
// the rival's bar to take their crown and move up the roster.

const KMH = 3.6;
/**
 * How many puffs of tyre smoke can be in the air at once.
 *
 * Was 110, and the pool saturated during exactly the moment it is there
 * for. Steady state is rate x mean life: a spin pours 90 a second and a
 * puff lives 1.3 + 0.8/2 = 1.7 s, so a spin wants 153. The ring buffer
 * has no free-list — spawn() overwrites whatever is at `head` whether it
 * is alive or not — so the excess did not queue, it deleted puffs
 * mid-life. The plume thinned out the harder you were sliding. 176 is
 * that 153 and 15% over, for the frames where a drift's rate and a
 * spin's overlap.
 */
/** The moon's PCF radius in texels of a 4096 map (about 15 cm); bigger
 *  maps scale it so the penumbra stays the same size on the ground. */
const MOON_SHADOW_RADIUS = 3.5;
// The bloom's threshold, knee, strength, luminance weight and cap live in
// flare.ts (BLOOM), beside the bright pass they drive and the arithmetic
// tests/flare.mjs holds them to.
/** A street lantern's light, candela, at decay 2 (see pickLamps). */
const LAMP_CD = 290;
const SMOKE_N = 176;

// --- How smoke is lit and how thick it is ------------------------------
//
// Every knob the smoke's look turns on, in one place. They are worked out
// from the world's own light rig rather than measured, and
// tools/shots/smoke.mjs (npm run check:smoke) is the instrument to
// calibrate them against — tune the thickness first (SMOKE_TAU, 0.3 to
// 0.6), not the light gains, if the plume reads too faint or too dense.

/** Optical depth through the densest texel of a newborn puff: opacity
 *  1 - e^-0.45 = 0.36 at birth, thinning as 1/g² — 0.11 at mid-life, over
 *  four times the area, and 0.049 by the end of a life that has spread
 *  it three times across, so the smoke keeps its mass as it spreads. The
 *  old flat 0.13, faded by (1 - t)², was 0.10 at birth, 0.03 at mid-life
 *  and 0.001 by nine-tenths — gone before it had spread, which is why a
 *  drift left no cloud behind it. */
const SMOKE_TAU = 0.45;
/** Sand is finer and thinner: 0.22 at birth, 0.036 once spread 2.6x. The
 *  same on every tier — the tier thins the smoke's spawn and thickens its
 *  puffs to match, and touches neither for the sand (applySmokeBudget). */
const DUST_TAU = 0.25;
/**
 * The share of the sky's light a puff sends back to the eye, per unit of
 * the light's own intensity: Lambert's 1/π, times the half that a sphere
 * lit from one side averages over its lit face. The same law the world's
 * standard materials answer the same lights by, so smoke is exactly as
 * bright as a pale surface under this sky would be. The hemisphere is
 * already an average and strictly would not take the half — about 0.01
 * of the 0.19 at night, inside what check:smoke calibrates.
 *
 * Worked from world.ts's rig: at 0:30 key 1.15, fill 0.35, hemisphere
 * 0.55 give 0.19 in luma; at 12:30, 0.62. Today's flat colour was 0.58
 * at every hour — noon about right, the night three times too bright.
 */
const SMOKE_SKY = 0.5 / Math.PI;
/** How much of that sky is left under the underpass deck: the open ends
 *  and the strip lights (not modelled) are what light it there. */
const SMOKE_UNDER = 0.3;
/**
 * A street lantern directly over a puff at 0.8 m, before albedo — 11.2 m
 * under the 12.0 m lens. The painted pool's centre adds about 0.6
 * linear to the road (world.ts lightPoolTexture, 0.74 alpha of a near-
 * white, additive), and 0.75 of 0xdfeaff is that: smoke under a column
 * is as bright as the road under it.
 */
const SMOKE_LAMP = 0.75;
/** The tail lamps at full brake, before the 1.2 m falloff: 0.5 braking,
 *  0.16 on the idle lens (0.55 of 1.7), both at night. */
const SMOKE_TAIL = 0.5;
/** The dipped beams' candela, per π, times this: it follows the live
 *  intensities, so a flash or daylight dimming reaches the smoke too.
 *  0.25 of the old round pair's 144 cd; the cookie-shaped pair is
 *  2 x LOW_BEAM.candela and puts most of that into a band a few degrees
 *  deep, which the smoke's round cone cannot see, so the smoke is lit
 *  as it was graded: the same 0.25 of 144 at the same night. */
const SMOKE_HEAD = (0.25 * 144) / (2 * LOW_BEAM.candela);
/** How much of the car's own speed the air it drags along gives a new
 *  puff, along the road: the wake that stretches a plume out behind a
 *  car instead of stopping it dead where it was born. */
const SMOKE_WAKE = 0.4;
/** A light breeze, m/s, that settled smoke drifts off on. */
const SMOKE_WIND = { x: -0.7, z: 0 };

/**
 * How far inside the road's edge the barrier stands, and how much of
 * the road outside the racing surface reads as shoulder.
 *
 * These two were 1.1 and 1.35, typed in different functions six hundred
 * lines apart, and they disagreed. The car is clamped at halfWidth −
 * WALL_INSET; the shoulder rumble started at halfWidth − 1.35 and
 * divided by a band of 0.8. So the reachable part of that band was
 * (halfWidth − 1.1) − (halfWidth − 1.35) = 0.25 m of 0.8, and the kerb
 * buzz was mathematically capped at 31% of its range on every metre of
 * every lap. Nobody had ever heard it at full strength because nobody
 * could.
 *
 * Derived from each other now, so the shoulder is the outer SHOULDER_M
 * of drivable road and running into the barrier is the far end of it.
 */
const WALL_INSET = 1.1;
const SHOULDER_M = 0.9;

/** Sand off the shoulder: how many grains, and how hard you have to be
 *  running wide before any of it comes up. */
const DUST_N = 180;
const DUST_SPEED = 9;
/** Pre-battle cinematic length in real seconds (shots at 1.8 / 3.6):
 *  the rival's close-up, the side-by-side two-shot at the line, and the
 *  pull up into the chase as the flag drops. */
const CINE_LEN = 14.0;
/** The rolling start: no race begins from a standstill, and the film's
 *  settle shot frames the car at the speed the flag is about to give it,
 *  so one name for both. */
const ROLLING_START = 14;
/** The rolling start, after the film: both cars roll at ROLLING_START while three
 *  horns sound, and the flag drops once the third has finished. Before the third
 *  horn a throttle is a false start: the horns begin again, after a pause. */
const HORN_FIRST_S = 0.6;
const HORN_GAP_S = 0.9;
const HORN_LEN_S = 0.45;
const FALSE_START_PAUSE_S = 1.2;
const FALSE_START_THROTTLE = 0.15;
/** How fast an aim offset carried across a film hand-off decays, per
 *  second. */
const HANDOFF_LOOK_RATE = 6;

/** Where each shot ends, seconds into the film. Named rather than
 *  spelled out at every branch, because the boundaries appear in four
 *  places — the camera, the rival's formation, the test and the export
 *  — and four hand-written 2.4s drift apart the first time one moves.
 *
 *  The film is six seconds longer than it was, and the six went into
 *  new shots rather than into slower versions of the old ones. Stretching
 *  a 1.8 s orbit to 4 s does not make a longer film, it makes a slow one:
 *  what a longer cut needs is more to look at.
 *
 *    CHALLENGE  you, behind, putting three high beams into their boot
 *    ANSWER     the rival takes it — seen from in front of them, so the
 *               beams are coming at the lens and the reply is their car
 *               closing on you rather than a caption saying so
 *    ORBIT      round their machine, the shot that says who you drew
 *    FLANK      a low tracking pass down YOUR car, the reverse angle the
 *               film never had — it showed you the rival twice and your
 *               own machine only in a wide two-shot
 *    TWO-SHOT   both of them abreast at speed, names on the bars
 *    CHASE      the fall into the driving camera as the flag drops */
const CINE_CHALLENGE_END = 2.4;
const CINE_ANSWER_END = 4.6;
const CINE_ORBIT_END = 7.0;
const CINE_FLANK_END = 9.6;
const CINE_TWOSHOT_END = 12.0;

/** The challenge shot: how long the film holds behind the rival while
 *  the high beams go in. Ends when the third hit has faded. */
const CINE_FLASH_END = CINE_CHALLENGE_END;

/** When each of the three high-beam hits lands, seconds into the film.
 *
 *  Evenly spaced but not metronomic — 0.62 between the first two and
 *  0.58 between the last two, so the pattern accelerates fractionally.
 *  Three identical intervals read as a warning light; three that close
 *  up read as somebody leaning on the stalk. */
const CINE_FLASH_AT = [0.5, 1.12, 1.7];

/** How far ahead the rival runs during the challenge shot, metres. Far
 *  enough that the beams have somewhere to travel and the tail lights
 *  are a separate thing from the car, close enough to fill the frame. */
const CINE_FLASH_GAP = 15;

/** The shape of one high-beam hit, in seconds: up, held, back down.
 *
 *  The hold is what makes it read as ONE deliberate hit rather than a
 *  blink — a flash with no plateau is a glitch, a flash that sits there
 *  for a sixth of a second is somebody's hand on the stalk. */
const CINE_FLASH_RISE = 0.04;
const CINE_FLASH_HOLD = 0.15;
const CINE_FLASH_FALL = 0.19;

/**
 * How far into a high beam the film is at time `t`, 0 (dipped) to 1
 * (full main beam).
 *
 * A FUNCTION OF FILM TIME, not an animation. The first version drove
 * each hit with its own requestAnimationFrame chain, which works while
 * the film is playing and fails everywhere else: a chain outlives a
 * skip and lands a flash over the green flag, it cannot be reproduced
 * frame by frame, and it is invisible to any tool that poses the film
 * rather than watching it — the export would have rendered fourteen
 * seconds of a car that never flashed. Asking the film's own clock what
 * the lamps should be doing removes all three at once.
 */
function cineFlashBoost(t: number): number {
  let best = 0;
  for (const at of CINE_FLASH_AT) {
    const e = t - at;
    if (e < 0 || e > CINE_FLASH_RISE + CINE_FLASH_HOLD + CINE_FLASH_FALL) continue;
    const k =
      e < CINE_FLASH_RISE
        ? e / CINE_FLASH_RISE
        : e < CINE_FLASH_RISE + CINE_FLASH_HOLD
          ? 1
          : 1 - (e - CINE_FLASH_RISE - CINE_FLASH_HOLD) / CINE_FLASH_FALL;
    if (k > best) best = k;
  }
  return best;
}
/** Fallback normaliser for speed-driven camera effects, used only
 *  before a tune is applied. The live value follows the car's own
 *  governor (see topSpeedRef), so a 180 km/h hatch feels as fast at its
 *  limit as a 400 km/h flagship does at its. */
const PLAYER_TOP_SPEED = 92; // m/s ≈ 331 km/h
/** One shared empty list, so a lap with nobody else on the road does not
 *  allocate a new array sixty times a second for nothing. */
const EMPTY_MAP_OTHERS: ReadonlyArray<{ x: number; y: number; name: string }> = [];

const FLASH_RANGE = 60;

/**
 * The player's own headlight flash.
 *
 * A LEVEL READ OFF A CLOCK, the way the film's hits are — see
 * cineFlashBoost, whose comment explains why an animation that owns a
 * timer is the wrong shape for this. The player's flash was the version
 * that comment describes as replaced: a setInterval that captured
 * `this.headlight.intensity` as its baseline, toggled the lamp by
 * reading its own output, and wrote the baseline back when it finished.
 *
 * Measured, it did this at night with a dipped beam of 90:
 *
 *   one press                       peak 90  floor 0  settled 0
 *   two, 220 ms apart               peak  0  floor 0  settled 0
 *   the ritual: three, 180 ms apart peak 90  floor 0  settled 90
 *
 * Two separate faults in three lines. The lamps could be left OFF —
 * a second press captures its baseline while the first has the lamp
 * dark, and restores the dark — on the key you are required to press
 * three times in three seconds to start a race. And the brightest the
 * flash ever got was the dipped beam it started from, because it was
 * built as a blink DOWN: headlights going out, not a main beam going in.
 * A driver flashing you does not turn their lights off.
 *
 * So: up, not down. The same rise-hold-fall the film uses, because it is
 * the same gesture, and two pulses because that is what a hand on a
 * stalk actually does.
 */
// Snappier than the first cut: the lamp reaches full main beam in about
// 20 ms and lets go in 90 ms, so each pulse reads as one hit rather than a
// slow fade on the way out. The hold stays, so it still reads as deliberate.
const FLASH_RISE = 0.02;
const FLASH_HOLD = 0.09;
const FLASH_FALL = 0.09;
/** The second pulse of one press. */
const FLASH_PULSE_AT = [0, 0.19];
/** How far past the dipped beam a main beam reaches. Brightness alone
 *  reads as a lamp fault; the beam has to open and throw further with
 *  it, which is what the eye actually recognises as high beam. The
 *  opening is the main-beam cookie blending in over the dipped one's
 *  cut-off (lowbeam.ts) — on both lamps — not a wider cone, which would
 *  stretch the cut-off along with everything else. */
const FLASH_GAIN = 1.9;
const FLASH_REACH_GAIN = 0.55;
/** The haze cones' outward splay, rad, and how flat they are (y scale). */
const BEAM_SPLAY = 0.035;
const BEAM_FLAT = 0.45;

function playerFlashBoost(sinceS: number): number {
  let best = 0;
  for (const at of FLASH_PULSE_AT) {
    const e = sinceS - at;
    if (e < 0 || e > FLASH_RISE + FLASH_HOLD + FLASH_FALL) continue;
    const k =
      e < FLASH_RISE
        ? e / FLASH_RISE
        : e < FLASH_RISE + FLASH_HOLD
          ? 1
          : 1 - (e - FLASH_RISE - FLASH_HOLD) / FLASH_FALL;
    if (k > best) best = k;
  }
  return best;
}

export interface BattleHud {
  playerSp: number;
  rivalSp: number;
  rivalName: string;
  rivalArabic: string;
  rivalCrew: string;
  /** How long this race is, in km. */
  raceKm: number;
  /** How much of it is left. A finish line nobody can see is not a
   *  finish line — an SP fight that suddenly ends would read as a bug. */
  leftKm: number;
}

export interface HudData {
  /** Headlight flashes landed so far in the current challenge window (0-3). */
  flashCount: number;
  /** Main beam on — the blue tell-tale on the cluster. */
  highBeam: boolean;
  /** Which of the film's cards are up: 0 none, 1 the rival, 2 + you, 3 + VS.
   *  Zero outside the film. See cineStage(). */
  cineStage: number;
  speedKmh: number;
  areaName: string;
  areaArabic: string;
  /** The road, and its nickname where this stretch has one. The game is
   *  named after a road and never used to say which one you were on. */
  roadName: string;
  roadArabic: string;
  /** Where you are heading and how far. The road line and the district
   *  line both name places you have already arrived at; this is the only
   *  part of the plate that is a guide rather than a caption. */
  nextArea: string;
  nextArabic: string;
  nextInM: number;
  roadNick: string | null;
  roadNickArabic: string | null;
  /** The game clock, 0..24, and whether a race can be started right
   *  now. The window is the rule the whole night runs on, so the HUD
   *  has to be able to say it. */
  hour: number;
  racingOpen: boolean;
  rivalDist: number | null;
  /** True when there is a driver close enough to read — the prompt. */
  canSizeUp: boolean;
  canFlash: boolean;
  battle: BattleHud | null;
  defeated: number;
  total: number;
  /** Everything a map needs that changes from frame to frame. The road
   *  itself does not — it comes from engine.getRoadMap(), once. */
  map: {
    /** You, in 0..1 of the map's square box. */
    px: number;
    py: number;
    /** The rival, or -1 when there is not one. */
    rx: number;
    ry: number;
    /** Which way you are pointing, radians in map space. */
    facing: number;
    /** Metres from the start line. */
    s: number;
    /** Metres to the next petrol station, going forwards. */
    toPump: number;
    /** Other drivers online. Empty, and the same empty array every
     *  frame, when nobody else is on the road. */
    others: ReadonlyArray<{ x: number; y: number; name: string }>;
  } | null;
  /** Nearest online player within challenge range, if any. */
  nearestRemote: { id: number; name: string; dist: number } | null;
  /** Live PvP duel state, or null when not duelling. */
  duel: { you: number; them: number; gap: number; opponent: string } | null;
  /** The online run in front of the player right now — name, one line of
   *  what to do, and how far along it is. Null when every run is done.
   *  The HUD only shows it while there is somebody else out there. */
  run: {
    name: string;
    ar: string;
    hint: string;
    hintAr: string;
    /** "3 / 5", "4.2 / 10 km" — questLabel does the formatting. */
    label: string;
    frac: number;
  } | null;
  /** How deep the car is sitting in another car's wake, 0..1.
   *
   *  On the HUD because an invisible advantage is not a mechanic. The
   *  drag saving is real either way, but a driver who cannot see it has
   *  no reason to go looking for it, and finding it is the interesting
   *  part. */
  tow: number;
  /** Turbo boost 0..1, or null when no turbo is fitted. */
  boost: number | null;
  /** NOS charge 0..1, or null when no kit is fitted. */
  /** null when no NOS is fitted. `charge` is 1 full, 0 spent. */
  nos: { charge: number; firing: boolean; ready: boolean } | null;
  /** The tank: litres left, litres it holds, and whether the engine has
   *  already stopped for want of any. */
  fuel: { litres: number; capacity: number; dry: boolean };
  /** Set while the car is on a forecourt slow enough to fill up. */
  pump: { litres: number; capacity: number; costKd: number; filling: boolean } | null;
  /** Set while the car is in the painter's bay; `ready` once it has
   *  stopped there and nothing else has the wheel. */
  painter: { ready: boolean } | null;
  /** Live drift readout — non-null while sliding (and briefly after).
   *  `chain` is the link multiplier; `spinning` means it got away. */
  drift: {
    deg: number;
    score: number;
    active: boolean;
    chain: number;
    spinning: boolean;
    /** KD the last banked slide paid on the open road, or 0. */
    kd: number;
  } | null;
  /** Brake state the driver needs to see: locked wheels, ABS, fade. */
  brakes: { lock: number; fade: number; abs: boolean };
  /**
   * The rev counter, from the engine's own needle.
   *
   * The HUD used to work its own revs out of the speed with
   * `revFraction()`, which is the pure gearbox function and knows
   * nothing about the clutch: at a standing launch it read zero while
   * the engine was screaming at the torque peak. This is the SAME
   * fraction the torque curve integrated this frame, turned into rpm
   * against this car's own idle and redline, so a four-cylinder that
   * spins to 8,400 and a V8 that stops at 6,200 get different dials
   * rather than the same bar with different numbers on it.
   */
  tach: {
    rpm: number;
    idle: number;
    redline: number;
    /** 0..1 across the rev range — what the needle sweeps. */
    frac: number;
    /** 1-based, or 0 for neutral at a standstill. */
    gear: number;
    /** True inside the last of the range, where you should be shifting. */
    shift: boolean;
    /** How hard the engine is against its rev limiter, 0..1. Stays at
     *  zero for the whole life of an engine the box changes up early —
     *  which is most of them, and the point of EngineSpec.shiftAt. */
    limiter: number;
    /** Draw the race cluster: the whole scale red rather than a red
     *  segment at the end of it. EngineSpec.redCluster, carried through
     *  so the HUD does not have to import the engine table to find out
     *  what it is drawing. */
    redCluster: boolean;
    /** 0..1 through the aggressive top of the band, below the limiter.
     *  Zero for the whole life of an engine the box short-shifts. */
    bite: number;
  };
}

export interface DriverCard {
  name: string;
  arabicName?: string;
  crew: string;
  /** The crew's emblem. Null for the player when they fly no crew, and
   *  for the one rival crew that has no name to put on one. */
  crest?: TeamLogo | null;
  level: number;
  country: string;
  flag: string;
  color: number;
  /** Machine on the line. */
  car: string;
}

/**
 * Everything the game knows about a rival, for the player who wants to
 * know it BEFORE committing.
 *
 * All of this already existed on the challenge card — and the challenge
 * card only appears after you have already flashed. Sizing somebody up
 * is what the ritual is for: you pull alongside, you have a look, and
 * then you decide.
 */
export interface RivalDossier {
  name: string;
  arabicName: string;
  crew: string;
  /** The crew's emblem, or null for the one crew with no name. */
  crest: TeamLogo | null;
  area: string;
  country: string;
  flag: string;
  car: string;
  /** Overall length of the machine they bring, metres, when it is one
   *  the showroom also sells. */
  lengthM: number | null;
  topSpeedKmh: number;
  /** Where they sit on the roster, and how long the roster is. */
  order: number;
  total: number;
  beaten: boolean;
  taunt: string;
  color: number;
  accent: number;
  /** Metres up the road, signed: negative means they are behind you. */
  gap: number;
}

/** How close you have to be to read a driver: about fifteen car lengths.
 *  Close enough that you are plainly alongside, far enough that it is
 *  not a knife fight. */
const SIZE_UP_RANGE = 60;

/** One line of the post-race reward reel. */
export interface RewardLine {
  /** An icon NAME the UI draws (see race/Icons.tsx), never a glyph:
   *  an emoji here is artwork chosen by the operating system. */
  icon: string;
  title: string;
  sub: string;
}

/** Everything the results sequence needs, computed once when a race ends. */
export interface RaceResult {
  outcome: "win" | "loss";
  /** 1st or 2nd — the podium line at the top of the card. */
  position: 1 | 2;
  rival: DriverCard;
  /** KD staked by each side. */
  purse: number;
  /** Signed KD change (prize + purse, or the purse lost). */
  kd: number;
  balance: number;
  xpGain: number;
  /** Level bar before and after the XP is applied — drives the fill. */
  levelBefore: LevelInfo;
  levelAfter: LevelInfo;
  /** How the XP was earned, itemised. */
  xpBreakdown: Array<{ label: string; value: number }>;
  stats: {
    topSpeedKmh: number;
    durationMs: number;
    contacts: number;
    clean: boolean;
    /** Biggest SP gap held over the rival, 0..100. */
    maxLeadSp: number;
    distanceM: number;
  };
  career: { races: number; wins: number; streak: number; bestStreak: number };
  rewards: RewardLine[];
  champion: boolean;
  /** Who is waiting next, when the roster continues. */
  nextRival: { name: string; arabicName: string; crew: string } | null;
}

export interface EngineEvents {
  onHud(d: HudData): void;
  onMessage(title: string, sub?: string): void;
  onBump(): void;
  onDefeat(rival: RivalDef): void;
  onChampion(): void;
  /** Fired when a full lap is completed, with the lap time in ms. */
  /** cleanKd: KD paid for a lap with no contact and no spin, or 0. */
  onLap?(ms: number, cleanKd?: number): void;
  /** The needle has just arrived on the limiter. One event per arrival,
   *  not one per frame while it sits there — the shell answers this
   *  with a vibration, and a pad asked to rumble sixty times a second
   *  simply stops rumbling. */
  onLimiterHit?(): void;
  /** The pad's paint button, pressed in the painter's bay with the car
   *  stopped: the UI opens the picker. */
  onPaintRequest?(): void;
  /** The pad's size-up button. Fired unconditionally on the button edge,
   *  the same as the Tab key: the UI calls sizeUpRival() itself and it
   *  self-gates (range, battle, cinematic), so there is one place that
   *  decides who can be read rather than two that have to agree. */
  onSizeUpRequest?(): void;
  /** Fired the moment a battle begins — drives the VS splash. */
  onBattleStart?(rival: RivalDef): void;
  /** Three flashes landed: both cars revealed, race setup opens. */
  onChallenge?(
    player: DriverCard,
    rival: DriverCard,
    maxWager: number,
    /** The length this rival calls you out at — what the card opens on. */
    distanceId: string
  ): void;
  /** The rival's answer to the challenge. */
  onChallengeResult?(accepted: boolean, reason: string): void;
  /** A race ended — drives the full results sequence. */
  onResult?(r: RaceResult): void;
  /** Pre-battle cinematic begins/ends — drives the letterbox and the
   *  versus cards. `stake` is the KD each side has up (0 = pride only);
   *  `you` is the player's own card for the right side of the VS frame. */
  onCinematic?(active: boolean, rival: DriverCard, stake: number, you?: DriverCard): void;
  /** The controller's Start button — the UI opens its pause menu. */
  onPauseRequest?(): void;
  /** An online run just finished. Fired once, on the frame it crossed —
   *  the UI pays the reward and says so. */
  onRunDone?(q: Quest): void;
}

/**
 * What every car that is not the player carries so its shell can move
 * on springs: the player's own attitude state (attitude.ts), the slip
 * angle last frame for the lateral-g derivative, and how far this
 * particular car leans at the limit — from its silhouette and kit
 * through the same law the player's tune goes through (mods.ts
 * rollMaxFor). latAccel is kept so the driver in the seat leans on the
 * same g the body was just settled with, not on a second estimate.
 */
interface AiBody extends Attitude {
  prevBeta: number;
  rollMax: number;
  /** How far its nose may dive; undefined is the fleet's limit (diveMaxFor). */
  diveMax?: number;
  latAccel: number;
}
const newAiBody = (rollMax: number, diveMax?: number): AiBody => ({
  roll: 0, pitch: 0, rollVel: 0, pitchVel: 0, prevBeta: 0, rollMax, diveMax, latAccel: 0,
});

interface RemotePlayer {
  body: AiBody;
  name: string;
  mesh: THREE.Group;
  s: number;
  lat: number;
  snapS: number;
  snapLat: number;
  snapSpeed: number;
  snapAt: number;
  /** Smoothed visible steer for the remote car's driver rig. */
  steerVis: number;
  /**
   * Acceleration, differenced from consecutive snapshots.
   *
   * The wire carries a speed and a time. Two of those are an
   * acceleration, and it was being thrown away: a remote player braking
   * hard for the roundabout showed a driver sitting perfectly still.
   * This is the only longitudinal kinematics available for a car whose
   * inputs are on somebody else's machine, so it is worth taking.
   */
  accel: number;
  /** Smoothed brake pressure for the rig. */
  brakeVis: number;
  /** Seconds its brake lamps have left to stay lit. */
  lamp: number;
}

interface TrafficCar {
  /** A patrol car with its bar running. False on every civilian, and on
   *  the patrol cars that are simply driving somewhere. */
  onCall?: boolean;
  /**
   * Seconds of patience left in a pursuit; 0 on everything that is not
   * chasing anybody, which is every civilian and most patrol cars most
   * of the time. See src/game/police.ts for the law.
   */
  chase: number;
  /** The lane it was holding before it pulled out, to go back to. */
  homeLat: number;
  /** ...and the pace it was keeping. A patrol car that gives up has to
   *  slow down again: without this it broke off the chase and carried
   *  on down the road at 56 m/s for the rest of the session, which is
   *  not a car that lost interest, it is a car still racing. */
  homeSpeed: number;
  /** Whether its bar was already running before the chase, so a car
   *  that was out on a call goes back to being out on a call and a
   *  dark one goes back to dark. */
  homeOnCall: boolean;
  body: AiBody;
  mesh: THREE.Group;
  s: number;
  lat: number;
  speed: number;
  /** Smoothed visible steer for this car's driver. */
  steerVis: number;
  /**
   * What this car did to its own speed last frame, m/s^2.
   *
   * Traffic brakes — up to 6 m/s^2 when it closes on a slower car in
   * its own lane — and its driver was being solved with a hard-coded
   * zero for both brake and longitudinal g, so a civilian standing on
   * the pedal behind a bus sat bolt upright with their foot in the air.
   * The code that solves them complains, correctly, that "a body that
   * never answers the corner is the difference between a person driving
   * and a mannequin being carried along"; this is the same sentence
   * about the other axis.
   */
  accel: number;
  /** Smoothed brake pressure, so the fold does not snap on and off. */
  brakeVis: number;
  /** Seconds its brake lamps have left to stay lit. */
  lamp: number;
  /** Seconds of SIMULATED time since this car's rig was last solved.
   *  Sim time and not wall clock, deliberately: tests drive update(1/60)
   *  in tight loops where each frame takes milliseconds of wall time,
   *  and a wall-clock ease would run five to fifteen times slow there. */
  rigDt: number;
}

interface Rival {
  body: AiBody;
  def: RivalDef;
  mesh: THREE.Group;
  s: number;
  lat: number;
  targetLat: number;
  speed: number;
  sp: number;
  state: "cruise" | "battle" | "defeated";
  // What the rival's driver is seen doing: smoothed steer and pedal
  // work derived from the AI's own kinematics, fed to the same IK that
  // animates the player's driver.
  steerVis: number;
  throttleVis: number;
  brakeVis: number;
  /** On the brakes, and not merely off the gas (pedal.ts solvePace). */
  braking: boolean;
  /** The car they brought, as the showroom sells it: what it pulls. */
  tune: TuneEffects;
  /** Seconds its brake lamps have left to stay lit. */
  lamp: number;
}

/** Traffic drivers are solved inside this range — stalest first, so
 *  every in-range driver keeps updating; see solveTrafficDrivers. */
const TRAFFIC_DRIVER_RANGE = 120;
const TRAFFIC_DRIVERS_SOLVED = 6;
/** How far ahead an AI driver's steer looks: the heading change over
 *  this stretch of road is what their hands hold. */
const AI_STEER_LOOK_M = 30;
/**
 * Visible steer per radian of heading change over that stretch.
 *
 * An exaggeration, and deliberately one. A 165 m corner really takes
 * about a degree of steer on a 2.8 m wheelbase; at a degree you cannot
 * see the wheels move from the car behind, so the road term runs about
 * ten times life and the lane term (RIG.rival.steerPerLat) is scaled to
 * match it rather than to life.
 */
const AI_STEER_ROAD_GAIN = 2.2;

/**
 * How many civilians share the road.
 *
 * Raised from 30. Every one of them now carries a driver rig, and the
 * measurement that made this safe was that thirty of those cost no draw
 * calls at all once the steering spokes came off the lean build — so
 * the ceiling here is not the GPU, it is the O(n^2) scan below where
 * each car checks every other for the one ahead in its lane. At 46 that
 * is ~2,100 comparisons a frame against a CPU update budget measured at
 * 1 ms median, which is room to spare; at a few hundred cars it would
 * need a lane bucket instead of a nested loop.
 */
const TRAFFIC_COUNT = 46;

const TRAFFIC_COLORS = [0x8a96a3, 0x5d6770, 0xb0a890, 0x6e7f8d, 0x4a5560, 0x9c8f7a];

// Unsharp-mask crispening + film vignette + animated grain, in linear
// space before output.
/**
 * How fast the throttle must close for the exhaust to bang, in pedal
 * travel per second. Above BURBLE_LIFT_RATE in sound.ts, deliberately:
 * easing off burbles, snapping off bangs, and the two thresholds are
 * the only thing separating them.
 */
/** The jolt when the needle first arrives on the limiter. Same scale as
 *  a kerb strike (0.55) and a light contact (0.3), and deliberately
 *  under both: it is the engine talking, not the road. */
const LIMITER_HIT_SHAKE = 0.26;
/** The sustained buzz while it sits there, scaled by how hard. Small —
 *  a limiter you cannot drive through is a broken car, not a fast one. */
const LIMITER_BUZZ_SHAKE = 0.07;

/**
 * The top of the band, before the stop.
 *
 * The limiter already had a hit and a buzz. Nothing below it did
 * anything, so an engine held at nine tenths of its range — which is
 * where a high-revving car is DRIVEN — felt exactly like one cruising at
 * a third. All the aggression in this car arrived at the rev limiter,
 * which is the one place a driver is trying not to be.
 *
 * This is the ramp underneath it: a rising buzz from HIGH_REV_FROM up to
 * the stop, so the car is already leaning on you before the ECU starts
 * cutting.
 *
 * It needs no per-engine tuning, and that is the nice part. revFrac is a
 * fraction of THIS engine's own band, and EngineSpec.shiftAt decides how
 * far up its own band the gearbox will take it — so the Ghazi, which is
 * short-shifted at 0.84, never gets more than a rounding error of this,
 * while the Saqr, geared to sit on its limiter in every gear, gets all
 * of it in every gear. The engines that should scream, shake.
 */
const HIGH_REV_FROM = 0.82;
/** Peak sustained jolt at the top of the band. Deliberately under
 *  LIMITER_BUZZ_SHAKE's own ceiling — this is the engine working hard,
 *  not the ECU cutting fuel, and it has to leave the limiter somewhere
 *  louder to go. */
const HIGH_REV_SHAKE = 0.055;

/** Open-road drift pay: points per KD, and the most one slide pays. */
const DRIFT_KD_PER = 50;
const DRIFT_KD_MAX = 60;
/** KD for a full lap with no contact and no spin, outside a battle. */
const CLEAN_LAP_KD = 100;
/** Skid marks: how many quads the road remembers, and a mark's width (m). */
const SKID_QUADS = 900;
const SKID_WIDTH = 0.2;
const BACKFIRE_LIFT_RATE = 6;
/** One lift, one bang. Seconds. */
const BACKFIRE_LOCKOUT = 0.25;
/**
 * How much throttle has to be held through an upshift for the pipe to
 * light. A flat-out change cracks; easing up through the gears on a
 * cruise does not, and a box that banged on every shift would make the
 * car sound broken rather than fast.
 */
const BACKFIRE_SHIFT_THROTTLE = 0.55;
/**
 * The overrun crackle — the run of small pops on a trailing throttle,
 * which is the burble an aftermarket system is actually bought for.
 *
 * `MIN_POP` is what keeps the factory system quiet: stock is pop 1 and
 * every aftermarket one is 1.45 or above, so a car crackles exactly
 * when somebody has paid for it to. `MIN_REV` is the revs still needed
 * to be pushing unburnt charge down the pipe — crackling at idle speed
 * is a noise nothing is making. `GAP` is the spacing at pop 1, divided
 * by the system's own pop, so a titanium quad talks more than twice as
 * often as a cat-back rather than merely louder.
 */
const CRACKLE_MIN_POP = 1.35;
const CRACKLE_MIN_REV = 0.45;
const CRACKLE_GAP = 0.5;
/** A crackle against a bang: quieter, and a smaller flame with it. */
const CRACKLE_STRENGTH = 0.45;

// Final grade: unsharp crispen, vignette, luminance-weighted grain, then a
// hard black point. Order matters — the black point runs last so nothing
// downstream can lift the shadows back up.
/** Spin a car's wheels with road speed; fronts also take a steer angle. */
/**
 * Roll the wheels.
 *
 * The rate is the real one, omega = v / r against the tire's own radius
 * (car.userData.wheelR, which createCar records per car), but a wheel is not always doing v / r. Two cases matter and
 * both are things the player is deliberately causing:
 *
 *   `lock` — a wheel past the tire's limit under braking has stopped
 *   turning and is sliding. Everything else already said so — the smoke,
 *   the squeal, the stopping distance — and four wheels spinning happily
 *   through a locked stop was the one thing still giving it away.
 *
 *   `spin` — torque the driven axle could not put down. Only the REAR
 *   wheels get it: a burnout with all four spinning is a four-wheel-drive
 *   car, and none of these are.
 */
function spinWheels(
  car: THREE.Object3D,
  speed: number,
  dt: number,
  steer = 0,
  lock = 0,
  spin = 0
): void {
  const wheels = car.userData.wheels as THREE.Group[] | undefined;
  if (!wheels) return;
  // The radius THIS car's wheels actually have, recorded by createCar
  // after the silhouette's scale and its length fit. It used to be the
  // constant 0.36 — the radius in the car's own units, correct until
  // every car was fitted to its real length in metres, after which the
  // wheels were between 5.5% and 21.8% out and quietly skidding. There
  // is no fallback: every car comes from createCar, which records it,
  // and a car without one is a bug to surface rather than paper over.
  const R = car.userData.wheelR as number | undefined;
  if (!(R !== undefined && R > 0)) throw new Error("spinWheels: this car has no wheelR — it did not come from createCar");
  const rolling = speed * (1 - lock);
  // THE LAYOUT IS READ, NOT INFERRED.
  //
  // This used to take the car's geometry out of the array ORDER:
  // wheels[0].z minus wheels[2].z for the wheelbase, wheels[1].x minus
  // wheels[0].x for the track, and `i >= 2` for which ones drive. All
  // three are correct for four wheels in the order cars.ts happens to
  // build them, and all three are silently wrong for anything else — on
  // a three-wheeler the track comes out as half of itself and negative,
  // and one of the two driven wheels reads as a steering wheel.
  //
  // createCar states the plan instead, because it is the only thing that
  // knows what it built. The fallback keeps the old reading for any car
  // made before the plan existed rather than throwing at it.
  const sc = car.scale;
  const plan = car.userData.wheelPlan as
    | { front: number; wheelbase: number; track: number }
    | undefined;
  const frontCount = plan?.front ?? 2;
  const L = plan
    ? plan.wheelbase * sc.z
    : wheels.length >= 4
      ? (wheels[0].position.z - wheels[2].position.z) * sc.z
      : 0;
  const T = plan
    ? plan.track * sc.x
    : wheels.length >= 2
      ? (wheels[1].position.x - wheels[0].position.x) * sc.x
      : 0;
  const front = steerAngles(steer, L, T);
  for (let i = 0; i < wheels.length; i++) {
    const driven = i >= frontCount;
    const surface = rolling + (driven ? spin * 0.8 : 0);
    // This wheel's own radius where it differs. A car whose wheels are
    // not all one size — a delta trike runs small at the front and big
    // at the back — turns each at its own rate, or the small one skids
    // and the big one drags at the same road speed.
    //
    // A MULTIPLIER on wheelR rather than a radius of its own: wheelR is
    // already in world units and came from the car's length fit, so a
    // wheel that says nothing rolls exactly as it always did.
    const r = R * ((wheels[i].userData.rMul as number | undefined) ?? 1);
    wheels[i].rotation.x += (surface / r) * dt;
    // The blur fades in from about 80 km/h of wheel speed and is solid by
    // about 150: below that the spokes are readable, above it they are not.
    const blur = wheels[i].userData.blur as THREE.Mesh | undefined;
    if (blur) {
      const t = Math.min(1, Math.max(0, (Math.abs(surface) / r - 60) / 50));
      const k = t * t * (3 - 2 * t) * 0.6;
      const mat = blur.material as THREE.MeshBasicMaterial;
      mat.opacity = k;
      blur.visible = k > 0.01;
    }
    // Steering. With two wheels up front they take Ackermann's inner and
    // outer angles; with ONE on the centreline there is no inner or
    // outer, so it simply points where the car is going.
    if (frontCount === 1) {
      if (i === 0) wheels[i].rotation.y = (front.minusX + front.plusX) / 2;
    } else if (i === 0) wheels[i].rotation.y = front.minusX;
    else if (i === 1) wheels[i].rotation.y = front.plusX;
  }
}

/**
 * Pitch a car's active wing, if it has one (the attack kit). Mirrors
 * spinWheels: the part is found by the tag createCar leaves, and a car
 * without one is simply a car without one.
 */
function poseWing(car: THREE.Object3D, brake: number, speed: number, dt: number): void {
  const wing = car.userData.wing as THREE.Group | undefined;
  if (!wing) return;
  wing.rotation.x = solveWing({ angle: wing.rotation.x, brake, speed, dt });
}

/**
 * Length-wise gradient for the visible beam cone. A cone painted a flat
 * colour reads as a solid wedge of plastic; real light in dusty air is
 * brightest at the lamp and dissolves as it spreads.
 */
function beamGradientTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 8;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  // The cone is additive and double-sided, so the eye sums both walls —
  // and those walls converge at the apex, piling the accumulation into a
  // bright dome sitting on top of the car. So the shaft fades to nothing
  // at BOTH ends: out at the apex to kill that dome, and out at the far
  // end where the light should dissolve into the night.
  // v runs 0 at the wide far end to 1 at the apex. The profile is kept
  // deliberately FLAT between the end fades: from the chase camera you
  // look straight down the cone's axis, and any peak along its length
  // accumulates into a defined bright lens floating over the road. Even
  // haze reads as air; a shaped core reads as a solid object.
  const g = ctx.createLinearGradient(0, 128, 0, 0);
  g.addColorStop(0.0, "rgba(255,238,195,0)"); // far end, dissolved
  g.addColorStop(0.22, "rgba(255,242,205,0.5)");
  g.addColorStop(0.78, "rgba(255,244,210,0.55)");
  g.addColorStop(1.0, "rgba(255,244,210,0)"); // apex, hidden at the lamp
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 8, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Floating name banner above an online player's car.
 *
 * Players on a Kuwaiti server type their names in Arabic, and this drew
 * them in a bare `sans-serif` on a raw canvas — the exact failure
 * text.ts was written to prevent. Two things went wrong at once: the
 * generic face has no Arabic coverage, so the shaper fell back per
 * glyph and the letters came out unjoined; and a raw canvas is painted
 * once and uploaded to the GPU, so even after the real face loaded the
 * texture kept whatever it had. textTexture() repaints when the fonts
 * land, and the Arabic stack now carries the Latin face after it, so
 * one call covers a name in either script or a name in both.
 */
function makeNameTag(name: string): THREE.Sprite {
  const tex = textTexture(256, 64, (ctx) => {
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.beginPath();
    ctx.roundRect(8, 10, 240, 44, 12);
    ctx.fill();
    ctx.fillStyle = "#7ee8ff";
    ctx.font = `700 28px ${arabicUI()}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(name.slice(0, 16), 128, 33);
  });
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  sprite.scale.set(5, 1.25, 1);
  sprite.position.y = 3;
  return sprite;
}

/**
 * What each moment of the game looks like.
 *
 * Tints are normalised against their own luma before use, so a look
 * changes the COLOUR of the frame and not its exposure — otherwise
 * "cool for a battle" would also mean "darker for a battle", and the
 * player would read it as the sun going in.
 */
export type Situation = "cruise" | "challenge" | "battle" | "win" | "lose";

interface Look {
  tint: THREE.Vector3;
  sat: number;
  contrast: number;
}
const balance = (r: number, g: number, b: number): THREE.Vector3 => {
  const v = new THREE.Vector3(r, g, b);
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return v.multiplyScalar(1 / l);
};
const SITUATION_LOOKS: Record<Situation, Look> = {
  // The road at night, as graded. Everything else is a departure from
  // this and comes back to it.
  cruise: { tint: balance(1, 1, 1), sat: 1, contrast: 1 },
  // A rival has looked at you. Warmer and a touch harder — the sodium
  // comes up, the moment leans in.
  challenge: { tint: balance(1.05, 1.0, 0.95), sat: 1.06, contrast: 1.04 },
  // The fight. Cool and hard, with the colour pulled back: the street
  // stops being scenery and becomes the thing you are working against.
  // Measured, not guessed: at sat 0.88 with a stronger cast the frame's
  // chroma did not move at all, because a blue wash ADDS distance from
  // grey at the same rate the desaturation removed it. The cast is
  // gentler now and the drain deeper, so the street's sodium actually
  // recedes instead of merely turning blue.
  //
  // 0.74 -> 0.70 when the dipped beam became real light (lowbeam.ts).
  // The painted pool it replaced was the most saturated thing in the
  // night frame — warm yellow on blue tarmac — and the drain had been
  // getting most of its measured pull from it: tests/grade.mjs read a
  // battle at 0.946 of cruise's chroma with the pool and 0.965 without,
  // against a bar of 0.95. The cast is unchanged; the drain is a step
  // deeper so the street's own colour does the receding.
  battle: { tint: balance(0.96, 0.99, 1.07), sat: 0.7, contrast: 1.13 },
  // Won. Warm and open, the one moment in the game that is allowed to
  // look generous.
  //
  // The saturation went from 1.18 to 1.30 when the contrast curve
  // changed shape. These looks were tuned against a one-sided gamma
  // about a mid-grey pivot, which ran bright pixels past 1.0 and let the
  // knee compress them — and a compressed highlight has lost chroma, so
  // a warm cast had plenty of room to put some back. The S-curve lands
  // those pixels below 1.0 with their colour intact, so the same cast
  // adds less: measured, the win's lift over cruise fell from a clear
  // step to 2%. This is that step, restored against the new curve.
  win: { tint: balance(1.11, 1.02, 0.91), sat: 1.3, contrast: 0.99 },
  // Lost. The colour goes out of it. Not dark — drained, which is worse.
  lose: { tint: balance(0.98, 0.99, 1.02), sat: 0.5, contrast: 0.92 },
};

/** Whether a material glows: emissive, or an unlit bright surface. */
function emitsLight(mat: THREE.Material | THREE.Material[]): boolean {
  const ms = Array.isArray(mat) ? mat : [mat];
  return ms.some((x) => {
    const e = x as THREE.MeshStandardMaterial;
    if (e.emissive && e.emissiveIntensity > 0 && (e.emissive.r + e.emissive.g + e.emissive.b) > 0.05) return true;
    const b = x as THREE.MeshBasicMaterial;
    return b.isMeshBasicMaterial === true && b.color && (b.color.r + b.color.g + b.color.b) > 1.2;
  });
}

/** A car part is drawn while it covers at least this many pixels across. */
const LOD_MIN_PX = 1.5;
/** The layer a culled part is moved to — one no camera renders. */
const LOD_HIDDEN_LAYER = 7;
/** How often a car's part list is rebuilt, in frames. */
const LOD_REBUILD_FRAMES = 120;

/** How far the paint's reflection probe sees, m. */
const PROBE_FAR = 420;
/** The radius the sky dome is drawn at inside the probe: within
 *  PROBE_FAR with room for the probe riding 1.2 m above the car. */
const PROBE_SKY_RADIUS = 380;
/**
 * How much brighter the street-lamp lenses are in the paint's reflection
 * probe than on screen. Gloss is a small, bright reflection on a darker
 * field, and on this car the only small bright things the probe holds are
 * the lamps: at their on-screen 3.0 emissive a lens reflected off a gloss
 * clearcoat (F0 0.04) came out about 99 of 255, a dull streak, while the
 * baked environment's lamps sit at 11.5-13.2 for the same reason. Raising
 * only the lenses, only inside the probe, raises the streaks and not the
 * panel between them (envMapIntensity would lift both).
 *
 * 1.4, down from 3.5, the day the lenses themselves went 3.2 -> 8.0 so a
 * lamp head looked at directly blows out to real white (world.ts, the
 * lamp hum). The probe's product is what the paint sees, and 8.0 x 1.4
 * keeps it at the 11.2 the streaks were judged at — the heads got
 * brighter on screen, the paint's reflections of them did not move.
 */
const PROBE_LAMP_GAIN = 1.4;
// (The gain itself was left alone on purpose. The 99-of-255 streak above was read on a paint
// the instrument built at metalness 0.18, not the game's — see
// tools/shots/paint.mjs — and from the chase camera, whose deck and roof
// mirror sky rather than lamps: doubling this, on the real paint, moved
// nothing there, spec 182.5 -> 182.3. Re-judge it from
// paint.mjs's VIEW=flank, inside tests/grade.mjs's 1.4% clipping guard,
// which stood at 1.31%.)

/**
 * The paint's gain on the BAKED environment, before the finish's own
 * scale: createCar's 1.5. The live probe has its own 2.1, argued in
 * dressReflections; the bake keeps the number the material was built
 * with, which it had never actually been drawn at — see the note on
 * three's environmentIntensity there.
 */
const BAKED_PAINT_GAIN = 1.5;

export class GameEngine {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private track = new Track();
  private clock = new THREE.Clock();
  private raf = 0;
  private disposed = false;
  private paused = false;

  private keys = new Set<string>();
  /** On-screen (touch) controls, merged with the keyboard. */
  private touch = { throttle: 0, brake: 0, steer: 0, drift: false };
  // Gamepad: polled every frame, merged into the same input model as
  // keys/touch. Sticks steer, triggers drive, face buttons do the rest.
  private pad = { steer: 0, throttle: 0, brake: 0, drift: false, nos: false };
  private padButtons: boolean[] = [];
  private padSeen = false;
  /** RAF throttles hard on hidden/paused pages; a timer keeps the Start
   *  button responsive there. Edges are consumed per poll, so the two
   *  callers can never double-fire one press. */
  private padTimer: ReturnType<typeof setInterval> | null = null;
  private events: EngineEvents;

  // Player — spawns just past the start-line gantry
  private player = { s: 40, lat: LANES[1], speed: 0, sp: 100 };
  private playerMesh: THREE.Group;
  private carBody: THREE.Group;
  private headlight: THREE.SpotLight;
  /** The off-side lamp. No shadow map — one caster is plenty and two
   *  sources are what make the pair visibly diverge and cross. */
  private headlightR!: THREE.SpotLight;
  /**
   * What the lamps are bolted to.
   *
   * The lights, their targets and the visible cones all used to hang off
   * playerMesh, which is the ROAD frame — it sits on the track and looks
   * down the tangent. The car's own attitude lives on carBody: its yaw
   * (including how far the tail is out), its dive under braking, its
   * roll in a corner. So the beams pointed down the road no matter what
   * the car was doing. Sideways at forty degrees of drift, the lamps
   * still lit the lane ahead.
   *
   * This node carries carBody's rotation and nothing else, so everything
   * on it is bolted to the shell the way a headlamp is. It is a sibling
   * of carBody rather than a child of it because applyGarage() destroys
   * and rebuilds carBody on every car change, and anything parented to
   * it would go with it.
   */
  private lampRig!: THREE.Group;
  /**
   * The beam's shape, projected through both lamps (SpotLight.map — see
   * lowbeam.ts). One texture shared by the pair; its bytes are the
   * dipped and main-beam cookies blended by `beamBlend`, rewritten only
   * when that moves. Both bakes are redone when the bulb changes.
   */
  private beamCookie!: THREE.DataTexture;
  private cookieLow!: Uint8Array;
  private cookieMain!: Uint8Array;
  /** How much main beam is in the cookie now, 0..1 (-1 = not yet written). */
  private beamBlend = -1;
  /** Lamps the car actually has lit: 2, or 1 with one taken out. */
  private lampCount = 2;
  /** The lens's own loss: 1, or a smoked lens's share. */
  private lampLens = 1;
  /** The two image-based lights, baked once (env.ts). */
  private envNight: THREE.Texture | null = null;
  private envDay: THREE.Texture | null = null;
  /** The dawn/dusk dip on the baked environment (0.6..1) as the cars were
   *  last dressed with it — applyDaylight writes it to the scene, and
   *  dressReflections carries it onto the paint, which binds the bake
   *  explicitly and so no longer inherits it. */
  private envDip = 1;
  /** Adaptive front lighting: how far the lamps have swivelled into the
   *  corner, in target-metres of lateral offset. Damped, so it leans
   *  rather than twitches. */
  private lampSwivel = 0;
  /** The two visible cones, so they can be moved onto the car's lamps. */
  private beams: THREE.Mesh[] = [];
  /** Visible beam cones — flared with the lamps during the flash ritual. */
  private beamMat: THREE.MeshBasicMaterial | null = null;
  private beamBaseOpacity = 0.05;
  /** When the current flash started, in seconds of performance time.
   *  Negative infinity means the stalk has never been touched. */
  private flashStart = -Infinity;
  /** Main beam: whether the stalk is pushed, and how far in the beam is
   *  (eased, so a filament's second element and a projector's shutter
   *  both read as a switch rather than a teleport). */
  private highBeam = false;
  private highBeamK = 0;
  /** When the lamps were last struck, seconds of performance time — the
   *  start of a discharge lamp's warm-up (bulbs.ts, warmupOf). */
  private lampsStruck = performance.now() / 1000;
  /** The dipped beam, as the clock last set it. Every flash is measured
   *  from HERE rather than from whatever the lamp happened to be doing,
   *  which is the whole of the bug this replaced. */
  private lampRest: {
    spot: number; off: number; angle: number; reach: number;
    emissive: number; glow: number[];
  } = { spot: LOW_BEAM.candela, off: LOW_BEAM.candela, angle: 0.32, reach: 95, emissive: 0, glow: [] };
  // `spot` and `off` are the two lamps (equal: a car's lamps are a
  // pair). `angle` is no longer the lamps' cone — that is the cookie's
  // fixed envelope — but the beam's body as the smoke's round cone sees
  // it. These are the HALOGEN values. applyBulb() rewrites them from BULBS
  // whenever the garage changes, because every flash and every dip is
  // measured from here — a lamp that dips back to a beam the car no
  // longer has is the bug this field exists to prevent.
  /** The night-time values the daylight response scales down from. */
  private beamBaseOpacityNight = 0.05;
  private headlightBase = 1;
  private beamCamDir = new THREE.Vector3();
  private beamCarDir = new THREE.Vector3();
  // Live reflection probe: a low-res cube camera rides with the player so
  // streetlights, towers and neon actually sweep across the paint.
  private cubeRT!: THREE.WebGLCubeRenderTarget;
  private cubeCam!: THREE.CubeCamera;
  /** Every car in the scene — player, rival, traffic, other players — so
   *  one reflection policy dresses all of them. See dressReflections. */
  private carGroups = new Set<THREE.Object3D>();
  private cubeFrame = 0;
  /** The sky dome, found once — see renderProbeFace. */
  private probeDome: THREE.Object3D | null | undefined;
  private liveReflections = true;
  // Dynamic resolution: a continuous governor scales the internal render
  // resolution to hold frame rate; the tier sets the ceiling.
  //
  // The ratio is DERIVED now rather than assigned. It used to be written
  // in three places — the constructor, the quality tier and the auto
  // governor — and each of them owned it until the next one ran, so a
  // window resize silently reverted whatever the last one had decided.
  // resize() computes it from the three things that actually determine
  // it: the chosen resolution, the tier's ceiling, and the governor.
  private resolution: Resolution = "native";
  /** The quality tier's ceiling on NATIVE. An explicit resolution is not
   *  subject to it — see pixelRatioFor. */
  private tierRatioCap = 2;
  /** Ultra supersamples: render above the panel and let the downsample
   *  do the anti-aliasing. Multiplies the native ratio only. */
  private tierRatioBoost = 1;
  private renderScale = 1;
  private drsEnabled = true;
  private drsAt = 0;
  /** Biggest buffer the GL stack will allocate, either axis. */
  private maxBuffer = 4096;

  private traffic: TrafficCar[] = [];
  /** Every car on the road as the verge sees it, rebuilt in place each
   *  frame — one record per car, reused, so the solve allocates nothing. */
  private wakes: Wake[] = [];
  /** The wake the player is sitting in this frame — see slipstream.ts. */
  private tow: TowResult = NO_TOW;
  private rival: Rival | null = null;
  /** The player's glance at the rival: seconds left in the look, and
   *  seconds of road before the next one is allowed. */
  private glanceLeft = 0;
  private glanceRest = 0;
  private rivalIndex = 0;
  private inBattle = false;
  /** 0 cruising, 1 racing — the eased weight behind the race framing, so
   *  the camera walks in rather than cutting. */
  private raceFrame = 0;
  /** One critical-SP radio call per battle, not one per frame. */
  private spWarned = false;
  private locked = false; // input locked after defeat / championship

  // Challenge ritual: three headlight flashes inside a rolling window
  private flashCount = 0;
  private flashWindowUntil = 0;
  private challengePending = false;
  private challengeTimers: ReturnType<typeof setTimeout>[] = [];
  private challengePace = 0;
  private challengeAccepted = false;
  /** The rolling start in progress, or null. See stepRollingStart. */
  private rollingStart: { t: number; horns: number; next: number; hornOffAt: number | null } | null = null;
  /** KD staked on the current race (each side puts it up). */
  private wager = 0;
  /**
   * How long the current race is, as an id from distances.ts, and the
   * same in metres so the hot loop is not looking it up every frame.
   *
   * Set when the challenge is confirmed; the rival's own signature
   * distance is the default the card opens on.
   */
  private raceDistanceId = DEFAULT_DISTANCE;
  private raceDistanceM = distanceMetres(DEFAULT_DISTANCE);
  /** The sample race's fixed rival pace in m/s, or null for every other race. */
  private sampleRivalSpeed: number | null = null;
  /** Per-battle telemetry, reset at the green light, read at the finish. */
  private bstat = { startAt: 0, dist: 0, topSpeed: 0, contacts: 0, maxLead: 0, driftScore: 0 };

  /** Set when a film ends; cleared the first frame nothing is held. */
  private handbrakeStale = false;

  // Drift: the handbrake breaks the rear loose. driftYaw is how far the
  // body points past the direction of travel; the velocity heading is
  // dragged after it, which is what actually carries the car around.
  // The balance that holds it there — and the spin that ends one that got
  // away — live in drift.ts; this is the state it carries between frames.
  private ds: DriftState = newDriftState();
  private bs: BrakeState = newBrakeState();
  /** The driver's right foot: what a key or a phone button puts on the pedal. */
  private foot: Foot = newFoot();
  /** Last frame's brake solve, for the HUD, the squeal and the smoke. */
  private brakeOut: BrakeResult | null = null;

  /**
   * The weather, and what the road has made of it.
   *
   * Held rather than recomputed because wetness is a state with memory:
   * the road is still wet after the rain stops, and how wet depends on
   * how long it fell. See weather.ts.
   */
  private weather: WeatherState = newWeatherState();
  private wx: WeatherResult = {
    wetness: 0, gripMult: 1, fall: 0, changed: false, spellT: 0,
  };
  /** Whether it is raining. Set by the caller — a race, a setting, a
   *  forecast — and read by the model, which only knows what water does
   *  to a road once it is falling. */
  raining = false;
  /** 0..1 how hard, when it is. */
  rainIntensity: number = HANDLING.rainDefaultIntensity;

  /**
   * The weather setting, in the engine's terms.
   *
   * The names a player picks from and the numbers the model runs on are
   * different vocabularies, and the translation between them belongs in
   * one place rather than at every call site. A downpour reaches standing
   * water; a shower settles at a damp road that never becomes a wet one.
   */
  setWeather(mode: "clear" | "shower" | "downpour"): void {
    this.raining = mode !== "clear";
    this.rainIntensity = mode === "downpour" ? 1 : HANDLING.rainDefaultIntensity;
  }

  /** Is the car under something? No rain reaches the road there, so it
   *  neither soaks nor dries. The underpass is the one roofed stretch of
   *  the lap the car can be inside for any length of time. */
  private sheltered(s: number): boolean {
    return s >= LAP.tunnel.from && s < LAP.tunnel.to;
  }

  /**
   * The same span, for the ear: 0 under open sky, 1 under the deck.
   *
   * Water needs the boolean above — a drop either lands on the car or it
   * does not, and the portal is a real line. Sound does not work like
   * that. You hear a room closing in before the bumper is inside it and
   * you hear it let go after the tail is out, so this ramps across the
   * mouth instead of switching at it.
   *
   * The ramp is one deck height, and that is derived rather than chosen:
   * at h metres outside the mouth the edge of the deck subtends 45
   * degrees overhead, so half the upward hemisphere has already become
   * concrete — which is the point at which the reflections arriving from
   * above stop being a detail and start being the room. Reads the same
   * span as sheltered() and the same box the walls are lofted from, so
   * there is one tunnel.
   */
  private enclosure(s: number): number {
    const ramp = TUNNEL_BOX.height;
    const inFront = s - LAP.tunnel.from;
    const toEnd = LAP.tunnel.to - s;
    // Outside either mouth by more than the ramp, this is 0; inside by
    // more than the ramp, 1; and the two ends never fight because the
    // tunnel is far longer than two ramps.
    return THREE.MathUtils.clamp(Math.min(inFront, toEnd) / ramp + 0.5, 0, 1);
  }

  /**
   * Separate the sprung mass from the unsprung one.
   *
   * The shell rolls and dives; the hubs stay with the road and the
   * spring between them takes up the difference. src/game/suspension.ts
   * does the arithmetic — a closed-form inverse of the rotation the two
   * lines above write — and this hands it the geometry and applies what
   * comes back.
   *
   * The car group is scaled, and NON-UNIFORMLY: createCar sets
   * scale.set(scale * widthFix, scale, scale) to bring each silhouette
   * to its real width. A child's local position is scaled before it is
   * rotated, so the solve has to run on the scaled offsets and the
   * answer has to be divided back out again. Doing it in raw local units
   * would be right only for the cars whose widthFix happens to be 1.
   *
   * The rest height is captured the first time a wheel is seen, because
   * from the second frame onwards position.y is whatever this method
   * last wrote and no longer says where the wheel belongs.
   */
  private applySuspension(body: THREE.Object3D, roll: number, pitch: number): void {
    const wheels = body.userData.wheels as THREE.Group[] | undefined;
    if (!wheels?.length) return;
    const sc = body.scale;
    const poses = wheels.map((w) => {
      const ud = w.userData as { restY?: number };
      ud.restY ??= w.position.y;
      return { x: w.position.x * sc.x, z: w.position.z * sc.z, restY: ud.restY * sc.y };
    });
    const solved = solveSuspension({ roll, pitch, wheels: poses });
    for (let i = 0; i < wheels.length; i++) {
      wheels[i].position.y = solved[i].y / (sc.y || 1);
      // rotation.x is the wheel turning and rotation.y is the steering,
      // both written by spinWheels; camber is the third slot. The three
      // only stay independent because the wheel group's Euler order is
      // WHEEL_EULER_ORDER (suspension.ts) — under the default order the
      // spin would be applied about the body's axis and a steered or
      // cambered wheel would cone instead of turn.
      wheels[i].rotation.z = solved[i].camber;
    }
  }
  /**
   * How far an AI car's wheels are turned, as a fraction of road lock.
   *
   * ONE law for the traffic, the rival and every remote player, because
   * there were three and two of them were missing half the answer.
   * A car's wheels answer two things:
   *
   *   THE ROAD it is following. A car holding its lane through a bend
   *   still has lock on, and this road bends the whole way round the
   *   corniche. Only the traffic read this. Measured on the tightest
   *   corner on the lap (s=3060, radius 165 m), a civilian sat at 10.1
   *   degrees of lock and the rival — the car you spend a whole race
   *   looking at from a metre away — sat at 0.0, wheels dead ahead, its
   *   driver's hands at rest, all the way round.
   *
   *   THE LANE it is moving to. Only the rival and the remotes read
   *   this, and because it was the only thing they read it had been
   *   tuned to carry the whole animation on its own: a 3.5 m lane
   *   change peaked at 0.84 of lock, 25 degrees, for pulling out to
   *   overtake. See RIG.rival.steerPerLat for where 0.1 comes from now
   *   that the road term is doing the driving.
   *
   * Traffic holds its lane, so passing it wantLat === lat leaves its
   * look exactly as it was — the lane term is zero and the road term is
   * the expression it already had.
   *
   * VISIBLE steer. It drives spinWheels and the driver rig and nothing
   * else: no AI car's line, speed or physics is decided here.
   */
  private aiSteerWant(s: number, lat: number, wantLat: number): number {
    // The heading the tangent turns through over the next stretch, from
    // the one curvature law every car reads — the sign is that a
    // positive curvature turns the heading negative.
    const road = -this.curvatureAt(s) * AI_STEER_LOOK_M * AI_STEER_ROAD_GAIN;
    const lane = (wantLat - lat) * RIG.rival.steerPerLat;
    return THREE.MathUtils.clamp(road + lane, -1, 1);
  }

  /** The angle itself. An accessor rather than a field because the whole
   *  engine — camera, body pose, smoke, sound, the debug surface — reads
   *  and writes it, and the solver needs it in one object. */
  private get driftYaw(): number {
    return this.ds.angle;
  }
  private set driftYaw(v: number) {
    this.ds.angle = v;
  }
  /** The current car's governed speed in m/s — what the camera, FOV and
   *  rumble normalise against. */
  private get topSpeedRef(): number {
    return Math.max(20, (this.tune?.topSpeedKmh ?? PLAYER_TOP_SPEED * KMH) / KMH);
  }

  /** m/s² of engine torque the driven tires could NOT transmit this
   *  frame — the launch-burnout signal for wheels, smoke and power-over. */
  private wheelspin = 0;
  /** Style points for the current, still-unbanked slide. */
  private get driftRun(): number {
    return this.ds.run;
  }
  private set driftRun(v: number) {
    this.ds.run = v;
  }
  /** Seconds the readout lingers after the slide ends. */
  private driftFlash = 0;
  /** A wall, a car or a spin since the start line: no clean-lap pay. */
  private lapDirty = false;
  /** KD the last banked slide paid on the open road; 0 once a new one starts. */
  private driftKd = 0;
  /** Rubber laid on the road by sliding tyres: a ring of quads, oldest
   *  overwritten first. */
  private skidMesh: THREE.Mesh | null = null;
  private skidPos: Float32Array | null = null;
  private skidHead = 0;
  private skidLast: Array<{ x: number; y: number; z: number; on: boolean }> = [];

  // Pre-battle rival cinematic: wall-clock start for the camera timeline,
  // world in slow motion underneath. Null when not playing.
  /** `hits` counts the beams whose CLICK has been played — the light
   *  itself is a function of the film's clock, see cineFlashBoost, so
   *  only the sound needs an edge to fire on. `lamps` is where the
   *  headlights rest, captured when the film starts and restored when
   *  it ends, so a skip mid-flash cannot drive into the race on main
   *  beam. */
  private cine: {
    start: number;
    r: Rival;
    hits: number;
    lamps: { spot: number; off: number; emissive: number; glow: number[]; beam: number };
  } | null = null;

  // Online cruise
  private remotes = new Map<number, RemotePlayer>();
  /** Live duel, mirrored from the hub referee for the HUD. */
  private duel: { you: number; them: number; gap: number; opponent: string } | null = null;

  // --- Runs: the online objectives. quests.ts is the design; this is
  // only the counting.
  private runs: QuestProgress = { ...EMPTY_PROGRESS };
  /** The last totals a completion was announced for. Kept so the check
   *  is `newlyDone(seen, now)` rather than a claimed flag — see the note
   *  on that function. */
  private runsSeen: QuestProgress = { ...EMPTY_PROGRESS };
  /**
   * Remote ids that have come within MET_M this session.
   *
   * Per session, not per save: a hub id is a connection, and a name is
   * whatever the player typed, so there is nothing here that could
   * honestly recognise the same stranger on two different nights. The
   * consequence is that meeting the same five people twice counts twice,
   * which makes the FIRST run slightly easier than it reads and no run
   * after it easier at all. That is the right way round for the trade.
   */
  private metThisSession = new Set<number>();
  /** True while another player is within TOGETHER_M. The drift bank
   *  reads it, and that happens earlier in the frame than the counting
   *  does, so it is a field rather than a local. */
  private besideRemote = false;
  /** Unsaved run progress, and when it was last written. Local storage
   *  is synchronous; this does not belong on every frame. */
  private runsDirty = false;
  private runsSavedAt = 0;

  // Lap timing (wall clock, credited back for pauses and film slow-mo)
  private lapStartAt = 0;
  private pausedAt = 0;
  private lapDistance = 0;

  private bumpCooldown = 0;
  private scrapeCooldown = 0;
  // Garage tuning (loaded once at engine start; edit in the menu garage)
  private tune: TuneEffects = computeEffects(loadGarage());
  private boost = 0; // turbo spool 0..1
  /** The engine's revs this frame, 0..1 of the rev range, as the torque
   *  curve reads them — clutch hold at the raw throttle, so every car's
   *  solved launch (accel.ts) is the launch it gets. */
  private revFrac = 0.12;
  /**
   * The revs the driver sees, hears and feels: revFrac with the clutch
   * hold spun up and down through the engine's inertia (revs.ts) instead
   * of following the key. The torque reads revFrac.
   */
  private revShown = 0.12;
  /** The engine's own revs, as the flywheel has them: they lag the throttle. */
  private flyRev = 0.12;
  private spin = newSpin();
  private jolt = newJolt();
  /** The gear the box is actually holding, with hysteresis — see the
   *  shift block in the physics step. */
  private gearHeld = 0;
  /** Seconds left in the current shift, and what it is crossing from. */
  private shiftT = 0;
  private shiftFrom = 0.12;
  private shiftUp = true;
  /** How hard the car is leaning on its rev limiter, 0..1. Solved with
   *  the revs and read by both the torque cut and the sound, so the two
   *  cannot disagree about whether the ECU is cutting. */
  private revLimited = 0;
  /** The suspension's memory: how much load has moved, and where it is.
   *  Read a frame after it is written, which is the physical order —
   *  springs take a couple of tenths to compress. */
  private readonly ls = newLoadState();
  private load: LoadResult = solveLoad(newLoadState(), { dt: 1, aLong: 0 });
  /** Litres in the tank. Loaded from the car's save, written back when
   *  the session ends and every time the pump runs. */
  private fuel = fuelOf(loadGarage());
  /** Litres burned this session — what the HUD's trip figure reports. */
  private fuelBurned = 0;
  /** True once the tank is dry: the throttle stops meaning anything
   *  until there is fuel in it again. */
  private outOfFuel = false;
  /** The forecourt the car is standing on, if any, and what filling up
   *  from here would cost. Null anywhere else. */
  private pumpState: HudData["pump"] = null;
  /** KD owed for fuel already pumped this visit but not yet charged.
   *  Billed in whole fils as it flows rather than in one lump, so
   *  driving off mid-fill costs exactly what went in. */
  private pumpOwed = 0;
  /** The painter's bay the car is standing in, if any. Null anywhere
   *  else — and `ready` only once it has stopped there. */
  private painterState: HudData["painter"] = null;
  private nosCharge = 1; // 0..1, drains while N is held
  private nosActive = false;
  /** So the kick/release one-shots fire on the edge, not every frame —
   *  the same latch `boostDumping` uses for the turbo's valve. */
  private nosWasActive = false;
  // Handling model: heading relative to the track tangent, smoothed
  // steering input, centrifugal slip in curves, weight-transfer pitch
  private heading = 0;
  private steerSmooth = 0;
  private slipVel = 0;
  /** The player's shell attitude. Public because it IS the Attitude the
   *  shared law writes (attitude.ts) and tests/body.mjs resets it. */
  pitch = 0;
  pitchVel = 0;
  /** Body roll, radians. Leans out of the corner. */
  roll = 0;
  rollVel = 0;
  /** Slip angle last frame, for the lateral-acceleration derivative. */
  private prevBeta = 0;
  private prevSpeed = 0;
  /** Lateral acceleration this frame, m/s^2 — exposed for the HUD and
   *  the tests that assert the body leans the right way. */
  private latAccel = 0;
  /** Longitudinal acceleration this frame, m/s^2 — the driver leans on
   *  this too. */
  private longAccel = 0;
  /** True while the turbo is venting, so the valve fires on the edge of
   *  a lift rather than on every frame of it. */
  private boostDumping = false;
  /** The lens the camera is at. Seeded on the first camera frame of the
   *  session (and on every cut) rather than initialised to a number:
   *  this was `= 62`, the chase lens before cc779f4a brought the chase to
   *  52, so every session opened ten degrees wide and eased in. */
  private fovCurrent = 52;
  /** The next camera frame is a CUT: seed the lens, the roll and the
   *  follow where they belong instead of easing to them. */
  private lensPending = true;
  /** Whether the follow's state describes the camera on screen. False
   *  after any frame the chase law did not run — the film, an in-car
   *  view, a cut — so any return to the chase is a seed, never an
   *  integration from a stale position with a stale velocity. */
  private followValid = false;
  /** The picture shape the lens is currently framed for. Equal to the
   *  camera's aspect except while a letterbox edge is being eased
   *  across (see resize). */
  private lensAspect = 16 / 9;
  private aspectEasing = false;
  /** An aim offset carried across a film hand-off and decayed away, so a
   *  skip in the last moments of the settle does not whip the view. */
  private handLook = new THREE.Vector3();
  /** Wall time of the frame, before the film's slow motion scales it: the
   *  camera's own eases run on this, because the film runs on wall time
   *  and a jolt should not linger 4.5x longer because the world slowed. */
  private wallDt = 0;

  // Rendering quality
  private world: WorldHandle;
  private composer: EffectComposer;
  /** The scene pass, which owns the multisampled buffer the scene is
   *  rendered into. Kept so the quality ladder can turn samples down
   *  without rebuilding the chain. */
  private scenePass!: SceneMsaaPass;
  private bloomPass: UnrealBloomPass;
  private grainPass: ShaderPass;
  private autoExp!: AutoExposure;
  private exposurePass!: ExposurePass;
  private fxaaPass: ShaderPass;
  private fpsEma = 60;
  /**
   * Frame pacing. The browser hands us requestAnimationFrame, which is
   * already v-sync locked and cannot be turned off from JS — there is no
   * web API for v-sync or for G-Sync/VRR. What we CAN do is choose how
   * often we accept a frame, which is the half of the problem that
   * actually matters here.
   */
  /**
   * What this device can actually do. Ceilings were hardcoded — an 8192
   * shadow map on Ultra, a 256 cube probe — which is simultaneously too
   * large for a GPU reporting a 4096 texture limit (the allocation fails
   * or is silently clamped) and too small for one that could serve four
   * times that. Read the limits and scale to them.
   */
  private caps = {
    maxTexture: 4096,
    maxCube: 4096,
    memoryGB: 4,
    cores: 4,
  };
  private refreshHz = 0;          // measured panel refresh, 0 until known
  private refreshSamples: number[] = [];
  private frameMinMs = 0;         // 0 = accept every frame the browser offers
  private lastFrameAt = 0;
  /** Recent frame deltas, for the pacing filter. */
  private pace: PaceState = newPaceState();
  private frameCap: "display" | "vrr" | number = "display";
  private qualityLocked = false; // user took manual control with G
  private startedAt = 0;
  /** Where the key light stands, relative to what it lights. Seeded with
   *  the night direction and re-read from the world on every hour change
   *  — see syncKeyDirection. It used to be a constant, which is how the
   *  clock came to have no say in which way a shadow pointed. */
  private moonDir = new THREE.Vector3(-300, 176, 200).normalize();
  private lightRight = new THREE.Vector3();
  private lightUp = new THREE.Vector3();

  // Drift tire smoke spawn accumulator (see updateEffects)
  private sparkFx!: ParticleSystem;
  private smokeFx!: ParticleSystem;
  /** Sand thrown up by a wheel running on the shoulder. */
  private dustFx!: ParticleSystem;
  private dustAcc = 0;
  private flameFx!: ParticleSystem;
  /** All four pools, for the reflection probe to hide in one loop. */
  private fxPools: ParticleSystem[] = [];
  /** Brake-rotor temperature, 0..1, per wheel — heat in, heat out. */
  private rotorHeat = 0;
  /** Throttle as it was on the previous simulation step, for measuring
   *  how fast the driver's foot came off. */
  private lastThrottleFx = 0;
  /**
   * How fast the throttle is closing, in pedal travel per SECOND.
   *
   * Measured ONCE per step and shared, so the flame at the exhaust tip,
   * the bang that goes with it and the decel burble are all answering
   * the same question about the same event. They used to ask it three
   * separate times against three per-frame thresholds, which is how the
   * burble could fire without the flame.
   */
  private liftRate = 0;
  /** Seconds until the exhaust may bang again. One lift is one bang:
   *  without this the detector fired on two consecutive frames as the
   *  pedal ramped through, and a 40 ms flick backfired twice at 60 fps. */
  private backfireLockout = 0;
  /** Set when an upshift commits under power, consumed by the exhaust a
   *  few thousand lines later in the same frame. */
  private shiftPop = false;
  /** Seconds until the next overrun crackle. Armed on entering a
   *  trailing throttle so the first one lands after the lift's own bang
   *  rather than on top of it. */
  private crackleIn = 0;
  private smokeAcc = 0;
  /** Every puff of tyre smoke ever spawned, counted: which tyre the next
   *  one comes off. It runs on across frames because a frame's own batch
   *  is seldom more than one puff, often none (see the spawn loop). A
   *  double counts exactly to 2^53, which at 90 a second is three million
   *  years of spinning. */
  private smokeSeq = 0;
  /** The light the smoke and the sand are drawn in, written once a frame
   *  by lightSmoke(). Both pools hold these uniform objects by reference. */
  private smokeLight = smokeLight();
  /** The GPU's largest point sprite, asked once at start. */
  private maxPointPx = 1024;
  /** The quality tier's say over smoke: the share of the spawn rate it
   *  pays for, and the largest a puff may grow, as a share of the
   *  buffer's height. See applySmokeBudget. */
  private smokeBudget = 1;
  private smokeCapFrac = 1;
  /** How much open sky is over the car, eased across the underpass
   *  mouths so the smoke does not change light in one frame. */
  private smokeSkyVis = 1;
  /** The car's forward axis, taken once a frame for both the spawn and
   *  the tail lamps' back. */
  private smokeFwd = new THREE.Vector3();
  /** The road's direction at the car, for the wake. */
  private smokeTan = new THREE.Vector3();
  private smokeTmp = new THREE.Vector3();
  private smokeTmp2 = new THREE.Vector3();
  private smokeTmpC = new THREE.Color();
  private smokeBuf = new THREE.Vector2();
  /** Every wheel's hub in the world, this frame. Four, grown if a car
   *  ever has more. */
  private smokeHubs: THREE.Vector3[] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  /** The nearest four street lamps: their index in world.streetLamps and
   *  their squared distance, nearest first. */
  private smokeLampI = new Int32Array(4);
  private smokeLampD = new Float64Array(4);
  /**
   * The street lamps that really light things. The lanterns' pools are
   * painted on the road (world.ts), so on their own they lit nothing: a
   * car parked in a pool read as moonlit on a lamp-lit road, a dark
   * shape on a brighter floor, which is what every night ik still
   * showed. These are real SpotLights, a fixed four, that stand in the
   * four lanterns nearest the player each frame (pickLamps).
   *
   * Always in the scene, never hidden: three bakes the light count into
   * every lit program, so showing or hiding one recompiles the world. A
   * light with nothing to do sits at intensity 0 instead.
   */
  /** Numbers the world build drew from the shared stream (rand.ts). */
  worldDraws = 0;
  private lampLights: THREE.SpotLight[] = [];
  /** The car's own warm rim light, kept so the clock can dim it by day. */
  private rimLight: THREE.PointLight | null = null;
  /** Which lamp (index into world.streetLamps) each light is standing
   *  in, or -1. A lamp keeps its light for as long as it stays among
   *  the nearest, so no light ever jumps between lamps while lit. */
  private lampSlot = new Int32Array([-1, -1, -1, -1]);
  /** How many of the four the tier pays for (2 on battery). */
  private lampLightCount = 4;
  /** Whether the tier pays for their shadows (ultra only). */
  private lampShadowTier = false;

  // Minimap
  /** Built on first use — see getRoadMap. */
  private roadMap: RoadMap | null = null;

  // Audio
  private sound: SoundEngine | null = null;
  private music: Music | null = null;
  /** The car radio. Steps through stations; the first is the music
   *  above, so the dash still does something with no network. */
  private radio: Radio | null = null;
  private voice = new VoiceBox();

  // Camera motion
  private shake = 0; // impact jolt energy, decays
  /** How far into the aggressive top of the rev band, 0..1. Drives the
   *  sustained buzz here and the pad rumble in the HUD. */
  private highRev = 0;
  private camBase = new THREE.Vector3(); // followed chase position, pre-shake
  private follow: Follow = { x: this.camBase, v: new THREE.Vector3(), prev: new THREE.Vector3(), r: new THREE.Vector3() };
  // Scratch for the chase rig, which runs several times a frame.
  private camTgt = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private camTgt2 = new THREE.Vector3();
  private camLook2 = new THREE.Vector3();
  private camR = new THREE.Vector3();
  private rigCar = new THREE.Vector3();
  private rigUp = new THREE.Vector3();
  private rigT = new THREE.Vector3();
  private rigSide = new THREE.Vector3();
  /** What the film was last looking at, and how far it had rolled the
   *  horizon in: what a hand-off hands over. */
  private cineLook = new THREE.Vector3();
  private cineRoll = 0;
  /** Film time of the last settle frame drawn; −1 until one has been. */
  private cineShownT = -1;
  private camRoll = 0;
  /** Which shot the player is watching from. */
  private view: CameraView = "chase";
  /** Where a car-mounted camera sits and what it aims at, both children
   *  of the shell so they inherit its yaw, its dive and its lean. */
  private camAnchor: THREE.Object3D | null = null;
  private camTarget: THREE.Object3D | null = null;
  /** Scratch, like v1..v4 — allocating a quaternion a frame is how a
   *  driving game acquires a stutter it cannot find. */
  private q1 = new THREE.Quaternion();
  private curvature = 0; // signed, from the handling model
  private streaks!: THREE.LineSegments;
  private streakData: Array<{ s: number; lat: number; y: number; len: number }> = [];

  // scratch
  private v1 = new THREE.Vector3();
  private v2 = new THREE.Vector3();
  private v3 = new THREE.Vector3();
  private v4 = new THREE.Vector3();
  /** Scratch for curvatureAt, its own so it can be called from inside
   *  any block that already has v1..v4 in flight. */
  private cv1 = new THREE.Vector3();
  private cv2 = new THREE.Vector3();

  constructor(canvas: HTMLCanvasElement, events: EngineEvents, opts?: { startS?: number }) {
    this.events = events;
    if (opts?.startS !== undefined && Number.isFinite(opts.startS)) {
      this.player.s = Math.max(0, opts.startS);
    }
    // The runs carry over from every previous night. `runsSeen` starts
    // equal to them so a run finished last week is not announced and
    // paid again the moment the engine boots.
    this.runs = loadProgress();
    this.runsSeen = { ...this.runs };
    // Ask for the discrete GPU by name.
    //
    // Without this hint the browser picks the "default" adapter, and on
    // a hybrid laptop — an NVIDIA card alongside the CPU's integrated
    // graphics, which is most gaming laptops — default frequently means
    // the integrated one. The game then runs on the weaker GPU while
    // the NVIDIA card idles, and nothing in the game can tell you that
    // is happening. It is the single largest performance lever
    // available to a browser game and it costs one property.
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    // What this GPU can actually take, before a single car is built.
    //
    // The full-length flank graphics want a 4096-wide canvas to meet the
    // texel floor over a 5.7 m run. WebGL2 only GUARANTEES 2048, and a
    // device that stops there cannot upload 4096 at all — so the decal
    // ceiling is told the truth once, here, and those textures come out
    // at the old size on hardware that needs them to rather than failing
    // to upload. Read from the renderer rather than sniffed from the
    // user agent, because the only authority on a GPU's limits is the GPU.
    setMaxDecalPx(this.renderer.capabilities.maxTextureSize);
    {
      const gl = this.renderer.getContext();
      const nav = navigator as Navigator & { deviceMemory?: number };
      // Asked before the first setSize, because it is the ceiling on it.
      // A colour target and a depth buffer at the requested size have to
      // fit, and past this they simply fail to allocate: the picture
      // goes black and nothing says why — on exactly the wide, high
      // resolution setups most likely to reach it.
      this.maxBuffer = Math.max(
        2048,
        (gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number) || 4096
      );
      // The largest point sprite this GPU draws. Never asked before, and a
      // sprite past it is silently clamped: a puff the camera is close to
      // stops growing on screen while its fades think it is still
      // growing. The smoke clamps to it itself (setPointLimits), exactly
      // as the hardware did — nothing new vanishes on a small limit.
      const ps = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array | null;
      this.maxPointPx = (ps && ps[1]) || 1024;
      this.caps = {
        maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
        maxCube: gl.getParameter(gl.MAX_CUBE_MAP_TEXTURE_SIZE) as number,
        // deviceMemory is coarse and absent on Safari/Firefox; 4 GB is the
        // conservative read, not an optimistic one.
        memoryGB: nav.deviceMemory ?? 4,
        cores: navigator.hardwareConcurrency || 4,
      };
    }
    // Native by default: on a 4K panel this renders 4K, not an upscaled
    // 1080p. Adaptive quality drops it if the GPU cannot hold up, and
    // the resolution setting overrides both — see setResolution.
    this.renderer.setPixelRatio(this.currentRatio());
    this.renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    // Colour management on, explicitly. It has defaulted to on since
    // three r152, but every material colour in this project is authored
    // as an sRGB hex and every canvas texture is tagged sRGB — the whole
    // build assumes the renderer converts those to linear before it
    // lights them and back on the way out. Leaving that to a library
    // default is leaving the accuracy of every colour in the game to a
    // default.
    THREE.ColorManagement.enabled = true;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    // Exposure is applied by ExposurePass, in the chain, so the renderer
    // itself stays neutral — otherwise the two would multiply.
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    // PCF, not PCFSoft: three 0.184 deprecated PCFSoftShadowMap and its
    // shadow map silently overwrites the type with PCFShadowMap on the
    // first render. Asking for soft and receiving hard is worse than
    // asking for what you get — this is the filter that actually runs.
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Far plane is matched to the fog, not to the track. FogExp2 at density
    // 0.0009 has hidden everything by ~2,550 m, so anything past that was
    // being rasterised for nothing. Clipping there costs no visible range
    // and buys back depth precision (near:far 5200:1 instead of 14000:1),
    // which also steadies the road markings against z-fighting.
    this.camera = new THREE.PerspectiveCamera(62, canvas.clientWidth / canvas.clientHeight, 0.6, 2600);

    this.buildEnvironment();
    this.world = buildWorld(this.scene, this.track);
    // The stream's length is the city's fingerprint: tests/world.mjs
    // holds it to a recorded baseline (rand.ts).
    this.worldDraws = worldDraws();
    this.world.setPixelRatio(this.renderer.getPixelRatio());
    // After buildWorld, not before: the map marks the landmarks at the
    // distances the world actually placed them at, and until the world
    // exists there are none to mark.
    this.getRoadMap();

    // Moonlight shadows: a compact ortho frustum that the loop keeps
    // centred on the player, so nearby cars, rails, and poles all throw
    // long moon shadows across the asphalt.
    const moon = this.world.moonLight;
    moon.castShadow = true;
    moon.shadow.mapSize.setScalar(this.budget(4096));
    moon.shadow.camera.left = -90;
    moon.shadow.camera.right = 90;
    moon.shadow.camera.top = 90;
    moon.shadow.camera.bottom = -90;
    // The light sits MOON_DIST along its own axis from whatever it is
    // aimed at, so the casters inside a 180 m box are all within about
    // half that box's diagonal of the middle, plus the tallest thing
    // standing in it. near/far bracket exactly that and nothing else.
    //
    // It used to be 50..1000 against a scene that measured 56 m deep:
    // 5.9% of the depth range in use, which is four bits of precision
    // thrown away for nothing. Depth precision is what a shadow bias is
    // paid out of, and a bias is what detaches a shadow from the foot of
    // the thing casting it.
    // +/- 250 rather than +/- 180: the tower masts stand 427 m up, which
    // puts them 187 m nearer the light than the middle of the box, and a
    // clipped caster throws nothing at all. Their own shadows land 875 m
    // away and will never be seen — but "nothing is clipped" is an
    // invariant worth being able to state plainly, and a test that fails
    // on something harmless is a test somebody eventually deletes. The
    // margin costs a little precision and buys a rule with no asterisk.
    moon.shadow.camera.near = GameEngine.MOON_DIST - 250;
    moon.shadow.camera.far = GameEngine.MOON_DIST + 250;
    // Acne vs peter-panning: lean on normalBias (surface-slope aware)
    // rather than a large constant depth bias. Both are smaller than
    // they were, because the tightened range above pays for them.
    moon.shadow.bias = -0.00008;
    moon.shadow.normalBias = 0.025;
    // Softness. In three 0.184 the PCF path is a five-tap Vogel disk
    // rotated per pixel by interleaved gradient noise, and `radius`
    // scales it in texels — so this is a real penumbra control and not
    // the no-op it was in the versions this code was first written
    // against. At 4.4 cm per texel, 3.5 texels is about 15 cm of
    // gradient: soft enough to read as a night shadow, tight enough that
    // a car still has a recognisable outline on the asphalt.
    moon.shadow.radius = MOON_SHADOW_RADIUS;
    this.scene.add(moon.target);
    this.syncKeyDirection();

    // Bloom makes the night work: lamps, taillights, cat-eyes and the
    // tower spheres all halo. Auto-disabled on weak machines (see loop).
    //
    // MULTISAMPLING.
    //
    // This buffer used to be single-sampled, with a note saying an MSAA
    // composer target "silently breaks the shadow-map pass on some GL
    // stacks (shadows vanish entirely)" and that FXAA would cover the
    // edges instead. FXAA does not cover them, and that is measurable:
    // tools/shots/edges.mjs walks the long geometry silhouettes in a
    // frame and asks how many pixels each one takes to cross from one
    // side to the other. With FXAA the answer got NARROWER, not wider —
    // 1.63 px against 1.88 without it — because FXAA blends ALONG an
    // edge and cannot widen its cross-section. It has no sub-pixel
    // coverage to work from, because nothing ever computed any.
    //
    // MSAA computes it. Four samples per pixel on the geometry pass is
    // the only thing in this chain that can put a genuinely
    // partially-covered pixel on a gantry leg or a lamp post, which is
    // what this scene is full of and what FXAA is worst at.
    //
    // The shadow warning is respected rather than dismissed: it is
    // TESTED. tests/shadows.mjs measures the car's own shadow by
    // difference and fails if it disappears, and it is green with this
    // on. If a GL stack somewhere still cannot do both, the tier below
    // drops back to no samples and FXAA alone.
    const drawing = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    //
    // The samples live on a target of the scene pass's own (scenepass.ts),
    // not on the composer's: EffectComposer clones its first target for
    // the second and draws the scene into whichever is the read buffer,
    // so a multisampled composer target gave the scene four samples on
    // one frame and the tier's number on the next, and made every
    // full-screen pass after it pay for a 4x buffer.
    const msaaTarget = new THREE.WebGLRenderTarget(drawing.x, drawing.y, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    this.scenePass = new SceneMsaaPass(this.scene, this.camera, msaaTarget);
    this.composer = new EffectComposer(
      this.renderer,
      new THREE.WebGLRenderTarget(drawing.x, drawing.y, {
        type: THREE.HalfFloatType,
        depthBuffer: false,
      })
    );
    this.composer.addPass(this.scenePass);
    // Exposure sits here on purpose: after the scene, before bloom and
    // tone mapping. It is the only point in the chain where the numbers
    // are still scene-referred light rather than picture, and putting it
    // ahead of the bloom means the bloom thresholds against exposed
    // light the way a real camera's would.
    this.autoExp = new AutoExposure();
    this.exposurePass = new ExposurePass(this.autoExp);
    this.composer.addPass(this.exposurePass);
    // Comfort-tuned: enough halo to sell the sodium lamps, tight enough
    // that bright edges never smear across dark areas and tire the eye.
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(canvas.clientWidth, canvas.clientHeight),
      BLOOM.strength,
      0.4,
      BLOOM.threshold
    );
    // Bloom is what a lens does with light it cannot hold, so only the
    // EXCESS over the threshold glows, eased in through a soft knee.
    // Three's stock bright-pass passes a pixel's whole value once its
    // luminance crosses 0.85, which at the stills' pinned exposure was
    // every lit window, sign face and whitened plate: the lock still's
    // light bar sat in a white slab of its own halo.
    //
    // Measured on the geometric mean of luminance and the max channel,
    // and capped. The max channel alone (the lighting commit) let a red
    // tail lens bloom at all — its luminance is a fifth of its red — but
    // as hard as a white lamp of the same red, which was the big red
    // halo round every braking tail; and an uncapped excess let a few
    // pixels of clearcoat glint at 500 halo like a whole headlamp, which
    // was the star on each wheel arch. flare.ts (BLOOM) has the numbers:
    // a braking tail core 2.60 -> 1.48 at the stills' exposure, a head
    // core 3.62 -> 3.62, a 500 glint 499 -> 5.
    {
      const hp = this.bloomPass.materialHighPassFilter;
      hp.uniforms.smoothWidth.value = BLOOM.knee;
      // Ours, on the pass's own uniform object, so the pass's threshold
      // setter and anything that swaps the shader for an A/B still work.
      hp.uniforms.bloomLumaWeight = { value: BLOOM.lumaWeight };
      hp.uniforms.bloomCap = { value: BLOOM.cap };
      hp.fragmentShader = BRIGHT_PASS_FRAG;
      hp.needsUpdate = true;
      // And at one size of halo whatever the resolution. The blur's
      // kernel is in texels of a chain that starts at half the buffer,
      // so at 4K every halo came out half as wide, on screen, as the
      // 1080p game's. Run the chain at a 1080-line base at most; above
      // that, the halos are the ones the game was tuned with (and the
      // pass is four times cheaper at 4K).
      const bp = this.bloomPass;
      const setSize = bp.setSize.bind(bp);
      bp.setSize = (w: number, h: number) => {
        const k = Math.min(1, 1080 / Math.max(1, h));
        setSize(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
      };
    }
    this.composer.addPass(this.bloomPass);
    // OutputPass (tone map + sRGB encode) must run BEFORE the grade.
    // Grading scene-referred HDR meant the final clamp(0,1) clipped every
    // emissive above 1 — lamps, taillights and beacons lost their ACES
    // shoulder and the black point was operating in the wrong space.
    this.composer.addPass(new OutputPass());
    this.grainPass = new ShaderPass(GradeShader);
    this.composer.addPass(this.grainPass);
    this.fxaaPass = new ShaderPass(FXAAShader);
    this.composer.addPass(this.fxaaPass);
    this.updateFxaaResolution();
    // Off from the first frame. The scene buffer above has four samples,
    // and a ShaderPass is born enabled, so the default tier — the one
    // every player who never opens Settings is on — was running FXAA on
    // top of MSAA: the exact stack applyQualityTier measured as SOFTER
    // than either alone. The tiers already knew the rule; construction
    // did not follow it.
    this.fxaaPass.enabled = false;

    // Sparks: white-hot at birth, ember by death, and they skitter along
    // the asphalt instead of sinking through it.
    // Sparks are additive, and sixty of them overlap in the same square
    // of screen during a scrape — so each one's brightness is not what
    // reaches the eye, the SUM is. At full opacity with a near-white
    // core the pile saturated: 210 pixels pinned to pure white on a
    // single wall hit, before bloom had its turn on them. A spark is the
    // brightest thing in a night frame and should read that way, but a
    // white hole with no shape in it is not a shower of sparks.
    // Held down so a lone spark still punches and a shower stacks into
    // hot amber instead of flat paper white.
    //
    // Metered since: a full-severity scrape run twice, once with the
    // sparks drawn and once with them hidden, moves about ten pixels of
    // a 129,600-pixel frame across the clipping point. They are not
    // blowing the picture out.
    //
    // MEASURED AGAIN, at the chase camera the game is actually played
    // from (tools/shots/sparks.mjs, 900x520, pinned exposure, one
    // severity-1 scrape). Two things this comment used to claim are not
    // true, and the numbers are here rather than in a commit message:
    //
    //   at birth   121 px lit, 0.026% of the frame, peak +77 of 255
    //   at 0.18 s  178 px lit, 0.038% of the frame, peak +33
    //   clipped    0 px, at either age
    //
    // So the white-out that 0.4 was set against does not happen any
    // more — nothing pins, at any age, and the shower is a thirtieth of
    // a percent of the picture. And the bloom threshold does NOT sit
    // below them: it was 0.85 then, the sparks never reached it, and
    // disabling the bloom pass entirely changed what a shower puts on
    // screen by -1% — which is noise. Sparks bloom not at all.
    //
    // Measured once more after the lighting commit moved the bloom to an
    // excess-only pass with its knee at 0.5 (same instrument, 0.18 s):
    // 280 px lit, peak +41, and the old pass, the new one and no bloom at
    // all within 5 px and 1 level of each other. Still no bloom in them,
    // and further from it now: the bright pass weights by luminance, and
    // by that measure their core (0xffd08a) counts at 0.83 of its max
    // channel. One spark at birth is 0.34 of it, far under the knee.
    //
    // Toned down since, on request and where the light is made: a warmer
    // core, a little less opacity and a little less size, 24% less at
    // any one pixel and 36% less from the shower in all; and a lower
    // throw, so none climbs past 0.56 m. SPARK in flare.ts has every
    // number and tests/flare.mjs holds them; npm run check:sparks is the
    // instrument for the picture.
    this.sparkFx = new ParticleSystem(140, {
      map: radialSprite(0.35, 1.4),
      colorA: SPARK.colorA, // hot, with more headroom left above it
      colorB: SPARK.colorB,
      blending: THREE.AdditiveBlending,
      grow: 0.5, // sparks shrink as they cool
      opacity: SPARK.opacity,
      fadeIn: 0.02,
    });
    this.scene.add(this.sparkFx.points);

    // Tire smoke: each puff expands, turns and thins on its own clock,
    // and is lit by what is around it — see vfx.ts, the smoke path.
    //
    // A billow, not a disc: one shared atlas for the smoke and the sand.
    const puff = billowAtlas();
    // The albedo ramps from near-white to a paler grey, not to the old
    // charcoal 0x3c4148: a puff thinning out is less smoke, not darker
    // smoke, and ramping to charcoal made every old puff read as soot.
    // Grows to three times its birth size (the old 2.2 was a pixel
    // figure); turns a little, now that the sprite has a shape to turn;
    // and comes in fast, because Beer-Lambert thins it from there.
    this.smokeFx = new ParticleSystem(SMOKE_N, {
      map: puff,
      colorA: 0xe4e6ea,
      colorB: 0xd2d5da,
      grow: 3.0,
      spin: 0.12,
      fadeIn: 0.06,
      // Gone within a metre of the lens, whole from 3.5 m, measured to
      // the puff's near surface: the chase camera is about 6 m from the
      // rear wheels (6.9 m back and 3 m up at 30 m/s), so a new puff is
      // whole and one the car has left behind dissolves as it arrives.
      // 0.35 m of ground fade: about half a new puff's radius.
      smoke: { light: this.smokeLight, tau: SMOKE_TAU, nearFade: [1.0, 3.5], groundSoft: 0.35 },
    });
    this.scene.add(this.smokeFx.points);

    /**
     * Sand off the shoulder.
     *
     * This road has a hard edge at halfWidthAt - WALL_INSET and beyond
     * it is scenery. Until now, running wide did exactly two things:
     * nothing, and then hitting an invisible barrier. The only part of
     * the game that knew the outer edge of the road was different from
     * the middle was a kerb buzz on the sound bus - which was capped at
     * 31% of its range by a constant that disagreed with the wall, so
     * even that had never been heard at full strength.
     *
     * So put the desert on the desert road. Warm and pale rather than
     * the tyre smoke's grey, because this is ground up off the shoulder
     * and not burnt off a tyre - and it SETTLES rather than rising,
     * which is the whole difference between sand and smoke.
     */
    this.dustFx = new ParticleSystem(DUST_N, {
      map: puff,
      colorA: 0xc9ad84,
      // Paler with age, not browner: settling grit is thinner, and the
      // old 0x6b5b45 turned the tail of every plume into mud.
      colorB: 0xb89f7c,
      grow: 2.6,
      spin: 0.08,
      fadeIn: 0.08,
      // Lit exactly as the smoke is — the same light bag, written once.
      // A tighter ground fade: sand hugs the road it came off.
      smoke: { light: this.smokeLight, tau: DUST_TAU, nearFade: [0.8, 2.5], groundSoft: 0.12 },
    });
    this.scene.add(this.dustFx.points);
    // Drawn after every other transparency in the scene: the lamp cones
    // (world.ts, renderOrder 2) and everything the car carries. three.js
    // would otherwise order these pools by a bounding sphere computed
    // once, from dead slots parked at -99999 — so where the smoke fell
    // against the cones, the pools and the beams was arbitrary. Trailing
    // behind the car, smoke is almost always in front of those from the
    // game's cameras, and it is what veils them. Sparks and flame stay
    // at 0.
    this.smokeFx.points.renderOrder = 3;
    this.dustFx.points.renderOrder = 3;
    // The tier's budget, now there is a buffer to measure the cap against.
    this.applySmokeBudget();

    // Exhaust: backfire on lift, and the nitrous flame while it is open.
    this.flameFx = new ParticleSystem(90, {
      map: radialSprite(0.25, 1.2),
      colorA: 0xffd9a0,
      colorB: 0xff2a00,
      blending: THREE.AdditiveBlending,
      grow: 2.2,
      opacity: 0.9,
      fadeIn: 0.05,
    });
    this.scene.add(this.flameFx.points);
    this.fxPools = [this.sparkFx, this.smokeFx, this.dustFx, this.flameFx];

    // Wind streaks — motion lines that fade in past ~220 km/h
    {
      const N = 40;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
      this.streaks = new THREE.LineSegments(
        geo,
        new THREE.LineBasicMaterial({
          color: 0xcfe8ff,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      this.streaks.frustumCulled = false;
      this.scene.add(this.streaks);
      for (let i = 0; i < N; i++) this.streakData.push(this.newStreak(this.player.s));
    }

    // Player car — Kuwait flag colours: white body, green stripe
    this.carBody = this.trackCar(createCar({
      body: this.tune.paint,
      accent: this.tune.accent ?? 0x007a3d,
        stripes: this.tune.stripes,
      style: this.tune.bodyStyle,
      underglow: this.tune.glow ?? undefined,
      spoiler: this.tune.spoiler,
      goldRims: this.tune.goldRims,
      rims: this.tune.rims,
      livery: this.tune.livery,
      trike: this.tune.trike,
      whole: this.tune.whole,
      wholePackWheels: this.tune.wholePackWheels,
      face: this.tune.face,
        tyreSticker: this.tune.tyreSticker,
      engineCover: this.tune.engineCover ?? undefined,
      carbon: this.tune.carbon,
      raceKit: this.tune.raceKit,
        kit: this.tune.kit,
        headlamps: this.tune.headlamps,
        tint: this.tune.tint,
        tintFilm: this.tune.tintFilm,
        finish: this.tune.finish,
        trimGloss: this.tune.trimGloss,
      stickers: this.tune.stickers,
      fullStripe: this.tune.fullStripe,
      stickerNumber: this.stickerNumber(),
      name: this.tune.carName,
      nameAr: this.tune.carNameAr,
      lengthM: this.tune.lengthM,
        widthMul: this.tune.widthMul,
      crew: this.tune.crew ?? undefined,
      exhaust: this.tune.exhaust,
    }));
    this.carBody.userData.onWholeCar = () => this.refitToCar();
    this.playerMesh = new THREE.Group();
    this.playerMesh.add(this.carBody);
    // The contact blob must stay flat on the road — carBody pitches and
    // rolls with weight transfer, which would tilt it into the asphalt
    const contact = this.carBody.userData.contact as THREE.Object3D | undefined;
    // ...carrying the shell's scale with it. The contact plane is sized
    // in the car's LOCAL units — the shell's own extents, before the
    // length fit scales the group onto its published metres — so a plane
    // lifted out of that group and parented to the unscaled playerMesh
    // is the wrong size by exactly the fit. A rival keeps theirs inside
    // the group and has always been right; the player's was 8-12% too
    // big, on the one car the camera is always looking at.
    if (contact) {
      contact.scale.copy(this.carBody.scale);
      this.playerMesh.add(contact);
    }
    this.scene.add(this.playerMesh);

    this.lampRig = new THREE.Group();
    this.playerMesh.add(this.lampRig);

    // The dipped beam: two lamps, each a SpotLight whose cone is only an
    // envelope (LOW_BEAM.envelope, +-38 deg) and whose shape is the
    // cookie it projects — a flat cut-off at the aim, the kerb-side step,
    // the hot zone just under the line and a foreground held down
    // (lowbeam.ts). The bulb decides colour, brightness and throw;
    // halogen's multipliers are all 1.
    //
    // The pair used to be 90 and 54 cd of round cone aimed 2.9 % down
    // (the axis met the road at 23 m), and a painted additive pool two to
    // six metres off the bumper did all of the visible work: a warm blob
    // in front of the car that stopped short of the first lane arrow.
    // The lamps themselves added 0-1 of 255 to the road beyond 8 m. Lamps
    // on minus lamps off now, chase view at 02:30, Salmiya straight:
    //
    //   m ahead              8    10    15    20    25    30    40    50
    //   2.5 m right (kerb)  4.6   7.1   8.0  13.6  16.7  11.4  10.8   5.2
    //   centre               -     -   14.6  22.7  21.4   9.7   7.5   2.8
    //   2.5 m left          1.6   3.5   3.8   9.0   9.9   8.0   3.9   1.2
    //
    // A tongue of lit lane from about 10 m to past 40, longest on the
    // kerb side; nothing above the cut-off, so the car ahead is lit to
    // its bumper, not in its mirrors; and the road right under the nose
    // all but dark, as the bumper keeps it. 1500 cd each: at 2000 a
    // camera standing in the beam's body (ik4k's traffic, before it was
    // restaged) had the polished wheel paths throw it back into the lens
    // and a sixth of the frame pinned. Seen from behind, the road needs
    // its back-scatter to show any of it — LOW_BEAM.retro, which
    // world.ts patches into the asphalt for these two lamps only.
    // tests/lowbeam.mjs reads the beam on an ECE aiming screen and on
    // the road.
    const bulb = BULBS[this.tune.bulb];
    this.cookieLow = bakeCookie(this.tune.bulb, "low");
    this.cookieMain = bakeCookie(this.tune.bulb, "main");
    this.beamCookie = new THREE.DataTexture(
      new Uint8Array(this.cookieLow),
      LOW_BEAM.cookie.w,
      LOW_BEAM.cookie.h,
      THREE.RGBAFormat
    );
    // Linear data, sampled and multiplied straight into the light's
    // colour; no mips (a cut-off seen at grazing angles is exactly what a
    // mip chain would blur away).
    this.beamCookie.colorSpace = THREE.NoColorSpace;
    this.beamCookie.minFilter = THREE.LinearFilter;
    this.beamCookie.magFilter = THREE.LinearFilter;
    this.beamCookie.generateMipmaps = false;
    this.beamCookie.needsUpdate = true;
    this.beamBlend = 0;
    this.headlight = new THREE.SpotLight(
      bulbColor(this.tune.bulb),
      LOW_BEAM.candela * bulb.intensity,
      95 * bulb.reach,
      LOW_BEAM.envelope,
      LOW_BEAM.penumbra,
      LOW_BEAM.decay
    );
    this.headlight.map = this.beamCookie;
    this.headlightBase = LOW_BEAM.candela * bulb.intensity;
    // Aimed at the cut-off: lowbeam.ts's 1.2 % down from the lamp. The
    // source height and this together put the line on the road about
    // 55 m out; fitLampsToCar() moves both onto the car's own lamps.
    this.headlight.target.position.set(0, lampTargetY(0.66), LOW_BEAM.aimAt);
    // Your own headlights throw real moving shadows off traffic and rails
    this.headlight.castShadow = true;
    this.headlight.shadow.mapSize.set(1024, 1024);
    this.headlight.shadow.camera.near = 0.3; // see fitLampsToCar
    // (shadow far is the light's distance, 95 m x the bulb's reach; its
    // fov is the envelope's, which is also the cookie's frame)
    this.headlight.shadow.bias = -0.002;
    this.headlight.shadow.normalBias = 0.03;
    // Soft by a texel and a half more than the default 1: the map covers
    // the low beam's whole 76 degrees, so a texel is wide on the road and
    // a one-texel filter left rail and post shadows as visible stairs.
    this.headlight.shadow.radius = 1.75;

    // Rim light riding behind the roofline — the body edge reads against
    // dark asphalt instead of dissolving into it.
    //
    // WARM, at 3.0. It was a cool 0x86a9ff at 4.5, and from the chase
    // camera it is effectively the key light on the car the player
    // watches — on top of a moon, a fill, a sky and a sky reflection that
    // are all blue. Measured at 2:30 at the exposure players get, every
    // paint in the booth read blue: mudbrick (a brown, 30 deg) at 262 deg,
    // sand (a beige, 54 deg) at 195, maroon purple, and silver at
    // saturation 0.60 against 0.07 on its swatch.
    //
    // The strength is a trade, measured both ways. Warm white carries
    // 2.25x the luminance of that blue at the same number, so it clips
    // sooner; the car in test:levels' frame, old rim -> warm at k:
    //
    //   k        city clip   coast clip   sand hue   mudbrick hue   navy dead
    //   old 4.5    4.6%        0.5%         195         262           49%
    //   2.0         -           -           134         318           55%
    //   3.0        11.3%       1.3%         107         331           53%
    //   4.5        25.4%       1.8%          -           -             -
    //   6.75       29.3%      13.7%          68         357           37%
    //
    // 3.0 is where the clip is still modest and the warm paints get most
    // of their colour back. It costs navy a little — a blue paint lit by
    // a blue rim was the one thing the old light did well — and the
    // stronger settings that would give that back blow a third of a pale
    // car's tail out. It is the one light in the night rig that is the
    // car's own, so none of this moves the night the rest was graded in.
    const rim = new THREE.PointLight(0xfff4e6, 3.0, 13, 1.8);
    rim.name = "rim";
    rim.position.set(0, 2.6, -4.4);
    this.playerMesh.add(rim);
    this.rimLight = rim;

    // The street lamps' own light, four of them, positioned every frame
    // by pickLamps. 0xe8f0ff is the painted pool's centre colour, so the
    // car and the road under it agree. A 1.13 rad cone with a half
    // penumbra covers the pool's bright core (about 9 m along by 5 m
    // across) from 12 m up and dies out across its skirt; decay 2 and a
    // 40 m reach are a lantern's, not a stage light's.
    for (let i = 0; i < 4; i++) {
      const l = new THREE.SpotLight(0xe8f0ff, 0, 40, 1.13, 0.5, 2);
      l.name = "street";
      l.castShadow = false;
      l.shadow.mapSize.set(1024, 1024);
      l.shadow.camera.near = 4;
      l.shadow.camera.far = 40;
      l.shadow.bias = -0.0005;
      l.shadow.normalBias = 0.02;
      l.shadow.radius = 1.75; // as the headlight's: a 1-texel filter stair-steps
      this.scene.add(l, l.target);
      this.lampLights.push(l);
    }

    // The live paint probe. HalfFloat so HDR lamp emissives survive into
    // the clearcoat as real hot streaks — with an LDR fallback where float
    // render targets don't exist. No mip chain: physical materials read
    // the cube through a PMREM conversion, which filters for itself.
    const floatOk =
      this.renderer.extensions.has("EXT_color_buffer_float") ||
      this.renderer.extensions.has("EXT_color_buffer_half_float");
    // 256, not 128 — and this is the size the DEFAULT tier ships, because
    // Auto never goes through applyQualityTier's explicit-tier path where
    // High asks for 256. So every player who never opened Settings had
    // the paint mirroring a 128-face cube while the instrument that
    // tuned the paint (tools/shots/paint.mjs) measured at High.
    //
    // Measured with that instrument once it was made to fill the probe
    // and pin the night (it had been reading a black cube in a Kuwaiti
    // morning — see its own comments). Gloss on #c1272d under the lamps,
    // one session, 128 repeated at both ends to bracket the drift:
    //
    //   probe   dead    body   spec   ratio   highlight
    //   128     0.7%    22.3   107.7    4.8     10.7%
    //   256     0%      28.3   141.1    5.0      9.5%
    //   512     0%      28.4   137.5    4.8      8.6%
    //   128     0.3%    21.3    93.5    4.4      8.1%
    //
    // 256 makes the highlight 30-50% brighter than either 128 row while
    // the fraction of the body it covers does not grow — a brighter image
    // of a lamp, not a bigger smear of one, which is the whole distinction
    // paint.mjs exists to draw. It also takes the dead panels to zero: at
    // 128 the lamps between texels simply were not there to reflect. 512
    // is inside the drift of 256, which is why Ultra keeps it and nobody
    // else pays for it. Per-frame cost is unchanged in shape — one face a
    // frame — and tests/framepacing.mjs holds the draw calls flat.
    //
    // Two things later found under this table. The tool built the paint
    // at metalness 0.18, not the game's (a string where paintMetalness
    // wants a number — fixed in paint.mjs), so these rows describe a
    // different paint. And 512 sitting inside the drift was not noise: at
    // the old gloss clearcoat roughness, 0.06, the shader asks for mip
    // 7.69, a 207-texel face, so nothing above 256 could reach the
    // lacquer. Gloss is 0.045 now, with the floor following the probe
    // (PAINT_UNIFORMS in cars.ts), and Ultra's 512 is what renders it.
    this.cubeRT = new THREE.WebGLCubeRenderTarget(this.budget(256, "cube"), {
      generateMipmaps: false,
      minFilter: THREE.LinearFilter,
      type: floatOk ? THREE.HalfFloatType : THREE.UnsignedByteType,
    });
    this.cubeCam = new THREE.CubeCamera(0.5, PROBE_FAR, this.cubeRT);
    this.scene.add(this.cubeCam);
    this.applyLiveReflections();
    // The other lamp of the pair: the same beam, the same cookie. It
    // casts no shadow (one shadow map from the lamps is the budget), and
    // three projects a map through a light without one all the same.
    this.headlightR = new THREE.SpotLight(
      bulbColor(this.tune.bulb),
      LOW_BEAM.candela * bulb.intensity,
      95 * bulb.reach,
      LOW_BEAM.envelope,
      LOW_BEAM.penumbra,
      LOW_BEAM.decay
    );
    this.headlightR.map = this.beamCookie;
    // The cookie's frustum starts here; nothing of the car is this close
    // in front of a lamp's lens.
    this.headlightR.shadow.camera.near = 0.3;
    this.headlightR.target.position.set(0, lampTargetY(0.66), LOW_BEAM.aimAt);
    this.lampRig.add(
      this.headlight,
      this.headlight.target,
      this.headlightR,
      this.headlightR.target
    );

    // Visible beam cones: the lit air in front of each lamp. (The light
    // on the road is the lamps' own now, shaped by the cookie — there is
    // no painted pool any more.)
    {
      const beamGeo = new THREE.ConeGeometry(1.5, 13, 14, 1, true);
      beamGeo.rotateX(-Math.PI / 2); // apex toward the car, opening forward
      // ...with the apex at the origin, so each cone hangs off its lamp
      // and splays and dips about the lens rather than about its middle.
      beamGeo.translate(0, 0, 6.5);
      const beamMat = new THREE.MeshBasicMaterial({
        map: beamGradientTexture(),
        color: 0xfff3cf,
        transparent: true,
        opacity: 0.05, // barely-there haze; the lamps light the road
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      });
      // Lit air, not a lampshade — the same fault and the same cure as the
      // street lamps' shafts (world.ts lampShaftMaterial). An additive,
      // double-sided cone sums its near and far walls at full strength
      // inside its silhouette and stops dead at it, so from anywhere but
      // behind the car (where updateBeamVisibility hides it) it drew as a
      // hard-edged sheet: the ik traffic still, staged in lane with the
      // camera ahead of the player, had the player's own beam as a brown
      // plane across two thirds of the frame. |N.V|^2 fades each wall
      // toward the silhouette, where a ray's path through lit haze goes to
      // nothing, and a near fade (1.5 to 6 m) takes out the wall a camera
      // is standing in. The opacity API is untouched, so the flash, the
      // high beam and the view fade keep driving it as before.
      beamMat.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader
          .replace("#include <common>", "#include <common>\nvarying vec3 vGrnBeamW;\nvarying vec3 vGrnBeamN;")
          .replace(
            "#include <project_vertex>",
            "#include <project_vertex>\nvGrnBeamW = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvGrnBeamN = normalize(mat3(modelMatrix) * normal);"
          );
        sh.fragmentShader = sh.fragmentShader
          .replace("#include <common>", "#include <common>\nvarying vec3 vGrnBeamW;\nvarying vec3 vGrnBeamN;")
          .replace(
            "#include <opaque_fragment>",
            "vec3 grnV = cameraPosition - vGrnBeamW; float grnD = max(length(grnV), 1e-4);\n" +
              "float grnF = abs(dot(normalize(vGrnBeamN), grnV / grnD));\n" +
              "diffuseColor.a *= grnF * grnF * smoothstep(1.5, 6.0, grnD);\n#include <opaque_fragment>"
          );
      };
      beamMat.customProgramCacheKey = () => "grn-beam-soft";
      this.beamMat = beamMat;
      this.beamBaseOpacity = beamMat.opacity;
      this.beamBaseOpacityNight = beamMat.opacity;
      this.beams = [];
      for (const sx of [-1, 1]) {
        const beam = new THREE.Mesh(beamGeo, beamMat);
        beam.position.set(sx * 0.66, 0.66, 2.3);
        // Splay each beam outward a touch so the pair diverges down the
        // road instead of running as two parallel tubes. +x is the car's
        // left, so outward is +sx — it was -sx, which crossed them.
        beam.rotation.y = sx * BEAM_SPLAY;
        // Flattened into a wedge and dipped so its top edge runs along
        // the cut-off: lit haze under a dipped beam has the beam's flat
        // top, not a round tube's.
        beam.scale.y = BEAM_FLAT;
        beam.rotation.x = Math.atan(LOW_BEAM.aimDrop) + (1.5 / 13) * BEAM_FLAT;
        this.lampRig.add(beam);
        this.beams.push(beam);
      }
    }

    this.fitLampsToCar();

    this.spawnTraffic(TRAFFIC_COUNT);

    this.rivalIndex = this.loadProgress();
    this.spawnRival();

    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
  }

  /**
   * A car whose body is a finished model says where its eyes and its lamps are in the model's own
   * file, which can land after the race has begun. Until then a mounted view had nothing to hang
   * on, and stayed behind the car for the rest of the race.
   */
  private refitToCar(): void {
    this.buildViewRig();
    this.fitLampsToCar();
  }

  /**
   * Put the lights where this car's lamps actually are.
   *
   * Every silhouette carries its lamps somewhere different — the wedge's
   * are a light bar low across the nose, the coupe's are pop-ups on top
   * of it — and cars.ts records the positions it built them at. A beam
   * that starts somewhere other than the lamp it is supposed to come out
   * of is most of what makes headlights look painted on, and the old rig
   * started every beam from a fixed point 1.1 m up, which is roof height
   * on all fourteen of them.
   *
   * Called again after every garage change, because the shell those
   * positions came from is rebuilt from scratch each time.
   */
  private fitLampsToCar(): void {
    const raw = (this.carBody?.userData.lampPositions as THREE.Vector3[]) ?? [];
    // cars.ts records the lamps in the shell's own units, before the
    // length fit scales the group onto its published metres. The lamp
    // rig is a sibling of the body, not a child, so it does not inherit
    // that fit: on a car fitted up 10 % the sources sat 10 % inboard,
    // low and behind their own lenses. Scale them here.
    const k = this.carBody?.scale ?? new THREE.Vector3(1, 1, 1);
    const fit = (v: THREE.Vector3) => new THREE.Vector3(v.x * k.x, v.y * k.y, v.z * k.z);
    // Left-most and right-most, so a car with a light bar (which records
    // two) and one with pop-ups plus indicators (which records more)
    // both give the outer pair.
    const sorted = [...raw].sort((a, b) => a.x - b.x);
    const left = fit(sorted[0] ?? new THREE.Vector3(-0.66, 0.66, 1.9));
    const right = fit(sorted[sorted.length - 1] ?? new THREE.Vector3(0.66, 0.66, 1.9));
    // A car with a lamp taken out records one (tests/lamps.mjs), and a
    // single source must not be lit twice over: the second light goes
    // dark and the car runs on half the light, which is the mod.
    this.lampCount = right.x - left.x > 0.3 ? 2 : 1;
    // A smoked lens dims whatever bulb is behind it (bulbs.ts): cars.ts
    // takes the lens's glow most of the way down; the light through it
    // loses a quarter.
    this.lampLens = this.carBody?.userData.headlamps === "smoked" ? 0.75 : 1;
    // A hair proud of the lens so the source is not inside its own glass.
    const out = 0.06;
    this.headlight.position.set(left.x, left.y, left.z + out);
    this.headlightR.position.set(right.x, right.y, right.z + out);
    // Aimed parallel, straight down the car's axis, at the cut-off. The
    // old aim toed each lamp in to 0.35 of its offset; a real pair is set
    // parallel on the aiming screen and the cookie's own spread does the
    // overlapping.
    this.headlight.target.position.set(left.x + this.lampSwivel, lampTargetY(left.y), LOW_BEAM.aimAt);
    this.headlightR.target.position.set(right.x + this.lampSwivel, lampTargetY(right.y), LOW_BEAM.aimAt);
    if (this.beams.length === 2) {
      this.beams[0].position.set(left.x, left.y, left.z + 0.4);
      this.beams[1].position.set(right.x, right.y, right.z + 0.4);
      this.beams[0].rotation.y = Math.sign(left.x || -1) * BEAM_SPLAY;
      this.beams[1].rotation.y = Math.sign(right.x || 1) * BEAM_SPLAY;
      this.beams[1].visible = this.lampCount === 2;
    }
    // The shadow camera is also the cookie's frame, and three projects a
    // spot's map only INSIDE it: anything nearer than the near plane gets
    // the raw, unshaped light. At the old 1.2 m — set to clear the nose,
    // so the bumper would not shadow the road in front of it — the road
    // within a metre of the lens took all 2000 cd, and from a camera
    // facing the car it was a white blaze on the tarmac. The cookie keeps
    // that road all but dark anyway (LOW_BEAM.foreground, under 12 deg),
    // so the bumper's shadow lands where there is no light to take away:
    // 0.3 m, a lens's depth, for both lamps.
    this.headlight.shadow.camera.near = 0.3;
    this.headlight.shadow.camera.updateProjectionMatrix?.();
    this.headlightR.shadow.camera.near = 0.3;
    this.headlightR.shadow.camera.updateProjectionMatrix?.();
    this.applyLampOutput();
  }

  /**
   * Both lamps at the dipped beam the clock and the bulb set, through
   * the lens the car has fitted and with however many lamps it has.
   * Everything that sets the lamps' rest — the hour, the bulb, the
   * garage — comes through here, so a flash always comes home to it.
   */
  private applyLampOutput(): void {
    const dark = 1 - this.daylight;
    const each = this.headlightBase * this.lampLens * (0.25 + 0.75 * dark);
    this.lampRest.spot = each;
    this.lampRest.off = this.lampCount === 2 ? each : 0;
    this.headlight.intensity = this.lampRest.spot;
    this.headlightR.intensity = this.lampRest.off;
  }

  /** The night the paint reflects — see env.ts. Shared with the main
   *  menu's turntable so both are lit by the same city. And the day,
   *  which applyDaylight swaps in once the sun is up. */
  private buildEnvironment(): void {
    this.envNight = nightEnvironment(this.renderer);
    this.envDay = dayEnvironment(this.renderer);
    this.scene.environment = this.envNight;
    // Any car dressed before the bake existed was dressed with nothing.
    this.applyLiveReflections();
  }

  // ---------------------------------------------------------------- public

  start(): void {
    try {
      this.sound = new SoundEngine();
      this.sound.setEngine(this.tune.engine);
      this.sound.configureAspiration(
        this.tune.aspiration === "super" ? "super" : this.tune.boostMult > 0 ? "turbo" : "none"
      );
      this.sound.setHorn(this.tune.lengthM);
      // The system that is already bolted on when the engine first fires,
      // not only the one fitted later in the garage.
      this.sound.setExhaust(
        this.tune.exhaust.pitch,
        this.tune.exhaust.rasp,
        this.tune.exhaust.loud,
        this.tune.exhaust.tone
      );
      this.sound.revStart();
      this.music = new Music(this.sound.audioContext, this.sound.mixBus);
      // The tuner shares the mix bus, and owns whether the house
      // station is playing: tuning to a stream stops the synthesised
      // music rather than layering two soundtracks over each other.
      this.radio = new Radio(
        this.sound.audioContext,
        this.sound.mixBus,
        (channelId) => {
          if (!this.music) return;
          const on = channelId !== null;
          if (on) this.music.setChannel(channelId);
          if (this.music.enabled !== on) this.music.toggle();
        }
      );
      // The voice goes in the mix too, and not just to duck it: every
      // recorded line used to play straight at the device, outside the
      // master, the limiter and the ceiling, so Mute did not silence a
      // rival mid-taunt and nothing could meter what left the machine.
      this.voice.attachMix(this.sound.audioContext, this.sound.mixBus);
      // The two sliders in Settings are applied by RaceClient the way
      // quality and camera view are; this is the level they arrive at if
      // nobody has moved them.
      this.setAudioLevels(DEFAULT_SETTINGS.musicVolume, DEFAULT_SETTINGS.sfxVolume);
      // Wire the voice into the mix: whenever anyone speaks — a recorded
      // ElevenLabs line or the synthesized fallback — the bed and the
      // score step back, and come home when they stop.
      this.voice.onSpeaking = (speaking) => {
        this.sound?.duckForVoice(speaking);
        this.music?.duckForVoice(speaking);
        this.radio?.duckForVoice(speaking);
      };
      this.music.start();
    } catch {
      this.sound = null;
    }
    this.clock.getDelta();
    this.lapStartAt = performance.now();
    this.startedAt = performance.now();
    this.padTimer = setInterval(() => this.pollGamepad(), 50);
    const loop = () => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      const nowMs = performance.now();
      this.measureRefresh(nowMs);
      // Frame limiter. The half-millisecond slack matters: without it a
      // cap set equal to the refresh rate loses the race with itself
      // every other frame and the game runs at exactly half rate.
      if (this.frameMinMs > 0) {
        // Frame limiting on a fixed schedule, not on arrival times.
        //
        // Re-basing the next deadline on the moment a frame happened to
        // arrive lets the error accumulate, and when the cap sits near
        // the panel's own rate the two beat against each other: most
        // frames pass, then one lands a hair early and is dropped, so a
        // steady 60 becomes a visible 60/30 judder while the average
        // still reads 60. Advancing the deadline by whole frame periods
        // keeps the cadence locked to the target instead.
        const due = this.lastFrameAt + this.frameMinMs;
        if (nowMs < due - 0.5) return;
        // Resync rather than sprint to catch up if we fell more than a
        // frame behind — a hidden tab or a long stall must not be repaid
        // with a burst of frames.
        this.lastFrameAt = nowMs - due > this.frameMinMs ? nowMs : due;
      }
      const raw = this.clock.getDelta();
      // The FPS readout keeps the RAW delta: it is a report on what the
      // machine actually managed, and smoothing it before displaying it
      // would be reporting the fix rather than the throughput.
      if (raw > 0) this.fpsEma = this.fpsEma * 0.95 + (1 / raw) * 0.05;
      this.autoQuality();
      this.updateDrs(performance.now());
      // ...but the SIMULATION gets a paced delta. A display presents on
      // a fixed grid and rAF's timestamp jitters around it by about a
      // millisecond, which at 200 km/h is four centimetres of difference
      // in how far the world moved between one frame and the next —
      // small, regular, and exactly the scale the eye notices. See
      // src/game/pacing.ts.
      const dt = paceDelta(this.pace, raw, this.refreshHz);
      // Polled outside update() so Start still works while paused
      this.pollGamepad();
      if (!this.paused) this.update(dt);
      // Refresh the paint's reflection probe — ONE cube face per frame.
      //
      // CubeCamera.update() renders the whole scene six times in a single
      // call. Doing that on a stride gave the probe a full refresh every
      // sixth frame and made that frame cost roughly seven times its
      // neighbours: the average frame rate looked fine while every sixth
      // frame missed its vsync deadline, which is what a player feels as
      // a stutter rather than as a low number. Rendering face n on frame
      // n keeps exactly the same refresh cadence — all six faces inside
      // six frames — with the cost spread flat.
      //
      // Every face render would redraw the shadow maps too, so freeze
      // them for the probe (the main render's maps are reused), and
      // re-convolve the PMREM cache once per completed sweep or the
      // paint keeps the first frame forever.
      if (this.liveReflections && !this.paused) {
        this.renderProbeFace();
      }
      // One pipeline for both quality modes keeps colour grading identical
      this.composer.render();
    };
    loop();
    const r = this.rival;
    if (r) {
      this.events.onMessage(
        `Find ${r.def.name} — ${r.def.arabicName}`,
        `${r.def.crew} · close in and flash 3× to challenge`
      );
      this.voice.speak("يلا! دوّر على خصمك", {}, "announcer-start"); // announcer
    } else if (this.rivalIndex >= RIVALS.length) {
      // Reloaded as a reigning champion — straight to the crown screen.
      // Deferred: the caller sets its "playing" state right after start().
      setTimeout(() => {
        if (!this.disposed) this.events.onChampion();
      }, 0);
    }
  }

  setPaused(p: boolean): void {
    if (p && !this.paused) this.pausedAt = performance.now();
    else if (!p && this.paused) this.lapStartAt += performance.now() - this.pausedAt;
    this.paused = p;
    this.sound?.setPaused(p);
  }

  /**
   * The pixel ratio the current settings ask for, right now.
   *
   * Derived rather than remembered. A pinned resolution is a line count,
   * so it depends on the height of the window and has to be recomputed
   * every time the window changes — which is exactly the case the old
   * "assign it in three places" arrangement got wrong: pin 1080p, resize
   * the window, and the buffer silently went back to native.
   */
  private currentRatio(): number {
    const c = this.renderer.domElement;
    const base = pixelRatioFor(
      this.resolution,
      c.clientWidth || 1,
      c.clientHeight || 1,
      (window.devicePixelRatio || 1) * this.tierRatioBoost,
      this.maxBuffer,
      this.tierRatioCap
    );
    // The frame-rate governor only ever moves NATIVE. Asking for 4K and
    // being quietly given 2.6K is the game lying about the one number
    // the player set by hand; if it cannot hold the frame rate, the
    // effects governor still has bloom, shadows and the paint probe to
    // give up first.
    return this.resolution === "native" ? base * this.renderScale : base;
  }

  /** What the game is rendering at, for the settings screen and for a
   *  test that has to check the buffer rather than trust the setting. */
  renderInfo(): {
    resolution: Resolution;
    ratio: number;
    buffer: [number, number];
    css: [number, number];
    display: [number, number];
    pinned: boolean;
    maxBuffer: number;
  } {
    const c = this.renderer.domElement;
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const dpr = window.devicePixelRatio || 1;
    return {
      resolution: this.resolution,
      ratio: this.renderer.getPixelRatio(),
      buffer: [size.x, size.y],
      css: [c.clientWidth, c.clientHeight],
      display: [Math.round(screen.width * dpr), Math.round(screen.height * dpr)],
      pinned: this.resolution !== "native",
      maxBuffer: this.maxBuffer,
    };
  }

  /** Player-chosen render resolution. Takes effect on the next frame. */
  /**
   * What the two sliders in Settings mean.
   *
   * "Music" is the soundtrack and the radio, which join the mix at the
   * master in parallel with everything else. "Effects" is the game's own
   * sound — engine, tyres, weather, the room, impacts, stings — which is
   * exactly the pair of sub-buses under that master, and exactly what
   * setMixLevels was built to move. Neither had a caller.
   *
   * Effects is normalised against the slider's own default, so a player
   * who has never touched it hears the mix as it was authored: the bed
   * and the one-shots sit at 1.0 when the slider sits where it ships.
   * Mapping the raw 0..1 straight onto the buses would have quietly made
   * the default 25% quieter than the mix every level in sound.ts was
   * balanced against.
   */
  setAudioLevels(music: number, effects: number): void {
    const scale = effects / DEFAULT_SETTINGS.sfxVolume;
    this.sound?.setMixLevels(scale, scale);
    this.music?.setVolume(music);
    this.radio?.setVolume(music);
  }

  setResolution(res: Resolution): void {
    this.resolution = res;
    // A pin is a pin: hand the governor's scale back to 1 so leaving the
    // ladder does not strand the picture at whatever it had wound down
    // to while the pin was holding it still.
    if (res !== "native") this.renderScale = 1;
    this.resize();
  }

  /**
   * `reason` is "letterbox" when the ONLY thing that changed is the race's
   * letterbox going on or off. Then the lens eases across the change
   * (camera.ts easeAspect) instead of snapping, because on a window wider
   * than 21:9 the letterbox changes the vertical field by up to eleven
   * degrees in one frame at the moment a race starts. Every other resize —
   * a rotated phone, a dragged window — is a lens CUT, because a lens
   * eased across a rotation shows a fisheye for a second where the old
   * code was right on the first frame.
   */
  resize(reason?: "letterbox"): void {
    const c = this.renderer.domElement;
    const w = c.clientWidth;
    const h = c.clientHeight;
    if (w === 0 || h === 0) return;
    // Ratio first, then size: three multiplies one by the other, and a
    // pinned line count is a function of the height that just changed.
    const ratio = this.currentRatio();
    if (Math.abs(ratio - this.renderer.getPixelRatio()) > 1e-6) {
      this.renderer.setPixelRatio(ratio);
      this.composer.setPixelRatio(ratio);
      this.world.setPixelRatio(ratio);
    }
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    const buf = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    (this.grainPass.uniforms.uTexel.value as THREE.Vector2).set(1 / buf.x, 1 / buf.y);
    this.updateFxaaResolution();
    const bufH = this.renderer.getDrawingBufferSize(new THREE.Vector2()).y;
    this.sparkFx?.setPixelScale(bufH);
    this.smokeFx?.setPixelScale(bufH);
    this.dustFx?.setPixelScale(bufH);
    this.flameFx?.setPixelScale(bufH);
    // The smoke's size cap is a share of this same height.
    this.applySmokeBudget();
    const aspect = w / h;
    if (reason === "letterbox" && Math.abs(Math.log(aspect / this.camera.aspect)) > 1e-4) {
      // Keep the framing where it is and walk it to the new shape.
      this.aspectEasing = true;
    } else {
      this.lensAspect = aspect;
      this.aspectEasing = false;
    }
    this.camera.aspect = aspect;
    // Recompute the lens NOW, not on the next update: the race's
    // letterbox comes off while the game is paused under the result
    // screen, when the loop renders but does not update, and the old
    // code left a lens framed for the previous shape on screen there.
    this.camera.fov = lensFov(this.fovCurrent, this.lensAspect, aspect);
    this.camera.updateProjectionMatrix();
  }

  private updateFxaaResolution(): void {
    const buf = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const res = this.fxaaPass.material.uniforms["resolution"].value as THREE.Vector2;
    res.set(1 / buf.x, 1 / buf.y);
  }

  /**
   * Hand the quality tier's smoke budget to the two pools — the one place
   * it is applied, reached from resize() and from setEffects().
   *
   * Particles were the one effect no tier touched. A lower tier now pays
   * for fewer puffs (smokeBudget scales the spawn rate) and caps how big
   * one may grow on screen (smokeCapFrac of the buffer's height), which is
   * where smoke's cost is: fill, a camera inside the plume.
   *
   * Fewer puffs are made denser to match, so the plume reads the same:
   * a plume's opacity goes as puffs x tau, and thickening by 1/sqrt of the
   * budget gives back half of what the budget took — 1.35x at 0.55, 1.12x
   * at 0.8 — without making each puff a solid ball. Capped at 1.35.
   *
   * The SMOKE only. The sand's spawn rate is not scaled by the tier (see
   * the sand block in update — the headless tests count its grains in
   * performance mode), so there are no fewer grains to make up for.
   * Thickening them by the same k gave every grain more optical depth —
   * tau 0.25 to 0.28 on Balanced, to 0.34 on Battery and in performance
   * mode — with as many of them in the air as on High: a lower tier
   * drawing denser sand than the top one. It keeps DUST_TAU on every
   * tier. The size cap below is a different matter, a cost and not a
   * look, and both pools take it.
   */
  private applySmokeBudget(): void {
    if (!this.smokeFx || !this.dustFx) return;
    const h = this.renderer.getDrawingBufferSize(this.smokeBuf).y;
    const k = Math.min(1.35, 1 / Math.sqrt(this.smokeBudget));
    this.smokeFx.material.uniforms.uTau.value = SMOKE_TAU * k;
    this.dustFx.material.uniforms.uTau.value = DUST_TAU;
    this.smokeFx.setPointLimits(this.smokeCapFrac * h, this.maxPointPx);
    this.dustFx.setPointLimits(this.smokeCapFrac * h, this.maxPointPx);
  }

  /**
   * Render one face of the reflection probe, advancing round the cube.
   * Mirrors what CubeCamera.update() does per face, minus the five it
   * would do in the same frame.
   */
  /** Test hook: run one frame of the probe exactly as the loop does. */
  renderProbe(): void {
    this.renderProbeFace();
  }

  /** Which cube face the probe will render next, 0..5. */
  get probeFace(): number {
    return this.cubeFrame % 6;
  }

  private renderProbeFace(): void {
    const cams = this.cubeCam.children as THREE.PerspectiveCamera[];
    const face = this.cubeFrame % 6;
    const cam = cams[face];
    if (!cam) return;

    const shadowAuto = this.renderer.shadowMap.autoUpdate;
    const prevTarget = this.renderer.getRenderTarget();
    const prevFace = this.renderer.getActiveCubeFace();
    const prevMip = this.renderer.getActiveMipmapLevel();
    // Mipmaps are generated on the last write to the target, so only the
    // face that completes the sweep may generate them.
    const genMips = this.cubeRT.texture.generateMipmaps;

    this.renderer.shadowMap.autoUpdate = false;
    this.playerMesh.visible = false; // the car must not reflect itself
    // And nor may any of the others, now that all of them sample this
    // cube. A car drawn INTO the target its own material is reading is a
    // framebuffer feedback loop, and the renderer resolves it by dropping
    // the object — which made the probe's per-face cost lurch between 348
    // draw calls and 132 depending on when the convolution landed. That
    // unevenness is exactly what the frame-pacing check exists to catch.
    // No loss: at probe resolution the rest of the fleet is a few dark
    // smears, and the world — road, lamps, towers, sky — is what a
    // reflection is for.
    const hidden: THREE.Object3D[] = [];
    for (const g of this.carGroups) {
      if (g.visible) {
        g.visible = false;
        hidden.push(g);
      }
    }
    // Nor any particle. A sprite's pixel size is worked out for the MAIN
    // buffer's height, so inside a 256-texel face a puff two metres from
    // the probe covers the whole face: drift smoke washed the paint grey,
    // and paid up to 65,536 fragments a puff for it. The paint no longer
    // reflects smoke, sparks or flame, which is deliberate — that
    // reflection was the wrong size to begin with. Put back below with
    // the cars, and only those this hid.
    for (const fx of this.fxPools) {
      if (fx.points.visible) {
        fx.points.visible = false;
        hidden.push(fx.points);
      }
    }
    // The street lamps, as the paint should see them: the coronas and
    // glints left out (sized for the main buffer, they drew four times too
    // big in a face and smeared each lamp), and the lenses themselves
    // brighter (PROBE_LAMP_GAIN), so a lamp mirrored in the clearcoat is a
    // crisp, bright streak. Both put back in the finally below.
    for (const o of this.world.probe.hide) {
      if (o.visible) {
        o.visible = false;
        hidden.push(o);
      }
    }
    const lampMat = this.world.probe.lampMat;
    const lampWas = lampMat ? lampMat.emissiveIntensity : 0;
    if (lampMat) lampMat.emissiveIntensity = lampWas * PROBE_LAMP_GAIN;
    // The sky, brought inside the probe's reach.
    //
    // The dome is a 1900 m sphere and the probe's cameras stop at 420 m,
    // so the probe never contained any sky at all. A panel turned up to
    // the night mirrors mostly sky — Fresnel is strongest at exactly the
    // grazing angles a car's flanks and roof present — and every one of
    // them mirrored black. Measured at 2:30 with the clock stopped, at
    // the exposure players get (0.55, satin, the paint booth), share of
    // the bodywork dead without -> with the sky:
    //
    //   red 25.7 -> 2.7%   gunmetal 61.9 -> 25.7%   navy 70.7 -> 48.9%
    //   maroon 71.1 -> 59.1%   black 74.8 -> 67.2%
    //
    // and white, silver and yellow ~10 levels brighter, none clipping.
    // It is not the whole answer for black, which is still two-thirds
    // dead: nothing but the blue moon rig and rim light reaches a car.
    //
    // Not by pushing the far plane out. That was the version measured
    // above, and it pulls the whole city into the probe with the sky: a
    // sweep went from 606 draw calls to 1,332 at one spot and 312 to
    // 1,038 at another, and unevenly per face, which is what
    // tests/framepacing.mjs exists to catch. The dome's shader colours
    // by the direction of its OWN vertices (world.ts), so shrunk to
    // fit inside the far plane and centred on the probe it draws
    // exactly the same sky — for one draw call.
    const dome = this.probeDome === undefined
      ? (this.probeDome = this.world.skyFollowers.find((o) => o.name === "sky") ?? null)
      : this.probeDome;
    const domeX = dome?.position.x ?? 0;
    const domeZ = dome?.position.z ?? 0;
    const domeScale = dome?.scale.x ?? 1;
    try {
      this.cubeCam.position.copy(this.playerMesh.position);
      this.cubeCam.position.y += 1.2;
      this.cubeCam.updateMatrixWorld(true);
      if (dome) {
        dome.position.x = this.cubeCam.position.x;
        dome.position.z = this.cubeCam.position.z;
        dome.scale.setScalar(PROBE_SKY_RADIUS / SKY_DOME_RADIUS);
        dome.updateMatrixWorld(true);
      }
      this.cubeRT.texture.generateMipmaps = face === 5 ? genMips : false;
      this.renderer.setRenderTarget(this.cubeRT, face);
      this.renderer.render(this.scene, cam);
    } finally {
      if (dome) {
        dome.position.x = domeX;
        dome.position.z = domeZ;
        dome.scale.setScalar(domeScale);
        dome.updateMatrixWorld(true);
      }
      this.cubeRT.texture.generateMipmaps = genMips;
      this.renderer.setRenderTarget(prevTarget, prevFace, prevMip);
      if (lampMat) lampMat.emissiveIntensity = lampWas;
      this.playerMesh.visible = true;
      // Restore only what this call hid: a remote player waiting on its
      // first snapshot is invisible on purpose.
      for (const g of hidden) g.visible = true;
      this.renderer.shadowMap.autoUpdate = shadowAuto;
    }

    // A sweep is complete: convolve it once, not once per face.
    if (face === 5) this.cubeRT.texture.needsPMREMUpdate = true;
    this.cubeFrame++;
  }

  /** Push whatever the settings now imply onto the renderer. resize()
   *  is the only place that touches the ratio, so this is just it. */
  private applyRenderScale(): void {
    this.resize();
  }

  /**
   * Dynamic resolution: walk the internal render scale down 10% at a
   * time while the frame rate is under target, and back up 5% at a time
   * once there is headroom. Runs continuously (Auto tier), unlike the
   * one-shot effects governor below.
   */
  /**
   * Learn the panel's refresh rate from the frames it gives us. Median of
   * the first 40 intervals rather than a mean: a single scheduling hitch
   * during startup would drag a mean far enough to mistake a 120 Hz panel
   * for a 90 Hz one and cap the game below its display for the session.
   */
  private measureRefresh(now: number): void {
    if (this.lastRefreshSample === 0) {
      this.lastRefreshSample = now;
      return;
    }
    const gap = now - this.lastRefreshSample;
    this.lastRefreshSample = now;
    this.refreshFrames++;
    // Accept anything from 4 Hz up. A tighter window looks reasonable
    // until the machine is genuinely slow or the tab is throttled, at
    // which point every sample is rejected and the probe never resolves
    // at all — leaving the governors guessing 60 Hz forever.
    if (gap > 2 && gap < 250) this.refreshSamples.push(gap);
    // Commit on enough samples, or bail out — bounded by BOTH frames and
    // wall clock. A frame budget alone is unbounded in time: at the ~1.4 Hz
    // a throttled tab delivers, 240 frames is nearly three minutes, and the
    // governors would spend all of it aiming at a guessed rate.
    if (this.refreshProbeStart === 0) this.refreshProbeStart = now;
    const elapsed = now - this.refreshProbeStart;
    const first = this.refreshHz === 0;
    if (first && this.refreshSamples.length < 40 && this.refreshFrames < 240 && elapsed < 2000) {
      return;
    }
    if (first && this.refreshSamples.length < 5) {
      // Nothing usable at all: assume the common case rather than stall.
      this.refreshHz = 60;
      this.refreshSamples = [];
      this.applyFrameCap();
      return;
    }
    // AND IT KEEPS LOOKING. The first estimate is taken during the
    // slowest two seconds of the session — shaders compiling, assets
    // landing — and on a variable-refresh panel the frame rate IS the
    // refresh rate, so a slow start reads as a slow monitor and used to
    // be latched there for good. A 144 Hz G-Sync display that managed 50
    // fps through startup got capped at 45 for the session and had the
    // resolution governor push resolution UP until the frame rate fell
    // to meet it.
    //
    // So the probe re-reads on a slow cadence, and it only ever revises
    // the rate UPWARD: the game cannot present faster than the panel
    // refreshes, so a faster reading is new evidence about the hardware,
    // while a slower one is only evidence about the load. See
    // refreshFromIntervals for why it is a low percentile rather than a
    // median.
    if (!first && elapsed - this.lastRefreshRead < GameEngine.REFRESH_RECHECK_MS) return;
    const seen = refreshFromIntervals(this.refreshSamples);
    this.refreshSamples = [];
    this.lastRefreshRead = elapsed;
    if (seen <= 0) return;
    if (first || seen > this.refreshHz) {
      this.refreshHz = seen;
      this.applyFrameCap(); // re-resolve "display"/"vrr" now the rate is known
    }
  }
  /** How often the refresh probe takes another look, in ms of session. */
  private static readonly REFRESH_RECHECK_MS = 4000;
  private lastRefreshRead = 0;
  private lastRefreshSample = 0;
  private refreshFrames = 0;
  private refreshProbeStart = 0;

  /** What the GPU and device report they can carry. */
  get deviceCaps(): { maxTexture: number; maxCube: number; memoryGB: number; cores: number } {
    return { ...this.caps };
  }

  /**
   * The texture budget for a tier, scaled to the hardware rather than
   * assumed. A machine reporting 8 GB and a 16384 texture limit gets
   * shadow maps twice the size of one reporting 4 GB — and neither is
   * handed an allocation its driver will refuse.
   */
  private budget(want: number, kind: "texture" | "cube" = "texture"): number {
    const limit = kind === "cube" ? this.caps.maxCube : this.caps.maxTexture;
    // Below 4 GB, halve — those devices are usually sharing memory with
    // the system and an oversized map costs more than it shows.
    const lean = this.caps.memoryGB < 4 ? 0.5 : 1;
    // Only ever clamps DOWN. An earlier floor of 512 quietly raised the
    // lower tiers instead — the high tier's 128 probe became 512, costing
    // memory on exactly the machines that asked for less.
    return Math.max(64, Math.min(limit, Math.floor(want * lean)));
  }

  /** Panel refresh in Hz once measured, else 0. */
  get displayHz(): number {
    return this.refreshHz;
  }

  /** The frame rate the governors are aiming at. */
  get targetFps(): number {
    return this.frameMinMs > 0 ? 1000 / this.frameMinMs : this.refreshHz || 60;
  }

  /**
   * Choose the pacing. Browser v-sync is always on and not ours to
   * disable, so the only real lever is how often we accept a frame.
   */
  /**
   * Which GPU the browser actually handed us.
   *
   * powerPreference is a HINT. The browser can ignore it, and on a
   * hybrid laptop the difference between the NVIDIA card and the
   * integrated one is the difference between the game running well and
   * badly — with nothing on screen to say which you got. This reads the
   * driver's own unmasked string so the answer is checkable rather than
   * assumed.
   */
  gpuName(): string {
    // Asked once. emitHud publishes this every frame, and it was asking
    // the driver every frame: an extension lookup and a getParameter,
    // measured at 0.76 ms of a 2.9 ms update() — a quarter of the game's
    // CPU time per frame spent re-reading a string that cannot change
    // while the context lives. getParameter can also stall the pipeline
    // on a real driver, which is worse than its cost here.
    if (this.gpuNameCached !== null) return this.gpuNameCached;
    try {
      const gl = this.renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      this.gpuNameCached = ext
        ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
        : String(gl.getParameter(gl.RENDERER));
    } catch {
      this.gpuNameCached = "unknown";
    }
    return this.gpuNameCached;
  }
  private gpuNameCached: string | null = null;

  setFrameCap(cap: "display" | "vrr" | number): void {
    this.frameCap = cap;
    this.applyFrameCap();
  }

  private applyFrameCap(): void {
    const hz = this.refreshHz || 60;
    let target: number;
    if (this.frameCap === "display") target = 0; // take every frame offered
    else if (this.frameCap === "vrr") {
      // Standard G-Sync/FreeSync practice: sit a few frames under the
      // ceiling. Crossing it hands you back to v-sync and its queued
      // frame of latency, which is the thing VRR exists to avoid.
      target = Math.max(30, hz - 3);
    } else target = this.frameCap;
    this.frameMinMs = target > 0 ? 1000 / target : 0;
    this.lastFrameAt = 0;
  }

  private updateDrs(now: number): void {
    if (!this.drsEnabled || this.paused) return;
    // A pinned resolution is not the governor's to move. It can still
    // run — leaving the ladder should not need the governor restarted —
    // but currentRatio() ignores its scale while a pin is held, so
    // spending frames recomputing a ratio nothing will use is waste.
    if (this.resolution !== "native") return;
    if (now - this.startedAt < 4000 || now - this.drsAt < 1500) return;
    // Thresholds relative to what we are actually aiming at. Fixed 50/58
    // numbers silently assumed a 60 Hz panel: on a 144 Hz display,
    // holding 58 fps is a failure, yet it read as headroom and the
    // governor would keep pushing resolution up.
    const target = this.drsTargetFps();
    const floor = target * GameEngine.DRS_FLOOR_K;
    const ceiling = target * 0.97;
    const min = GameEngine.DRS_MIN_SCALE;
    if (this.fpsEma < floor && this.renderScale > min) {
      this.drsAt = now;
      this.renderScale = Math.max(min, this.renderScale - 0.1);
      this.applyRenderScale();
    } else if (this.fpsEma > ceiling && this.renderScale < 1) {
      this.drsAt = now;
      this.renderScale = Math.min(1, this.renderScale + 0.05);
      this.applyRenderScale();
    }
  }

  /** The fraction of the DRS target below which resolution is given up. */
  private static readonly DRS_FLOOR_K = 0.83;
  /**
   * How far down the ladder goes. This was 0.6 — thirty-six percent of
   * the pixels — which is not a lower resolution so much as a different
   * picture. Three-quarters is 56% of the pixels, still a full stop
   * cheaper, and the effects governor below has bloom, shadows and the
   * probe to give up before the picture goes softer than that.
   */
  private static readonly DRS_MIN_SCALE = 0.75;

  /**
   * What the resolution governor aims at. NOT the panel refresh: aiming
   * there meant a 144 Hz monitor had to hold 120 fps or the picture was
   * walked down to the floor and held there, and needed 140 fps to climb
   * back — a permanently soft picture on exactly the panels bought for
   * sharpness. Sixty is where resolution stops being worth trading for
   * frames; a player who set a numeric cap above it has said in so many
   * words that they want the frames, and is taken at their word. The
   * frame limiter itself still runs at the panel's rate.
   */
  private drsTargetFps(): number {
    const cap = typeof this.frameCap === "number" && this.frameCap > 60 ? this.frameCap : 60;
    return Math.min(this.targetFps, cap);
  }

  /** The frame rate below which the governor gives up resolution — for
   *  the pacing test, which used to restate the multiplier by hand. */
  get drsFloorFps(): number {
    return this.drsTargetFps() * GameEngine.DRS_FLOOR_K;
  }

  /** Drop the expensive effects once it's clear the machine can't keep up. */
  private autoQuality(): void {
    if (this.qualityLocked || performance.now() - this.startedAt < 6000) return;
    this.qualityLocked = true;
    // Also relative: 32 fps is a crisis on a 60 Hz panel but merely
    // half-rate on a 144 Hz one, where the machine is plainly coping.
    if (this.fpsEma < this.targetFps * 0.53) {
      this.setEffects(false);
      this.events.onMessage("Performance mode", "Glow & shadows off — press G to toggle them back");
    }
  }

  /**
   * The effects set, as one switch: bloom, the two shadow casters, the
   * paint probe, and the anti-aliasing that goes with them. Multisampling
   * when the effects are on; FXAA only when they are off. Never both —
   * stacking them was measured softer than either alone (see
   * applyQualityTier). Performance mode drops the samples too: they are
   * a per-pixel cost on the geometry pass and that mode exists because
   * the machine could not keep up. FXAA is what is left, and there it IS
   * worth having — one full-screen pass, and no coverage for it to undo.
   *
   * One method because there were three copies of this list, and the
   * Auto tier was not one of them: it never restored the set after a
   * spell in Battery.
   */
  private setEffects(on: boolean): void {
    this.bloomPass.enabled = on;
    this.world.moonLight.castShadow = on;
    this.headlight.castShadow = on;
    for (const l of this.lampLights) l.castShadow = on && this.lampShadowTier;
    this.scenePass.setSamples(on ? 4 : 0);
    this.fxaaPass.enabled = !on;
    this.liveReflections = on;
    // The probe at the gloss size whenever it is live. Auto is the one
    // tier that reaches here without going on to the explicit sizes
    // below, so a player stepping back from Ultra would otherwise keep
    // its 512 on a tier that is not meant to pay for it — and one
    // coming up from Battery would keep whatever was there.
    if (on) this.setProbeResolution(this.budget(256, "cube"));
    this.applyLiveReflections();
    // Smoke too: Battery's budget in performance mode, the full one with
    // the effects on. Applied here rather than left to resize(), because
    // the governor's switch to performance mode never resizes.
    this.smokeBudget = on ? 1 : 0.55;
    this.smokeCapFrac = on ? 1 : 0.6;
    this.applySmokeBudget();
  }

  /** Repaint the world for midnight or dawn (settings screen). */
  /**
   * The three grading controls, in the order a colourist reaches for
   * them. Exposure acts before tone mapping because that is where
   * exposure physically acts; contrast and highlights act on the
   * picture afterwards.
   */
  setExposure(stops: number, auto = true): void {
    const u = this.autoExp.exposureMat.uniforms;
    u.uBias.value = THREE.MathUtils.clamp(stops, -2, 2);
    u.uAuto.value = auto ? 1 : 0;
    // Manual sits at 1.15, the hand-set exposure this game shipped with,
    // so zero on the slider is exactly the look it always had.
    u.uManual.value = 1.15;
    this.grainPass.material.uniforms.uLiftScale.value = 1;
  }

  /**
   * Pin the exposure to a value, for a still. The night shadow lift is
   * sized for the meter's 0.62 floor, so above that it gives way with the
   * SQUARE of the over-exposure: the exposure has opened the shadows
   * already, and the lift on top only greys the blacks.
   *
   * It gave way in proportion (0.55 / e, floored at 0.4), which at the
   * stills' EV+1 left half the lift on top of a stop of exposure, and the
   * 4K stills came out with a grey floor: p1 20 to 27, the darkest 2% of
   * lock at 33,23,19 (tools/shots/stillblacks.mjs). Squared, EV+1 keeps a
   * quarter, which makes the bottom of the stills' ramp about identity —
   * 12/255 in, 12.5 out, against 15.4 at a half (grade.ts, uLiftScale).
   * The EV stays +1: that is the white level, and it was decided on
   * purpose (tools/shots/ik4k.mjs).
   */
  setManualExposure(e: number): void {
    const u = this.autoExp.exposureMat.uniforms;
    u.uAuto.value = 0;
    u.uManual.value = e;
    this.grainPass.material.uniforms.uLiftScale.value = THREE.MathUtils.clamp((0.65 / e) ** 2, 0, 1);
  }

  /** Current exposure and metered luminance. Reads back from the GPU, so
   *  it is for debug readouts and tests — never per frame. */
  sampleExposure(): Promise<{ exposure: number; luminance: number }> {
    return this.autoExp.sample(this.renderer);
  }

  setContrast(v: number): void {
    this.baseContrast = THREE.MathUtils.clamp(v, 0.7, 1.5);
    this.applyLook();
  }

  /**
   * Brightness, 0.7 (dim) to 1.5 (bright). A gamma about black, so it
   * lifts the asphalt between the lamps without touching white.
   *
   * A player control rather than a tuning constant. The one fact that
   * decides the right value here is the one the game cannot know: what
   * screen this is and how much light is in the room. A night game
   * graded for a dark room is unreadable in a bright one, and graded
   * for a bright one it is a grey film in a dark one.
   */
  setBrightness(v: number): void {
    this.grainPass.uniforms.uBrightness.value = THREE.MathUtils.clamp(v, 0.7, 1.5);
  }

  /** Global saturation, 0.6 (washed) to 1.4 (poster). */
  setSaturation(v: number): void {
    this.baseSaturation = THREE.MathUtils.clamp(v, 0.6, 1.4);
    this.applyLook();
  }

  // ------------------------------------------------------- the situation
  //
  // The music has always known what is happening — setMood switches it
  // between cruise and battle — and the picture never did. A challenge
  // was raised, a fight was won or lost, and the frame looked exactly
  // the same throughout.
  //
  // Each situation is a colour balance, a saturation and a contrast, and
  // they are MULTIPLIERS on whatever the player has set in the picture
  // menu rather than absolute values. Writing the uniforms directly
  // would have a battle quietly overwrite a slider the player moved, and
  // the setting would never come back.
  private baseContrast = 1;
  private baseSaturation = 1;
  private look: Situation = "cruise";
  /** Where the blend has actually reached, so a change part-way through
   *  a transition carries on from here instead of snapping. */
  private lookTint = new THREE.Vector3(1, 1, 1);
  private lookSat = 1;
  private lookCon = 1;

  /** Latched by a win or a loss, cleared when the player moves on. The
   *  frame-by-frame derivation below cannot express these: both happen
   *  with inBattle already false, and both have to hold while the result
   *  card is up. */
  private resultLook: "win" | "lose" | null = null;
  /** Overrides everything, for the grade suite. Nothing in the game
   *  calls it. It exists because the situation is otherwise derived from
   *  private state every frame — the first version of this was a public
   *  setter that update() silently overwrote a sixteenth of a second
   *  later, so a battle grade could be asked for and never arrived. */
  setSituation(s: Situation | null): void {
    this.forcedLook = s;
  }
  private forcedLook: Situation | null = null;

  /** What the moment is, from what is actually happening. */
  private deriveLook(): Situation {
    if (this.forcedLook) return this.forcedLook;
    if (this.resultLook) return this.resultLook;
    if (this.inBattle || this.duel) return "battle";
    if (this.cine || this.challengePending) return "challenge";
    return "cruise";
  }

  /** Push base x situation into the shader. */
  private applyLook(): void {
    const u = this.grainPass.uniforms;
    u.uContrast.value = THREE.MathUtils.clamp(this.baseContrast * this.lookCon, 0.6, 1.7);
    u.uSaturation.value = THREE.MathUtils.clamp(this.baseSaturation * this.lookSat, 0.2, 1.6);
    (u.uTint.value as THREE.Vector3).copy(this.lookTint);
  }

  /** Walk the live grade toward the current situation's. */
  private stepLook(dt: number): void {
    const want = SITUATION_LOOKS[this.look];
    // Exponential approach: fast enough to land inside a second, slow
    // enough that a hard cut is never visible. A battle that snapped its
    // grade on would read as a rendering glitch, not as a change of key.
    const k = 1 - Math.exp(-dt * 4.5);
    this.lookTint.lerp(want.tint, k);
    this.lookSat += (want.sat - this.lookSat) * k;
    this.lookCon += (want.contrast - this.lookCon) * k;
    this.applyLook();
  }

  /** -1 recovers the highlights, +1 pushes them toward clipping. */
  setHighlights(v: number): void {
    const h = THREE.MathUtils.clamp(v, -1, 1);
    this.grainPass.uniforms.uHighlights.value = h;
    // Recovering highlights also brings the shoulder down to meet them,
    // so the roll starts earlier instead of only shrinking what is above it.
    this.grainPass.uniforms.uKnee.value = 0.86 - Math.max(0, -h) * 0.16;
  }

  /** Hours 0..24. Fixed looks are hours too; "cycle" lets it run. */
  /** Half past midnight: the night has just opened. */
  private timeHours = 0.5;
  /** The world is on Kuwait's own clock, read every frame. */
  private timeReal = false;
  private timeCycling = true;
  /** Set once the window has closed, so the message fires once. */
  private nightClosed = false;
  private skyAccum = 0;
  /** Minutes of play for a full 24-hour turn. Long enough that a race
   *  happens in one light, short enough to see the sun move. */
  private static readonly CYCLE_MINUTES = 16;

  /**
   * THE NIGHT.
   *
   * Racing on the corniche is a thing that happens between midnight and
   * the call to fajr, and the game is now built that way rather than
   * merely lit that way: the clock opens at 00:00 and racing closes at
   * 05:50. Outside those hours the world is still there and the car
   * still drives — you are just rolling.
   *
   * A race already under way when the clock runs out is allowed to
   * finish. The window gates STARTING one; taking a win away from
   * somebody two corners from the end because a number crossed a
   * threshold would be a rule enforcing itself against the point of
   * having it.
   */
  static readonly RACE_OPEN_H = CLOCK_RACE_OPEN_H;
  /** World up, for the cross products that build a light basis. */
  private static readonly UP = new THREE.Vector3(0, 1, 0);
  /** How far along its own axis the key light stands from what it is
   *  lighting. The shadow frustum's near/far bracket this. */
  static readonly MOON_DIST = 400;
  static readonly RACE_CLOSE_H = CLOCK_RACE_CLOSE_H;
  /** Minutes of play the racing window lasts. The clock keeps running
   *  afterwards — the sun comes up, and you can stay out in it. */
  private static readonly NIGHT_MINUTES = 40;

  /** Whether a new race can be started right now. */
  racingOpen(): boolean {
    return (
      this.timeHours >= GameEngine.RACE_OPEN_H && this.timeHours < GameEngine.RACE_CLOSE_H
    );
  }

  setSky(mode: "night" | "dawn" | "noon" | "dusk" | "cycle" | "kuwait"): void {
    const HOURS: Record<string, number> = {
      // Inside the racing window, because that is when this game happens.
      night: 0.5,
      dawn: 5.6,
      noon: 12.5,
      dusk: 18.2,
    };
    this.timeCycling = mode === "cycle";
    // KUWAIT: the world runs on the real clock in Kuwait, to the second.
    //
    // The corner of the HUD has always carried a dial reading the true
    // time there. The sky beside it ran on its own accelerated cycle, so
    // the game showed two clocks at once and the sun agreed with
    // neither — a screenshot taken at ten past three in the afternoon
    // was shot at half past four in the game.
    //
    // Both now come from one place, src/game/clock.ts, and the zone is
    // named rather than assumed: a clock that reads "Kuwait" and renders
    // the player's own timezone is right for one player in the world.
    this.timeReal = mode === "kuwait";
    // A cycle starts where the eye expects this game to start: dusk,
    // with the lights just coming on.
    this.timeHours = this.timeReal
      ? kuwaitHours()
      : this.timeCycling
        ? GameEngine.RACE_OPEN_H
        : HOURS[mode] ?? 0.5;
    this.nightClosed = false;
    this.world.setTimeOfDay(this.timeHours);
    this.applyDaylight();
  }

  /**
   * How much daylight there is, 0..1 — the sun's altitude, clamped.
   * Everything that only makes sense in the dark reads this.
   */
  private get daylight(): number {
    const alt = Math.sin(((this.timeHours - 6) / 24) * Math.PI * 2);
    return THREE.MathUtils.clamp(alt * 3.2, 0, 1);
  }

  /**
   * Headlights, beams and lamp glare exist because it is dark. In broad
   * daylight a spot light throws no visible pool and a volumetric beam
   * is just a grey cone hanging off the bumper, so both fade out — the
   * lamps themselves stay lit, which is what Gulf drivers do anyway.
   */
  /**
   * Take the key light's direction from the world's clock, and rebuild
   * the basis the shadow frustum is texel-snapped against.
   *
   * These two have to move together. lightRight/lightUp are the axes the
   * snapping rounds along, so leaving them pointing at the old sun makes
   * the rounding happen in the wrong plane and the shadow edges crawl —
   * which is the exact artefact the snapping exists to prevent.
   */
  private syncKeyDirection(): void {
    const dir = this.world?.moonLight?.userData?.keyDir as THREE.Vector3 | undefined;
    if (dir) this.moonDir.copy(dir);
    this.lightRight.crossVectors(this.moonDir, GameEngine.UP).normalize();
    this.lightUp.crossVectors(this.lightRight, this.moonDir).normalize();
  }

  private applyDaylight(): void {
    this.syncKeyDirection();
    const dark = 1 - this.daylight;
    // The grade's shadow lift is a night look and is switched by the same
    // sun that switches the headlights. Twilight gets a fraction of it,
    // which is what dusk on the corniche actually wants.
    const alt = Math.sin(((this.timeHours - 6) / 24) * Math.PI * 2);
    const uNight = THREE.MathUtils.clamp((0.05 - alt) / 0.4, 0, 1);
    this.grainPass.material.uniforms.uNight.value = uNight;
    // Highlight desaturation is a night lamp's look — a sodium core that
    // clips to white. At its night strength it also bleached the whole
    // noon sky to grey, so by day it eases off to 0.3.
    this.grainPass.material.uniforms.uHighlightDesat.value = 0.55 * uNight + 0.3 * (1 - uNight);
    // The dipped beam, recorded as well as written. A flash is a level
    // ABOVE this, applied every frame from here — so the hour can change
    // mid-flash, two flashes can overlap, and the lamps still come home
    // to the light the clock says they should be showing.
    this.applyLampOutput();
    this.beamBaseOpacity = this.beamBaseOpacityNight * dark;
    // Each flare sprite at its own night level, which the car was built
    // with: the halo 0.9 as it always was, the star 0.55 rather than the
    // same 0.9, and a smoked lens's tint kept rather than overwritten
    // (flare.ts, HEAD_FLARE). 0.9 for a car built before those existed.
    const glows = (this.carBody?.userData.headGlowMats as THREE.SpriteMaterial[]) ?? [];
    for (const g of glows) g.opacity = ((g.userData.nightOpacity as number | undefined) ?? 0.9) * dark;
    // Every car's night floors — livery, plates, painted stripes, passive
    // reflectors — on the world's own lamp level, so a door roundel stops
    // glowing exactly when the road paint and the sign faces do (cars.ts,
    // NIGHT_FLOORS). By day the sun lights the ink, and the floor on top
    // was what blew it to paper white.
    setCarNightFloors(this.world?.lampLevel?.() ?? dark);
    // The rim is a night light: by day the sun is the key on the car and
    // a 3.0 warm point behind the roof only adds a hot glint to it.
    if (this.rimLight) this.rimLight.intensity = 3.0 * (0.25 + 0.75 * dark);
    // Day or night image lighting. A swap, not a blend — three cannot
    // mix two environments — hidden in the middle of the dawn and dusk
    // ramp by dipping the strength to 0.6 either side of it. Both bakes
    // are the same PMREM layout, so the swap recompiles nothing.
    if (this.envNight && this.envDay) {
      const t = THREE.MathUtils.smoothstep(this.daylight, 0.35, 0.65);
      const was = this.scene.environment;
      this.scene.environment = t > 0.5 ? this.envDay : this.envNight;
      const dip =
        t > 0.5 ? THREE.MathUtils.lerp(0.6, 1, (t - 0.5) * 2) : THREE.MathUtils.lerp(1, 0.6, t * 2);
      this.scene.environmentIntensity = dip;
      // The cars bind the bake explicitly (dressReflections), so they
      // follow the swap and the dip only when told. This runs at 4 Hz;
      // re-dressing is a uniform write per car unless the bake itself
      // swapped, and 0.02 of the dip — 2% of a reflection — is under
      // anything visible, so most ticks do nothing at all.
      if (this.scene.environment !== was || Math.abs(dip - this.envDip) > 0.02) {
        this.envDip = dip;
        this.applyLiveReflections();
      }
    }
  }

  /**
   * How many street-lamp lights the tier keeps, and whether they cast.
   * Changing either recompiles every lit program, as the tier's other
   * shadow switches already do, so it happens here and nowhere per frame.
   */
  private setLampLights(count: number, shadows: boolean): void {
    this.lampLightCount = count;
    this.lampShadowTier = shadows;
    this.lampLights.forEach((l, k) => {
      const on = k < count;
      if (on && !l.parent) this.scene.add(l, l.target);
      if (!on && l.parent) {
        l.removeFromParent();
        l.target.removeFromParent();
        l.intensity = 0;
      }
      l.castShadow = on && shadows;
    });
    for (let k = count; k < 4; k++) this.lampSlot[k] = -1;
  }

  /**
   * Player-chosen quality tier from the settings screen. "auto" hands
   * control back to the frame-rate governor; the explicit tiers lock it.
   */
  applyQualityTier(tier: "auto" | "ultra" | "high" | "balanced" | "battery"): void {
    if (tier === "auto") {
      this.qualityLocked = false;
      this.drsEnabled = true;
      this.renderScale = 1;
      this.tierRatioCap = 2;
      this.tierRatioBoost = 1;
      // Auto's defaults are the full set, and the governor takes them
      // away again if it must. Without this, a player coming back from
      // Battery kept Battery's picture — no samples, FXAA on — under a
      // setting that said Auto.
      this.setEffects(true);
      this.applyRenderScale();
      this.startedAt = performance.now(); // give the governors a fresh window
      return;
    }
    this.qualityLocked = true;
    this.drsEnabled = false; // explicit tiers pin their resolution
    const ultra = tier === "ultra";
    const high = tier === "high" || ultra;
    const balanced = tier === "balanced";
    // Smoke's share of the tier: the spawn rate it pays for and the
    // largest a puff may grow, as a share of the buffer's height. Applied
    // by applyRenderScale() below, which resizes.
    this.smokeBudget = high ? 1 : balanced ? 0.8 : 0.55;
    this.smokeCapFrac = high ? 1 : balanced ? 0.8 : 0.6;
    this.bloomPass.enabled = high || balanced;
    this.world.moonLight.castShadow = high || balanced;
    this.headlight.castShadow = high || balanced;
    // The street lamps' lights: four everywhere but battery, which pays
    // for two; shadows from all four on ultra only. All four shadow, not
    // just the nearest, because the nearest changes every 21 m at full
    // strength and its shadow would jump between lamps.
    this.setLampLights(tier === "battery" ? 2 : 4, ultra);
    // Multisampling where the machine can afford it, and FXAA only where
    // it cannot — never both.
    //
    // Stacking them is worse than either alone, measured: with MSAA
    // supplying real coverage, adding FXAA on top took the hard-step
    // fraction of the long silhouettes from 39.6% back up to 48.6%. It
    // blends along an edge and re-hardens the cross-section MSAA had
    // just resolved, then blurs what it did not. FXAA is the fallback
    // for a tier that cannot pay for samples, not a finishing pass on
    // top of one.
    this.scenePass.setSamples(high ? 4 : balanced ? 2 : 0);
    this.fxaaPass.enabled = !high && !balanced;
    // The live paint probe is the most expensive single toy — high only
    this.liveReflections = high;
    this.applyLiveReflections();
    // Ultra is for desktop GPUs driving a 4K panel. A 4K monitor usually
    // reports devicePixelRatio 1, so "native" already means 3840x2160 and
    // the only way further up is supersampling: render above the panel and
    // let the downsample do the anti-aliasing, which resolves the lamp
    // filaments and lane edges that even TSR-class upscalers soften.
    //
    // These are the tier's ceiling on NATIVE, not the ratio itself. A
    // player who has picked 4K from the resolution ladder has said what
    // they want more plainly than a tier can, and Battery pulling that
    // back to 1080p behind their back is the game overruling them.
    this.tierRatioBoost = ultra ? 1.5 : 1;
    this.tierRatioCap = ultra || tier === "high" ? 2 : balanced ? 1.5 : 1;
    // Sharper shadow cascades to match the extra pixels
    // The headlight's frustum is the beam's envelope, +-38 deg — twice
    // the old cone's — so High pays 2048 to keep a texel the size it was.
    const shadowSize = this.budget(ultra ? 4096 : high ? 2048 : 1024);
    if (this.headlight.shadow.mapSize.x !== shadowSize) {
      this.headlight.shadow.mapSize.setScalar(shadowSize);
      this.headlight.shadow.map?.dispose();
      this.headlight.shadow.map = null as unknown as THREE.WebGLRenderTarget;
    }
    // 8192 on ultra, not 16384: at 16k the map's PCF radius, tuned in
    // texels at 4096, shrank to a quarter of its width on the ground,
    // and every ultra shadow came out pencil-edged (and the map alone
    // was a gigabyte). The radius now scales with the map, so a
    // shadow's penumbra is the same 15 cm on every tier.
    const moonSize = this.budget(ultra ? 8192 : 4096);
    this.world.moonLight.shadow.radius = MOON_SHADOW_RADIUS * (moonSize / 4096);
    if (this.world.moonLight.shadow.mapSize.x !== moonSize) {
      this.world.moonLight.shadow.mapSize.setScalar(moonSize);
      this.world.moonLight.shadow.map?.dispose();
      this.world.moonLight.shadow.map = null as unknown as THREE.WebGLRenderTarget;
    }
    // 256 on high, not 128. The probe is what the paint reflects, and a
    // lamppost twenty metres off is one pixel wide in a 128-face — after
    // the PMREM blur it is a smear across a 1.7 m flank, on the tier
    // whose whole point is a desktop GPU with pixels to spend. A face is
    // rendered once per frame, so 256 is 65 k pixels a frame, and the
    // pacing check that once caught the six-face stutter would catch a
    // regression here. Ultra keeps 512.
    if (this.liveReflections) this.setProbeResolution(this.budget(ultra ? 512 : 256, "cube"));
    this.renderScale = 1;
    this.applyRenderScale();
  }

  /** After a defeat: refill SP and rematch the same rival. */
  retryBattle(): void {
    this.player.sp = 100;
    this.locked = false;
    this.inBattle = false;
    // Off the result look and back to the road; the derivation takes it
    // from here, and finds "battle" again when the fight is on.
    this.resultLook = null;
    this.spawnRival();
    const r = this.rival!;
    this.events.onMessage(`Rematch — ${r.def.name}`, "Catch up and press F to flash");
  }

  /** Wipe progress and start over from the first rival. */
  resetProgress(): void {
    this.rivalIndex = 0;
    this.saveProgress();
    this.player.sp = 100;
    this.locked = false;
    this.inBattle = false;
    this.spawnRival();
  }

  // ------------------------------------------------------------- online

  /** Add (or re-style) another player's car in the shared cruise. */
  upsertRemote(id: number, name: string, color: string): void {
    this.removeRemote(id);
    // A client from before a paint moved still sends the swatch it
    // shipped with; draw it as today's paint (paints.ts, RETIRED_SWATCHES).
    const hex = currentPaintHex(new THREE.Color(color).getHex());
    const mesh = this.trackCar(createCar({ body: hex, underglow: hex }));
    mesh.add(makeNameTag(name));
    mesh.visible = false; // until the first state snapshot lands
    this.scene.add(mesh);
    this.remotes.set(id, {
      // A remote car is built on the default silhouette with no kit; it
      // leans as that car does.
      body: newAiBody(rollMaxFor()),
      name,
      mesh,
      s: 0,
      lat: 0,
      snapS: 0,
      snapLat: 0,
      snapSpeed: 0,
      snapAt: 0,
      steerVis: 0,
      accel: 0,
      brakeVis: 0,
      lamp: 0,
    });
  }

  updateRemoteState(id: number, s: number, lat: number, speed: number): void {
    const r = this.remotes.get(id);
    if (!r) return;
    if (!r.mesh.visible) {
      r.mesh.visible = true;
      r.s = s;
      r.lat = lat;
    }
    // Two snapshots are an acceleration, and it was being discarded.
    // A remote player's inputs are on somebody else's machine, so this
    // difference is the ONLY longitudinal kinematics available for
    // them — without it their driver sat still through every stop.
    //
    // Guarded at the bottom and CLAMPED at the top, which is the right
    // way round and was not the first way I wrote it.
    //
    // The first version rejected any interval longer than a second, on
    // the theory that a stalled connection makes the quotient
    // meaningless. It does not: a long gap divides the same speed change
    // by a bigger number, so it yields a SMALL acceleration, which is
    // harmless and roughly true. The dangerous end is the short one,
    // where two packets arriving a millisecond apart divide by almost
    // nothing and produce a spike.
    //
    // The one-second cliff also made the mechanism untestable in an
    // environment slower than the one it was written on. tests/ik.mjs
    // asked for a 120 ms wait between two snapshots and got 4,658 ms,
    // because the page is running a game loop on a headless machine —
    // so the guard rejected the very case the test was constructed to
    // exercise, and the feature looked broken when it was the cliff.
    //
    // So: a floor on the interval, and a clamp on the answer at a
    // deceleration no road car exceeds.
    const now = performance.now();
    const gap = (now - r.snapAt) / 1000;
    r.accel =
      r.snapAt > 0 && gap > 0.001
        ? THREE.MathUtils.clamp((speed - r.snapSpeed) / gap, -14, 14)
        : 0;
    r.snapS = s;
    r.snapLat = lat;
    r.snapSpeed = speed;
    r.snapAt = now;
  }

  removeRemote(id: number): void {
    const r = this.remotes.get(id);
    if (!r) return;
    this.untrackCar(r.mesh);
    this.scene.remove(r.mesh);
    this.remotes.delete(id);
  }

  /** Feed the referee's SP numbers into the HUD. */
  setDuel(d: { you: number; them: number; gap: number; opponent: string } | null): void {
    this.duel = d;
  }

  getLocalState(): { s: number; lat: number; speed: number } {
    return { s: this.player.s, lat: this.player.lat, speed: this.player.speed };
  }

  getMapPath(): Array<[number, number]> {
    // The same centreline the full map draws, so the two can never
    // disagree about the shape of the road.
    return this.getRoadMap().path.map((p) => [p.x, p.y] as [number, number]);
  }

  dispose(): void {
    // Write the tank back before anything else is torn down: what is
    // left in it is the whole reason the pump is worth driving to.
    this.saveFuel();
    // ...and the runs, for the same reason: the throttle in flushRuns
    // means up to five seconds of progress is sitting unwritten.
    if (this.runsDirty) {
      this.runsDirty = false;
      saveProgress(this.runs);
    }
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    for (const t of this.challengeTimers) clearTimeout(t);
    this.challengeTimers = [];
    if (this.padTimer) clearInterval(this.padTimer);
    this.cubeRT?.dispose();
    this.sparkFx?.dispose();
    this.smokeFx?.dispose();
    this.dustFx?.dispose();
    this.flameFx?.dispose();
    if (this.skidMesh) {
      this.scene.remove(this.skidMesh);
      this.skidMesh.geometry.dispose();
      (this.skidMesh.material as THREE.Material).dispose();
      this.skidMesh = null;
    }
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    this.music?.dispose();
    this.sound?.dispose();
    this.voice.dispose();
    this.exposurePass?.dispose();
    this.autoExp?.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }

  // ---------------------------------------------------------------- input

  private onKeyDown = (e: KeyboardEvent) => {
    // Any trusted gesture may be our only chance to un-suspend audio
    this.sound?.resume();
    const k = e.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
    if (this.cine && (k === "enter" || k === " ") && !e.repeat) {
      this.skipCinematic();
      return; // deliberately not added to this.keys — Space is the handbrake
    }
    this.keys.add(k);
    if (k === "f") this.tryFlash();
    if (k === "l" && !e.repeat) this.toggleHighBeam();
    if (k === "m" && !e.repeat && this.sound) {
      const muted = this.sound.toggleMute();
      this.events.onMessage(muted ? "Sound off" : "Sound on");
    }
    if (k === "h" && !e.repeat) this.sound?.hornOn();
    if (k === "b" && !e.repeat && this.music) {
      const on = this.music.toggle();
      this.events.onMessage(on ? "Music on" : "Music off");
    }
    if (k === "r" && !e.repeat && this.radio) {
      const { station, mode } = this.radio.next();
      // The Arabic name is the headline, the way every other place name
      // in this game is presented — this is a Kuwaiti radio. The track
      // goes underneath it, because a station that names what is playing
      // is a radio and one that does not is a mute button with steps.
      const playing = mode === "synth" ? this.music?.nowPlaying() : null;
      this.events.onMessage(
        `${station.ar} · ${station.name}`,
        mode === "direct"
          ? "Streaming outside the mix"
          : playing
            ? `${playing.track.ar} · ${playing.track.name}`
            : undefined
      );
    }
    if (k === "v" && !e.repeat) {
      const on = this.voice.toggle();
      this.events.onMessage(on ? "Voices on — الأصوات شغالة" : "Voices off — الأصوات مسكّرة");
      if (on) this.voice.speak("الأصوات شغالة", {}, "voices-on");
    }
    if (k === "g" && !e.repeat) {
      this.qualityLocked = true;
      this.setEffects(!this.bloomPass.enabled);
      this.events.onMessage(
        this.bloomPass.enabled ? "Glow & shadows on" : "Glow & shadows off"
      );
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    this.keys.delete(k);
    if (k === "h") this.sound?.hornOff();
  };

  /** Focus loss eats keyup events — release everything or the throttle
   *  sticks and the horn drones forever. */
  private onBlur = () => {
    this.keys.clear();
    this.touch = { throttle: 0, brake: 0, steer: 0, drift: false };
    this.sound?.hornOff();
  };

  private get throttle(): number {
    if (this.locked || this.cine || this.rollingStart) return 0;
    // A dry tank is not a penalty on the car, it is an engine that has
    // stopped running: no thrust, no note above idle, and no fuel burned
    // either, since there is none to burn. Cutting it here rather than
    // at the thrust means every consumer agrees — the sim, the sound and
    // the tacho all see a driver whose right foot has stopped mattering.
    if (this.outOfFuel) return 0;
    // The brake beats the gas, for the same reason in the same place.
    // Both held is how most people drive a keyboard, and the engine used
    // to go on pushing against the brakes: 102 m from 200 km/h instead
    // of 51. Below a jog they still fight, which is a burnout.
    return this.rawThrottle * (1 - gasCut(this.brake, this.player.speed));
  }
  /** What the driver is asking for, before the rolling start or the brake holds it back. */
  private get rawThrottle(): number {
    const key = this.keys.has("arrowup") || this.keys.has("w") ? 1 : 0;
    return Math.max(key, this.touch.throttle, this.pad.throttle);
  }
  /** What the driver asks of the brakes, on whatever they are holding.
   *  How much pedal that is, is solveFoot's to say: see updatePlayer. */
  private get brake(): number {
    return Math.max(this.brakeButton, this.brakeTrigger);
  }
  /** ...on a key or the glass, which have two positions, */
  private get brakeButton(): number {
    if (this.locked || this.cine) return 0;
    const key = this.keys.has("arrowdown") || this.keys.has("s") ? 1 : 0;
    return Math.max(key, this.touch.brake);
  }
  /** ...and on a trigger, which has all of them. */
  private get brakeTrigger(): number {
    return this.locked || this.cine ? 0 : this.pad.brake;
  }
  private get steer(): number {
    if (this.locked || this.cine) return 0;
    let s = 0;
    if (this.keys.has("arrowleft") || this.keys.has("a")) s -= 1;
    if (this.keys.has("arrowright") || this.keys.has("d")) s += 1;
    return THREE.MathUtils.clamp(s + this.touch.steer + this.pad.steer, -1, 1);
  }

  private get handbrake(): boolean {
    if (this.locked || this.cine) return false;
    const held = this.keys.has(" ") || this.touch.drift || this.pad.drift;
    // A hold carried through the film (key auto-repeat re-adds it) must
    // not drag the handbrake at the green flag — demand a fresh press.
    if (!held) this.handbrakeStale = false;
    return held && !this.handbrakeStale;
  }

  /**
   * Standard pad layout: left stick steers (deadzone + a gentle curve so
   * small corrections stay small), triggers drive, A = NOS, B = drift,
   * X = flash, LB = horn, Start = pause. Merged with keyboard/touch, so
   * plugging a pad in never disables anything else.
   */
  private pollGamepad(): void {
    const pads = typeof navigator !== "undefined" ? navigator.getGamepads?.() : null;
    const gp = pads ? Array.from(pads).find((p) => p && p.connected) : null;
    if (!gp) {
      if (this.padSeen) this.pad = { steer: 0, throttle: 0, brake: 0, drift: false, nos: false };
      this.padSeen = false;
      return;
    }
    this.padSeen = true;
    const edge = (i: number) => {
      const now = gp.buttons[i]?.pressed ?? false;
      const was = this.padButtons[i] ?? false;
      this.padButtons[i] = now;
      return now && !was;
    };

    if (!this.paused) {
      const x = gp.axes[PAD.steer] ?? 0;
      const dz = 0.15;
      this.pad.steer =
        Math.abs(x) < dz ? 0 : Math.sign(x) * Math.pow((Math.abs(x) - dz) / (1 - dz), 1.3);
      // Indices come from the one table the controls screen draws
      // from — see pads.ts. They used to sit here as literals with the
      // names in comments, which is a diagram that can drift.
      this.pad.throttle = gp.buttons[PAD.throttle]?.value ?? 0;
      this.pad.brake = gp.buttons[PAD.brake]?.value ?? 0;
      this.pad.nos = gp.buttons[PAD.nos]?.pressed ?? false;
      this.pad.drift = gp.buttons[PAD.drift]?.pressed ?? false;
      if (edge(PAD.flash)) this.tryFlash();
      if (edge(PAD.highBeam)) this.toggleHighBeam();
      if (edge(PAD.paint) && this.painterState?.ready) this.events.onPaintRequest?.();
      if (edge(PAD.sizeUp)) this.events.onSizeUpRequest?.();
      const hornNow = gp.buttons[PAD.horn]?.pressed ?? false;
      if (hornNow && !this.padButtons[PAD.horn]) this.sound?.hornOn();
      if (!hornNow && this.padButtons[PAD.horn]) this.sound?.hornOff();
      this.padButtons[PAD.horn] = hornNow;
    } else {
      this.pad = { steer: 0, throttle: 0, brake: 0, drift: false, nos: false };
      this.padButtons[PAD.flash] = gp.buttons[PAD.flash]?.pressed ?? false;
      this.padButtons[PAD.highBeam] = gp.buttons[PAD.highBeam]?.pressed ?? false;
      this.padButtons[PAD.horn] = gp.buttons[PAD.horn]?.pressed ?? false;
    }
    if (edge(PAD.pause)) {
      // Start: during the film it skips; otherwise the UI takes over
      if (this.cine) this.skipCinematic();
      else this.events.onPauseRequest?.();
    }
  }

  // ---------------------------------------------------------- touch API

  /** Drive from on-screen controls (phones, tablets, Steam Deck touch). */
  setTouchInput(v: Partial<{ throttle: number; brake: number; steer: number }>): void {
    if (v.throttle !== undefined) this.touch.throttle = THREE.MathUtils.clamp(v.throttle, 0, 1);
    if (v.brake !== undefined) this.touch.brake = THREE.MathUtils.clamp(v.brake, 0, 1);
    if (v.steer !== undefined) this.touch.steer = THREE.MathUtils.clamp(v.steer, -1, 1);
    this.sound?.resume();
  }

  /** Main beam on or off: L, D-pad up, or the touch button. */
  toggleHighBeam(): void {
    this.setHighBeam(!this.highBeam);
  }
  setHighBeam(on: boolean): void {
    this.highBeam = on;
    this.sound?.resume();
  }
  get highBeamOn(): boolean {
    return this.highBeam;
  }

  /** Touch equivalents of the keyboard actions. */
  touchFlash(): void {
    this.sound?.resume();
    this.tryFlash();
  }
  touchDrift(on: boolean): void {
    this.touch.drift = on;
    this.sound?.resume();
  }
  touchNos(on: boolean): void {
    if (on) this.keys.add("n");
    else this.keys.delete("n");
  }
  touchHorn(on: boolean): void {
    if (on) this.sound?.hornOn();
    else this.sound?.hornOff();
  }

  // ---------------------------------------------------------------- spawning

  private spawnTraffic(count: number): void {
    for (let i = 0; i < count; i++) {
      // Patrol cars, as a share of the traffic rather than as a system
      // of their own. They are civilians with a livery and a bar: they
      // hold a lane and keep to the speed the rest of the road keeps —
      // until somebody races past one.
      //
      // This block used to end: "A pursuit is a gameplay system — a
      // wanted level, a chase AI, somewhere to be caught — and none of
      // that is what 'police cars on the road' means. It is not here,
      // and it is not half here either." That was the right rule and it
      // is kept here rather than deleted, because it is the
      // specification the pursuit in police.ts was written against: the
      // whole of ONE behaviour, not a slice of three. A patrol car
      // notices, comes after you, and gives up. There is no wanted
      // level, no arrest and nowhere to be caught, and none of those are
      // missing — a chase you can win by driving is a complete thing.
      //
      // Every ninth car, so no two land in the same stretch: five over
      // 46. Of those, every other one is out on a call with its bar
      // running; the rest are dark, because most of the patrol cars you
      // pass at night are.
      const police = i % 9 === 4;
      const onCall = police && Math.floor(i / 9) % 2 === 0;
      // And SUVs, because until now every civilian was the street
      // saloon and the road this game is set on is not a road of
      // saloons. Every fourth car that is not a patrol car, which puts
      // eleven of them across the 46: enough that you are never far
      // from one, not so many that the saloon stops being the road's
      // default.
      const suv = !police && i % 4 === 1;
      // Patrol cars come on both shells. The saloon is the patrol car;
      // every third one is the SUV, which is what the highway patrol
      // runs for the barrier work and the sand — the livery, the bar
      // and the furniture are all placed off the shell they are on
      // (cars.ts, wearsPolice), so there is no second patrol car to
      // keep in step.
      const policeSuv = police && Math.floor(i / 9) % 3 === 2;
      const style = suv || policeSuv ? "suv" : "sedan";
      const mesh = this.trackCar(
        createCar({
          body: police ? POLICE.silver : TRAFFIC_COLORS[i % TRAFFIC_COLORS.length],
          livery: police ? "police" : undefined,
          style,
          simple: true,
          // Every player, rival and menu-preview car is fitted to a real
          // lengthM (see createCar); without one a shell falls back to
          // STYLE_SCALE's flat, unfitted multiplier — "the fallback for
          // a shell built without a length: traffic, and the showroom
          // capture tool," per its own comment. That flat multiplier was
          // never measured against anything, so traffic sat at a
          // different, made-up size from every real car on the road.
          // STYLE_REAL.sedan.l is this codebase's own canonical real
          // sedan length — the same 4.7 m the gtr/rx7/etc. proportion
          // law is built against — not a new number.
          lengthM: STYLE_REAL[style].l,
        })
      );
      // Space the bars. The builder cannot do this — every patrol car is
      // the same white, so anything it derives put all five in perfect
      // lockstep, which is the one thing a street full of real ones
      // never is. The golden angle, for the same reason the palm fronds
      // use it: no two land on the same beat.
      const pol = mesh.userData.police as { phase: number } | undefined;
      if (pol) pol.phase = ((i * 0.61803) % 1) * 0.94;
      this.scene.add(mesh);
      this.traffic.push({
        // Civilians are the street sedan with nothing bolted on — the
        // softest car the game builds, and the one that should visibly
        // take a set through the corners you thread them at.
        body: newAiBody(rollMaxFor(style)),
        mesh,
        s: this.track.wrap(120 + (i / count) * this.track.length),
        lat: LANES[i % LANES.length],
        speed: 21 + Math.random() * 9, // 75–108 km/h
        steerVis: 0,
        accel: 0,
        brakeVis: 0,
        lamp: 0,
        rigDt: 0,
        onCall,
        chase: 0,
        homeLat: LANES[i % LANES.length],
        homeSpeed: 0,
        homeOnCall: onCall,
      });
    }
  }

  private spawnRival(): void {
    if (this.rival) {
      this.untrackCar(this.rival.mesh);
      this.scene.remove(this.rival.mesh);
      this.rival = null;
    }
    if (this.rivalIndex >= RIVALS.length) return;
    const def = RIVALS[this.rivalIndex];
    // The showroom entry for the machine they brought. It was already
    // being looked up for the length; it carries the body kit too, and a
    // rival turning up in an unmodified version of a car the showroom
    // sells with arches on it is the wrong car.
    const rivalCar = rivalCarOf(def);
    const mesh = this.trackCar(
      createCar({
        body: def.bodyColor,
        accent: def.accentColor,
        style: def.bodyStyle,
        spoiler: def.bodyStyle === "gtr",
        underglow: def.accentColor,
        // Built as far as its class is built — arches, aero and all.
        // These are the cars you spend the game looking at from a metre
        // away at 200 km/h, and until now they were the only cars in the
        // game wearing nothing at all.
        kit: rivalCar?.kit,
        raceKit: rivalCar?.kit === "attack",
        // And in the finish it is sold in. The Falcon 720 is matte on
        // its showroom card and was gloss on the road, because nothing
        // passed the finish through — the same two-answers problem the
        // length note below is about.
        finish: rivalCar?.finish,
        // A rival runs a livery. Racing numbers come from the roster
        // position so two rivals never wear the same one.
        stickers: true,
        stickerNumber: 20 + this.rivalIndex,
        name: rivalCarName(def),
        // The machine they actually bring, at the length it actually is.
        // A rival's car is named on their card and sold in the showroom;
        // building it a different size from the one you can buy is two
        // answers to the same question.
        lengthM: rivalCar?.lengthM,
        widthMul: rivalCar?.widthMul,
        // A rival whose machine is an imported whole model wears that body too.
        whole: rivalCar?.whole,
        wholePackWheels: rivalCar?.wholePackWheels,
      })
    );
    this.scene.add(mesh);
    this.rival = {
      // The rival leans as the car they brought does: a race-kitted
      // coupe stiff, the saloon soft. Not the player's build — a rival
      // does not inherit your coilovers because you own the same model.
      body: newAiBody(rollMaxFor(rivalCar?.style, rivalCar?.kit), diveMaxFor(rivalCar?.trike)),
      def,
      mesh,
      s: this.track.wrap(this.player.s + 260),
      lat: LANES[2],
      targetLat: LANES[2],
      speed: 27,
      sp: 100,
      state: "cruise",
      steerVis: 0,
      throttleVis: 0,
      brakeVis: 0,
      braking: false,
      lamp: 0,
      tune: showroomTune(def.carId ?? CARS[CARS.length - 1].id),
    };
  }

  // ---------------------------------------------------------------- battle

  /** Headlight flash. Three inside 3 s while alongside a rival issues a
   *  challenge — the TXR ritual: reveal, size each other up, answer. */
  private tryFlash(): void {
    const r = this.rival;
    if (!r || this.inBattle || this.locked || this.challengePending || this.cine) return;
    if (!this.racingOpen()) {
      // Flashing outside the hours does what flashing at a stranger on a
      // motorway does: the lamps blink and nothing else happens.
      this.flashHeadlights();
      this.events.onMessage(
        this.timeHours < GameEngine.RACE_CLOSE_H
          ? "Nobody races before midnight"
          : "The night is over — racing opens again at midnight"
      );
      return;
    }
    // A live duel is refereed on the wall clock by the hub — pausing into
    // the setup card + film mid-duel would forfeit it.
    if (this.duel) return;
    if (r.state !== "cruise") return;
    const gap = this.track.deltaAhead(this.player.s, r.s);
    if (gap < 2 || gap > FLASH_RANGE) return;

    const now = performance.now();
    if (now > this.flashWindowUntil) this.flashCount = 0;
    this.flashWindowUntil = now + 3000;
    this.flashCount++;
    this.flashHeadlights();
    this.sound?.flashClick();

    if (this.flashCount >= 3) {
      this.flashCount = 0;
      this.issueChallenge();
    }
  }

  private playerCard(): DriverCard {
    let name = "You";
    let country = "Kuwait";
    let flag = "🇰🇼";
    try {
      const raw = localStorage.getItem("gulf-road-nights-profile");
      if (raw) {
        const p = JSON.parse(raw);
        if (typeof p.name === "string" && p.name.trim()) name = p.name.trim();
        if (typeof p.country === "string" && p.country.trim()) country = p.country.trim();
        if (typeof p.flag === "string" && p.flag.trim()) flag = p.flag.trim();
      }
    } catch {}
    // The crew you actually built, not the word "Privateer".
    //
    // teams.ts makes a crew a local identity saved beside the garage —
    // you build one, it goes on your car — and this card, which is what
    // the challenge screen and both cinematic plates read, answered
    // "Privateer" unconditionally. So a player with a crew, a tag and an
    // emblem was still introduced as crewless on the one screen where
    // the two cars are put side by side. Privateer is the fallback for
    // somebody who genuinely flies alone, which is what it always should
    // have been.
    const crew = loadCrew();
    return {
      name,
      arabicName: "أنت",
      crew: crew?.name ?? "Privateer",
      crest: crew?.logo ?? null,
      level: levelInfo(loadProfileStats().xp).level,
      country,
      flag,
      color: this.tune.paint,
      car: this.tune.carName,
    };
  }

  /**
   * The driver alongside, in full — or null when there is nobody close
   * enough to read, which is what greys the prompt out.
   *
   * Deliberately unavailable in a battle: mid-race is not when you size
   * somebody up, and a full-screen card over a duel is a pause button
   * with extra steps.
   */
  /**
   * The gearchange as a pulse for the driver's hand: 0 at rest, rising
   * to +1 (upshift) or -1 (downshift) in the MIDDLE of the shift window
   * and back to 0 by its end. sin(pi * progress) over the same shiftT
   * the revs are blended on, so the hand and the needle move to one
   * clock. Zero outside a shift — most frames — and the solver skips
   * the lever entirely at zero.
   */
  private shiftPulse(): number {
    if (this.shiftT <= 0) return 0;
    const total = this.shiftUp ? HANDLING.shiftUpTime : HANDLING.shiftDownTime;
    const k = Math.min(1, Math.max(0, 1 - this.shiftT / total));
    return Math.sin(Math.PI * k) * (this.shiftUp ? 1 : -1);
  }

  /** Somebody on the road said something. The HUD owns the feed; the
   *  cue belongs to the engine because the engine owns the mixer, and a
   *  UI reaching into a private SoundEngine to make one pip is how a
   *  mixer stops being one thing. */
  chatBlip(): void {
    this.sound?.chatBlip();
  }

  sizeUpRival(): RivalDossier | null {
    const r = this.rival;
    if (!r || this.inBattle || this.cine || this.locked) return null;
    const gap = this.track.deltaAhead(this.player.s, r.s);
    if (Math.abs(gap) > SIZE_UP_RANGE) return null;
    const def = r.def;
    const machine = rivalCarOf(def);
    return {
      name: def.name,
      arabicName: def.arabicName,
      crew: def.crew,
      crest: def.crest ?? null,
      area: def.area,
      country: def.country ?? "Kuwait",
      flag: def.flag ?? "🇰🇼",
      car: rivalCarName(def),
      lengthM: machine?.lengthM ?? null,
      topSpeedKmh: def.topSpeedKmh,
      order: RIVALS.indexOf(def) + 1,
      total: RIVALS.length,
      beaten: this.rivalIndex > RIVALS.indexOf(def),
      taunt: def.taunt,
      color: def.bodyColor,
      accent: def.accentColor,
      gap: Math.round(gap),
    };
  }

  private rivalCard(def: RivalDef): DriverCard {
    return {
      name: def.name,
      arabicName: def.arabicName,
      crew: def.crew,
      crest: def.crest ?? null,
      level: RIVALS.indexOf(def) + 1,
      country: def.country ?? "Kuwait",
      flag: def.flag ?? "🇰🇼",
      color: def.bodyColor,
      car: rivalCarName(def),
    };
  }

  /** Both cars reveal, then the race-setup screen opens: the player
   *  picks the car and the stake before the rival is asked. */
  private issueChallenge(): void {
    const r = this.rival;
    if (!r) return;
    this.challengePending = true;
    this.flashRival(r);
    this.sound?.battleSting();

    // Pace is judged at the moment of the flash, before the game pauses
    this.challengePace = Math.max(r.speed * 0.85, 8);
    this.challengeAccepted = this.player.speed >= this.challengePace;

    // Bigger names play for bigger money
    const garage = loadGarage();
    const rivalCeiling = 1000 * Math.pow(2, this.rivalIndex);
    const maxWager = Math.max(0, Math.min(garage.kd, rivalCeiling));

    this.setPaused(true);
    this.events.onChallenge?.(
      this.playerCard(), this.rivalCard(r.def), maxWager, r.def.distance
    );
  }

  /**
   * The website's sample race (src/app/(en)/demo): the first rival, at a
   * pace the caller sets, over a stated length, with no stake and no
   * challenge first. From the rolling start on it is the game's own race:
   * the same SP fight, the same finish and the same result screen. Nothing
   * here decides what the result means for a career; the caller keeps the
   * career storage out of the way (src/demo/sandbox.ts).
   */
  startSampleRace(opts: { distanceId: string; rivalKmh: number }): void {
    if (this.disposed || this.inBattle || this.cine) return;
    if (!this.rival) this.spawnRival();
    const r = this.rival;
    if (!r || r.state !== "cruise") return;
    this.wager = 0;
    this.raceDistanceId = distanceById(opts.distanceId).id;
    this.raceDistanceM = distanceMetres(this.raceDistanceId);
    this.sampleRivalSpeed = opts.rivalKmh / KMH;
    this.startBattle(r, true);
  }

  /** UI callback: the player confirmed a car, a stake and a length. */
  confirmChallenge(wager: number, carId?: string, distanceId?: string): void {
    const r = this.rival;
    if (!r || !this.challengePending) return;

    if (carId) {
      const g = loadGarage();
      if (g.cars.includes(carId) && g.car !== carId) {
        g.car = carId;
        saveGarage(g);
        this.applyGarage();
      }
    }
    this.wager = Math.max(0, Math.round(wager));
    // An unknown id falls back to the standard length rather than to
    // zero: a race with no distance would end on its first frame.
    this.raceDistanceId = distanceById(distanceId ?? r.def.distance).id;
    this.raceDistanceM = distanceMetres(this.raceDistanceId);
    this.setPaused(false);

    this.challengeTimers.push(
      setTimeout(() => {
        if (this.disposed || !this.rival) return;
        const rv = this.rival;
        this.challengePending = false;
        if (this.challengeAccepted) {
          this.events.onChallengeResult?.(
            true,
            this.wager > 0 ? `Stakes: ${this.wager} KD each` : "Pride only"
          );
          this.beginBattleCinematic(rv);
        } else {
          this.wager = 0;
          this.events.onChallengeResult?.(
            false,
            `Keep pace with them — ${Math.round(this.challengePace * KMH)} km/h or better`
          );
          this.voice.speak(
            rv.def.rejectLine ?? "مو الحين",
            rv.def.voice,
            `${rv.def.id}-reject`
          );
        }
      }, 2200)
    );
  }

  /** UI callback: the player backed out of the race setup. */
  cancelChallenge(): void {
    this.challengePending = false;
    this.wager = 0;
    this.setPaused(false);
  }

  /**
   * Re-read the garage and rebuild the car. Public so the UI can open the
   * garage mid-session and have the change take effect immediately.
   */
  refreshGarage(): void {
    this.applyGarage();
  }

  /** Point the player's paint at the live probe (or back at the baked
   *  environment when the probe is off for performance). */
  /**
   * Rebuild the paint's reflection probe at a new face resolution.
   * This used to say 128 was plenty at 1080p and only 4K needed more.
   * Measured, it is not: at 128 the lamp streaks are probe texels
   * smeared by the PMREM blur across a third of the bodywork at a
   * 1100 px frame, never mind 4K — see the sweep on the constructor's
   * target. The probe is the ceiling on how sharp a clearcoat can read,
   * whatever the lacquer's roughness says.
   */
  private setProbeResolution(size: number): void {
    if (this.cubeRT.width === size) return;
    const previous = this.cubeRT;
    const floatOk =
      this.renderer.extensions.has("EXT_color_buffer_float") ||
      this.renderer.extensions.has("EXT_color_buffer_half_float");
    this.cubeRT = new THREE.WebGLCubeRenderTarget(size, {
      generateMipmaps: false,
      minFilter: THREE.LinearFilter,
      type: floatOk ? THREE.HalfFloatType : THREE.UnsignedByteType,
    });
    this.scene.remove(this.cubeCam);
    this.cubeCam = new THREE.CubeCamera(0.5, PROBE_FAR, this.cubeRT);
    this.scene.add(this.cubeCam);
    // Re-point the paint at the new target before dropping the old one,
    // or the material spends a frame sampling a disposed texture.
    this.applyLiveReflections();
    previous.dispose();
  }

  /** Racing number for the sticker pack — stable per machine, so the
   *  Kaiju is always the same car on the door no matter the paint. */
  private stickerNumber(): number {
    return doorNumberFor(this.tune.carId);
  }

  /**
   * Dress one car's paint and metal with the current reflection policy.
   *
   * Every car on the road gets the SAME source and the same gains, which
   * is the only way they can be guaranteed to match. Only the player's
   * car used to be dressed at all; rivals, traffic and other players ran
   * on the materials' own defaults against the baked environment, and
   * the two setups do not land in the same place. Measured on one car
   * under one camera, swapping only these settings: the player's tuned
   * pair clipped 14 pixels of the frame, the untuned one every other car
   * was wearing clipped 72 and sat 11% brighter overall. The hero car
   * was the only one on the street that was not blown out.
   *
   * Sharing the player's probe with traffic reflects the player's
   * surroundings on a car fifty metres away, which is wrong in principle
   * and invisible in practice: it is the same road, the same lamps and
   * the same sky, at a resolution where the paint shows a smear of
   * sodium rather than a picture of anything.
   */
  private dressReflections(group: THREE.Object3D): void {
    // The player's car is built before the probe exists, so this runs
    // once with nothing to point at; applyLiveReflections dresses every
    // car again as soon as the target is up.
    const live = this.liveReflections && this.cubeRT ? this.cubeRT.texture : null;
    // The baked environment is bound EXPLICITLY when the probe is off,
    // never left as null. three's WebGLRenderer (r184, as shipped)
    // replaces a material's envMapIntensity with
    // scene.environmentIntensity whenever material.envMap is null and the
    // scene has an environment — so with the probe off, every gain below
    // was thrown away on the GPU and the paint ran at the scene's 1.0 (or
    // the dusk dip) in every finish: gloss never got its 1.5, matte
    // mirrored as hard as gloss with its 0.3 dropped, and the rims and
    // chrome lost their own gains. That was Balanced, Battery, Auto's
    // performance fallback and the menu. tests/vfx.mjs read the material's
    // property, which was right, and passed. Pointing envMap at the same
    // texture costs nothing: it is what the shader was sampling anyway.
    // (Every other material leaning on scene.environment has the same
    // property; only the cars' reflection policy is handled here.)
    const env = live ?? this.scene.environment;
    const body = group.userData.bodyMat as THREE.MeshPhysicalMaterial | undefined;
    if (body) {
      // A new program only when the source actually changes — the daylight
      // dip re-dresses every car as the hour moves, and that has to stay
      // a uniform write.
      if (body.envMap !== env) {
        body.envMap = env;
        body.needsUpdate = true;
      }
      // 2.1 on BOTH tiers. This was 1.35 on the live probe, on a clipping
      // argument recorded on the rims below — and measured on the road at
      // night the argument does not bind: swept 1.35 / 1.7 / 2.1 / 2.6 on
      // navy gloss at metalness 0.95, clipping was 0.00% at every gain.
      // What 1.35 was actually doing was making the tier that costs more
      // reflect LESS — the probe sees the real lamps at about 2.6x white
      // where the static sky's synthetic ones sit at 8.5x, and sampling
      // the dimmer environment at the lower gain compounded it. At 2.1
      // the probe lifts 13.1% of the paint by more than 25 (7.4% before)
      // and the bright end goes from 109 to 120. The rims keep their own
      // 1.9x on top for the same reason they always had it.
      // 2.1 is the GLOSS gain. Written here as a flat 2.1 it overwrote
      // the 1.5 * envScale createCar had already set, so satin's 0.62 and
      // matte's 0.3 never reached the material and every finish in the
      // shop mirrored the street like lacquer. The finish's own scale
      // rides on the group; multiply by it. One policy still dresses
      // every car — the same number times the finish it wears — which
      // is what tests/vfx.mjs holds it to.
      //
      // On the baked environment it is BAKED_PAINT_GAIN, createCar's own
      // 1.5, times the dawn/dusk dip applyDaylight puts on the scene —
      // the dip hides the day/night swap, and an explicit envMap no
      // longer inherits it from the scene, so it is carried here.
      const gain = live ? 2.1 : BAKED_PAINT_GAIN * this.envDip;
      body.envMapIntensity = gain * ((group.userData.envScale as number | undefined) ?? 1);
    }
    // The rims, chrome and brake discs mirror the same world the paint
    // does. Higher gain than the paint: the probe is mostly night sky,
    // and a near-pure metal goes black under it — the lamps it does
    // carry need amplifying for the alloy to read as alloy. On the baked
    // environment, their own gain times the dip — which is what they were
    // always written to get, and never did while envMap was null.
    const metals = group.userData.reflectMats as
      | THREE.MeshStandardMaterial[]
      | undefined;
    for (const m of metals ?? []) {
      const base = (m.userData.baseEnvIntensity as number) ?? 1.5;
      if (m.envMap !== env) {
        m.envMap = env;
        m.needsUpdate = true;
      }
      m.envMapIntensity = live ? base * 1.9 : base * this.envDip;
    }
  }

  /** Start dressing this car, and dress it now. */
  private trackCar<T extends THREE.Object3D>(group: T): T {
    this.carGroups.add(group);
    this.dressReflections(group);
    return group;
  }

  /** Stop dressing a car that is being disposed — its materials are
   *  about to go, and a policy change must not reach into them. */
  private untrackCar(group: THREE.Object3D | null | undefined): void {
    if (group) this.carGroups.delete(group);
  }

  /**
   * Small parts of distant cars, not drawn.
   *
   * Every car is ~90 meshes and ~90,000 triangles of detail — badges,
   * seams, wipers, lamp internals, a driver with fingers — and all 46
   * traffic cars were drawn in full wherever they were. Measured on the
   * city leg at 960x540: 5,713 draw calls and 6.8 M triangles a frame,
   * 4,300 of the 5,400 meshes and 4.2 M of the triangles being cars, most
   * of them hundreds of metres away and a few pixels across.
   *
   * A part is drawn while it covers at least LOD_MIN_PX across on screen:
   * its bounding sphere's diameter, through the camera's focal length, at
   * this car's distance. The body shell is never dropped, so a far car is
   * always its silhouette. Parts are moved to a layer the cameras do not
   * render rather than hidden, because `visible` belongs to the game —
   * brake lights, lamp glows and cars waiting for their first snapshot
   * all switch it — and this must not fight any of them. The part list
   * is rebuilt every couple of seconds per car, so meshes that arrive
   * later (a hero car's grille refitted to its authored shell) join it.
   */
  private lodFrame = 0;
  /** Off draws every part of every car — for A/B against the cull. */
  carLod = true;
  private applyCarLod(): void {
    if (!this.carLod) {
      for (const g of this.carGroups) {
        for (const [m] of (g.userData.lodParts as Array<[THREE.Mesh, number]> | undefined) ?? []) m.layers.set(0);
      }
      return;
    }
    const cam = this.camera;
    const size = this.renderer.getDrawingBufferSize(this.lodSize);
    const focal = size.y / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
    this.lodFrame++;
    for (const g of this.carGroups) {
      let parts = g.userData.lodParts as Array<[THREE.Mesh, number]> | undefined;
      if (!parts || this.lodFrame - (g.userData.lodAt as number) > LOD_REBUILD_FRAMES) {
        parts = [];
        const scale = new THREE.Vector3();
        g.updateMatrixWorld(true);
        g.traverse((o) => {
          const m = o as THREE.Mesh;
          if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || m.userData.shell) return;
          // Anything that gives off light stays: at night a distant car
          // IS its lamps — a pair of points a kilometre off — and a lens
          // is small enough to be dropped at a hundred metres by size.
          if (emitsLight(m.material)) return;
          if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
          m.getWorldScale(scale);
          const r = m.geometry.boundingSphere!.radius * Math.max(scale.x, scale.y, scale.z);
          parts!.push([m, r]);
        });
        g.userData.lodParts = parts;
        // Staggered, so every car does not rebuild on the same frame.
        g.userData.lodAt = this.lodFrame - Math.floor(Math.random() * LOD_REBUILD_FRAMES);
      }
      g.getWorldPosition(this.lodPos);
      const d = Math.max(0.1, this.lodPos.distanceTo(cam.position));
      const k = (2 * focal) / d;
      for (const [m, r] of parts) {
        const show = r * k >= LOD_MIN_PX;
        if (show !== m.layers.isEnabled(0)) m.layers.set(show ? 0 : LOD_HIDDEN_LAYER);
      }
    }
  }
  private lodSize = new THREE.Vector2();
  private lodPos = new THREE.Vector3();

  private applyLiveReflections(): void {
    // The lacquer's sharpest roughness follows the cube it is reading:
    // three's 0.0525 on the baked bake and on a 256 probe, 0.038 on
    // Ultra's 512 — see PAINT_UNIFORMS in cars.ts. One shared uniform, so
    // every car moves with it and nothing recompiles.
    PAINT_UNIFORMS.uCcFloor.value = clearcoatFloorFor(
      this.liveReflections && this.cubeRT ? this.cubeRT.width : null
    );
    for (const g of this.carGroups) this.dressReflections(g);
  }

  /** Rebuild the player car after a garage change (new model, paint, mods). */
  /**
   * The pumps.
   *
   * A forecourt fills the car if it is standing on one, off the through
   * lanes and slow enough to be stopping rather than passing. No button:
   * a petrol station is a place you go, and arriving is the input.
   *
   * Petrol is charged in fils as it flows — Kuwait's 91 at 85 fils a
   * litre — rather than billed in a lump at the end, so pulling away
   * half-full costs exactly the half tank that went in. A full 60-litre
   * tank is about five KD, which against a rival purse of several
   * hundred is what it should be: an errand, not a tax.
   */
  private updatePump(dt: number): void {
    const p = this.player;
    const near = STATIONS.find(
      (st) => Math.abs(this.track.deltaAhead(st.s, p.s)) < FORECOURT.halfSpan
    );
    // On the apron: past the through lanes, and slow.
    const onApron = !!near && p.lat > ROAD_HALF_WIDTH - 0.5;
    const stopped = p.speed * KMH < PUMP_MAX_KMH;
    if (!near || !onApron) {
      if (this.pumpOwed > 0) this.chargeForFuel();
      this.pumpState = null;
      return;
    }
    const capacity = this.tune.tankLitres;
    let filling = false;
    if (stopped && this.fuel < capacity - 0.01) {
      const litres = Math.min(PUMP_LITRES_PER_SEC * dt, capacity - this.fuel);
      this.fuel += litres;
      this.pumpOwed += litres * FUEL_FILS_PER_LITRE * 0.001;
      filling = true;
      if (this.outOfFuel && this.fuel > 0.5) {
        this.outOfFuel = false;
        this.events.onMessage("Fuelled — عبّينا", "Back on the road");
      }
    }
    this.pumpState = {
      litres: this.fuel,
      capacity,
      costKd: (capacity - this.fuel) * FUEL_FILS_PER_LITRE * 0.001,
      filling,
    };
    // Bank the bill once a whole fils has accumulated, so a long fill
    // does not write to storage sixty times a second.
    if (this.pumpOwed >= 0.05) this.chargeForFuel();
  }

  /**
   * The painter's bay.
   *
   * Unlike the pump, arriving is not the input. Filling is passive and
   * can just happen; a colour picker takes the wheel, and a menu that
   * opens because you slowed down near a building is a menu that opens
   * by accident. So this only says whether the car is in the bay and
   * whether it has stopped there — the prompt and the key are the UI's,
   * and nothing else may have the wheel when it is offered.
   */
  private updatePainter(): void {
    const p = this.player;
    const shop = PAINT_SHOPS.find(
      (sh) => Math.abs(this.track.deltaAhead(sh.s, p.s)) < PAINT_BAY.bayHalf
    );
    // Under the roof: past the through lanes, which end at lat 7.
    const inBay = !!shop && p.lat > ROAD_HALF_WIDTH + 1.5;
    if (!inBay) {
      this.painterState = null;
      return;
    }
    const stopped = p.speed * KMH < PUMP_MAX_KMH;
    this.painterState = { ready: stopped && !this.inBattle && !this.cine && !this.locked };
  }

  private chargeForFuel(): void {
    const owed = this.pumpOwed;
    this.pumpOwed = 0;
    if (owed <= 0) return;
    this.saveFuel();
    addKd(-owed);
  }

  /** Persist the tank against the car that burned it. */
  private saveFuel(): void {
    try {
      setFuel(this.fuel, this.tune.carId);
    } catch {}
  }

  /**
   * Re-light the car for whatever bulb is fitted.
   *
   * The SpotLights are built once in the constructor and live for the
   * session, so buying a bulb has to reach them here — the alternative,
   * a comment promising that applyGarage rebuilds the lamps, was written
   * first and was not true.
   *
   * lampRest is rewritten with them: every flash and every dip is
   * measured from those numbers, so leaving them at the halogen values
   * would have the car dip back to a beam it no longer has.
   */
  private applyBulb(): void {
    this.lampsStruck = performance.now() / 1000;
    const bulb = BULBS[this.tune.bulb];
    const color = bulbColor(this.tune.bulb);
    this.headlightBase = LOW_BEAM.candela * bulb.intensity;
    this.lampRest.angle = 0.32 * bulb.angle;
    this.lampRest.reach = 95 * bulb.reach;
    // The beam's shape is the bulb's too: a projector's sharper line, and
    // a longer throw's narrower spread (lowbeam.ts reads BULBS).
    this.cookieLow = bakeCookie(this.tune.bulb, "low");
    this.cookieMain = bakeCookie(this.tune.bulb, "main");
    this.beamBlend = -1;
    this.writeBeamCookie(0);
    for (const lamp of [this.headlight, this.headlightR]) {
      if (!lamp) continue;
      lamp.color.setHex(color);
      lamp.distance = this.lampRest.reach;
    }
    this.beamMat?.color.setHex(color);
    this.applyLampOutput();
  }

  /**
   * The cookie both lamps project, `k` of the way from dipped to main
   * beam. Rewritten only when k has moved by a byte's worth, so a lamp
   * left on either beam costs nothing; a flash or the stalk is half a
   * megabyte a frame for the fifth of a second it takes.
   */
  private writeBeamCookie(k: number): void {
    const q = Math.round(Math.min(1, Math.max(0, k)) * 255);
    if (q === Math.round(this.beamBlend * 255)) return;
    this.beamBlend = q / 255;
    const d = this.beamCookie.image.data as Uint8Array;
    const lo = this.cookieLow, hi = this.cookieMain;
    if (q === 0) d.set(lo);
    else if (q === 255) d.set(hi);
    else {
      for (let i = 0; i < d.length; i += 4) {
        const v = lo[i] + Math.round(((hi[i] - lo[i]) * q) / 255);
        d[i] = d[i + 1] = d[i + 2] = v;
      }
    }
    this.beamCookie.needsUpdate = true;
  }

  private applyGarage(): void {
    // Bank what the car being put away has left, before the new one's
    // tank is read. `this.tune` is still the old machine at this point,
    // which is exactly why this line goes first.
    this.saveFuel();
    const g = loadGarage();
    this.tune = computeEffects(g);
    // A different car is a different tank. Reading it here — rather than
    // carrying the old car's litres across — is what stops a swap into
    // the pickup from inheriting the hatchback's range.
    this.fuel = fuelOf(g);
    this.outOfFuel = this.fuel <= 0;
    this.applyBulb();
    const contact = this.carBody.userData.contact as THREE.Object3D | undefined;
    if (contact) this.playerMesh.remove(contact);
    this.playerMesh.remove(this.carBody);
    // The old car is gone for good — release its per-car materials, or a
    // player cycling paints leaks a shader program per visit. Geometries
    // and module-shared materials stay (other cars still use them).
    // Out of the reflection registry before its materials are released.
    this.untrackCar(this.carBody);
    for (const key of ["bodyMat", "tailMat", "tailCoreMat", "headMat"] as const) {
      (this.carBody.userData[key] as THREE.Material | undefined)?.dispose();
    }
    this.carBody = this.trackCar(
      createCar({
        body: this.tune.paint,
        accent: this.tune.accent ?? 0x007a3d,
        stripes: this.tune.stripes,
        style: this.tune.bodyStyle,
        underglow: this.tune.glow ?? undefined,
        spoiler: this.tune.spoiler,
        goldRims: this.tune.goldRims,
        rims: this.tune.rims,
        livery: this.tune.livery,
      trike: this.tune.trike,
      whole: this.tune.whole,
      wholePackWheels: this.tune.wholePackWheels,
        face: this.tune.face,
        tyreSticker: this.tune.tyreSticker,
        engineCover: this.tune.engineCover ?? undefined,
        carbon: this.tune.carbon,
        raceKit: this.tune.raceKit,
        kit: this.tune.kit,
        headlamps: this.tune.headlamps,
        tint: this.tune.tint,
        tintFilm: this.tune.tintFilm,
        finish: this.tune.finish,
        trimGloss: this.tune.trimGloss,
        stickers: this.tune.stickers,
        fullStripe: this.tune.fullStripe,
        stickerNumber: this.stickerNumber(),
        name: this.tune.carName,
        nameAr: this.tune.carNameAr,
        lengthM: this.tune.lengthM,
        widthMul: this.tune.widthMul,
        crew: this.tune.crew ?? undefined,
        exhaust: this.tune.exhaust,
      })
    );
    this.carBody.userData.onWholeCar = () => this.refitToCar();
    this.playerMesh.add(this.carBody);
    const newContact = this.carBody.userData.contact as THREE.Object3D | undefined;
    // Same scale carry as the first build — see the note there.
    if (newContact) {
      newContact.scale.copy(this.carBody.scale);
      this.playerMesh.add(newContact);
    }
    // The in-car rig hung off the old shell and went with it.
    this.buildViewRig();
    this.fitLampsToCar();
    this.sound?.setEngine(this.tune.engine);
    this.sound?.configureAspiration(
      this.tune.aspiration === "super" ? "super" : this.tune.boostMult > 0 ? "turbo" : "none"
    );
    this.sound?.setHorn(this.tune.lengthM);
    const ex = this.tune.exhaust;
    this.sound?.setExhaust(ex.pitch, ex.rasp, ex.loud, ex.tone);
  }

  /**
   * The short pre-battle film: slow-motion orbit of the rival's machine,
   * a side pass of yours, then the camera falls back into the chase and
   * the fight is on. Skippable; reduced motion goes straight to battle.
   */
  private beginBattleCinematic(r: Rival): void {
    const reduced =
      typeof document !== "undefined" &&
      (document.documentElement.dataset.reducedMotion === "1" ||
        (typeof matchMedia !== "undefined" &&
          matchMedia("(prefers-reduced-motion: reduce)").matches));
    if (reduced || !this.events.onCinematic) {
      this.startBattle(r);
      return;
    }
    const headMat0 = this.carBody.userData.headMat as THREE.MeshStandardMaterial | undefined;
    const glows0 = (this.carBody.userData.headGlowMats as THREE.SpriteMaterial[]) ?? [];
    // Nothing of this film's settle has been drawn yet: a skip before it
    // is a cut, whatever the previous film left behind.
    this.cineShownT = -1;
    this.cine = {
      start: performance.now(),
      r,
      hits: 0,
      lamps: {
        spot: this.headlight.intensity,
        off: this.headlightR.intensity,
        emissive: headMat0?.emissiveIntensity ?? 0,
        glow: glows0.map((m) => m.opacity),
        beam: this.beamMat?.opacity ?? 0,
      },
    };
    // The intro line plays over the film instead of after it
    this.voice.speak(r.def.lines.intro, r.def.voice, `${r.def.id}-intro`);
    this.events.onCinematic(true, this.rivalCard(r.def), this.wager, this.playerCard());
  }

  /** How long the pre-race film runs, seconds.
   *
   *  Published so the exporter can ask rather than assume: it has to
   *  know how many frames to render, and a hard-coded 14 there would be
   *  a fourth place the timeline is written down and the first one to
   *  go stale. */
  get cineLength(): number {
    return CINE_LEN;
  }

  /** UI callback: the player tapped through the intro film. */
  skipCinematic(): void {
    if (this.cine) this.endCinematic();
  }

  private endCinematic(): void {
    const r = this.cine?.r ?? null;
    // The film time of the last frame the film actually DREW, not the wall
    // clock. They differ when the tab was hidden: rAF stops, the player
    // comes back three seconds later, and the wall clock says the settle
    // shot is finished when the camera is still on the flank shot it was
    // showing when they left — with cineLook left over from the previous
    // film. Handing over from there sweeps the camera in from beside the
    // car and aims it, for a few frames, at wherever the last film ended.
    const filmT = this.cineShownT;
    // Lamps home before anything else: a film skipped mid-flash must not
    // put the car on the green flag with its main beams up.
    this.applyCineBeam(0);
    this.cine = null;
    // A key or pad held through the film must not fire at the green flag
    this.handbrakeStale = true;
    // The camera is HANDED to the chase when the settle shot has nearly
    // finished settling, and CUT to it otherwise — see HANDOFF_WINDOW for
    // why a hand-off from two seconds out is worse than an edit. Either
    // way the battle is on, so the race framing is already in: the settle
    // shot is framed at it, and easing it in again after the flag would
    // walk the camera in by 12% a second into the race.
    this.raceFrame = r ? 1 : this.raceFrame;
    if (filmExit(filmT, CINE_LEN) === "cut" || viewSpec(this.view).mounted) {
      this.followValid = false;
      this.lensPending = true;
      this.handLook.set(0, 0, 0);
    } else {
      this.seedHandoff();
    }
    if (r) {
      this.events.onCinematic?.(false, this.rivalCard(r.def), this.wager, this.playerCard());
      this.startBattle(r, true);
    }
  }

  /**
   * Line the pair up for the drop: level, abreast, matched.
   *
   * The green flag used to fall wherever the two cars happened to be.
   * The rival is spawned 260 m up the road and cruises; you catch them,
   * flash, sit through the film, and the fight begins from whatever gap
   * that left — sometimes half a length up, sometimes six lengths back,
   * and it decided the race before the flag did.
   *
   * A street race starts rolling and abreast. Both cars are put level on
   * the track, one lane apart, at the same speed, and it is a race from
   * the first metre. The rival takes the lane on the side of the road
   * with more room, so the pair is never lined up with one of them
   * against the barrier.
   */
  /**
   * The lane a car should hold alongside the player: one lane over,
   * toward the middle of the road, and never against the barrier.
   *
   * One function because two callers need the same answer. The intro
   * film's formation and the green flag each worked this out for
   * themselves, with different margins — 1.4 m and 2.2 m off the
   * barrier — so on the narrow sections the rival changed lane at the
   * exact moment the flag dropped.
   */
  private abreastLane(atS: number, playerLat: number): number {
    const half = this.track.halfWidthAt(atS);
    const toward = playerLat > 0 ? -1 : 1;
    return THREE.MathUtils.clamp(playerLat + toward * 3.5, -(half - 2.2), half - 2.2);
  }

  private lineUpAbreast(r: Rival): void {
    const p = this.player;
    // Level, and by moving the RIVAL: moving the player at the green
    // flag is moving the car under the driver's hands, which is the one
    // thing a start must never do.
    r.s = p.s;
    const lane = this.abreastLane(p.s, p.lat);
    r.lat = lane;
    r.targetLat = lane;
    // Matched, and never from a standstill: a rolling start is rolling.
    r.speed = Math.max(p.speed, ROLLING_START);
    p.speed = Math.max(p.speed, ROLLING_START);
  }

  private startBattle(r: Rival, fromCine = false): void {
    this.inBattle = true;
    r.state = "battle";
    this.lineUpAbreast(r);
    this.player.sp = 100;
    r.sp = 100;
    this.bstat = { startAt: performance.now(), dist: 0, topSpeed: 0, contacts: 0, maxLead: 0, driftScore: 0 };
    this.spWarned = false;
    // Style points earned cruising before the flag don't count in the race
    breakChain(this.ds);
    this.driftFlash = 0;
    if (fromCine) {
      // The film already introduced them. The flag is not dropped yet: the rolling
      // start sounds three horns first, and the race starts on the third (GO).
      this.rollingStart = { t: 0, horns: 0, next: HORN_FIRST_S, hornOffAt: null };
      this.events.onMessage("ROLLING START — ثلاث أبواق", "Three horns. Do not jump the flag.");
    } else {
      this.voice.speak(r.def.lines.intro, r.def.voice, `${r.def.id}-intro`);
      if (this.events.onBattleStart) this.events.onBattleStart(r.def);
      else this.events.onMessage(`BATTLE — ${r.def.name} ${r.def.arabicName}`, `"${r.def.taunt}"`);
    }
  }

  /** The rival flashes back — the reveal.
   *
   *  Seen from BEHIND: a challenge is issued from 2 m or more back, and
   *  the engine keeps drawing under the challenge card while it is
   *  paused, which is where this plays. All there is of it from there is
   *  these sprites — the nose faces away — and their facing fade puts
   *  them at 0 from behind, so each "on" lifts the floor under the fade
   *  to the whole flare and each "off" drops it back to 0 (flare.ts,
   *  HEAD_FLARE). 0 is its rest: nothing else raises a rival's. */
  private flashRival(r: Rival): void {
    const mat = r.mesh.userData.headMat as THREE.MeshStandardMaterial | undefined;
    if (!mat) return;
    const glows = (r.mesh.userData.headGlowMats as THREE.SpriteMaterial[]) ?? [];
    const base = mat.emissiveIntensity;
    const baseGlow = glows.map((m) => m.opacity);
    let n = 0;
    const id = setInterval(() => {
      const on = mat.emissiveIntensity <= base;
      mat.emissiveIntensity = on ? base * 4 : base;
      glows.forEach((m, i) => {
        m.opacity = on ? Math.min(1, baseGlow[i] * 2.1) : baseGlow[i];
        setFlareBack(m, on ? HEAD_FLARE.flashBack : 0);
      });
      if (++n >= 6 || this.disposed) {
        clearInterval(id);
        mat.emissiveIntensity = base;
        glows.forEach((m, i) => {
          m.opacity = baseGlow[i];
          setFlareBack(m, 0);
        });
      }
    }, 110);
  }

  /**
   * Put the headlights at `boost` of the way to main beam, 0..1.
   *
   * Two and a half times dipped output at full, which is about what a
   * main beam is over a dipped one, with both lamps, the beam cones and
   * the lamp faces moving together — a flash that only brightens the
   * pool on the road is invisible from every camera the film uses.
   *
   * Level rather than animation: the film's clock decides when, this
   * decides how much, and nothing here owns a timer that could outlive
   * the shot it belongs to.
   *
   * The flare sprites also come up from behind, with the boost: the
   * CHALLENGE shot that fires these hits is 160 to 173 degrees off the
   * lamps' axis from start to end, where their facing fade is 0, so
   * without the floor the 2.1x below was multiplied by nothing and the
   * three hits moved only the cone and the pool (flare.ts, HEAD_FLARE).
   * Between hits, and at the 0 endCinematic sends, it is 0 again — the
   * orbit and flank shots that follow keep no flare from behind.
   */
  private applyCineBeam(boost: number): void {
    const base = this.cine?.lamps;
    if (!base) return;
    const headMat = this.carBody.userData.headMat as THREE.MeshStandardMaterial | undefined;
    const glows = (this.carBody.userData.headGlowMats as THREE.SpriteMaterial[]) ?? [];
    this.headlight.intensity = base.spot * (1 + 1.5 * boost);
    this.headlightR.intensity = base.off * (1 + 1.5 * boost);
    if (headMat) headMat.emissiveIntensity = base.emissive * (1 + 1.6 * boost);
    glows.forEach((m, i) => {
      m.opacity = Math.min(1, (base.glow[i] ?? m.opacity) * (1 + 1.1 * boost));
      setFlareBack(m, HEAD_FLARE.flashBack * boost);
    });
    if (this.beamMat) this.beamMat.opacity = Math.min(1, base.beam * (1 + 1.3 * boost));
  }

  /**
   * Hit the stalk. Everything else is a function of when.
   *
   * There is no timer here on purpose: a flash is a level the frame loop
   * reads off this mark, so pausing pauses it, the exporter can pose it,
   * and a second press cannot corrupt the first one's idea of what the
   * lamps were doing.
   */
  private flashHeadlights(): void {
    this.flashStart = performance.now() / 1000;
  }

  /**
   * The lamps, this frame: the dipped beam the clock set, plus however
   * much main beam the flash is currently asking for.
   *
   * The cone opens and throws further as well as brightening. A main
   * beam is not a dipped beam turned up — it is aimed higher and reaches
   * past where the dipped one is cut off, and that is the part the eye
   * actually reads as "somebody just flashed me".
   */
  private applyFlashBeam(): void {
    if (this.cine) return; // the film owns the lamps while it runs
    const now = performance.now() / 1000;
    const boost = playerFlashBoost(now - this.flashStart);
    const rest = this.lampRest;
    const headMat = this.carBody?.userData.headMat as THREE.MeshStandardMaterial | undefined;
    const glows = (this.carBody?.userData.headGlowMats as THREE.SpriteMaterial[]) ?? [];
    // Main beam and warm-up ride on the dipped beam the clock set; the
    // flash rides on top of both. Everything is a product of `rest`, so
    // none of it can compound frame on frame.
    const hb = highBeamOf(this.tune.bulb, this.highBeamK, this.player.speed * KMH);
    const warm = warmupOf(this.tune.bulb, now - this.lampsStruck);
    const bright = hb.intensity * warm.output;
    // A discharge lamp is violet while it strikes; every other source is
    // its own colour, set by applyBulb and left alone.
    if (BULBS[this.tune.bulb].warmup) {
      const c = kelvinColor(warm.kelvin);
      this.headlight.color.setHex(c);
      this.headlightR.color.setHex(c);
    }
    // Aimed up for main beam: toward the horizon, past the dipped cut-off
    // — and the cookie opened from the dipped beam's to the main beam's,
    // which takes the cut-off away. A flash is the main beam going on for
    // a moment, so it opens the cookie as far as it is in.
    this.headlight.target.position.y = lampTargetY(this.headlight.position.y, hb.aim);
    this.headlightR.target.position.y = lampTargetY(this.headlightR.position.y, hb.aim);
    this.writeBeamCookie(Math.max(this.highBeamK, boost));
    // The flare from behind, which is where the chase camera sees these
    // lamps from: the facing fade puts it at 0 there, so a flash lifts the
    // floor under the fade with its own boost and nothing else does —
    // not main beam held (highBeamK), which would be the white star at
    // the tail for as long as the stalk is up (flare.ts, HEAD_FLARE).
    // Before the rest branch, so a flash that has just ended is put back
    // to 0 by the frame that sees it end.
    for (const g of glows) setFlareBack(g, HEAD_FLARE.flashBack * boost);
    if (boost <= 0 && this.highBeamK < 1e-3 && warm.output >= 1) {
      // At rest, BY DEFINITION — so this is where the rest state is
      // learned, rather than at the start of a flash where it might be
      // read out of the middle of another one. That was the whole bug.
      rest.emissive = headMat?.emissiveIntensity ?? rest.emissive;
      rest.glow = glows.map((g) => g.opacity);
      this.headlight.intensity = rest.spot;
      this.headlightR.intensity = rest.off;
      this.headlight.distance = rest.reach;
      this.headlightR.distance = rest.reach;
      return;
    }
    // Both lamps: a main beam is the pair, not one of them.
    const reach = rest.reach * hb.reach * (1 + FLASH_REACH_GAIN * boost);
    this.headlight.intensity = rest.spot * bright * (1 + FLASH_GAIN * boost);
    this.headlightR.intensity = rest.off * bright * (1 + FLASH_GAIN * boost);
    this.headlight.distance = reach;
    this.headlightR.distance = reach;
    // The lens itself: brighter on main beam, dim while a xenon strikes.
    const lensK = (1 + 0.5 * this.highBeamK) * (0.4 + 0.6 * warm.output);
    if (headMat) headMat.emissiveIntensity = rest.emissive * lensK * (1 + 1.6 * boost);
    glows.forEach((g, i) => {
      g.opacity = Math.min(1, (rest.glow[i] ?? g.opacity) * lensK * (1 + 1.1 * boost));
    });
    // The cone last, and multiplied rather than assigned:
    // updateBeamVisibility rebuilds it from beamBaseOpacity every frame,
    // so this rides on top of it and cannot compound.
    if (this.beamMat) {
      this.beamMat.opacity = Math.min(1, this.beamMat.opacity * (1 + 0.6 * this.highBeamK) * (1 + 1.3 * boost));
    }
  }

  /** Snapshot the battle telemetry and settle XP, stats and rewards. */
  private buildResult(
    r: Rival,
    outcome: "win" | "loss",
    money: { purse: number; kd: number; balance: number },
    champion: boolean
  ): RaceResult {
    // A slide still in progress at the flag counts too
    this.bstat.driftScore += this.driftRun;
    this.driftRun = 0;
    const clean = this.bstat.contacts === 0;
    const durationMs = Math.max(0, performance.now() - this.bstat.startAt);
    const topSpeedKmh = Math.round(this.bstat.topSpeed);
    const tier = RIVALS.indexOf(r.def);

    // XP is itemised so the player can see exactly where it came from —
    // the breakdown is what teaches the scoring, not a tooltip.
    const xpBreakdown: Array<{ label: string; value: number }> = [];
    if (outcome === "win") {
      xpBreakdown.push({ label: "Race won", value: 150 });
      xpBreakdown.push({ label: `Rival tier ${tier + 1}`, value: 40 * (tier + 1) });
      if (clean) xpBreakdown.push({ label: "Clean run — no contact", value: 75 });
      if (this.bstat.maxLead >= 60) xpBreakdown.push({ label: "Dominant lead", value: 60 });
      if (topSpeedKmh >= 280) xpBreakdown.push({ label: `Top speed ${topSpeedKmh} km/h`, value: 40 });
      if (this.bstat.driftScore >= 250)
        xpBreakdown.push({
          label: `Drift style ${Math.round(this.bstat.driftScore)}`,
          value: Math.min(120, Math.round(this.bstat.driftScore / 25)),
        });
      if (money.purse > 0) xpBreakdown.push({ label: "Stakes race", value: 50 });
      if (champion) xpBreakdown.push({ label: "King of Gulf Road", value: 500 });
    } else {
      xpBreakdown.push({ label: "Race completed", value: 30 });
      if (this.bstat.maxLead > 0) xpBreakdown.push({ label: "Led the battle", value: 20 });
      if (durationMs > 45000) xpBreakdown.push({ label: "Went the distance", value: 25 });
    }
    const xpGain = xpBreakdown.reduce((a, b) => a + b.value, 0);
    const { before, after } = recordRace(xpGain, outcome, { topSpeed: topSpeedKmh, clean });
    // To the data center: the server works out its own payout and unlocks,
    // and the local save follows its answer (cloud.ts). A no-op offline.
    reportRace({
      clientRaceId:
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`,
      rival: r.def.id,
      won: outcome === "win",
      car: loadGarage().car,
      timeMs: durationMs,
      topSpeed: topSpeedKmh,
      wager: WAGERS.includes(money.purse) ? money.purse : 0,
      clean,
      bestLapMs: after.bestLapMs,
    });

    // Rewards: only things that actually changed state get a card.
    const rewards: RewardLine[] = [];
    const lvlBefore = levelInfo(before.xp);
    const lvlAfter = levelInfo(after.xp);
    if (lvlAfter.level > lvlBefore.level) {
      rewards.push({
        icon: "star",
        title: `Level ${lvlAfter.level}`,
        sub: "Driver level up — مستوى جديد",
      });
    }
    if (outcome === "win" && !champion) {
      const next = RIVALS[this.rivalIndex];
      if (next) {
        rewards.push({
          icon: "flag",
          title: `${next.name} unlocked`,
          sub: next.crew,
        });
      }
    }
    if (champion) {
      rewards.push({ icon: "crown", title: "King of Gulf Road", sub: "ملك شارع الخليج" });
    }
    // Anything newly affordable is worth telling them about — it is the
    // difference between "I won money" and "I can buy the GT-R now".
    const owned = new Set(loadGarage().cars);
    const unlockable = CARS.filter(
      (c) => !owned.has(c.id) && c.price <= money.balance && c.price > money.balance - money.kd
    ).sort((a, b) => b.price - a.price)[0];
    if (unlockable) {
      rewards.push({
        icon: "key",
        title: `${unlockable.name} affordable`,
        sub: `${num(unlockable.price)} KD in the showroom`,
      });
    }
    if (after.streak >= 3 && outcome === "win") {
      rewards.push({ icon: "streak", title: `${after.streak}-race streak`, sub: "On a run — ما يوقف" });
    }

    return {
      outcome,
      position: outcome === "win" ? 1 : 2,
      rival: this.rivalCard(r.def),
      purse: money.purse,
      kd: money.kd,
      balance: money.balance,
      xpGain,
      levelBefore: lvlBefore,
      levelAfter: lvlAfter,
      xpBreakdown,
      stats: {
        topSpeedKmh,
        durationMs,
        contacts: this.bstat.contacts,
        clean,
        maxLeadSp: Math.round(Math.max(0, this.bstat.maxLead)),
        distanceM: Math.round(this.bstat.dist),
      },
      career: {
        races: after.races,
        wins: after.wins,
        streak: after.streak,
        bestStreak: after.bestStreak,
      },
      rewards,
      champion,
      nextRival: champion
        ? null
        : RIVALS[this.rivalIndex]
          ? {
              name: RIVALS[this.rivalIndex].name,
              arabicName: RIVALS[this.rivalIndex].arabicName,
              crew: RIVALS[this.rivalIndex].crew,
            }
          : null,
    };
  }

  private winBattle(): void {
    const r = this.rival!;
    r.state = "defeated";
    this.inBattle = false;
    this.resultLook = "win";
    // Prize money scales with the roster depth, plus the staked purse
    const payout = 400 + this.rivalIndex * 300 + this.wager;
    const balance = addKd(payout);
    const staked = this.wager;
    this.wager = 0;
    this.rivalIndex++;
    this.saveProgress();
    this.voice.speak(r.def.lines.lose, r.def.voice, `${r.def.id}-lose`);
    const champion = this.rivalIndex >= RIVALS.length;
    const result = this.buildResult(r, "win", { purse: staked, kd: payout, balance }, champion);

    if (champion) {
      this.sound?.championFanfare();
      this.locked = false;
      // Let the ghost concede before the announcer crowns you
      setTimeout(() => this.voice.speak("مبروك! إنت ملك شارع الخليج", {}, "announcer-champion"), 3200);
    } else {
      this.sound?.winSting();
    }

    if (this.events.onResult) {
      // The results screen owns the moment: pause the world behind it.
      this.setPaused(true);
      this.events.onResult(result);
      return;
    }
    // Fallback for hosts without a results screen (e.g. the Unity shim).
    if (champion) {
      this.events.onMessage("KING OF GULF ROAD", "كل الشوارع لك — every street is yours");
      setTimeout(() => this.events.onChampion(), 1800);
    } else {
      this.events.onMessage(`VICTORY — ${r.def.name} defeated`, `+${payout} KD · balance ${balance} KD`);
      setTimeout(() => this.advanceToNextRival(), 2600);
    }
  }

  /**
   * Leave the results screen: spawn the next rival, or hand the
   * championship screen over to the UI.
   */
  resumeAfterResult(): void {
    if (this.disposed) return;
    this.setPaused(false);
    this.resultLook = null;
    if (this.rivalIndex >= RIVALS.length) {
      this.events.onChampion();
      return;
    }
    if (this.rival?.state === "defeated" || !this.rival) this.advanceToNextRival();
  }

  private advanceToNextRival(): void {
    if (this.disposed) return;
    this.spawnRival();
    const next = this.rival;
    if (next) {
      this.events.onMessage(
        `Next: ${next.def.name} — ${next.def.arabicName}`,
        `${next.def.crew} · flash (F) to battle`
      );
    }
  }

  private loseBattle(): void {
    const r = this.rival!;
    r.state = "cruise";
    this.inBattle = false;
    this.locked = true;
    this.resultLook = "lose";
    const staked = this.wager;
    let balance = loadGarage().kd;
    if (staked > 0) {
      balance = addKd(-staked);
      this.wager = 0;
    }
    this.sound?.loseSting();
    this.voice.speak(r.def.lines.win, r.def.voice, `${r.def.id}-win`);
    const result = this.buildResult(r, "loss", { purse: staked, kd: -staked, balance }, false);
    if (this.events.onResult) {
      this.setPaused(true);
      this.events.onResult(result);
      return;
    }
    if (staked > 0) this.events.onMessage(`Lost the purse — ${staked} KD`, `Balance ${balance} KD`);
    this.events.onDefeat(r.def);
  }

  private saveProgress(): void {
    saveRivalsBeaten(this.rivalIndex);
  }

  private loadProgress(): number {
    // RIVALS.length (one past the roster) is a persisted championship.
    // The key itself lives in mods.ts, beside the showroom, because the
    // showroom now gates a car on this number.
    return Math.min(rivalsBeaten(), RIVALS.length);
  }

  // ---------------------------------------------------------------- update

  private update(dt: number): void {
    this.wallDt = dt;
    // Pre-battle cinematic: the camera runs on wall time (so the film is
    // always CINE_LEN seconds, whatever the frame rate) while the world
    // underneath drops into slow motion.
    if (this.cine) {
      // The three hits, fired off the film's own clock rather than a
      // chain of timers: a timer chain keeps running through a skip and
      // lands its last flash over the green flag.
      const ct = (performance.now() - this.cine.start) / 1000;
      // The click is an edge — once per hit, as it starts.
      while (
        this.cine.hits < CINE_FLASH_AT.length &&
        ct >= CINE_FLASH_AT[this.cine.hits]
      ) {
        this.cine.hits++;
        this.sound?.flashClick();
      }
      // ...and the light is a level, read straight off the film's clock.
      this.applyCineBeam(cineFlashBoost(ct));
      if ((performance.now() - this.cine.start) / 1000 >= CINE_LEN) this.endCinematic();
      else {
        // Slow motion through the shots, ramping back to real time across
        // the settle rather than switching in the frame the film ends —
        // that frame used to multiply the car's per-frame travel by 4.5,
        // and a camera handed over perfectly still showed the road lurch.
        const scale = filmTimeScale(ct, CINE_TWOSHOT_END, CINE_LEN);
        // The lap clock is wall-time; credit back what slow-mo swallows
        this.lapStartAt += dt * (1 - scale) * 1000;
        dt *= scale;
      }
    }
    this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);
    this.scrapeCooldown = Math.max(0, this.scrapeCooldown - dt);

    // The clock. A full day turns in CYCLE_MINUTES of play, so a single
    // race happens in one light while a session sees the sun come round.
    if (this.timeReal) {
      // Read, not advanced. A clock that ticks itself drifts from the one
      // it claims to be; this one cannot, because it is that one.
      this.timeHours = kuwaitHours();
      if (this.timeHours < GameEngine.RACE_CLOSE_H) this.nightClosed = false;
      this.skyAccum += dt;
      if (this.skyAccum >= 0.25) {
        this.skyAccum = 0;
        this.world.setTimeOfDay(this.timeHours);
        this.applyDaylight();
      }
    } else if (this.timeCycling) {
      // Inside the window the clock runs at the NIGHT rate, so the five
      // hours and fifty minutes of racing take a session rather than
      // four minutes. Once the window has closed it reverts to the old
      // full-day rate, so the sun comes up at a watchable speed for
      // anyone who stays out in it.
      const perSecond = this.racingOpen()
        ? (GameEngine.RACE_CLOSE_H - GameEngine.RACE_OPEN_H) /
          (GameEngine.NIGHT_MINUTES * 60)
        : 24 / (GameEngine.CYCLE_MINUTES * 60);
      const wasOpen = this.racingOpen();
      this.timeHours = (this.timeHours + perSecond * dt) % 24;
      if (wasOpen && !this.racingOpen() && !this.nightClosed) {
        this.nightClosed = true;
        this.events.onMessage("05:50 — the night is over", "Roll home");
      }
      if (this.timeHours < GameEngine.RACE_CLOSE_H) this.nightClosed = false;
      // The sky is a handful of uniform writes; at 4 Hz it is free and
      // still smooth, because every value it sets is interpolated.
      this.skyAccum += dt;
      if (this.skyAccum >= 0.25) {
        this.skyAccum = 0;
        this.world.setTimeOfDay(this.timeHours);
        this.applyDaylight();
      }
    }

    // The meter and the adaptation run on the GPU inside the pass; it
    // only needs to know how much time this frame took.
    this.exposurePass.dt = dt;

    this.updatePlayer(dt);
    this.updateTraffic(dt);
    this.updateRival(dt);
    this.stepRollingStart(dt);
    this.updateRemotes(dt);
    this.updateRuns(dt);
    if (this.inBattle) this.updateBattle(dt);
    // The film gets its own score. It used to share the battle track,
    // which is the right music for a fight and the wrong music for the
    // eight seconds that start one: the challenge cue is faster, states
    // its hook every bar, and cuts in rather than fading, because a
    // half-second crossfade spends a sixteenth of the film easing.
    this.music?.setMood(
      this.cine ? "challenge" : this.inBattle || this.duel ? "battle" : "cruise"
    );
    // The picture follows the same moment the music does.
    // How fast the foot came off, per SECOND rather than per frame.
    //
    // A frame is not a unit of time, and the overrun sounds used to be
    // triggered by a per-frame difference: measured, the same 40 ms
    // flick backfired twice at 60 fps, once at 30 and never at 144,
    // and a normal 120 ms analogue release fired at none of them. The
    // car's whole overrun character was a function of the display.
    //
    // Long frames are clamped to a thirtieth of a second rather than
    // taken at face value. Across a 500 ms stall the pedal genuinely
    // did close, and dividing by the stall would report a gentle
    // roll-off and swallow the event; treating it as the slowest
    // playable frame keeps a real lift a real lift.
    {
      const th = this.throttle;
      const dtLift = Math.max(1e-4, Math.min(dt, 1 / 30));
      this.liftRate = Math.max(0, (this.lastThrottleFx - th) / dtLift);
      this.lastThrottleFx = th;
      if (this.backfireLockout > 0) this.backfireLockout -= dt;
    }
    this.look = this.deriveLook();
    this.stepLook(dt);
    // Intensity: how fast, how close, how nearly lost. A comfortable
    // battle and a two-second-from-defeat battle share a mood; they
    // should not share a temperature.
    {
      // The weights live in music.ts with the reasoning; this reads the
      // car and hands over three numbers between 0 and 1.
      const speedFrac = this.player.speed / (this.tune.topSpeedKmh / KMH);
      let battle: { closeness: number; desperation: number } | null = null;
      if (this.inBattle && this.rival) {
        const gap = Math.abs(this.track.deltaAhead(this.player.s, this.rival.s));
        battle = {
          closeness: 1 - Math.min(1, gap / 120), // side by side = 1
          desperation: 1 - this.player.sp / 100,
        };
      }
      this.music?.setIntensity(musicIntensity(speedFrac, battle));
    }
    this.updateCamera(dt);
    // After the camera has moved, before anything is drawn.
    this.applyCarLod();
    this.updateBeamVisibility();
    // The stalk. A filament's second element comes up in about a tenth
    // of a second; a projector's shutter and an LED faster than that.
    // Eased either way, so switching reads as a switch, not a cut.
    this.highBeamK += ((this.highBeam ? 1 : 0) - this.highBeamK) *
      lagK(this.tune.bulb === "halogen" ? 14 : 30, dt);
    // After the cone is rebuilt from its base, and OUTSIDE it: that
    // function returns early on a car with no visible beam mesh, and the
    // flash is a property of the lamps rather than of the cone.
    this.applyFlashBeam();
    this.updateStreaks();
    this.updateAudio();
    this.world.setCrowdFocus(
      this.playerMesh.position.x,
      this.playerMesh.position.y + 1,
      this.playerMesh.position.z,
      dt
    );
    this.world.tick(dt);
    // The look follows the model rather than being set alongside it. The
    // road's shine is WETNESS and the rain on the screen is FALL, and
    // they are two different numbers for the reason weather.ts exists:
    // the road is still wet after the sky clears.
    this.world.setWetness(this.wx.wetness);
    this.world.setRain(this.wx.fall);
    // The verge answers the cars — all of them. Wind on every plant and
    // the wake of every car on the plants beside and behind it, solved
    // on the CPU as springs into one attribute per instance and bent in
    // the vertex shader, which is the only place a thousand of them can
    // afford to move.
    this.world.solvePlants(dt, this.collectWakes());
    this.updateEffects(dt);
    this.emitHud();
  }

  private updatePlayer(dt: number): void {
    const p = this.player;

    // Accel/drag equilibrium sits at ~92 m/s (≈330 km/h) stock — garage
    // mods raise the multiplier, ceiling, and brake force from there.
    // Turbo spool: pressure builds under throttle, dumps on lift.
    if (this.tune.boostMult > 0 && !this.cine) {
      const spoolRate = this.tune.spoolRate;
      const target = this.throttle > 0.5 && p.speed > 4 ? 1 : 0;
      // The valve opens ONCE per lift.
      //
      // This was a state test — "boost is above 0.5 and the target is
      // well below it" — which is true on every frame of the dump, not
      // on the frame it starts. Boost falls from 1 to 0.5 in about a
      // third of a second, so one lift fired the valve twenty times at
      // 60 fps and fifty at 144, each one restarting the same 0.35 s
      // sample over itself: a chattering hiss whose length depended on
      // the frame rate rather than a pssh. Latch it on the edge.
      const dumping = target < this.boost - 0.4 && this.boost > 0.5;
      if (dumping && !this.boostDumping) this.sound?.blowOff();
      this.boostDumping = dumping;
      this.boost += (target - this.boost) * Math.min(1, dt * spoolRate);
    }
    this.updatePump(dt);
    this.updatePainter();

    // NOS: hold N for a shove; the bottle refills slowly
    this.nosActive =
      this.tune.hasNos &&
      (this.keys.has("n") || this.pad.nos) &&
      this.nosCharge > 0.02 &&
      this.throttle > 0;
    if (this.nosActive) this.nosCharge = Math.max(0, this.nosCharge - dt / 3);
    else this.nosCharge = Math.min(1, this.nosCharge + dt * 0.06);
    // The kick and the release latch on the edge, exactly like the
    // turbo's blow-off valve above — a run-dry mid-boost is just
    // nosActive going false on its own, so it gets the same release
    // cue as letting go of the key, for free.
    if (this.nosActive && !this.nosWasActive) this.sound?.nosKick();
    else if (!this.nosActive && this.nosWasActive) this.sound?.nosRelease();
    this.nosWasActive = this.nosActive;
    this.sound?.setNos(this.nosActive);

    // Where the needle is, and therefore what the engine is willing to
    // give. A 1.6 at a quarter revs and a 5.7 at a quarter revs are not
    // the same machine, and this is the line that makes that true.
    //
    // The shape averages exactly 1.0 across the usable rev range, so it
    // redistributes the car's power rather than adding any — and it is
    // folded into `power` HERE, above the ceiling solve, on purpose. The
    // governor works by solving a thrust curve that meets drag exactly
    // at the limiter; scale the thrust after that solve and every car
    // quietly asymptotes below its own governor instead of reaching it.
    // The clutch, which this model otherwise does not have.
    //
    // revFraction() is a pure gearbox function: at a standstill it
    // reports the bottom of first, 12% of the rev range. That is where
    // the needle sits when you are ROLLING slowly — and it is not where
    // anybody launches from. A standing start is a slipping clutch
    // holding the engine up near its own torque peak, which is why a
    // 1.6 can chirp its tyres at all. Without this the peaky engines
    // make 0.4x torque off the line, cannot break traction, and the
    // starter car quietly stops being able to spin its wheels — which
    // is exactly what test:motion caught.
    //
    // Scaled by throttle so it is a launch and not a permanent lie, and
    // faded out by 24 km/h, where the clutch is home.
    // The gear, held rather than re-derived.
    //
    // gearAt() answers from speed alone, so a car sitting on a shift
    // point flips gear every frame. That was only a flutter on the
    // needle while a shift was free; now that one costs torque it would
    // be a wall at 55 km/h. The box commits, and only changes its mind
    // once the speed is clear of the boundary by HANDLING.shiftHysteresisKmh.
    const kmh = p.speed * KMH;
    let g = this.gearHeld;
    // WHERE THE BOX CHANGES UP IS THE ENGINE'S BUSINESS.
    //
    // These used to be the raw gear boundaries, identical for every
    // car, so a 1.6 that spins to 8,400 and a 5.7 that stops at 6,200
    // were both taken to the top of every gear and both bounced off
    // their limiter in every one. The only difference between a
    // high-revving car and a torquey one was the numerals printed on
    // the dial.
    //
    // The DOWNSHIFT point moves with it, and has to. Changing up early
    // leaves the car below the next gear's nominal bottom, so a box
    // that still dropped back at GEARS[g] would hunt between the two
    // on every short shift. Falling below where you would have changed
    // up from the gear beneath is the same rule read backwards, and at
    // shiftAt 1 both lines are exactly what they were.
    const shiftAt = this.tune.engine.shiftAt;
    // Pinned on the limiter with the pedal down, the box changes up now. An
    // engine that is taken to the redline (shiftAt 1) meets the limiter's
    // torque cut before the shift point plus its hysteresis, so a car with
    // little thrust to spare balanced against drag just under the shift
    // speed and never changed up: the Zeta 300 stopped at 259.8 km/h and
    // the Sharq Hatch at 203, whatever their governors said.
    const pinned = this.revLimited > 0.5 && this.throttle > 0.6;
    if (g < GEARS.length - 2 && (kmh >= upshiftAt(g, shiftAt) + HANDLING.shiftHysteresisKmh || pinned)) g++;
    else if (g > 0 && kmh < upshiftAt(g - 1, shiftAt) - HANDLING.shiftHysteresisKmh) g--;
    if (g !== this.gearHeld) {
      // A shift is an event with a duration. Start it from wherever the
      // needle actually is, not from where the old gear says it should
      // be, so a shift interrupted by another one carries on from the
      // truth rather than snapping back.
      this.shiftFrom = this.revFrac;
      this.shiftUp = g > this.gearHeld;
      this.shiftT = this.shiftUp ? HANDLING.shiftUpTime : HANDLING.shiftDownTime;
      this.gearHeld = g;
      // An upshift under power is a backfire the pedal cannot report.
      // shiftTorqueCut takes 82% of the torque away for shiftUpTime —
      // that cut IS a fuel cut — and the charge already in a hot pipe
      // lights on its way out. But the driver's foot never moves, so
      // liftRate stays at zero and the lift rule below sees nothing at
      // all. The crack between gears is the one people know a loud
      // exhaust by, and it was the one this car never made.
      if (this.shiftUp && this.throttle >= BACKFIRE_SHIFT_THROTTLE) {
        this.shiftPop = true;
      }
    }

    let gearRev = revFractionIn(this.gearHeld, kmh, landingRev(this.tune.engine, this.gearHeld));
    const shifting = this.shiftT > 0;
    if (this.shiftT > 0) {
      const total = this.shiftUp ? HANDLING.shiftUpTime : HANDLING.shiftDownTime;
      this.shiftT = Math.max(0, this.shiftT - dt);
      // Smoothstep, not linear: a needle that starts and stops abruptly
      // reads as an animation. The revs leave and arrive gently and move
      // fastest in the middle, which is what a falling engine does.
      const k = Math.min(1, Math.max(0, 1 - this.shiftT / total));
      const e = k * k * (3 - 2 * k);
      gearRev = this.shiftFrom + (gearRev - this.shiftFrom) * e;
    }
    const clutch = Math.max(0, 1 - kmh / 24);
    const launch = clutch * this.throttle;
    this.revFrac = gearRev + (this.tune.engine.peakAt - gearRev) * launch;
    stepSpin(this.spin, this.throttle, dt);
    // The tach shows the engine's own revs, and a flywheel cannot change
    // speed at once. Coupled to the road (clutch closed) the revs follow
    // the road through the gear, as before; with the clutch open they
    // free-rev from idle towards wherever the throttle is. Either way they
    // climb at a finite rate (RISE, the flywheel's own inertia) and fall
    // more slowly when the foot comes off (FALL, engine braking). The
    // torque the car makes is unchanged: only what the tach and the sound
    // show lags, which is what a real engine does.
    const IDLE_FRAC = 0.12;
    const REV_RISE = 2.2;
    const REV_FALL = 1.4;
    const freeRev = IDLE_FRAC + this.throttle * (1 - IDLE_FRAC);
    const flyTarget = freeRev + (gearRev - freeRev) * (1 - clutch);
    if (shifting) {
      this.flyRev = gearRev;
    } else {
      const d = flyTarget - this.flyRev;
      const step = d > 0 ? REV_RISE * dt : -REV_FALL * dt;
      this.flyRev += Math.abs(d) <= Math.abs(step) ? d : step;
    }
    this.revShown = Math.max(0, stepJolt(
      this.jolt,
      this.flyRev + (this.tune.engine.peakAt - this.flyRev) * clutch * this.spin.x,
      dt,
      shifting
    ));

    // Leaning on the rev limiter. Ramped over the last few percent of
    // the range rather than tripped at exactly 1.0, so it arrives as the
    // needle reaches the stop and a passing frame cannot step over it.
    const revLimitedBefore = this.revLimited;
    this.revLimited =
      this.throttle > 0.6
        ? THREE.MathUtils.clamp(
            (this.revFrac - HANDLING.limiterRevStart) /
              (1 - HANDLING.limiterRevStart),
            0,
            1
          )
        : 0;
    // An engine on its limiter is not a quiet event. The ECU is cutting
    // and restoring fuel several times a second and the whole car
    // shakes with it — that is what tells a driver to change up without
    // looking at anything. The sound has had the cut since the stutter
    // was pinned to the clock; the car itself did not move.
    //
    // Two parts, because they are two different feelings. The first
    // touch is a HIT: a single jolt on the edge, the moment the needle
    // arrives. After that it is a sustained buzz that grows with how
    // hard the car is leaning on the stop, small enough to read as an
    // engine rather than as a kerb.
    if (this.revLimited > 0.05 && revLimitedBefore <= 0.05) {
      this.shake = Math.max(this.shake, LIMITER_HIT_SHAKE);
      this.events.onLimiterHit?.();
    }
    if (this.revLimited > 0.05) {
      this.shake = Math.max(this.shake, LIMITER_BUZZ_SHAKE * this.revLimited);
    }
    // And the ramp under all of that — see HIGH_REV_FROM. Read off the
    // revs the needle is showing, so what the driver feels and what they
    // can see agree, and a key press at a standstill spins the buzz up
    // with the needle instead of stepping to it (revs.ts).
    this.highRev = THREE.MathUtils.smoothstep(this.revShown, HIGH_REV_FROM, 0.99);
    if (this.highRev > 0.01) {
      this.shake = Math.max(this.shake, HIGH_REV_SHAKE * this.highRev);
    }

    // Fuel. An engine is an air pump and the burn follows the air it
    // moved, so the thirst of each of the five falls straight out of its
    // displacement and the revs it is turning — see engines.ts. A dry
    // tank is not a penalty applied to the car; it is an engine that has
    // stopped running, so the throttle simply stops meaning anything and
    // the car coasts to whatever it can reach.
    if (!this.cine) {
      const burn =
        fuelLitresPerSecond(this.tune.engine, this.throttle, this.revFrac) * FUEL_RATE * dt;
      this.fuel = Math.max(0, this.fuel - burn);
      this.fuelBurned += Math.min(burn, this.fuel + burn);
      const dry = this.fuel <= 0;
      if (dry !== this.outOfFuel) {
        this.outOfFuel = dry;
        if (dry) this.events.onMessage("Out of fuel — بنزين خلص", "Coast to a station and fill up");
      }
    }

    const torque = torqueInGear(this.tune.engine, this.gearHeld, this.revFrac, this.tune.ownEngine);
    // Torque interruption, and only on the way UP. That is the half of a
    // shift a driver feels in their back: the clutch comes out, the car
    // stops pulling for a fifth of a second, and the revs fall because
    // nothing is driving them. A downshift is the opposite — the road is
    // dragging the engine up — so cutting there would be inventing a
    // pause that a real box does not have.
    const shiftCut =
      this.shiftT > 0 && this.shiftUp
        ? 1 -
          (1 - HANDLING.shiftTorqueCut) *
            (this.shiftT / HANDLING.shiftUpTime)
        : 1;
    // The limiter's own cut. Deliberately NOT in top gear: there the
    // governor is what holds the car, and it is already solved into the
    // thrust curve above — cutting again would drag every car below the
    // top speed printed on its own card, which is what test:topspeed
    // exists to catch.
    const inTopGear = this.gearHeld >= GEARS.length - 2;
    const limiterCut = inTopGear
      ? 1
      : 1 - (1 - HANDLING.limiterTorqueCut) * this.revLimited;
    // THRUST, in m/s², from the number on the car's card.
    //
    // This was `19 * accelMult` — a constant that made every engine in
    // the game stronger than its own tyres, so the traction cap below
    // was always the binding one and all seventeen cars launched at
    // their GRIP figure rather than their power. Measured, the Black
    // Demon pulled 2.44 g to 100 km/h and a 195 km/h pickup out-dragged
    // four sports cars. accel.ts solves this per car from its stated
    // 0-100 instead; see tools/shots/accel.mjs for the fleet before and
    // after.
    //
    // What the garage adds is a MULTIPLE of the solved figure, so the
    // stock car makes its card and a built one beats it.
    const partsGain =
      this.tune.stockAccelMult > 0
        ? this.tune.accelMult / this.tune.stockAccelMult
        : 1;
    const power =
      this.tune.launchThrust *
      partsGain *
      torque *
      shiftCut *
      limiterCut *
      (1 + this.boost * this.tune.boostMult);
    // Every car is governed at its own number (180-400 km/h), and the
    // thrust curve is solved so that at exactly that speed thrust equals
    // drag — the limiter is where the car naturally runs out of road,
    // not a figure printed on a card it never reaches. If a build lacks
    // the power to hold its governor, the curve simply tops out lower;
    // the governor is a ceiling, never a promise of thrust.
    const limitMs = this.tune.topSpeedKmh / KMH;
    const dragAtLimit = (0.0012 * limitMs * limitMs + 1.2) * 0.35;
    const headroom = 1 - dragAtLimit / power;
    // The curve keeps its old shape (115 m/s asymptote) unless the car's
    // governor needs more room than that. Tying it *down* to a slow car's
    // limiter would flatten the mid-range until the tires never lit up.
    const ceiling = Math.max(115, headroom > 0.08 ? limitMs / headroom : limitMs * 12);
    // Sideways tires can't put all the power down — a slide trades a
    // little speed for the angle, so gripping is always the faster line.
    const driveGrip = 1 - Math.min(0.55, Math.abs(this.driftYaw) * 1.1);
    // The engine proposes, the tires dispose: torque beyond what the
    // driven axle can transmit becomes wheelspin, not thrust. Traction
    // climbs as speed builds (weight settles, aero starts working), so
    // launches are traction-limited and the top end stays power-limited —
    // which is why the big-power cars leave the line in smoke instead of
    // teleporting.
    const engineAccel =
      this.throttle * Math.max(0, power * (1 - p.speed / ceiling));
    // Grip, as it is at this speed. The tyres are a constant; the aero
    // is not — a wing works on air and there is four times as much of it
    // at twice the speed. Everything grip-limited below reads this one
    // number: what the driven axle can put down, what the brakes can
    // reach, and how hard the car can be turned.
    // The weather first, because grip is what it changes.
    this.wx = solveWeather(this.weather, {
      dt,
      raining: this.raining,
      intensity: this.rainIntensity,
      sheltered: this.sheltered(p.s),
    });
    // The wet multiplier goes on the TYRES, before the wing is added:
    // water is between the tread and the road, and aero presses the car
    // down whatever the road is made of. So a winged car keeps more of
    // its cornering speed in the wet than a road car, which is right and
    // falls out of the ordering rather than needing a rule.
    const tyre = this.tune.gripAccel * this.wx.gripMult;
    const grip = gripAtSpeed(tyre * HANDLING.cornerGripScale, this.tune.downforce, p.speed);
    // ...and where that grip IS. The load solver ran last frame, on last
    // frame's acceleration, which is the physically correct order: load
    // lags the pedal by the time the springs take to compress.
    const load = this.load;
    // How much of the tyre the corner is already using. Computed here
    // rather than where the brakes use it, because BOTH sides of the
    // friction circle need it and it depends on nothing between.
    const latDemand = Math.min(1, (Math.abs(this.steerSmooth) * p.speed) / 40);
    // What the driven wheels can put down: grip, the ramp with speed,
    // the differential, how many wheels drive, how much of the tyre the
    // corner is already using, and squat. One expression, in grip.ts,
    // because the launch solver has to solve against exactly it.
    //
    // On the tyre's own figure, without the cornering scale. The launch
    // solver has never had that quarter extra, so the cars with the most
    // power beat their cards by up to 9%, and nothing short of a race
    // build could spin a wheel or push the tail out on the gas.
    const tractionCap = driveCap({
      grip: gripAtSpeed(tyre, this.tune.downforce, p.speed),
      speed: p.speed,
      tractionMult: this.tune.tractionMult,
      driveShare: this.tune.driveShare,
      latDemand,
      // Squat presses the driven axle into the road. Bounded tightly —
      // see grip.ts — because uncapped this feeds itself.
      driveScale: load.driveScale,
    });
    this.wheelspin = Math.max(0, engineAccel - tractionCap) * driveGrip;
    const accel =
      Math.min(engineAccel, tractionCap) * driveGrip + (this.nosActive ? 14 : 0);

    // Brakes are grip-limited, not pad-limited: pads can out-torque the
    // tire, but the tire cannot out-grip the road. Better pads still pay
    // — they reach the tires' limit and hold it — the tires just set
    // most of the ceiling. Everything past that ceiling — locking,
    // anti-lock, fade, and the rotation a light rear gives up — is
    // brakes.ts; this is where its answer is applied.
    const brakeCap = brakeCeiling(this.tune, latDemand, grip);
    // How far down the pedal the driver's foot is. A key says "brake" and
    // nothing about how hard, and flat to the floor locked every car that
    // is sold without anti-lock.
    const edge = { speed: p.speed, latDemand, grip, throttle: this.throttle, tune: this.tune };
    const press = solveFoot(this.foot, {
      dt,
      button: this.brakeButton,
      trigger: this.brakeTrigger,
      limit: pedalAtLimit(this.bs, edge),
      limitStraight: pedalAtLimit(this.bs, { ...edge, latDemand: 0 }),
      hasAbs: this.tune.hasAbs,
    });
    const bk = solveBrakes(this.bs, {
      dt,
      brake: press,
      speed: p.speed,
      latDemand,
      grip,
      steer: this.steerSmooth,
      throttle: this.throttle,
      tune: this.tune,
    });
    this.brakeOut = bk;
    const braking = bk.decel;
    // The tow. Only the aerodynamic term is discounted — the constant
    // 1.2 is rolling resistance, which is the tyres deforming against
    // the road and does not care what the air is doing. Multiplying the
    // whole drag figure would have the wake reduce friction, which is
    // both wrong and the kind of wrong that only shows up as cars
    // coasting further than they should.
    this.updateTow();
    const drag = 0.0012 * p.speed * p.speed * this.tow.drag + 1.2;
    p.speed = Math.max(0, p.speed + (accel - braking - drag * (this.throttle ? 0.35 : 1)) * dt);
    // The governor cuts fuel: nitrous and a tow can get you here faster,
    // but not past it.
    if (p.speed > limitMs) p.speed = limitMs;

    // What the car actually did this frame, fed back into the springs so
    // next frame's grip is where this frame's pedals put it.
    this.load = solveLoad(this.ls, {
      dt,
      aLong: accel - braking - drag * (this.throttle ? 0.35 : 1),
      drive: this.tune.drive,
      throttle: this.throttle,
    });

    // --- Steering: the car carries a heading relative to the lane.
    // Yaw authority is grip-limited, so it shrinks as speed rises — and
    // friction circle, half two: heavy braking or a spinning rear axle
    // leaves less grip to turn with, so the car pushes wide instead of
    // holding an impossible arc.
    // Steering, and the caster under it.
    //
    // The smoother chases the driver's input at the rack's own rate. The
    // caster is what a released wheel does ON TOP of that: a real one is
    // self-aligning torque from the front tyres, so it grows with road
    // speed and is worth nothing standing still. Scaled by how far the
    // driver has LET GO — full when the input is centred, none when they
    // are holding lock — because a caster fights the hands rather than
    // helping them, and a car that centres itself while you are steering
    // is a car with a fault.
    const caster =
      HANDLING.casterRate *
      Math.min(1, p.speed / HANDLING.casterRefSpeed) *
      (1 - Math.min(1, Math.abs(this.steer)));
    this.steerSmooth +=
      (this.steer - this.steerSmooth) *
      Math.min(1, dt * (this.tune.steerRate + caster));
    const longDemand = Math.min(1, (braking + this.wheelspin) / (brakeCap || 1));
    const yawRateMax =
      Math.min(1.6, grip / Math.max(p.speed, 2)) *
      (1 - 0.35 * this.tune.understeerMult * longDemand) *
      // Steering comes off the FRONT axle, and how much is on it
      // depends on what the driver is doing with the other two pedals.
      // Dive under braking loads the nose and the car turns in; squat
      // under power unloads it and the car pushes wide. This one term is
      // most of what "the car has dynamics" means, and it was missing.
      load.steerScale *
      // Dirty air. The nose is the first thing into the wake and the
      // first thing to go light in it, which is what stops the tow from
      // being a button that says "go faster": free speed on the straight,
      // a vague front end if you are still sitting there when the road
      // bends. Six percent — enough to feel on turn-in, not enough to
      // punish.
      this.tow.frontGrip *
      // Locked front tires are erasers: they do not steer at all, which
      // is why the car that goes straight on into the barrier is nearly
      // always the one with the pedal buried rather than modulated.
      bk.steerScale;
    this.heading += this.steerSmooth * yawRateMax * dt;
    // Cornering isn't free: held near the limit, the front tires scrub
    // speed off — the reason real drivers straighten before they send it.
    //
    // ...and it comes out of the SAME grip budget the brakes are
    // spending, which it did not used to. The brake ceiling already
    // gives up its share to lateral demand; this is the other leg of
    // that circle, and without it a car at full lock on the brakes got
    // a reduced brake AND an undiminished scrub — the tyre billed
    // twice. It hid until load transfer arrived and made the car turn
    // in 22% harder on the brakes, at which point a full-lock stop came
    // out the same length as a straight one, which no tyre can do.
    const latAvail = Math.sqrt(Math.max(0, 1 - 0.6 * longDemand * longDemand));
    p.speed *= 1 - Math.abs(this.heading) * Math.min(1, p.speed / 40) * 0.3 * latAvail * dt;
    // Caster self-centering when the wheel is released
    if (Math.abs(this.steer) < 0.1) {
      this.heading -= this.heading * Math.min(1, dt * 2.4);
    }
    this.heading = THREE.MathUtils.clamp(this.heading, -0.45, 0.45);

    // --- Drift. The handbrake breaks the rear tires loose: the body
    // rotates past the direction of travel (driftYaw) while the velocity
    // heading is dragged behind it, so the car goes through the corner
    // sideways. Everything that decides how far it goes, what holds it
    // there, and what happens when nobody catches it is drift.ts.
    const dr = solveDrift(this.ds, {
      dt,
      speed: p.speed,
      steer: this.steerSmooth,
      throttle: this.throttle,
      handbrake: this.handbrake,
      wheelspin: this.wheelspin,
      brakeRotate: bk.rotate,
      rearLight: load.rearLight,
      drive: this.tune.drive,
      driftAngleMult: this.tune.driftAngleMult,
    });
    // The slide's own scrub, on the same budget as everything else.
    // Sideways scrub is lateral tyre work, and a tyre already spending
    // its grip on the brakes has less of it to spend sideways — the
    // same circle the brake ceiling is drawn from, read the other way
    // round. Without this, a car at full lock on the brakes decelerated
    // HARDER than the same car braking flat out in a straight line,
    // which is not a thing a tyre can do.
    p.speed *= 1 - dr.scrubRate * latAvail * dt;
    if (dr.jolt > 0) this.shake = Math.max(this.shake, dr.jolt);
    if (dr.spun) {
      this.lapDirty = true;
      // Losing it is an event, not a slow fade — the camera and the tires
      // both say so, and the run that was building is gone.
      this.shake = Math.max(this.shake, 0.55);
      this.sound?.scrape(0.8);
      this.driftFlash = 0;
    }
    // A trail-braked entry rotates the car's line as well as its body:
    // this is the difference between pointing sideways and going there.
    if (!dr.spinning && Math.abs(bk.rotate) > 0.05) {
      this.heading += bk.yaw * dt;
    }
    if (dr.gained > 0) { this.driftFlash = 1.2; this.driftKd = 0; }
    else if (this.driftFlash > 0) this.driftFlash -= dt;
    if (dr.banked > 0 && this.inBattle) this.bstat.driftScore += dr.banked;
    // Out on the open road a banked slide pays: 1 KD per DRIFT_KD_PER
    // points, capped per slide so one endless drift is not a salary. In
    // a battle the same points go to the result screen instead.
    if (dr.banked > 0 && !this.inBattle && !this.cine) {
      const kd = Math.min(DRIFT_KD_MAX, Math.floor(dr.banked / DRIFT_KD_PER));
      if (kd > 0) {
        addKd(kd);
        this.driftKd = kd;
        this.driftFlash = Math.max(this.driftFlash, 1.8);
      }
    }
    // ...and the same points count towards the online run when there was
    // somebody alongside. `besideRemote` is last frame's answer by the
    // time this reads it, which is the difference between a slide that
    // ended with a stranger next to you and one that ended sixteen
    // milliseconds after they were.
    if (dr.banked > 0 && this.besideRemote) {
      this.runs.driftBeside += dr.banked;
      this.runsDirty = true;
    }
    if (dr.linked) this.sound?.driftLink(dr.chain);

    // --- Centrifugal push: sweepers shove the car toward the outside,
    // demanding counter-steer at speed.
    const curvature = this.curvatureAt(p.s);
    const pushAccel = THREE.MathUtils.clamp(
      curvature * p.speed * p.speed * 0.22 * this.tune.slipMult,
      -8,
      8
    );
    this.slipVel += (pushAccel - this.slipVel * 2.5) * dt;
    this.curvature = curvature;

    // Sideways tires translate less of the heading into lateral travel —
    // the body hangs out while the trajectory stays controllable.
    const driftScrub = 1 - 0.5 * Math.min(1, Math.abs(this.driftYaw) / 0.5);
    p.lat += (Math.sin(this.heading) * p.speed * driftScrub + this.slipVel) * dt;

    // The wall follows the drivable width — constant four lanes except
    // through the Sharq plaza, where the road swells into the circle
    const maxLat = this.maxLatAt(p.s);
    let hitKerb = Math.abs(p.lat) > maxLat;
    // Which side the thing that was hit is on, as a contact normal. For a
    // barrier that is just which edge of the road the car ran out of, but
    // the plaza island below is not an edge — it is an obstacle in the
    // middle, and the car can be pushed either way off it. Reading the
    // sign off p.lat for both was wrong even before this mattered: it
    // decides the sign of intoWall, so an island hit could compute a
    // severity of zero on a real impact. Now that the same number also
    // decides which way the impact rotates the car, a wrong side spins it
    // the wrong way.
    let hitSide = Math.sign(p.lat) || 1;
    if (hitKerb) p.lat = THREE.MathUtils.clamp(p.lat, -maxLat, maxLat);

    // The plaza island is solid too: push out radially in (s, lat) space
    {
      const ds = this.track.deltaAhead(DRIFT_PLAZA.s, p.s);
      if (Math.abs(ds) < DRIFT_PLAZA.islandRadius + 4) {
        const dLat = p.lat - DRIFT_PLAZA.islandLat;
        const dist = Math.hypot(ds, dLat);
        const minR = DRIFT_PLAZA.islandRadius + 0.9; // half a car of margin
        if (dist < minR) {
          const push = minR - dist;
          p.s = this.track.wrap(p.s + (ds / (dist || 1)) * push);
          p.lat += (dLat / (dist || 1)) * push;
          // The island is on the side the car was pushed AWAY from.
          hitKerb = true;
          hitSide = -(Math.sign(dLat) || 1);
        }
      }
    }

    if (hitKerb) {
      // A wall hit is not one thing. The speed component INTO the
      // barrier decides what happened: near-parallel contact is a scrape
      // that grinds the door, a steep arrival is a crash that deflects
      // the nose, kills real speed and bounces the car back off.
      const side = hitSide;
      const intoWall = Math.max(
        0,
        (Math.sin(this.heading) * p.speed * driftScrub + this.slipVel) * side
      );
      const hit = solveWallImpact({
        into: intoWall,
        heading: this.heading,
        side,
        crashResist: this.tune.crashResist,
      });
      // Sustained rubbing: friction scales with how hard the car is
      // pressed into the steel, not a flat rate
      p.speed *= 1 - scrapeDrag(hit.severity) * dt;
      this.heading = hit.heading;
      this.slipVel *= 0.2;
      // The wall ends the slide — and takes the unbanked style points
      // and the multiplier with it. A chain you can carry through a
      // barrier is a chain that rewards bouncing off one.
      this.driftYaw *= 0.25;
      breakChain(this.ds);
      if (this.scrapeCooldown <= 0) {
        this.scrapeCooldown = 0.5;
        // The impact itself, once per contact: energy loss and a shove
        // off the barrier, both scaled by how hard it was hit — and by
        // how much of it a cage absorbs
        p.speed *= hit.speedMul;
        this.slipVel = hit.slipVel;
        // ...and the rotation it imparts. A nose-first clip is pushed
        // straight along the barrier; a tail-first one throws the back
        // out and tucks the nose in, and past crashSpinRate that is more
        // than the tyres can answer and the car goes round. This is the
        // same momentum spin a lost slide enters, which until now no
        // impact could reach however hard it was.
        if (hit.spin) spinFromImpact(this.ds, hit.yaw);
        else this.driftYaw += hit.kick;
        this.events.onBump();
        this.lapDirty = true;
        if (this.inBattle) this.bstat.contacts++;
        this.spawnSparks(side, hit.severity);
        this.sound?.scrape(hit.severity);
        this.shake = Math.max(this.shake, hit.shake);
        if (this.inBattle)
          p.sp = Math.max(
            0,
            p.sp - Math.round(hit.spLoss * (1 - this.tune.crashResist))
          );
      }
    }

    // Lap timing: a lap counts when the start line is crossed after
    // covering (almost) the full circuit since the previous crossing.
    this.lapDistance += p.speed * dt;
    const unwrapped = p.s + p.speed * dt;
    if (unwrapped >= this.track.length) {
      const now = performance.now();
      if (this.lapDistance >= this.track.length * 0.995) {
        const ms = now - this.lapStartAt;
        recordLap(ms);
        // A lap with no contact and no spin pays, on the open road.
        const cleanKd = !this.lapDirty && !this.inBattle ? CLEAN_LAP_KD : 0;
        if (cleanKd) addKd(cleanKd);
        this.events.onLap?.(ms, cleanKd);
      }
      this.lapDirty = false;
      this.lapStartAt = now;
      this.lapDistance = 0;
    }
    p.s = this.track.wrap(unwrapped);

    this.track.pose(p.s, p.lat, this.v1, this.v2);
    this.track.tangentAt(p.s, this.v3);
    this.playerMesh.position.copy(this.v1);
    this.v4.copy(this.v1).add(this.v3);
    this.playerMesh.lookAt(this.v4);
    // Body language: nose follows the heading, and the shell moves on
    // its springs.
    this.carBody.rotation.y = -(this.heading * 0.85 + this.driftYaw);

    // --- Roll, from cornering force rather than from steering angle.
    //
    // This used to be `heading * 0.06 + driftYaw * 0.1`: a fraction of
    // the angle the car was POINTING at. A car does not lean because its
    // nose is turned, it leans because the tyres are pushing it sideways
    // — so a car crawling through a car park at full lock leant as hard
    // as one at 200 through a sweeper, and a fast sweeper taken with the
    // wheel nearly straight barely leant at all. Backwards in both
    // directions.
    //
    // Lateral acceleration, properly: the rate at which the direction of
    // TRAVEL is turning, times how fast it is going. Both halves are
    // already in this model — the road's own curvature, and the slip
    // angle between where the car points and where it is going — so this
    // is bookkeeping rather than a new force.
    const beta = Math.atan2(
      Math.sin(this.heading) * p.speed * driftScrub + this.slipVel,
      Math.max(1, p.speed)
    );
    const betaRate = (beta - this.prevBeta) / Math.max(dt, 1e-4);
    this.prevBeta = beta;
    const latAccel = lateralAccel(this.curvature, p.speed, betaRate);
    // One consequence worth knowing before somebody files it as a bug:
    // holding lock on a STRAIGHT eventually produces almost no lean. The
    // handling model is lane-relative — steering sets a crab angle
    // rather than integrating into a circle — so once that angle
    // settles, the direction of travel has stopped changing and there is
    // genuinely no cornering force left to lean against. The transient
    // is there (measured: a peak of 2.4 degrees on turn-in, settling to
    // 0.3), and the track's own curvature carries the rest: the Ras
    // Al-Ard sweep leans the car 1.75 degrees with the wheel dead
    // straight. Adding a term to make a forceless state lean anyway
    // would be putting back exactly what this change took out.
    //
    // Leaning OUT of the corner, which is what a car on soft springs
    // does; the sign is asserted in tests/body.mjs rather than trusted.
    // Per car, not one number for the fleet. This was a static, so a
    // pickup leaned exactly as far as a race-kitted supercar — 3.15
    // degrees at 1.43 g, all sixteen. The tune carries a roll gradient
    // now (mods.ts rollMaxFor), off the silhouette and what is bolted to
    // it, and coilovers finally do the most visible thing stiffer
    // springs do.
    //
    // --- Pitch, from what the car is actually doing rather than from
    // where the pedals are. Pedal position lies: a car against its
    // governor is at full throttle and not accelerating, and one
    // spinning its wheels is at full throttle and barely moving.
    const longAccel = (p.speed - this.prevSpeed) / Math.max(dt, 1e-4);
    this.prevSpeed = p.speed;
    this.longAccel = longAccel;

    // Both on springs — the one law in attitude.ts, which the rival and
    // the traffic go through too. A body settles on its suspension; it
    // does not arrive.
    stepAttitude(this, latAccel, longAccel, this.tune.rollMax, dt, this.tune.diveMax);
    this.carBody.rotation.z = this.roll;
    this.carBody.rotation.x = this.pitch;
    // ...and the wheels stay where the road is. Those two lines rotate
    // the group the wheels are CHILDREN of, so until now the contact
    // patches leaned with the shell: at the street sedan's six degrees
    // of roll the outer wheel was driven 90 mm down through the tarmac
    // and the inner one lifted the same distance clear of it.
    this.applySuspension(this.carBody, this.roll, this.pitch);
    this.latAccel = latAccel;

    // The lamps, bolted on. One copy of the body's attitude and the
    // beams dive under braking, lift under power, roll into a corner and
    // — the one that shows most — sweep across the scenery as the tail
    // steps out, because driftYaw is part of that rotation.
    this.lampRig.rotation.copy(this.carBody.rotation);

    // Adaptive front lighting. Real swivelling lamps lead the car into a
    // corner by up to about fifteen degrees; this leads by eight at full
    // lock, damped so it leans rather than twitches on every correction.
    const swivelTarget = this.steerSmooth * 5.5;
    this.lampSwivel += (swivelTarget - this.lampSwivel) * Math.min(1, dt * 4);
    this.headlight.target.position.x = this.lampSwivel + this.headlight.position.x;
    this.headlightR.target.position.x = this.lampSwivel + this.headlightR.position.x;

    // Lit-up rears visibly overspin the road speed — the launch tell.
    //
    // The wheels roll at the component of travel along the car's OWN
    // axis, not at road speed. Sideways they turn slower than the car is
    // moving; at ninety degrees they stop turning altogether while the
    // car is still doing a hundred; past ninety, in a spin that has come
    // round, they turn backwards. It is the same cos that decides how
    // much of the velocity the tyre can roll off and how much it has to
    // scrub, and until now the wheels were spinning merrily at road
    // speed through the middle of a spin.
    spinWheels(
      this.carBody,
      p.speed * Math.cos(this.driftYaw),
      dt,
      -this.steerSmooth * HANDLING.roadWheelLock,
      this.brakeOut?.lock ?? 0,
      this.wheelspin
    );
    this.updateDriver(dt);
    if (typeof window !== "undefined" && !(window as unknown as { __ikSolve?: unknown }).__ikSolve) {
      // Debug hook: lets the IK test drive the solver directly
      (window as unknown as { __ikSolve: unknown }).__ikSolve = (
        arm: { shoulder: THREE.Object3D; elbow: THREE.Object3D; upper: number; lower: number },
        target: THREE.Vector3,
        pole: THREE.Vector3
      ) =>
        solveTwoBone({
          root: arm.shoulder,
          mid: arm.elbow,
          upper: arm.upper,
          lower: arm.lower,
          target,
          pole,
          // The same limits and softening the driver passes. A hook that
          // drove the bare solver measured the pre-limit chain: joint
          // limits and the reach edge both read as broken while every
          // arm in the game was fine.
          minBend: (RIG.driver.elbowMinDeg * Math.PI) / 180,
          maxBend: (RIG.driver.elbowMaxDeg * Math.PI) / 180,
          softReach: RIG.driver.softReach,
        });
    }
    const brakeLit = this.brake > 0 || this.handbrake;
    setBrakeLamps(this.carBody, brakeLit);
    // The airbrake, on the same fact the lamps light on, so the wing
    // and the lamps can never disagree about whether the car is braking.
    poseWing(this.carBody, Math.max(this.brake, this.handbrake ? 1 : 0), p.speed, dt);

    // Traffic collisions. Severity comes from the closing speed, the way
    // it does on a real bumper: matching the flow and tapping a car is a
    // shunt; arriving 80 km/h faster is a wreck.
    if (this.bumpCooldown <= 0) {
      for (const t of this.traffic) {
        const ds = this.track.deltaAhead(p.s, t.s);
        // Margins sized to the 1.12x presence scale in cars.ts — the
        // hitbox stays a touch inside the visual metal (forgiving beats
        // phantom contact), but not so far that bumpers overlap.
        if (Math.abs(ds) < 4.4 && Math.abs(t.lat - p.lat) < 2.1) {
          this.bumpCooldown = 1;
          const rel = p.speed - t.speed; // + = we ran into them
          const closing = Math.abs(rel);
          const shove0 = Math.sign(p.lat - t.lat) || 1;
          const hit = solveTrafficImpact({
            closing,
            heading: this.heading,
            shove: shove0,
            fromBehind: rel < 0,
            crashResist: this.tune.crashResist,
          });
          const sev = hit.severity;
          if (rel >= 0) {
            // We hit them: the closing speed is mostly shed, and a harder
            // hit sheds proportionally more of it
            p.speed = Math.max(
              0,
              t.speed + rel * (0.4 - 0.25 * sev * (1 - this.tune.crashResist))
            );
            // Knock the player out of the hitbox, or the cooldown
            // re-bumps forever and glues them to the traffic car's tail.
            if (ds >= 0) p.s = this.track.wrap(t.s - 5.0);
          } else {
            // They hit us: a rear shunt shoves the car forward by a share
            // of the striker's closing momentum — not to its full speed,
            // which would be a free elastic slingshot off every bumper.
            p.speed += closing * 0.45;
            if (ds < 0) p.s = this.track.wrap(t.s + 5.0);
          }
          // The nose glances off toward the open side and the body gets
          // kicked off line — a shunt is never perfectly square
          const shove = shove0;
          p.lat += shove * (0.4 + 0.9 * sev);
          this.heading = hit.heading;
          // Being hit from BEHIND turns the car far more than running
          // into the back of something: the push is behind the centre of
          // mass, which is the whole principle of a PIT manoeuvre. Hard
          // enough and it lets go into the same spin a lost slide does.
          if (hit.spin) spinFromImpact(this.ds, hit.yaw);
          else this.driftYaw = this.driftYaw * 0.25 + hit.kick;
          breakChain(this.ds);
          this.events.onBump();
          this.lapDirty = true;
          if (this.inBattle) this.bstat.contacts++;
          this.spawnSparks(shove, sev);
          this.sound?.bump(0.5 + sev);
          this.shake = hit.shake;
          if (this.inBattle)
            p.sp = Math.max(
              0,
              p.sp - Math.round(hit.spLoss * (1 - this.tune.crashResist))
            );
          break;
        }
      }
    }
  }

  private updateTraffic(dt: number): void {
    for (const t of this.traffic) {
      const was = t.speed;
      // Ease off if another civilian is right ahead in the same lane.
      //
      // Find the NEAREST one and brake once. This used to brake once per
      // car it found, inside the loop — so a queue four deep took four
      // times the deceleration in a single frame, and the driver-IK test
      // measured 72 m/s2 off a rule whose whole point is a 6 m/s2 limit.
      // Seven g in a Corolla. It was invisible while nothing read the
      // number; the moment a driver's body was solved from it, the body
      // folded like a crash test.
      let lead: TrafficCar | null = null;
      let leadGap = Infinity;
      for (const o of this.traffic) {
        if (o === t) continue;
        const ds = this.track.deltaAhead(t.s, o.s);
        if (ds > 0 && ds < 14 && Math.abs(o.lat - t.lat) < 2 && ds < leadGap) {
          leadGap = ds;
          lead = o;
        }
      }
      // A patrol car decides what it wants BEFORE the car in front gets
      // a say, so the brake below still has the last word: a pursuit
      // that ignored the traffic would drive through it, and there is no
      // traffic-to-traffic collision here to stop it. The way past a
      // slower car is the lane change, which is what the chase does.
      // Patrol cars only, and asked of the MESH: `onCall` is `false`
      // rather than undefined on every civilian — `police && ...` on a
      // car that is not police is false, not absent — so testing it for
      // undefined would have run the pursuit on all forty-six, and any
      // hatchback on the road could have taken up the chase.
      if (t.mesh.userData.police) this.updatePursuit(t, dt);
      if (lead) t.speed = Math.max(lead.speed * 0.95, t.speed - 6 * dt);
      // What the car just did to itself, which is the only longitudinal
      // kinematics a civilian has. Differenced here rather than inside
      // the driver solver because only a fraction of the traffic is
      // solved at any moment (see TRAFFIC_DRIVERS_SOLVED) and the speed
      // has to be tracked for all of them or the difference is taken
      // across however many frames that car last happened to be near.
      t.accel = dt > 0 ? (t.speed - was) / dt : 0;
      t.s = this.track.wrap(t.s + t.speed * dt);
      this.track.pose(t.s, t.lat, this.v1, this.v2);
      this.track.tangentAt(t.s, this.v3);
      t.mesh.position.copy(this.v1);
      this.v4.copy(this.v1).add(this.v3);
      t.mesh.lookAt(this.v4);
      // Every civilian, every frame — not on the driver budget. These
      // are the cars the player threads between; a lean that froze
      // mid-corner when its car dropped out of the budget would be the
      // old nearest-first driver bug on the whole shell.
      this.poseAiBody(t.mesh, t.body, this.aiLatAccel(t.body, t.s, t.speed, 0, dt), t.accel, dt);
      // The lamps on the back of the car you are closing on. Traffic has
      // braked for the car in front of it all along and never showed it.
      this.brakeLamps(t, looksLikeBraking(t.accel, t.speed), dt);
      // Road wheels on the same smoothed steer the driver's hands are
      // on. Out of the driver budget's range the steer is stale, and
      // held — at 120 m and more that is a wheel nobody can see.
      spinWheels(t.mesh, t.speed, dt, -t.steerVis * HANDLING.roadWheelLock);
      // The bar. Every frame and at any range, unlike the driver rigs:
      // a light bar is the one thing on this road you are MEANT to see
      // from half a kilometre away, and it costs two numbers.
      const pol = t.mesh.userData.police as
        | { left: THREE.MeshStandardMaterial; right: THREE.MeshStandardMaterial; phase: number }
        | undefined;
      if (pol) {
        const lamps = t.onCall
          ? policeLamps(this.clock.elapsedTime + pol.phase)
          : { left: POLICE.lampOff, right: POLICE.lampOff };
        pol.left.emissiveIntensity = lamps.left;
        pol.right.emissiveIntensity = lamps.right;
      }
    }
    this.solveTrafficDrivers(dt);
  }

  /** How far from the centreline the car can get before the barrier. */
  private maxLatAt(s: number): number {
    return this.track.halfWidthAt(s) - WALL_INSET;
  }

  /**
   * How far onto the shoulder the car is, 0 at the racing surface and 1
   * against the barrier.
   *
   * One answer for the kerb buzz and the dust it throws up, because they
   * are the same event heard and seen. They used to be one answer and no
   * question: the buzz had its own edge constant that disagreed with the
   * wall by 250 mm, and nothing was watching.
   */
  private shoulder(s: number, lat: number): number {
    const edge = this.maxLatAt(s) - SHOULDER_M;
    return THREE.MathUtils.clamp((Math.abs(lat) - edge) / SHOULDER_M, 0, 1);
  }

  /**
   * A patrol car deciding whether it has seen something.
   *
   * Runs on patrol cars only — `onCall` is defined on those and on
   * nothing else — and does nothing at all on most frames, because most
   * of the time nobody is racing past one.
   *
   * The DECISION is not here: provokes(), patienceAfter() and
   * pursuitSpeed() are in src/game/police.ts, pure and tested without a
   * browser. What is here is the driving: the speed it asks of itself,
   * the lane it pulls into, and the bar going on and off.
   */
  private updatePursuit(t: TrafficCar, dt: number): void {
    const p = this.player;
    // Signed gap, positive when the racer is AHEAD of the patrol car —
    // which is what being raced past means.
    const gap = this.track.deltaAhead(t.s, p.s);
    const look = { gap, lat: Math.abs(p.lat - t.lat), speed: p.speed };

    if (t.chase <= 0) {
      // Not chasing — but it may still be coming down off one. Back to
      // its lane and its pace, both slower than it left them: giving up
      // is not urgent the way giving chase is.
      if (Math.abs(t.lat - t.homeLat) > 0.01) {
        t.lat += THREE.MathUtils.clamp(t.homeLat - t.lat, -3 * dt, 3 * dt);
      }
      if (t.homeSpeed > 0 && t.speed > t.homeSpeed) {
        t.speed = Math.max(t.homeSpeed, t.speed - 4 * dt);
      }
      // Does this pass start one?
      //
      // Gated on the race being live: during the intro film and while
      // the player is locked the car is being flown by the game rather
      // than driven, and a patrol car that pulled out at a cinematic
      // would be answering something the player did not do.
      if (this.locked || this.cine || !provokes(look)) return;
      t.chase = PATIENCE;
      t.homeSpeed = t.speed;
      t.homeOnCall = t.onCall === true;
      t.onCall = true;
      return;
    }

    t.chase = patienceAfter(t.chase, look, dt);
    if (t.chase <= 0) {
      // Gave up. Back to the lane it left and the bar it had.
      t.onCall = t.homeOnCall;
      return;
    }

    // Chasing: take the racer's speed plus a margin while behind, and
    // move across to their lane. The same asymmetric authority the
    // rival gets — a car can shed speed faster than it can find it.
    const want = pursuitSpeed(p.speed, gap);
    t.speed += THREE.MathUtils.clamp(want - t.speed, -22 * dt, 13 * dt);
    // Across to the racer's lane, at the rival's lateral rate.
    t.lat += THREE.MathUtils.clamp(p.lat - t.lat, -6 * dt, 6 * dt);
  }

  /**
   * Pose the traffic's drivers — but only the ones close enough to be
   * seen doing it.
   *
   * Every car on this road carries a driver now, which is thirty rigs.
   * Solving all of them every frame would spend most of the work on
   * cars behind the camera or half a kilometre up the road. In-range
   * rigs are solved STALEST FIRST on a fixed budget: with six or fewer
   * in range every driver solves every frame with dt unchanged --
   * bit-identical to solving them all -- and with more than six each
   * solves six-Nths of the frames with its accumulated sim time handed
   * to that solve, so the eases converge at the same rate and the IK
   * (which lands exactly on each solve) is simply sampled less often.
   *
   * It used to be nearest-first, and nearest-first had a failure mode
   * this replaces: a rig that dropped out of the top six FROZE at its
   * last solved pose -- held lock, held lean -- because the solver
   * writes pose absolutely and nothing ever reset it. The old comment
   * here claimed evicted cars "keep the seated rest pose"; the code did
   * not do that, and staleness scheduling makes the claim unnecessary
   * rather than making it true. A car re-entering range after a long
   * absence has its accumulator capped at 0.25 s, and 0.25 times the
   * slowest rig rate is past 1, so its first solve snaps to the correct
   * pose at the range edge instead of easing there visibly.
   */
  private solveTrafficDrivers(dt: number): void {
    const near: TrafficCar[] = [];
    for (const t of this.traffic) {
      const rig = t.mesh.userData.driver as DriverRig | undefined;
      if (!rig) continue;
      // Every rig ages, in range or not, so a car wandering back into
      // range presents an honest "how long since I was posed".
      t.rigDt += dt;
      // Signed gap, so a car just behind you counts as close too
      const gap = Math.abs(this.track.deltaAhead(this.player.s, t.s));
      if (gap < TRAFFIC_DRIVER_RANGE) near.push(t);
    }
    // Cap the count as well as the range: a queue in one lane could put
    // a dozen cars inside the radius at once. Stalest first -- V8's sort
    // is stable, so at six or fewer this degenerates to solving all of
    // them, every frame, in spawn order.
    near.sort((a, b) => b.rigDt - a.rigDt);
    for (let i = 0; i < near.length && i < TRAFFIC_DRIVERS_SOLVED; i++) {
      const t = near[i];
      const rig = t.mesh.userData.driver as DriverRig;
      // The sim time this solve answers for. A car that has been out of
      // range for a minute needs a SNAP, not a lurch — so it gets the
      // one dt that means exactly that: dt >= 1, the whole-second settle
      // cars.ts uses to plant a fresh rig, which both stepSpring and
      // lagK answer by putting the pose where it belongs and stopping.
      //
      // This used to cap at 0.25 s and rely on 0.25 x the slowest rig
      // rate landing past 1, which the linearised min(1, dt*rate) read
      // as a snap. Two things were wrong with that: the springs — the
      // lean, the fold, the head — never saw the clamp at all, so a
      // stale rig integrated a quarter-second of swing at the range
      // edge and lurched exactly the way the comment promised it would
      // not; and the clamp itself was an artefact of the linearisation
      // rather than anything anyone chose. Said outright, it is true of
      // the whole rig and survives the eases being integrated properly.
      const dtSolve = t.rigDt > 0.25 ? 1 : t.rigDt;
      t.rigDt = 0;
      // Traffic holds its lane, so the lane term is zero and this is
      // the road term it always had — now stated once, in aiSteerWant,
      // where the rival and the remotes read it too.
      const steerWant = this.aiSteerWant(t.s, t.lat, t.lat);
      t.steerVis += (steerWant - t.steerVis) * lagK(RIG.rival.steerRate, dtSolve);
      this.track.pose(
        t.s + lookAheadFor(t.speed),
        t.lat * RIG.driver.lookLatK,
        this.v1,
        this.v2
      );
      this.v1.y += RIG.driver.lookHeight;
      // Traffic leans too. The g is the road's, not the driver's: a car
      // holding its lane through a bend is still pulling v-squared over
      // the radius — the same lateral g the shell was just settled on,
      // so the driver and the body they sit in answer one number.
      // Solved with a zero brake and a steady throttle because that is
      // what a cruising car is doing — but a body that never answers
      // the corner is the difference between a person driving and a
      // mannequin being carried along, and traffic is what the player
      // spends the night threading between.
      const tLat = t.body.latAccel;
      // ...and they brake. The brake and the longitudinal g were both
      // hard-coded zero here, which meant a civilian standing on the
      // pedal behind a slower car sat perfectly upright with their foot
      // in the air — the same mannequin the comment above objects to,
      // on the axis it did not check. The pressure is smoothed for the
      // same reason the rival's is: traffic decides to lift on one
      // frame and the fold should not snap.
      const wantBrake =
        t.accel < RIG.rival.brakeAccel
          ? Math.min(1, -t.accel / RIG.rival.brakeScale)
          : 0;
      t.brakeVis += (wantBrake - t.brakeVis) * lagK(RIG.rival.pedalRate, dtSolve);
      solveDriverRig(
        rig,
        t.steerVis,
        // Off the throttle while braking, as anyone is.
        RIG.rival.cruiseThrottle * (1 - t.brakeVis),
        t.brakeVis,
        this.v1,
        dtSolve,
        tLat,
        t.accel
      );
    }
  }

  /** The rolling start (see HORN_FIRST_S). Both cars roll at the start speed
   *  and no faster until the flag. Three horns sound a second apart; the flag
   *  drops once the third has finished. A throttle before the third horn is a
   *  false start: back to the line, and the horns begin again after a pause. */
  private stepRollingStart(dt: number): void {
    const rs = this.rollingStart;
    if (!rs) return;
    if (!this.inBattle) {
      this.rollingStart = null;
      this.sound?.hornOff();
      return;
    }
    const p = this.player;
    const r = this.rival;
    rs.t += dt;
    p.speed = ROLLING_START;
    if (r) r.speed = ROLLING_START;
    if (rs.hornOffAt !== null && rs.t >= rs.hornOffAt) {
      this.sound?.hornOff();
      rs.hornOffAt = null;
      if (rs.horns >= 3) {
        // The third horn has finished: the flag drops, and the race clock starts.
        this.rollingStart = null;
        this.bstat.startAt = performance.now();
        if (r) {
          this.events.onMessage("GO — يلا!", `"${r.def.taunt}"`);
          // The crew, over the radio, as the flag drops
          this.voice.radioSpeak("يلا، خلّه وراك — روح!", { pitch: 1.05, rate: 1.2 });
        }
        return;
      }
    }
    if (rs.horns < 3 && this.rawThrottle > FALSE_START_THROTTLE) {
      // Jumped the flag: back to the line, and the horns start again.
      rs.horns = 0;
      rs.next = rs.t + FALSE_START_PAUSE_S;
      this.sound?.hornOff();
      rs.hornOffAt = null;
      this.events.onMessage("FALSE START — رجعة", "Back to the line. Three horns again.");
      return;
    }
    if (rs.horns < 3 && rs.t >= rs.next) {
      rs.horns++;
      this.sound?.hornOn();
      rs.hornOffAt = rs.t + HORN_LEN_S;
      rs.next = rs.t + HORN_GAP_S;
      if (rs.horns < 3) this.events.onMessage(`HORN ${rs.horns}/3`);
    }
  }

  private updateRival(dt: number): void {
    const r = this.rival;
    if (!r) return;

    // During the intro film the rival holds formation on the player's
    // flank — the two-shot needs both cars filling the frame, not the
    // rival cruising off on its own errand. AI resumes at the flag.
    if (this.cine && this.cine.r === r) {
      const p = this.player;
      r.speed = p.speed;
      // The film opens on the challenge, so it opens where a challenge
      // happens: the rival up the road IN YOUR LANE, with the gap the
      // beams have to cross. It then closes to half a car ahead and one
      // lane over for the two-shot — a dead-level two-shot is a flat one
      // — and lineUpAbreast levels the pair again at the flag.
      //
      // The gap closes on an ease rather than a cut, because the shot
      // change at CINE_FLASH_END is a CUT and a car that teleports
      // across it is the one thing a cut cannot hide.
      const ct = (performance.now() - this.cine.start) / 1000;
      // The gap holds through the CHALLENGE and the ANSWER — the answer
      // shot is the rival closing on you, so a gap already shut before
      // it starts has nothing to show — and shuts across the orbit,
      // where the camera is on the rival's bodywork and not on the road
      // between the cars. Both shot changes are cuts, and a car that
      // teleports across a cut is the one thing a cut cannot hide.
      const close = THREE.MathUtils.clamp(
        (ct - CINE_ANSWER_END) / (CINE_ORBIT_END - CINE_ANSWER_END),
        0,
        1
      );
      const eased = close * close * (3 - 2 * close);
      r.s = this.track.wrap(
        p.s + THREE.MathUtils.lerp(CINE_FLASH_GAP, 1.2, eased)
      );
      // Same lane while the beams are going in; the pair separates as
      // the rival drops back alongside.
      const lane = THREE.MathUtils.lerp(
        p.lat,
        this.abreastLane(r.s, p.lat),
        eased
      );
      const wasLat = r.lat;
      r.lat += (lane - r.lat) * Math.min(1, dt * 6);
      r.targetLat = lane;
      this.track.pose(r.s, r.lat, this.v1, this.v2);
      this.track.tangentAt(r.s, this.v3);
      r.mesh.position.copy(this.v1);
      this.v4.copy(this.v1).add(this.v3);
      r.mesh.lookAt(this.v4);
      this.poseAiBody(r.mesh, r.body, this.aiLatAccel(r.body, r.s, r.speed, dt > 0 ? (r.lat - wasLat) / dt : 0, dt), 0, dt);
      r.braking = false;
      this.brakeLamps(r, false, dt);
      // Holding formation is still driving: hands on the wheel for the
      // two-shot, feet steady on a cruise throttle — and the road wheels
      // turned the way the hands are, easing into the abreast lane.
      this.animateRivalDriver(r, 0, dt);
      spinWheels(r.mesh, r.speed, dt, -r.steerVis * HANDLING.roadWheelLock);
      poseWing(r.mesh, r.brakeVis, r.speed, dt);
      return;
    }

    const top = r.def.topSpeedKmh / KMH;
    let targetSpeed: number;

    if (r.state === "battle" && this.sampleRivalSpeed !== null) {
      // The sample race (src/app/(en)/demo): a rival at the pace it was
      // given, not one matched to the player. Nothing else in the game sets it.
      targetSpeed = this.sampleRivalSpeed;
    } else if (r.state === "cruise") {
      // Hang around the player so the chase never gets dull.
      const gap = this.track.deltaAhead(this.player.s, r.s);
      targetSpeed = cruisePace(gap);
    } else if (r.state === "battle") {
      const gap = this.track.deltaAhead(this.player.s, r.s);
      // The rival is matched to the player's car. Its own top speed alone
      // let a rival run away from a slower car, and left a faster one with
      // nothing to do; capping it at the player's top (plus 2%) keeps every
      // battle close until the SP decides it.
      const matchTop = Math.min(top, this.topSpeedRef * 1.02);
      if (gap > 0) {
        // Rival leads: let the player claw back unless they're slow.
        targetSpeed = matchTop * leadPace(gap);
      } else {
        // Chasing — capped below the player's ~92 m/s ceiling so a clean
        // driver can hold a lead against every rival, boss included.
        //
        // ...and the rival gets the tow too, or the wake is a mechanic
        // only one car on the road is allowed to use. It sits in your
        // air and closes, which is what a driver would do and what makes
        // a lead something you have to defend rather than merely reach.
        //
        // Drag goes as v-squared, so a given power against a discounted
        // drag reaches roughly 1/sqrt of it — a full tow is worth about
        // 30%, and it goes to the slower cars, which is where it matters.
        // The 90 m/s ceiling is applied AFTER, deliberately: it is the
        // promise that a clean driver can hold a lead, and a wake is not
        // a reason to break it. A rival already fast enough to sit on
        // that cap gains nothing from the tow; one that is not can use
        // your air to get back on terms.
        const rTow = solveTow({
          gap: this.track.deltaAhead(r.s, this.player.s) - 4.5,
          lat: this.player.lat - r.lat,
          speed: r.speed,
        });
        targetSpeed = Math.min((matchTop * 1.05) / Math.sqrt(rTow.drag), 90);
      }
    } else {
      targetSpeed = Math.max(0, r.speed - 8 * dt); // defeated: pull over
      r.targetLat = ROAD_HALF_WIDTH - 1.4;
    }

    const prevSpeed = r.speed;
    if (r.state === "defeated") {
      r.speed = targetSpeed;
      r.braking = r.speed > 0.5;
    } else {
      // Down to the target the way a driver gets there: off the gas for a
      // little, on the brakes for a lot. It used to shed 22 m/s² for
      // either, which is 2.2 g of braking to lose two km/h.
      const pull = rivalPull(
        pullAt(r.tune, r.speed),
        pullAt(this.tune, r.speed),
        this.rivalIndex / (RIVALS.length - 1)
      );
      const pace = solvePace(r.speed, targetSpeed, r.braking, pull, dt);
      r.speed = pace.speed;
      r.braking = pace.braking;
    }
    this.brakeLamps(r, r.braking, dt);

    // Lane choice: dodge traffic ahead.
    if (r.state !== "defeated") {
      let blocked = false;
      for (const t of this.traffic) {
        const ds = this.track.deltaAhead(r.s, t.s);
        if (ds > 0 && ds < 42 && Math.abs(t.lat - r.targetLat) < 2.4) {
          blocked = true;
          break;
        }
      }
      if (blocked) {
        let bestLane = r.targetLat;
        let bestClear = -1;
        for (const lane of LANES) {
          let clear = 200;
          for (const t of this.traffic) {
            const ds = this.track.deltaAhead(r.s, t.s);
            if (ds > -6 && Math.abs(t.lat - lane) < 2.4) clear = Math.min(clear, ds);
          }
          if (clear > bestClear) {
            bestClear = clear;
            bestLane = lane;
          }
        }
        r.targetLat = bestLane;
      }
    }
    const wasLat = r.lat;
    r.lat += THREE.MathUtils.clamp(r.targetLat - r.lat, -6 * dt, 6 * dt);

    r.s = this.track.wrap(r.s + r.speed * dt);
    this.track.pose(r.s, r.lat, this.v1, this.v2);
    this.track.tangentAt(r.s, this.v3);
    r.mesh.position.copy(this.v1);
    this.v4.copy(this.v1).add(this.v3);
    r.mesh.lookAt(this.v4);
    // The shell on its springs, the hubs on the road, the fronts turned
    // — the rival is a car, not a decal that tracks the centreline.
    const longAccel = dt > 0 ? (r.speed - prevSpeed) / dt : 0;
    this.poseAiBody(r.mesh, r.body, this.aiLatAccel(r.body, r.s, r.speed, dt > 0 ? (r.lat - wasLat) / dt : 0, dt), longAccel, dt);
    this.animateRivalDriver(r, longAccel, dt);
    // After the driver, so the road wheels take this frame's steer and
    // not last frame's — and the wing the brake pressure the driver's
    // foot was just solved with, which is what their lamps light on too.
    spinWheels(r.mesh, r.speed, dt, -r.steerVis * HANDLING.roadWheelLock);
    poseWing(r.mesh, r.brakeVis, r.speed, dt);
  }

  /**
   * Signed curvature of the road at `s`, 1/m: the two-tangent estimate
   * over an 8 m window that the player's cornering force has always
   * used. One formula, every reader — the player's push and roll, the
   * AI shells, and the civilians' hands.
   */
  private curvatureAt(s: number): number {
    this.track.tangentAt(s, this.cv1);
    this.track.tangentAt(s + 8, this.cv2);
    const crossY = this.cv1.z * this.cv2.x - this.cv1.x * this.cv2.z;
    return -Math.asin(THREE.MathUtils.clamp(crossY, -1, 1)) / 8;
  }

  /**
   * An AI car's lateral acceleration, from its own kinematics exactly
   * as the player's is computed: the road's curvature plus the rate its
   * slip angle changes, times its speed. `latRate` is how fast it is
   * crossing the road, m/s — a lane change; zero for a car holding its
   * lane, which still pulls v² over the radius.
   */
  private aiLatAccel(b: AiBody, s: number, speed: number, latRate: number, dt: number): number {
    const beta = Math.atan2(latRate, Math.max(1, speed));
    const betaRate = (beta - b.prevBeta) / Math.max(dt, 1e-4);
    b.prevBeta = beta;
    b.latAccel = lateralAccel(this.curvatureAt(s), speed, betaRate);
    return b.latAccel;
  }

  /**
   * Put an AI shell on its springs. Called right after lookAt, which
   * has just written a pure yaw into the mesh's quaternion: composing
   * the pitch and then the roll on top of it is Ry·Rx·Rz — the same
   * order the player's carBody uses (suspension.ts BODY_EULER_ORDER) —
   * so the one hub solver lands these wheels on the road too, and
   * lookAt rewriting the quaternion next frame means nothing
   * accumulates.
   *
   * The contact blob is a child of this same node; the player's is
   * re-parented onto the flat yaw node above its body, but an AI car has
   * no node above, so the blob is counter-rotated instead: Rz(−r)·Rx(−p)
   * exactly undoes the shell's Rx(p)·Rz(r) and the shadow stays on the
   * road.
   */
  private poseAiBody(mesh: THREE.Object3D, b: AiBody, latAccel: number, longAccel: number, dt: number): void {
    stepAttitude(b, latAccel, longAccel, b.rollMax, dt, b.diveMax);
    mesh.rotateX(b.pitch);
    mesh.rotateZ(b.roll);
    this.applySuspension(mesh, b.roll, b.pitch);
    const contact = mesh.userData.contact as THREE.Object3D | undefined;
    if (contact) {
      contact.rotation.order = "ZXY";
      contact.rotation.set(-b.pitch - Math.PI / 2, 0, -b.roll);
    }
  }

  /**
   * The rear lamps of a car that is not the player's.
   *
   * Nothing drove them. A rival slowing in front of you, a car in traffic
   * closing on a slower one and another player standing on the brakes all
   * looked exactly like a car holding its speed, at night, on a game
   * about following somebody. Held for a beat so a tap is a flash and not
   * one frame of one.
   */
  private brakeLamps(c: { mesh: THREE.Object3D; lamp: number }, braking: boolean, dt: number): void {
    c.lamp = braking ? PACE.lampHold : Math.max(0, c.lamp - dt);
    setBrakeLamps(c.mesh, c.lamp > 0);
  }

  private updateRemotes(dt: number): void {
    if (this.remotes.size === 0) return;
    const now = performance.now();
    for (const r of this.remotes.values()) {
      if (!r.mesh.visible) continue;
      // Dead-reckon from the last snapshot, then ease the shown car onto it.
      const age = Math.min((now - r.snapAt) / 1000, 1.5);
      const predicted = this.track.wrap(r.snapS + r.snapSpeed * age);
      const blend = Math.min(1, dt * 8);
      r.s = this.track.wrap(r.s + this.track.deltaAhead(r.s, predicted) * blend);
      const wasLat = r.lat;
      r.lat += (r.snapLat - r.lat) * blend;

      this.track.pose(r.s, r.lat, this.v1, this.v2);
      this.track.tangentAt(r.s, this.v3);
      r.mesh.position.copy(this.v1);
      this.v4.copy(this.v1).add(this.v3);
      r.mesh.lookAt(this.v4);
      // The same springs as everyone else, off the only kinematics the
      // wire gives us: the dead-reckoned lane blend and the snapshot
      // speed difference.
      this.poseAiBody(r.mesh, r.body, this.aiLatAccel(r.body, r.s, r.snapSpeed, dt > 0 ? (r.lat - wasLat) / dt : 0, dt), r.accel, dt);

      // Remote cruisers carry drivers too: steer dead-reckoned from the
      // lane blend, a steady cruise throttle, eyes on the road ahead.
      const rig = r.mesh.userData.driver as DriverRig | undefined;
      // The wheel is the car's, so it turns on every remote cruiser, whole-model ones included
      // (they have no driver figure). The lane they are moving to is the one the wire last named.
      // This was `(snapLat - lat) * 0.6` — a gain of its own, a third answer to the same question,
      // and no road in it at all.
      const steerWant = this.aiSteerWant(r.s, r.lat, r.snapLat);
      r.steerVis += (steerWant - r.steerVis) * Math.min(1, dt * RIG.rival.steerRate);
      // Their braking, from the snapshot difference: slowing by more than
      // a lifted throttle would. Smoothed, because snapshots arrive at the
      // network's rate rather than the frame's, and an unsmoothed brake
      // would step once per packet. Out here and not with the figure: a
      // car with an imported body has no figure, and its wing never moved.
      const theyBrake = looksLikeBraking(r.accel, r.snapSpeed);
      const wantBrake = theyBrake ? Math.min(1, -r.accel / RIG.rival.brakeScale) : 0;
      r.brakeVis += (wantBrake - r.brakeVis) * Math.min(1, dt * RIG.rival.pedalRate);
      this.brakeLamps(r, theyBrake, dt);
      if (rig) {
        // The glance. The rival's driver turns to look at you when you
        // pull alongside, and remote drivers did not — a cruiser running
        // door-to-door with you, the exact situation the runs score as
        // "beside remote", stared dead ahead like the mannequin every
        // comment in this file objects to. Same constants as the
        // rival's glance, so the two kinds of company behave alike;
        // aimConstrained clamps the neck and eases at its own rate, so
        // the head cannot snap however abruptly the gap opens.
        const glanceGap = this.track.deltaAhead(r.s, this.player.s);
        if (
          Math.abs(glanceGap) < RIG.rival.glanceGapM &&
          Math.abs(this.player.lat - r.lat) > RIG.rival.glanceLatM
        ) {
          this.v1.copy(this.playerMesh.position);
          this.v1.y += 0.6;
        } else {
          this.track.pose(
            r.s + lookAheadFor(r.snapSpeed),
            r.lat * RIG.driver.lookLatK,
            this.v1,
            this.v2
          );
          this.v1.y += RIG.driver.lookHeight;
        }
        // A remote player's driver leans on the g their shell was just
        // settled on — the road's curvature and the lane blend, the
        // only kinematics we have off the wire.
        const remLat = r.body.latAccel;
        solveDriverRig(
          rig,
          r.steerVis,
          r.snapSpeed > 0.5
            ? RIG.rival.cruiseThrottle * 1.5 * (1 - r.brakeVis)
            : 0,
          r.brakeVis,
          this.v1,
          dt,
          remLat,
          r.accel
        );
      }
      // After the driver, so the road wheels take this frame's steer.
      spinWheels(r.mesh, r.snapSpeed, dt, -r.steerVis * HANDLING.roadWheelLock);
      // And their wing, which the player's and the rival's have always
      // had and a remote's never did: somebody running an attack kit
      // alongside you had a wing bolted flat to the deck through every
      // braking zone on the lap. It reads their braking off the same
      // smoothed pedal their driver's foot uses.
      poseWing(r.mesh, r.brakeVis, r.snapSpeed, dt);
    }
  }

  /**
   * Count the night's runs.
   *
   * Everything here is measured off state the frame has already
   * computed — where the remote cars ended up, what wake the player is
   * in, how fast everyone is going — so this is arithmetic and a Set,
   * once a frame, and it costs nothing when nobody else is online.
   *
   * The one thing it does NOT do is decide what a run is worth or when
   * it is finished. That is quests.ts, so that the wording, the targets
   * and the payouts can all be read in one place and changed without
   * touching the engine.
   */
  private updateRuns(dt: number): void {
    this.besideRemote = false;
    if (this.remotes.size === 0) {
      // Still flush a pending save: a player who was online a moment ago
      // and is now alone has progress worth keeping.
      this.flushRuns();
      return;
    }

    const p = this.player;
    const kmh = p.speed * KMH;
    let nearest = Infinity;
    let matched = false;
    // The best wake a REMOTE PLAYER is giving us. `this.tow` is the one
    // the physics uses and it counts traffic and the rival too — a run
    // called "in their wake" that ticked up behind a lorry would be
    // measuring the wrong thing.
    let towOnline = 0;
    const half = (this.tune.lengthM || 4.5) / 2;
    const NOMINAL_HALF = 2.25;

    for (const [id, r] of this.remotes) {
      if (!r.mesh.visible) continue;
      const along = this.track.deltaAhead(p.s, r.s);
      const across = r.lat - p.lat;
      // Along the road and across it, not through the scenery: two cars
      // either side of a barrier on opposite carriageways are metres
      // apart in world space and are not driving together.
      const dist = Math.hypot(along, across);
      if (dist < nearest) nearest = dist;
      if (dist <= MET_M && !this.metThisSession.has(id)) {
        this.metThisSession.add(id);
        this.runs.metDrivers++;
        this.runsDirty = true;
      }
      if (dist <= TOGETHER_M) {
        this.besideRemote = true;
        if (
          kmh >= MATCHED_FLOOR_KMH &&
          r.snapSpeed * KMH >= MATCHED_FLOOR_KMH &&
          Math.abs(kmh - r.snapSpeed * KMH) <= MATCHED_KMH
        ) {
          matched = true;
        }
      }
      const gap = along - half - NOMINAL_HALF;
      if (gap > 0 && gap <= TOW_REACH) {
        towOnline = Math.max(
          towOnline,
          solveTow({ gap, lat: across, speed: p.speed }).strength
        );
      }
    }

    if (this.besideRemote) {
      this.runs.togetherM += p.speed * dt;
      this.runsDirty = true;
    }
    if (matched) {
      this.runs.matchedSeconds += dt;
      this.runsDirty = true;
    }
    // Half strength is "actually in it" rather than "clipping the edge
    // of it at forty metres" — the same threshold the HUD's tow bar
    // reads as a meaningful tow.
    if (towOnline > 0.5) {
      this.runs.towSeconds += dt;
      this.runsDirty = true;
    }

    this.settleRuns();
    this.flushRuns();
  }

  /** Announce and pay anything that just crossed its target. */
  private settleRuns(): void {
    const done = newlyDone(this.runsSeen, this.runs);
    if (done.length === 0) return;
    this.runsSeen = { ...this.runs };
    this.runsDirty = true;
    for (const q of done) this.events.onRunDone?.(q);
  }

  /** Write the totals out, at most every few seconds. */
  private flushRuns(): void {
    if (!this.runsDirty) return;
    const now = performance.now();
    if (now - this.runsSavedAt < 5000) return;
    this.runsSavedAt = now;
    this.runsDirty = false;
    saveProgress(this.runs);
  }

  /** A duel the referee says we won. Called from the hub client, because
   *  the referee lives on the server and the engine only mirrors it. */
  creditDuelWin(): void {
    this.runs.duelWins++;
    this.runsDirty = true;
    this.settleRuns();
  }

  /** The run the HUD should be showing: the first unfinished one, in the
   *  order quests.ts lists them, which is the order a night goes in. */
  private activeRun(): Quest | null {
    for (const q of QUESTS) {
      if ((this.runs[q.metric] ?? 0) < q.target) return q;
    }
    return null;
  }

  /** The totals, for the lobby's runs panel. A copy: nothing outside
   *  this class gets to write them. */
  getRuns(): QuestProgress {
    return { ...this.runs };
  }

  /**
   * The best wake the player is sitting in, this frame.
   *
   * Every car on the road is a candidate — traffic, the rival, other
   * people online — because the air does not know which of them you
   * happen to be racing. That is most of the point: a driver who is
   * losing ground on the straight can duck in behind a truck and come
   * back out on terms.
   *
   * Nose to tail, not centre to centre. A metre off the bumper of a
   * five-metre car and a metre off a four-metre one are the same
   * distance from the bodywork and a different `deltaAhead`, and the
   * wake starts at the bodywork.
   */
  private updateTow(): void {
    const p = this.player;
    const half = (this.tune.lengthM || 4.5) / 2;
    const cand: TowInput[] = [];
    // Traffic and remote cars carry no length of their own, so they get
    // the fleet's middle. Being half a metre out on where a wake starts
    // is well inside what the exponential does over that distance.
    const NOMINAL_HALF = 2.25;
    const add = (s: number, lat: number): void => {
      const gap = this.track.deltaAhead(p.s, s) - half - NOMINAL_HALF;
      if (gap > 0 && gap <= TOW_REACH) {
        cand.push({ gap, lat: lat - p.lat, speed: p.speed });
      }
    };
    for (const t of this.traffic) add(t.s, t.lat);
    if (this.rival) add(this.rival.s, this.rival.lat);
    for (const r of this.remotes.values()) add(r.s, r.lat);
    this.tow = bestTow(cand);
  }

  private updateBattle(dt: number): void {
    const r = this.rival!;
    const gap = this.track.deltaAhead(this.player.s, r.s); // >0 → rival ahead

    // Telemetry for the results card
    this.bstat.dist += this.player.speed * dt;
    this.bstat.topSpeed = Math.max(this.bstat.topSpeed, this.player.speed * KMH);
    this.bstat.maxLead = Math.max(this.bstat.maxLead, this.player.sp - r.sp);

    if (gap > 4) {
      let drain = 1.7 + Math.min(gap, 160) * 0.04;
      if (gap > 230) drain += 16;
      this.player.sp = Math.max(0, this.player.sp - drain * dt);
    } else if (gap < -4) {
      const lead = -gap;
      let drain = 1.7 + Math.min(lead, 160) * 0.04;
      if (lead > 230) drain += 16;
      r.sp = Math.max(0, r.sp - drain * dt);
    }

    // One radio warning when the fight turns critical — once per battle,
    // not every frame the bar is low.
    if (!this.spWarned && this.player.sp < 25 && this.player.sp > 0) {
      this.spWarned = true;
      this.voice.radioSpeak("انتبه! نقاطك تروح — قرّب عليه", { rate: 1.22 });
    }

    if (r.sp <= 0) this.winBattle();
    else if (this.player.sp <= 0) this.loseBattle();
    else if (this.bstat.dist >= this.raceDistanceM) {
      // The finish line.
      //
      // Two evenly matched cars drain each other at the same rate, so an
      // SP fight between equals has no end on its own — it runs until
      // somebody makes a mistake, which on a straight empty corniche can
      // be a very long time. The distance guarantees a result without
      // changing how the result is reached: whoever spent the night in
      // front has more SP left, and that is who takes it.
      //
      // Measured on the PLAYER's odometer, not on the rival's and not on
      // track position. Track position wraps every 8.5 km, so it cannot
      // express a twenty kilometre race at all; and using the rival's
      // distance would mean the loser decides when the race is over.
      //
      // A dead heat goes to the rival. Somebody has to hold the tie and
      // it should not be the person who came to take their money.
      if (this.player.sp > r.sp) this.winBattle();
      else this.loseBattle();
    }
  }


  /**
   * A light shaft is air made visible, and air only shows when you look
   * ACROSS it. From the chase camera you look straight down the beams'
   * axis, where an additive cone accumulates its full depth into a disc
   * hanging over the road — no opacity is low enough to fix that, only
   * hiding it is. So the shafts fade out as the view aligns with them and
   * return in side and head-on views, where they read as real light.
   */
  private updateBeamVisibility(): void {
    if (!this.beamMat) return;
    this.camera.getWorldDirection(this.beamCamDir);
    this.playerMesh.getWorldDirection(this.beamCarDir);
    // +1 = looking the same way the car points (down the beams from
    // behind); 0 = across them; -1 = head-on into them, which should
    // stay bright because that is what oncoming headlights do.
    const align = this.beamCamDir.dot(this.beamCarDir);
    const behind = Math.max(0, align);
    const hide = behind * behind * (3 - 2 * behind); // smoothstep
    this.beamMat.opacity = this.beamBaseOpacity * (1 - hide);
  }

  /** Which shot is live. */
  get cameraView(): CameraView {
    return this.view;
  }

  /** Move to a named shot, or round the ring with no argument. */
  setView(v?: CameraView): CameraView {
    this.view = v ?? nextView(this.view);
    this.buildViewRig();
    // A view change is a CUT, of everything: position AND lens. It used to
    // reset only the position, so bumper to chase teleported the camera
    // while easing 26 degrees of lens over the next second (measured:
    // 77.2 -> 75.9 on the frame after, still 53.1 a second later).
    this.followValid = false;
    this.lensPending = true;
    return this.view;
  }

  /**
   * Hang the in-car rig off the shell.
   *
   * Two empties parented to the BODY, not to the road node: the body is
   * what yaws past the direction of travel, dives under braking and
   * leans in a corner, and inheriting all three is the entire difference
   * between an in-car view and a chase camera moved forward.
   *
   * Rebuilt whenever the car is, because the old one went with it.
   */
  private buildViewRig(): void {
    const spec = viewSpec(this.view);
    if (this.camAnchor) this.camAnchor.parent?.remove(this.camAnchor);
    if (this.camTarget) this.camTarget.parent?.remove(this.camTarget);
    this.camAnchor = null;
    this.camTarget = null;
    // The driver's head is in front of the driver's eyes. Put it back
    // first, in case the last view was the cockpit.
    const rig = this.carBody?.userData.driver as DriverRig | undefined;
    if (rig?.head) rig.head.visible = true;
    if (!spec.mounted || !this.carBody) return;

    const d = this.carBody.userData.dims as
      | { nose: number; hoodY: number; dashY: number; wiperZ: number }
      | undefined;
    if (!d) return;
    const seat = (this.carBody.userData.driver as DriverRig | undefined)?.group.position;
    let pos: [number, number, number];
    // A car can say where its own cameras go: a giant tyre stands where every other car has a bonnet.
    const own = (this.carBody.userData.viewPoints as Partial<Record<string, [number, number, number]>> | undefined)?.[this.view];
    if (own) pos = [own[0], own[1], own[2]];
    else if (this.view === "bumper") pos = [0, 0.44, d.nose - 0.08];
    else if (this.view === "bonnet") pos = [0, d.hoodY + 0.16, d.nose - 0.95];
    else {
      // Cockpit: measured off the STEERING WHEEL, not off the seat node.
      //
      // Hung off the seat it came out level with the top of the bonnet
      // and pointing over it — a roof cam, not a driver's eye line, and
      // with nothing of the car in frame to say otherwise. Every rig in
      // this game already holds a wheel at the height its hands are; the
      // eyes are a hand above it and a forearm behind it, and that is a
      // measurement rather than a guess.
      // Measured off the glasshouse the head is inside, not off the seat
      // node and not off the wheel. Hung off the seat it came out level
      // with the top of the bonnet and pointing over it — a roof cam;
      // hung off the wheel it came out lower still. A driver's eyes are
      // a head's height below the roof lining and just ahead of the
      // seat, and the canopy shell is the only thing on this car that
      // knows where the roof lining is.
      // Right behind the screen, a third of a metre over the bonnet line.
      //
      // Three placements were tried and looked at. Off the seat node it
      // came out level with the top of the bonnet and pointing over it —
      // a roof cam. Off the steering wheel it came out lower still. Off
      // the roof lining it was the right height and too far back, so the
      // whole bonnet and both mirrors filled the lower half of the frame
      // and the road was a strip above them.
      //
      // The honest constraint is that these shells have no interior to
      // speak of — a dash box, two seats and a wheel — so a view that
      // frames a cabin has nothing to frame. What reads is a dash cam:
      // eyes just behind the screen, a sliver of bonnet at the bottom,
      // the mirrors at the edges of vision where they actually are.
      let eyeY = d.hoodY + 0.35;
      let canopy: THREE.Mesh | null = null;
      this.carBody.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && o.userData.shell === "canopy") canopy = o as THREE.Mesh;
      });
      if (canopy) {
        const g = (canopy as THREE.Mesh).geometry;
        g.computeBoundingBox();
        // Never through the roof, whatever the bonnet line says.
        eyeY = Math.min(eyeY, g.boundingBox!.max.y - 0.24);
      }
      pos = [seat ? seat.x : 0.38, eyeY, d.wiperZ - 0.15];
      if (rig?.head) rig.head.visible = false;
    }
    const anchor = new THREE.Object3D();
    anchor.position.set(pos[0], pos[1], pos[2]);
    this.carBody.add(anchor);
    const target = new THREE.Object3D();
    target.position.set(pos[0], pos[1] - 0.05, pos[2] + spec.look);
    this.carBody.add(target);
    this.camAnchor = anchor;
    this.camTarget = target;
  }

  /**
   * The chase rig: where the camera wants to be and what it wants to look
   * at, for the player at (s, lat), at this speed and race framing.
   *
   * ONE computation, for the live chase camera and for the film's settle
   * shot alike. The settle used to carry its own copy of the arm — 9.5 m
   * back and 3.4 m up, the numbers from before cc779f4a brought the chase
   * in to 6.3 and 2.8 — so at the start of every battle the camera jumped
   * 3.54 m in one frame while the car moved 0.30 m (measured on the
   * engine before this change), and then slid back.
   */
  private chaseRig(s: number, lat: number, speed: number, raceFrame: number, outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    const spec = viewSpec(this.view);
    const chase = spec.mounted ? viewSpec("chase") : spec;
    this.track.pose(s, lat, this.rigCar, this.rigUp);
    this.track.tangentAt(s, this.rigT);
    this.track.sideAt(s, this.rigSide);
    const arm = chaseArm(speed, this.view === "close", chase.fov, this.lensAspect, raceFrame, RACE_DOLLY);
    outPos.copy(this.rigCar).addScaledVector(this.rigT, -arm.back);
    outPos.y += arm.up;
    // Look ahead into the curve so sweepers read like sweepers
    const lookAside = THREE.MathUtils.clamp(this.curvature * speed * speed * 0.045, -4, 4);
    outLook.copy(this.rigCar).addScaledVector(this.rigT, chase.look).addScaledVector(this.rigSide, lookAside);
    outLook.y += 1.4;
  }

  /**
   * How fast the chase rig's target point is moving, by finite difference
   * along the road. Not tangent x speed: that is only the target's
   * velocity for a point on the centre line of a straight, level road,
   * and seeding a follow with the wrong velocity is a follow that still
   * slides after a cut that was supposed to be clean.
   */
  private rigVelocity(s: number, lat: number, speed: number, raceFrame: number, at: THREE.Vector3, out: THREE.Vector3): void {
    const h = 1 / 120;
    this.chaseRig(this.track.wrap(s + speed * h), lat, speed, raceFrame, this.camTgt2, this.camLook2);
    out.copy(this.camTgt2).sub(at).divideScalar(h);
  }

  /**
   * Hand the camera from the film to the chase, continuously.
   *
   * The follow is seeded as if it had been chasing the car forever —
   * trailing at the car's own velocity — and then moved to where the film
   * actually left the lens, so the next frames close the difference on
   * the critically damped law rather than jumping it. The aim is carried
   * the same way: what the film was looking at, less what the chase will
   * look at, decayed away over the next few frames.
   */
  private seedHandoff(): void {
    const p = this.player;
    // The speed lineUpAbreast is about to give the car, so the flag does
    // not move the target out from under the seed.
    const speed = Math.max(p.speed, ROLLING_START);
    this.chaseRig(p.s, p.lat, speed, 1, this.camTgt, this.camLook);
    this.rigVelocity(p.s, p.lat, speed, 1, this.camTgt, this.camR);
    seedFollow(this.follow, this.camTgt, this.camR);
    this.follow.x.copy(this.camera.position);
    this.followValid = true;
    this.handLook.copy(this.cineLook).sub(this.camLook);
    // The film already walked the lens to the chase's own, and rolled the
    // horizon in with it.
    this.lensPending = false;
    this.camRoll = this.cineRoll;
  }

  private updateCamera(dt: number): void {
    const p = this.player;
    // The camera's own eases run on WALL time; the follow runs on sim
    // time below, because it chases a car that moves on sim time.
    const wdt = this.wallDt || dt;
    // Every camera frame, on every path. These used to run only on the
    // road-mounted chase path, after the film and the in-car views had
    // already returned — so the roll, the race framing and the jolt all
    // came back from a film or an in-car view exactly as they went in.
    this.shake = decay(this.shake, wdt);
    this.raceFrame = lagTo(this.raceFrame, this.inBattle ? 1 : 0, RACE_FRAME_RATE, wdt);
    if (this.aspectEasing) {
      this.lensAspect = easeAspect(this.lensAspect, this.camera.aspect, wdt);
      if (!(Math.abs(Math.log(this.lensAspect / this.camera.aspect)) > 1e-4)) {
        this.lensAspect = this.camera.aspect;
        this.aspectEasing = false;
      }
    } else {
      this.lensAspect = this.camera.aspect;
    }
    const rollT = camRollTarget(this.heading, p.speed, this.topSpeedRef, this.slipVel, this.driftYaw);

    if (this.cine) {
      this.followValid = false;
      this.updateCineCamera(rollT);
      return;
    }
    const spec = viewSpec(this.view);
    this.track.pose(p.s, p.lat, this.v1, this.v2);
    this.track.tangentAt(p.s, this.v3);

    if (spec.mounted && this.camAnchor && this.camTarget) {
      // The chase follow is not running, so it is not valid: any return
      // to a road view is a seed, never an integration from a camera that
      // was last at the nose of the car with last week's velocity.
      this.followValid = false;
      this.camRoll = this.lensPending ? rollT : lagTo(this.camRoll, rollT, ROLL_RATE, wdt);
      this.updateMountedCamera(wdt, spec);
      return;
    }

    // Chase position pulls back and rises with speed. "Close" is the
    // same rig tucked in: same road frame, same behaviour through a
    // slide, a shorter arm. The arm itself — its reach, the narrow-screen
    // dolly and the race tightening — is chaseArm in camera.ts, which is
    // where the reasoning for each of its numbers now lives.
    this.chaseRig(p.s, p.lat, p.speed, this.raceFrame, this.camTgt, this.camLook);
    // The target's velocity at the car's CURRENT speed: what a seed trails
    // at, and what a shove is measured against (see stepFollow).
    this.rigVelocity(p.s, p.lat, p.speed, this.raceFrame, this.camTgt, this.camR);
    if (!this.followValid || !stepFollow(this.follow, this.camTgt, dt, this.camR)) {
      seedFollow(this.follow, this.camTgt, this.camR);
      this.followValid = true;
    }

    // Impact jolt + speed rumble as smooth pseudo-noise, applied on top of
    // the followed base — never fed back into it, or it compounds
    const t = performance.now() / 1000;
    const amp = Math.pow(p.speed / this.topSpeedRef, 3) * 0.055 + this.shake * 0.32;
    this.camera.position.copy(this.camBase);
    this.camera.position.x += (Math.sin(t * 31.7) + Math.sin(t * 17.3)) * 0.5 * amp;
    this.camera.position.y += (Math.sin(t * 27.1) + Math.sin(t * 13.9)) * 0.5 * amp;

    // What the film handed over, if anything, decays out of the aim.
    this.v4.copy(this.camLook).add(this.handLook);
    this.handLook.multiplyScalar(Math.exp(-HANDOFF_LOOK_RATE * wdt));
    this.camera.lookAt(this.v4);

    // Lateral-G camera roll.
    //
    // The drift term is clamped like the other two, and it has to be:
    // it was written when the body angle could not exceed about 1.3 rad,
    // which made its most extreme contribution seven degrees of horizon.
    // A spin that goes round now reaches eight or nine radians, and the
    // same line was quietly rolling the camera fifty degrees over —
    // which looked, in the screenshots, like the car had left the road
    // and gone over a bank. A slide leans the shot. A spin should not
    // put the horizon on its ear. (The clamps live in camera.ts now.)
    this.camRoll = this.lensPending ? rollT : lagTo(this.camRoll, rollT, ROLL_RATE, wdt);
    this.camera.rotateZ(this.camRoll + Math.sin(t * 23.7) * this.shake * 0.02);

    // FOV: speed stretch + a launch kick under throttle from low speed
    this.applyFov(wdt, spec.fov);
  }

  private applyFov(dt: number, base: number): void {
    const p = this.player;
    const want = fovTarget(base, p.speed, this.topSpeedRef, this.throttle);
    // A cut SETS the lens; everything else eases it, exactly.
    this.fovCurrent = this.lensPending ? want : lagTo(this.fovCurrent, want, FOV_RATE, dt);
    this.lensPending = false;
    this.camera.fov = lensFov(this.fovCurrent, this.lensAspect, this.camera.aspect);
    this.camera.updateProjectionMatrix();
  }

  /**
   * A camera bolted to the car.
   *
   * No lerp on the position: a rigid mount is rigid, and easing it turns
   * a bonnet cam into a chase cam on a short arm. What IS smoothed is
   * nothing at all — the shell already moves on its springs, and that
   * motion is the shot.
   *
   * The lateral-G roll the chase camera applies is deliberately absent:
   * the body is already leaning, the camera is on the body, and adding
   * the roll again would lean the horizon twice.
   */
  private updateMountedCamera(dt: number, spec: ReturnType<typeof viewSpec>): void {
    const p = this.player;
    this.carBody.updateMatrixWorld(true);
    this.camAnchor!.getWorldPosition(this.camBase);
    const t = performance.now() / 1000;
    // Half the chase camera's rumble. Mounted on the shell, every bump
    // is already coming through the springs; doubling it is a headache
    // rather than a sensation.
    const amp = (Math.pow(p.speed / this.topSpeedRef, 3) * 0.055 + this.shake * 0.32) * 0.5;
    this.camera.position.copy(this.camBase);
    this.camera.position.x += (Math.sin(t * 31.7) + Math.sin(t * 17.3)) * 0.5 * amp;
    this.camera.position.y += (Math.sin(t * 27.1) + Math.sin(t * 13.9)) * 0.5 * amp;
    this.camTarget!.getWorldPosition(this.v4);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.v4);
    // Roll comes from the shell: read the body's own lean off its world
    // matrix rather than recomputing it, so the two can never disagree.
    this.carBody.getWorldQuaternion(this.q1);
    this.v2.set(1, 0, 0).applyQuaternion(this.q1);
    const roll = Math.asin(THREE.MathUtils.clamp(this.v2.y, -1, 1));
    this.camera.rotateZ(-roll + Math.sin(t * 23.7) * this.shake * 0.02);
    this.applyFov(dt, spec.fov);
  }

  /**
   * Three shots on the real-time clock:
   *   A 0.0–1.8s  orbit of the rival, rear quarter sweeping to the nose
   *   B 1.8–3.1s  low side pass of the player's own machine
   *   C 3.1–4.2s  pull back and settle into the chase camera
   */
  /**
   * The film's cards, staged to its shots.
   *
   * All three — the rival, you, VS — used to drop in together a third
   * of a second after the bars, over the challenge shot, which is a shot
   * of a gap between two cars with neither of them readable yet. Now
   * each arrives with the shot that introduces its subject: the rival's
   * card as the orbit lands on their machine, yours as the pass down
   * your own flank begins, and VS when the two-shot puts both in frame.
   */
  private cineStage(): number {
    if (!this.cine) return 0;
    const t = (performance.now() - this.cine.start) / 1000;
    return t >= CINE_FLANK_END ? 3 : t >= CINE_ORBIT_END ? 2 : t >= CINE_ANSWER_END ? 1 : 0;
  }

  private updateCineCamera(rollT: number): void {
    const c = this.cine!;
    const t = (performance.now() - c.start) / 1000;
    const p = this.player;

    const ease = (x: number) => 1 - Math.pow(1 - THREE.MathUtils.clamp(x, 0, 1), 2);

    if (t < CINE_FLASH_END) {
      // THE CHALLENGE. Low and just off the player's quarter, looking up
      // its own beams at the rival ahead — the shot has to hold three
      // things at once for the flashes to mean anything: the lamps that
      // are firing, the road they are firing down, and the car at the
      // end of it lighting up. So the camera sits BEHIND the player and
      // slightly outboard, at bumper height, and drifts inboard as it
      // creeps forward, which brings the rival off the player's shoulder
      // and into clear air by the time the third hit lands.
      //
      // From here the lamps are 160 to 173 degrees off their own axis,
      // where the flare sprites' facing fade is 0 — so applyCineBeam
      // lifts the floor under that fade with each hit, or "the lamps
      // that are firing" would be only the cone and the pool.
      const k = ease(t / CINE_FLASH_END);
      this.track.pose(p.s, p.lat, this.v1, this.v2); // v1 = player
      this.track.tangentAt(p.s, this.v3);
      const sx = -this.v3.z;
      const sz = this.v3.x;
      // Which side to hang on: the open one, so the shot never has the
      // barrier between the lens and the car.
      const side = p.lat > 0 ? -1 : 1;
      const out = THREE.MathUtils.lerp(2.9, 1.5, k);
      const back = THREE.MathUtils.lerp(7.4, 5.2, k);
      this.camera.position.set(
        this.v1.x - this.v3.x * back + sx * out * side,
        this.v1.y + THREE.MathUtils.lerp(0.82, 1.05, k),
        this.v1.z - this.v3.z * back + sz * out * side
      );
      // Aimed up the road past the car, not at it: the subject of this
      // shot is the gap between the two machines.
      this.v4.set(
        this.v1.x + this.v3.x * 13,
        this.v1.y + 1.0,
        this.v1.z + this.v3.z * 13
      );
      this.camera.lookAt(this.v4);
    } else if (t < CINE_ANSWER_END) {
      // THE ANSWER. Reverse angle: the lens is up the road IN FRONT of
      // the rival, looking back down at both cars, so the beams that
      // were leaving the frame in the last shot are now coming at you.
      // The reply is the rival's own machine closing on yours — which is
      // a thing you can watch happen, rather than a caption telling you
      // the challenge was accepted.
      const k = ease((t - CINE_CHALLENGE_END) / (CINE_ANSWER_END - CINE_CHALLENGE_END));
      this.track.pose(c.r.s, c.r.lat, this.v1, this.v2); // v1 = rival
      this.track.tangentAt(c.r.s, this.v3);
      // Ahead of the rival and falling back toward it: the gap shrinking
      // in frame is the gap shrinking on the road.
      const lead = THREE.MathUtils.lerp(11.5, 6.0, k);
      this.camera.position.set(
        this.v1.x + this.v3.x * lead,
        this.v1.y + THREE.MathUtils.lerp(1.35, 1.05, k),
        this.v1.z + this.v3.z * lead
      );
      // Aimed past the rival at the player behind it, so both cars and
      // the beam between them are in the shot.
      this.track.pose(p.s, p.lat, this.v4, this.v2);
      this.v4.set(
        (this.v1.x + this.v4.x) / 2,
        this.v1.y + 0.85,
        (this.v1.z + this.v4.z) / 2
      );
      this.camera.lookAt(this.v4);
    } else if (t < CINE_ORBIT_END) {
      const k = ease((t - CINE_ANSWER_END) / (CINE_ORBIT_END - CINE_ANSWER_END));
      this.track.pose(c.r.s, c.r.lat, this.v1, this.v2); // v1 = rival
      this.track.tangentAt(c.r.s, this.v3);
      const a = 2.55 - 1.35 * k; // rear-quarter → front-side sweep
      const radius = 6.2 - 1.2 * k;
      const sx = -this.v3.z;
      const sz = this.v3.x;
      this.camera.position.set(
        this.v1.x + (this.v3.x * Math.cos(a) + sx * Math.sin(a)) * radius,
        this.v1.y + 1.5 - 0.7 * k,
        this.v1.z + (this.v3.z * Math.cos(a) + sz * Math.sin(a)) * radius
      );
      this.v4.set(this.v1.x, this.v1.y + 0.6, this.v1.z);
      this.camera.lookAt(this.v4);
    } else if (t < CINE_FLANK_END) {
      // YOUR CAR. The reverse of the orbit, and the angle this film
      // never had: it showed the rival twice — round it, then at it —
      // and your own machine only as half of a wide two-shot. A low
      // tracking pass down the flank, from the tail to the nose, close
      // enough that the car fills the frame and the paint carries the
      // lamps along it.
      const k = ease((t - CINE_ORBIT_END) / (CINE_FLANK_END - CINE_ORBIT_END));
      this.track.pose(p.s, p.lat, this.v1, this.v2); // v1 = player
      this.track.tangentAt(p.s, this.v3);
      const sx = -this.v3.z;
      const sz = this.v3.x;
      // Open side again, so the barrier is never between lens and car.
      const side = p.lat > 0 ? -1 : 1;
      // Slides from behind the rear wheel to ahead of the nose.
      const along = THREE.MathUtils.lerp(-3.4, 4.2, k);
      this.camera.position.set(
        this.v1.x + this.v3.x * along + sx * 3.5 * side,
        this.v1.y + 0.72,
        this.v1.z + this.v3.z * along + sz * 3.5 * side
      );
      this.v4.set(this.v1.x, this.v1.y + 0.62, this.v1.z);
      this.camera.lookAt(this.v4);
    } else if (t < CINE_TWOSHOT_END) {
      // The two-shot: both machines side by side at speed. The camera
      // hangs ahead of the pair, low over the asphalt, dollying slowly
      // back toward them and aimed at the midpoint so player and rival
      // share the frame with their names on the bars below.
      const k = ease((t - CINE_FLANK_END) / (CINE_TWOSHOT_END - CINE_FLANK_END));
      this.track.pose(p.s, p.lat, this.v1, this.v2); // v1 = player
      this.track.pose(c.r.s, c.r.lat, this.v4, this.v2); // v4 = rival
      const midX = (this.v1.x + this.v4.x) / 2;
      const midZ = (this.v1.z + this.v4.z) / 2;
      const midY = (this.v1.y + this.v4.y) / 2;
      this.track.tangentAt(p.s, this.v3);
      const ahead = 9.5 - 1.6 * k; // dolly drifts back toward the cars
      this.camera.position.set(
        midX + this.v3.x * ahead,
        midY + 0.95,
        midZ + this.v3.z * ahead
      );
      this.v4.set(midX, midY + 0.7, midZ);
      this.camera.lookAt(this.v4);
    } else {
      // From the side-rear up into the chase — the REAL chase: the same
      // rig the live camera uses, at the speed the rolling start is about
      // to give the car and at the race framing the battle opens in, and
      // trailing it the way the live follow will. So when the film ends
      // the chase camera is already where it would have been.
      const k = ease((t - CINE_TWOSHOT_END) / (CINE_LEN - CINE_TWOSHOT_END));
      const speed = Math.max(p.speed, ROLLING_START);
      this.chaseRig(p.s, p.lat, speed, 1, this.camTgt, this.camLook);
      this.rigVelocity(p.s, p.lat, speed, 1, this.camTgt, this.camR);
      trailing(this.camTgt, this.camR, this.v4);
      this.track.pose(p.s, p.lat, this.v1, this.v2);
      this.track.tangentAt(p.s, this.v3);
      const sx = -this.v3.z;
      const sz = this.v3.x;
      this.camera.position.set(
        THREE.MathUtils.lerp(this.v1.x + sx * 4.2 - this.v3.x * 2.5, this.v4.x, k),
        THREE.MathUtils.lerp(this.v1.y + 1.1, this.v4.y, k),
        THREE.MathUtils.lerp(this.v1.z + sz * 4.2 - this.v3.z * 2.5, this.v4.z, k)
      );
      this.cineLook.set(this.v1.x, this.v1.y + 0.55, this.v1.z).lerp(this.camLook, k);
      this.cineShownT = t;
      this.camera.lookAt(this.cineLook);
      // ...and the horizon rolls in with it, so the chase's own lean is
      // already on when it takes over.
      this.cineRoll = rollT * k;
      this.camera.rotateZ(this.cineRoll);
    }
    // A hand on the camera. Every shot was a mathematically smooth
    // dolly, which reads as a rig, and a rig is what a film crew uses to
    // AVOID looking like a rig: real coverage of two cars at night is a
    // long lens off a shoulder, and it breathes. Two and a half
    // centimetres of drift on the lens's own axes — three slow sines
    // that never repeat inside fourteen seconds — after the aim is set,
    // so the framing wanders and the subject does not. It fades out
    // across the settle, to exactly zero at the hand-off, so the chase
    // rig inherits the film's pose bit for bit as before.
    const hand = t < CINE_TWOSHOT_END ? 1 : 1 - ease((t - CINE_TWOSHOT_END) / (CINE_LEN - CINE_TWOSHOT_END));
    if (hand > 0) {
      const A = 0.025 * hand;
      this.camera.translateX(A * (Math.sin(t * 2.31) * 0.6 + Math.sin(t * 3.83 + 1.1) * 0.4));
      this.camera.translateY(A * (Math.sin(t * 1.73 + 0.4) * 0.5 + Math.sin(t * 4.41 + 2.0) * 0.3));
    }
    // The film's lens, as a function of FILM TIME: resting through the
    // shots, walking to the chase's own lens across the settle. It used to
    // move a tenth of the way to 58 per FRAME, with no dt anywhere — 2.4x
    // faster at 144 Hz than at 60 — and then leave the chase to ease from
    // 58 to its own lens after the flag.
    const view = viewSpec(this.view);
    const chaseFov = (view.mounted ? viewSpec("chase") : view).fov;
    this.fovCurrent = filmFov(
      t,
      CINE_TWOSHOT_END,
      CINE_LEN,
      fovTarget(chaseFov, Math.max(p.speed, ROLLING_START), this.topSpeedRef, 0)
    );
    this.camera.fov = lensFov(this.fovCurrent, this.lensAspect, this.camera.aspect);
    this.camera.updateProjectionMatrix();
  }

  // ------------------------------------------------------------ streaks

  private newStreak(baseS: number): { s: number; lat: number; y: number; len: number } {
    const side = Math.random() < 0.5 ? -1 : 1;
    return {
      s: this.track.wrap(baseS + 25 + Math.random() * 75),
      lat: side * (2.5 + Math.random() * 13),
      y: 1 + Math.random() * 5.5,
      len: 2.5 + Math.random() * 2,
    };
  }

  private updateStreaks(): void {
    const speedKmh = this.player.speed * 3.6;
    const mat = this.streaks.material as THREE.LineBasicMaterial;
    mat.opacity = THREE.MathUtils.clamp((speedKmh - 190) / 110, 0, 1) * 0.4;
    // Skip the draw call entirely below the fade-in speed
    this.streaks.visible = mat.opacity > 0;
    if (!this.streaks.visible) return;

    const pos = this.streaks.geometry.getAttribute("position") as THREE.BufferAttribute;
    const len = 2 + this.player.speed * 0.06;
    for (let i = 0; i < this.streakData.length; i++) {
      let st = this.streakData[i];
      if (this.track.deltaAhead(this.player.s, st.s) < -15) {
        st = this.streakData[i] = this.newStreak(this.player.s);
      }
      // One point + one tangent eval per streak; right vector = (-Tz, 0, Tx)
      this.track.pointAt(st.s, this.v1);
      this.track.tangentAt(st.s, this.v3);
      const px = this.v1.x - this.v3.z * st.lat;
      const pz = this.v1.z + this.v3.x * st.lat;
      pos.setXYZ(i * 2, px, st.y, pz);
      pos.setXYZ(i * 2 + 1, px + this.v3.x * len, st.y, pz + this.v3.z * len);
    }
    pos.needsUpdate = true;
  }

  private updateEffects(dt: number): void {
    // Keep the moon's shadow frustum centred on the player, snapped to
    // shadow-map texels — a continuously sliding ortho frustum makes
    // every shadow edge crawl and flicker at speed
    const moon = this.world.moonLight;
    const texel = 180 / moon.shadow.mapSize.x; // ortho width / map size
    const p = this.playerMesh.position;
    const u = p.dot(this.lightRight);
    const v = p.dot(this.lightUp);
    this.v1
      .copy(p)
      .addScaledVector(this.lightRight, Math.round(u / texel) * texel - u)
      .addScaledVector(this.lightUp, Math.round(v / texel) * texel - v);
    moon.position.copy(this.v1).addScaledVector(this.moonDir, GameEngine.MOON_DIST);
    moon.target.position.copy(this.v1);

    this.grainPass.uniforms.uTime.value = (performance.now() / 1000) % 100;

    // Sky dome, stars and moon ride with the camera — they are backdrop,
    // not geometry, so they must never fall outside the far plane. Each
    // keeps the offset it was AUTHORED with, so the dome and the stars
    // stay put in the sky rather than being dragged overhead.
    //
    // "Authored" is doing real work in that sentence: this reads the
    // offset rather than the position, and the sun and the moon rewrite
    // their own offset every time the clock moves (world.ts, the body
    // block). Anything that wants to travel across the sky has to write
    // the offset — a position written elsewhere lives exactly one frame.
    // Height is left alone here, which is why the body sets its own y.
    for (const o of this.world.skyFollowers) {
      const off = o.userData.skyOffset as THREE.Vector3;
      o.position.x = this.camera.position.x + off.x;
      o.position.z = this.camera.position.z + off.z;
    }

    // --- Sparks: they cool, fall, and skitter along the asphalt
    // (17, 0.7, 0.42, 0.03 — the numbers SPARK.ceiling is worked out on.)
    this.sparkFx.update(dt, SPARK.motion);

    // --- Tire smoke: off the tyres that are actually sliding, rising a
    // little, thrown out of the slide, dragged along in the car's wake
    // and left hanging behind it as a cloud. A launch smokes the driven
    // axle before the car is moving fast enough to drift.
    //
    // THE CAR'S AXES, NOT THE ROAD'S — taken every frame, drifting or
    // not, because the light the smoke is drawn in needs them too (the
    // tail lamps light only what is behind the car).
    //
    // The spawn used to build the arches from track.tangentAt — the
    // direction the ROAD runs at the car's station — 1.6 m back and
    // 0.85 m to each side. That is only the car's own axes when the car
    // is pointing down the road, and the entire reason this block runs is
    // that it is not: at a 29-degree slide the "arches" were about 0.9 m
    // from the real ones, and asymmetrically, so the plume came off one
    // side of a sliding car and hung off the other. The exhaust below has
    // always done this correctly — carBody.localToWorld(tip) — and the
    // smoke is the effect where it matters more, because a slide is the
    // one time the car and the road disagree.
    this.carBody.getWorldDirection(this.smokeFwd);
    const burnout = this.wheelspin > 3 && this.player.speed < 22;
    // Locked wheels smoke as surely as spinning ones: same rubber, same
    // road, and the only difference is which way the mismatch runs.
    const locked = (this.brakeOut?.lock ?? 0) > 0.4 && this.player.speed > 14;
    const drifting =
      ((Math.abs(this.driftYaw) > 0.14 && this.player.speed > 12) ||
        burnout ||
        locked) &&
      !this.cine;
    if (drifting) {
      const fwd = this.smokeFwd;
      const px = this.playerMesh.position.x;
      const pz = this.playerMesh.position.z;
      const sx = -fwd.z;
      const sz = fwd.x;
      const speed = this.player.speed;
      // THE HUBS, READ OFF THE CAR. A fixed 1.6 m back and 3.2 m between
      // axles was a guess at one car; a wheelbase runs from a hatch's to a
      // pickup's. The wheels' own world positions are the arches, and
      // createCar's plan says which of them are the front.
      const wheels = this.carBody.userData.wheels as THREE.Object3D[] | undefined;
      const plan = this.carBody.userData.wheelPlan as { front: number } | undefined;
      const wR = (this.carBody.userData.wheelR as number | undefined) ?? 0.33;
      // Each tyre at its own radius. A three-wheeler's are not one size, and one radius for all
      // of them laid the smaller tyres' marks under the road.
      const tyreR = (i: number): number => wR * ((wheels?.[i]?.userData.rMul as number | undefined) ?? 1);
      const hubs = this.smokeHubs;
      let nHub = 4;
      let nf = 2;
      if (wheels && wheels.length >= 2) {
        while (hubs.length < wheels.length) hubs.push(new THREE.Vector3());
        nHub = wheels.length;
        for (let i = 0; i < nHub; i++) wheels[i].getWorldPosition(hubs[i]);
        // At least one hub at each end, whatever the plan says.
        nf = Math.min(Math.max(1, plan?.front ?? 2), nHub - 1);
      } else {
        // No wheels to read: the old arches, 0.85 m out and 1.6 m fore
        // and aft, in the order createCar builds them — FL, FR, RL, RR.
        for (let i = 0; i < 4; i++) {
          const along = i < 2 ? 1.6 : -1.6;
          const across = i % 2 === 0 ? 0.85 : -0.85;
          hubs[i].set(px + fwd.x * along + sx * across, wR, pz + fwd.z * along + sz * across);
        }
      }
      // Rubber on the road. The rears mark in a slide; all four in a spin
      // or with the wheels locked.
      if (!burnout) {
        const allFour = this.ds.spinT > 0 || locked;
        for (let i = allFour ? 0 : nf; i < nHub; i++) this.laySkid(i, hubs[i].x, hubs[i].y - tyreR(i) + 0.012, hubs[i].z);
      }
      // Time-budgeted so density is refresh-rate independent. A spin is
      // four tyres sliding rather than two, so it pours accordingly —
      // this is the difference between a slide and having lost it, and
      // it should be visible from the first frame.
      const spinning = this.ds.spinT > 0;
      // 90 rather than more: past about that the plume closes over the
      // car, and the one thing a player needs during a spin is to see
      // which way they are pointing so they can catch the exit. It was
      // 120 when a puff lived 1.225 s; at 1.7 s, 90 keeps about the same
      // number in the air (153 against 147), each of them denser. If a
      // spin's heading stops reading, 75 is the next step down. The
      // tier's budget scales all three rates (applySmokeBudget).
      this.smokeAcc += (spinning ? 90 : Math.abs(this.driftYaw) > 0.4 ? 90 : 62) * this.smokeBudget * dt;
      const spawn = Math.floor(this.smokeAcc);
      this.smokeAcc -= spawn;
      const out = Math.sign(this.driftYaw) || 1;
      // A slide throws its smoke sideways because the tyre is travelling
      // across itself. A locked or spinning wheel going straight is
      // travelling along itself, so its smoke boils up off the patch and
      // is thrown back off the tread — the same particles, thrown a
      // different way.
      const sideways = Math.min(1, Math.abs(this.driftYaw) / 0.25);
      const straight = 1 - sideways;
      // WHICH AXLE. A burnout smokes the DRIVEN tyres: the rears of a
      // rear-driven car, the fronts of the five front-driven ones
      // (mods.ts), both ends of an AWD car. This block used to put every
      // straight-line puff on the front axle — right for the FWD cars,
      // wrong for every RWD one, which lit up its fronts. Lock-up is at
      // the fronts (brakes.ts) while the car runs straight and moves to
      // the rears as it turns sideways; a slide is the rears; a spin is
      // all four, and takes its tyres in turn in the loop below rather
      // than by this share.
      const drive = this.tune.drive;
      const frontShare = burnout
        ? drive === "fwd" ? 1 : drive === "awd" ? 0.5 : 0
        : locked
          ? straight
          : 0;
      // Thrown back off the tread, straight-line cases only.
      const kick = burnout || locked ? 2.2 : 0;
      // Slow is where a column can stand: from standstill a burnout
      // pillars up, and by 20 m/s the air takes it flat.
      const slow = THREE.MathUtils.clamp(1 - speed / 20, 0, 1);
      this.track.tangentAt(this.player.s, this.smokeTan);
      for (let n = 0; n < spawn; n++) {
        // WHICH TYRE, by smokeSeq — a count that runs on across frames —
        // and never by `n`. `n` starts again at 0 every frame, and a
        // frame's batch is rate x budget / fps: 1.5 puffs for a spin at
        // 60 Hz, 0.83 on Battery's budget, 0.63 at 144 Hz, 1.2 or 0.83
        // for a drift. So `n` was 0 for nearly every puff and never
        // reached 2: a spin never smoked its fronts (0/0/67/33 by layout
        // index at 60 Hz, 0/0/100/0 on Battery or at 144), and a burnout
        // or a gentle drift poured everything off the one rear tyre at
        // hubs[nf], whichever way the car was sliding — the one-sided
        // plume this block was rebuilt to get rid of, back again through
        // the hub's index.
        const seq = this.smokeSeq++;
        let which: number;
        if (spinning) {
          // Every tyre is sliding, so each hub in turn rather than rolled
          // for: FL, FR, RL, RR — two arches and two arches, which is what
          // four wheels look like. A trike's one front takes its third,
          // not the half an axle-by-axle split would hand it.
          which = seq % nHub;
        } else {
          // Which axle by its share; which of its tyres by turns, so
          // both sides of the car smoke alike.
          const front = frontShare >= 1 || (frontShare > 0 && Math.random() < frontShare);
          which = front ? seq % nf : nf + (seq % (nHub - nf));
        }
        const hub = hubs[which];
        const back = 0.9 * tyreR(which);
        // Which side of the car this hub is on, so the puff comes off the
        // outside of the tyre rather than out of the middle of it.
        const o = Math.sign((hub.x - px) * sx + (hub.z - pz) * sz);
        this.smokeFx.spawn(
          // Just behind the contact patch (0.9 of a wheel radius back from
          // the hub), 8 cm outboard, and a little scatter.
          hub.x - fwd.x * back + sx * o * 0.08 + (Math.random() - 0.5) * 0.24,
          // Born at the tyre's sidewall, not at its shoulder: 0.18-0.30 m.
          0.18 + Math.random() * 0.12,
          hub.z - fwd.z * back + sz * o * 0.08 + (Math.random() - 0.5) * 0.24,
          (sx * out * (1.6 + Math.random() * 1.4) + (Math.random() - 0.5) * 0.8) * sideways -
            fwd.x * kick * straight +
            this.smokeTan.x * speed * SMOKE_WAKE,
          // Low: at speed a puff's centre tops out about 1.1 m up, where
          // it was 2.2 m, so the roof stays readable over the plume in a
          // spin. A burnout from rest still raises a column (+1.1 m/s).
          0.35 + Math.random() * 0.55 + 1.1 * slow,
          (sz * out * (1.6 + Math.random() * 1.4) + (Math.random() - 0.5) * 0.8) * sideways -
            fwd.z * kick * straight +
            this.smokeTan.z * speed * SMOKE_WAKE,
          // 1.3-2.1 s: long enough to leave a cloud where the car was.
          1.3 + Math.random() * 0.8,
          // Metres across at birth, bigger the faster the car: a puff is
          // shed per 1/60 s wherever the tyre happens to be, and at speed
          // those places are far apart — a fixed size read as a string
          // of beads. 0.7-1.05 m standing, up to 0.5 m more by 42 m/s.
          0.7 + Math.min(0.5, speed * 0.012) + Math.random() * 0.35
        );
      }
    }
    // Billowing smoke sheds its throw as it expands and drifts off on the
    // breeze. Rises at 0.25 m/s² where it rose at 0.35, which with the
    // lower launch keeps the plume under the roofline.
    this.smokeFx.update(dt, { drag: 1.6, gravity: -0.25, wind: SMOKE_WIND });

    // --- Sand off the shoulder.
    //
    // Thrown by the OUTER wheels — the ones actually on it — so the
    // plume comes off the side of the car that ran wide, which is the
    // whole tell. Scaled by how far onto it you are and by how fast,
    // because a wheel walking the edge at forty flicks grit and the
    // same wheel at two hundred drags a wall of it.
    {
      const wide = this.shoulder(this.player.s, this.player.lat);
      if (wide > 0 && this.player.speed > DUST_SPEED && !this.cine) {
        this.track.tangentAt(this.player.s, this.v3);
        const out = Math.sign(this.player.lat) || 1;
        // The road's side vector: the shoulder is a feature of the ROAD,
        // unlike the smoke above, which comes off the car.
        const rx = -this.v3.z * out;
        const rz = this.v3.x * out;
        const fast = Math.min(1, this.player.speed / 55);
        this.dustAcc += 150 * wide * fast * dt;
        const n = Math.floor(this.dustAcc);
        this.dustAcc -= n;
        const px = this.playerMesh.position.x;
        const pz = this.playerMesh.position.z;
        for (let i = 0; i < n; i++) {
          // Along the car, between the axles, and out at the wheel that
          // is off the racing surface.
          const along = -1.7 + Math.random() * 3.2;
          const lat = 0.8 + Math.random() * 0.45;
          this.dustFx.spawn(
            px + this.v3.x * along + rx * lat,
            0.06 + Math.random() * 0.18,
            pz + this.v3.z * along + rz * lat,
            // Flung outward and backward: a wheel throws grit away from
            // the car and leaves the rest of it standing in the air.
            rx * (1.4 + Math.random() * 2.2) * wide - this.v3.x * this.player.speed * 0.16,
            0.9 + Math.random() * 1.4,
            rz * (1.4 + Math.random() * 2.2) * wide - this.v3.z * this.player.speed * 0.16,
            0.8 + Math.random() * 0.7,
            // Metres across at birth, like the smoke: 0.5-0.9 m, a shade
            // under what the old 1.1-1.9 pixel figure came to under a 62°
            // lens (x 0.84 / (1 / tan 31°) = 0.56-0.96 m).
            0.5 + Math.random() * 0.4
          );
        }
      }
    }
    // Sand settles. Smoke rises at −0.25; this falls at +1.1, which is
    // the difference between something burnt off a tyre and something
    // picked up off the ground. And it settles ON the road: groundY is a
    // floor now, where it used to be ignored without a bounce and the
    // sand sank 7 cm into the asphalt. The spawn rate is not scaled by
    // the tier, because the headless tests run in performance mode and
    // count grains — and so nor is the thickness: with as many grains on
    // every tier, a thicker grain on a lower one is just denser sand
    // (applySmokeBudget).
    this.dustFx.update(dt, { drag: 1.5, gravity: 1.1, bounce: 0, groundY: 0.03 });

    // Both pools are lit now that both have moved, and ordered far to
    // near from where the camera has already gone this frame.
    this.pickLamps();
    this.lightSmoke(dt);
    this.smokeFx.sortFrom(this.camera.position);
    this.dustFx.sortFrom(this.camera.position);

    // --- Exhaust. A backfire is unburnt fuel lighting in the pipe on a
    // hard lift, so it fires on the throttle's falling edge at revs; the
    // nitrous flame burns continuously while the bottle is open.
    // Consumed whether or not the exhaust draws this frame, so a shift
    // taken during a cinematic does not bang the moment it ends.
    const shiftPop = this.shiftPop;
    this.shiftPop = false;
    if (!this.cine && this.carBody.userData.exhaustTips) {
      const tips = this.carBody.userData.exhaustTips as THREE.Vector3[];
      const pop = this.tune.exhaust.pop;
      // A hard lift at revs always pops — the randomness belongs in how
      // big the flame is, not in whether the car has an exhaust. The
      // rate is measured once per step at the top of update(); the
      // lockout is what makes one lift one bang.
      //
      // Two other things light a pipe, and neither is a falling pedal.
      // An upshift cuts the fuel with the foot still flat (see the shift
      // commit), and it is deliberately NOT under the lift lockout: a
      // change taken a moment after a lift is two events and should
      // sound like two. A trailing throttle crackles for as long as it
      // trails, which one lockout-gated bang can never do.
      const backfire =
        (this.liftRate > BACKFIRE_LIFT_RATE && this.backfireLockout <= 0 && this.player.speed > 14) ||
        (shiftPop && this.player.speed > 14);
      if (backfire) this.backfireLockout = BACKFIRE_LOCKOUT;
      const nos = this.nosActive;

      // The overrun. Armed rather than fired on entry, so the first
      // crackle lands a gap after the lift's own bang instead of inside
      // it, and re-armed the moment the throttle comes back.
      let crackle = false;
      if (
        !backfire &&
        !nos &&
        pop >= CRACKLE_MIN_POP &&
        this.throttle < 0.08 &&
        this.revFrac > CRACKLE_MIN_REV &&
        this.player.speed > 14
      ) {
        this.crackleIn -= dt;
        if (this.crackleIn <= 0) {
          crackle = true;
          // Never on a metronome: a pipe cooling down is not a clock.
          this.crackleIn = (CRACKLE_GAP / pop) * (0.45 + Math.random());
        }
      } else {
        this.crackleIn = (CRACKLE_GAP / pop) * 0.8;
      }

      if (this.sound) {
        if (backfire) this.sound.backfire(pop);
        else if (crackle) this.sound.backfire(pop * CRACKLE_STRENGTH);
      }
      if (backfire || crackle || nos) {
        // A straight pipe throws a bigger flame than a cat-back, and both
        // throw more than the factory system. A crackle is the same event
        // an order of magnitude smaller — a spit, not a bang.
        const n = nos
          ? 2
          : crackle
          ? 1 + Math.round(Math.random())
          : Math.round((3 + Math.random() * 4) * (0.6 + pop * 0.45));
        for (const tip of tips) {
          // The anchor is car-local; carBody carries the presence scale
          // and the drift yaw, so ask it for the world position.
          this.carBody.localToWorld(this.v4.copy(tip));
          for (let k = 0; k < n; k++) {
            const back = -(2 + Math.random() * 5);
            this.track.tangentAt(this.player.s, this.v3);
            this.flameFx.spawn(
              this.v4.x + (Math.random() - 0.5) * 0.12,
              this.v4.y + (Math.random() - 0.5) * 0.08,
              this.v4.z + (Math.random() - 0.5) * 0.12,
              this.v3.x * back + (Math.random() - 0.5) * 1.2,
              0.4 + Math.random() * 0.8,
              this.v3.z * back + (Math.random() - 0.5) * 1.2,
              nos
                ? 0.14 + Math.random() * 0.08
                : (0.16 + Math.random() * 0.12) *
                  (0.8 + pop * 0.22) *
                  (crackle ? CRACKLE_STRENGTH : 1),
              nos ? 0.22 : crackle ? 0.2 : 0.3
            );
          }
        }
      }
    }

    this.flameFx.update(dt, { drag: 3.2, gravity: -1.2 });
    // A tyre that has stopped sliding lifts its pen.
    if (!drifting) for (const l of this.skidLast) l.on = false;

    // --- Brake rotors glow with the heat they are actually absorbing.
    // Energy in scales with pedal pressure and road speed; it radiates
    // away on its own clock, so the discs stay orange down the straight
    // after a hard stop and cool through the corner.
    {
      const heatIn = this.brake * Math.min(1, this.player.speed / 28);
      this.rotorHeat = THREE.MathUtils.clamp(
        this.rotorHeat + (heatIn * 1.35 - this.rotorHeat * 0.55) * dt,
        0,
        1
      );
      const wheels = this.carBody.userData.wheels as THREE.Group[] | undefined;
      if (wheels) {
        for (const w of wheels) {
          const m = w.userData.rotorMat as THREE.MeshStandardMaterial | undefined;
          // Front discs do most of the work, so they run hotter
          if (m) m.emissiveIntensity = this.rotorHeat * this.rotorHeat * 2.6;
        }
      }
    }
  }


  /**
   * The player's driver, solved from the real inputs. The head looks
   * where the car is going, not where it is pointing.
   */
  /** One more quad of rubber behind wheel i, from where it last was. */
  private laySkid(i: number, x: number, y: number, z: number): void {
    while (this.skidLast.length <= i) this.skidLast.push({ x: 0, y: 0, z: 0, on: false });
    const last = this.skidLast[i];
    const dx = x - last.x, dz = z - last.z;
    const d = Math.hypot(dx, dz);
    // A jump (a reset, a teleport) starts a new mark rather than a streak.
    if (!last.on || d > 3) { last.x = x; last.y = y; last.z = z; last.on = true; return; }
    if (d < 0.25) return;
    if (!this.skidMesh) {
      this.skidPos = new Float32Array(SKID_QUADS * 18);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(this.skidPos, 3));
      const mat = new THREE.MeshBasicMaterial({
        name: "skid-mark", color: 0x050505, transparent: true, opacity: 0.55,
        depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      });
      this.skidMesh = new THREE.Mesh(geo, mat);
      this.skidMesh.frustumCulled = false;
      this.skidMesh.renderOrder = 1;
      this.scene.add(this.skidMesh);
    }
    const hx = (-dz / d) * (SKID_WIDTH / 2), hz = (dx / d) * (SKID_WIDTH / 2);
    const p = this.skidPos!;
    const o = this.skidHead * 18;
    const v = [
      last.x - hx, last.y, last.z - hz, last.x + hx, last.y, last.z + hz, x + hx, y, z + hz,
      last.x - hx, last.y, last.z - hz, x + hx, y, z + hz, x - hx, y, z - hz,
    ];
    for (let k = 0; k < 18; k++) p[o + k] = v[k];
    this.skidHead = (this.skidHead + 1) % SKID_QUADS;
    (this.skidMesh.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    last.x = x; last.y = y; last.z = z;
  }

  private updateDriver(dt: number): void {
    const rig = this.carBody.userData.driver as DriverRig | undefined;
    if (!rig) return;
    // The look-over. The rival's driver has always sized the player up
    // alongside; the player's never looked back. A glance, not a stare:
    // held for glanceHoldS, then eyes on the road for glanceRestS before
    // the next, and dropped the moment the rival is no longer beside.
    const r = this.rival;
    let glancing = false;
    if (r && r.state !== "defeated") {
      const gap = this.track.deltaAhead(r.s, this.player.s);
      const beside =
        Math.abs(gap) < RIG.rival.glanceGapM &&
        Math.abs(this.player.lat - r.lat) > RIG.rival.glanceLatM;
      if (this.glanceLeft > 0) {
        this.glanceLeft -= dt;
        glancing = beside && this.glanceLeft > 0;
        if (!glancing) {
          this.glanceLeft = 0;
          this.glanceRest = RIG.driver.glanceRestS;
        }
      } else if (this.glanceRest > 0) {
        this.glanceRest -= dt;
      } else if (beside) {
        this.glanceLeft = RIG.driver.glanceHoldS;
        glancing = true;
      }
    }
    if (glancing && r) {
      this.v1.copy(r.mesh.position);
      this.v1.y += 0.6;
    } else {
      this.track.pose(
        this.player.s + lookAheadFor(this.player.speed),
        this.player.lat * RIG.driver.lookLatK,
        this.v1,
        this.v2
      );
      this.v1.y += RIG.driver.lookHeight;
    }
    solveDriverRig(
      rig,
      this.steerSmooth,
      this.throttle,
      this.brake,
      this.v1,
      dt,
      this.latAccel,
      this.longAccel,
      // The hand on the lever is the tell that a slide is a decision
      // rather than a mistake. Read through the same debounced getter
      // the physics uses, so the hand and the rear axle answer the same
      // press — a driver whose hand is on the wheel while the tail is
      // out is a car sliding with nobody making it.
      this.handbrake ? 1 : 0,
      this.shiftPulse()
    );
  }

  /**
   * The cars, for the verge. Heading is the road's tangent at the car —
   * the path, not the nose: a drifting car's wake follows where the car
   * is going, and a plant beside it cannot tell the difference. Length
   * comes off the shell; a shell built without a model is 4.5 m.
   */
  private collectWakes(): readonly Wake[] {
    let n = 0;
    const put = (s: number, mesh: THREE.Object3D, speed: number) => {
      let w = this.wakes[n];
      if (!w) w = this.wakes[n] = { s: 0, x: 0, z: 0, dirX: 0, dirZ: 1, speed: 0, len: 4.5 };
      n++;
      this.track.tangentAt(s, this.v2);
      w.s = this.track.wrap(s);
      w.x = mesh.position.x;
      w.z = mesh.position.z;
      w.dirX = this.v2.x;
      w.dirZ = this.v2.z;
      w.speed = speed;
      w.len = (mesh.userData.lengthM as number | undefined) ?? 4.5;
    };
    put(this.player.s, this.playerMesh, this.player.speed);
    if (this.rival) put(this.rival.s, this.rival.mesh, this.rival.speed);
    for (const t of this.traffic) put(t.s, t.mesh, t.speed);
    for (const r of this.remotes.values()) put(r.s, r.mesh, r.snapSpeed);
    this.wakes.length = n;
    return this.wakes;
  }

  /**
   * The rival's driver, driven off the rival's own kinematics: steer
   * follows the lane change, the feet follow the speed change, and
   * within a couple of car lengths the helmet turns to size you up —
   * the look-over before the headlight flash is half the ritual.
   */
  private animateRivalDriver(r: Rival, accel: number, dt: number): void {
    const R = RIG.rival;
    // The wheel and the pedals are the car's, not the driver's, so they run on every rival.
    // Whole-model cars have no driver figure, and before this their wheels never turned.
    // The figure itself is solved further down, and only if there is one.
    const steerWant = this.aiSteerWant(r.s, r.lat, r.targetLat);
    r.steerVis += (steerWant - r.steerVis) * lagK(R.steerRate, dt);
    const wantThrottle =
      accel > R.throttleAccel
        ? Math.min(1, accel / R.throttleScale)
        : r.speed > 1 && accel > R.brakeAccel
          ? R.cruiseThrottle
          : 0;
    const wantBrake = r.braking ? Math.min(1, -accel / R.brakeScale) : 0;
    r.throttleVis += (wantThrottle - r.throttleVis) * lagK(R.pedalRate, dt);
    r.brakeVis += (wantBrake - r.brakeVis) * lagK(R.pedalRate, dt);

    const rig = r.mesh.userData.driver as DriverRig | undefined;
    if (!rig) return;

    const gap = this.track.deltaAhead(r.s, this.player.s);
    if (Math.abs(gap) < R.glanceGapM && Math.abs(this.player.lat - r.lat) > R.glanceLatM) {
      this.v1.copy(this.playerMesh.position);
      this.v1.y += 0.6;
    } else {
      this.track.pose(
        r.s + lookAheadFor(r.speed),
        r.lat * RIG.driver.lookLatK,
        this.v1,
        this.v2
      );
      this.v1.y += RIG.driver.lookHeight;
    }
    // The rival's g is the g their shell was just settled on — the
    // road's curvature and their lane change, through the same law as
    // the player's — and the acceleration the caller measured. This was
    // a lane-change proxy that read zero whenever the lane was held,
    // whatever the bend: through the tightest corner on the lap the
    // driver sat bolt upright while the car pulled 0.7 g.
    solveDriverRig(
      rig,
      r.steerVis,
      r.throttleVis,
      r.brakeVis,
      this.v1,
      dt,
      r.body.latAccel,
      accel
    );
  }

  /**
   * The light the smoke and the sand are drawn in, written once a frame
   * from the rig's own numbers into the uniform bag both pools share.
   *
   *   sky    the key (moon or sun) and everything else from above — the
   *          fill and the hemisphere — each as its colour x intensity,
   *          times SMOKE_SKY, and times 0.3 under the underpass deck
   *          (eased over a third of a second either way, so crossing a
   *          mouth is not a cut). 0.19 in luma at 0:30, 0.62 at 12:30.
   *   tail   the car's own lamps, between them on its back: as bright as
   *          the lens is lit (brake 1.0, idle 0.32 of it), and a quarter
   *          of that by day, when a lamp is lost in the light around it.
   *          The red behind a braking car is the tell of a real plume.
   *   head   the dipped beams, straight from the two spot lights: their
   *          live intensity (so flashes and the daylight dimming arrive
   *          too), their aim and their cone. What makes a spin read.
   *   lamps  the four nearest street lanterns to the car, from the
   *          positions world.ts hung them at. The road lighting is
   *          painted pools, not real lights — there is nothing for a
   *          material to be lit BY — so the smoke is told where the
   *          lenses are. Full at night, 0.15 of it by day. Only while
   *          either pool is on screen: a 187-entry scan is cheap, but
   *          free is cheaper.
   *
   * The rim light over the car's roof (the PointLight named "rim") is an
   * art light for the paint, not a lamp anything real could see, so it
   * is left out.
   */
  /**
   * Find the four street lamps nearest the player and stand the lamp
   * lights in them. The smoke shader reads the same four.
   */
  private pickLamps(): void {
    const lamps = this.world.streetLamps;
    const pools = this.world.streetLampPools;
    const p = this.playerMesh.position;
    const bi = this.smokeLampI;
    const bd = this.smokeLampD;
    bi.fill(-1);
    bd.fill(Infinity);
    // The four nearest by distance along the ground, kept sorted as the
    // scan goes. Columns stand one every 42 m, the verges alternating, so
    // the nearest four always include every column within 42 m either
    // way — most of a smoke plume, which at 32 m/s trails about 45 m (a
    // 1.7 s life, less the 8 m the wake carries each puff forward).
    for (let i = 0; i < lamps.length; i++) {
      const dx = lamps[i].x - p.x;
      const dz = lamps[i].z - p.z;
      const d = dx * dx + dz * dz;
      if (d >= bd[3]) continue;
      let k = 3;
      while (k > 0 && bd[k - 1] > d) {
        bd[k] = bd[k - 1];
        bi[k] = bi[k - 1];
        k--;
      }
      bd[k] = d;
      bi[k] = i;
    }

    // Stable slots. A light keeps its lamp while that lamp is still one
    // of the nearest; a lamp new to the set takes a freed light. With
    // four lights the set only ever changes at the far end, past 55 m,
    // where the fade below has already taken a lamp to zero — so a light
    // is never moved while it is lighting anything.
    const n = this.lampLightCount;
    const slot = this.lampSlot;
    for (let k = 0; k < 4; k++) {
      let keep = false;
      for (let j = 0; j < n; j++) if (bi[j] === slot[k]) keep = true;
      if (!keep || k >= n) slot[k] = -1;
    }
    for (let j = 0; j < n; j++) {
      const i = bi[j];
      if (i < 0) continue;
      let has = false;
      for (let k = 0; k < n; k++) if (slot[k] === i) has = true;
      if (has) continue;
      for (let k = 0; k < n; k++) {
        if (slot[k] < 0) {
          slot[k] = i;
          break;
        }
      }
    }
    const level = this.world.lampLevel();
    // Battery's two lights hand over between the nearest two, at full
    // strength, so a lamp also fades as the next one in line closes on
    // it (the rank gap); with four the 38-52 m fade does it alone.
    const dNext = n < 4 && bi[n] >= 0 ? Math.sqrt(bd[n]) : Infinity;
    for (let k = 0; k < 4; k++) {
      const l = this.lampLights[k];
      const i = slot[k];
      if (!l || i < 0 || level <= 0) {
        if (l) l.intensity = 0;
        continue;
      }
      const q = lamps[i];
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      l.position.set(q.x, q.y - 0.02, q.z);
      l.target.position.copy(pools[i]);
      let f = 1 - THREE.MathUtils.smoothstep(d, 38, 52);
      if (dNext < Infinity) f *= THREE.MathUtils.smoothstep(dNext - d, 0, 6);
      // 290 cd from 12 m: about 2 lux-units on the road under the lens
      // and about 2.4 on a bonnet, twice the moon from straight above.
      // The painted pool is a picture of that light on asphalt; this is
      // the light itself, for everything else standing in it.
      l.intensity = LAMP_CD * level * f;
    }
  }

  private lightSmoke(dt: number): void {
    const L = this.smokeLight;
    const dark = 1 - this.daylight;

    // --- Sky
    const open = this.sheltered(this.player.s) ? SMOKE_UNDER : 1;
    this.smokeSkyVis += (open - this.smokeSkyVis) * Math.min(1, 3 * dt);
    const sky = SMOKE_SKY * this.smokeSkyVis;
    const moon = this.world.moonLight;
    const fill = this.world.fillLight;
    const hemi = this.world.hemiLight;
    L.uKey.value.copy(moon.color).multiplyScalar(moon.intensity * sky);
    L.uKeyDir.value.copy(this.moonDir);
    L.uFill.value
      .copy(hemi.color)
      .add(this.smokeTmpC.copy(hemi.groundColor))
      .multiplyScalar(0.5 * hemi.intensity)
      .add(this.smokeTmpC.copy(fill.color).multiplyScalar(fill.intensity))
      .multiplyScalar(sky);

    // --- Tail lamps: 5 cm behind the lens line, at its height, on the
    // body's own axes — the lamps pitch and roll with it.
    const dims = this.carBody.userData.dims as { tail?: number; tailY?: number } | undefined;
    const tail = this.carBody.localToWorld(
      this.smokeTmp.set(0, dims?.tailY ?? 0.75, (dims?.tail ?? -2.3) - 0.05)
    );
    const tailMat = this.carBody.userData.tailMat as THREE.MeshStandardMaterial | undefined;
    const lit = (tailMat?.emissiveIntensity ?? TAIL.lensIdle) / TAIL.lensBrake;
    L.uTail.value.set(tail.x, tail.y, tail.z, SMOKE_TAIL * lit * (0.25 + 0.75 * dark));
    L.uTailBack.value.copy(this.smokeFwd).negate();

    // --- Headlights: one source between the two lamps, aimed where the
    // main one is aimed.
    const hl = this.headlight;
    const hr = this.headlightR;
    hl.getWorldPosition(this.smokeTmp);
    hr.getWorldPosition(this.smokeTmp2);
    L.uHead.value.addVectors(this.smokeTmp, this.smokeTmp2).multiplyScalar(0.5);
    hl.target.getWorldPosition(this.smokeTmp2);
    L.uHeadDir.value.subVectors(this.smokeTmp2, this.smokeTmp).normalize();
    L.uHeadCol.value.copy(hl.color).multiplyScalar(((hl.intensity + hr.intensity) / Math.PI) * SMOKE_HEAD);
    // The beam's body as a round cone (the smoke shader has no cookie):
    // the dipped beam's old 0.32 rad x the bulb, with its old penumbra.
    const cone = this.lampRest.angle;
    L.uHeadCos.value.set(Math.cos(cone), Math.cos(cone * 0.45));

    // --- Street lanterns (the nearest four, found by pickLamps)
    if (!this.smokeFx.points.visible && !this.dustFx.points.visible) return;
    const lamps = this.world.streetLamps;
    const bi = this.smokeLampI;
    const w = SMOKE_LAMP * (0.15 + 0.85 * dark);
    for (let k = 0; k < 4; k++) {
      const v = L.uLamp.value[k];
      if (bi[k] >= 0) {
        const q = lamps[bi[k]];
        v.set(q.x, q.y, q.z, w);
      } else {
        v.set(0, -1000, 0, 0);
      }
    }
  }

  /**
   * Burst of sparks at the car. `side` is which flank made contact
   * (-1 left, +1 right, 0 centre/rear) so the shower comes off the
   * panel that actually hit something instead of the car's middle.
   */
  private spawnSparks(side = 0, intensity = 1): void {
    const p = this.playerMesh.position;
    this.track.tangentAt(this.player.s, this.v3);
    // The shower's law lives in flare.ts (sparkShower), where a node test
    // can fly it. Upward throw: this was 1.5-6.5 m/s once, which against
    // the 17 m/s^2 the spark system pulls put the apex 1.2 m ABOVE the
    // sill it came off: measured, sparks reached 1.48 m and a tenth of
    // them spent their life above a metre — arcing over the roof of the
    // car that made them. Then 0.5-3.5 m/s from 0.22-0.52 m, which could
    // still climb to 0.88 m before drag (0.81 m flown, tests/flare.mjs),
    // over the barrier rail. Now 0.4-2.2 m/s from 0.2-0.42 m: 0.56 m at
    // the very most, 0.53 m flown. Grinding steel on a barrier
    // throws sparks out and back along the panel, not into the air, and
    // they skip along the flank and die on the asphalt where they belong.
    sparkShower(Math.random, p.x, p.z, this.v3.x, this.v3.z, side, intensity, (s) =>
      this.sparkFx.spawn(s.x, s.y, s.z, s.vx, s.vy, s.vz, s.life, s.size)
    );
  }

  private updateAudio(): void {
    if (!this.sound) return;
    const speedKmh = this.player.speed * 3.6;
    const gear = this.gearHeld;
    // The same needle the dial shows, clutch and all — so flooring it
    // from rest sounds like a car being launched rather than one idling
    // away from a light, and the note spins up with the needle instead
    // of stepping to the torque peak with the key (revs.ts).
    const rpmFrac = this.revShown;
    // Tires complain when the heading fights the lane at speed — and a
    // locked wheel is the loudest complaint of all, because it is one
    // patch of rubber being erased at road speed instead of rolling.
    const skid = Math.max(
      0,
      Math.abs(this.heading) * (speedKmh / 140) +
        Math.abs(this.slipVel) * 0.12 +
        Math.abs(this.driftYaw) * (speedKmh / 95) +
        (this.brakeOut?.lock ?? 0) * Math.min(1, speedKmh / 60) * 0.85 -
        0.22
    );
    // Against the governor: within a hair of the car's limit on full
    // throttle is the car fighting its own ECU.
    const limitMs = this.tune.topSpeedKmh / KMH;
    const governed =
      this.throttle > 0.6 && this.player.speed > limitMs - 0.4 ? 1 : 0;
    // ...and against the REV limiter, which is the same ECU doing the
    // same thing at the top of every gear rather than only the last one.
    // Read from the physics step rather than solved again here: the cut
    // the car feels and the stutter it makes have to be the same event.
    const limited = Math.max(governed, this.revLimited);

    const rumble = this.shoulder(this.player.s, this.player.lat);

    // The ears ride the camera, not the car
    this.camera.getWorldDirection(this.v3);
    const cam = this.camera.position;

    // How coastal the road is here, and where the water lies. The sea is
    // on the left of the coastal leg, which is the Gulf Road's whole
    // character — it should be audible, not just visible.
    // The fade is a distance to the nearest end of the coastal leg, and a
    // distance on a closed lap wraps. It did not: COAST_U.from is 0, so
    // |u - from| was the distance FORWARD from the start line and never
    // the distance back to it, and the surf stepped from silence to full
    // as you crossed the line while fading gently over 708 m at the
    // other end — the same boundary behaving two different ways, once a
    // lap, at the most-driven point on the road.
    const s = this.track.wrap(this.player.s);
    const inLeg = s >= COAST_U.from * LAP_LENGTH && s <= COAST_U.to * LAP_LENGTH;
    const toEdge = Math.min(
      Math.abs(this.track.deltaAhead(s, COAST_U.from * LAP_LENGTH)),
      Math.abs(this.track.deltaAhead(s, COAST_U.to * LAP_LENGTH))
    );
    // 708 m: the 1/12 of a lap this was written as, in the metres it
    // actually means, so it stops moving when the lap does.
    const coastal = inLeg ? 1 : Math.max(0, 1 - toEdge / COAST_FADE_M);
    this.track.pose(this.player.s, -55, this.v1, this.v2); // 55 m to seaward

    const r = this.rival;
    // Everyone else within earshot, nearest first.
    //
    // Forty-six cars on this road and only the rival ever made a sound.
    // Taken by distance from the LISTENER rather than from the car,
    // because the ears ride the camera — in a chase cam the nearest car
    // to the camera is not always the nearest to the bumper, and it is
    // the camera that decides what you can hear.
    //
    // Cut at the panner's own maxDistance: past that it contributes
    // silence, and sorting a car nobody can hear is work done for the
    // benefit of nothing.
    const heard: Array<{ x: number; y: number; z: number; speedKmh: number; d: number }> = [];
    for (const car of this.traffic) {
      const p = car.mesh.position;
      const dx = p.x - cam.x;
      const dz = p.z - cam.z;
      const d = dx * dx + dz * dz;
      if (d > 160000) continue; // 400 m, the panner's maxDistance
      heard.push({ x: p.x, y: p.y + 0.5, z: p.z, speedKmh: car.speed * KMH, d });
    }
    for (const rp of this.remotes.values()) {
      if (!rp.mesh.visible) continue;
      const p = rp.mesh.position;
      const dx = p.x - cam.x;
      const dz = p.z - cam.z;
      const d = dx * dx + dz * dz;
      if (d > 160000) continue;
      // The wire's own last reported speed — a remote car has no
      // local speed of its own, only the snapshots it arrives in.
      heard.push({ x: p.x, y: p.y + 0.5, z: p.z, speedKmh: rp.snapSpeed * KMH, d });
    }
    heard.sort((a, b) => a.d - b.d);
    this.sound.update({
      speedKmh,
      throttle: this.throttle,
      rpmFrac,
      gear: speedKmh < 2 ? 0 : gear + 1,
      skid,
      boost: this.boost,
      brake: this.brake,
      brakeAbs: this.brakeOut?.abs ?? false,
      brakeLock: this.brakeOut?.lock ?? 0,
      driftYaw: this.driftYaw,
      // The ear gets told what the camera and the steering already
      // know. Without this a spin is a drift that happens to be going
      // wrong quietly.
      //
      // How MUCH of a spin, not whether: this was a boolean wearing a
      // float's type, so the squeal snapped from a drift's 1600 Hz to a
      // spin's 608 in one frame and back again the moment the car came
      // under a threshold — the one transition in the game the model
      // itself has always described as gradual. The rotation is the
      // spin (drift.ts: "everything else about it follows from how fast
      // it is turning"), and the two rates that bound a spin's life are
      // already named: it is entered at driftSpinEntryRate and declared
      // over at driftSpinEndRate. Normalise between them and the voice
      // rises as the car goes away and falls as it is caught.
      spin:
        this.ds.spinT > 0
          ? THREE.MathUtils.clamp(
              (Math.abs(this.ds.spinRate) - HANDLING.driftSpinEndRate) /
                (HANDLING.driftSpinEntryRate - HANDLING.driftSpinEndRate),
              0,
              1
            )
          : 0,
      limited,
      rumble,
      liftRate: this.liftRate,
      listener: {
        x: cam.x, y: cam.y, z: cam.z,
        fx: this.v3.x, fy: this.v3.y, fz: this.v3.z,
        ux: 0, uy: 1, uz: 0,
      },
      rival: r
        ? {
            x: r.mesh.position.x,
            y: r.mesh.position.y + 0.5,
            z: r.mesh.position.z,
            speedKmh: r.speed * KMH,
            throttle: r.state === "battle" ? 1 : 0.55,
          }
        : null,
      others: heard.slice(0, 4),
      coast: coastal,
      seaX: this.v1.x,
      seaZ: this.v1.z,
      // The world the ear was never told about. All three are facts this
      // frame has already computed for the picture and the physics: the
      // rain the particles are drawn from, the water the tyres are
      // already losing grip to, and the span the walls are lofted over.
      // Read from the same objects, so there is one weather solve and
      // one tunnel.
      rain: this.wx.fall,
      wet: this.wx.wetness,
      enclosure: this.enclosure(this.player.s),
    });
  }

  // ---------------------------------------------------------------- hud

  /**
   * The map of the whole road, built once and shared.
   *
   * Everything that shows a position — the corner minimap, the
   * full-screen map, the dots on both — goes through this one
   * projection, because two maps of the same road that disagree about
   * where a thing is are worse than one map.
   */
  getRoadMap(): RoadMap {
    this.roadMap ??= buildRoadMap(this.track);
    return this.roadMap;
  }

  private toMap(x: number, z: number): [number, number] {
    // Was: normalise x and z independently to fill the box. That made
    // the lap's shape a function of the shape of the widget it was drawn
    // in — this lap is 2.0 by 3.5 km, so it came out 43% wider than the
    // road really is, and any two boxes of different proportions drew
    // two different roads. roadmap.ts fits it with one scale for both
    // axes and centres it, so a metre is a metre whichever way you go.
    const p = this.getRoadMap().project(x, z);
    return [p.x, p.y];
  }

  private emitHud(): void {
    const area = areaAt(this.track, this.player.s);
    const road = roadAt(this.track, this.player.s);
    const next = nextAreaAt(this.track, this.player.s);
    const r = this.rival;

    // Dev/tuning handle — inspect live state from the console.
    let nearest: { ds: number; lat: number } | null = null;
    for (const t of this.traffic) {
      const ds = this.track.deltaAhead(this.player.s, t.s);
      if (ds > 0 && ds < 90 && (!nearest || ds < nearest.ds)) nearest = { ds, lat: t.lat };
    }
    // Dev handles: the live state snapshot plus the engine itself, so
    // scripted play-tests can stage situations the sim reaches slowly.
    (window as unknown as { __grnEngine: GameEngine }).__grnEngine = this;
    (window as unknown as { __grnGpu: string }).__grnGpu = this.gpuName();
    // THREE itself and the layout constants, so a test can raycast the
    // world it is looking at rather than re-derive where things ought to
    // be — the street-network test walks the city with these.
    (window as unknown as { __grnThree: typeof THREE }).__grnThree = THREE;
    (window as unknown as { __grnStreets: typeof STREETS }).__grnStreets = STREETS;
    (window as unknown as { __grnCoastU: typeof COAST_U }).__grnCoastU = COAST_U;
    (window as unknown as { __grnRoadHalf: number }).__grnRoadHalf = ROAD_HALF_WIDTH;
    // The street's spec, the junction model and the tunnel's span, for
    // tests/street.mjs: it measures the built kerbs and furniture against
    // the numbers that placed them rather than against a second copy.
    (window as unknown as { __grnStreetDetail: typeof STREET_DETAIL }).__grnStreetDetail = STREET_DETAIL;
    (window as unknown as { __grnMarkings: typeof MARKINGS }).__grnMarkings = MARKINGS;
    (window as unknown as { __grnJunctions: unknown }).__grnJunctions = junctions(this.track, STREETS);
    (window as unknown as { __grnTunnelU: unknown }).__grnTunnelU = spanU(LAP.tunnel);
    // The district table and where each landmark was actually placed, so
    // the road test can check the lap against the real Kuwait rather
    // than against a second copy of the same guess.
    (window as unknown as { __grnAreas: typeof AREAS }).__grnAreas = AREAS;
    // The engine roster and its maths. A test that re-implements the
    // torque curve to check the torque curve proves only that it can
    // copy an equation, so it gets the real function instead.
    (window as unknown as { __grnEngines: typeof ENGINES }).__grnEngines = ENGINES;
    // The car factory and the showroom, so a test can build all fourteen
    // shells and measure them without driving fourteen garage purchases.
    (window as unknown as { __grnBuildCar: typeof createCar }).__grnBuildCar = createCar;
    (window as unknown as { __grnCars: typeof CARS }).__grnCars = CARS;
    // Every silhouette the game builds, from the one table that has to
    // name them all. tools/shots/caredges.mjs kept its own literal list
    // and it went stale twice: the pony was left off when it was
    // written, and the pickup and the super were added to the roster
    // afterwards and never measured. A tool that enumerates the fleet
    // should not be the place the fleet is written down.
    (window as unknown as { __grnStyles: string[] }).__grnStyles =
      Object.keys(STYLE_REAL);
    (window as unknown as { __grnRig: typeof RIG }).__grnRig = RIG;
    // The patrol car's beat, so a test can check the pattern arithmetic
    // without a renderer and without restating it.
    (
      window as unknown as { __grnPolice: { POLICE: typeof POLICE; policeLamps: typeof policeLamps } }
    ).__grnPolice = { POLICE, policeLamps };
    // The tuner, so a test can step through the dash and read back what
    // is playing and how it is routed.
    (window as unknown as { __grnRadio: unknown }).__grnRadio = this.radio;
    // The station table, so a test can ask what makes each one different
    // rather than listening to four beds and forming an opinion.
    (window as unknown as { __grnChannels: unknown }).__grnChannels = CHANNELS;
    // Every exhaust in the shop, so a test can drive the three bands
    // from the spec side and hear whether they actually differ.
    (window as unknown as { __grnExhausts: typeof EXHAUSTS }).__grnExhausts = EXHAUSTS;
    // The flags, so a test can read back what was actually drawn rather
    // than trusting that seventeen draw() functions all did something.
    (
      window as unknown as {
        __grnFlags: { FLAGS: typeof FLAGS; FLAG_IDS: typeof FLAG_IDS; flagTexture: typeof flagTexture };
      }
    ).__grnFlags = { FLAGS, FLAG_IDS, flagTexture };
    // The real tune for any car in the showroom, so a test can race the
    // machine the game would hand over instead of inventing a plausible
    // set of numbers and then measuring its own invention.
    (
      window as unknown as { __grnTuneFor: (carId: string) => TuneEffects }
    ).__grnTuneFor = (carId: string) => computeEffects(loadGarage(), carId);
    (
      window as unknown as {
        __grnEngineMath: {
          torqueShape: typeof torqueShape;
          firingHz: typeof firingHz;
          fuelLitresPerHour: typeof fuelLitresPerHour;
        };
      }
    ).__grnEngineMath = { torqueShape, firingHz, fuelLitresPerHour };
    // Where the pumps are, so the fuel test can drive to one rather than
    // be told where it is.
    (window as unknown as { __grnStations: typeof STATIONS }).__grnStations = STATIONS;
    (window as unknown as { __grnPaintShops: typeof PAINT_SHOPS }).__grnPaintShops = PAINT_SHOPS;
    // The garage's own reader and writer, so a test can set up a save the
    // way the game does — including every migration — instead of writing
    // localStorage by hand and then testing its own JSON.
    (window as unknown as { __grnLoadGarage: typeof loadGarage }).__grnLoadGarage = loadGarage;
    // The invite-code machinery, so its output can be checked rather
    // than eyeballed on a lobby screen — which is how the first version
    // of it shipped a thirty-character code reading "undefined" three
    // times.
    (
      window as unknown as {
        __grnCommunity: {
          playerId: typeof playerId;
          inviteCode: typeof inviteCode;
          normaliseCode: typeof normaliseCode;
          isCodeShaped: typeof isCodeShaped;
        };
      }
    ).__grnCommunity = { playerId, inviteCode, normaliseCode, isCodeShaped };
    (window as unknown as { __grnSaveGarage: typeof saveGarage }).__grnSaveGarage = saveGarage;
    // The drift solver and its constants, on their own.
    //
    // A spin is a model, and a model is best measured by itself: driving
    // it through the whole engine mixes in the heading scrub, the
    // centrifugal push, the wall and the traction solver, and the number
    // that comes out the other end is the game rather than the model. It
    // is also the only practical way to sweep a constant — the alternative
    // is rebuilding and reloading once per value.
    (
      window as unknown as {
        __grnDriftModel: {
          solveDrift: typeof solveDrift;
          newDriftState: typeof newDriftState;
          HANDLING: typeof HANDLING;
        };
      }
    ).__grnDriftModel = { solveDrift, newDriftState, HANDLING };
    // The rear lamp levels, so their effect on the picture can be swept
    // rather than guessed one rebuild at a time.
    (window as unknown as { __grnTail: typeof TAIL }).__grnTail = TAIL;
    // The resolution arithmetic itself, so a test can walk every window
    // shape against every rung of the ladder in one page load instead of
    // booting the whole city twenty-five times to check twenty-five
    // multiplications.
    (
      window as unknown as {
        __grnRender: { pixelRatioFor: typeof pixelRatioFor; bufferFor: typeof bufferFor };
      }
    ).__grnRender = { pixelRatioFor, bufferFor };
    // The grip model, swept the same way the drift model is: what the
    // load solver does is a function of one number and a dt, and running
    // a lap of the corniche to find out what a stop on the brakes does
    // to the front axle measures the game rather than the model.
    (
      window as unknown as {
        __grnGrip: {
          newLoadState: typeof newLoadState;
          solveLoad: typeof solveLoad;
          gripAtSpeed: typeof gripAtSpeed;
          HANDLING: typeof HANDLING;
        };
      }
    ).__grnGrip = { newLoadState, solveLoad, gripAtSpeed, HANDLING };
    // The surfacing pass, so a test can ask the FUNCTION what it does to
    // a section instead of inferring it from a screenshot of a car.
    (
      window as unknown as {
        __grnCrown: { crownShell: typeof crownShell; CROWN: typeof CROWN };
      }
    ).__grnCrown = { crownShell, CROWN };
    (window as unknown as { __grnLandmarks: typeof LANDMARK_S }).__grnLandmarks = LANDMARK_S;
    // Every named span on the lap, so a test reads the road rather than
    // copying its metre marks — tests/planting.mjs carried 4855 and 5145,
    // which is the tunnel written down twice.
    (window as unknown as { __grnLap: typeof LAP }).__grnLap = LAP;
    // The paint's own table and its own metalness curve, for
    // tools/shots/paint.mjs. Exposed rather than copied: the tool sets a
    // finish on the live material to measure it, and a second copy of
    // "what gloss is" living in a measuring tool would drift from the
    // one the game builds — at which point the tool reports on a car
    // nobody drives.
    (window as unknown as { __grnFinishes: typeof FINISHES }).__grnFinishes = FINISHES;
    // Both refuse anything but a number. Called from page.evaluate, the
    // type system is not there to say so, and a CSS string — which is
    // what paint.mjs passed from a17dec76 on — went through the bit maths
    // as luminance 0 and came back as metalness 0.18: every gloss reading
    // for a month was of a paint the game does not build.
    const hexOnly = (hex: unknown): number => {
      if (typeof hex !== "number" || !Number.isFinite(hex)) {
        throw new TypeError(`paint hex must be a number like 0xc1272d, got ${JSON.stringify(hex)}`);
      }
      return hex;
    };
    (window as unknown as { __grnPaintMetalness: (hex: number) => number })
      .__grnPaintMetalness = (hex) => paintMetalness(hexOnly(hex));
    // The whole paint, as createCar builds it — so a tool that sets a
    // finish on the live material sets the game's numbers, not its own.
    (window as unknown as { __grnPaintParams: typeof paintParams })
      .__grnPaintParams = (hex, finish) => paintParams(hexOnly(hex), finish);
    // The shared clearcoat floor, read back by paint.mjs so it can say
    // what the lacquer actually rendered at.
    (window as unknown as { __grnPaintUniforms: typeof PAINT_UNIFORMS }).__grnPaintUniforms = PAINT_UNIFORMS;
    // Where the sea stops being on your left, in metres. Derived from
    // COAST_U and the live track rather than typed, so it cannot drift
    // the way a second copy of a distance would: the lap has already
    // grown once, from 7.34 km to 8.49 km, when the return leg became
    // the Second Ring. Anything placed beside the road needs this to
    // know which verge is a verge and which is the Gulf.
    (window as unknown as { __grnCoastEndM: number }).__grnCoastEndM =
      COAST_U.to * this.track.length;
    (window as unknown as { __grnDebug: object }).__grnDebug = {
      playerSpeed: this.player.speed,
      playerLat: this.player.lat,
      // Where the weight is, and what the air is doing. Live, so a test
      // can watch the balance shift under the pedals rather than infer
      // it from a lap time.
      loadFront: this.load.front,
      loadRear: this.load.rear,
      rearLight: this.load.rearLight,
      steerScale: this.load.steerScale,
      driveScale: this.load.driveScale,
      pitchG: this.load.pitchG,
      downforce: this.tune.downforce,
      // The wake, so a test can put the car behind another one and check
      // that the air answered rather than time two laps and hope.
      tow: this.tow.strength,
      towDrag: this.tow.drag,
      towFrontGrip: this.tow.frontGrip,
      gripNow: gripAtSpeed(this.tune.gripAccel, this.tune.downforce, this.player.speed),
      gripStatic: this.tune.gripAccel,
      rivalSpeed: r?.speed,
      rivalState: r?.state,
      gap: r ? this.track.deltaAhead(this.player.s, r.s) : null,
      inBattle: this.inBattle,
      locked: this.locked,
      trafficAhead: nearest,
      remotes: this.remotes.size,
      lapDistance: this.lapDistance,
      s: this.player.s,
      heading: this.heading,
      slipVel: this.slipVel,
      shake: this.shake,
      streakOpacity: (this.streaks.material as THREE.LineBasicMaterial).opacity,
      // The body's attitude, and what the wheels did about it.
      //
      // `hubWorldY` is the measurement that says whether there is a
      // suspension in the picture at all: it is the world height of each
      // hub, and it must not move when the shell rolls. With the wheels
      // welded to the shell — which is what they were — rolling the body
      // six degrees moved these by 90 mm, a contact patch a quarter of a
      // wheel deep in the tarmac. Exposed rather than inferred from a
      // screenshot, because a suspension that quietly does nothing looks
      // exactly like one that works.
      roll: this.roll,
      pitch: this.pitch,
      // The rival's shell answers the same law; exposed the same way.
      rivalRoll: this.rival?.body.roll ?? null,
      rivalPitch: this.rival?.body.pitch ?? null,
      rivalLatAccel: this.rival?.body.latAccel ?? null,
      // The active wing's pitch, null on a car without one.
      wingPitch: (this.carBody.userData.wing as THREE.Group | undefined)?.rotation.x ?? null,
      rivalWingPitch: (this.rival?.mesh.userData.wing as THREE.Group | undefined)?.rotation.x ?? null,
      hubWorldY: ((this.carBody.userData.wheels as THREE.Group[] | undefined) ?? []).map(
        (w) => w.getWorldPosition(new THREE.Vector3()).y
      ),
      wheelCamber: ((this.carBody.userData.wheels as THREE.Group[] | undefined) ?? []).map(
        (w) => w.rotation.z
      ),
      // The weather, so a test can watch a road wet and dry rather than
      // infer it from a lap time.
      raining: this.raining,
      wetness: this.wx.wetness,
      wetGripMult: this.wx.gripMult,
      rainFall: this.wx.fall,
      driftYaw: this.driftYaw,
      driftRun: this.driftRun,
      driftChain: this.ds.chain,
      spinning: this.ds.spinT > 0,
      brakeLock: this.brakeOut?.lock ?? 0,
      brakeTemp: Math.round(this.brakeOut?.temp ?? 0),
      brakeFade: this.brakeOut?.fade ?? 0,
      abs: this.brakeOut?.abs ?? false,
      cine: this.cine ? (performance.now() - this.cine.start) / 1000 : null,
      renderScale: this.renderScale,
      fpsEma: Math.round(this.fpsEma),
      sound: this.sound?.debugState() ?? null,
    };

    let rivalDist: number | null = null;
    let canFlash = false;
    let map: HudData["map"] = null;

    this.track.pointAt(this.player.s, this.v1);
    const [px, py] = this.toMap(this.v1.x, this.v1.z);
    // Which way you are pointing, in map space. The projection is a
    // rigid scale of the world's x and z, so the road's tangent IS the
    // map's tangent and no separate bearing has to be tracked — the one
    // thing an aspect-correct map buys that a stretched one cannot.
    this.track.tangentAt(this.player.s, this.v3);
    const facing = Math.atan2(this.v3.z, this.v3.x);
    // Where the nearest pump is. The tank has a fail state, and a map
    // that cannot answer "which way is the next one" is a decoration.
    const pump = nextStation(this.track.length, this.track.wrap(this.player.s));

    // Everyone else on the road, for the full map. Built only when there
    // is somebody there — an empty array every frame at sixty frames a
    // second is garbage for nothing.
    let others: ReadonlyArray<{ x: number; y: number; name: string }> = EMPTY_MAP_OTHERS;
    if (this.remotes.size > 0) {
      const list: Array<{ x: number; y: number; name: string }> = [];
      for (const rp of this.remotes.values()) {
        if (!rp.mesh.visible) continue;
        this.track.pointAt(rp.s, this.v1);
        const [ox, oy] = this.toMap(this.v1.x, this.v1.z);
        list.push({ x: ox, y: oy, name: rp.name });
      }
      others = list;
      this.track.pointAt(this.player.s, this.v1);
    }

    const common = {
      px, py,
      facing,
      s: this.track.wrap(this.player.s),
      toPump: pump.metres,
      others,
    };
    if (r && r.state !== "defeated") {
      const gap = this.track.deltaAhead(this.player.s, r.s);
      rivalDist = gap;
      canFlash = !this.inBattle && !this.challengePending && gap >= 2 && gap <= FLASH_RANGE;
      this.track.pointAt(r.s, this.v1);
      const [rx, ry] = this.toMap(this.v1.x, this.v1.z);
      map = { ...common, rx, ry };
    } else {
      map = { ...common, rx: -1, ry: -1 };
    }

    let nearestRemote: HudData["nearestRemote"] = null;
    for (const [id, r] of this.remotes) {
      if (!r.mesh.visible) continue;
      const d = this.track.deltaAhead(this.player.s, r.s);
      if (Math.abs(d) > 70) continue;
      if (!nearestRemote || Math.abs(d) < Math.abs(nearestRemote.dist)) {
        nearestRemote = { id, name: r.name, dist: d };
      }
    }

    const run = this.activeRun();
    this.events.onHud({
      nearestRemote,
      duel: this.duel,
      run: run
        ? {
            name: run.name,
            ar: run.ar,
            hint: run.hint,
            hintAr: run.hintAr,
            label: questLabel(run, this.runs),
            frac: questFraction(run, this.runs),
          }
        : null,
      flashCount: performance.now() > this.flashWindowUntil ? 0 : this.flashCount,
      highBeam: this.highBeam,
      cineStage: this.cineStage(),
      speedKmh: this.player.speed * KMH,
      tach: (() => {
        const eng = this.tune.engine;
        const frac = Math.min(1, Math.max(0, this.revShown));
        return {
          rpm: rpmAt(eng, frac),
          idle: eng.idleRpm,
          redline: eng.redlineRpm,
          redCluster: eng.redCluster === true,
          bite: this.highRev,
          frac,
          gear: this.player.speed * KMH < 2 ? 0 : this.gearHeld + 1,
          shift: frac > 0.93,
          /**
           * How hard the engine is against its limiter, 0..1.
           *
           * Not `frac > something`: the limiter already ramps in over
           * the top of the band and cuts torque as it goes, and the
           * alert should read that ramp rather than re-derive a
           * threshold that could disagree with the one the physics
           * uses. Brushing it is a flicker; sitting on it is a solid
           * red.
           *
           * On an engine geared to change up early this never leaves
           * zero, which is the point — see EngineSpec.shiftAt.
           */
          limiter: this.revLimited,
        };
      })(),
      areaName: area.name,
      areaArabic: area.arabic,
      roadName: road.name,
      roadArabic: road.arabic,
      nextArea: next.area.name,
      nextArabic: next.area.arabic,
      nextInM: Math.round(next.metres),
      roadNick: road.nick,
      roadNickArabic: road.nickArabic,
      hour: this.timeHours,
      racingOpen: this.racingOpen(),
      rivalDist,
      canSizeUp: !!this.rival && !this.inBattle && !this.duel && !this.cine && !this.locked &&
        Math.abs(this.track.deltaAhead(this.player.s, this.rival.s)) <= SIZE_UP_RANGE,
      canFlash,
      battle:
        this.inBattle && r
          ? {
              playerSp: this.player.sp,
              rivalSp: r.sp,
              rivalName: r.def.name,
              rivalArabic: r.def.arabicName,
              rivalCrew: r.def.crew,
              /** How long this race is, and how much of it is left. A
               *  finish line nobody can see is not a finish line. */
              raceKm: this.raceDistanceM / 1000,
              leftKm: Math.max(0, this.raceDistanceM - this.bstat.dist) / 1000,
            }
          : null,
      defeated: this.rivalIndex,
      total: RIVALS.length,
      map,
      tow: this.tow.strength,
      boost: this.tune.boostMult > 0 ? this.boost : null,
      // Charge alone cannot drive a gauge that has to read "firing",
      // "ready" and "too empty to fire" as three different things — the
      // last two are both a partly-full bar.
      nos: this.tune.hasNos
        ? { charge: this.nosCharge, firing: this.nosActive, ready: this.nosCharge > 0.02 }
        : null,
      fuel: {
        litres: this.fuel,
        capacity: this.tune.tankLitres,
        dry: this.outOfFuel,
      },
      pump: this.pumpState,
      painter: this.painterState,
      drift:
        this.driftFlash > 0 || Math.abs(this.driftYaw) > 0.06
          ? {
              // While it is away, the number that matters is not where
              // the body is pointing but how far round it has been —
              // the difference between a half spin and a 540.
              deg:
                this.ds.spinT > 0
                  ? Math.round((this.ds.spinSwept * 180) / Math.PI)
                  : Math.round((Math.abs(this.driftYaw) * 180) / Math.PI),
              score: Math.round(this.driftRun),
              active: Math.abs(this.driftYaw) > 0.14,
              chain: this.ds.chain,
              spinning: this.ds.spinT > 0,
              kd: this.driftKd,
            }
          : null,
      brakes: {
        lock: this.brakeOut?.lock ?? 0,
        fade: this.brakeOut?.fade ?? 0,
        abs: this.brakeOut?.abs ?? false,
      },
    });
  }
}
