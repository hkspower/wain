"use client";

import { assetUrl } from "@/game/cdn";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { DriverCard, GameEngine, HudData, RaceResult } from "@/game/engine";
import { playSfx, preloadSfx, setSfxVolume } from "@/game/sfx";
import { useMenuSounds } from "./useMenuSounds";
import Results from "./Results";
import Onboarding, { CoachHint, CoachState, hasOnboarded } from "./Onboarding";
import { ICONS, IconFlash, IconCrown, IconGear, IconFlagKW, IconChat, IconPaint, IconDriver, type IconName } from "./Icons";
import PaintShop from "./PaintShop";
import Garage from "./Garage";
import KuwaitClock from "./KuwaitClock";
import RoadMapView from "./RoadMapView";
import type { RoadMap } from "@/game/roadmap";
import { RIVALS, RivalDef, rivalCar } from "@/game/rivals";
import { HubClient, DuelInvite, loadProfile, saveProfile, formatLap, DEFAULT_HUB_URL, HUB_CONFIGURED } from "@/game/net";
import { RACE_DISTANCES, distanceById } from "@/game/distances";
import { kuwaitTime, racingOpenNow, RACE_OPEN_H, RACE_CLOSE_H } from "@/game/clock";
import { QUESTS, questDone, loadProgress as loadRunProgress } from "@/game/quests";
import { cleanHandle, rollHandle } from "@/game/handles";
import {
  Profile,
  loadProfileStats,
  levelInfo,
  rankTitle,
} from "@/game/profile";
import {
  Settings,
  loadSettings,
  saveSettings,
  applySettings,
  haptic,
  rumblePad,
  HAPTIC,
  MPH_PER_KMH,
  type SpeedUnit,
  type ClusterTheme,
} from "@/game/settings";
import { storageHealth, onStorageTrouble, type StorageHealth } from "@/game/storage";
import { getCloudState, startCloud } from "@/game/cloud";
import CloudChip from "./CloudChip";
import AccountPanel from "./AccountPanel";
import { cloudEnabled } from "@/game/cloud";
import { RESOLUTIONS, formatBuffer } from "@/game/render";
import { hudInset, letterbox, RACE_ASPECT } from "@/game/aspect";
import { padBrand, padLayout, padLabel, type PadBrand } from "@/game/pads";
import { VIEWS, viewSpec } from "@/game/views";
import { crewInitials, teamLogoDataUrl, type TeamLogo } from "@/game/teams";
import { num } from "@/game/format";
import { copyrightLine } from "@/lib/site";
import {
  EXCLUSIVE_CATS,
  Part,
  GarageState,
  CarBuild,
  editBuild,
  fitPart,
  buildOf,
  PARTS,
  clampTint,
  loadGarage,
  saveGarage,
  sellCar,
  CARS,
  getCar,
  lockedBy,
  forSale,
  rivalsBeaten,
  WAGERS,
  computeEffects,
  doorNumberFor,
  type CarModel,
  type TuneEffects,
} from "@/game/mods";

/**
 * A racing number written on the rival's own paint.
 *
 * This is one of the few places in the interface where the background is
 * DATA — it is whatever colour that car's bodywork is — so neither the
 * ink nor the swatch can be a constant, and a swatch that ran from the
 * paint to near-black could not be fixed by choosing an ink at all:
 * white vanished at the light end (measured 1.47:1 on the silver cars)
 * and black vanished at the dark end. No single ink passes on a chip
 * that spans the whole luminance range, so the chip stops spanning it.
 *
 * The paint is pushed away from the middle until one ink clears 4.5:1
 * against BOTH ends of the gradient, and the gradient's second stop
 * stays in the same band so it still reads as paint rather than as a
 * flat colour chip. Bright paints go lighter and take black; everything
 * else goes darker and takes white.
 */
const INK_DARK = "#101014";
const INK_LIGHT = "#f6f6f2";

function lumOf(rgb: [number, number, number]): number {
  const lin = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(rgb[0] / 255) + 0.7152 * lin(rgb[1] / 255) + 0.0722 * lin(rgb[2] / 255);
}
const hex6 = (c: [number, number, number]) =>
  "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

function plate(bodyColor: number): { background: string; color: string; textShadow: string } {
  const paint: [number, number, number] = [
    (bodyColor >> 16) & 255,
    (bodyColor >> 8) & 255,
    bodyColor & 255,
  ];
  const mix = (c: [number, number, number], t: number, to: number): [number, number, number] =>
    [c[0] + (to - c[0]) * t, c[1] + (to - c[1]) * t, c[2] + (to - c[2]) * t];
  // Where 4.5:1 lands against each ink, in relative luminance.
  const light = lumOf(paint) >= 0.2;
  const want = light ? 0.26 : 0.14;
  let top = paint;
  for (let i = 0; i < 12; i++) {
    const L = lumOf(top);
    if (light ? L >= want : L <= want) break;
    top = mix(top, 0.12, light ? 255 : 0);
  }
  // The second stop shades within the same band rather than crossing it.
  const bottom = light ? mix(top, 0.22, 0) : mix(top, 0.35, 0);
  return {
    background: `linear-gradient(140deg, ${hex6(top)}, ${hex6(bottom)})`,
    color: light ? INK_DARK : INK_LIGHT,
    textShadow: light ? "0 1px 2px rgba(255,255,255,0.45)" : "0 1px 3px rgba(0,0,0,0.85)",
  };
}

/**
 * The rev counter.
 *
 * The tach used to be a skewed gradient bar, which tells you a fraction
 * and nothing else. A driver does not read a fraction — they read where
 * the needle is against the red, and they read it without looking
 * away from the road, which is the whole reason instruments are round:
 * an angle is legible in peripheral vision and a bar length is not.
 *
 * So: a real dial, with the speed and the gear inside it the way a
 * modern cluster puts them. Drawn in SVG rather than canvas because it
 * is vector at any pixel ratio, needs no draw loop of its own, and the
 * only thing that changes per frame is one transform and a couple of
 * text nodes — which is why everything below is driven through refs.
 *
 * The scale is the ENGINE'S, not a constant. A 1.6 that spins to 8,400
 * and a 5.7 that stops at 6,200 get different dials, with the redline
 * where that engine's redline actually is.
 */
// Degrees clockwise from twelve o'clock. 234 is about seven o'clock and
// the 252-degree sweep ends at 126, about five — symmetric about the top
// with the gap at the bottom, which is where every rev counter puts it
// because the bottom of the dial is the part a driver's hand covers.
const TACH_START = 234;
const TACH_SWEEP = 252;

function tachAngle(frac: number): number {
  return TACH_START + TACH_SWEEP * Math.min(1, Math.max(0, frac));
}

/** A point on the dial, in the 100x100 viewBox. */
function tachPoint(frac: number, radius: number): [number, number] {
  const a = ((tachAngle(frac) - 90) * Math.PI) / 180;
  return [50 + Math.cos(a) * radius, 50 + Math.sin(a) * radius];
}

/** An SVG arc path along the dial between two fractions. */
function tachArc(from: number, to: number, radius: number): string {
  const [x0, y0] = tachPoint(from, radius);
  const [x1, y1] = tachPoint(to, radius);
  const large = TACH_SWEEP * (to - from) > 180 ? 1 : 0;
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${radius} ${radius} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

/**
 * The GAME's clock, as a 24-hour dial: midnight at the top, noon at the
 * bottom, one turn a day — the hour the sky is showing, not the real
 * time in Kuwait (that is KuwaitClock, top right, and the two are kept
 * looking different on purpose).
 *
 * Twenty-four hours, not twelve, because the fact this clock exists to
 * show is WHERE IN THE DAY you are relative to the racing window, and a
 * twelve-hour dial puts 03:00 and 15:00 on the same spot. The window,
 * midnight to 05:50, is an arc on the rim: lit sodium while racing is
 * open, dim while the road is only rolling. The hour hand points into it
 * or away from it, which is readable from the corner of the eye; a
 * minute hand turns once an hour for the finer read.
 */
function gameDialArc(fromH: number, toH: number, r: number): string {
  const pt = (h: number) => {
    const a = (h / 24) * Math.PI * 2;
    return [Math.round(Math.sin(a) * r * 1000) / 1000, Math.round(-Math.cos(a) * r * 1000) / 1000];
  };
  const [x0, y0] = pt(fromH);
  const [x1, y1] = pt(toH);
  const large = toH - fromH > 12 ? 1 : 0;
  return `M ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1}`;
}
function GameClockDial({
  hourRef,
  minRef,
  windowRef,
}: {
  hourRef: React.RefObject<SVGGElement | null>;
  minRef: React.RefObject<SVGGElement | null>;
  windowRef: React.RefObject<SVGPathElement | null>;
}) {
  const ticks = [];
  for (let h = 0; h < 24; h++) {
    const a = (h / 24) * Math.PI * 2;
    const major = h % 6 === 0;
    const r0 = major ? 23 : 26.5;
    ticks.push(
      <line
        key={h}
        x1={Math.round(Math.sin(a) * r0 * 1000) / 1000}
        y1={Math.round(-Math.cos(a) * r0 * 1000) / 1000}
        x2={Math.round(Math.sin(a) * 29.5 * 1000) / 1000}
        y2={Math.round(-Math.cos(a) * 29.5 * 1000) / 1000}
        stroke="currentColor"
        strokeWidth={major ? 2.2 : 1}
        strokeLinecap="round"
        opacity={major ? 0.9 : 0.4}
      />
    );
  }
  return (
    <svg
      data-testid="game-clock"
      viewBox="-36 -36 72 72"
      className="size-[46px] shrink-0 text-white"
      aria-hidden="true"
    >
      <circle r="33" fill="rgba(6,8,11,0.6)" stroke="rgba(255,255,255,0.18)" strokeWidth="1" />
      {/* The racing window on the rim. */}
      <path
        ref={windowRef}
        d={gameDialArc(RACE_OPEN_H, RACE_CLOSE_H, 31.5)}
        fill="none"
        stroke="#f5a524"
        strokeWidth="3.4"
        strokeLinecap="butt"
        opacity="0.35"
      />
      {ticks}
      {/* The four cardinal hours, so a 24-hour dial is never misread as
          a twelve-hour one: 0 at the top, 12 at the bottom. */}
      {[
        [0, "0"],
        [6, "6"],
        [12, "12"],
        [18, "18"],
      ].map(([h, label]) => {
        const a = ((h as number) / 24) * Math.PI * 2;
        return (
          <text
            key={h}
            x={Math.round(Math.sin(a) * 15.5 * 1000) / 1000}
            y={Math.round(-Math.cos(a) * 15.5 * 1000) / 1000 + 3}
            textAnchor="middle"
            fontFamily="var(--font-display)"
            fontSize="8.5"
            fontWeight="700"
            fill="rgba(255,255,255,0.7)"
          >
            {label}
          </text>
        );
      })}
      <g ref={minRef}>
        <line x1="0" y1="3" x2="0" y2="-25" stroke="rgba(255,255,255,0.75)" strokeWidth="1.3" strokeLinecap="round" />
      </g>
      <g ref={hourRef}>
        <line x1="0" y1="4" x2="0" y2="-19" stroke="#f5a524" strokeWidth="3.4" strokeLinecap="round" />
      </g>
      <circle r="2.6" fill="#f5a524" />
    </svg>
  );
}

/** An arc outside the bezel, in degrees clockwise from the top: the side
 *  gauges start at their bottom end, so the fill grows upward. */
function sideArc(fromDeg: number, toDeg: number, radius: number): string {
  const pt = (deg: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return [50 + Math.cos(a) * radius, 50 + Math.sin(a) * radius];
  };
  const [x0, y0] = pt(fromDeg);
  const [x1, y1] = pt(toDeg);
  const sweep = toDeg > fromDeg ? 1 : 0;
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${radius} ${radius} 0 0 ${sweep} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

/* THE SHIFT LIGHTS.
 *
 * Nine lamps over the top of the dial, green to amber to red, the strip
 * every race car carries because it can be read without looking at it:
 * the eye counts lamps in the edge of its vision where it cannot read a
 * needle. They fill across the top of the band and are all lit exactly
 * when the engine says shift (tach.shift, frac > 0.93), so the strip and
 * the ring around the dial never disagree. On the limiter they flash. */
export const SHIFT_LED_FROM = 0.7;
export const SHIFT_LED_AT = 0.93;
const SHIFT_LEDS = 9;
function shiftLedsLit(frac: number): number {
  if (frac < SHIFT_LED_FROM) return 0;
  const step = (SHIFT_LED_AT - SHIFT_LED_FROM) / (SHIFT_LEDS - 1);
  return Math.min(SHIFT_LEDS, 1 + Math.floor((frac - SHIFT_LED_FROM) / step + 1e-6));
}

/* The fuel and NOS arcs: 50 degrees each, outside the bezel on the two
 * lower flanks, where the rev scale leaves the dial's rim free. */
const FUEL_ARC = sideArc(202, 252, 51.2);
const NOS_ARC = sideArc(158, 108, 51.2);

function SideGauge({
  kind,
  d,
  trackRef,
  fillRef,
  wrapRef,
  readoutRef,
  readout,
  state,
}: {
  kind: "fuel" | "nos";
  d: string;
  trackRef: React.RefObject<SVGGElement | null>;
  fillRef: React.RefObject<SVGPathElement | null>;
  wrapRef?: React.RefObject<SVGGElement | null>;
  readoutRef: React.RefObject<SVGTextElement | null>;
  readout: string;
  state: string;
}) {
  return (
    <g ref={wrapRef} data-gauge={kind}>
      {/* nos-meter + data-state on the track group, as they were on the
          bar: the state colours and the tests both key off them. */}
      <g ref={trackRef} className="nos-meter" data-state={state}>
        <path className="meter-track" d={d} fill="none" strokeWidth="4.8" strokeLinecap="butt" />
        <path
          ref={fillRef}
          className={kind === "fuel" ? "fuel-fill" : "nos-fill"}
          d={d} pathLength={1} fill="none" strokeWidth="4.8" strokeLinecap="butt"
          strokeDasharray="1 1" strokeDashoffset="0"
        />
        {/* The segment rule, on the TRACK geometry and never on the fill,
            so twelve segments stay twelve at every level. */}
        <path
          className="meter-rule"
          d={d} pathLength={12} fill="none" strokeWidth="5" strokeLinecap="butt"
          strokeDasharray="0.09 0.91" strokeDashoffset="0.045"
        />
      </g>
      {/* The number, at the arc's lower end in the viewBox's bottom
          margin: read where the gauge is rather than in a row of its own
          under the dial. Fuel in litres against the tank — the unit the
          pump charges in — and NOS as a percentage or EMPTY. */}
      {/* A dark plate under the number. The readout sits over whatever is
          behind the HUD, and under a lamp or on the white car body the pale
          fill had almost no contrast left. The plate keeps it legible
          wherever the scene is bright. */}
      <rect
        x={(kind === "fuel" ? 27 : 73) - 13}
        y="98.4"
        width="26"
        height="9.6"
        rx="2"
        fill="rgba(5,7,10,0.78)"
      />
      <text
        ref={readoutRef}
        data-gauge-readout={kind}
        className={kind === "fuel" ? "gauge-readout fuel-readout" : "gauge-readout nos-readout"}
        x={kind === "fuel" ? 27 : 73}
        y="105.6"
        textAnchor="middle"
        fontFamily="var(--font-display)"
        fontSize="7"
        fontWeight="700"
        letterSpacing="0.3"
        style={{ fontVariantNumeric: "tabular-nums", fontFeatureSettings: '"tnum" 1' }}
      >
        {readout}
      </text>
    </g>
  );
}

function RevCounter({
  needleRef,
  ringRef,
  ticksRef,
  redlineRef,
  limiterRef,
  highBeamRef,
  rpmRef,
  speedRef,
  gearRef,
  sweepRef,
  ledsRef,
  fuelTrackRef,
  fuelRef,
  nosArcRef,
  nosTrackRef,
  nosRef,
  fuelLabelRef,
  nosPctRef,
  speedUnit,
}: {
  needleRef: React.RefObject<SVGGElement | null>;
  ringRef: React.RefObject<SVGCircleElement | null>;
  ticksRef: React.RefObject<SVGGElement | null>;
  redlineRef: React.RefObject<SVGPathElement | null>;
  limiterRef: React.RefObject<SVGPathElement | null>;
  highBeamRef: React.RefObject<SVGGElement | null>;
  rpmRef: React.RefObject<HTMLSpanElement | null>;
  speedRef: React.RefObject<HTMLSpanElement | null>;
  gearRef: React.RefObject<HTMLSpanElement | null>;
  sweepRef: React.RefObject<SVGPathElement | null>;
  ledsRef: React.RefObject<SVGGElement | null>;
  fuelTrackRef: React.RefObject<SVGGElement | null>;
  fuelRef: React.RefObject<SVGPathElement | null>;
  nosArcRef: React.RefObject<SVGGElement | null>;
  nosTrackRef: React.RefObject<SVGGElement | null>;
  nosRef: React.RefObject<SVGPathElement | null>;
  fuelLabelRef: React.RefObject<SVGTextElement | null>;
  nosPctRef: React.RefObject<SVGTextElement | null>;
  speedUnit: SpeedUnit;
}) {
  // Sized by --tach-size (globals.css), not a prop: it follows the
  // Large HUD setting (the HUD zoom takes care of the window), and
  // everything inside — the SVG by its viewBox, the type by cqw —
  // follows it.
  return (
    <div
      data-tach="cluster"
      className="relative select-none [container-type:size]"
      style={{ width: "var(--tach-size)", height: "var(--tach-size)" }}
    >
      {/* The viewBox has 7 units of margin round the 100-unit dial: the
          shift lights and the fuel and NOS arcs live outside the bezel,
          and inside the box they are part of the size rather than an
          overhang into the gutter. */}
      <svg data-tach="dial" viewBox="-7 -7 114 114" className="absolute inset-0 size-full overflow-visible">
        <defs>
          {/*
            An instrument is made of four surfaces and the light behaves
            differently on each. Drawn as one flat disc it reads as a
            diagram of a rev counter; these are what make it read as a
            thing sitting in a car.
          */}
          {/* The face: dished. Darkest in the middle where it is deepest,
              lifting toward the rim where it catches the cabin light. */}
          <radialGradient id="tach-face" cx="42%" cy="34%" r="78%">
            <stop offset="0%" stopColor="#232a34" stopOpacity="0.975" />
            <stop offset="55%" stopColor="#141a21" stopOpacity="0.985" />
            <stop offset="100%" stopColor="#070a0e" stopOpacity="0.995" />
          </radialGradient>
          {/* The bezel: a turned metal ring, bright where the light is
              above it and dark underneath. A single flat stroke here is
              the difference between a ring and a circle. */}
          <linearGradient id="tach-bezel" x1="30%" y1="0%" x2="70%" y2="100%">
            <stop offset="0%" stopColor="#8e97a4" />
            <stop offset="34%" stopColor="#464e59" />
            <stop offset="62%" stopColor="#1b2029" />
            <stop offset="100%" stopColor="#5b636f" />
          </linearGradient>
          {/* The glass: one soft sheen across the upper left, which is
              where a windscreen puts it on a real cluster. */}
          <linearGradient id="tach-glass" x1="12%" y1="0%" x2="72%" y2="86%">
            <stop offset="0%" stopColor="#ffffff" stopOpacity="0.15" />
            <stop offset="42%" stopColor="#ffffff" stopOpacity="0.035" />
            <stop offset="70%" stopColor="#ffffff" stopOpacity="0" />
          </linearGradient>
          {/* The needle: hot at the tip, deeper at the root, the way a
              lit pointer looks against a dark face. */}
          <linearGradient id="tach-needle" x1="50%" y1="0%" x2="50%" y2="100%">
            <stop offset="0%" stopColor="#ff8a5c" />
            <stop offset="45%" stopColor="#ff3b2f" />
            <stop offset="100%" stopColor="#b3160d" />
          </linearGradient>
          {/* Backlight. Warm, because the whole game is lit by sodium and
              an instrument lit any other colour would be the one cold
              thing on the screen. */}
          {/* Sodium by default, and a variable so the race cluster can
              change the LAMP rather than paint red over an amber one.
              An instrument lit from behind is lit in one colour; a red
              face under a warm lamp reads as an orange face. */}
          <radialGradient id="tach-glow" cx="50%" cy="50%" r="50%">
            <stop offset="55%" stopColor="var(--tach-lamp, #f5a524)" stopOpacity="0" />
            <stop offset="88%" stopColor="var(--tach-lamp, #f5a524)" stopOpacity="0.14" />
            <stop offset="100%" stopColor="var(--tach-lamp, #f5a524)" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* The dish, then the warm ring of backlight behind the markings,
            then the bezel over the edge of both. */}
        <circle cx="50" cy="50" r="45" fill="url(#tach-face)" />
        <circle cx="50" cy="50" r="45" fill="url(#tach-glow)" />
        <circle
          cx="50" cy="50" r="45.2"
          fill="none" stroke="url(#tach-bezel)" strokeWidth="3.4"
        />
        {/* A thin dark line just inside it, which is the shadow the bezel
            throws onto the face and the reason the ring reads as raised. */}
        <circle cx="50" cy="50" r="43.2" fill="none" stroke="rgba(0,0,0,0.55)" strokeWidth="1.2" />

        {/* The scale ring the ticks stand on. Unlit first — this is the
            part of the sweep the needle has not reached. */}
        <path
          d={tachArc(0, 1, 40)}
          fill="none" stroke="var(--tach-ring, rgba(214,226,240,0.16))"
          strokeWidth="2.6" strokeLinecap="butt"
        />
        {/* The lit sweep: the scale ring filling behind the needle in the
            lamp's own colour, so the revs read as an amount as well as a
            position. Under the redline and the limiter, so red still wins
            at the top. pathLength 1: onHud writes 1 - frac as the offset. */}
        <path
          data-tach="sweep"
          ref={sweepRef}
          d={tachArc(0, 1, 40)}
          pathLength={1}
          fill="none" stroke="var(--tach-lamp, #f5a524)" strokeWidth="2.6" strokeLinecap="butt"
          strokeDasharray="1 1" strokeDashoffset="1"
          style={{ opacity: 0.8, filter: "drop-shadow(0 0 1.6px var(--tach-lamp, #f5a524))" }}
        />
        {/* The redline, ON the ring rather than beside it, which is where
            a real one is: the last segment of the scale, in red. Its
            start is set per engine at runtime. */}
        <path
          ref={redlineRef}
          d={tachArc(0.88, 1, 40)}
          fill="none" stroke="#e01b0f" strokeWidth="2.6" strokeLinecap="butt"
        />
        {/* THE LIMITER ALERT.
            A second ring, sitting on the redline arc and normally
            invisible. When the engine arrives on its stop this is what
            goes red — the whole last segment of the scale lighting up
            at once, not a needle you have to find. It is drawn after
            the redline so it covers it rather than blending with it,
            and it is deliberately fatter than the scale: on a real
            cluster the shift light is the brightest thing on the face
            and it is meant to be readable without looking at it.

            An engine the box short-shifts never lights this at all. */}
        <path
          ref={limiterRef}
          d={tachArc(0.88, 1, 40)}
          fill="none" stroke="#ff2a18" strokeWidth="4.4" strokeLinecap="butt"
          style={{ opacity: 0, filter: "drop-shadow(0 0 3px rgba(255,60,40,0.9))" }}
        />
        {/* The main-beam tell-tale: the blue lamp every cluster has, in the
            same place on the face, lit only while the beam is up. The
            symbol is the standard one — a lamp with five straight rays. */}
        <g data-tach="high-beam" ref={highBeamRef} style={{ opacity: 0 }}
           transform="translate(50 30)" fill="none" stroke="#3a8bff" strokeWidth="1.3"
           strokeLinecap="round">
          <path d="M -1.5 -4 C -6 -4 -6 4 -1.5 4 Z" fill="#3a8bff" />
          {[-3, -1.5, 0, 1.5, 3].map((y) => (
            <line key={y} x1="1" y1={y} x2="6" y2={y} />
          ))}
        </g>
        {/* Ticks and numerals, laid out at runtime because how many there
            are depends on how far this engine spins. */}
        <g data-tach="ticks" ref={ticksRef} />
        {/* The unit, where every cluster puts it: under the hub, small.
            Static — it is the one thing on the face that does not depend
            on which engine is fitted, and putting it in the group above
            meant a test reading the numerals off the dial got "x1000
            r/min" back as one of them. */}
        {/* fontSize is in the viewBox's units, not pixels: 5 in a 100-unit
            box on a dial that renders about 160 CSS px wide came out at
            8 px on a phone, which is below the size at which a condensed
            face has counters left. */}
        {/* SVG text does not inherit the page's font stack the way a div
            does: with no family of its own this fell through to the UI
            sans, so the rev counter had one typeface on its numerals and
            unit and another on every label around it. A cluster is one
            instrument and reads as one typeface. */}
        <text
          x="50" y="84.5" textAnchor="middle"
          fontFamily="var(--font-display)"
          fontSize="5.8" fontWeight="700" letterSpacing="0.6"
          // React's SVG typings have no fontVariantNumeric prop, so the
          // figures go on through style, where SVG text takes them.
          style={{ fontVariantNumeric: "tabular-nums", fontFeatureSettings: '"tnum" 1' }}
          fill="var(--tach-ink, rgba(243,220,180,0.8))"
        >
          x1000 r/min
        </text>

        {/* Shift light: the rim, not one more small thing to look at —
            but OUTSIDE the bezel and thin, so it reads as the
            instrument being lit rather than as the instrument being
            replaced by a red circle. Drawn over the bezel at full
            weight it hid the one part of the dial that says which way
            the light is coming from. */}
        <circle
          ref={ringRef}
          cx="50" cy="50" r="47.4"
          fill="none" stroke="#ff4438" strokeWidth="1.6"
          opacity="0"
          style={{ filter: "drop-shadow(0 0 5px rgba(255,68,56,0.9))" }}
        />

        <g data-tach="leds" ref={ledsRef} className="tach-leds">
          {Array.from({ length: SHIFT_LEDS }, (_, i) => {
            const deg = -32 + i * 8;
            const a = ((deg - 90) * Math.PI) / 180;
            return (
              <circle
                key={i}
                className="tach-led"
                data-c={i < 3 ? "g" : i < 6 ? "a" : "r"}
                cx={(50 + Math.cos(a) * 52.2).toFixed(2)}
                cy={(50 + Math.sin(a) * 52.2).toFixed(2)}
                r="2.1"
              />
            );
          })}
        </g>
        <SideGauge kind="fuel" d={FUEL_ARC} trackRef={fuelTrackRef} fillRef={fuelRef}
          readoutRef={fuelLabelRef} readout="— L" state="ok" />
        <SideGauge kind="nos" d={NOS_ARC} trackRef={nosTrackRef} fillRef={nosRef} wrapRef={nosArcRef}
          readoutRef={nosPctRef} readout="100%" state="charged" />

        {/* The needle. Tapered, with the counterweight tail a real one
            carries past the hub to balance it — leave that off and the
            pointer reads as an arrow drawn on the glass. */}
        <g data-tach="needle" ref={needleRef} style={{ transformOrigin: "50px 50px" }}>
          <path
            d="M 50 9 L 51.9 44 L 51.15 57.5 L 48.85 57.5 L 48.1 44 Z"
            fill="url(#tach-needle)"
          />
          {/* The hub: a machined dome, lit from the same side as the
              bezel so the whole instrument agrees about where the light
              is coming from. */}
          <circle cx="50" cy="50" r="5" fill="url(#tach-bezel)" />
          <circle cx="50" cy="50" r="3.4" fill="#0d1116" />
          <circle cx="49" cy="49" r="1.1" fill="rgba(255,255,255,0.22)" />
        </g>

        {/* Glass last, over everything, so the sheen sits on top of the
            needle the way it does on a real dial. */}
        <circle cx="50" cy="50" r="43" fill="url(#tach-glass)" style={{ pointerEvents: "none" }} />
      </svg>
      {/* The middle of the dial: what a cluster puts there. */}
      {/* The middle. Everything here has to clear the rpm labels, which
          sit on a 29.5 radius — so the speed is sized to fit inside
          that circle rather than to fill the dial. */}
      {/* Padded down: the numerals across the top of the scale sit on a
          26 radius, and a stack centred on the hub put the speed's top
          edge into the 4, 5 and 6. The hub is not the stack's centre on
          a real cluster either — the digits sit in the dish under it. */}
      <div className="absolute inset-0 flex flex-col items-center justify-center" style={{ paddingTop: "7cqw" }}>
        <span
          ref={speedRef}
          className="grn-display block italic leading-[0.78] tabular-nums text-[#e9edf1] [text-shadow:0_0_14px_rgba(56,201,238,0.25),0_3px_12px_rgba(0,0,0,0.9)]"
          style={{ fontSize: "18.5cqw" }}
        >
          0
        </span>
        <span className="grn-label text-white/74" style={{ fontSize: "4.6cqw", marginTop: "0.6cqw" }}>
          {speedUnit === "mph" ? "mph" : "km/h"}
        </span>
        <span
          className="flex items-center justify-center gap-[0.45em]"
          style={{ marginTop: "1.6cqw" }}
        >
          {/* tabular-nums, like the speed above it. Without it this was
              the worst-behaved thing on the HUD: measured, the gear's box
              changed width by 13.4 px at 25 px type as the digits went
              round, so the number jumped sideways on every shift — on a
              readout the driver checks by its position in the corner of
              their eye rather than by reading it. */}
          {/* The gear in a box of its own: the number a driver reads
              most after the speed, framed so it is found by position
              rather than hunted for among the markings. */}
          <span
            data-tach="gear"
            className="rounded-[0.18em] border border-[var(--tach-ring,rgba(214,226,240,0.16))] bg-black/55 px-[0.28em] pb-[0.04em] pt-[0.1em] shadow-[inset_0_0_0.4em_rgba(0,0,0,0.8)]"
            style={{ fontSize: "10cqw" }}
          >
            <span
              ref={gearRef}
              className="grn-display block min-w-[0.62em] text-center italic leading-none tabular-nums text-[var(--cluster-gear)] [text-shadow:0_0_11px_var(--cluster-gear-glow)]"
            >
              N
            </span>
          </span>
          <span data-tach="rpm" ref={rpmRef} className="grn-label tabular-nums text-white/85" style={{ fontSize: "4.6cqw" }}>
            0
          </span>
        </span>
      </div>
    </div>
  );
}

type Phase = "menu" | "loading" | "playing" | "champion" | "error";

/**
 * The car on the turntable, named for the footer.
 *
 * Only from the state, never from storage. The `?? loadGarage()` this
 * used to have looked like a harmless fallback and was a hydration bug:
 * the server has no localStorage so it rendered nothing, the browser
 * read the save on its very first render and put a name there, and React
 * threw a mismatch warning at every returning player. The state is
 * loaded in an effect a tick later; until then this is empty, which is
 * exactly what the server said.
 */
function carName(g: GarageState | null): string {
  if (!g) return "";
  try {
    return getCar(g.car).name;
  } catch {
    return "";
  }
}

/**
 * What the game is actually putting on the screen, right now.
 *
 * Read off the canvas, not off the setting. The setting is the request;
 * this is the answer, and the two are different often enough to matter —
 * the window is smaller than the panel unless you are in fullscreen, the
 * GL stack has a ceiling on how big a buffer it will hand out, and a
 * ratio lands on whole pixels only after a floor. A resolution setting
 * that shows you what you asked for rather than what you got is a
 * resolution setting you cannot check.
 */
function readRenderInfo(): {
  buffer: [number, number];
  css: [number, number];
  display: [number, number];
  fullscreen: boolean;
} | null {
  if (typeof document === "undefined") return null;
  const live = ([...document.querySelectorAll("canvas")] as HTMLCanvasElement[])
    .filter((c) => c.width > 0 && c.clientWidth > 0)
    // The biggest live buffer on the page is the one being looked at:
    // the race canvas while racing, the intro canvas on the menu.
    .sort((a, b) => b.width * b.height - a.width * a.height)[0];
  if (!live) return null;
  const dpr = window.devicePixelRatio || 1;
  return {
    buffer: [live.width, live.height],
    css: [live.clientWidth, live.clientHeight],
    display: [Math.round(screen.width * dpr), Math.round(screen.height * dpr)],
    fullscreen: !!document.fullscreenElement,
  };
}

/** Which stage the menu builds. "rolling" for players; a capture tool
 *  sets the key to get the turntable back. */
function attractMode(): "rolling" | "turntable" {
  try {
    return localStorage.getItem("gulf-road-nights-attract") === "turntable"
      ? "turntable"
      : "rolling";
  } catch {
    return "rolling";
  }
}

/** Rivals defeated so far, as the engine saves it. This file used to
 *  spell the storage key out for itself, which made three copies of it
 *  across the codebase; mods.ts holds it now. */
function readBeaten(): number {
  return Math.min(RIVALS.length, rivalsBeaten());
}

interface FeedMsg {
  name: string;
  text: string;
  key: number;
}

/** Draw the flag when we have artwork for it; otherwise show whatever
 *  the data carried, so a roster that grows a new nationality degrades
 *  to the old behaviour rather than to nothing. */
function Flag({ code }: { code?: string }) {
  if (code === "\u{1F1F0}\u{1F1FC}") {
    return <IconFlagKW size={13} className="inline-block align-[-0.1em]" />;
  }
  return <>{code}</>;
}

/** The two roads' colours. The same pair RoadMapView uses — a corner map
 *  and a full map that disagree about which road is which are two maps. */
const MAP_LEG_COLOR = ["#f59e0b", "#f5f5f5"];

/** The box the loop and its start and pump marks fill, in map units. Memoised
 *  per path, because the minimap asks every frame and the path never changes. */
const miniFitMemo = new WeakMap<object, { x0: number; y0: number; w: number; h: number }>();
function miniFit(
  path: Array<[number, number]>,
  marks: Array<{ x: number; y: number }>
): { x0: number; y0: number; w: number; h: number } {
  const hit = miniFitMemo.get(path);
  if (hit && hit.w > 0) return hit;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of path) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  for (const m of marks) {
    if (m.x < x0) x0 = m.x;
    if (m.y < y0) y0 = m.y;
    if (m.x > x1) x1 = m.x;
    if (m.y > y1) y1 = m.y;
  }
  if (!Number.isFinite(x0)) return { x0: 0, y0: 0, w: 1, h: 1 };
  const pad = 0.03;
  const out = { x0: x0 - pad, y0: y0 - pad, w: Math.max(1e-6, x1 - x0 + 2 * pad), h: Math.max(1e-6, y1 - y0 + 2 * pad) };
  miniFitMemo.set(path, out);
  return out;
}

