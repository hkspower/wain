import * as THREE from "three";
import { readFileSync } from "node:fs";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import "./tests/lib/dom-stub.mjs";
const cars = await import("./src/game/cars.ts");
const { crownStations, cutFlank, crownFor, STYLE_ORDER } = cars;
const recs = globalThis.__flank.filter((r) => r.flank === "crown");
const loader = new GLTFLoader();
const rawBody = (style) => new Promise((res) => {
  const buf = readFileSync(`/home/user/wain/public/models/car-${style}.glb`);
  loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "", (g) => {
    let body = null; g.scene.updateMatrixWorld(true);
    g.scene.traverse((o) => { if (o.isMesh && o.name.toLowerCase() === "body") { body = o.geometry.clone(); body.applyMatrix4(o.matrixWorld); } });
    res(body);
  }, () => res(null));
});
function capOf(geo, sign) {
  const pos = geo.attributes.position, idx = geo.index;
  let capx = 0;
  for (let i = 0; i < pos.count; i++) capx = Math.max(capx, Math.abs(pos.getX(i)));
  const slots = [];
  for (let t = 0; t < idx.count / 3; t++) {
    const v = [0, 1, 2].map((k) => idx.getX(3 * t + k));
    if (v.every((i) => sign * pos.getX(i) > capx - 1e-5)) slots.push({ t, v });
  }
  return { capx, slots };
}
const STY = ["sedan", "super", "pickup", "suv", "zx", "pony", "gtr", "rx7", "hatch"]; // call-site order in cars.ts
for (let k = 0; k < recs.length; k++) {
  const style = STY[k];
  const r = recs[k];
  const loft = await rawBody(style);
  if (!loft) { console.log(style, "no glb"); continue; }
  const keyOf = (P, i, q = 1e4) => `${Math.round(P.getY(i) * q)},${Math.round(P.getZ(i) * q)}`;
  const Pl = loft.attributes.position, Pf = r.fitted.attributes.position;
  const Lc = capOf(loft, 1), Fc = capOf(r.fitted, 1);
  const lk = new Set(Lc.slots.flatMap(({ v }) => v.map((i) => keyOf(Pl, i))));
  const fk = new Set(Fc.slots.flatMap(({ v }) => v.map((i) => keyOf(Pf, i))));
  const common = [...fk].filter((x) => lk.has(x)).length;
  const triKey = (P, v) => v.map((i) => keyOf(P, i)).sort().join("|");
  const lt = new Set(Lc.slots.map(({ v }) => triKey(Pl, v)));
  const ft = new Set(Fc.slots.map(({ v }) => triKey(Pf, v)));
  const commonT = [...ft].filter((x) => lt.has(x)).length;
  console.log(`${style.padEnd(7)} outline loft ${lk.size} stand-in ${fk.size} common(0.1mm) ${common} | tris loft ${lt.size} stand-in ${ft.size} common ${commonT}`);
}
