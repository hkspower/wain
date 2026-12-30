// Scratch: how far the stand-in's flank sits from the shipped loft's, at the
// heights door furniture is hung (both crowned, car frame, raycast from +x).
import * as THREE from "three";
import "/home/user/wain/tests/lib/dom-stub.mjs";
import { createCar } from "/home/user/wain/src/game/cars.ts";
import { loftOf } from "/home/user/wain/tests/lib/loft.mjs";
const ray = new THREE.Raycaster(); ray.far = 60;
const hitX = (mesh, y, z) => { ray.set(new THREE.Vector3(6, y, z), new THREE.Vector3(-1, 0, 0)); const h = ray.intersectObject(mesh, false); return h.length ? h[0].point.x : null; };
for (const style of ["sedan", "zx", "gtr", "rx7", "hatch", "pony", "pickup", "super", "suv"]) {
  const car = createCar({ style, body: 0xffffff, accent: 0x222222, kit: "street" });
  let pg; car.traverse((o) => { if (o.isMesh && o.userData.shell === "body") pg = o.geometry; });
  const loft = await loftOf(style);
  const P = new THREE.Mesh(pg), A = new THREE.Mesh(loft.body);
  P.updateMatrixWorld(true); A.updateMatrixWorld(true);
  pg.computeBoundingBox();
  const bb = pg.boundingBox;
  const row = [];
  for (const frac of [0.15, 0.35, 0.55, 0.75, 0.9]) {
    const y = bb.min.y + (bb.max.y - bb.min.y) * frac;
    const d = [];
    for (let i = 0; i <= 40; i++) {
      const z = bb.min.z + (bb.max.z - bb.min.z) * (0.2 + 0.6 * i / 40);
      const p = hitX(P, y, z), a = hitX(A, y, z);
      if (p !== null && a !== null) d.push((p - a) * 1000);
    }
    d.sort((x, y) => x - y);
    row.push(`y${y.toFixed(2)}: med ${d.length ? d[d.length >> 1].toFixed(0) : "-"} [${d.length ? d[0].toFixed(0) : "-"}..${d.length ? d[d.length - 1].toFixed(0) : "-"}]`);
  }
  console.log(`${style.padEnd(7)} stand-in minus shipped flank x, mm:  ${row.join("  ")}`);
}
