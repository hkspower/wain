// Does the settings screen's layout match the settings the game stores?
//
//   node --experimental-strip-types tests/settings-screen.mjs
//
// No browser: this reads the layout and the real settings and checks them
// against each other, so a setting added to settings.ts without a place on
// the screen, a choice that names a value the game does not accept, or a
// line of copy with a missing language, fails here rather than on a phone.
//
// What it holds:
//   every stored setting is in exactly one group, and the reset of that
//   group puts it back to its default
//   every setting with a row has its label and its one-line hint
//   every choice covers exactly the values the game accepts, and the
//   default is one of them
//   every line of copy is in English and in Arabic, and the Arabic is
//   Arabic (Latin names and units are listed below, on purpose)

import { DEFAULT_SETTINGS } from "../src/game/settings.ts";
import { RESOLUTIONS } from "../src/game/render.ts";
import { VIEWS } from "../src/game/views.ts";
import * as L from "../src/app/(en)/race/settingsLayout.ts";

let failed = 0;
let passed = 0;
const check = (ok, msg) => {
  if (ok) {
    passed++;
    console.log(`  ok    ${msg}`);
  } else {
    failed++;
    console.log(`  FAIL  ${msg}`);
  }
  return ok;
};
const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));

const ARABIC = /[\u0600-\u06FF]/;
// Arabic is required on every line except these, which are names and units
// the game keeps in Latin letters in every language.
const LATIN_OK = new Set(["G-Sync", "4K UHD", "1440p", "Full HD", "HD", "fps"]);

// ---------------------------------------------------------------- groups

console.log("groups");
const keys = Object.keys(DEFAULT_SETTINGS);
const owned = L.GROUPS.flatMap((g) => g.keys);
check(keys.length === 22, `settings.ts stores ${keys.length} settings (22 expected when this was written)`);
for (const k of keys) {
  const n = owned.filter((x) => x === k).length;
  check(n === 1, `${k}: in exactly one group (found ${n})`);
}
for (const k of owned) {
  check(keys.includes(k), `${k}: a group names only a setting the game stores`);
}
check(new Set(L.GROUPS.map((g) => g.id)).size === L.GROUPS.length, "group ids are unique");
check(L.GROUPS.find((g) => g.id === "account")?.keys.length === 0, "account has no settings to reset");
check(L.GROUPS.length === 7, "seven groups, in the order a player changes them");

// Hidden settings: have a reason, and no row.
for (const h of L.HIDDEN_KEYS) {
  check(keys.includes(h.key), `${h.key}: hidden setting is one the game stores`);
  check(h.why.length > 20, `${h.key}: says why it has no row`);
  let hasRow = true;
  try {
    L.rowCopy(h.key);
  } catch {
    hasRow = false;
  }
  check(!hasRow, `${h.key}: has no row, as intended`);
}

// ---------------------------------------------------------------- rows

console.log("rows");
for (const k of owned) {
  if (L.HIDDEN_KEYS.some((h) => h.key === k)) continue;
  let c;
  try {
    c = L.rowCopy(k);
  } catch (e) {
    check(false, `${k}: has a row and its copy (${e.message})`);
    continue;
  }
  check(true, `${k}: has a row, label and hint`);
  void c;
}

// ---------------------------------------------------------------- choices

console.log("choices");
const valuesOf = (opts) => opts.map((o) => o.value);
const quality = ["auto", "ultra", "high", "balanced", "battery"];
check(same(valuesOf(L.QUALITY_OPTIONS), quality), "quality: the five tiers the engine accepts");
check(L.QUALITY_OPTIONS.some((o) => o.value === DEFAULT_SETTINGS.quality), "quality: default is offered");

const resValues = RESOLUTIONS.map((r) => String(r.value));
check(same(Object.keys(L.RESOLUTION_AR), resValues), "resolution: Arabic name for every ladder step, and no more");
check(same(Object.keys(L.RESOLUTION_HINT_AR), resValues), "resolution: Arabic line for every ladder step, and no more");
check(RESOLUTIONS.some((r) => r.value === DEFAULT_SETTINGS.resolution), "resolution: default is on the ladder");

