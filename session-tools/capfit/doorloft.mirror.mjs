// Scratch: doorfit's standoff, measured twice: against the stand-in body the
// furniture was fitted to, and against the authored loft the game swaps in.
import * as THREE from "three";
import "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/capfit/mirror/tests/lib/dom-stub.mjs";
import { createCar } from "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/capfit/mirror/src/game/cars.ts";
import { wearLoft } from "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/capfit/mirror/tests/lib/loft.mjs";
const ray = new THREE.Raycaster();
const dbl = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
const skin = (m, y, z) => { ray.set(new THREE.Vector3(6, y, z), new THREE.Vector3(-1, 0, 0)); const h = ray.intersectObject(m, false)[0]; return h ? h.point.x : null; };
console.log("worst standoff (mm) of each flank detail: stand-in body | after the loft swap");
for (const style of ["sedan", "zx", "gtr", "rx7", "hatch", "pony", "pickup", "super", "suv"]) {
  const car = createCar({ style, body: 0xffffff, accent: 0x222222, kit: "street" });
  let body; car.traverse((o) => { if (o.isMesh && o.userData.shell === "body") body = o; });
  const proc = new THREE.Mesh(body.geometry, dbl); proc.updateMatrixWorld(true);
  const worn = await wearLoft(car, style);
  const loft = new THREE.Mesh(body.geometry, dbl); loft.updateMatrixWorld(true);
  const found = {};
  for (const o of car.children) {
    const tag = o.userData?.flank;
    if (!tag || !o.isMesh || tag === "pillar" || o.position.x < 0.2) continue;
    o.geometry.computeBoundingBox();
    (found[tag] ??= []).push({ x: o.position.x + o.geometry.boundingBox.max.x, y: o.position.y, z: o.position.z });
  }
  const cells = [];
  for (const tag of ["shutline", "handle", "crease", "belt", "skirt"]) {
    const w = (m) => { let worst = null; for (const e of found[tag] ?? []) { const s = skin(m, e.y, e.z); if (s === null) continue; const off = (e.x - s) * 1000; if (worst === null || Math.abs(off) > Math.abs(worst)) worst = off; } return worst === null ? "--" : worst.toFixed(0); };
    cells.push(`${tag} ${w(proc)} | ${w(loft)}`);
  }
  console.log(`${style.padEnd(7)} (${worn.body})  ${cells.join("   ")}`);
}
