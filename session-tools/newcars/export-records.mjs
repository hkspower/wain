// The nine raw models' record colours, through the game's own paint parameters.
import { writeFileSync, readFileSync } from "node:fs";
import { paintParams } from "/home/user/wain/src/game/cars.ts";
const recs = JSON.parse(readFileSync(process.argv[2], "utf8"));
const rows = recs.map((r) => {
  const q = paintParams(r.color, "gloss");
  return { id: `rec-${r.id}`, name: r.name, hex: r.color, family: "record", solid: false,
    roughness: q.roughness, metalness: q.metalness, clearcoat: q.clearcoat, clearcoatRoughness: q.clearcoatRoughness };
});
writeFileSync(process.argv[3], JSON.stringify(rows, null, 2));
console.log(rows.length, "rows ->", process.argv[3]);
