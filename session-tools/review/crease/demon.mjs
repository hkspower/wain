// usage: node ... demon.mjs <srcRoot>   (srcRoot = /home/user/wain or .../head)
import * as THREE from "three";
import { readFileSync } from "node:fs";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import "/home/user/wain/tests/lib/dom-stub.mjs";
const root = process.argv[2];
const { createCar, crownFor, crownShell } = await import(`${root}/src/game/cars.ts`);
const { shellFit } = await import(`${root}/src/game/models.ts`);
const { CARS } = await import(`${root}/src/game/mods.ts`);

const record = CARS.find((c) => c.id === "black-demon");
const opts = {
  body: record.color, style: record.style, kit: record.kit, raceKit: record.kit === "attack",
  finish: record.finish, lengthM: record.lengthM, tint: record.glass?.tint, tintFilm: record.glass?.film,
  rims: record.rims, livery: record.livery, trike: record.trike,
};
const buf = readFileSync("/home/user/wain/public/models/car-gtr.glb");
const shells = await new Promise((res) => new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "", (g) => {
  const out = {}; g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => { if (!o.isMesh) return; const geo = o.geometry.clone(); geo.applyMatrix4(o.matrixWorld); out[o.name.toLowerCase()] = geo; });
  res(out);
}, () => res(null)));
for (const slot of ["body", "canopy", "roof"]) if (shells[slot]) crownShell(shells[slot], crownFor("gtr", slot));

function build(loft) {
  const g = createCar(opts);
  if (loft) {
    const by = {};
    g.traverse((o) => { if (o.isMesh && o.userData.shell) by[o.userData.shell] = o; });
    const fit = shellFit(shells.body, by.body.geometry);
    if (!fit.ok) throw new Error(fit.reason);
    by.body.geometry = shells.body;
    g.userData.refitShell?.(shells.body);
    if (by.canopy && shells.canopy) by.canopy.geometry = shells.canopy;
    if (by.roof && shells.roof) by.roof.geometry = shells.roof;
    g.userData.refitCabin?.(shells.canopy);
  }
  g.scale.set(1, 1, 1); g.updateMatrixWorld(true);
  return g;
}
const boxOf = (o) => new THREE.Box3().setFromObject(o);
const f3 = (v) => v.toFixed(3);
for (const loft of [false, true]) {
  const g = build(loft);
  console.log(`\n== ${loft ? "LOFT" : "EXTRUDED"}  beltY=${g.userData.beltY}`);
  const body = []; g.traverse((o) => { if (o.isMesh && o.userData.shell === "body") body.push(o); });
  const skin = new THREE.Mesh(body[0].geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); skin.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  const skinX = (side, y, z) => { ray.set(new THREE.Vector3(side * 30, y, z), new THREE.Vector3(-side, 0, 0)); const h = ray.intersectObject(skin, false)[0]; return h ? h.point.x : null; };
  g.traverse((o) => {
    if (!o.isMesh) return;
    const tag = o.userData.flank ?? (String(o.userData.decal ?? "").startsWith("demon-flank") ? "MARK" : null);
    if (!tag) return;
    const b = boxOf(o);
    const side = Math.sign(b.min.x + b.max.x);
    const cy = (b.min.y + b.max.y) / 2, cz = (b.min.z + b.max.z) / 2;
    const sx = skinX(side, cy, cz);
    const outer = side > 0 ? b.max.x : -b.min.x;
    console.log(`${tag.padEnd(9)} side ${side>0?"+":"-"} y ${f3(b.min.y)}..${f3(b.max.y)} z ${f3(b.min.z)}..${f3(b.max.z)}  outer-face ${sx===null?"?":((outer - Math.abs(sx))*1000).toFixed(0)} mm off skin at centre`);
  });
}
