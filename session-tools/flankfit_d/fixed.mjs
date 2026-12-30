// Parity of the TS port with tools/blender/build_assets.py's rule, without
// numpy: (1) the shipped flank must be a fixed point of the TS crown fit;
// (2) the full TS pipeline (earcut -> Delaunay flips -> crown fit) run on
// the GLB's own outline should land on (nearly) the GLB's own triangles.
import * as THREE from "three";
import { readFileSync } from "node:fs";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import "/home/user/wain/tests/lib/dom-stub.mjs";
import { crownFor } from "/home/user/wain/src/game/cars.ts";
import { crownField, fitFlank } from "./lib.mjs";

const loader = new GLTFLoader();
const load = (file) => new Promise((res) => { const buf = readFileSync(file); loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "", (g) => { const out = {}; g.scene.updateMatrixWorld(true); g.scene.traverse((o) => { if (!o.isMesh) return; const geo = o.geometry.clone(); geo.applyMatrix4(o.matrixWorld); out[o.name.toLowerCase()] = geo; }); res(out); }); });
const SLOTS = (process.argv.find((a) => a.startsWith("--slots=")) ?? "--slots=body").slice(8).split(",");
for (const style of ["sedan", "zx", "gtr", "rx7", "hatch", "pony", "pickup", "super", "suv"]) {
  const shells = await load(`/home/user/wain/public/models/car-${style}.glb`);
  for (const slot of SLOTS) {
    const geo = shells[slot]; if (!geo) continue;
    const pos = geo.attributes.position, idx = geo.index;
    let capx = 0; for (let i = 0; i < pos.count; i++) capx = Math.max(capx, Math.abs(pos.getX(i)));
    // weld flank vertices by position
    const key = (i) => `${Math.round(pos.getY(i) * 1e6)},${Math.round(pos.getZ(i) * 1e6)}`;
    const canon = new Map(); const id = (i) => { const k = key(i); if (!canon.has(k)) canon.set(k, i); return canon.get(k); };
    const tris = [];
    for (let t = 0; t < idx.count / 3; t++) { const v = [idx.getX(3 * t), idx.getX(3 * t + 1), idx.getX(3 * t + 2)]; if (v.every((i) => pos.getX(i) > capx - 1e-5)) tris.push(v.map(id)); }
    const crown = crownField(geo, crownFor(style, slot));
    const P = (i) => [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const t0 = performance.now();
    const fp = fitFlank(tris, P, crown, { delaunay: false, fit: true });
    const ms1 = performance.now() - t0;
    // Outline by chaining boundary edges (directed, as the triangles run).
    const cnt = new Map(); for (const t of tris) for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3]; const u = a < b ? `${a},${b}` : `${b},${a}`; cnt.set(u, (cnt.get(u) ?? 0) + 1); }
    const next = new Map(); for (const t of tris) for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3]; const u = a < b ? `${a},${b}` : `${b},${a}`; if (cnt.get(u) === 1) next.set(a, b); }
    const start = next.keys().next().value; const loop = [start]; for (let v = next.get(start); v !== start; v = next.get(v)) loop.push(v);
    const contour = loop.map((i) => new THREE.Vector2(pos.getZ(i), pos.getY(i)));
    const ear = THREE.ShapeUtils.triangulateShape(contour, []).map((f) => f.map((j) => loop[j]));
    const t1 = performance.now();
    const full = fitFlank(ear, P, crown, { delaunay: true, fit: true });
    const ms2 = performance.now() - t1;
    const S = (T) => new Set(T.map((t) => [...t].sort((a, b) => a - b).join(",")));
    const glb = S(tris), mine = S(full.tris); let same = 0; for (const k of mine) if (glb.has(k)) same++;
    console.log(`${style.padEnd(7)} ${slot.padEnd(6)} outline ${loop.length}  GLB flank as a fixed point of the TS fit: ${fp.fSwaps} swaps (${ms1.toFixed(0)} ms)   TS pipeline from earcut: ${same}/${tris.length} triangles identical to the GLB's (${(100 * same / tris.length).toFixed(1)}%), ${ms2.toFixed(0)} ms`);
  }
}