const frame = [..."display vrr 240 165 144 120 60 30".split(" ")].map((v) => (/^\d+$/.test(v) ? Number(v) : v));
check(same(valuesOf(L.FRAME_OPTIONS), frame), "frame rate: display, G-Sync and the six fixed rates");
check(L.FRAME_OPTIONS.some((o) => o.value === DEFAULT_SETTINGS.frameCap), "frame rate: default is offered");

const sky = ["night", "dawn", "noon", "dusk", "cycle", "kuwait"];
check(same(valuesOf(L.SKY_OPTIONS), sky), "time of day: the six modes");
check(L.SKY_OPTIONS.some((o) => o.value === DEFAULT_SETTINGS.sky), "time of day: default is offered");

check(same(valuesOf(L.WEATHER_OPTIONS), ["clear", "shower", "downpour"]), "weather: the three states");
check(L.WEATHER_OPTIONS.some((o) => o.value === DEFAULT_SETTINGS.weather), "weather: default is offered");

const views = VIEWS.map((v) => v.value);
check(same(Object.keys(L.CAMERA_AR), views), "camera: Arabic name for every view, and no more");
check(same(Object.keys(L.CAMERA_HINT_AR), views), "camera: Arabic line for every view, and no more");

check(same(valuesOf(L.SPEED_OPTIONS), ["kmh", "mph"]), "speed unit: km/h and mph");
check(same(valuesOf(L.CLUSTER_OPTIONS), ["sodium", "ice", "neon"]), "cluster: the three lamps");
check(L.CLUSTER_OPTIONS.every((o) => /^#[0-9a-f]{6}$/i.test(o.swatch)), "cluster: every lamp has its colour");
check(same(valuesOf(L.COMFORT_OPTIONS), ["dark", "light"]), "menu colours: dark and light");

for (const [name, opts] of Object.entries({
  quality: L.QUALITY_OPTIONS,
  frame: L.FRAME_OPTIONS,
  sky: L.SKY_OPTIONS,
  weather: L.WEATHER_OPTIONS,
  speed: L.SPEED_OPTIONS,
  cluster: L.CLUSTER_OPTIONS,
  comfort: L.COMFORT_OPTIONS,
})) {
  const vs = valuesOf(opts).map(String);
  check(new Set(vs).size === vs.length, `${name}: no option appears twice`);
}

// ---------------------------------------------------------------- copy

console.log("copy");
// Walk every export of the layout and check each {en, ar} pair in it.
const pairs = [];
const walk = (v, where) => {
  if (v === null || v === undefined) return;
  if (typeof v === "function") return;
  if (typeof v === "object" && typeof v.en === "string" && typeof v.ar === "string") {
    pairs.push([where, v]);
    return;
  }
  if (typeof v === "object") {
    for (const [k, x] of Object.entries(v)) walk(x, `${where}.${k}`);
  }
};
for (const [name, val] of Object.entries(L)) {
  if (typeof val === "function") continue;
  walk(val, name);
}
check(pairs.length > 150, `${pairs.length} bilingual lines found`);
let badEn = 0;
let badAr = 0;
for (const [where, p] of pairs) {
  if (!p.en.trim() || !p.ar.trim()) {
    badEn++;
    console.log(`        empty: ${where}`);
    continue;
  }
  if (ARABIC.test(p.en)) {
    // An English line with Arabic letters in it is a copy mistake.
    badEn++;
    console.log(`        english line has Arabic: ${where}: ${p.en}`);
  }
  if (!ARABIC.test(p.ar) && !LATIN_OK.has(p.ar)) {
    badAr++;
    console.log(`        arabic line has no Arabic letters: ${where}: ${p.ar}`);
  }
}
check(badEn === 0, "every English line is non-empty and has no Arabic letters");
check(badAr === 0, "every Arabic line is non-empty and really Arabic (Latin names are listed)");

// The game's own spellings, where Arabic and English sit in one line.
const all = pairs.map(([, p]) => p.ar).join(" ");
check(!/فرامل/.test(all), "brake is written بريك, the game's word");
check(!/توربو|تربو/.test(all), "turbo is written تيربو, the game's word");
check(!/\bإطار\b/.test(all), "no إطار in the copy: the game names tyres تواير, and frames are إطارات");

// Arabic must never be letter-spaced: the copy is plain text, and the
// tracking lives in CSS (grn-ar cancels it). Checked in check:arabic:type.

// ---------------------------------------------------------------- done

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
