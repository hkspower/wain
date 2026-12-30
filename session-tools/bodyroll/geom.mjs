// real hub geometry and arch room for every car, from createCar
import * as THREE from "three";
const M = await import(process.cwd()+"/src/game/mods.ts");
const C = await import(process.cwd()+"/src/game/cars.ts");
for (const c of M.CARS) {
  const g = C.createCar({ body: 0x888888, style: c.style, kit: c.kit, lengthM: c.lengthM, widthMul: c.widthMul, trike: c.trike });
  g.updateMatrixWorld(true);
  const w = g.userData.wheels.map(w => w.getWorldPosition(new THREE.Vector3()));
  const box = new THREE.Box3().setFromObject(g);
  console.log(c.id.padEnd(16), "t", w.map(p=>p.x.toFixed(2)).join(","), "z", w.map(p=>p.z.toFixed(2)).join(","), "r", w[0].y.toFixed(3), w.at(-1).y.toFixed(3), "h", box.max.y.toFixed(2));
}
