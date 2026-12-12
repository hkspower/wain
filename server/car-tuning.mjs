// Per-car tuning overrides, set by an operator in the /admin panel.
//
// The game ships its own numbers (src/game/mods.ts). An override here replaces
// one of them for one car: acceleration (power), top speed, grip and braking.
// Anything not overridden keeps the shipped value. The game reads the overrides
// from GET /api/v1/tuning when it loads; a change applies to new sessions.
// One small JSON file, written atomically, like the shop's car availability.
import { readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

/** The fields an operator may change, with the bounds a value must sit in. */
export const TUNABLE = {
  power: { min: 0.5, max: 2.0, label: "acceleration (power multiplier)" },
  topSpeedKmh: { min: 100, max: 460, label: "top speed, km/h" },
  grip: { min: 4, max: 30, label: "grip, m/s²" },
  brake: { min: 10, max: 60, label: "braking, m/s²" },
};

let path = process.env.HUB_CAR_TUNING || "server/data/car-tuning.json";
let overrides = {};
let loaded = false;

function load() {
  loaded = true;
  try {
    const raw = JSON.parse(readFileSync(path, "utf8"));
    overrides = raw && typeof raw === "object" && raw.cars && typeof raw.cars === "object" ? raw.cars : {};
  } catch {
    overrides = {};
  }
}

function save() {
  try {
    mkdirSync(dirname(path), { recursive: true });
    const tmp = `${path}.tmp`;
    writeFileSync(tmp, JSON.stringify({ cars: overrides }, null, 2) + "\n");
    renameSync(tmp, path);
  } catch (e) {
    console.warn(`[hub] could not save ${path}: ${e?.message || e}`);
  }
}

export const tuning = {
  /** For tests: use another file and forget what was loaded. */
  configure({ file } = {}) {
    if (file) path = file;
    overrides = {};
    loaded = false;
  },
  /** Every override: { carId: { field: value } }. */
  all() {
    if (!loaded) load();
    return JSON.parse(JSON.stringify(overrides));
  },
  /** One car's overrides, or {} when it is shipped as the game has it. */
  forCar(id) {
    if (!loaded) load();
    return { ...(overrides[id] || {}) };
  },
  /**
   * Set one or more fields on a car. Returns null when accepted, or an error
   * message. A field that is not in TUNABLE, or a value outside its bounds, is
   * refused, and nothing is written.
   */
  set(id, fields) {
    if (!loaded) load();
    if (!fields || typeof fields !== "object") return "send the fields to change";
    for (const [k, v] of Object.entries(fields)) {
      const spec = TUNABLE[k];
      if (!spec) return `${k} is not a tunable field`;
      if (typeof v !== "number" || !Number.isFinite(v)) return `${k} must be a number`;
      if (v < spec.min || v > spec.max) return `${k} must be between ${spec.min} and ${spec.max}`;
    }
    overrides[id] = { ...(overrides[id] || {}), ...fields };
    save();
    return null;
  },
  /** Drop every override for one car, back to the shipped numbers. */
  reset(id) {
    if (!loaded) load();
    delete overrides[id];
    save();
  },
};
