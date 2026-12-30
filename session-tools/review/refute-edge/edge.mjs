import * as THREE from "three";
import "/home/user/wain/tests/lib/dom-stub.mjs";
const mod = await import(process.env.CARS ?? "/home/user/wain/src/game/cars.ts");
const { createCar } = mod;
const { loftOf } = await import("/home/user/wain/tests/lib/loft.mjs");
const STYLES = ["sedan", "zx", "gtr", "rx7", "hatch", "pony", "pickup", "super", "suv"];
function slab(geo, z, pad = 1e-6) {
  const pos = geo.attributes.position;
  const idx = geo.index;
  const keep = [];
  const n = (idx ? idx.count : pos.count) / 3;
  for (let t = 0; t < n; t++) {
    const v = [0, 1, 2].map((k) => (idx ? idx.getX(3 * t + k) : 3 * t + k));
    const zs = v.map((i) => pos.getZ(i));
    if (Math.min(...zs) - pad <= z && Math.max(...zs) + pad >= z) keep.push(...v);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", pos);
  g.setIndex(keep);
  g.computeBoundingSphere();
  return new THREE.Mesh(g);
}

/** Sideways rays from +x at one station: [{ y, x, nx }] where they hit. */
function rakeAt(geo, z, ys) {
  const mesh = slab(geo, z);
  mesh.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  ray.far = 60;
  const org = new THREE.Vector3(), dir = new THREE.Vector3(-1, 0, 0);
  const at = [];
  for (const y of ys) {
    org.set(30, y, z);
    ray.set(org, dir);
    const h = ray.intersectObject(mesh, false);
    if (!h.length || !h[0].face) { at.push(null); continue; }
    at.push({ y, x: h[0].point.x, nx: Math.abs(h[0].face.normal.x) });
  }
  mesh.geometry.dispose();
  return at;
}

/** caredges' rolled-shoulder walk, step for step: ten bonnet stations, the
 *  deck found by its normal from the top down, then the flank below it. */
function edgeOf(geo) {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const zMid = (bb.min.z + bb.max.z) / 2;
  const ys = Array.from({ length: 601 }, (_, i) => bb.min.y + ((bb.max.y - bb.min.y) * i) / 600);
  const step = (bb.max.y - bb.min.y) / 600;
  const spans = [];
  for (let s = 0; s < 10; s++) {
    const z = zMid + (0.3 + 0.06 * s) * (bb.max.z - zMid);
    const at = rakeAt(geo, z, ys).filter(Boolean);
    let deck = -1;
    for (let i = at.length - 1; i >= 0; i--) if (at[i].nx <= 0.26) { deck = i; break; }
    let flank = -1;
    for (let i = deck; i >= 0; i--) if (at[i].nx >= 0.97) { flank = i; break; }
    const span = deck > 0 && flank >= 0 ? at[deck].y - at[flank].y : -1;
    if (span > step * 3) spans.push(span);
  }
  spans.sort((a, b) => a - b);
  return { m: spans.length ? spans[Math.floor(spans.length / 2)] : 0, stations: spans.length };
}


for (const style of STYLES) {
  const car = createCar({ style, body: 0xffffff, kit: "street" });
  let body = null;
  car.traverse((o) => { if (o.isMesh && o.userData.shell === "body") body = o.geometry; });
  const e1 = edgeOf(body);
  let e2 = { m: NaN, stations: -1 };
  if (!process.env.NOLOFT) { const loft = (await loftOf(style))?.body; e2 = edgeOf(loft); }
  const ratio = e2.m > 0 ? e1.m / e2.m : 0;
  console.log(style.padEnd(7), "fit", body.userData.flankFit, "stand", (e1.m*1000).toFixed(0), e1.stations+"/10", "loft", (e2.m*1000).toFixed(0), e2.stations+"/10", "ratio", ratio.toFixed(2), (e1.m > 0.05 && ratio > 2.5) ? "FAIL" : "ok");
}
