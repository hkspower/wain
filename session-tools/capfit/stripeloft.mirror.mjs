// Scratch: the full-length flank stripe (flankRibbon on the stand-in, not
// refit) against the stand-in and against the loft. Share of its vertices
// inside the paint, and the worst depth.
import * as THREE from "three";
import "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/capfit/mirror/tests/lib/dom-stub.mjs";
import { createCar } from "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/capfit/mirror/src/game/cars.ts";
import { wearLoft } from "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/capfit/mirror/tests/lib/loft.mjs";
const ray = new THREE.Raycaster();
const dbl = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const skin = (m, y, z) => { ray.set(new THREE.Vector3(6, y, z), new THREE.Vector3(-1, 0, 0)); const h = ray.intersectObject(m, false)[0]; return h ? h.point.x : null; };
for (const style of ["sedan", "zx", "gtr", "rx7", "hatch", "pony", "pickup", "super", "suv"]) {
  const car = createCar({ style, body: 0xffffff, accent: 0x222222, kit: "street", fullStripe: true });
  let body; car.traverse((o) => { if (o.isMesh && o.userData.shell === "body") body = o; });
  const proc = new THREE.Mesh(body.geometry, dbl); proc.updateMatrixWorld(true);
  await wearLoft(car, style);
  const loft = new THREE.Mesh(body.geometry, dbl); loft.updateMatrixWorld(true);
  const strip = car.children.find((o) => o.userData?.decal === "full-stripe" && o.geometry.boundingBox?.max.x > 0 || (o.userData?.decal === "full-stripe" && (o.geometry.computeBoundingBox(), o.geometry.boundingBox.max.x > 0)));
  if (!strip) { console.log(style, "no stripe"); continue; }
  const p = strip.geometry.attributes.position;
  const res = (m) => { let n = 0, inside = 0, worst = 0; for (let i = 0; i < p.count; i++) { const s = skin(m, p.getY(i), p.getZ(i)); if (s === null) continue; n++; const off = (p.getX(i) - s) * 1000; if (off < 0) inside++; worst = Math.min(worst, off); } return `${((inside / Math.max(1, n)) * 100).toFixed(0)}% inside, worst ${worst.toFixed(0)} mm`; };
  console.log(`${style.padEnd(7)} stand-in: ${res(proc)}   loft: ${res(loft)}`);
}
