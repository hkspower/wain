import * as THREE from "three";
import { readFileSync } from "node:fs";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import "/home/user/wain/tests/lib/dom-stub.mjs";
const root = process.argv[2];
const { createCar, crownFor, crownShell } = await import(`${root}/src/game/cars.ts`);
const { shellFit } = await import(`${root}/src/game/models.ts`);
const { CARS } = await import(`${root}/src/game/mods.ts`);
const record = CARS.find((c) => c.id === "black-demon");
const opts = { body: record.color, style: record.style, kit: record.kit, raceKit: true, finish: record.finish, lengthM: record.lengthM,
  tint: record.glass?.tint, tintFilm: record.glass?.film, rims: record.rims, livery: record.livery, trike: record.trike, fullStripe: true };
const buf = readFileSync("/home/user/wain/public/models/car-gtr.glb");
const shells = await new Promise((res) => new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "", (g) => {
  const out = {}; g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => { if (!o.isMesh) return; const geo = o.geometry.clone(); geo.applyMatrix4(o.matrixWorld); out[o.name.toLowerCase()] = geo; });
  res(out); }, () => res(null)));
for (const slot of ["body", "canopy", "roof"]) if (shells[slot]) crownShell(shells[slot], crownFor("gtr", slot));
for (const loft of [false, true]) {
  const g = createCar(opts);
  const by = {}; g.traverse((o) => { if (o.isMesh && o.userData.shell) by[o.userData.shell] = o; });
  if (loft) { by.body.geometry = shells.body; g.userData.refitShell?.(shells.body); by.canopy.geometry = shells.canopy; by.roof.geometry = shells.roof; g.userData.refitCabin?.(shells.canopy); }
  g.scale.set(1,1,1); g.updateMatrixWorld(true);
  const skin = new THREE.Mesh(by.body.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); skin.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const marks = [], stripes = [];
  g.traverse((o) => { if (o.userData.decal === "demon-flank") marks.push(o); if (o.userData.decal === "full-stripe") stripes.push(o); });
  console.log(`== ${loft ? "LOFT" : "EXTR"}`);
  for (const s of stripes) { const b = new THREE.Box3().setFromObject(s); console.log(` stripe y ${b.min.y.toFixed(3)}..${b.max.y.toFixed(3)} z ${b.min.z.toFixed(3)}..${b.max.z.toFixed(3)} x ${b.min.x.toFixed(3)}..${b.max.x.toFixed(3)}`); }
  for (const s of marks) { const b = new THREE.Box3().setFromObject(s); console.log(` mark   y ${b.min.y.toFixed(3)}..${b.max.y.toFixed(3)} z ${b.min.z.toFixed(3)}..${b.max.z.toFixed(3)} x ${b.min.x.toFixed(3)}..${b.max.x.toFixed(3)}`); }
  // at sample points in the mark/stripe overlap, x of skin, stripe, mark
  { let n=0, both=0, maxd=0, out=0;
    for (let y = 0.57; y <= 0.846; y += 0.005) for (let z = -0.658; z <= -0.382; z += 0.005) {
      const hx = (objs) => { ray.set(new THREE.Vector3(5, y, z), new THREE.Vector3(-1,0,0)); const h = ray.intersectObjects(objs, false)[0]; return h ? h.point.x : null; };
      const a = hx(stripes), b = hx(marks); n++;
      if (a !== null && b !== null) { both++; maxd = Math.max(maxd, Math.abs(a-b)); if (a > b + 1e-5) out++; }
    }
    console.log(`  mark samples ${n}, under the stripe too ${both} (${(100*both/n).toFixed(0)}%), max |dx| ${(maxd*1000).toFixed(3)} mm, stripe outside mark at ${out}`);
  }
  for (const side of [1]) for (const [y, z] of [[0.70, -0.5]]) {
    const at = (objs) => { ray.set(new THREE.Vector3(side*5, y, z), new THREE.Vector3(-side,0,0)); const h = ray.intersectObjects(objs, false)[0]; return h ? h.point.x.toFixed(4) : "-"; };
    console.log(`  y ${y} z ${z}: skin ${at([skin])} stripe ${at(stripes)} mark ${at(marks)}`);
  }
}