/**
 * A distance on the HUD, in the unit a driver reads it in.
 *
 * Kilometres past a thousand metres. "Rival 4245 m behind" is four
 * digits that have to be counted before they mean anything; "4.2 km
 * behind" is read at a glance, which is the only way anything on this
 * screen gets read at all. Metres below that, because a hundred metres
 * is a distance you are about to cover and a tenth of a kilometre is not
 * a number anybody thinks in.
 *
 * Rounded to ten metres under the kilometre for the same reason the
 * street-sign distance already was: a units digit changing sixty times a
 * second is noise, and a number that never sits still is harder to read
 * at 200 km/h than one that steps.
 */
function metresLabel(m: number): string {
  const v = Math.max(0, Math.round(m));
  return v >= 1000 ? `${(v / 1000).toFixed(1)} km` : `${Math.round(v / 10) * 10} m`;
}

/**
 * QUICK CHAT — the half of chat this game did not have.
 *
 * The hub has carried chat since it was written and the race screen has
 * always DISPLAYED it, in the feed at the corner. There has never been a
 * way to send any, because the only sender is a text field in the lobby
 * and the one place you actually want to say something to another driver
 * is at 180 km/h alongside them, where a text field is not an input
 * method, it is a crash.
 *
 * So it is a fixed list, one keystroke each. Preset lines are also the
 * only form of chat that can be shipped in a game where strangers meet:
 * there is nothing to moderate, and nothing to translate at runtime.
 *
 * BOTH SCRIPTS, EVERY LINE. This is a Kuwaiti game with an Arabic
 * majority and an English-reading minority playing on the same road at
 * the same time, and a quick chat that picks one of them decides who the
 * other driver is. Sent as one string carrying both, because the
 * receiver's feed is one line and the hub protocol moves text rather
 * than message ids.
 *
 * The ready pair is deliberately two entries rather than one toggle.
 * "Ready?" and "Ready" are the two halves of lining a race up, they get
 * sent by different people, and asking somebody to press the same key
 * for both is how you end up answering your own question.
 */
const QUICK_CHAT: Array<{ en: string; ar: string }> = [
  { en: "Let's race", ar: "يلا نتسابق" },
  { en: "Ready?", ar: "جاهز؟" },
  { en: "Ready", ar: "جاهز" },
  { en: "Go go go", ar: "يلا يلا" },
  { en: "Nice car", ar: "سيارة حلوة" },
  { en: "Respect", ar: "كل الاحترام" },
  { en: "My bad", ar: "آسف" },
  { en: "Later", ar: "نشوفك" },
];
/** Two seconds between lines. Long enough that the wheel cannot be used
 *  as a spam button, short enough that a real exchange still works. */
const QUICK_CHAT_GAP_MS = 2000;

/**
 * The menu's staged entrance, in the order the screen is read: the
 * driver bar at 0, the title, then the rows one after another.
 *
 * Kept deliberately short. This is not a splash you see once — it is
 * the screen you come back to after every garage visit, every settings
 * change and every race, so the whole assembly finishes inside ~700 ms
 * (last row at 120 + 5 x 38, plus the 420 ms reveal itself). An
 * entrance that is a pleasure the first time is a toll the twentieth,
 * and the one thing a main menu must never do is make you wait to
 * press the button you came to press.
 *
 * Numbers live here rather than inline because three separate places
 * need to agree on them — the rows, the keyboard hint that follows the
 * last row, and the lamp strike that waits for the title.
 */
const MENU_TITLE_AT = 60;
const MENU_ROWS_AT = 120;
const MENU_ROW_STEP = 38;

export default function RaceClient() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  /** The 16:9 box the canvas is cut to while a race is on, or null when
   *  it should fill the window. */
  const [raceBox, setRaceBox] = useState<{ w: number; h: number } | null>(null);
/**
 * The box the picture is cut to while a race is on, or null to fill the
 * window.
 *
 * THE LETTERBOX TRIMS WIDTH, NEVER HEIGHT, and that is a measurement
 * rather than a preference. Cutting a window to 16:9 restores the shape
 * the game is framed and tuned at, and on anything landscape it helps:
 * the car goes from 146 px tall to 166 on a 16:9 laptop and 232 to 249
 * on an ultrawide, once the race dolly is counted.
 *
 * On a 412x915 portrait phone the same cut gives 412x232 — and the car
 * falls from 87 px tall to 53, a 38% LOSS. Height is the axis a car is
 * measured on, and you cannot make a car bigger by throwing that axis
 * away. So a window narrower than the race shape keeps every pixel it
 * has and gets its framing from the camera instead.
 */
