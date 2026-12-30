// usage: node ... rally.mjs <srcRoot> [styles,comma]
// For each flank decal of the rally pack (and full stripe / police band if asked),
// the share of a 6x6 grid of points on it that has a NON-decal, NON-shell solid
// standing outside it along its outward normal; and which part that is.
import * as THREE from "three";
import { readFileSync, existsSync } from "node:fs";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import "/home/user/wain/tests/lib/dom-stub.mjs";
const root = process.argv[2];
const STYLES = (process.argv[3] ?? "sedan,zx,gtr,rx7,hatch,pony,pickup,super,suv").split(",");
const extra = JSON.parse(process.argv[4] ?? '{"stickers":true,"name":"TEST"}');
const { createCar, crownFor, crownShell } = await import(`${root}/src/game/cars.ts`);
const { shellFit } = await import(`${root}/src/game/models.ts`);

async function loftOf(style) {
  const file = `/home/user/wain/public/models/car-${style}.glb`;
  if (!existsSync(file)) return null;
  const buf = readFileSync(file);
  const out = await new Promise((res) => new GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "", (g) => {
    const o2 = {}; g.scene.updateMatrixWorld(true);
    g.scene.traverse((o) => { if (!o.isMesh) return; const geo = o.geometry.clone(); geo.applyMatrix4(o.matrixWorld); o2[o.name.toLowerCase()] = geo; });
    res(o2);
  }, () => res(null)));
  if (out) for (const slot of ["body", "canopy", "roof"]) if (out[slot]) crownShell(out[slot], crownFor(style, slot));
  return out;
}

const isDecal = (m) => m.userData.decal || m.material?.name === "decal" || m.material?.name === "police-band" || m.userData.noShadow;
const label = (m) => {
  if (m.userData.decal) return m.userData.decal;
  const p = m.geometry.parameters;
  if (p && p.width !== undefined) {
    if (Math.abs(p.width - 0.34) < 1e-6) return "roundel";
    if (Math.abs(p.width - 0.86) < 1e-6) return "wordmark";
    if (Math.abs(p.width - 0.32) < 1e-6) return "crew-mark";
    return `plane${p.width.toFixed(2)}x${p.height.toFixed(3)}`;
  }
  return "ribbon";
};
const tagOf = (m) => m.userData.flank ?? (m.userData.archFlare ? "flare" : m.userData.archLip ? "lip" : m.userData.trim ?? m.material?.name ?? "?");

const ray = new THREE.Raycaster();
for (const style of STYLES) {
  const loft = await loftOf(style);
  for (const onLoft of [false, true]) {
    const g = createCar({ style, body: 0xffffff, accent: 0x222222, kit: "street", ...extra });
    if (onLoft) {
      const by = {};
      g.traverse((o) => { if (o.isMesh && o.userData.shell) by[o.userData.shell] = o; });
      for (const slot of ["body", "canopy", "roof"]) {
        if (!loft?.[slot] || !by[slot]) continue;
        if (!shellFit(loft[slot], by[slot].geometry).ok) { console.log(`${style} ${slot} loft refused`); continue; }
        by[slot].geometry = loft[slot];
        if (slot === "body") g.userData.refitShell?.(loft[slot]);
      }
      g.userData.refitCabin?.(by.canopy.geometry);
    }
    g.scale.set(1, 1, 1); g.updateMatrixWorld(true);
    const solids = [], decals = [];
    g.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      if (isDecal(o)) { decals.push(o); return; }
      if (o.userData.shell) return;
      const c = new THREE.Mesh(o.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      c.matrixWorld.copy(o.matrixWorld); c.userData.src = o; solids.push(c);
    });
    const rows = [];
    for (const d of decals) {
      const b = new THREE.Box3().setFromObject(d);
      const cx = (b.min.x + b.max.x) / 2;
      if (Math.abs(cx) < 0.5) continue; // flank only
      const side = Math.sign(cx);
      const n = new THREE.Vector3(side, 0, 0);
      let hit = 0, tot = 0; const by = {};
      for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
        const y = b.min.y + (b.max.y - b.min.y) * (i + 0.5) / 8;
        const z = b.min.z + (b.max.z - b.min.z) * (j + 0.5) / 8;
        // point on the decal: cast inward from outside to find it
        ray.set(new THREE.Vector3(side * 5, y, z), new THREE.Vector3(-side, 0, 0)); ray.far = 10;
        const onD = ray.intersectObject(d, false)[0];
        if (!onD) continue;
        tot++;
        ray.set(onD.point.clone().addScaledVector(n, 0.001), n); ray.far = 1;
        const h = ray.intersectObjects(solids, false)[0];
        if (h) { hit++; const t = tagOf(h.object.userData.src); by[t] = (by[t] ?? 0) + 1; }
      }
      if (!tot) continue;
      rows.push(`${label(d)}${side > 0 ? "+" : "-"} ${(100 * hit / tot).toFixed(0)}%${hit ? " " + JSON.stringify(by) : ""}`);
    }
    rows.sort();
    console.log(`${style.padEnd(6)} ${onLoft ? "LOFT" : "EXTR"}  ${rows.join(" | ")}`);
  }
}
