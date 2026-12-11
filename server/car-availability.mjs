// Which cars the shop is selling right now.
//
// The operator's "Cars" list in the /admin panel switches a car off (or back
// on). A car that is off is not offered in the showroom and the backend
// refuses to sell it (409 `unavailable`); cars a player already owns are not
// touched. One small JSON file, written atomically like the part proposals,
// shared by the hub's routes and the backend's buy-car in the same process.
import { readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

/** Cars no account can be without: every account starts with them. */
export const ALWAYS_ON = new Set(["wain-special", "black-demon"]);

let path = process.env.HUB_DISABLED_CARS || "server/data/disabled-cars.json";
let disabled = new Set();
let loaded = false;

function load() {
  loaded = true;
  try {
    const raw = JSON.parse(readFileSync(path, "utf8"));
    if (Array.isArray(raw?.disabled)) disabled = new Set(raw.disabled.filter((x) => typeof x === "string"));
  } catch {
    disabled = new Set();
  }
}

function save() {
  try {
    mkdirSync(dirname(path), { recursive: true });
    const tmp = `${path}.tmp`;
    writeFileSync(tmp, JSON.stringify({ disabled: [...disabled].sort() }, null, 2) + "\n");
    renameSync(tmp, path);
  } catch (e) {
    console.warn(`[hub] could not save ${path}: ${e?.message || e}`);
  }
}

export const availability = {
  /** For tests: use another file and forget what was loaded. */
  configure({ file } = {}) {
    if (file) path = file;
    disabled = new Set();
    loaded = false;
  },
  isDisabled(id) {
    if (!loaded) load();
    return disabled.has(id);
  },
  list() {
    if (!loaded) load();
    return [...disabled].sort();
  },
  /** Returns false when the change is not allowed (a car every account owns). */
  set(id, enabled) {
    if (!loaded) load();
    if (!enabled && ALWAYS_ON.has(id)) return false;
    if (enabled) disabled.delete(id);
    else disabled.add(id);
    save();
    return true;
  },
};
