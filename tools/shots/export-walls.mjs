// The game's four wall materials (src/game/masonry.ts), run outside a browser: albedo, true height in mm, joints.
//   node --experimental-strip-types tools/shots/export-walls.mjs <repo> <out dir>
import { readFileSync, writeFileSync, mkdirSync } from "node:fs"; import { stripTypeScriptTypes } from "node:module"; import { pathToFileURL } from "node:url"; import path from "node:path";
const [, , root, out] = process.argv; mkdirSync(out, { recursive: true });
let js = stripTypeScriptTypes(readFileSync(path.join(root, "src/game/masonry.ts"), "utf8")).replace('"./rand"', JSON.stringify(pathToFileURL(path.join(root, "src/game/rand.ts")).href));
const n = js.split("const L = buildLayer(f, r);").length - 1; if (n !== 1) throw new Error("masonry.ts changed: buildLayer is called " + n + " times");
js = js.replace("const L = buildLayer(f, r);", "const L = buildLayer(f, r); (globalThis.__layers ??= []).push(L);"); writeFileSync(path.join(out, "masonry.mjs"), js);
const M = await import(pathToFileURL(path.join(out, "masonry.mjs")).href); const m = M.buildMasonry({ debug: true }); const N = m.n;
M.FAMILIES.forEach((f, i) => { writeFileSync(path.join(out, `albedo${i}.rgba`), m.albedo.subarray(i * N * N * 4, (i + 1) * N * N * 4)); writeFileSync(path.join(out, `height${i}.f32`), Buffer.from(globalThis.__layers[i].h.buffer)); });
writeFileSync(path.join(out, "walls.json"), JSON.stringify({ n: N, tile: M.MASONRY_TILE_M, modules: M.MODULES_PER_TILE, ground: M.GROUND_STOREY_M, course: M.STONE_COURSE_M, families: M.FAMILIES }, null, 1)); console.log(M.FAMILIES.map((f) => f.name).join(", "), N, M.MASONRY_TILE_M);
