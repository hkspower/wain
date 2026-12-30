import * as THREE from "three";
import "./tests/lib/dom-stub.mjs";
const cars = await import("./src/game/cars.ts");
const { crownShell } = cars;
const recs = globalThis.__flank.filter((r) => r.flank === "crown");
const STY = ["sedan", "super", "pickup", "suv", "zx", "pony", "gtr", "rx7", "hatch"];
for (const k of [2, 8, 0]) {
  const r = recs[k];
  const pos = r.raw.attributes.position, idx = r.raw.index;
  let capx = 0; for (let i = 0; i < pos.count; i++) capx = Math.max(capx, Math.abs(pos.getX(i)));
  const vs = new Set();
  for (let t = 0; t < idx.count / 3; t++) { const v = [0,1,2].map((q) => idx.getX(3*t+q)); if (v.every((i) => pos.getX(i) > capx - 1e-5)) v.forEach((i) => vs.add(i)); }
  const ear = crownShell(r.raw.clone(), r.crown);
  const bb = new THREE.Box3().setFromBufferAttribute(r.final.attributes.position);
  const rows = [...vs].map((i) => ({ i, y: pos.getY(i), z: pos.getZ(i), e: ear.attributes.normal.getX(i), f: r.final.attributes.normal.getX(i) }));
  rows.sort((a, b) => a.f - b.f);
  console.log(STY[k], "z", bb.min.z.toFixed(2), bb.max.z.toFixed(2), "y", bb.min.y.toFixed(2), bb.max.y.toFixed(2));
  for (const w of rows.slice(0, 6)) console.log(`  y ${w.y.toFixed(3)} z ${w.z.toFixed(3)} ear nx ${w.e.toFixed(3)} fit nx ${w.f.toFixed(3)}`);
}
