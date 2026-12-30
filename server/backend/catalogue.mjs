// The price list the server trusts, read from the game's own catalogue
// (src/game/mods.ts) once at startup. The client never sends a price:
// every purchase looks the id up here.
//
// mods.ts is TypeScript and imports browser code, so it is not imported;
// the CARS and PARTS literals are parsed out of the source text. The
// parser is strict: if it finds no cars or no parts, or a duplicate id,
// it throws and the backend refuses to start rather than sell at 0 KD.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
export const MODS_PATH = process.env.BACKEND_MODS_TS || join(HERE, "..", "..", "src", "game", "mods.ts");

// Kept in step with mods.ts; parseCatalogue() re-reads them when present.
export const RESALE_CAR_FRAC_DEFAULT = 0.62;
export const RESALE_PART_FRAC_DEFAULT = 0.4;
export const STARTING_KD_DEFAULT = 10;
/** Parts every car leaves the lot with (freshBuild in mods.ts). */
export const FREE_PARTS = ["paint-white", "glow-none", "intake-basic", "diff-open", "wing-stock", "wingskin-twill"];
export const FREE_EQUIPPED = { paint: "paint-white", glow: "glow-none", intake: "intake-basic", diff: "diff-open", wing: "wing-stock", wingskin: "wingskin-twill" };
/** The free car every account owns (and the one anyone can always fall back to). */
export const STARTER_CAR = "wain-special";
/** The car a new account starts in, delivered built: MAIN_CAR_ID in mods.ts. */
export const MAIN_CAR = "black-demon";

/** Slice `export const NAME ... = [` up to its matching `];` at column 0. */
function block(src, name) {
  const start = src.search(new RegExp(`^export const ${name}\\b[^=]*=\\s*(\\[|new Set\\(\\[)`, "m"));
  if (start < 0) throw new Error(`catalogue: ${name} not found in mods.ts`);
  const end = src.indexOf("\n]", start);
  const endSet = src.indexOf("\n]);", start);
  const stop = [end, endSet].filter((i) => i > 0).sort((a, b) => a - b)[0];
  if (!stop) throw new Error(`catalogue: ${name} is not terminated`);
  return src.slice(start, stop);
}

function num(src, name, fallback) {
  const m = src.match(new RegExp(`^export const ${name}\\s*=\\s*([0-9.]+)`, "m"));
  return m ? Number(m[1]) : fallback;
}

export function parseCatalogue(src) {
  // PARTS: `{ id: "x", cat: "y", ..., price: N, ... }`, one or more lines each.
  const parts = new Map();
  const partsSrc = block(src, "PARTS");
  const partRe = /\{\s*id:\s*"([^"]+)",\s*cat:\s*"([^"]+)",[\s\S]*?\bprice:\s*(\d+)/g;
  for (const m of partsSrc.matchAll(partRe)) {
    if (parts.has(m[1])) throw new Error(`catalogue: duplicate part ${m[1]}`);
    parts.set(m[1], { id: m[1], cat: m[2], price: Number(m[3]) });
  }

  // CARS: each car is a `  {` ... `  },` object; top-level fields sit at 4 spaces.
  const cars = new Map();
  const carsSrc = block(src, "CARS");
  const objs = carsSrc.split(/\n  \},?/);
  for (const o of objs) {
    const id = o.match(/^ {4}id:\s*"([^"]+)"/m)?.[1];
    if (!id) continue;
    const price = o.match(/^ {4}price:\s*(\d+)/m);
    if (!price) throw new Error(`catalogue: car ${id} has no price`);
    if (cars.has(id)) throw new Error(`catalogue: duplicate car ${id}`);
    const locked = o.match(/^ {4}locked:\s*\{([^}]*)\}/m)?.[1];
    const fb = o.match(/^ {4}factoryBuild:\s*\[([\s\S]*?)\]/m)?.[1];
    cars.set(id, {
      id,
      name: o.match(/^ {4}name:\s*"([^"]+)"/m)?.[1] ?? id,
      ar: o.match(/^ {4}ar:\s*"([^"]+)"/m)?.[1] ?? "",
      price: Number(price[1]),
      cls: o.match(/^ {4}cls:\s*"([^"]+)"/m)?.[1] ?? null,
      tankLitres: Number(o.match(/^ {4}tankLitres:\s*([0-9.]+)/m)?.[1] ?? 60),
      lockedRivals: Number(locked?.match(/rivals:\s*(\d+)/)?.[1] ?? 0),
      lockedCar: locked?.match(/car:\s*"([^"]+)"/)?.[1] ?? null,
      factoryBuild: fb ? [...fb.matchAll(/"([^"]+)"/g)].map((m) => m[1]) : [],
    });
  }

  const exclusive = new Set([...block(src, "EXCLUSIVE_CATS").matchAll(/"([^"]+)"/g)].map((m) => m[1]));

  if (cars.size === 0) throw new Error("catalogue: no cars parsed");
  if (parts.size === 0) throw new Error("catalogue: no parts parsed");
  if (!cars.has(STARTER_CAR)) throw new Error(`catalogue: starter car ${STARTER_CAR} missing`);
  if (!cars.has(MAIN_CAR)) throw new Error(`catalogue: main car ${MAIN_CAR} missing`);
  for (const c of cars.values())
    for (const p of c.factoryBuild)
      if (!parts.has(p)) throw new Error(`catalogue: ${c.id} factory part ${p} unknown`);

  return {
    cars,
    parts,
    exclusive,
    resaleCarFrac: num(src, "RESALE_CAR_FRAC", RESALE_CAR_FRAC_DEFAULT),
    resalePartFrac: num(src, "RESALE_PART_FRAC", RESALE_PART_FRAC_DEFAULT),
    startingKd: num(src, "STARTING_KD", STARTING_KD_DEFAULT),
  };
}

let cached = null;
/** Load once per process. Throws if mods.ts cannot be parsed. */
export function loadCatalogue(path = MODS_PATH) {
  if (cached && cached.path === path) return cached;
  cached = { path, ...parseCatalogue(readFileSync(path, "utf8")) };
  return cached;
}

/** Is `partId` an exclusive-slot part, and which slot? */
export function slotOf(cat, partId) {
  const p = cat.parts.get(partId);
  return p && cat.exclusive.has(p.cat) ? p.cat : null;
}
