// The game's own sandSurface(), run outside a browser: its albedo, its normal map and the height field behind them.
import { readFileSync, writeFileSync } from "node:fs"; import { stripTypeScriptTypes } from "node:module";
const [, , root, out] = process.argv; const src = readFileSync(`${root}/src/game/world.ts`, "utf8"); const a = src.indexOf("function sandSurface()"); let e = src.indexOf("\n}\n", a) + 3;
const rnd = await import(`${root}/src/game/rand.ts`); const js = stripTypeScriptTypes(src.slice(a, e)).replace("const mk = ()", "globalThis.__H = H; const mk = ()");
const pics = []; globalThis.document = { createElement: () => { const c = { getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: (i) => { pics.push(i.data); } }) }; return c; } };
const THREE = { CanvasTexture: class { constructor(c) { this.c = c; } }, RepeatWrapping: 0, SRGBColorSpace: 0, NoColorSpace: 0 };
new Function("THREE", "makeRng", "WORLD_SEED", "rand", js + "; return sandSurface();")(THREE, rnd.makeRng, rnd.WORLD_SEED, () => 0);
writeFileSync(`${out}/height.f32`, Buffer.from(globalThis.__H.buffer)); writeFileSync(`${out}/albedo.rgba`, pics[0]); writeFileSync(`${out}/normal.rgba`, pics[1]); console.log("height", globalThis.__H.length, "pictures", pics.length);
