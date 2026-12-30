import * as THREE from "three";
import { pathToFileURL } from "node:url";
const root = process.cwd();
await import(pathToFileURL(`${root}/tests/lib/dom-stub.mjs`).href);
const { createCar } = await import(pathToFileURL(`${root}/src/game/cars.ts`).href);
const { loftOf } = await import(pathToFileURL(`${root}/tests/lib/loft.mjs`).href);
const ray = new THREE.Raycaster(); ray.far = 60;
const hitX = (mesh, y, z) => { ray.set(new THREE.Vector3(6, y, z), new THREE.Vector3(-1, 0, 0)); const h = ray.intersectObject(mesh, false); return h.length ? h[0].point.x : null; };
for (const style of ["sedan", "zx", "gtr", "rx7", "hatch", "pony", "pickup", "super", "suv"]) {
  const car = createCar({ style, body: 0xffffff, kit: "street" });
  let g; car.traverse((o) => { if (o.isMesh && o.userData.shell === "body") g = o.geometry; });
  const loft = await loftOf(style);
  const P = new THREE.Mesh(g), A = new THREE.Mesh(loft.body); P.updateMatrixWorld(true); A.updateMatrixWorld(true);
  g.computeBoundingBox(); const bb = g.boundingBox;
  const d = [], sd = [];
  for (const frac of [0.2, 0.4, 0.6, 0.8]) {
    const y = bb.min.y + (bb.max.y - bb.min.y) * frac;
    for (let i = 0; i <= 30; i++) {
      const z = bb.min.z + (bb.max.z - bb.min.z) * (0.2 + 0.6 * i / 30);
      const p = hitX(P, y, z), a = hitX(A, y, z);
      if (p !== null && a !== null) { d.push(Math.abs(p - a) * 1000); sd.push((p - a) * 1000); }
    }
  }
  d.sort((x, y) => x - y); sd.sort((x, y) => x - y);
  console.log(`${style.padEnd(7)} |stand-in - loft| over the doors: median ${d[d.length >> 1].toFixed(0)} mm, p90 ${d[Math.floor(d.length * 0.9)].toFixed(0)}, max ${d[d.length - 1].toFixed(0)}  (signed min ${sd[0].toFixed(0)} max ${sd[sd.length - 1].toFixed(0)})`);
}
