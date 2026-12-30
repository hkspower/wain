// Count crowned flank triangles whose normal x points into the car, and their area share.
import * as THREE from "three";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
const root = process.cwd();
await import(pathToFileURL(`${root}/tests/lib/dom-stub.mjs`).href);
const { createCar, crownFor, crownShell } = await import(pathToFileURL(`${root}/src/game/cars.ts`).href);
const loader = new GLTFLoader();
const raw = (style) => new Promise((res) => { const buf = readFileSync(`${root}/public/models/car-${style}.glb`); loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "", (g) => { let b; g.scene.updateMatrixWorld(true); g.scene.traverse((o) => { if (o.isMesh && o.name.toLowerCase() === "body") { b = o.geometry.clone(); b.applyMatrix4(o.matrixWorld); } }); res(b); }); });
const count = (pos, tris) => { let n = 0, ar = 0, tot = 0; const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); const where = []; for (const v of tris) { a.fromBufferAttribute(pos, v[0]); b.fromBufferAttribute(pos, v[1]); c.fromBufferAttribute(pos, v[2]); const nn = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)); tot += nn.length() / 2; if (nn.x < 0 && nn.length() > 1e-12) { n++; ar += nn.length() / 2; where.push(`y${((a.y + b.y + c.y) / 3).toFixed(2)} z${((a.z + b.z + c.z) / 3).toFixed(2)} ${(nn.length()/2*1e6).toFixed(0)}mm2`); } } return { n, share: ar / tot, where: where.slice(0, 4) }; };
for (const style of ["sedan", "zx", "gtr", "rx7", "hatch", "pony", "pickup", "super", "suv"]) {
  const car = createCar({ style, body: 0xffffff, kit: "street" });
  let body; car.traverse((o) => { if (o.isMesh && o.userData.shell === "body") body = o.geometry; });
  const g0 = body.groups.find((g) => g.materialIndex === 0);
  const tris = []; for (let t = g0.start; t < g0.start + g0.count; t += 3) { const v = [body.index.getX(t), body.index.getX(t + 1), body.index.getX(t + 2)]; if (v.every((i) => body.attributes.position.getX(i) > 0)) tris.push(v); }
  const s = count(body.attributes.position, tris);
  const L = await raw(style); const pos = L.attributes.position; let capx = 0; for (let i = 0; i < pos.count; i++) capx = Math.max(capx, Math.abs(pos.getX(i)));
  const lt = []; for (let t = 0; t < L.index.count / 3; t++) { const v = [L.index.getX(3 * t), L.index.getX(3 * t + 1), L.index.getX(3 * t + 2)]; if (v.every((i) => pos.getX(i) > capx - 1e-5)) lt.push(v); }
  crownShell(L, crownFor(style, "body")); const l = count(L.attributes.position, lt);
  console.log(`${style.padEnd(7)} stand-in ${s.n} inward (${(s.share * 100).toFixed(3)}% of area) ${s.where.join("; ")}   loft ${l.n} inward (${(l.share * 100).toFixed(3)}%) ${l.where.join("; ")}`);
}
