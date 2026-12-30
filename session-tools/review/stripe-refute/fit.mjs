import * as THREE from "three";
import { readFileSync } from "node:fs";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import "/home/user/wain/tests/lib/dom-stub.mjs";
const root = process.argv[2];
const { createCar, crownFor, crownShell } = await import(`${root}/src/game/cars.ts`);
const { shellFit } = await import(`${root}/src/game/models.ts`);
const { CARS } = await import(`${root}/src/game/mods.ts`);
const record = CARS.find((c) => c.id === "black-demon");
const opts = { body: record.color, style: record.style, kit: record.kit, raceKit: record.kit === "attack", finish: record.finish, lengthM: record.lengthM,
  tint: record.glass?.tint, tintFilm: record.glass?.film, rims: record.rims, livery: record.livery, trike: record.trike, fullStripe: true };
const buf = readFileSync("/home/user/wain/public/models/car-gtr.glb");
const shells = await new Promise((res) => new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "", (g) => {
  const out = {}; g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => { if (!o.isMesh) return; const geo = o.geometry.clone(); geo.applyMatrix4(o.matrixWorld); out[o.name.toLowerCase()] = geo; });
  res(out); }, () => res(null)));
crownShell(shells.body, crownFor("gtr", "body"));
const g = createCar(opts);
let body; g.traverse((o) => { if (o.isMesh && o.userData.shell === "body") body = o; });
console.log("shellFit", JSON.stringify(shellFit(shells.body, body.geometry)));
// how much of the full stripe is buried / exposed along its length on the loft (HEAD vs WT)
body.geometry = shells.body; g.userData.refitShell?.(shells.body); g.scale.set(1,1,1); g.position.set(0,0,0); g.rotation.set(0,0,0); g.updateMatrixWorld(true);
const skin = new THREE.Mesh(shells.body, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); skin.updateMatrixWorld(true);
const stripes = []; g.traverse((o) => { if (o.userData.decal === "full-stripe") stripes.push(o); });
const ray = new THREE.Raycaster(); let n = 0, buried = 0;
for (let z = -2.2; z <= 1.55; z += 0.05) for (let y = 0.68; y <= 0.81; y += 0.02) {
  ray.set(new THREE.Vector3(5, y, z), new THREE.Vector3(-1, 0, 0));
  const s = ray.intersectObjects(stripes, false)[0], k = ray.intersectObject(skin, false)[0];
  if (!s || !k) continue; n++; if (s.point.x < k.point.x - 1e-4) buried++; else if (Math.abs(z+0.5)<0.03 && Math.abs(y-0.70)<0.011) console.log(" z",z.toFixed(2),"y",y.toFixed(2),"stripe",s.point.x.toFixed(4),"skin",k.point.x.toFixed(4));
}
console.log(`stripe samples ${n}, buried under loft ${buried} (${(100*buried/n).toFixed(0)}%)`);
