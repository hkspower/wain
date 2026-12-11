// The game's paints, with the material numbers the game gives each one, for
// tools/blender/render_cars.py --paints-file/--paint-id:
//
//   node --experimental-strip-types --import ./tools/parity/ts-resolve.mjs tools/shots/export-paints.mjs [out.json]
//
// hex and name from paints.ts / mods.ts; metalness, roughness and clearcoat
// from paintParams (cars.ts) in the gloss finish.
import { writeFileSync } from "node:fs";
import { PAINTS } from "../../src/game/paints.ts";
import { PARTS } from "../../src/game/mods.ts";
import { paintParams } from "../../src/game/cars.ts";

const out = process.argv[2] ?? "press/renders/paints.json";
const rows = PAINTS.map((p) => {
  const part = PARTS.find((x) => x.id === p.id);
  const q = paintParams(p.hex, "gloss");
  return {
    id: p.id, name: part?.name ?? p.id, hex: p.hex, family: p.family, solid: !!p.solid,
    roughness: q.roughness, metalness: q.metalness, clearcoat: q.clearcoat, clearcoatRoughness: q.clearcoatRoughness,
  };
});
writeFileSync(out, JSON.stringify(rows, null, 2));
console.log(`${rows.length} paints -> ${out}`);