function raceCut(): { w: number; h: number } | null {
  if (typeof window === "undefined") return null;
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w / h <= RACE_ASPECT + 1e-3) return null; // nothing to trim but height
  return letterbox(w, h);
}

  /** Edge detector: the HUD feed runs every frame and setState must not. */
  const racingRef = useRef(false);
  // The canvas's CSS box is the only thing that moved; engine.resize()
  // reads that box and rebuilds the composer, the FXAA resolution, the
  // particle scales and the camera aspect from it. useLayoutEffect so
  // the renderer is resized in the same paint the element changed in,
  // and never a frame late showing a stretched picture.
  // Only the letterbox going ON or OFF is a letterbox edge. raceBox also
  // changes when the window is resized DURING a race (the box is re-cut to
  // the new window), and that is a real change of shape — a rotated phone,
  // a dragged window — which the engine must CUT to, not ease across.
  const wasBoxedRef = useRef(false);
  useLayoutEffect(() => {
    const boxed = raceBox !== null;
    const edge = boxed !== wasBoxedRef.current;
    wasBoxedRef.current = boxed;
    // "letterbox": the engine eases the lens across this change rather
    // than snapping it — see GameEngine.resize.
    engineRef.current?.resize(edge ? "letterbox" : undefined);
  }, [raceBox]);

  useEffect(() => {
    if (!raceBox) return;
    const onResize = () => setRaceBox(raceCut());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
    // Only the fact that a box exists matters; the handler reads the
    // window fresh each time.
  }, [raceBox !== null]);
  const mapRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const mapPathRef = useRef<Array<[number, number]>>([]);
  /** The same legs and marks the full map draws. The corner map had the
   *  outline and nothing else: two roads in one colour, no start line, no
   *  pump, and a dot for a car that is pointing somewhere. */
  const mapLegsRef = useRef<Array<{ from: number; to: number }>>([]);
  const mapMarksRef = useRef<Array<{ x: number; y: number; kind: string }>>([]);
  /** The whole road, built once by the engine. Null until it starts. */
  const [roadMap, setRoadMap] = useState<RoadMap | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  // Hold the minimap to peek at the full map: it shows once the press has lasted
  // a quarter second, and hides on release. A tap never shows it, so the release
  // reaches the minimap and its click opens the full map. (Put up on press, the
  // full-screen peek took the release, and the click never fired.)
  const [mapPeek, setMapPeek] = useState(false);
  const mapPeekTimer = useRef<number | null>(null);
  const cancelMapPeek = () => {
    if (mapPeekTimer.current !== null) window.clearTimeout(mapPeekTimer.current);
    mapPeekTimer.current = null;
  };
  useEffect(() => {
    if (!mapPeek) return;
    const up = () => setMapPeek(false);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [mapPeek]);

  // The corner minimap. On a touch screen it sits under the Kuwait clock, out of the
  // control pad's way; on a keyboard it stays in the bottom-right stack.
  const minimapButton = (
            <button
              onPointerDown={() => {
                if (!roadMap) return;
                cancelMapPeek();
                mapPeekTimer.current = window.setTimeout(() => {
                  mapPeekTimer.current = null;
                  setMapPeek(true);
                }, 250);
              }}
              onPointerUp={cancelMapPeek}
              onPointerLeave={cancelMapPeek}
              onPointerCancel={cancelMapPeek}
              onClick={() => setMapOpen(true)}
              disabled={!roadMap}
              title="Open the full map"
              aria-label="Open the full map"
              className="pointer-events-auto grn-panel relative p-1 transition hover:border-white/35 disabled:opacity-60"
            >
              <canvas ref={mapRef} width={320} height={320} className="size-[116px]" />
              <span className="grn-label absolute inset-x-0 bottom-1 text-center text-2xs text-white/85">
                tap to open
              </span>
            </button>
  );
  /** The per-frame half of the map, kept on a ref rather than in state:
   *  the full map redraws at the display's rate and a setState per frame
   *  would re-render the overlay with it. */
  const hudMapRef = useRef<HudData["map"] | null>(null);

  const speedRef = useRef<HTMLSpanElement>(null);
  const gearRef = useRef<HTMLSpanElement>(null);
  // The rev counter's moving parts. Refs rather than state: this is
  // sixty updates a second and React has no business in that loop.
  const needleRef = useRef<SVGGElement>(null);
  const shiftRingRef = useRef<SVGCircleElement>(null);
  const sweepRef = useRef<SVGPathElement>(null);
  const ledsRef = useRef<SVGGElement>(null);
  const ledsLit = useRef(-1);
  const ticksRef = useRef<SVGGElement>(null);
  const redlineRef = useRef<SVGPathElement>(null);
  const limiterRef = useRef<SVGPathElement>(null);
  const highBeamRef = useRef<SVGGElement>(null);
  /** The limiter's own state, so the vibration fires on ARRIVAL rather
   *  than on every frame the needle stays there. A pad asked to rumble
   *  sixty times a second stops rumbling. */
  const onLimiter = useRef(false);
  /** Last time the high-rev rumble was re-armed — see the note there. */
  const lastBite = useRef(0);
  /** The quick chat wheel, and the clock that rate-limits it. */
  const [quickChat, setQuickChat] = useState(false);
  const lastChatAt = useRef(0);
  const sendQuickChat = useCallback((i: number) => {
    const line = QUICK_CHAT[i];
    if (!line) return;
    setQuickChat(false);
    const now = performance.now();
    if (now - lastChatAt.current < QUICK_CHAT_GAP_MS) return;
    // No hub, no chat. Said out loud in the wheel itself rather than
    // swallowed here — a button that silently does nothing offline is
    // worse than one that is not offered.
    if (!hubRef.current) return;
    lastChatAt.current = now;
    hubRef.current.sendChat(`${line.ar} · ${line.en}`);
  }, []);
  const rpmTextRef = useRef<HTMLSpanElement>(null);
  /** The redline the ticks were last laid out for — an engine swap in
   *  the garage changes the dial, and nothing else does. */
  const dialFor = useRef(0);
  const areaRef = useRef<HTMLDivElement>(null);
  const roadRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLDivElement>(null);
  const rivalInfoRef = useRef<HTMLDivElement>(null);
  const battleRef = useRef<HTMLDivElement>(null);
  const playerBarRef = useRef<HTMLDivElement>(null);
  const rivalBarRef = useRef<HTMLDivElement>(null);
  const battleNameRef = useRef<HTMLDivElement>(null);
  const raceLeftRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const clockRef = useRef<HTMLDivElement>(null);
  const gameHourRef = useRef<SVGGElement>(null);
  const gameMinRef = useRef<SVGGElement>(null);
  const gameWindowRef = useRef<SVGPathElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);
  /** The title block: the strapline is tracked to the wordmark's width
   *  at render time — see the effect by lockStrapline(). */
  const wordmarkRef = useRef<HTMLHeadingElement>(null);
  const straplineRef = useRef<HTMLDivElement>(null);

  const [phase, setPhase] = useState<Phase>("menu");

  /* THE STRAPLINE IS MEASURED AGAINST THE TITLE, NOT GUESSED.
   *
   * The press lockup's whole premise is that the parts of the mark are
   * set to ONE width, so the block reads as a designed object rather
   * than as lines that happen to be stacked. In the game the strapline
   * carried a hand-typed tracking-[0.45em] and came out whatever width
   * that happened to be — usually short of the title, which is the one
   * proportion that makes a lockup look unresolved.
   *
   * Solved rather than nudged, for the reason press/logo/lockup.html
   * gives at length: width is linear in tracking, so two measurements
   * give the slope and the answer is arithmetic. A number tuned by eye
   * here would be tuned for one font at one viewport and would rot the
   * moment the clamp() on the wordmark moved it — which it does, at
   * every breakpoint.
   *
   * text-indent carries the same value so the trailing gap after the
   * last letter does not push the centred line off-centre.
   */
  useEffect(() => {
    if (phase !== "menu") return;
    const lock = () => {
      const wm = wordmarkRef.current;
      const sl = straplineRef.current;
      if (!wm || !sl) return;
      const target = wm.getBoundingClientRect().width;
      if (!(target > 1)) return;
      const at = (t: number) => {
        sl.style.letterSpacing = `${t}em`;
        return sl.getBoundingClientRect().width;
      };
      // The strapline is a block-level div: measured as-is it reports the
      // width of the centred ROW, not of the words, and the slope comes
      // out zero. The lockup learned this the expensive way — it applied
      // no tracking at all and looked tidy while doing it.
      const prevDisplay = sl.style.display;
      sl.style.display = "inline-block";
      const w0 = at(0);
      const perEm = (at(0.2) - w0) / 0.2;
      if (perEm > 1) {
        const t = Math.max(0, (target - w0) / perEm);
        sl.style.letterSpacing = `${t.toFixed(4)}em`;
        sl.style.textIndent = `${t.toFixed(4)}em`;
      } else {
        // Not measurable as a word — put back what the stylesheet asked
        // for rather than silently setting none.
        sl.style.letterSpacing = "";
        sl.style.textIndent = "";
      }
      sl.style.display = prevDisplay;
    };
    // After the faces land: measuring at mount measures the fallback,
    // and the fallback is a different width.
    let ro: ResizeObserver | null = null;
    document.fonts.ready.then(() => {
      lock();
      // The wordmark is clamp()-sized, so its width changes with the
      // viewport and the lock has to be re-solved when it does.
      if (wordmarkRef.current) {
        ro = new ResizeObserver(lock);
        ro.observe(wordmarkRef.current);
      }
    });
    return () => ro?.disconnect();
  }, [phase]);

  // HUD scale rides the viewport: authored against a ~1500x850 layout,
  // it enlarges on 1080p/4K screens instead of shrinking into the corner
  // of a big panel, and gives back a little on small windows. CSS zoom
  // (not transform) so corner-anchored absolutes keep their anchors.
  const [hudZoom, setHudZoom] = useState(1);
  /** How far in from each edge the HUD anchors — see aspect.ts. Zero on
   *  anything 21:9 or narrower, which is every screen but a few. */
  const [hudInsetX, setHudInsetX] = useState(0);
  const [isFs, setIsFs] = useState(false);
  /** The buffer the game is drawing into, as read off the canvas. */
  const [renderInfo, setRenderInfo] = useState<ReturnType<typeof readRenderInfo>>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const compute = () => {
      const z = Math.min(
        2.5,
        Math.max(0.8, Math.min(window.innerWidth / 1500, window.innerHeight / 850))
      );
      setHudZoom(z);
      // Divided by the zoom, because this lands inside a subtree that
      // CSS `zoom` has already scaled — an inset in raw viewport pixels
      // would be multiplied by it and overshoot.
      setHudInsetX(hudInset(window.innerWidth, window.innerHeight) / z);
    };
    compute();
    setRenderInfo(readRenderInfo());
    const onResize = () => {
      compute();
      // A beat behind the layout: the renderer resizes on its own
      // listener, and reading the canvas in the same tick reads the
      // buffer it is about to replace.
      setTimeout(() => setRenderInfo(readRenderInfo()), 60);
    };
    window.addEventListener("resize", onResize);
    const onFs = () => {
      setIsFs(!!document.fullscreenElement);
      setRenderInfo(readRenderInfo());
    };
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      window.removeEventListener("resize", onResize);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, []);
  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void rootRef.current?.requestFullscreen?.();
  }, []);
  const [message, setMessage] = useState<{ title: string; sub?: string } | null>(null);

  // Tell the player once when nothing is being saved.
  //
  // Every save in this game is wrapped in a try/catch, which is correct —
  // localStorage genuinely throws in a private window, in a locked-down
  // browser and on a full quota, and a throwing save must not take the
  // race down with it. What was missing is that the catch was the end of
  // it: the garage kept writing, every write kept failing, and the player
  // kept earning KD and buying parts with nothing anywhere saying so.
  // They found out on the next reload, an hour later.
  //
  // This cannot fix the storage. It can make sure the player is told
  // before they spend an evening on progress that is not being kept.
  useEffect(() => {
    const say = (h: StorageHealth) =>
      setMessage(
        h === "full"
          ? {
              title: "STORAGE FULL",
              sub: "Progress is not being saved. Free up browser storage and reload.",
            }
          : {
              title: "PROGRESS IS NOT BEING SAVED",
              sub: "This browser is blocking storage — private browsing, or site data turned off.",
            }
      );
    // Probed up front rather than waiting for the first failed save: a
    // player deserves to know before the first race, not after it.
    const health = storageHealth();
    if (health !== "ok") say(health);
    return onStorageTrouble(say);
  }, []);
  const [vsRival, setVsRival] = useState<RivalDef | null>(null);
  const [challenge, setChallenge] = useState<{
    player: DriverCard;
    rival: DriverCard;
    maxWager: number;
    /** The length this rival calls you out at — marked "theirs" on the
     *  chooser, and what the card opens on. */
    rivalDistance: string;
    /** null while the player is still choosing car + stake */
    answer: { accepted: boolean; reason: string } | null;
    sent: boolean;
  } | null>(null);
  const [wager, setWager] = useState(0);
  const [raceCar, setRaceCar] = useState<string>("wain-special");
  const challengeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [garageOpen, setGarageOpen] = useState(false);
  const garageWasOpen = useRef(false);
  // The painter's picker. Opened by a key or the pad once the car has
  // stopped in the bay — never by arriving; see updatePainter.
  const [painterOpen, setPainterOpen] = useState(false);
  const [canPaint, setCanPaint] = useState(false);
  const canPaintRef = useRef(false);
  const painterOpenedWith = useRef<{ paint?: string; finish?: string } | null>(null);
  const [garage, setGarage] = useState<GarageState | null>(null);
  const [isTouch, setIsTouch] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settings, setSettings] = useState<Settings | null>(null);
  // The HUD speed's unit, for onHud: a ref, because that callback runs
  // every frame and is not rebuilt when the settings change.
  const speedUnitRef = useRef<SpeedUnit>("kmh");
  useEffect(() => {
    if (settings) speedUnitRef.current = settings.speedUnit;
  }, [settings]);
  const [result, setResult] = useState<RaceResult | null>(null);
  const [cine, setCine] = useState<{ card: DriverCard; you?: DriverCard; stake: number } | null>(null);
  /** The film overlay's root, so the cards can be staged per frame
   *  from onHud by class rather than by a re-render. */
  const cineRootRef = useRef<HTMLButtonElement>(null);
  const [pauseOpen, setPauseOpen] = useState(false);
  const driftRef = useRef<HTMLDivElement>(null);
  const driftTextRef = useRef<HTMLSpanElement>(null);
  const driftBarRef = useRef<HTMLElement>(null);
  const pipsRef = useRef<HTMLSpanElement>(null);
  const brakeRef = useRef<HTMLDivElement>(null);
  const [onboarding, setOnboarding] = useState(false);
  const [coach, setCoach] = useState<CoachState | null>(null);
  /** Somebody is close enough to read, and the card if it is open. */
  const [canSizeUp, setCanSizeUp] = useState(false);
  const sizeUpRef = useRef(false);
  const [dossier, setDossier] = useState<import("@/game/engine").RivalDossier | null>(null);
  const coachRef = useRef<CoachState | null>(null);
  const [career, setCareer] = useState<Profile | null>(null);
  const [beaten, setBeaten] = useState(0);
  const [creditsOpen, setCreditsOpen] = useState(false);
  // Main menu: which item the keyboard is on, and the turntable behind it
  const [menuSel, setMenuSel] = useState(0);
  const attractRef = useRef<HTMLCanvasElement>(null);
  // The rolling-car scene behind the menu is off for players (the menu is a
  // plain dark screen). Capture tools and tests that need it switch it on
  // with the gulf-road-nights-attract setting ("rolling" or "turntable").
  const [menuScene, setMenuScene] = useState(false);
  useEffect(() => {
    try {
      setMenuScene(!!localStorage.getItem("gulf-road-nights-attract"));
    } catch {
      // storage blocked: the plain menu
    }
  }, []);
  const attractScene = useRef<import("@/game/attract").AttractHandle | null>(null);
  /** The menu's own score, alive between the first gesture on the menu
   *  and the race taking over. Only what the menu needs of it. */
  const menuMusicRef = useRef<{ setVolume(v: number): void; dispose(): void } | null>(null);
  const msgTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const vsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const boostWrapRef = useRef<HTMLDivElement>(null);
  const boostRef = useRef<HTMLDivElement>(null);
  const towWrapRef = useRef<HTMLDivElement>(null);
  const towRef = useRef<HTMLDivElement>(null);
  const nosArcRef = useRef<SVGGElement>(null);
  const nosRef = useRef<SVGPathElement>(null);
  const nosTrackRef = useRef<SVGGElement>(null);
  const nosPctRef = useRef<SVGTextElement>(null);
  const fuelTrackRef = useRef<SVGGElement>(null);
  const fuelRef = useRef<SVGPathElement>(null);
  const meterPanelRef = useRef<HTMLDivElement>(null);
  const fuelLabelRef = useRef<SVGTextElement>(null);
  const pumpRef = useRef<HTMLDivElement>(null);
  // The online run strip. Driven off the frame like the rest of the HUD
  // — through refs rather than state, because a progress bar that moves
  // every frame must not re-render the page every frame.
  const runBoxRef = useRef<HTMLDivElement>(null);
  const runNameRef = useRef<HTMLDivElement>(null);
  const runHintRef = useRef<HTMLDivElement>(null);
  const runLabelRef = useRef<HTMLSpanElement>(null);
  const runBarRef = useRef<HTMLDivElement>(null);

  // The data center: a guest account, then the server's save over the local
  // one (see cloud.ts). A no-op when no API is configured.
  useEffect(() => {
    startCloud();
    const onSynced = (e: Event) => {
      setGarage(loadGarage());
      setSettings(loadSettings());
      if ((e as CustomEvent<{ structural?: boolean }>).detail?.structural) {
        (engineRef.current as unknown as { applyGarage?: () => void } | null)?.applyGarage?.();
      }
    };
    window.addEventListener("grn:cloud-synced", onSynced);
    return () => window.removeEventListener("grn:cloud-synced", onSynced);
  }, []);

  useEffect(() => {
    setGarage(loadGarage()); // client-only: reads localStorage
    // Phones and tablets get on-screen controls; desktop stays keyboard
    setIsTouch(navigator.maxTouchPoints > 0 || matchMedia("(pointer: coarse)").matches);
    const st = loadSettings();
    applySettings(st);
    setSettings(st);
    setSfxVolume(st.sfxVolume);
    // The engine may not exist yet on first mount; the boot path applies
    // the defaults and this catches a save that differs from them.
    engineRef.current?.setAudioLevels(st.musicVolume, st.sfxVolume);
    preloadSfx();
    // First-time players get the five-card primer before the menu.
    if (!hasOnboarded()) setOnboarding(true);
    setCareer(loadProfileStats());
    setBeaten(readBeaten());
  }, []);

  const updateSetting = useCallback(<K extends keyof Settings>(k: K, v: Settings[K]) => {
    setSettings((prev) => {
      const next = { ...(prev ?? loadSettings()), [k]: v };
      saveSettings(next);
      haptic(HAPTIC.tap, next.haptics);
      // Both sliders, and both were inert: "Music" was read by nothing at
      // all, and "Effects" only ever reached the interface-sound layer —
      // never the engine, the tyres, the impacts or the stings.
      if (k === "sfxVolume") setSfxVolume(next.sfxVolume);
      if (k === "sfxVolume" || k === "musicVolume") {
        engineRef.current?.setAudioLevels(next.musicVolume, next.sfxVolume);
        menuMusicRef.current?.setVolume(next.musicVolume);
      }
      if (k === "quality") engineRef.current?.applyQualityTier(next.quality);
      if (k === "cameraView") engineRef.current?.setView(next.cameraView);
      if (k === "resolution") {
        engineRef.current?.setResolution(next.resolution);
        // The menu reads the ladder on resize rather than at build time,
        // so this is all it takes to keep the intro behind the settings
        // screen at the same resolution as the race in front of it.
        attractScene.current?.resize();
        setRenderInfo(readRenderInfo());
      }
      if (k === "sky") engineRef.current?.setSky(next.sky);
      if (k === "weather") engineRef.current?.setWeather(next.weather);
      if (k === "frameCap") engineRef.current?.setFrameCap(next.frameCap);
      if (k === "exposure" || k === "autoExposure")
        engineRef.current?.setExposure(next.exposure, next.autoExposure);
      if (k === "brightness") engineRef.current?.setBrightness(next.brightness);
      if (k === "contrast") engineRef.current?.setContrast(next.contrast);
      if (k === "highlights") engineRef.current?.setHighlights(next.highlights);
      if (k === "saturation") engineRef.current?.setSaturation(next.saturation);
      playSfx("ui-tap", 0.6);
      return next;
    });
  }, []);

  // The showroom's rules, where the showroom is. The engine publishes
  // its own internals for the same reason: a greyed-out button is what
  // the player sees, and this is what actually decides — a test that can
  // only read the button cannot tell the difference between a rule and a
  // disabled attribute.
  useEffect(() => {
    const w = window as unknown as {
      __grnShowroom?: {
        lockedBy(id: string): number;
        beaten(): number;
        car(id: string): CarModel;
        ids(): string[];
        crestUrl(logo: TeamLogo, size: number, tag: string): string;
        crews(): Array<{
          crew: string; area: string; driver: string; arabicName: string;
          crest: TeamLogo | null; tag: string;
        }>;
        tuneFor(id: string): TuneEffects;
        doorNumber(id: string): number;
      };
    };
    w.__grnShowroom = {
      lockedBy: (id: string) => lockedBy(getCar(id)),
      doorNumber: (id: string) => doorNumberFor(id),
      beaten: rivalsBeaten,
      // The record itself, so a test can build the car the game would
      // build rather than a hand-written set of colours that happens to
      // resemble it. A test that types the paint in is a test that
      // passes when the showroom's paint changes.
      car: getCar,
      ids: () => CARS.map((c) => c.id),
      /**
       * What this car drives like AS THE SHOWROOM SELLS IT: its factory
       * build fitted, nothing bought, no other car's parts left on it.
       *
       * A hook rather than something a test assembles, because a tune is
       * the car times its engine times eleven parts, and a test that
       * builds one by hand is testing its own arithmetic. It is also the
       * only honest way to compare seventeen cars to each other — run
       * them off one save and the fourth car is carrying the third's
       * turbo.
       */
      /**
       * A crew's emblem, drawn by the game's own routine.
       *
       * Here for the same reason tuneFor is: a tool that wants a picture
       * of a crest should get the one the game draws, not its own
       * reimplementation of shapePath and the tag stamp. tools/shots/
       * crests.mjs renders the roster sheet through this, so the sheet
       * cannot drift from what a player sees on the challenge card.
       */
      crestUrl: (logo: TeamLogo, size: number, tag: string) =>
        teamLogoDataUrl(logo, size, tag),
      crews: () =>
        RIVALS.map((r) => ({
          crew: r.crew,
          area: r.area,
          driver: r.name,
          arabicName: r.arabicName,
          crest: r.crest ?? null,
          tag: r.crest ? crewInitials(r.crew) : "",
        })),
      tuneFor: (id: string) => {
        const g: GarageState = {
          kd: 0,
          cars: [id],
          car: id,
          builds: {},
        };
        editBuild(g, id);
        return computeEffects(g);
      },
    };
    return () => {
      delete w.__grnShowroom;
    };
  }, []);

  const buyOrDrive = useCallback((carId: string) => {
    const g = loadGarage();
    const car = getCar(carId);
    if (!g.cars.includes(carId)) {
      // Money is not the only gate any more. The showroom greys the
      // locked car out, but the button is not the rule — this is. Both
      // keys are asked at once: legends beaten, and the car that has to
      // be in the driveway before this one is offered at all.
      if (!forSale(car, g.cars)) return;
      // Switched off in the admin panel: not for sale right now.
      if (getCloudState().unavailable.includes(carId)) return;
      if (g.kd < car.price) return;
      g.kd -= car.price;
      g.cars.push(carId);
      // Write the build the car is delivered with into the save, rather
      // than leaving it to be reconstructed on every read. It matters
      // for exactly one machine — the GTR arrives with twelve parts
      // fitted — and a save that does not record what was handed over
      // is a save that cannot be looked at to find out.
      editBuild(g, carId);
    }
    g.car = carId; // buying it also puts you behind the wheel
    saveGarage(g);
    setGarage(g);
  }, []);

  // The other half of the dealership. The rules live in sellCar — the
  // last car cannot go, the seat moves if it was under you — so this is
  // only plumbing: mutate, save, re-render.
  const onSellCar = useCallback((carId: string) => {
    const g = loadGarage();
    const r = sellCar(g, carId);
    if (!r.ok) return;
    saveGarage(g);
    setGarage(g);
  }, []);

  // Parts are bought for the car on the ramp, not for the player.
  const buyOrEquip = useCallback((p: Part, carId?: string) => {
    const g = loadGarage();
    const build = editBuild(g, carId ?? g.car);
    const owned = build.owned.includes(p.id);
    const exclusive = EXCLUSIVE_CATS.has(p.cat);
    if (!owned) {
      if (g.kd < p.price) return;
      g.kd -= p.price;
      build.owned.push(p.id);
      if (exclusive) build.equipped[p.cat as keyof CarBuild["equipped"]] = p.id;
    } else if (exclusive) {
      const key = p.cat as keyof CarBuild["equipped"];
      // Tap the equipped part again to run stock in that slot
      if (build.equipped[key] === p.id) delete build.equipped[key];
      else build.equipped[key] = p.id;
    }
    saveGarage(g);
    setGarage(g);
  }, []);

  /** Fit or take off a part already owned, for the car on the ramp.
   *  The garage's explicit Equip / Remove buttons; never spends. */
  const fitOwned = useCallback((p: Part, carId: string, on: boolean) => {
    const g = loadGarage();
    if (!fitPart(editBuild(g, carId), p, on)) return;
    saveGarage(g);
    setGarage(g);
  }, []);

  /** Window tint for one car. Free, so it skips the price check
   *  entirely — and clamped on the way in, because a slider is a UI and
   *  a save is forever. */
  const setTint = useCallback((carId: string, pct: number) => {
    const g = loadGarage();
    editBuild(g, carId).tint = clampTint(pct);
    saveGarage(g);
    setGarage(g);
  }, []);

  // Online cruise
  const hubRef = useRef<HubClient | null>(null);
  const sendTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const feedKey = useRef(0);
  const [onlineCount, setOnlineCount] = useState<number | null>(null);
  const [feed, setFeed] = useState<FeedMsg[]>([]);
  // PvP
  const [invite, setInvite] = useState<DuelInvite | null>(null);
  // Dev handle, same contract as __grnAttract: the challenge dialog only
  // appears when another driver calls you, so a render of it needs a way to
  // raise one without a second player on the hub. Removed on unmount.
  useEffect(() => {
    const w = window as unknown as { __grnInvite?: (inv: DuelInvite | null) => void };
    w.__grnInvite = (inv) => setInvite(inv);
    return () => {
      delete w.__grnInvite;
    };
  }, []);
  const [duelResult, setDuelResult] = useState<{ won: boolean; reason: string; wager: number } | null>(null);
  /** The length of the race being set up. Opens on the rival's own — see
   *  RivalDef.distance — and the player is free to change it. */
  const [raceDistance, setRaceDistance] = useState("standard");
  /** The menu's Kuwait clock. Null until the client has one: this
   *  component server-renders, and a Date read during render would
   *  hydrate to a different minute than it printed. */
  const [kwNow, setKwNow] = useState<Date | null>(null);
  /** Runs finished, out of QUESTS.length — read from the save on the
   *  menu, so the night's progress is visible before you drive. */
  const [runsDone, setRunsDone] = useState<number | null>(null);
  /** Who is out there right now, off the hub's REST status. Null means
   *  unknown — hub down or unreachable — and unknown renders as
   *  nothing, not as zero: "0 online" is a claim, silence is not. */
  const [onlineNow, setOnlineNow] = useState<number | null>(null);
  const [nearby, setNearby] = useState<{ id: number; name: string; dist: number } | null>(null);
  const nearbyRef = useRef<{ id: number; name: string; dist: number } | null>(null);
  const duelRef = useRef(false);
  const resultTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const drawMap = useCallback((d: HudData) => {
    const canvas = mapRef.current;
    if (!canvas || !d.map) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    // The route is drawn INSIDE the panel, not across it.
    //
    // It used to be laid straight onto 0..1 of the buffer, so the loop
    // ran off all four edges and the caption underneath it crossed the
    // road at the bottom of the box — the line and the words fighting
    // over the same pixels, which is the whole reason the map read as
    // unfinished. Reserving a margin, and more of it at the foot where
    // the caption sits, costs a few per cent of the route and buys a
    // gadget that looks made rather than dumped.
    const PAD = 0.1;
    const FOOT = 0.2; // room for "tap to open"
    // The loop is fitted into the panel by its own bounds and ONE scale on both
    // axes. Mapping the unit square onto a box that is not square squashed the
    // road: the loop read as an oval where it is a round lap.
    const fit = miniFit(mapPathRef.current, mapMarksRef.current);
    const left = PAD * w;
    const right = (1 - PAD) * w;
    const top = PAD * h;
    const bottom = (1 - FOOT) * h - 0.02 * h;
    const sc = Math.min((right - left) / fit.w, (bottom - top) / fit.h);
    const ox = left + (right - left - fit.w * sc) / 2 - fit.x0 * sc;
    const oy = top + (bottom - top - fit.h * sc) / 2 - fit.y0 * sc;
    const X = (x: number) => ox + x * sc;
    const Y = (y: number) => oy + y * sc;
    // The same two roads, in the same two colours the full map uses.
    //
    // This drew one closed stroke in one colour, which is the shape of
    // the lap and nothing else about it. The corniche and the ring are
    // different roads with different names on the signs, and the corner
    // map is the one a driver actually looks at — telling them apart at
    // a glance is the single most useful thing a map of a two-road lap
    // can do, and the full map has been doing it while the minimap next
    // to it said the road was one thing.
    //
    // A road, not a wire: a dark casing with a lit core on top of it is
    // how every map in the world draws one, and it is what stops the
    // line disappearing wherever the panel behind it happens to be pale.
    // Marks scale with the buffer, which is outsized vs the CSS box —
    // hardcoded pixel widths would come out hairline-thin.
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    const legs = mapLegsRef.current.length
      ? mapLegsRef.current
      : [{ from: 0, to: mapPathRef.current.length - 1 }];
    const legStroke = (from: number, to: number) => {
      ctx.beginPath();
      for (let k = from; k <= to && k < mapPathRef.current.length; k++) {
        const [x, y] = mapPathRef.current[k];
        if (k === from) ctx.moveTo(X(x), Y(y));
        else ctx.lineTo(X(x), Y(y));
      }
    };
    for (let i = 0; i < legs.length; i++) {
      legStroke(legs[i].from, legs[i].to);
      ctx.strokeStyle = "rgba(0,0,0,0.55)";
      ctx.lineWidth = w / 34;
      ctx.stroke();
    }
    for (let i = 0; i < legs.length; i++) {
      legStroke(legs[i].from, legs[i].to);
      ctx.strokeStyle = MAP_LEG_COLOR[i % MAP_LEG_COLOR.length];
      ctx.lineWidth = w / 75;
      ctx.stroke();
    }

    // Markers get a casing too, for the same reason: a bare dot on a
    // pale stretch of route is a dot you have to hunt for.
    const mark = (x: number, y: number, fill: string, r: number) => {
      ctx.beginPath();
      ctx.arc(X(x), Y(y), r * w, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = w / 90;
      ctx.strokeStyle = "rgba(6,7,9,0.9)";
      ctx.stroke();
    };
    // The start line and every pump, which the tank makes the one piece
    // of routing this game needs.
    for (const mk of mapMarksRef.current) {
      mark(mk.x, mk.y, mk.kind === "station" ? "#f59e0b" : "#f5f5f5", 0.02);
    }
    if (d.map.rx >= 0) mark(d.map.rx, d.map.ry, "#ef4444", 0.028);
    // You: an arrow, pointing the way the car is pointing.
    //
    // The engine has computed `facing` in map space every frame since
    // the map was written and nothing drew it. A dot on a loop cannot
    // tell you which way round you are going, which is the first
    // question anybody asks of a map of a circuit — and the projection
    // is a rigid scale, so the road's tangent IS the map's tangent and
    // the arrow needs no correction.
    {
      const cx = X(d.map.px);
      const cy = Y(d.map.py);
      const r = w * 0.05;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(d.map.facing);
      ctx.beginPath();
      ctx.moveTo(r, 0);
      ctx.lineTo(-r * 0.62, r * 0.6);
      ctx.lineTo(-r * 0.3, 0);
      ctx.lineTo(-r * 0.62, -r * 0.6);
      ctx.closePath();
      ctx.fillStyle = "#eaf6ff";
      ctx.fill();
      ctx.lineWidth = w / 90;
      ctx.strokeStyle = "rgba(6,7,9,0.9)";
      ctx.stroke();
      ctx.restore();
    }
  }, []);

  const onHud = useCallback(
    (d: HudData) => {
      hudMapRef.current = d.map;
      // The film's cards come up with their shots — see cineStage in
      // engine.ts. Classes, touched only on a change: this runs every frame.
      if (cineRootRef.current) {
        const cl = cineRootRef.current.classList;
        for (const [n, name] of [[1, "cine-show-rival"], [2, "cine-show-you"], [3, "cine-show-vs"]] as const) {
          const on = d.cineStage >= n;
          if (cl.contains(name) !== on) cl.toggle(name, on);
        }
      }
      if (speedRef.current)
        speedRef.current.textContent = String(
          Math.round(d.speedKmh * (speedUnitRef.current === "mph" ? MPH_PER_KMH : 1))
        );
      // The rev counter, off the engine's own needle rather than worked
      // back out of the speed: at a standing launch the gearbox function
      // says zero while the engine is at its torque peak.
      const t = d.tach;
      if (gearRef.current) gearRef.current.textContent = t.gear === 0 ? "N" : String(t.gear);
      if (rpmTextRef.current)
        rpmTextRef.current.textContent = `${(t.rpm / 1000).toFixed(1)}k`;
      if (needleRef.current)
        needleRef.current.style.transform = `rotate(${tachAngle(t.frac).toFixed(2)}deg)`;
      if (sweepRef.current)
        sweepRef.current.style.strokeDashoffset = (1 - Math.min(1, Math.max(0, t.frac))).toFixed(4);
      if (shiftRingRef.current)
        shiftRingRef.current.style.opacity = t.shift ? "0.9" : "0";
      // The strip, touched only when the count of lit lamps changes.
      if (ledsRef.current) {
        const n = shiftLedsLit(t.frac);
        if (n !== ledsLit.current) {
          ledsLit.current = n;
          ledsRef.current.childNodes.forEach((c, i) =>
            (c as SVGCircleElement).classList.toggle("on", i < n)
          );
        }
        const flash = t.limiter > 0.05;
        if (ledsRef.current.classList.contains("flash") !== flash)
          ledsRef.current.classList.toggle("flash", flash);
      }
      // The alert reads the limiter's own ramp rather than a threshold
      // of its own: brushing the stop is a flicker, sitting on it is
      // solid red, and the two are the same number the physics is
      // using to cut the torque.
      if (limiterRef.current)
        limiterRef.current.style.opacity = t.limiter > 0.02 ? String(0.35 + t.limiter * 0.65) : "0";
      if (highBeamRef.current) highBeamRef.current.style.opacity = d.highBeam ? "1" : "0";
      // And it is something you feel. On the edge only — see onLimiter.
      const lim = t.limiter > 0.05;
      if (lim && !onLimiter.current) rumblePad(90, 0.55 + t.limiter * 0.45, 0.9);
      onLimiter.current = lim;
      /* THE TOP OF THE BAND, IN THE HANDS.
       *
       * The pad only ever moved when the needle ARRIVED on the limiter —
       * one pulse, on the edge, at the one place a driver is trying not
       * to be. Everything below it, including the whole stretch where a
       * high-revving car is actually driven, felt identical to cruising.
       *
       * t.bite is the same ramp the camera buzz uses, so the hands and
       * the picture are telling the driver the same thing. It is a dull,
       * low-sharpness rumble rather than a click: this is an engine
       * working, not an impact.
       *
       * Re-armed on a timer rather than every frame. The Gamepad
       * vibration API restarts the effect on each call, so driving it at
       * sixty hertz produces a continuous retrigger that reads as
       * silence on some pads and as a rattle on others. One pulse a
       * little shorter than its own interval overlaps into a steady hum.
       */
      const now = performance.now();
      if (t.bite > 0.06 && !lim && now - lastBite.current > 110) {
        lastBite.current = now;
        rumblePad(150, 0.12 + t.bite * 0.4, 0.15);
      }
      // Lay the dial out once per engine. The scale is the engine's own,
      // so a swap in the garage rebuilds it and nothing else does.
      if (ticksRef.current && dialFor.current !== t.redline) {
        dialFor.current = t.redline;
        const svgns = "http://www.w3.org/2000/svg";
        const g2 = ticksRef.current;
        while (g2.firstChild) g2.removeChild(g2.firstChild);
        /* THE RACE CLUSTER.
         *
         * A road dial marks the LAST of its scale in red, and that mark
         * means "not past here". The Saqr is geared to sit on its
         * limiter in every gear — shiftAt 1.0, peak power at 0.94 of the
         * band — so the top of its dial is where the engine is being
         * used correctly, and marking it as the forbidden part says the
         * opposite of what is true. The whole face goes red instead: the
         * scale, the ticks, the numerals and the lamp behind them.
         *
         * The lamp matters as much as the paint. Leaving the sodium
         * backlight under a red face gives an orange face, because an
         * instrument lit from behind is lit in one colour — so the race
         * cluster changes the bulb rather than painting over the glass.
         */
        const race = t.redCluster;
        // Set on the cluster's root, not the SVG, so the HTML in the
        // middle of the dial (the gear box's frame) reads the same lamp.
        // A road dial takes the player's theme (globals.css, the
        // --cluster-* tokens) as live variables, so a theme change needs
        // nothing re-laid; a race cluster keeps its red whatever the
        // theme, because on the Saqr that red face means something.
        const dial = ticksRef.current.ownerSVGElement?.parentElement;
        if (dial) {
          dial.style.setProperty("--tach-lamp", race ? "#ff2a18" : "var(--cluster-lamp)");
          dial.style.setProperty(
            "--tach-ring",
            race ? "rgba(255,86,70,0.30)" : "var(--cluster-ring)"
          );
          dial.style.setProperty(
            "--tach-ink",
            race ? "rgba(255,176,168,0.85)" : "var(--cluster-ink)"
          );
          dial.style.setProperty(
            "--tach-numeral",
            race ? "#ff9086" : "var(--cluster-numeral)"
          );
        }
        // On a race cluster the red arc IS the scale, so it starts at
        // the bottom of the sweep rather than at 89.5% of it.
        const redFrom = race
          ? 0
          : (t.redline * 0.895 - t.idle) / (t.redline - t.idle);
        // And every tick is a red tick: REDLINE below is the rpm at
        // which the markings turn, so putting it at idle turns all of
        // them without a second branch at each drawing site.
        const REDLINE = race ? t.idle : t.redline * 0.895;
        const redArc = tachArc(Math.max(0, redFrom), 1, 40);
        if (redlineRef.current) {
          redlineRef.current.setAttribute("d", redArc);
          // Deeper on a race face: this arc is now the whole scale
          // rather than a warning at the end of it, and at the road
          // dial's brightness a full ring of #e01b0f glares enough to
          // cost the needle its contrast against it.
          redlineRef.current.setAttribute("stroke", race ? "#b81208" : "#e01b0f");
        }
        // The alert sits exactly on the redline, so it has to be laid
        // out with it — an engine swap moves both or the flash lands
        // somewhere the red arc is not.
        if (limiterRef.current) {
          // The alert always sits on the last segment, even when the red
          // arc under it has grown to the whole scale. A shift light
          // that lights the entire face has nothing to say — on a race
          // cluster the face is already red, so the flash has to be the
          // part that CHANGES, and it changes where the limiter is.
          limiterRef.current.setAttribute(
            "d",
            race
              ? tachArc(Math.max(0, (t.redline * 0.895 - t.idle) / (t.redline - t.idle)), 1, 40)
              : redArc
          );
          // Hotter than the face it lands on, or it disappears into it.
          limiterRef.current.setAttribute("stroke", race ? "#ffd7cf" : "#ff2a18");
        }
        const line = (from: number, to: number, f: number, w: string, c: string) => {
          const [x0, y0] = tachPoint(f, from);
          const [x1, y1] = tachPoint(f, to);
          const el = document.createElementNS(svgns, "line");
          el.setAttribute("x1", x0.toFixed(2));
          el.setAttribute("y1", y0.toFixed(2));
          el.setAttribute("x2", x1.toFixed(2));
          el.setAttribute("y2", y1.toFixed(2));
          el.setAttribute("stroke", c);
          el.setAttribute("stroke-width", w);
          el.setAttribute("stroke-linecap", "butt");
          g2.appendChild(el);
        };
        // Minor ticks every 250 rpm.
        //
        // The single biggest thing that was missing. A dial with only
        // the thousands on it is a diagram of an instrument; a real one
        // has three or four small marks between every numbered one, and
        // they are what the eye reads the needle's POSITION against
        // between the numbers. They are also most of the visual density
        // — without them the face is empty and the numbers float.
        const span = t.redline - t.idle;
        for (let rpm = Math.ceil(t.idle / 250) * 250; rpm <= t.redline; rpm += 250) {
          if (rpm % 1000 === 0) continue; // the majors are drawn below
          const f = (rpm - t.idle) / span;
          const red = rpm >= REDLINE;
          const half = rpm % 500 === 0; // a longer one at the halves
          line(
            37.2,
            half ? 34.2 : 35.4,
            f,
            half ? "1" : "0.7",
            red ? "rgba(255,120,110,0.9)" : "rgba(226,236,248,0.58)"
          );
        }
        // One major per thousand, with its numeral. Where the numbers
        // stop is where this engine stops, which is the point of the
        // dial being the engine's rather than a constant.
        for (let rpm = Math.ceil(t.idle / 1000) * 1000; rpm <= t.redline; rpm += 1000) {
          const f = (rpm - t.idle) / span;
          const red = rpm >= REDLINE;
          line(37.8, 31.4, f, "2.1", red ? "#ff8078" : "rgba(240,247,255,0.95)");
          const [tx, ty] = tachPoint(f, 26.2);
          const label = document.createElementNS(svgns, "text");
          label.setAttribute("x", tx.toFixed(2));
          label.setAttribute("y", (ty + 3.2).toFixed(2));
          label.setAttribute("text-anchor", "middle");
          // The display face, and figures of one width. These were the
          // UI sans — a second typeface on the same instrument — and
          // proportional, so a "1" and an "8" centred differently on
          // their own ticks and the scale did not sit evenly.
          label.setAttribute("font-family", "var(--font-display)");
          label.setAttribute("font-size", "9.4");
          label.setAttribute("font-weight", "800");
          label.setAttribute("font-variant-numeric", "tabular-nums");
          label.style.fontFeatureSettings = '"tnum" 1';
          // Warm, like the backlight behind them: on a real cluster the
          // numerals are lit by the same lamps as the face and pick up
          // its colour.
          label.setAttribute("fill", red ? "#ff9086" : "var(--tach-numeral, #f3dcb4)");
          label.textContent = String(rpm / 1000);
          g2.appendChild(label);
        }
      }
      if (roadRef.current) {
        // Two spans for the same reason the district below uses two:
        // the Latin display face carries no Arabic, so a mixed
        // textContent falls back glyph by glyph and loses both.
        //
        // A nickname replaces the name where there is one. شارع الحب is
        // not on any sign and is what everyone calls that stretch, so
        // showing "Second Ring Road" there would be technically right
        // and useless — the point of a name on a HUD is that it matches
        // what a player would say out loud.
        const [rLatin, rArabic] = roadRef.current.children as unknown as HTMLElement[];
        if (rLatin && rArabic) {
          rLatin.textContent = d.roadNick ?? d.roadName;
          rArabic.textContent = d.roadNickArabic ?? d.roadArabic;
        }
      }
      if (nextRef.current) {
        const [tag, nLatin, nArabic, dist] = nextRef.current
          .children as unknown as HTMLElement[];
        if (tag && nLatin && nArabic && dist) {
          if (tag.textContent !== "NEXT") tag.textContent = "NEXT";
          if (nLatin.textContent !== d.nextArea) nLatin.textContent = d.nextArea;
          if (nArabic.textContent !== d.nextArabic) nArabic.textContent = d.nextArabic;
          // Rounded to ten metres, and that is a legibility decision
          // rather than laziness: a units digit changing sixty times a
          // second is noise, and a number that never sits still is
          // harder to read at 200 km/h than one that steps.
          const label = metresLabel(d.nextInM);
          if (dist.textContent !== label) dist.textContent = label;
        }
      }
      if (areaRef.current) {
        // Two spans, not one string: the Latin display face carries no
        // Arabic, so a mixed textContent falls back glyph by glyph and
        // loses both the chosen face and the Arabic typography rules.
        const [latin, arabic] = areaRef.current.children as unknown as HTMLElement[];
        if (latin && arabic) {
          latin.textContent = d.areaName;
          arabic.textContent = d.areaArabic;
        } else {
          areaRef.current.textContent = `${d.areaName} · ${d.areaArabic}`;
        }
      }
      if (progressRef.current)
        progressRef.current.textContent = `Rivals beaten: ${d.defeated} / ${d.total}`;

      // The analogue game clock beside it. Transforms only; the dial
      // itself never re-renders.
      {
        const hh = ((d.hour % 24) + 24) % 24;
        gameHourRef.current?.setAttribute("transform", `rotate(${((hh / 24) * 360).toFixed(2)})`);
        gameMinRef.current?.setAttribute("transform", `rotate(${(((hh % 1) * 360)).toFixed(2)})`);
        if (gameWindowRef.current) {
          const o = d.racingOpen ? "1" : "0.35";
          if (gameWindowRef.current.getAttribute("opacity") !== o) gameWindowRef.current.setAttribute("opacity", o);
        }
      }
      if (clockRef.current) {
        const [time, state] = clockRef.current.children as unknown as HTMLElement[];
        const h = Math.floor(d.hour);
        const m = Math.floor((d.hour - h) * 60);
        const stamp = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
        if (time && time.textContent !== stamp) time.textContent = stamp;
        if (state) {
          const label = d.racingOpen ? "RACING" : "ROLLING";
          if (state.textContent !== label) {
            state.textContent = label;
            state.className = `rounded-sm px-1.5 py-px text-2xs ${
              d.racingOpen
                ? "bg-sodium-500/25 text-sodium-400"
                : "bg-white/10 text-white/55"
            }`;
          }
        }
      }

      if (rivalInfoRef.current) {
        if (d.battle === null && d.rivalDist !== null) {
          const dist = Math.round(d.rivalDist);
          rivalInfoRef.current.textContent =
            dist >= 0
              ? `Rival ${metresLabel(dist)} ahead`
              : `Rival ${metresLabel(-dist)} behind`;
          rivalInfoRef.current.style.opacity = "1";
        } else {
          rivalInfoRef.current.style.opacity = "0";
        }
      }
      // visibility, not opacity: animate-pulse animates opacity and would
      // override an inline opacity toggle
      if (flashRef.current) {
        flashRef.current.style.visibility = d.canFlash ? "visible" : "hidden";
        // Three drawn pips fill as the flashes land. This was "○○○"
        // becoming "●●○" — typography standing in for a control, which
        // renders at whatever weight the text font felt like.
        const pips = pipsRef.current?.children;
        if (pips) {
          for (let i = 0; i < pips.length; i++) {
            (pips[i] as HTMLElement).classList.toggle("on", i < d.flashCount);
          }
        }
      }

      // Drift readout: angle while sliding, banked score lingering after
      if (driftRef.current) {
        if (d.drift) {
          driftRef.current.style.opacity = "1";
          // The multiplier only appears once it is above one — a "×1"
          // glued to every slide is decoration, not information.
          const chain = d.drift.chain > 1 ? ` ×${d.drift.chain}` : "";
          if (driftTextRef.current) {
            driftTextRef.current.textContent = d.drift.spinning
              ? `SPUN OUT ${d.drift.deg}°`
              : d.drift.active
                ? `DRIFT ${d.drift.deg}°${chain}`
                : `DRIFT +${Math.round(d.drift.score)}${chain}${d.drift.kd ? `  +${d.drift.kd} KD` : ""}`;
          }
          // A drawn bar rather than a run of pipe characters. The scale
          // is the same fourteen steps it always was; it is just no
          // longer being spelled out in punctuation.
          if (driftBarRef.current) {
            const steps = d.drift.active
              ? Math.min(14, 1 + ((d.drift.score / 60) | 0))
              : 0;
            driftBarRef.current.style.width = `${(steps / 14) * 100}%`;
            driftBarRef.current.parentElement!.style.opacity =
              d.drift.active && !d.drift.spinning ? "1" : "0";
          }
          driftRef.current.style.color = d.drift.spinning
            ? "#ff7b7b"
            : d.drift.active
              ? d.drift.deg > 26
                ? "#ffc45c"
                : "#7fe3ff"
              : "#a7f3d0";
        } else {
          driftRef.current.style.opacity = "0";
        }
      }

      // Brakes speak up only when something is wrong or working hard.
      // A gauge that is always lit is a gauge nobody reads.
      if (brakeRef.current) {
        const b = d.brakes;
        const msg =
          b.lock > 0.35
            ? "WHEELS LOCKED"
            : b.fade > 0.12
              ? `BRAKE FADE ${Math.round(b.fade * 100)}%`
              : b.abs
                ? "ABS"
                : "";
        brakeRef.current.textContent = msg;
        brakeRef.current.style.opacity = msg ? "1" : "0";
        brakeRef.current.style.color =
          b.lock > 0.35 ? "#ff7b7b" : b.fade > 0.12 ? "#ffc45c" : "#7fe3ff";
      }

      // Nearest online driver — the PvP challenge target
      nearbyRef.current = d.nearestRemote;
      setNearby((prev) => {
        const n = d.nearestRemote;
        if (!n && !prev) return prev;
        if (n && prev && n.id === prev.id && Math.abs(n.dist - prev.dist) < 3) return prev;
        return n;
      });

      // A live duel drives the same SP bars as a rival battle
      if (d.duel && battleRef.current) {
        battleRef.current.style.opacity = "1";
        if (playerBarRef.current) playerBarRef.current.style.width = `${d.duel.you}%`;
        if (rivalBarRef.current) rivalBarRef.current.style.width = `${d.duel.them}%`;
        if (battleNameRef.current)
          battleNameRef.current.textContent = `DUEL · ${d.duel.opponent} · ${
            d.duel.gap >= 0
              ? `${metresLabel(d.duel.gap)} ahead`
              : `${metresLabel(-d.duel.gap)} behind`
          }`;
      }

      // The run in front of you, while there is somebody to do it with.
      // Offline it is hidden rather than greyed out: every one of these
      // needs another player, so showing them to a solo driver is only
      // telling them what they cannot have.
      {
        const box = runBoxRef.current;
        if (box) {
          const show = !!d.run && !!hubRef.current?.connected && !d.duel;
          box.style.display = show ? "block" : "none";
          if (show && d.run) {
            if (runNameRef.current && runNameRef.current.dataset.run !== d.run.name) {
              runNameRef.current.dataset.run = d.run.name;
              runNameRef.current.textContent = d.run.name;
              if (runHintRef.current) runHintRef.current.textContent = d.run.hint;
            }
            if (runLabelRef.current) runLabelRef.current.textContent = d.run.label;
            if (runBarRef.current)
              runBarRef.current.style.width = `${(d.run.frac * 100).toFixed(1)}%`;
          }
        }
      }

      // The tow, above the garage gauges — it belongs to the road rather
      // than to the car, and it is the only one of the three that
      // appears and disappears on its own. The threshold is a tenth so a
      // car drifting past at the far edge of a wake does not flick the
      // bar on for a frame.
      if (towWrapRef.current)
        towWrapRef.current.style.display = d.tow > 0.1 ? "flex" : "none";
      if (towRef.current && d.tow > 0.1)
        towRef.current.style.width = `${Math.round(d.tow * 100)}%`;

      // Garage gauges: turbo boost + NOS charge (hidden without the mods)
      if (boostWrapRef.current)
        boostWrapRef.current.style.display = d.boost === null ? "none" : "flex";
      if (boostRef.current && d.boost !== null)
        boostRef.current.style.width = `${Math.round(d.boost * 100)}%`;
      if (nosArcRef.current) nosArcRef.current.style.display = d.nos === null ? "none" : "";
      // The panel under the dial carries only the bars that come and go;
      // with none of them up it is not there at all.
      if (meterPanelRef.current)
        meterPanelRef.current.style.display =
          d.tow > 0.1 || d.boost !== null || d.pump !== null ? "" : "none";
      if (d.nos !== null) {
        const pct = Math.round(d.nos.charge * 100);
        // Sub-1% is not "0%" while the bottle can still fire, and it is
        // not "1%" once it cannot: the readout and the colour have to
        // agree with the button, not with each other.
        if (nosRef.current)
          nosRef.current.style.strokeDashoffset = (1 - Math.min(1, Math.max(0, d.nos.charge))).toFixed(4);
        if (nosTrackRef.current)
          nosTrackRef.current.dataset.state = d.nos.firing
            ? "firing"
            : d.nos.ready
              ? "charged"
              : "spent";
        if (nosPctRef.current) {
          const label = d.nos.ready ? `${Math.max(1, pct)}%` : "EMPTY";
          if (nosPctRef.current.textContent !== label) nosPctRef.current.textContent = label;
        }
      }

      // Fuel. Litres, not a percentage: a quarter of a tank means
      // something different in the pickup and the hatchback, and the
      // number the driver needs is how far they can go — which is
      // litres, against a capacity they can see next to it.
      {
        const f = d.fuel;
        const frac = f.capacity > 0 ? f.litres / f.capacity : 0;
        if (fuelRef.current)
          fuelRef.current.style.strokeDashoffset = (1 - Math.min(1, Math.max(0, frac))).toFixed(4);
        if (fuelTrackRef.current) {
          fuelTrackRef.current.dataset.state = d.pump?.filling
            ? "filling"
            : f.dry
              ? "dry"
              : frac < 0.25
                ? "low"
                : "ok";
        }
        if (fuelLabelRef.current) {
          const label = f.dry ? "DRY" : `${f.litres.toFixed(1)} / ${Math.round(f.capacity)} L`;
          if (fuelLabelRef.current.textContent !== label) {
            fuelLabelRef.current.textContent = label;
          }
          fuelLabelRef.current.classList.toggle("fuel-warn", f.dry);
        }
        if (pumpRef.current) {
          const on = d.pump !== null;
          pumpRef.current.style.opacity = on ? "1" : "0";
          if (on && d.pump) {
            const msg = d.pump.filling
              ? `FILLING · ${d.pump.litres.toFixed(0)} L`
              : d.pump.costKd > 0.01
                ? `STOP TO FILL · ${d.pump.costKd.toFixed(3)} KD`
                : "TANK FULL";
            if (pumpRef.current.textContent !== msg) pumpRef.current.textContent = msg;
          }
        }
      }

      if (battleRef.current && !d.duel) {
        battleRef.current.style.opacity = d.battle ? "1" : "0";
        if (d.battle) {
          if (playerBarRef.current) playerBarRef.current.style.width = `${d.battle.playerSp}%`;
          if (rivalBarRef.current) rivalBarRef.current.style.width = `${d.battle.rivalSp}%`;
          if (battleNameRef.current)
            battleNameRef.current.textContent = `${d.battle.rivalName} ${d.battle.rivalArabic} · ${d.battle.rivalCrew}`;
          // How much of the race is left.
          //
          // The SP bars say who is winning; this says how long they have
          // to keep it up. Without it the race simply stops one day, and
          // a race that ends for a reason the player was never shown
          // reads as a bug rather than as a finish line.
          //
          // Whole metres under a kilometre, one decimal above: "300 m"
          // is a number you can act on and "0.3 km" is not.
          if (raceLeftRef.current) {
            const left = d.battle.leftKm;
            raceLeftRef.current.textContent =
              left < 1 ? `${Math.round(left * 1000)} m left` : `${left.toFixed(1)} km left`;
            // The last half kilometre is the part that decides it.
            raceLeftRef.current.style.color =
              left < 0.5 ? "var(--color-sodium-400)" : "rgba(255,255,255,0.6)";
          }
        }
      }
      coachRef.current = {
        speedKmh: d.speedKmh,
        rivalDist: d.rivalDist ?? 0,
        inBattle: d.battle !== null,
      };
      // Cut to the race shape on the edge, never per frame: this
      // callback runs every frame and a setState here would re-render
      // the whole HUD sixty times a second.
      const racing = d.battle !== null;
      if (racing !== racingRef.current) {
        racingRef.current = racing;
        setRaceBox(racing ? raceCut() : null);
      }
      // The prompt is a React state change, so it is only written when
      // the answer actually flips — the HUD feed runs every frame.
      if (d.canSizeUp !== sizeUpRef.current) {
        sizeUpRef.current = d.canSizeUp;
        setCanSizeUp(d.canSizeUp);
      }
      const paintNow = !!d.painter?.ready;
      if (paintNow !== canPaintRef.current) {
        canPaintRef.current = paintNow;
        setCanPaint(paintNow);
      }
      drawMap(d);
    },
    [drawMap]
  );

  const showMessage = useCallback((title: string, sub?: string) => {
    setMessage({ title, sub });
    if (msgTimer.current) clearTimeout(msgTimer.current);
    msgTimer.current = setTimeout(() => setMessage(null), 3500);
  }, []);

  const startingRef = useRef(false);

  const exitToMenu = useCallback(() => {
    engineRef.current?.dispose();
    engineRef.current = null;
    startingRef.current = false;
    if (sendTimer.current) clearInterval(sendTimer.current);
    hubRef.current?.close();
    hubRef.current = null;
    setOnlineCount(null);
    setPauseOpen(false);
    setResult(null);
    setChallenge(null);
    setCine(null);
    setMessage(null);
    setGarage(loadGarage());
    setCareer(loadProfileStats());
    setBeaten(readBeaten());
    setPhase("menu");
  }, []);

  // The menu's live facts: the Kuwait clock, the runs, who is online.
  // All three are menu-only — they stop the moment the engine starts —
  // and all three fail quiet: a hub that does not answer inside two
  // seconds simply is not mentioned.
  useEffect(() => {
    if (phase !== "menu") return;
    const tick = () => setKwNow(kuwaitTime());
    tick();
    const t = setInterval(tick, 30_000);
    try {
      const p = loadRunProgress();
      setRunsDone(QUESTS.filter((q) => questDone(q, p)).length);
    } catch {}
    // If the hub did not answer earlier in this session, do not ask again:
    // a closed hub would otherwise log a refused connection on every visit
    // to the menu. The flag clears as soon as a probe succeeds.
    const DOWN = "grn-hub-down";
    let down = false;
    try { down = sessionStorage.getItem(DOWN) === "1"; } catch {}
    const ctl = new AbortController();
    const kill = setTimeout(() => ctl.abort(), 2000);
    if (!down && HUB_CONFIGURED) {
      fetch(`${DEFAULT_HUB_URL.replace(/^ws/, "http")}/api/v1/status`, { signal: ctl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (j && typeof j.online === "number") {
            setOnlineNow(j.online);
            try { sessionStorage.removeItem(DOWN); } catch {}
          } else {
            try { sessionStorage.setItem(DOWN, "1"); } catch {}
          }
        })
        .catch(() => {
          try { sessionStorage.setItem(DOWN, "1"); } catch {}
        })
        .finally(() => clearTimeout(kill));
    } else {
      clearTimeout(kill);
    }
    return () => {
      clearInterval(t);
      ctl.abort();
    };
  }, [phase]);

  const startGame = useCallback(async () => {
    // startingRef guards the async import window — without it a double
    // Enter/click builds two engines on the same canvas
    if (engineRef.current || startingRef.current || !canvasRef.current) return;
    startingRef.current = true;
    setPhase("loading");
    // A finished-model car is a file of its own, asked for only once the engine is built. Have it on
    // its way while the engine loads, or the first moments of the race are missing their car.
    const model = getCar(loadGarage().car).whole;
    if (model) void fetch(assetUrl(`/models/${model}.glb`)).catch(() => {});
    let GameEngine: typeof import("@/game/engine").GameEngine;
    try {
      ({ GameEngine } = await import("@/game/engine"));
    } catch (err) {
      console.error(err);
      startingRef.current = false;
      setPhase("error");
      return;
    }
    // Dev helper: ?start=<metres> spawns further along the lap
    const startS = parseFloat(new URLSearchParams(window.location.search).get("start") ?? "");
    let engine: GameEngine;
    try {
      engine = new GameEngine(canvasRef.current, {
        onHud,
        onMessage: showMessage,
        onPaintRequest: () => setPainterOpen(true),
        // Same toggle the Tab key runs: press again to put the driver
        // away, since a controller has no Escape to fall back on.
        onSizeUpRequest: () => setDossier((cur) => (cur ? null : engineRef.current?.sizeUpRival() ?? null)),
        onBump: () => {
          haptic(HAPTIC.impact, loadSettings().haptics);
          const el = canvasRef.current;
          if (!el) return;
          el.classList.remove("race-bump");
          void el.offsetWidth;
          el.classList.add("race-bump");
        },
        // The needle arriving on the stop. The PAD is rumbled from the
        // HUD driver, which already has the limiter's strength to hand;
        // this is the phone, and it goes through haptic() so the
        // accessibility setting that silences every other vibration
        // silences this one too.
        onLimiterHit: () => haptic(HAPTIC.limiter, loadSettings().haptics),
        // Unreachable while onResult is wired (the results screen owns the
        // loss), kept so the engine contract stays honest.
        onDefeat: (rival) => showMessage(`${rival.name} takes the night`, "Press R for a rematch"),
        onChampion: () => setPhase("champion"),
        onLap: (ms, cleanKd) => {
          showMessage(cleanKd ? `CLEAN LAP — ${formatLap(ms)}  +${cleanKd} KD` : `LAP — ${formatLap(ms)}`);
          hubRef.current?.sendLap(ms);
        },
        onBattleStart: (rival) => {
          setVsRival(rival);
          if (vsTimer.current) clearTimeout(vsTimer.current);
          vsTimer.current = setTimeout(() => setVsRival(null), 2400);
        },
        onChallenge: (player, rival, maxWager, distanceId) => {
          setRaceDistance(distanceById(distanceId).id);
          haptic(HAPTIC.challenge, loadSettings().haptics);
          if (challengeTimer.current) clearTimeout(challengeTimer.current);
          const g = loadGarage();
          setRaceCar(g.car);
          setWager(WAGERS.filter((w) => w <= maxWager).slice(-1)[0] ?? 0);
          setChallenge({
            player, rival, maxWager,
            rivalDistance: distanceById(distanceId).id,
            answer: null, sent: false,
          });
        },
        onResult: (r) => {
          setChallenge(null);
          setVsRival(null);
          setMessage(null);
          haptic(r.outcome === "win" ? HAPTIC.reward : HAPTIC.impact, loadSettings().haptics);
          setGarage(loadGarage());
          setCareer(loadProfileStats());
          setBeaten(readBeaten()); // engine has already saved by now
          setResult(r);
        },
        onPauseRequest: () => setPauseOpen((p) => !p),
        onRunDone: (q) => {
          // Paid here rather than in the engine, because the wallet is
          // the UI's — the engine has never written to it and should not
          // start. See quests.ts on why the numbers are small.
          const g = loadGarage();
          g.kd = Math.max(0, g.kd + q.reward);
          saveGarage(g);
          setGarage(g);
          haptic(HAPTIC.reward, loadSettings().haptics);
          showMessage(`${q.name} — ${q.reward} KD`, q.ar);
        },
      onCinematic: (active, rival, stake, you) => {
        setCine(active ? { card: rival, you, stake } : null);
        if (active) setChallenge(null); // the film replaces the setup card
      },
      onChallengeResult: (accepted, reason) => {
          setChallenge((c) => (c ? { ...c, answer: { accepted, reason } } : c));
          if (accepted) setGarage(loadGarage());
          if (challengeTimer.current) clearTimeout(challengeTimer.current);
          challengeTimer.current = setTimeout(() => setChallenge(null), accepted ? 1200 : 2600);
        },
      }, Number.isFinite(startS) ? { startS } : undefined);
      mapPathRef.current = engine.getMapPath();
      {
        const rm = engine.getRoadMap();
        mapLegsRef.current = rm.legs.map((l) => ({ from: l.from, to: l.to }));
        mapMarksRef.current = rm.markers
          .filter((m) => m.kind === "start" || m.kind === "station")
          .map((m) => ({ x: m.x, y: m.y, kind: m.kind }));
      }
      setRoadMap(engine.getRoadMap());
      engine.resize();
      engine.start();
    } catch (err) {
      // Almost always "no WebGL" — a blank black screen is the worst
      // possible answer, so say what happened and offer a way out.
      console.error(err);
      startingRef.current = false;
      setPhase("error");
      return;
    }
    engineRef.current = engine;
    const boot = loadSettings();
    if (boot.quality !== "auto") engine.applyQualityTier(boot.quality);
    // Unconditionally. This used to read `if (boot.sky !== "night")`,
    // on the assumption that a fresh engine is already sitting at night
    // and the call could be skipped. Half true: the engine does start at
    // 00:30 — but with timeCycling still on its `true` default, so the
    // player who picked the FIXED night sky got the accelerated cycle
    // instead, watched their fixed hour drift, and eventually got
    // "05:50 — the night is over" out of a setting whose whole point is
    // that it does not move. The skip was a second copy of the engine's
    // defaults kept in the UI, and it had already fallen out of step.
    engine.setSky(boot.sky);
    if (boot.weather !== "clear") engine.setWeather(boot.weather);
    engine.setExposure(boot.exposure, boot.autoExposure);
    engine.setBrightness(boot.brightness);
    engine.setContrast(boot.contrast);
    engine.setHighlights(boot.highlights);
    engine.setSaturation(boot.saturation);
    if (boot.resolution !== "native") engine.setResolution(boot.resolution);
    if (boot.cameraView !== "chase") engine.setView(boot.cameraView);
    if (boot.frameCap !== "display") engine.setFrameCap(boot.frameCap);
    setPhase("playing");

    // Online cruise: connect to the hub and mirror the other drivers.
    if (new URLSearchParams(window.location.search).has("online")) {
      // A driver who came straight here and never opened the lobby has
      // no name. They used to be called "racer" — as was everybody else
      // who did the same, so a busy road was six cars called racer. Roll
      // one and keep it, so this is the last time the question comes up
      // and the name is the same one next week.
      let profile = loadProfile();
      if (!cleanHandle(profile.name)) {
        profile = { ...profile, name: rollHandle().en };
        saveProfile(profile);
      }
      const hub = new HubClient(
        {
          onWelcome: (selfId, roster) => {
            setOnlineCount(roster.length);
            for (const p of roster) {
              if (p.id !== selfId) engine.upsertRemote(p.id, p.name, p.color);
            }
          },
          onJoined: (p) => {
            engine.upsertRemote(p.id, p.name, p.color);
            setOnlineCount((n) => (n === null ? n : n + 1));
            showMessage(`${p.name} joined the cruise`);
          },
          onLeft: (id) => {
            engine.removeRemote(id);
            setOnlineCount((n) => (n === null ? n : Math.max(1, n - 1)));
          },
          onStates: (states) => {
            for (const [id, s, lat, speed] of states) {
              if (id !== hub.selfId) engine.updateRemoteState(id, s, lat, speed);
            }
          },
          onChat: (name, text) => {
            setFeed((prev) => [...prev.slice(-3), { name, text, key: feedKey.current++ }]);
            // The feed is in the corner and the driver is looking at the
            // road. Without this the quick chat is a feature you can
            // send into and never be answered from.
            engineRef.current?.chatBlip();
          },
          onDuelInvite: (inv) => setInvite(inv),
          onDuelStart: (opponent, w) => {
            duelRef.current = true;
            setInvite(null);
            showMessage(`DUEL — ${opponent}`, w > 0 ? `${w} KD on the line` : "Pride only");
          },
          onDuelSp: (you, them, gap) => {
            const opp = nearbyRef.current?.name ?? "Rival";
            engine.setDuel({ you, them, gap, opponent: opp });
          },
          onDuelEnd: (won, reason, w) => {
            duelRef.current = false;
            engine.setDuel(null);
            // The referee is on the server; the engine only mirrors it,
            // so a win has to be told to it rather than noticed by it.
            if (won) engine.creditDuelWin();
            if (w > 0) {
              const g = loadGarage();
              g.kd = Math.max(0, g.kd + (won ? w : -w));
              saveGarage(g);
              setGarage(g);
            }
            setDuelResult({ won, reason, wager: w });
            if (resultTimer.current) clearTimeout(resultTimer.current);
            resultTimer.current = setTimeout(() => setDuelResult(null), 4200);
          },
          onDuelDeclined: () => showMessage("Challenge declined", "They weren't interested"),
          onClose: () => {
            setOnlineCount(null);
            showMessage("Hub disconnected", "Cruising solo — the road is still yours");
          },
        },
        profile.name,
        profile.color
      );
      hubRef.current = hub;
      sendTimer.current = setInterval(() => {
        if (hub.connected) {
          const st = engine.getLocalState();
          hub.sendState(st.s, st.lat, st.speed);
        }
      }, 100);
    }
  }, [onHud, showMessage]);

  // A controller is welcomed the moment it wakes up — BY NAME, with its
  // own buttons. The greeting used to say "RT gas · B drift · A NOS" to
  // everyone, which is the Xbox layout read out to a DualSense owner
  // whose pad has no button called A on it.
  const [pad, setPad] = useState<PadBrand | null>(null);
  useEffect(() => {
    const hello = (ev: Event) => {
      const brand = padBrand((ev as GamepadEvent).gamepad?.id);
      setPad(brand);
      const L = (a: Parameters<typeof padLabel>[0]) => padLabel(a, brand);
      showMessage(
        brand === "playstation" ? "PlayStation controller connected" : brand === "xbox" ? "Xbox controller connected" : "Controller connected",
        `${L("steer")} steer · ${L("throttle")} gas · ${L("brake")} brake · ${L("drift")} drift · ${L("flash")} flash · ${L("nos")} NOS`
      );
    };
    const bye = () => setPad(null);
    window.addEventListener("gamepadconnected", hello);
    window.addEventListener("gamepaddisconnected", bye);
    return () => { window.removeEventListener("gamepadconnected", hello); window.removeEventListener("gamepaddisconnected", bye); };
  }, [showMessage]);

  // Coach hints read the live HUD at 4 Hz — enough to feel responsive
  // without re-rendering React every frame.
  useEffect(() => {
    if (phase !== "playing") return;
    const id = setInterval(() => setCoach(coachRef.current), 250);
    return () => clearInterval(id);
  }, [phase]);

  // The touch pads unmount whenever an overlay covers them, which eats
  // their pointerup events — release every input or a held Gas/Drift pad
  // stays latched through the overlay and beyond.
  const padsVisible =
    isTouch && phase === "playing" && !challenge && !garageOpen && !painterOpen && !result && !onboarding && !cine;
  useEffect(() => {
    if (padsVisible) return;
    const e = engineRef.current;
    if (!e) return;
    e.setTouchInput({ throttle: 0, brake: 0, steer: 0 });
    e.touchDrift(false);
    e.touchNos(false);
    e.touchHorn(false);
  }, [padsVisible]);

  // The pause menu freezes the race (and holds it frozen under the
  // settings screen); the garage and results manage their own pause.
  useEffect(() => {
    if (phase !== "playing" || garageOpen || result) return;
    engineRef.current?.setPaused(pauseOpen || settingsOpen || !!dossier);
  }, [pauseOpen, settingsOpen, phase, garageOpen, result, dossier]);

  // While the settings screen is open, keep the resolution readout live.
  // Cheap — two integers off a DOM node once a second — and it is the
  // only way a player can see the difference between what they asked the
  // game for and what the window, the panel and the GL stack allowed.
  useEffect(() => {
    if (!settingsOpen) return;
    setRenderInfo(readRenderInfo());
    const t = setInterval(() => setRenderInfo(readRenderInfo()), 1000);
    return () => clearInterval(t);
  }, [settingsOpen]);

  // The garage is a full-screen overlay: freeze the race behind it, and
  // rebuild the car with whatever was bought on the way out.
  useEffect(() => {
    if (phase !== "playing") return;
    const e = engineRef.current;
    if (!e) return;
    e.setPaused(garageOpen);
    if (garageOpen) garageWasOpen.current = true;
    else if (garageWasOpen.current) {
      garageWasOpen.current = false;
      e.refreshGarage();
    }
  }, [garageOpen, phase]);

  // The painter's picker freezes the race the same way, but the car is
  // rebuilt on every pick rather than on the way out — the point of a
  // side panel is watching the respray land in the bay. On the way out
  // it only says what changed, if anything did.
  useEffect(() => {
    if (phase !== "playing") return;
    const e = engineRef.current;
    if (!e) return;
    e.setPaused(painterOpen);
    if (painterOpen) {
      const b = buildOf(loadGarage());
      painterOpenedWith.current = { paint: b.equipped.paint, finish: b.equipped.finish };
      return;
    }
    const was = painterOpenedWith.current;
    painterOpenedWith.current = null;
    if (!was) return;
    const b = buildOf(loadGarage());
    if (b.equipped.paint === was.paint && b.equipped.finish === was.finish) return;
    const named = (id: string | undefined, stock: string) =>
      PARTS.find((p) => p.id === id)?.name ?? stock;
    showMessage(
      "Fresh paint — صبغة جديدة",
      `${named(b.equipped.paint, "Factory Finish")} · ${named(b.equipped.finish, "Stock finish")}`
    );
  }, [painterOpen, phase, showMessage]);

  const paintPick = useCallback(
    (p: Part) => {
      buyOrEquip(p);
      engineRef.current?.refreshGarage();
    },
    [buyOrEquip]
  );

  useEffect(() => {
    const onResize = () => engineRef.current?.resize();
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      engineRef.current?.dispose();
      engineRef.current = null;
      startingRef.current = false;
      if (msgTimer.current) clearTimeout(msgTimer.current);
      if (vsTimer.current) clearTimeout(vsTimer.current);
      if (challengeTimer.current) clearTimeout(challengeTimer.current);
      if (resultTimer.current) clearTimeout(resultTimer.current);
      if (sendTimer.current) clearInterval(sendTimer.current);
      hubRef.current?.close();
      hubRef.current = null;
    };
  }, []);

  // The menu's own score.
  //
  // The menu is a race now — two cars through a corner — and a race in
  // silence is a screensaver. It gets the battle cue, the same Music the
  // race runs, on its own audio context. Not on load: a browser will not
  // start audio until the page has been touched, and starting it in a
  // gesture handler is the only way that works everywhere. So the first
  // pointer or key on the menu starts it, once, and it follows the
  // music slider like everything else. Torn down when the menu goes,
  // before the race builds its own, so the two never play over each
  // other.
  useEffect(() => {
    if (phase !== "menu") return;
    let ctx: AudioContext | null = null;
    let cancelled = false;
    const wake = () => {
      if (menuMusicRef.current || cancelled) return;
      // Claimed synchronously inside the gesture, so a second gesture
      // while the module loads cannot start a second score.
      ctx = new AudioContext();
      const mine = ctx;
      menuMusicRef.current = { setVolume() {}, dispose() {} };
      void import("@/game/music").then(({ Music }) => {
        if (cancelled || mine.state === "closed") return;
        const music = new Music(mine);
        music.setVolume(loadSettings().musicVolume);
        music.setMood("battle");
        music.setIntensity(0.85);
        music.start();
        menuMusicRef.current = music;
        // Dev handle, the same contract as __grnAttract: the test cannot
        // hear the page, so the score says what it is playing.
        (window as unknown as { __grnMenuMusic: unknown }).__grnMenuMusic = music;
      });
    };
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    return () => {
      cancelled = true;
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
      menuMusicRef.current?.dispose();
      menuMusicRef.current = null;
      void ctx?.close().catch(() => {});
      delete (window as unknown as { __grnMenuMusic?: unknown }).__grnMenuMusic;
    };
  }, [phase]);

  // The menu's rolling intro: your own car and the next legend's,
  // fighting for a corner on the corniche. Rebuilt whenever the garage
  // or the career changes under it, torn down the moment the race takes
  // the canvas.
  useEffect(() => {
    if (phase !== "menu" || !menuScene || !attractRef.current) return;
    let handle: import("@/game/attract").AttractHandle | null = null;
    let cancelled = false;
    const reduced =
      document.documentElement.dataset.reducedMotion === "1" ||
      (typeof matchMedia === "function" &&
        matchMedia("(prefers-reduced-motion: reduce)").matches);
    (async () => {
      try {
        const [{ buildAttract }, { computeEffects }] = await Promise.all([
          import("@/game/attract"),
          import("@/game/mods"),
        ]);
        if (cancelled || !attractRef.current) return;
        const tune = computeEffects(garage ?? loadGarage());
        // Who is alongside: the legend you have to beat next, in their
        // own colours. Finish the roster and the car that pulls up next
        // to you is the one the roster was for.
        const next = RIVALS[Math.min(beaten, RIVALS.length - 1)];
        const done = beaten >= RIVALS.length;
        const prize = getCar("zeta-300-gtr");
        handle = buildAttract(
          attractRef.current,
          {
            body: tune.paint,
            accent: tune.accent ?? 0x007a3d,
            stripes: tune.stripes,
            style: tune.bodyStyle,
            underglow: tune.glow ?? undefined,
            spoiler: tune.spoiler,
            goldRims: tune.goldRims,
            rims: tune.rims,
            livery: tune.livery,
            // The layout the car is sold with. Left out, the menu and the
            // showroom built the Black Demon with four wheels at one radius
            // while the race and the shop built it with three.
            trike: tune.trike,
            // And the body. Left out, the menu drew the old shape of every
            // car whose race and shop body is a finished model.
            whole: tune.whole,
            wholePackWheels: tune.wholePackWheels,
            face: tune.face,
            tyreSticker: tune.tyreSticker,
            engineCover: tune.engineCover ?? undefined,
            carbon: tune.carbon,
            raceKit: tune.raceKit,
            kit: tune.kit,
            headlamps: tune.headlamps,
            tint: tune.tint,
            tintFilm: tune.tintFilm,
            finish: tune.finish,
            stickers: tune.stickers,
            lengthM: tune.lengthM,
            widthMul: tune.widthMul,
            crew: tune.crew ?? undefined,
          },
          reduced,
          {
            // The showroom capture needs one car held at a fixed
            // three-quarter so fifteen cards are comparable, which a
            // road going past cannot give it. Tools ask for the old
            // stage by name rather than the menu carrying a second
            // code path for their benefit.
            mode: attractMode(),
            second: done
              ? {
                  body: prize.color,
                  style: prize.style,
                  raceKit: true,
                  kit: "attack" as const,
                  spoiler: false,
                  lengthM: prize.lengthM,
                  widthMul: prize.widthMul,
                }
              : {
                  body: next.bodyColor,
                  accent: next.accentColor,
                  style: next.bodyStyle,
                  underglow: next.accentColor,
                  // Built as far as its class is built, the same as it
                  // will be when you meet it on the road. The rolling
                  // two-shot in the menu is a promise about the car you
                  // are about to race; it should not be a smaller one.
                  kit: rivalCar(next)?.kit,
                  stickers: true,
                  lengthM: rivalCar(next)?.lengthM,
                  widthMul: rivalCar(next)?.widthMul,
                },
          }
        );
        attractScene.current = handle;
        // Dev handle, same contract as __grnEngine: the turntable cannot
        // be inspected by reading the canvas back, so it reports itself.
        (window as unknown as { __grnAttract: unknown }).__grnAttract = handle;
      } catch {
        // No WebGL, or the import failed: the menu is still a menu.
        // It reads perfectly well over the scrim on its own.
      }
    })();
    const onResize = () => handle?.resize();
    window.addEventListener("resize", onResize);
    return () => {
      cancelled = true;
      window.removeEventListener("resize", onResize);
      handle?.dispose();
      attractScene.current = null;
      delete (window as unknown as { __grnAttract?: unknown }).__grnAttract;
    };
    // `beaten` is in here because the car alongside is the next legend's:
    // win a battle and the machine in the next lane changes with it.
  }, [phase, garage, beaten, menuScene]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The painter's picker: Escape drives off, P opens it — only once
      // the bay says the car has stopped there, and never under a menu.
      if (e.key === "Escape" && painterOpen) {
        setPainterOpen(false);
        return;
      }
      if (
        e.key.toLowerCase() === "p" &&
        !e.repeat &&
        phase === "playing" &&
        canPaint &&
        !painterOpen &&
        !garageOpen &&
        !settingsOpen &&
        !pauseOpen &&
        !onboarding &&
        !result &&
        !cine &&
        !dossier &&
        !quickChat
      ) {
        setPainterOpen(true);
        return;
      }
      if (
        e.key === "Escape" &&
        phase === "playing" &&
        !garageOpen &&
        !settingsOpen &&
        !onboarding &&
        !result &&
        !cine &&
        !challenge
      ) {
        setPauseOpen((p) => !p);
      }
      // C cycles the shot. Live during the race and nothing else — a key
      // that changed the camera under a menu would be a key that changed
      // the camera by accident.
      if (
        e.key.toLowerCase() === "c" &&
        !e.repeat &&
        phase === "playing" &&
        !garageOpen &&
        !painterOpen &&
        !settingsOpen &&
        !onboarding &&
        !result &&
        !cine
      ) {
        const v = engineRef.current?.setView();
        if (v) {
          updateSetting("cameraView", v);
          showMessage(viewSpec(v).label.toUpperCase(), viewSpec(v).hint);
        }
      }
      // Tab reads the driver alongside. Held to the same gates as the
      // camera key: a hotkey that fires under a menu is a hotkey that
      // fires by accident.
      if (
        e.key === "Tab" &&
        !e.repeat &&
        phase === "playing" &&
        !garageOpen &&
        !painterOpen &&
        !settingsOpen &&
        !onboarding &&
        !result &&
        !cine
      ) {
        e.preventDefault();
        setDossier((cur) => (cur ? null : engineRef.current?.sizeUpRival() ?? null));
      }
      if (e.key === "Escape" && dossier) setDossier(null);
      // QUICK CHAT. T opens and closes it; 1-8 send and close.
      //
      // T for talk, and NOT C, which was the first choice and is already
      // the camera — bound twenty lines above this one. Two handlers on
      // one key do not conflict in any way a compiler will mention: both
      // run, so the wheel would have opened every time somebody changed
      // view and the view would have changed every time they opened the
      // wheel.
      //
      // Held to the same gates as Tab and the camera key for the reason
      // given up there — a hotkey that fires under a menu is a hotkey
      // that fires by accident — and additionally only while the hub is
      // connected, because a wheel that cannot send anything is a wheel
      // that should not open.
      const chatLive =
        phase === "playing" && !garageOpen && !settingsOpen && !onboarding &&
        !result && !cine && !dossier && !!hubRef.current;
      if (e.key.toLowerCase() === "t" && !e.repeat && chatLive) {
        e.preventDefault();
        setQuickChat((v) => !v);
      }
      if (quickChat) {
        if (e.key === "Escape") setQuickChat(false);
        const n = Number(e.key);
        if (Number.isInteger(n) && n >= 1 && n <= QUICK_CHAT.length) {
          e.preventDefault();
          sendQuickChat(n - 1);
        }
      }
      // Menu navigation. Enter must not fall through a modal and start
      // the race behind it, so every branch is gated on the overlays.
      const menuLive =
        phase === "menu" && !garageOpen && !settingsOpen && !onboarding && !creditsOpen;
      if (menuLive && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        e.preventDefault();
        const n = menuItemsRef.current.length;
        setMenuSel((s) => (s + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
      }
      if (menuLive && e.key === "Enter" && !e.repeat) {
        menuItemsRef.current[menuSel]?.run();
      }
      // Escape closes the credits the same way it closes everything else
      if (creditsOpen && e.key === "Escape") setCreditsOpen(false);
      // ...and Settings, which only had its DONE button. Opened from the
      // pause menu it goes back there: pauseOpen is left as it was, and
      // the pause toggle above ignores Escape while Settings is open.
      if (settingsOpen && e.key === "Escape" && !e.repeat) setSettingsOpen(false);
      if (result && result.outcome === "loss" && e.key.toLowerCase() === "r") {
        setResult(null);
        engineRef.current?.setPaused(false);
        engineRef.current?.retryBattle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, startGame, result, garageOpen, painterOpen, canPaint, pauseOpen, settingsOpen, onboarding, cine, challenge, creditsOpen, menuSel, updateSetting, showMessage, dossier, quickChat, sendQuickChat]);

  // The main menu proper: one list, navigable by keyboard or thumb.
  // The first item keeps the wording the whole game is introduced by —
  // START ENGINE for a new driver, CONTINUE for a career in progress.
  const menuItems = useMemo(
    () => [
      {
        key: "start",
        label: beaten > 0 ? "CONTINUE" : "START ENGINE",
        ar: "يلا",
        icon: "flag" as IconName,
        hint: "Take the Gulf Road at midnight",
        run: () => startGame(),
      },
      {
        key: "garage",
        label: "GARAGE",
        ar: "الكراج",
        icon: "wrench" as IconName,
        hint: "Buy, paint and tune the machine",
        run: () => {
          setGarage(loadGarage());
          setGarageOpen(true);
        },
      },
      {
        key: "online",
        label: "CRUISE ONLINE",
        ar: "التجمع",
        icon: "car" as IconName,
        hint: "Real drivers on the same road — runs and duels",
        run: () => {
          // The online cruise has always been real; the way IN was not.
          // It was reachable only by hand-typing ?online into the URL,
          // which is a debug flag's front door, not a feature's. The
          // boot flow reads the param once at engine start, so setting
          // it here and starting is the entire integration.
          const u = new URL(window.location.href);
          u.searchParams.set("online", "1");
          window.history.replaceState(null, "", u);
          startGame();
        },
      },
      {
        key: "settings",
        minor: true,
        label: "SETTINGS",
        ar: "الإعدادات",
        icon: "gear" as IconName,
        hint: "Picture, sound and controls",
        run: () => setSettingsOpen(true),
      },
      // Registration lives in Settings with the account panel; the menu
      // row only exists where the cloud server is configured.
      ...(cloudEnabled()
        ? [
            {
              key: "register",
              minor: true,
              label: "REGISTER",
              ar: "تسجيل",
              icon: "driver" as IconName,
              hint: "Keep your profile on your account, on any device",
              run: () => setSettingsOpen(true),
            },
          ]
        : []),
      {
        key: "howto",
        minor: true,
        label: "HOW TO PLAY",
        ar: "كيف تلعب",
        icon: "pad" as IconName,
        hint: "The flash, the battle, the SP bar",
        run: () => setOnboarding(true),
      },
      {
        key: "credits",
        minor: true,
        label: "CREDITS",
        ar: "شكر وتقدير",
        icon: "star" as IconName,
        hint: "Who built this, and what it is built on",
        run: () => setCreditsOpen(true),
      },
    ],
    [beaten, startGame]
  );
  const menuItemsRef = useRef(menuItems);
  menuItemsRef.current = menuItems;

  // Every menu's sounds, from what is open and where the player is in it.
  {
    const screens = Object.entries({
      garage: garageOpen, settings: settingsOpen, map: mapOpen, pause: pauseOpen, paint: painterOpen, credits: creditsOpen,
      howto: onboarding, driver: !!dossier, results: !!result, challenge: !!challenge && !challenge.sent,
    }).filter(([, open]) => open).map(([name]) => name).join(" ");
    useMenuSounds({ live: phase === "menu" || phase === "champion" || screens !== "", screens, sure: phase === "loading" || !!challenge?.sent });
  }

  // The corner's keyboard reference retires twelve seconds into the
  // first race, not twelve seconds after the page loaded.
  const [hintDone, setHintDone] = useState(false);
  useEffect(() => {
    if (phase !== "playing") return;
    const t = setTimeout(() => setHintDone(true), 12000);
    return () => clearTimeout(t);
  }, [phase]);

  const lvl = levelInfo(career?.xp ?? 0);
  const rank = rankTitle(lvl.level);

  return (
    <div ref={rootRef} className="fixed inset-0 z-[60] bg-black text-white">
      {/* THE RACE LETTERBOX.
          Free roam fills the window. A battle cuts the picture to 16:9
          — the shape the game is framed, shot and tuned at, and the
          shape every capture in press/ is in — because a race is two
          cars and the gap between them, and on a portrait phone the car
          was reading at 9.5% of the frame height against 20.3% here.

          Sized in CSS rather than by reaching into the renderer: the
          engine's resize() already measures the canvas's own client box
          and rebuilds the composer, the FXAA resolution, the particle
          scales and the camera aspect from it, so moving the element is
          the whole change. Reaching past it would mean four more places
          that have to be told. */}
      <div className="absolute inset-0 flex items-center justify-center bg-black">
        <canvas
          ref={canvasRef}
          style={raceBox ? { width: raceBox.w, height: raceBox.h } : { width: "100%", height: "100%" }}
        />
      </div>

      {/* HUD */}
      <div
        className={`pointer-events-none absolute inset-0 transition-opacity ${
          phase === "playing" && !cine ? "opacity-100" : "opacity-0"
        }`}
        style={{ zoom: hudZoom, "--hud-inset-x": `${hudInsetX}px` } as React.CSSProperties}
      >
        {/* Kuwait wall clock — the real hour on the corniche, which is
            not the game's own time of day. */}
        <div className="hud-safe-t hud-safe-r absolute flex flex-col items-end gap-2">
          <KuwaitClock />
          {isTouch && minimapButton}
        </div>

        {/* Area + progress */}
        <div className="hud-safe-t hud-safe-l absolute">
          <div className="grn-plate px-4 py-2">
            {/* The road, above the district. That order is the order a
                navigation display uses and the order a driver thinks
                in: which road, then which part of it. The game is named
                after a road and never used to say which one you were
                on. */}
            <div ref={roadRef} className="flex items-baseline gap-1.5">
              <span className="grn-label text-2xs text-sodium-400/90" />
              <span className="grn-ar text-xs text-white/85" lang="ar" />
            </div>
            <div ref={areaRef} className="flex items-baseline gap-2 text-xl leading-tight">
              <span className="grn-display tracking-wide" />
              <span className="grn-ar-display text-[0.95em] text-white/80" lang="ar" />
            </div>
            {/* What is COMING. The road line and the district line both
                name where you already are, which a driver can see out of
                the window; the only part of this plate that tells you
                something you cannot see yet is this one. */}
            <div ref={nextRef} className="grn-label mt-0.5 flex items-baseline gap-1.5 text-2xs">
              <span className="text-white/62" />
              <span className="text-white/85" />
              <span className="grn-ar text-xs text-white/85" lang="ar" />
              {/* normal-case, because grn-label uppercases everything and
                  a distance is not an abbreviation: "80 M" reads as a
                  unit symbol shouted, "80 m" reads as a distance. */}
              <span className="tnum normal-case text-sodium-400/85" />
            </div>
            <div ref={progressRef} className="grn-label tabular-nums mt-0.5 text-xs" />
            {/* The clock, and whether the night is still open.
                Racing runs midnight to 05:50 and nothing else on screen
                would tell you that — a player who flashes at a rival at
                six in the morning and gets nothing deserves to have been
                able to see why. */}
            <div className="mt-1.5 flex items-center gap-2">
              <GameClockDial hourRef={gameHourRef} minRef={gameMinRef} windowRef={gameWindowRef} />
              <div ref={clockRef} className="grn-label flex flex-col items-start gap-1 text-xs">
                <span className="tnum text-sm text-white/85" />
                <span className="rounded-sm px-1.5 py-px text-2xs" />
              </div>
            </div>
          </div>
          {onlineCount !== null && (
            <div className="grn-panel mt-2 inline-flex items-center gap-1.5 px-3 py-1">
              <span className="size-1.5 rounded-full bg-gulf-400 shadow-[0_0_8px_var(--color-gulf-400)]" />
              <span className="grn-label text-xs text-gulf-300">
                {onlineCount} cruising online
              </span>
            </div>
          )}

          {/* The run you are on. One at a time, in the order quests.ts
              lists them, which is the order a night goes in — a wall of
              six objectives is a checklist, and a checklist is not what
              anybody drives here for. Hidden until the hub is connected,
              and hidden again during a duel, where the SP bars own the
              screen. Starts hidden: display is set from the frame. */}
          <div
            ref={runBoxRef}
            style={{ display: "none" }}
            className="grn-panel mt-2 w-56 px-3 py-2 text-left"
          >
            <div className="flex items-baseline justify-between gap-2">
              <div ref={runNameRef} className="grn-label text-xs text-sodium-400" />
              <span ref={runLabelRef} className="tnum text-2xs text-white/85" />
            </div>
            <div ref={runHintRef} className="mt-0.5 text-2xs leading-4 text-white/72" />
            <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/12">
              <div
                ref={runBarRef}
                className="h-full rounded-full bg-sodium-400 transition-[width] duration-200"
                style={{ width: "0%" }}
              />
            </div>
          </div>
        </div>

        {/* Hub chat feed */}
        {feed.length > 0 && (
          <div className="grn-panel hud-safe-r absolute bottom-[calc(env(safe-area-inset-bottom)+16rem)] max-w-xs space-y-1 px-3 py-2 text-right text-xs">
            {feed.map((m) => (
              <p key={m.key} className="leading-4">
                <span className="font-bold text-gulf-300">{m.name}:</span>{" "}
                <span className="text-white/85">{m.text}</span>
              </p>
            ))}
          </div>
        )}

        {/* Battle SP bars */}
        <div
          ref={battleRef}
          className="absolute left-1/2 top-4 w-[min(560px,90vw)] -translate-x-1/2 opacity-0 transition-opacity"
        >
          <div className="mb-1.5 flex items-end justify-between">
            <span className="grn-label text-xs text-emerald-300 [text-shadow:0_0_8px_rgba(52,211,153,0.45)]">
              ▲ YOU SP <span className="grn-ar" lang="ar">أنت</span>
            </span>
            <span className="grn-label rival-ink text-xs text-rose-300 [text-shadow:0_0_8px_rgba(251,113,133,0.45)]">
              ▼ Rival SP
            </span>
          </div>
          <div className="grn-meter h-[18px] -skew-x-12">
            <div
              ref={playerBarRef}
              className="h-full bg-gradient-to-r from-emerald-600 via-emerald-400 to-emerald-200 shadow-[0_0_18px_rgba(52,211,153,0.85)] transition-[width] duration-150"
            />
          </div>
          <div className="grn-meter mt-2 h-[18px] -skew-x-12">
            <div
              ref={rivalBarRef}
              className="rival-bar h-full bg-gradient-to-r from-rose-700 via-rose-500 to-amber-300 shadow-[0_0_18px_rgba(244,63,94,0.85)] transition-[width] duration-150"
            />
          </div>
          <div
            ref={battleNameRef}
            className="grn-display mt-1.5 text-center text-sm tracking-[0.14em] text-white/90 [text-shadow:0_2px_10px_rgba(0,0,0,0.9)]"
          />
          <div
            ref={raceLeftRef}
            className="grn-label mt-1 text-center text-2xs tabular-nums [text-shadow:0_2px_10px_rgba(0,0,0,0.9)]"
          />
        </div>

        {/* Rival distance + flash prompt */}
        <div className="absolute left-1/2 top-24 -translate-x-1/2 text-center">
          <div
            ref={rivalInfoRef}
            className="grn-display tabular-nums text-base tracking-[0.16em] text-sodium-400 transition-opacity [text-shadow:0_2px_12px_rgba(0,0,0,0.95)]"
          />
          <div
            ref={flashRef}
            className="grn-display invisible mt-1.5 flex animate-pulse items-center justify-center gap-2.5 text-lg tracking-[0.14em] text-gulf-300 [text-shadow:0_0_11px_rgba(56,201,238,0.4),0_2px_10px_rgba(0,0,0,0.9)]"
          >
            <IconFlash size={20} />
            <span>FLASH 3&times; TO CHALLENGE</span>
            <span className="flash-pips" ref={pipsRef}>
              <i />
              <i />
              <i />
            </span>
          </div>
        </div>

        {/* Drift angle + style counter */}
        <div className="pointer-events-none absolute left-1/2 top-[66%] -translate-x-1/2">
          <div
            ref={driftRef}
            className="grn-display flex flex-col items-center gap-1.5 text-xl italic tracking-[0.14em] opacity-0 transition-opacity duration-300 [text-shadow:0_0_12px_rgba(56,201,238,0.32),0_2px_10px_rgba(0,0,0,0.9)]"
          >
            <span ref={driftTextRef} />
            <span className="drift-meter">
              <i ref={driftBarRef} />
            </span>
          </div>
          {/* Brakes, but only when they have something to say: wheels
              locked, anti-lock working, or pads going away with heat. */}
          <div
            ref={brakeRef}
            className="grn-display mt-1 text-center text-sm tracking-[0.2em] opacity-0 transition-opacity duration-200 [text-shadow:0_2px_10px_rgba(0,0,0,0.9)]"
          />
        </div>

        {/* First-run coaching, in-world */}
        {phase === "playing" && !result && <CoachHint state={coach} />}

        {/* Speed cluster: the rev counter with its shift lights and the
            fuel and NOS arcs on its flanks, the two readouts under it, and
            the bars that come and go (tow, boost, the pump) on a panel
            below. Sized by --tach-size, which .tach-cluster sets (and the
            Large HUD setting multiplies); the HUD zoom scales it with the
            window like everything else here. */}
        <div
          className={`tach-cluster hud-safe-l absolute select-none ${
            isTouch
              ? "hud-touch bottom-[calc(env(safe-area-inset-bottom)+7rem)]"
              : "bottom-[calc(env(safe-area-inset-bottom)+1.75rem)]"
          }`}
        >
          <RevCounter
            needleRef={needleRef}
            ringRef={shiftRingRef}
            limiterRef={limiterRef}
            highBeamRef={highBeamRef}
            ticksRef={ticksRef}
            redlineRef={redlineRef}
            rpmRef={rpmTextRef}
            speedRef={speedRef}
            gearRef={gearRef}
            sweepRef={sweepRef}
            ledsRef={ledsRef}
            fuelTrackRef={fuelTrackRef}
            fuelRef={fuelRef}
            nosArcRef={nosArcRef}
            nosTrackRef={nosTrackRef}
            nosRef={nosRef}
            fuelLabelRef={fuelLabelRef}
            nosPctRef={nosPctRef}
            speedUnit={settings?.speedUnit ?? "kmh"}
          />
          {/* The meters that come and go, on a ground of their own: a bar
              reading against tarmac at one moment and a lit shopfront the
              next has no fixed contrast at all. Same panel as the clock
              and the map, and as wide as the dial, so the cluster reads
              as one instrument. Hidden while none of them is up. */}
          <div
            ref={meterPanelRef}
            className="grn-panel mt-1.5 px-2.5 py-2"
            style={{ width: "var(--tach-size)", display: "none" }}
          >
          {/* The tow. Shown only while there is one, because a bar that
              reads zero nine tenths of the time teaches the eye to stop
              looking at it — and the whole reason this is on screen is
              to send the driver hunting for the wake. */}
          <div ref={towWrapRef} className="items-center gap-2" style={{ display: "none" }}>
            <span className="grn-label w-11 shrink-0 text-2xs text-sodium-300">Tow</span>
            <div className="grn-meter h-2 flex-1 -skew-x-12">
              <div
                ref={towRef}
                className="h-full bg-gradient-to-r from-sodium-600 to-sodium-300 shadow-[0_0_12px_rgba(245,165,36,0.75)]"
                style={{ width: "0%" }}
              />
            </div>
          </div>
          <div ref={boostWrapRef} className="mt-1 items-center gap-2" style={{ display: "none" }}>
            <span className="grn-label w-11 shrink-0 text-2xs text-gulf-300">Boost</span>
            <div className="grn-meter h-2 flex-1 -skew-x-12">
              <div
                ref={boostRef}
                className="h-full bg-gradient-to-r from-gulf-500 to-gulf-300 shadow-[0_0_12px_rgba(56,201,238,0.8)]"
                style={{ width: "0%" }}
              />
            </div>
          </div>
          <div
            ref={pumpRef}
            className="grn-label mt-1 text-2xs tracking-wide text-amber-300 transition-opacity"
            style={{ opacity: 0 }}
          />
          </div>
        </div>

        {/* Bottom-right stack: minimap pinned above the controls hint.
            One flex column rather than three independently-positioned
            panels, so they can never overlap at any viewport size and the
            hint disappearing on touch simply closes the gap. */}
        <div className="hud-safe-b hud-safe-r absolute flex flex-col items-end gap-2">
          <button
            onClick={toggleFullscreen}
            className="pointer-events-auto grn-panel px-2.5 py-1 font-display text-xs tracking-wide text-white/85 hover:bg-white/10"
            title={isFs ? "Exit fullscreen" : "Fullscreen"}
          >
            {isFs ? "⛶ exit" : "⛶ fullscreen"}
          </button>
          {/* The minimap is the way into the full one.
              A button rather than a key, and deliberately: every letter
              that means anything is already bound — m is mute, n is
              nitro, r is the radio, c the camera — and inventing a
              mnemonic-free one would be a shortcut nobody finds. Tapping
              the thing you want bigger is the gesture people already
              try, and it is the only version of this that works on a
              phone at all.
              Buffer outsized vs its CSS box so the HUD zoom can enlarge
              it on big screens without going soft. */}
          {!isTouch && minimapButton}
          <div
            className={`grn-info hud-hint px-3 py-2 text-right font-display text-xs leading-[1.35] ${
              isTouch ? "hidden" : ""
            } ${hintDone ? "hud-hint-gone" : ""}`}
          >
            W/↑ accelerate · S/↓ brake · A D steer · Space drift · N nitro
            <br />F flash · L high beam · C camera · Esc pause · M mute · B music · V voices
            <br />Tab · size up the driver alongside
            <br />T · quick chat, when there is somebody to say it to
          </div>
        </div>
      </div>

      {/* Size up the driver alongside — everything the game knows about
          them, before you commit to anything. Square, white, black: the
          one thing on this screen that is meant to be read rather than
          glanced at. */}
      {/* The same wheel for a thumb. There is no T on a phone, and a
          feature reachable only from a keyboard is a feature the touch
          half of the audience does not have. Only while the hub is
          connected and only while somebody is near enough to read it —
          the same two conditions the key is held to. */}
      {phase === "playing" && isTouch && nearby && !quickChat && !dossier && !cine && !result && (
        <div className="pointer-events-none absolute left-1/2 bottom-28 z-[21] -translate-x-1/2">
          <button
            onClick={() => setQuickChat(true)}
            className="grn-info pointer-events-auto px-3 py-1.5 font-display text-xs tracking-[0.08em]"
          >
            <IconChat size={14} className="-mt-0.5 mr-1 inline" /> <span className="grn-ar" lang="ar">دردشة</span>
          </button>
        </div>
      )}

      {phase === "playing" && canSizeUp && !dossier && !cine && !result && (
        <div className="pointer-events-none absolute left-1/2 top-24 z-[6] -translate-x-1/2">
          <button
            onClick={() => setDossier(engineRef.current?.sizeUpRival() ?? null)}
            className="grn-info pointer-events-auto px-3 py-1.5 font-display text-xs tracking-[0.08em]"
          >
            {isTouch ? "SIZE UP THE DRIVER" : "TAB · RB · SIZE UP THE DRIVER"}
          </button>
        </div>
      )}
      {/* Stopped in the painter's bay: one pill, clickable, so the touch
          half of the audience has the same door the keyboard does. */}
      {phase === "playing" && canPaint && !painterOpen && !dossier && !cine && !result && (
        <div className="pointer-events-none absolute left-1/2 top-36 z-[6] -translate-x-1/2">
          <button
            onClick={() => setPainterOpen(true)}
            className="grn-info pointer-events-auto px-3 py-1.5 font-display text-xs tracking-[0.08em]"
          >
            <IconPaint size={14} className="-mt-0.5 mr-1 inline" />
            {!isTouch && "P · "}PAINT SHOP <span className="grn-ar" lang="ar">صبغ</span>
          </button>
        </div>
      )}
      {dossier && (
        <div
          className="absolute inset-0 z-[24] flex items-center justify-center bg-black/55 px-4"
          onClick={() => setDossier(null)}
        >
          <div
            className="grn-info reveal w-full max-w-md p-5"
            onClick={(ev) => ev.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="grn-info-key text-2xs">
                  Legend {dossier.order} of {dossier.total} · <Flag code={dossier.flag} />
                </div>
                <div className="grn-display truncate text-3xl leading-none">{dossier.name}</div>
                <div className="grn-ar mt-1 text-lg leading-none" lang="ar">
                  {dossier.arabicName}
                </div>
              </div>
              {/* The crew's own emblem where the challenge card already
                  wears it — this panel just never picked it up. The one
                  nameless crew (the Ghost of the Gulf) carries no crest
                  by design, so it keeps the flat colour square instead
                  of drawing an emblem that would be a lie. */}
              {dossier.crest ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={teamLogoDataUrl(dossier.crest, 96, crewInitials(dossier.crew))}
                  alt=""
                  className="mt-1 size-11 shrink-0 border border-black"
                />
              ) : (
                <span
                  className="mt-1 size-8 shrink-0 border-2 border-black"
                  style={{ backgroundColor: `#${dossier.color.toString(16).padStart(6, "0")}` }}
                />
              )}
            </div>

            <div className="grn-info-rule mt-4 grid grid-cols-2 gap-x-5 gap-y-3 border-t pt-4">
              {(
                [
                  ["Crew", dossier.crew],
                  ["Turf", dossier.area],
                  ["Machine", dossier.car],
                  [
                    "Length",
                    dossier.lengthM ? `${dossier.lengthM.toFixed(2)} m` : "—",
                  ],
                  ["Top speed", `${dossier.topSpeedKmh} km/h`],
                  [
                    "Where",
                    `${Math.abs(dossier.gap)} m ${dossier.gap >= 0 ? "ahead" : "behind"}`,
                  ],
                ] as const
              ).map(([k, v]) => (
                <div key={k}>
                  <div className="grn-info-key text-2xs">{k}</div>
                  <div className="grn-display text-base leading-tight">{v}</div>
                </div>
              ))}
            </div>

            <div className="grn-info-rule mt-4 border-t pt-3 text-sm leading-6">
              &ldquo;{dossier.taunt}&rdquo;
            </div>
            <div className="mt-4 flex items-center justify-between gap-3">
              <span className="grn-info-key text-2xs">
                {dossier.beaten ? (
                  <span className="grn-info-accent">Beaten — rematch any time</span>
                ) : (
                  "Flash 3× to challenge"
                )}
              </span>
              <button
                onClick={() => setDossier(null)}
                className="grn-btn tap border-2 border-black px-4 py-1.5 text-xs font-bold text-black hover:bg-black hover:text-white"
              >
                CLOSE
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PvP: challenge the nearest online driver */}
      {phase === "playing" && nearby && !invite && !duelResult && !cine && (
        <div className="pointer-events-none absolute left-1/2 top-40 z-[6] -translate-x-1/2 text-center">
          <div className="grn-panel px-4 py-2">
            <div className="grn-label text-2xs text-gulf-300">Online driver</div>
            <div className="grn-display text-xl leading-tight">{nearby.name}</div>
            <div className="grn-label mt-0.5 text-2xs">
              {Math.abs(Math.round(nearby.dist))} m {nearby.dist >= 0 ? "ahead" : "behind"}
            </div>
            <div className="mt-2 flex items-center justify-center gap-1.5">
              <button
                onClick={() => {
                  // Cycle the stake through what you can actually cover
                  const bal = garage?.kd ?? 0;
                  const tiers = [0, ...WAGERS.filter((w) => w <= bal)];
                  const i = tiers.indexOf(wager);
                  setWager(tiers[(i + 1) % tiers.length] ?? 0);
                }}
                className="pointer-events-auto grn-btn border border-white/20 px-2.5 py-1.5 text-xs text-white/85 hover:bg-white/10"
                title="Cycle the stake"
              >
                ⇅
              </button>
              <button
                onClick={() => hubRef.current?.challengePlayer(nearby.id, wager)}
                className="pointer-events-auto grn-btn grn-btn-ghost px-4 py-1.5 text-xs"
              >
                CHALLENGE {wager > 0 ? `${wager} KD` : "PRIDE"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PvP: someone challenged you */}
      {invite && !cine && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/70 px-6 backdrop-blur-sm">
          <div className="grn-dialog w-full max-w-md px-9 py-8 text-center">
            <div className="grn-label text-xs text-gulf-300">Incoming challenge</div>
            <div className="grn-display mt-2 text-4xl italic">
              {invite.tag ? <span className="text-sodium-400">[{invite.tag}] </span> : null}
              {invite.name}
            </div>
            <div className="mt-2 text-sm text-white/85">
              wants to race you for{" "}
              <span className="grn-display text-lg text-sodium-400">
                {invite.wager > 0 ? `${invite.wager} KD` : "pride"}
              </span>
            </div>
            <div className="mt-6 flex gap-3">
              <button
                onClick={() => hubRef.current?.answerDuel(true)}
                className="grn-btn grn-btn-primary flex-1 py-3 text-lg"
              >
                ACCEPT — <span className="grn-ar" lang="ar">يلا</span>
              </button>
              <button
                onClick={() => {
                  hubRef.current?.answerDuel(false);
                  setInvite(null);
                }}
                className="grn-btn border border-white/20 px-6 py-3 text-sm text-white/85 hover:bg-white/10"
              >
                DECLINE
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PvP: result */}
      {duelResult && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center bg-black/55">
          <div className="grn-dialog px-12 py-9 text-center">
            <div
              className={`grn-display text-6xl italic ${
                duelResult.won
                  ? "text-emerald-400 [text-shadow:0_0_20px_rgba(52,211,153,0.45)]"
                  : "text-rose-500 [text-shadow:0_0_20px_rgba(244,63,94,0.45)]"
              }`}
            >
              {duelResult.won ? "DUEL WON" : "DUEL LOST"}
            </div>
            <div className="grn-label mt-3 text-xs">{duelResult.reason}</div>
            {duelResult.wager > 0 && (
              <div className="grn-display mt-2 text-2xl text-sodium-400">
                {duelResult.won ? "+" : "−"}
                {duelResult.wager} KD
              </div>
            )}
          </div>
        </div>
      )}

      {/* Challenge cards — both drivers revealed, rival answers */}
      {challenge && phase === "playing" && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center overflow-y-auto bg-black/70 px-4 py-6">
          <div className="grn-label text-xs tracking-[0.42em] text-gulf-300 [text-shadow:0_0_12px_rgba(56,201,238,0.36)]">
            Headlights flashed ×3 — <span className="grn-ar" lang="ar">التحدي</span>
          </div>
          <div className="mt-4 flex w-full max-w-3xl items-stretch justify-center gap-4">
            {[challenge.player, challenge.rival].map((d, i) => (
              <div
                key={i}
                className={`${i === 0 ? "card-in-left" : "card-in-right"} grn-panel flex-1 p-5 ${
                  i === 0
                    ? "border-emerald-400/60 shadow-[0_0_40px_-12px_rgba(52,211,153,0.6)]"
                    : "border-rose-400/60 shadow-[0_0_40px_-12px_rgba(244,63,94,0.6)]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`grn-label text-xs ${
                      i === 0 ? "text-emerald-300" : "text-rose-300"
                    }`}
                  >
                    {i === 0 ? "Challenger" : "Defender"}
                  </span>
                  <span
                    className="size-5 rounded-full border border-white/50 shadow-[0_0_12px_rgba(255,255,255,0.25)]"
                    style={{ backgroundColor: `#${d.color.toString(16).padStart(6, "0")}` }}
                  />
                </div>
                <div className="grn-display mt-2 text-3xl italic leading-none">{d.name}</div>
                {d.arabicName && (
                  <div className="grn-ar mt-1 text-lg text-white/75" lang="ar">{d.arabicName}</div>
                )}
                <div className="mt-4 space-y-1.5 border-t border-white/10 pt-3 text-sm">
                  <div className="flex items-baseline justify-between">
                    <span className="grn-label text-2xs">Level</span>
                    <span className="grn-display text-lg text-sodium-400">LV. {d.level}</span>
                  </div>
                  <div className="flex items-baseline justify-between">
                    <span className="grn-label text-2xs">Country</span>
                    <span className="font-semibold">
                      <Flag code={d.flag} />
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span className="grn-label text-2xs">Crew</span>
                    <span className="flex items-center gap-2 text-right text-sm font-semibold text-white/85">
                      {d.crew}
                      {/* The emblem beside the name it belongs to. Seven
                          of the eight crews have one; the Ghost of the
                          Gulf answers "???" to this question and wears
                          nothing, which is the character. */}
                      {d.crest && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={teamLogoDataUrl(d.crest, 96, crewInitials(d.crew))}
                          alt=""
                          className="h-7 w-7 shrink-0"
                        />
                      )}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="grn-label text-2xs">Car</span>
                    <span className="grn-display text-right text-base text-gulf-300">
                      {i === 0 ? getCar(raceCar).name : d.car}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-5 min-h-[9rem] w-full max-w-3xl text-center">
            {challenge.answer === null && !challenge.sent ? (
              <div className="grn-panel px-5 py-4 text-left">
                {/* Pick the machine */}
                <div className="grn-label text-2xs">
                  Your car — <span className="grn-ar" lang="ar">اختر سيارتك</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(garage?.cars ?? ["wain-special"]).map((id) => {
                    const c = getCar(id);
                    const on = raceCar === id;
                    return (
                      <button
                        key={id}
                        onClick={() => setRaceCar(id)}
                        className={`pointer-events-auto rounded-lg border px-3 py-1.5 text-left transition ${
                          on
                            ? "border-sodium-400 bg-sodium-500/15"
                            : "border-white/15 hover:border-white/35"
                        }`}
                      >
                        <div className="grn-display text-sm leading-tight">{c.name}</div>
                        <div className="grn-label text-2xs">{c.cls}</div>
                      </button>
                    );
                  })}
                </div>

                {/* Pick the length.
                    Above the stake, because it is the bigger decision: a
                    sprint and an all-nighter are different races in the
                    same car, and how much you are willing to put on it
                    follows from which one you picked. */}
                <div className="grn-label mt-4 text-2xs">
                  Distance — <span className="grn-ar" lang="ar">المسافة</span>
                  <span className="ml-2 text-white/66">
                    they usually run {distanceById(challenge.rivalDistance).km} km
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {RACE_DISTANCES.map((d) => (
                    <button
                      key={d.id}
                      onClick={() => setRaceDistance(d.id)}
                      title={d.blurb}
                      className={`pointer-events-auto grn-display rounded-lg border px-3.5 py-1.5 text-sm transition ${
                        raceDistance === d.id
                          ? "border-sodium-400 bg-sodium-500/20 text-sodium-300"
                          : "border-white/15 text-white/85 hover:border-white/35"
                      }`}
                    >
                      {d.km} KM
                      {d.id === challenge.rivalDistance && (
                        <span className="ml-1.5 text-2xs text-white/50">theirs</span>
                      )}
                    </button>
                  ))}
                </div>
                <p className="mt-1.5 text-2xs leading-4 text-white/55">
                  {distanceById(raceDistance).blurb} ·{" "}
                  {/* The Arabic half of the SENTENCE, not just the
                      length's name. This line used to print the English
                      explanation and then the Arabic word for "long",
                      which is a label standing in for a translation on
                      the one card in the game where the two languages
                      sit next to each other everywhere else. */}
                  <span className="grn-ar" lang="ar">
                    {distanceById(raceDistance).blurbAr}
                  </span>
                </p>

                {/* Pick the purse */}
                <div className="grn-label mt-4 text-2xs">
                  Stake — <span className="grn-ar" lang="ar">مبلغ السباق</span>
                  <span className="ml-2 text-white/66">
                    winner takes both · max {challenge.maxWager} KD
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {[0, ...WAGERS.filter((w) => w <= challenge.maxWager)].map((w) => (
                    <button
                      key={w}
                      onClick={() => setWager(w)}
                      className={`pointer-events-auto grn-display rounded-lg border px-3.5 py-1.5 text-sm transition ${
                        wager === w
                          ? "border-gulf-400 bg-gulf-500/20 text-gulf-300"
                          : "border-white/15 text-white/85 hover:border-white/35"
                      }`}
                    >
                      {w === 0 ? "PRIDE" : `${w} KD`}
                    </button>
                  ))}
                </div>

                <div className="mt-4 flex items-center gap-3">
                  <button
                    onClick={() => {
                      setChallenge((c) => (c ? { ...c, sent: true } : c));
                      engineRef.current?.confirmChallenge(wager, raceCar, raceDistance);
                    }}
                    className="pointer-events-auto grn-btn grn-btn-primary flex-1 py-3 text-lg"
                  >
                    SEND CHALLENGE — <span className="grn-ar" lang="ar">تحداه</span>
                  </button>
                  <button
                    onClick={() => {
                      engineRef.current?.cancelChallenge();
                      setChallenge(null);
                    }}
                    className="pointer-events-auto grn-btn border border-white/20 px-5 py-3 text-sm text-white/85 hover:bg-white/10"
                  >
                    BACK OFF
                  </button>
                </div>
              </div>
            ) : challenge.answer === null ? (
              <div className="grn-label animate-pulse text-base text-white/80">
                Awaiting response… <span className="grn-ar" lang="ar">ينتظر الرد</span>
              </div>
            ) : challenge.answer.accepted ? (
              <div>
                <div className="grn-display text-4xl italic text-emerald-400 [text-shadow:0_0_18px_rgba(52,211,153,0.5)]">
                  ACCEPTED — <span className="grn-ar" lang="ar">قبل التحدي</span> ✓
                </div>
                <div className="grn-label mt-1.5 text-xs text-sodium-400">
                  {challenge.answer.reason}
                </div>
              </div>
            ) : (
              <div>
                <div className="grn-display text-4xl italic text-rose-500 [text-shadow:0_0_18px_rgba(244,63,94,0.5)]">
                  REJECTED — <span className="grn-ar" lang="ar">رفض</span> ✕
                </div>
                <div className="mt-1.5 text-sm font-semibold text-white/85">
                  {challenge.answer.reason}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TXR-style VS splash on battle start */}
      {vsRival && phase === "playing" && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden bg-black/55">
          <div className="vs-slide-left w-[38%] text-right">
            {/* The poster voice, both scripts. This is the one screen
                in the game that exists only to shout, and it was set in
                the same face as the fuel gauge. */}
            <div className="grn-poster text-5xl text-emerald-300 [text-shadow:0_0_19px_rgba(52,211,153,0.5)] sm:text-6xl">
              YOU
            </div>
            <div className="grn-ar-poster mt-1 text-2xl text-white/80" dir="rtl" lang="ar">
              أنت
            </div>
          </div>
          <div className="vs-pop grn-poster mx-8 text-7xl text-sodium-400 [text-shadow:0_0_34px_rgba(245,165,36,0.9)] sm:text-8xl">
            VS
          </div>
          <div className="vs-slide-right w-[38%]">
            <div className="grn-poster text-4xl text-rose-400 [text-shadow:0_0_28px_rgba(244,63,94,0.85)] sm:text-5xl">
              {vsRival.name}
            </div>
            <div className="grn-ar-poster mt-1 text-2xl text-white/85" lang="ar">{vsRival.arabicName}</div>
            <div className="grn-label mt-2 text-xs">{vsRival.crew}</div>
            <div className="mt-2.5 text-sm italic text-white/85">&quot;{vsRival.taunt}&quot;</div>
          </div>
        </div>
      )}

      {/* On-screen controls (touch devices) */}
      {padsVisible && !settings?.ps5Pads && (
        <div
          className="absolute inset-x-0 bottom-0 z-[5] select-none px-[calc(env(safe-area-inset-left)+1rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)]"
          style={{ zoom: Math.max(1, hudZoom) }} // thumb targets grow, never shrink
        >
          <div className="flex items-end justify-between gap-4">
            <div className="flex gap-3">
              {([["\u25c0", -1], ["\u25b6", 1]] as const).map(([glyph, dir]) => (
                <button
                  key={glyph}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    engineRef.current?.setTouchInput({ steer: dir });
                  }}
                  onPointerUp={() => engineRef.current?.setTouchInput({ steer: 0 })}
                  onPointerCancel={() => engineRef.current?.setTouchInput({ steer: 0 })}
                  className="tap grn-panel grid size-[4.5rem] place-items-center text-2xl text-white/85 active:bg-white/20"
                  aria-label={dir < 0 ? "steer left" : "steer right"}
                >
                  {glyph}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                onPointerDown={() => engineRef.current?.touchFlash()}
                className="tap grn-panel grn-label px-5 py-3.5 text-2xs text-gulf-300 active:bg-gulf-500/25"
              >
                Flash
              </button>
              <button
                onPointerDown={() => engineRef.current?.toggleHighBeam()}
                className="tap grn-panel grn-label px-5 py-3.5 text-2xs text-sky-300 active:bg-sky-500/25"
                aria-label="high beam on or off"
              >
                High beam
              </button>
              <button
                onPointerDown={() => engineRef.current?.touchNos(true)}
                onPointerUp={() => engineRef.current?.touchNos(false)}
                onPointerCancel={() => engineRef.current?.touchNos(false)}
                className="tap grn-panel grn-label px-5 py-3.5 text-2xs text-indigo-300 active:bg-indigo-500/25"
              >
                NOS
              </button>
              <button
                onPointerDown={() => engineRef.current?.touchHorn(true)}
                onPointerUp={() => engineRef.current?.touchHorn(false)}
                onPointerCancel={() => engineRef.current?.touchHorn(false)}
                className="tap grn-panel grn-label px-5 py-3.5 text-2xs text-white/85 active:bg-white/20"
              >
                Horn
              </button>
            </div>

            <div className="flex gap-3">
              <button
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  engineRef.current?.touchDrift(true);
                }}
                onPointerUp={() => engineRef.current?.touchDrift(false)}
                onPointerCancel={() => engineRef.current?.touchDrift(false)}
                className="tap grn-panel grn-label grid size-[4.5rem] place-items-center text-2xs text-sodium-400 active:bg-sodium-500/25"
              >
                Drift
              </button>
              <button
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  engineRef.current?.setTouchInput({ brake: 1 });
                }}
                onPointerUp={() => engineRef.current?.setTouchInput({ brake: 0 })}
                onPointerCancel={() => engineRef.current?.setTouchInput({ brake: 0 })}
                className="tap grn-panel grn-label grid size-[4.5rem] place-items-center text-xs text-rose-300 active:bg-rose-500/25"
              >
                Brake
              </button>
              <button
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  engineRef.current?.setTouchInput({ throttle: 1 });
                }}
                onPointerUp={() => engineRef.current?.setTouchInput({ throttle: 0 })}
                onPointerCancel={() => engineRef.current?.setTouchInput({ throttle: 0 })}
                className="tap grn-panel grn-label grid size-[5.5rem] place-items-center text-xs text-emerald-300 active:bg-emerald-500/25"
              >
                Gas
              </button>
            </div>
          </div>
        </div>
      )}

      {/* On-screen controls in the PlayStation layout (settings: PS5 button
          layout). Same engine calls and the same bindings as the classic
          pads, placed where a DualSense puts them: L2 and R2 on the top
          corners, the face buttons on the right, the d-pad and stick on
          the left. Labels come from pads.ts, so they match a real pad. */}
      {padsVisible && settings?.ps5Pads && (
        <div
          className="absolute inset-x-0 bottom-0 z-[5] select-none px-[calc(env(safe-area-inset-left)+1rem)] pb-[calc(env(safe-area-inset-bottom)+7rem)]"
          style={{ zoom: Math.max(1, hudZoom) }}
        >
          <div className="flex items-start justify-between gap-3">
            <button
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                engineRef.current?.setTouchInput({ brake: 1 });
              }}
              onPointerUp={() => engineRef.current?.setTouchInput({ brake: 0 })}
              onPointerCancel={() => engineRef.current?.setTouchInput({ brake: 0 })}
              className="tap grn-panel grn-label px-5 py-2 text-2xs text-rose-300 active:bg-rose-500/25"
              aria-label="brake, L2"
            >
              L2 · Brake
            </button>
            <button
              onPointerDown={() => engineRef.current?.touchHorn(true)}
              onPointerUp={() => engineRef.current?.touchHorn(false)}
              onPointerCancel={() => engineRef.current?.touchHorn(false)}
              className="tap grn-panel grn-label px-3 py-2 text-2xs text-white/85 active:bg-white/20"
              aria-label="horn, L1"
            >
              L1 · Horn
            </button>
            <button
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                engineRef.current?.setTouchInput({ throttle: 1 });
              }}
              onPointerUp={() => engineRef.current?.setTouchInput({ throttle: 0 })}
              onPointerCancel={() => engineRef.current?.setTouchInput({ throttle: 0 })}
              className="tap grn-panel grn-label px-5 py-2 text-2xs text-emerald-300 active:bg-emerald-500/25"
              aria-label="gas, R2"
            >
              R2 · Gas
            </button>
          </div>

          <div className="mt-3 flex items-end justify-between gap-3">
            <div className="flex flex-col items-center gap-2">
              <button
                onPointerDown={() => engineRef.current?.toggleHighBeam()}
                className="tap grn-panel grn-label grid size-11 place-items-center text-xs text-sky-300 active:bg-sky-500/25"
                aria-label="high beam on or off, D-pad up"
              >
                ↑
              </button>
              <div className="flex gap-2">
                {([["\u25c0", -1, "steer left, left stick"], ["\u25b6", 1, "steer right, left stick"]] as const).map(([glyph, dir, label]) => (
                  <button
                    key={glyph}
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      engineRef.current?.setTouchInput({ steer: dir });
                    }}
                    onPointerUp={() => engineRef.current?.setTouchInput({ steer: 0 })}
                    onPointerCancel={() => engineRef.current?.setTouchInput({ steer: 0 })}
                    className="tap grn-panel grid size-12 place-items-center text-xl text-white/85 active:bg-white/20"
                    aria-label={label}
                  >
                    {glyph}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 grid-rows-3 gap-1.5 place-items-center">
              <span />
              <span className="grn-label text-2xs text-emerald-300/60">△</span>
              <span />
              <button
                onPointerDown={() => engineRef.current?.touchFlash()}
                className="tap grn-panel grn-label grid size-12 place-items-center text-base text-red-300 active:bg-red-500/25"
                aria-label="flash to challenge, square"
              >
                □
              </button>
              <span />
              <button
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  engineRef.current?.touchDrift(true);
                }}
                onPointerUp={() => engineRef.current?.touchDrift(false)}
                onPointerCancel={() => engineRef.current?.touchDrift(false)}
                className="tap grn-panel grn-label grid size-12 place-items-center text-base text-rose-200 active:bg-rose-500/25"
                aria-label="drift or handbrake, circle"
              >
                ○
              </button>
              <span />
              <button
                onPointerDown={() => engineRef.current?.touchNos(true)}
                onPointerUp={() => engineRef.current?.touchNos(false)}
                onPointerCancel={() => engineRef.current?.touchNos(false)}
                className="tap grn-panel grn-label grid size-12 place-items-center text-base text-indigo-300 active:bg-indigo-500/25"
                aria-label="NOS, cross"
              >
                ✕
              </button>
              <span />
            </div>
          </div>
        </div>
      )}

      {/* THE QUICK CHAT WHEEL.
          Bottom centre, pointer-events only on the buttons themselves,
          and NO backdrop: every other modal in here dims the scene
          because the game is paused behind it, and this one is open
          while the player is doing 180 down the corniche. Dimming the
          road to pick a greeting is how you put somebody into a barrier.
          Short and wide for the same reason — it sits under the racing
          line rather than across it. */}
      {quickChat && phase === "playing" && (
        <div className="pointer-events-none absolute inset-x-0 bottom-28 z-[22] flex justify-center px-4">
          <div className="grn-panel pointer-events-auto max-w-2xl px-3 py-2.5">
            <div className="grn-label mb-2 text-center text-2xs text-gulf-300">
              QUICK CHAT · <span className="grn-ar" lang="ar">دردشة سريعة</span> · 1–8, ESC to close
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {QUICK_CHAT.map((line, i) => (
                <button
                  key={line.en}
                  onClick={() => sendQuickChat(i)}
                  className="grn-btn flex items-center gap-2 border border-white/15 px-2.5 py-2 text-left hover:bg-white/10"
                >
                  <span className="grn-display text-2xs text-sodium-400">{i + 1}</span>
                  <span className="min-w-0">
                    {/* Arabic first: it is the language of the road this
                        game is set on, and the Latin is the gloss. Both
                        go out in one string — see QUICK_CHAT. */}
                    <span className="grn-ar block truncate text-xs text-white/90" lang="ar" dir="rtl">
                      {line.ar}
                    </span>
                    <span className="block truncate text-2xs text-white/55">{line.en}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Center message toast */}
      {message && phase === "playing" && (
        <div className="pointer-events-none absolute left-1/2 top-1/3 w-[min(640px,92vw)] -translate-x-1/2 text-center">
          <div className="grn-display text-xl leading-tight [text-shadow:0_4px_20px_rgba(0,0,0,0.95)] sm:text-3xl">
            {message.title}
          </div>
          {message.sub && (
            <div className="mt-1.5 text-sm font-medium text-white/75 [text-shadow:0_2px_10px_rgba(0,0,0,0.9)]">
              {message.sub}
            </div>
          )}
        </div>
      )}

      {/* Menu */}
      {phase === "menu" && (
        <div
          className="comfort-scope screen-in absolute inset-0 z-10"
          style={{ background: "var(--color-night-950)" }}
        >
          {/* Plain background for players. The scene (canvas and the scrim
              that keeps the menu legible over it) is mounted only when a
              capture tool or test has asked for it: see menuScene. */}
          {menuScene && (
            <>
              <canvas ref={attractRef} className="attract-canvas" aria-hidden />
              <div className="menu-scrim" aria-hidden />
            </>
          )}
          <div className="safe-pad absolute inset-0 overflow-y-auto">
          <div className="menu-shell relative mx-auto flex min-h-full w-full max-w-3xl flex-col">
            {/* Driver bar — who you are, what you have, how far you are.
                First slot of the staged reveal: the screen assembles
                top-down, in the order you would read it. The steps are
                short on purpose — this screen is returned to after every
                garage visit and every race, so an entrance that is a
                pleasure once is a toll the twentieth time. */}
            <div
              className="grn-panel reveal flex items-center gap-3 px-3 py-2.5"
              style={{ ["--d" as string]: "0ms" }}
            >
              <div
                className="grid size-11 shrink-0 place-items-center rounded-xl border border-sodium-500/50 bg-sodium-500/15"
                aria-label="Driver"
              >
                <IconDriver size={24} className="text-sodium-400" />
              </div>
              <div className="grid size-11 shrink-0 place-items-center rounded-xl border border-sodium-500/50 bg-sodium-500/15">
                <span className="grn-display tnum text-lg leading-none text-sodium-400">
                  {lvl.level}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="grn-display truncate text-sm text-white">
                    {rank.en}{" "}
                    <span className="grn-ar hidden text-white/74 sm:inline" lang="ar">{rank.ar}</span>
                  </span>
                  <span className="grn-label tnum shrink-0 text-2xs text-white/85">
                    {lvl.into}/{lvl.need} XP
                  </span>
                </div>
                <div className="grn-meter mt-1 h-2">
                  <div
                    className="xp-fill h-full bg-gradient-to-r from-gulf-500 to-gulf-300"
                    style={{ width: `${Math.round(lvl.pct * 100)}%` }}
                  />
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="grn-label text-2xs text-white/85">Balance</div>
                <div className="grn-display tnum text-lg leading-tight text-sodium-400">
                  {num(garage?.kd ?? 0)}
                  <span className="ml-0.5 text-2xs text-white/74">KD</span>
                </div>
              </div>
              <button
                onClick={() => setSettingsOpen(true)}
                aria-label="Settings"
                className="tap grid shrink-0 place-items-center rounded-xl border border-white/15 text-white/85 hover:bg-white/10"
              >
                <IconGear size={18} />
              </button>
            </div>

            <div className="menu-grid">
             <div className="menu-col">
            {/* Title */}
            <div
              className="menu-title reveal mt-5 text-center sm:mt-7"
              style={{ ["--d" as string]: `${MENU_TITLE_AT}ms` }}
            >
              {/* The strapline, un-haloed. It used to carry a 20px cyan
                  glow while the title under it carried nothing, which put
                  the brightest thing on the screen on the smallest line.
                  It is a caption and it should read as one — the press
                  lockup sets this same line in dim paper white for the
                  same reason.

                  No text colour class here, because one would be a lie:
                  .grn-label declares its own colour and is emitted after
                  Tailwind's utilities, so it wins. Measured, this line
                  computes to white at 62% — it was carrying text-gulf-400
                  and has never once been cyan. The glow was the only cyan
                  on it, and the glow is what has gone. */}
              {/* The game's mark, above its name. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={assetUrl("/images/brand/night-racers-mark.svg")} alt="" width={56} height={56} className="menu-mark mx-auto mb-3 block size-14" />
              <div ref={straplineRef} className="grn-label text-xs tracking-[0.45em]">
                The road is yours after midnight
              </div>
              <h1
                ref={wordmarkRef}
                className="grn-display menu-wordmark mt-1.5 inline-block text-[clamp(2.4rem,12vw,5rem)] italic leading-[0.88]"
              >
                NIGHT{" "}
                {/* The lamp strikes once the title has arrived, not
                    while it is still moving — see wm-strike. */}
                <span
                  className="wm-lit"
                  style={{ ["--d" as string]: `${MENU_TITLE_AT + 260}ms` }}
                >
                  RACERS
                </span>
              </h1>
              <div className="grn-ar mt-1.5 text-lg text-white/85" dir="rtl" lang="ar">
                متسابقو الليل
              </div>
              {/* Whether racing is open, on the screen where you decide
                  to press START. The window is the rule the whole night
                  runs on, and the menu was the one place that never said
                  it — a player who pressed START at 6am found out from
                  the road. Same clock the world runs on: Kuwait's, by
                  IANA zone, never the browser's. */}
              {kwNow && (
                <div className="grn-label mt-2.5 inline-flex items-center gap-2 rounded-full border border-white/12 bg-black/30 px-3 py-1 text-2xs">
                  <span className="tnum text-white/85">
                    {String(kwNow.getHours()).padStart(2, "0")}:
                    {String(kwNow.getMinutes()).padStart(2, "0")}
                  </span>
                  {/* 62%, not 40%. This says WHICH clock the time beside
                      it is on — Kuwait's, never the browser's — which is
                      the whole reason the pill exists, and at white/40
                      over this pill's bg-black/30 it composited to
                      #666 on black: 3.66:1, under the 4.5:1 floor.
                      Dropping the override lets it take .grn-label's own
                      62%, which keeps it quieter than the 85% time next
                      to it — the hierarchy was right, the bottom of it
                      was just below the legibility floor. */}
                  <span>UTC+3</span>
                  {racingOpenNow() ? (
                    <span className="text-emerald-300">racing open · until 05:50</span>
                  ) : (
                    <span className="text-white/62">racing returns at midnight</span>
                  )}
                  {onlineNow !== null && onlineNow > 0 && (
                    <span className="text-gulf-300">
                      · {onlineNow} cruising
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Career stats — the returning-player payoff */}
            {career && career.races > 0 && (
              <div className="mt-4 grid grid-cols-4 gap-2">
                {[
                  { k: "Races", v: String(career.races), u: "" },
                  { k: "Wins", v: String(career.wins), u: "" },
                  // Every other place this exact stat is shown — the
                  // rival dossier, the post-race results screen — says
                  // km/h. This was the one bare number on the menu.
                  { k: "Top speed", v: career.topSpeed ? `${career.topSpeed}` : "—", u: career.topSpeed ? "km/h" : "" },
                  { k: "Best lap", v: career.bestLapMs ? formatLap(career.bestLapMs) : "—", u: "" },
                ].map((x) => (
                  <div
                    key={x.k}
                    className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-2 text-center"
                  >
                    <div className="grn-display tnum text-base leading-tight text-white">
                      {x.v}
                      {x.u && <span className="ml-0.5 text-2xs text-white/85">{x.u}</span>}
                    </div>
                    <div className="grn-label text-2xs text-white/85">{x.k}</div>
                  </div>
                ))}
              </div>
            )}

             </div>

             <div className="menu-col">
            {/* Next race — the one thing the menu is for */}
            <div className="grn-dialog mt-5 p-4 sm:p-5">
              <div className="flex items-center justify-between">
                <span className="grn-label text-2xs text-gulf-400">
                  {beaten >= RIVALS.length ? "Career complete" : "Next race"}
                </span>
                <span className="grn-label tnum text-2xs text-white/85">
                  {beaten} / {RIVALS.length} legends beaten
                </span>
              </div>
              {beaten >= RIVALS.length ? (
                <div className="mt-2 flex items-center gap-3">
                  <IconCrown size={30} className="text-sodium-400" />
                  <div>
                    <div className="grn-display text-xl text-sodium-400">King of Gulf Road</div>
                    <div className="text-xs text-white/55">
                      Every street is yours — run it back for the times.
                    </div>
                  </div>
                </div>
              ) : (
                <div className="mt-2 flex items-center gap-3">
                  {/* The rival's racing number, on their own paint.
                      This was a bare gradient swatch, and on a rival
                      with dark bodywork it rendered as an empty grey
                      box — the one obviously unfinished thing on the
                      screen. The number is the same one their car
                      actually wears on its doors, so the card and the
                      machine you are about to meet agree. */}
                  {/* text-lg, not text-[1.05rem]. 1.05rem renders at
                      16.8px, which is 5% from the text-base beside it and
                      7% from text-lg — close enough to either that it
                      reads as one of them set slightly wrong rather than
                      as a size of its own. It was the only hand-typed
                      size left in the static scale, and check:type fails
                      on steps under 8% now so it cannot come back. 18px
                      of condensed display in a 44px plate is also the
                      proportion a real racing number is painted at. */}
                  <span
                    className="grn-display tnum relative grid size-11 shrink-0 place-items-center rounded-lg border border-white/20 text-lg leading-none"
                    style={plate(RIVALS[beaten].bodyColor)}
                    aria-hidden
                  >
                    {20 + beaten}
                  </span>
                  <div
                    className="min-w-0"
                    title={`${RIVALS[beaten].name} — ${RIVALS[beaten].arabicName}`}
                  >
                    {/* English and Arabic each on their own line, the way
                        the dossier and the challenge card already show a
                        rival — not sharing one truncate box. Sharing one
                        meant a long English name pushed the Arabic name
                        past the ellipsis: CSS truncates from the END of
                        the box, so the second name was what vanished,
                        with no way to recover it. */}
                    <div className="grn-display truncate text-xl text-white">
                      {RIVALS[beaten].name}
                    </div>
                    <div className="grn-ar truncate text-white/75" lang="ar">
                      {RIVALS[beaten].arabicName}
                    </div>
                    <div className="truncate text-xs text-white/55">
                      {RIVALS[beaten].crew} · {RIVALS[beaten].area} ·{" "}
                      {/* Their signature distance — the ladder's
                          difficulty curve in a number the player can
                          read from the menu. */}
                      {distanceById(RIVALS[beaten].distance).km} km
                    </div>
                  </div>
                  <div className="ml-auto shrink-0 text-right">
                    <div className="grn-label text-2xs text-white/85">Prize</div>
                    <div className="grn-display tnum text-base text-sodium-400">
                      {num(400 + beaten * 300)} KD
                    </div>
                  </div>
                </div>
              )}

              {/* Roster progress */}
              <div className="mt-3 flex gap-1" aria-label="Career progress">
                {RIVALS.map((r, i) => (
                  <span
                    key={r.id}
                    title={r.name}
                    className={`h-1.5 flex-1 rounded-full ${
                      i < beaten
                        ? "bg-sodium-400"
                        : i === beaten
                          ? "bg-gulf-400"
                          : "bg-white/15"
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* The menu itself. Each row takes its own slot, so the list
                lands as a list rather than as a block — and START ENGINE,
                which is what the screen is for, is the first one there. */}
            <nav className="mt-5 flex flex-col gap-1.5" aria-label="Main menu">
              {menuItems.map((it, i) => (
                <button
                  key={it.key}
                  onClick={it.run}
                  onMouseEnter={() => setMenuSel(i)}
                  onFocus={() => setMenuSel(i)}
                  aria-current={i === menuSel ? "true" : undefined}
                  style={{ ["--d" as string]: `${MENU_ROWS_AT + i * MENU_ROW_STEP}ms` }}
                  className={`menu-item reveal tap ${i === menuSel ? "is-sel" : ""} ${
                    i === 0 ? "is-primary" : ""
                  } ${it.minor ? "is-minor" : ""}`}
                >
                  <span className="menu-item-caret" aria-hidden>
                    ▸
                  </span>
                  <span className="menu-item-icon" aria-hidden>
                    {(() => {
                      const Ico = ICONS[it.icon];
                      return <Ico size={24} />;
                    })()}
                  </span>
                  <span className="min-w-0 flex-1 text-left">
                    <span className="menu-item-label">{it.label}</span>{" "}
                    <span className="grn-ar text-white/74" lang="ar">{it.ar}</span>
                    {!it.minor && <span className="menu-item-hint">{it.hint}</span>}
                  </span>
                </button>
              ))}
            </nav>
            {!isTouch && (
              <div
                className="grn-label reveal mt-2 text-center text-2xs text-white/62"
                style={{
                  ["--d" as string]: `${MENU_ROWS_AT + menuItems.length * MENU_ROW_STEP}ms`,
                }}
              >
                ↑ ↓ to choose · Enter to select
              </div>
            )}

             </div>
            </div>

            <div className="mt-auto flex items-center justify-between pt-4">
              <span className="grn-label text-2xs text-white/58">
                {carName(garage) && (
                  <>
                    {carName(garage)}{" "}
                    <span className="grn-ar text-white/55" lang="ar">في الكراج</span>
                  </>
                )}
              </span>
              <span className="flex items-center gap-3">
                {runsDone !== null && (
                  <span className="grn-label tnum text-2xs text-white/58">
                    {runsDone}/{QUESTS.length} runs{" "}
                    <span className="grn-ar text-white/50" lang="ar">مشاوير</span>
                  </span>
                )}
                <a
                  href="/hub"
                  className="grn-label text-2xs text-gulf-300 underline-offset-4 hover:underline"
                >
                  Online hub →
                </a>
              </span>
            </div>
          </div>
          </div>
        </div>
      )}

      {/* Credits */}
      {creditsOpen && (
        <div className="safe-pad absolute inset-0 z-40 overflow-y-auto menu-backdrop">
          <div className="mx-auto max-w-xl">
            <div className="flex items-center justify-between">
              <div>
                <div className="grn-label text-xs tracking-[0.42em] text-gulf-400">
                  Credits
                </div>
                <h2 className="grn-display mt-1 text-4xl italic">
                  <span className="grn-ar" lang="ar">شكر وتقدير</span>
                </h2>
              </div>
              <button
                onClick={() => setCreditsOpen(false)}
                className="tap grn-btn bg-white px-6 py-2.5 text-sm text-black hover:bg-white/85"
              >
                BACK
              </button>
            </div>

            <div className="grn-dialog mt-5 p-4 sm:p-5">
              <div className="grn-display text-2xl italic">
                NIGHT <span className="text-sodium-400">RACERS</span>
              </div>
              <div className="grn-ar mt-1 text-base text-white/85" dir="rtl" lang="ar">
                متسابقو الليل
              </div>
              <p className="mt-3 text-sm leading-relaxed text-white/75">
                A midnight racer set on the Gulf Road — the corniche from
                Sharq to Salmiya, its sodium lamps, its water towers and the
                traffic you have to read your way through. Every car, character
                and building here is drawn in code: there is no art package to
                download, and nothing in it is traced from a real marque.
              </p>
            </div>

            {[
              {
                h: "Built with",
                ar: "مبني على",
                rows: [
                  ["three.js", "WebGL scene graph, post-processing and PMREM lighting"],
                  ["Next.js + React", "The shell, the HUD and the menus"],
                  ["Web Audio API", "Every engine, tyre, wind and radio voice, synthesised live"],
                  ["Blender", "The high-resolution car shells and wheels, swapped in at runtime"],
                ],
              },
              {
                h: "Typefaces",
                ar: "الخطوط",
                rows: [
                  ["IBM Plex Sans Arabic", "Interface and HUD"],
                  ["Cairo", "Display and headings"],
                  ["Noto Naskh Arabic", "Road signage"],
                ],
              },
              {
                h: "Ports",
                ar: "النسخ",
                rows: [
                  ["Unreal Engine 5", "Code-only port, generated from the same handling data"],
                  ["Unity", "Code-only port, kept in parity by contract tests"],
                ],
              },
            ].map((sec) => (
              <div key={sec.h} className="grn-dialog mt-3 p-4 sm:p-5">
                <div className="flex items-baseline justify-between">
                  <span className="grn-label text-2xs text-gulf-400">{sec.h}</span>
                  <span className="grn-ar text-sm text-white/62" lang="ar">{sec.ar}</span>
                </div>
                <dl className="mt-2 space-y-2">
                  {sec.rows.map(([k, v]) => (
                    <div key={k}>
                      <dt className="grn-display text-base text-white">{k}</dt>
                      <dd className="text-xs text-white/74">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}

            <div className="grn-label mt-5 pb-4 text-center text-2xs text-white/58">
              Made for the road between Sharq and Salmiya
            </div>
          </div>
        </div>
      )}

      {/* Settings */}
      {settingsOpen && settings && (
        <div className="comfort-scope safe-pad absolute inset-0 z-30 overflow-y-auto menu-backdrop">
          <div className="mx-auto max-w-xl">
            <div className="flex items-center justify-between">
              <div>
                <div className="grn-label text-xs tracking-[0.42em] text-gulf-400">
                  Settings
                </div>
                <h2 className="grn-display mt-1 text-4xl italic">
                  <span className="grn-ar" lang="ar">الإعدادات</span>
                </h2>
              </div>
              <button
                onClick={() => setSettingsOpen(false)}
                className="tap grn-btn bg-white px-6 py-2.5 text-sm text-black hover:bg-white/85"
              >
                DONE
              </button>
            </div>

            <CloudChip />
            <AccountPanel />

            {/* Accessibility */}
            <h3 className="grn-label mt-7 border-b border-white/10 pb-2 text-xs">
              Accessibility · <span className="grn-ar" lang="ar">إمكانية الوصول</span>
            </h3>
            <div className="mt-3 space-y-2">
              {(
                [
                  ["reducedMotion", "Reduced motion", "Stops splashes, pulses and camera shake"],
                  ["colorBlindSafe", "Colour-blind safe", "Rival markers stop using the red/green pair"],
                  ["largeHud", "Large HUD", "Bigger speed, gauges and prompts"],
                  ["haptics", "Haptics", "Vibrate on impacts, challenges and rewards"],
                ] as const
              ).map(([key, label, hint]) => (
                <button
                  key={key}
                  onClick={() => updateSetting(key, !settings[key])}
                  role="switch"
                  aria-checked={settings[key]}
                  className="tap grn-panel flex w-full items-center justify-between gap-4 p-4 text-left transition hover:border-white/30"
                >
                  <span>
                    <span className="grn-display block text-lg leading-tight">{label}</span>
                    <span className="text-xs text-white/74">{hint}</span>
                  </span>
                  <span
                    className={`relative h-7 w-12 shrink-0 rounded-full transition ${
                      settings[key] ? "bg-emerald-500/80" : "bg-white/15"
                    }`}
                  >
                    <span
                      className={`absolute top-1 size-5 rounded-full bg-white transition-all ${
                        settings[key] ? "left-6" : "left-1"
                      }`}
                    />
                  </span>
                </button>
              ))}
            </div>

            {/* Comfort: the menus and the garage in dark or light colours.
                The race HUD and the scene stay as they are. */}
            <h3 className="grn-label mt-7 border-b border-white/10 pb-2 text-xs">
              Comfort · <span className="grn-ar" lang="ar">الراحة</span>
            </h3>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {(
                [
                  ["dark", "Dark"],
                  ["light", "Light"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  data-comfort-option={id}
                  onClick={() => updateSetting("comfort", id)}
                  aria-pressed={settings.comfort === id}
                  className={`tap grn-panel flex items-center justify-center px-3 py-3 transition ${
                    settings.comfort === id
                      ? "border-sodium-400/80 bg-sodium-500/10 text-white"
                      : "text-white/85 hover:border-white/30"
                  }`}
                >
                  <span className="grn-display text-base">{label}</span>
                </button>
              ))}
            </div>

            {/* The instrument cluster: its backlight, and what the speed
                reads in. */}
            <h3 className="grn-label mt-7 border-b border-white/10 pb-2 text-xs">
              HUD · <span className="grn-ar" lang="ar">لوحة العدادات</span>
            </h3>
            <div className="grn-label mt-3 text-2xs text-white/66">Cluster</div>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {(
                [
                  ["sodium", "Sodium", "#f5a524"],
                  ["ice", "Ice", "#5cc8ff"],
                  ["neon", "Neon", "#3dff9e"],
                ] as const satisfies readonly (readonly [ClusterTheme, string, string])[]
              ).map(([id, label, lamp]) => (
                <button
                  key={id}
                  data-cluster-theme-option={id}
                  onClick={() => updateSetting("clusterTheme", id)}
                  aria-pressed={settings.clusterTheme === id}
                  className={`tap grn-panel flex items-center justify-center gap-2 px-3 py-3 transition ${
                    settings.clusterTheme === id
                      ? "border-sodium-400/80 bg-sodium-500/10 text-white"
                      : "text-white/85 hover:border-white/30"
                  }`}
                >
                  <span
                    className="size-3 shrink-0 rounded-full"
                    style={{ background: lamp, boxShadow: `0 0 8px ${lamp}` }}
                  />
                  <span className="grn-display text-base">{label}</span>
                </button>
              ))}
            </div>
            <div className="grn-label mt-3 text-2xs text-white/66">Speed</div>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {(
                [
                  ["kmh", "km/h"],
                  ["mph", "mph"],
                ] as const satisfies readonly (readonly [SpeedUnit, string])[]
              ).map(([id, label]) => (
                <button
                  key={id}
                  data-speed-unit-option={id}
                  onClick={() => updateSetting("speedUnit", id)}
                  aria-pressed={settings.speedUnit === id}
                  className={`tap grn-panel px-3 py-3 text-center transition ${
                    settings.speedUnit === id
                      ? "border-sodium-400/80 bg-sodium-500/10 text-sodium-400"
                      : "text-white/85 hover:border-white/30"
                  }`}
                >
                  <span className="grn-display text-base">{label}</span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-white/85">
              The race car&apos;s red cluster stays red under every theme. Speed on the HUD only —
              records and the garage stay in km/h.
            </p>

            {/* Quality */}
            <h3 className="grn-label mt-7 border-b border-white/10 pb-2 text-xs">
              Graphics · <span className="grn-ar" lang="ar">الرسومات</span>
            </h3>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {(["auto", "ultra", "high", "balanced", "battery"] as const).map((q) => (
                <button
                  key={q}
                  onClick={() => updateSetting("quality", q)}
                  className={`tap grn-panel px-3 py-3 text-center capitalize transition ${
                    settings.quality === q
                      ? "border-sodium-400/80 bg-sodium-500/10 text-sodium-400"
                      : "text-white/85 hover:border-white/30"
                  }`}
                >
                  <span className="grn-display text-base">{q}</span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-white/85">
              Auto measures your frame rate for six seconds and drops glow and shadows if the
              device can&apos;t hold it; Balanced and Battery also cap Native. This tier is the
              effects — the resolution below is the pixels, and a resolution you choose there is
              held whatever the tier would have done.
            </p>

            {/* Resolution */}
            <h3 className="grn-label mt-7 border-b border-white/10 pb-2 text-xs">
              Resolution · <span className="grn-ar" lang="ar">الدقة</span>
            </h3>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {RESOLUTIONS.map((r) => (
                <button
                  key={String(r.value)}
                  onClick={() => updateSetting("resolution", r.value)}
                  className={`tap grn-panel px-3 py-3 text-center transition ${
                    settings.resolution === r.value
                      ? "border-sodium-400/80 bg-sodium-500/10 text-sodium-400"
                      : "text-white/85 hover:border-white/30"
                  }`}
                >
                  <span className="grn-display block text-base leading-tight">{r.label}</span>
                  <span className="mt-0.5 block text-2xs leading-tight text-white/66">
                    {r.hint}
                  </span>
                </button>
              ))}
            </div>
            {/* What you actually got, which is not always what you asked
                for: the window is smaller than the panel outside
                fullscreen, and every GL stack has a ceiling. */}
            {renderInfo && (
              <div className="grn-panel mt-3 p-3.5">
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                  <span className="grn-label text-2xs">Rendering at</span>
                  <span className="grn-display tnum text-lg leading-none text-sodium-400">
                    {formatBuffer(renderInfo.buffer[0], renderInfo.buffer[1])}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-white/85">
                  <span>
                    Window{" "}
                    <span className="tnum text-white/85">
                      {formatBuffer(renderInfo.css[0], renderInfo.css[1])}
                    </span>
                  </span>
                  <span>
                    Display{" "}
                    <span className="tnum text-white/85">
                      {formatBuffer(renderInfo.display[0], renderInfo.display[1])}
                    </span>
                  </span>
                  <span>
                    <span className="tnum text-white/85">
                      {(
                        (renderInfo.buffer[0] * renderInfo.buffer[1]) /
                        1e6
                      ).toFixed(1)}
                    </span>{" "}
                    megapixels a frame
                  </span>
                </div>
                {!renderInfo.fullscreen &&
                  renderInfo.buffer[1] < renderInfo.display[1] &&
                  settings.resolution === "native" && (
                    <button
                      onClick={toggleFullscreen}
                      className="grn-btn tap mt-3 border border-white/15 px-4 py-2 text-xs text-white/75 hover:bg-white/10"
                    >
                      Go fullscreen for the panel&apos;s full{" "}
                      <span className="tnum">{renderInfo.display[1]}</span> lines
                    </button>
                  )}
              </div>
            )}
            <p className="mt-2 text-xs text-white/85">
              Native is one rendered pixel per pixel of your display — 4K on a 4K panel, and only
              in fullscreen. The rest are fixed line counts fitted to your window&apos;s shape, so
              4K really is 2160 lines whatever size the window is: pick it above your display to
              supersample, below it to buy frames. A chosen resolution is held exactly and the
              frame-rate governor will not move it.
            </p>

            {/* Camera */}
            <h3 className="grn-label mt-7 border-b border-white/10 pb-2 text-xs">
              Camera · <span className="grn-ar" lang="ar">الكاميرا</span>
            </h3>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {VIEWS.map((v) => (
                <button
                  key={v.value}
                  onClick={() => updateSetting("cameraView", v.value)}
                  className={`tap grn-panel px-3 py-3 text-center transition ${
                    settings.cameraView === v.value
                      ? "border-sodium-400/80 bg-sodium-500/10 text-sodium-400"
                      : "text-white/85 hover:border-white/30"
                  }`}
                >
                  <span className="grn-display block text-base leading-tight">{v.label}</span>
                  <span className="mt-0.5 block text-2xs leading-tight text-white/66">
                    {v.hint}
                  </span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-white/85">
              Press <span className="text-white/75">C</span> during a race to cycle. Chase and
              Close follow the road, so the car yaws inside the shot and you can see what it is
              doing; Bonnet, Bumper and Cockpit are bolted to the shell and go where it goes —
              they dive under braking and point where the car points, not where it is travelling.
            </p>

            {/* Frame pacing */}
            <h3 className="grn-label mt-7 border-b border-white/10 pb-2 text-xs">
              Frame rate · <span className="grn-ar" lang="ar">معدل الإطارات</span>
            </h3>
            <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-8">
              {(
                [
                  ["display", "Display"],
                  ["vrr", "G-Sync"],
                  [240, "240"],
                  [165, "165"],
                  [144, "144"],
                  [120, "120"],
                  [60, "60"],
                  [30, "30"],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={String(v)}
                  onClick={() => updateSetting("frameCap", v)}
                  className={`tap grn-panel px-2 py-3 text-center transition ${
                    settings.frameCap === v
                      ? "border-sodium-400/80 bg-sodium-500/10 text-sodium-400"
                      : "text-white/85 hover:border-white/30"
                  }`}
                >
                  <span className="grn-display text-sm">{label}</span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-white/85">
              Display follows your panel&apos;s own refresh rate. G-Sync sits a few frames under
              it, which is what keeps a variable-refresh screen inside its window instead of
              falling back to v-sync. Browsers lock rendering to v-sync and offer no way to
              switch it off, so a cap is the only pacing control there is here.
            </p>

            {/* Time of day */}
            <h3 className="grn-label mt-7 border-b border-white/10 pb-2 text-xs">
              Sky · <span className="grn-ar" lang="ar">السماء</span>
            </h3>
            {/* Picture */}
            <h3 className="grn-label mt-6 text-xs text-white/85">
              PICTURE · <span className="grn-ar" lang="ar">الصورة</span>
            </h3>
            <label className="mt-3 flex items-center justify-between gap-3 text-sm">
              <span>
                Auto exposure
                <span className="block text-xs text-white/85">
                  Meters the scene and adapts, like an eye
                </span>
              </span>
              <input
                type="checkbox"
                checked={settings.autoExposure}
                onChange={(e) => updateSetting("autoExposure", e.target.checked)}
                className="size-5 accent-sodium-400"
              />
            </label>
            {(
              [
                ["exposure", "Exposure", "التعريض", -2, 2, 0.25, (v: number) =>
                  `${v > 0 ? "+" : ""}${v.toFixed(2)} EV`],
                ["brightness", "Brightness", "السطوع", 0.7, 1.5, 0.02, (v: number) => v.toFixed(2)],
                ["contrast", "Contrast", "التباين", 0.7, 1.5, 0.05, (v: number) => v.toFixed(2)],
                ["highlights", "Highlights", "الإضاءات", -1, 1, 0.1, (v: number) =>
                  v === 0 ? "neutral" : v < 0 ? `recover ${Math.abs(v).toFixed(1)}` : `push ${v.toFixed(1)}`],
                ["saturation", "Saturation", "التشبع", 0.6, 1.4, 0.02, (v: number) => v.toFixed(2)],
              ] as const
            ).map(([key, label, ar, min, max, step, fmt]) => (
              <label key={key} className="mt-3 block text-sm">
                <span className="flex items-center justify-between">
                  <span>
                    {label} <span className="grn-ar text-white/74" lang="ar">{ar}</span>
                  </span>
                  <span className="grn-display text-sm text-sodium-400">
                    {fmt(settings[key] as number)}
                  </span>
                </span>
                <input
                  type="range"
                  min={min}
                  max={max}
                  step={step}
                  value={settings[key] as number}
                  onChange={(e) => updateSetting(key, Number(e.target.value))}
                  className="mt-1.5 w-full accent-sodium-400"
                />
              </label>
            ))}

            <div className="mt-3 grid grid-cols-2 gap-2">
              {(
                [
                  ["night", "Midnight", "ليل", "Sodium lamps, full stars, the classic run"],
                  ["dawn", "First light", "فجر", "Sunrise band on the horizon, stars fading"],
                  ["noon", "High sun", "ظهر", "Daylight over the bay, lamps off, hard shadows"],
                  ["dusk", "Maghrib", "مغرب", "The sun going down behind the towers"],
                  ["cycle", "Full cycle", "دورة كاملة", "The clock runs — a whole day every 16 minutes"],
                  ["kuwait", "Live time", "التوقيت الحي", "The real sky over the Gulf Road right now, to the second"],
                ] as const
              ).map(([mode, label, ar, desc]) => (
                <button
                  key={mode}
                  onClick={() => updateSetting("sky", mode)}
                  className={`tap grn-panel px-3 py-3 text-left transition ${
                    settings.sky === mode
                      ? "border-sodium-400/80 bg-sodium-500/10"
                      : "hover:border-white/30"
                  }`}
                >
                  <span className="grn-display block text-base">
                    {label} <span className="grn-ar text-white/55" lang="ar">{ar}</span>
                  </span>
                  <span className="block text-xs text-white/74">{desc}</span>
                </button>
              ))}
            </div>

            {/* Weather. A separate axis from the sky: a player who wants
                a wet midnight should not have to take a different hour
                to get one. */}
            <div className="mt-3 grid grid-cols-3 gap-2">
              {(
                [
                  ["clear", "Clear", "صحو", "Dry road, full grip"],
                  ["shower", "Shower", "مطر", "A damp road — a third less grip once it soaks"],
                  ["downpour", "Downpour", "وابل", "Standing water, and it stays for a quarter of an hour"],
                ] as const
              ).map(([mode, label, ar, desc]) => (
                <button
                  key={mode}
                  onClick={() => updateSetting("weather", mode)}
                  className={`tap grn-panel px-3 py-3 text-left transition ${
                    settings.weather === mode
                      ? "border-sodium-400/80 bg-sodium-500/10"
                      : "hover:border-white/30"
                  }`}
                >
                  <span className="grn-display block text-base">
                    {label} <span className="grn-ar text-white/55" lang="ar">{ar}</span>
                  </span>
                  <span className="block text-xs text-white/74">{desc}</span>
                </button>
              ))}
            </div>

            {/* Audio */}
            <h3 className="grn-label mt-7 border-b border-white/10 pb-2 text-xs">
              Audio · <span className="grn-ar" lang="ar">الصوت</span>
            </h3>
            <div className="mt-3 space-y-4">
              {(
                [
                  ["musicVolume", "Music"],
                  ["sfxVolume", "Effects"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="block">
                  <span className="flex items-baseline justify-between">
                    <span className="grn-label text-xs">{label}</span>
                    <span className="grn-display text-sm text-white/85">
                      {Math.round(settings[key] * 100)}%
                    </span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(settings[key] * 100)}
                    onChange={(e) => updateSetting(key, Number(e.target.value) / 100)}
                    className="mt-2 h-2 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-sodium-400"
                  />
                </label>
              ))}
            </div>

            <p className="grn-label pb-2 text-center text-2xs text-white/75">{copyrightLine()}</p>

            <div className="h-10" />
          </div>
        </div>
      )}

      {/* The whole road, full screen. Opened from the minimap, closed on
          Escape or the button — and it does not pause, because it shows
          what the HUD already shows in a size you can read, and making
          it a pause would put an information screen inside the one part
          of the game where pausing has rules. */}
      {mapPeek && roadMap && !mapOpen && (
        <RoadMapView map={roadMap} liveRef={hudMapRef} onClose={() => setMapPeek(false)} />
      )}
      {mapOpen && roadMap && (
        <RoadMapView
          map={roadMap}
          liveRef={hudMapRef}
          onClose={() => setMapOpen(false)}
        />
      )}

      {/* The painter's picker: a side panel, so the bay stays in view */}
      {painterOpen && garage && (
        <PaintShop garage={garage} onPick={paintPick} onClose={() => setPainterOpen(false)} />
      )}

      {/* Garage */}
      {garageOpen && garage && (
        <div className="comfort-scope contents">
          <Garage
            garage={garage}
            onClose={() => setGarageOpen(false)}
            onBuyCar={buyOrDrive}
            onSellCar={onSellCar}
            onBuyPart={buyOrEquip}
            onFitPart={fitOwned}
            onTint={setTint}
          />
        </div>
      )}

      {/* Champion */}
      {phase === "champion" && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/70 px-6 backdrop-blur-sm">
          <div className="grn-dialog w-full max-w-xl px-10 py-10 text-center">
            <div className="text-sodium-400"><IconCrown size={64} /></div>
            <div className="grn-poster mt-4 text-4xl text-sodium-400 [text-shadow:0_0_34px_rgba(245,165,36,0.75)] sm:text-5xl">
              KING OF GULF ROAD
            </div>
            <div className="grn-ar-poster mt-3 text-3xl text-white/90" dir="rtl" lang="ar">
              ملك شارع الخليج
            </div>
            <div className="mx-auto mt-4 max-w-md text-base leading-6 text-white/65">
              Every legend on the roster defeated — from Salmiya to Jahra, the street is yours. Mabrook!
            </div>
            <button
              onClick={() => {
                engineRef.current?.resetProgress();
                setPhase("playing");
              }}
              className="grn-btn grn-btn-primary mt-8 w-full px-8 py-3.5 text-lg"
            >
              RUN IT BACK — <span className="grn-ar" lang="ar">من جديد</span>
            </button>
          </div>
        </div>
      )}

      {/* Pre-battle rival cinematic: letterbox + card, tap to skip */}
      {cine && (
        <button
          ref={cineRootRef}
          onClick={() => engineRef.current?.skipCinematic()}
          className="absolute inset-0 z-[25] block w-full cursor-default text-left"
          aria-label="Skip intro"
        >
          <div className="cine-bar cine-bar-t" />
          <div className="cine-bar cine-bar-b" />
          {/* Rival card rides the lower bar */}
          <div className="cine-card cine-card-rival absolute bottom-[calc(11vh+env(safe-area-inset-bottom))] left-[calc(env(safe-area-inset-left)+1.25rem)]">
            <div className="grn-label text-2xs text-sodium-400">
              Challenger · <span className="grn-ar" lang="ar">تحدي</span>
            </div>
            <div className="grn-display mt-0.5 text-[clamp(1.6rem,6vw,2.6rem)] italic leading-none text-white [text-shadow:0_2px_18px_rgba(0,0,0,0.9)]">
              {cine.card.name}{" "}
              <span className="grn-ar-display text-[0.9em] not-italic text-white/75" lang="ar">
                {cine.card.arabicName}
              </span>
            </div>
            <div className="mt-1 flex items-center gap-2 text-xs text-white/85">
              <span
                className="inline-block size-3 rounded-sm border border-white/25"
                style={{ background: `#${cine.card.color.toString(16).padStart(6, "0")}` }}
              />
              <span>{cine.card.car}</span>
              <span className="text-white/62">·</span>
              {/* Both plates wear their crew's emblem here — the one
                  screen where the two cars are named side by side is the
                  one place a crest earns its keep. */}
              {cine.card.crest && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={teamLogoDataUrl(cine.card.crest, 72, crewInitials(cine.card.crew))}
                     alt="" className="h-5 w-5 shrink-0" />
              )}
              <span>{cine.card.crew}</span>
              <span className="text-white/62">·</span>
              <span>
                LV {cine.card.level} <Flag code={cine.card.flag} />
              </span>
            </div>
            <div className="grn-display mt-1.5 text-sm tracking-[0.12em] text-sodium-400">
              {cine.stake > 0 ? (
                <>
                  {num(cine.stake)} KD EACH — ON THE LINE{" "}
                  <span className="grn-ar" lang="ar">على المحك</span>
                </>
              ) : (
                <>
                  PRIDE ONLY <span className="grn-ar" lang="ar">على الشرف</span>
                </>
              )}
            </div>
          </div>
          {/* The VS mark, centred over the seam of the lower bar */}
          <div className="cine-card cine-card-vs absolute bottom-[calc(13vh+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 text-center">
            <div className="grn-display text-[clamp(2rem,7vw,3.4rem)] italic leading-none text-sodium-400 [text-shadow:0_0_26px_rgba(255,170,60,0.55),0_2px_18px_rgba(0,0,0,0.9)]">
              VS
            </div>
            <div className="grn-ar-display text-sm text-white/75" lang="ar">ضد</div>
          </div>

          {/* Your side of the frame, mirrored on the right bar */}
          {cine.you && (
            <div className="cine-card cine-card-you absolute bottom-[calc(11vh+env(safe-area-inset-bottom))] right-[calc(env(safe-area-inset-right)+1.25rem)] text-right">
              <div className="grn-label text-2xs text-gulf-300">
                You · <span className="grn-ar" lang="ar">أنت</span>
              </div>
              <div className="grn-display mt-0.5 text-[clamp(1.6rem,6vw,2.6rem)] italic leading-none text-white [text-shadow:0_2px_18px_rgba(0,0,0,0.9)]">
                {cine.you.name}
              </div>
              <div className="mt-1 flex items-center justify-end gap-2 text-xs text-white/85">
                <span>
                  LV {cine.you.level} <Flag code={cine.you.flag} />
                </span>
                <span className="text-white/62">·</span>
                <span>{cine.you.crew}</span>
                {cine.you.crest && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={teamLogoDataUrl(cine.you.crest, 72, crewInitials(cine.you.crew))}
                       alt="" className="h-5 w-5 shrink-0" />
                )}
                <span className="text-white/62">·</span>
                <span>{cine.you.car}</span>
                <span
                  className="inline-block size-3 rounded-sm border border-white/25"
                  style={{ background: `#${cine.you.color.toString(16).padStart(6, "0")}` }}
                />
              </div>
            </div>
          )}
          <div className="grn-label cine-skip absolute bottom-[calc(3vh+env(safe-area-inset-bottom))] right-[calc(env(safe-area-inset-right)+1.25rem)] text-2xs text-white/74">
            tap to skip ▸▸
          </div>
        </button>
      )}

      {/* Pause menu — Escape or the controller's Start button */}
      {pauseOpen && phase === "playing" && !garageOpen && !settingsOpen && !result && (
        <div
          className="glass-scrim absolute inset-0 z-[28] flex items-center justify-center"
          role="dialog"
          aria-modal="true"
          aria-label="Paused"
        >
          <div className="grn-dialog-glass screen-in w-[min(400px,92vw)] p-6 text-center">
            {/* gulf-300, not gulf-400: measured on the pause glass the darker
                step lands at 3.27:1, under the 4.5 floor check:menus
                enforces. A label nobody can read is not a quieter
                label, it is a missing one. */}
            <div className="grn-label text-2xs tracking-[0.4em] text-gulf-300">Paused</div>
            <div className="grn-display mt-1 text-3xl italic">
              PIT STOP <span className="grn-ar not-italic text-white/75" lang="ar">وقفة</span>
            </div>
            {/* The controls live here now. The corner of the screen used
                to carry them for the whole session, which made the
                busiest box on the HUD a thing you read once. */}
            <div className="mt-4 font-display text-xs leading-[1.5] tracking-wide text-white/85">
              W/↑ accelerate · S/↓ brake · A D steer
              <br />Space drift · N nitro · F flash
              <br />M mute · B music · V voices
              {/* THE CONTROLLER LAYOUT. One table, drawn in the connected
                  pad's own glyphs — Cross and Circle on a DualSense, A and
                  B on an Xbox pad, plain names on anything else. Before
                  this the whole documentation of a controller was the two
                  words "gamepad supported". */}
              <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1 text-left text-xs text-white/80">
                {padLayout(pad ?? "generic").map((r) => (
                  <div key={r.action} className="flex justify-between gap-3">
                    <span className="text-white/75">{r.action}</span>
                    <span className="font-semibold">{r.glyph}</span>
                  </div>
                ))}
              </div>
              {/* white/62: this line names the pad the glyphs above it
                  are drawn for, so a player comparing them has to be
                  able to read it. Same 3.66:1 as the clock pill. */}
              <div className="mt-1 text-2xs text-white/62">
                {pad ? (pad === "playstation" ? "PlayStation layout" : pad === "xbox" ? "Xbox layout" : "Generic pad") : "Plug in a pad to see its own buttons"}
              </div>
            </div>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                onClick={() => setPauseOpen(false)}
                className="grn-btn grn-btn-primary tap w-full px-6 py-3.5 text-base"
              >
                RESUME — <span className="grn-ar" lang="ar">كمّل</span>
              </button>
              <button
                onClick={() => {
                  setPauseOpen(false);
                  setGarage(loadGarage());
                  setGarageOpen(true);
                }}
                className="grn-btn grn-btn-ghost tap w-full px-6 py-3 text-sm"
              >
                GARAGE
              </button>
              <button
                onClick={() => setSettingsOpen(true)}
                className="grn-btn grn-btn-ghost tap w-full px-6 py-3 text-sm"
              >
                SETTINGS
              </button>
              <button
                onClick={exitToMenu}
                className="grn-btn tap w-full border border-rose-400/50 px-6 py-3 text-sm text-rose-200 hover:bg-rose-500/15"
              >
                EXIT TO MENU
              </button>
            </div>
            <p className="grn-label mt-4 text-2xs text-white/66">
              Esc / {padLabel("pause", pad ?? "generic")} to resume · progress is saved
            </p>
          </div>
        </div>
      )}

      {/* Loading — the engine build takes a beat on a phone */}
      {phase === "loading" && (
        <div className="safe-pad absolute inset-0 z-20 flex flex-col items-center justify-center menu-backdrop">
          <div className="grn-label text-2xs tracking-[0.45em] text-gulf-400">
            Warming up
          </div>
          <div className="grn-display mt-2 text-[clamp(1.4rem,6vw,2.2rem)] italic">
            BUILDING THE CORNICHE
          </div>
          <div className="grn-ar mt-1 text-sm text-white/74" lang="ar">جاري تجهيز الشارع</div>
          <div className="grn-meter mt-5 h-2 w-[min(320px,70vw)]">
            <div className="h-full w-1/3 animate-pulse bg-gradient-to-r from-gulf-500 to-gulf-300" />
          </div>
          <div className="mt-6 w-[min(420px,80vw)] space-y-2">
            <div className="skeleton h-3 w-2/3" />
            <div className="skeleton h-3 w-1/2" />
          </div>
          <p className="mt-6 max-w-sm text-center text-xs leading-5 text-white/66">
            Tip: flash your headlights three times behind a rival to start a
            battle — the trailing car loses SP.
          </p>
          <p className="mt-4 text-center text-2xs text-white/50">{copyrightLine()}</p>
        </div>
      )}

      {/* Error — never leave a black screen unexplained */}
      {phase === "error" && (
        <div className="safe-pad absolute inset-0 z-30 flex items-center justify-center bg-night-950/95 px-6">
          <div className="grn-dialog w-[min(460px,92vw)] p-6 text-center">
            <div className="grn-display text-3xl italic text-sodium-400">!</div>
            <h2 className="grn-display mt-3 text-2xl">ENGINE WOULD NOT START</h2>
            <p className="mt-2 text-sm leading-6 text-white/65">
              The 3D renderer could not be created. This usually means WebGL is
              disabled or unavailable on this device.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button
                onClick={() => {
                  startingRef.current = false;
                  setPhase("menu");
                }}
                className="grn-btn grn-btn-ghost tap flex-1 px-5 py-3 text-sm"
              >
                BACK TO MENU
              </button>
              <button
                onClick={() => window.location.reload()}
                className="grn-btn grn-btn-primary tap flex-1 px-5 py-3 text-sm"
              >
                TRY AGAIN
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Post-race results sequence */}
      {result && settings && (
        <Results
          result={result}
          haptics={settings.haptics}
          onNext={() => {
            setResult(null);
            engineRef.current?.resumeAfterResult();
          }}
          onRetry={() => {
            setResult(null);
            engineRef.current?.setPaused(false);
            engineRef.current?.retryBattle();
          }}
          onGarage={() => {
            setResult(null);
            engineRef.current?.resumeAfterResult();
            setGarage(loadGarage());
            setGarageOpen(true);
          }}
          share={(() => {
            const c = getCar(loadGarage().car);
            return { carName: c.name, carNameAr: c.ar };
          })()}
        />
      )}

      {/* First-run onboarding */}
      {onboarding && (
        <Onboarding
          haptics={settings?.haptics ?? true}
          onDone={() => setOnboarding(false)}
        />
      )}
    </div>
  );
}
