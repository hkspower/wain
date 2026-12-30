import * as THREE from "three";
import "./tests/lib/dom-stub.mjs";
const cars = await import("./src/game/cars.ts");
const { crownShell } = cars;
const recs = globalThis.__flank.filter((r) => r.flank === "crown");
const STY = ["sedan", "super", "pickup", "suv", "zx", "pony", "gtr", "rx7", "hatch"];
function capVerts(geo, sign) {
  const pos = geo.attributes.position, idx = geo.index;
  let capx = 0;
  for (let i = 0; i < pos.count; i++) capx = Math.max(capx, Math.abs(pos.getX(i)));
  const vs = new Set(); const slots = [];
  for (let t = 0; t < idx.count / 3; t++) {
    const v = [0, 1, 2].map((k) => idx.getX(3 * t + k));
    if (v.every((i) => sign * pos.getX(i) > capx - 1e-5)) { v.forEach((i) => vs.add(i)); slots.push(t); }
  }
  return { vs: [...vs], slots };
}
for (let k = 0; k < recs.length; k++) {
  const r = recs[k];
  const capR = capVerts(r.raw, 1), capL = capVerts(r.raw, -1);
  const ear = crownShell(r.raw.clone(), r.crown);
  const fit = r.final;
  const stat = (g, vs, sign) => {
    const N = g.attributes.normal;
    let min = 1, lt = 0, sum = 0;
    for (const i of vs) { const nx = sign * N.getX(i); min = Math.min(min, nx); if (nx < 0.7) lt++; sum += nx; }
    return `min ${min.toFixed(3)} <0.7: ${lt} mean ${(sum / vs.length).toFixed(3)}`;
  };
  // inward area after crown on the fitted
  const inward = (g, slots, sign) => {
    const P = g.attributes.position, idx = g.index; let tot = 0, bad = 0, cnt = 0;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (const t of slots) {
      a.fromBufferAttribute(P, idx.getX(3 * t)); b.fromBufferAttribute(P, idx.getX(3 * t + 1)); c.fromBufferAttribute(P, idx.getX(3 * t + 2));
      const n = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
      tot += n.length(); if (n.x * sign < 0) { bad += n.length(); cnt++; }
    }
    return `${cnt} tris ${(100 * bad / tot).toFixed(3)}%`;
  };
  console.log(`${STY[k].padEnd(7)} R normals earcut: ${stat(ear, capR.vs, 1)} | fit: ${stat(fit, capR.vs, 1)} | L fit: ${stat(fit, capL.vs, -1)} | inward ear ${inward(ear, capR.slots, 1)} fit ${inward(fit, capR.slots, 1)} L ${inward(fit, capL.slots, -1)}`);
}
