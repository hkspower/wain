// The stand-in body's flank, against the loft that replaces it.
//
//   npm run test:standin      (no browser, no dev server)
//
// Every car is built with an EXTRUDED body (cars.ts extrudeProfile) and
// wears it until its authored loft (public/models/car-<style>.glb) lands
// and models.ts swaps it in. Both flanks are the same kind of thing: a flat
// cap whose only vertices are its outline, crowned at load. What decides
// their shape is how each cap is cut into triangles, because the crown
// moves only vertices and the flank is whatever the triangles span.
// build_assets.py cuts the loft's by a rule that follows the crown;
// extrudeProfile used to leave earcut's cut, whose slivers from the bonnet
// to the nose and tail leaned the door in under the shoulder (caredges:
// stand-in 82 to 272 mm of rolled shoulder against 15 to 27 on the loft),
// so the car changed shape when the download landed. extrudeProfile now
// cuts the nine bodies by the same rule (fitFlankToCrown). This holds it:
//
//   fit      the cut ran on every body (it falls back to earcut, with a
//            console warning, on anything unexpected; that must fail here),
//            it came from src/game/flankcuts.ts, and the stored cut is the
//            one the rule gives today (npm run gen:flankcuts if not)
//   edge     caredges' rolled-shoulder walk on both shells, judged by its
//            own STANDIN_FLOOR and STANDIN_RATIO
//   gap      the two flanks, ray for ray, across the doors
//   caps     check-shell-caps' rules, on the stand-in's caps
//   parity   every shipped body flank is a fixed point of cars.ts cutFlank,
//            so the TypeScript rule is still the Blender one
import * as THREE from "three";
import { readFileSync } from "node:fs";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import "./lib/dom-stub.mjs";

// Before cars.ts runs: check every stored flank cut against the rule.
globalThis.__nrFlank = { verify: true };
const { createCar, crownFor, crownStations, cutFlank } = await import("../src/game/cars.ts");
const { loftOf } = await import("./lib/loft.mjs");

const STYLES = ["sedan", "zx", "gtr", "rx7", "hatch", "pony", "pickup", "super", "suv"];
// tools/shots/caredges.mjs: the stand-in fails when its shoulder is over
// the floor AND over this many times the shipped shell's.
const STANDIN_RATIO = 2.5;
const STANDIN_FLOOR = 0.05;
// The flanks, ray for ray: where both shells answer sideways.
const GAP_MEDIAN = 0.005;
const GAP_P90 = 0.01;
// scripts/check-shell-caps.mjs, body slot.
const MAX_CREASE = 45;
const MAX_FAN = 0.35;
const LONG_EDGE = 0.3;
const FOLD_DEG = 2;
const THIN = 2e-3;
const ON_FLANK = 1e-5;
// check-shell-caps counts triangles wound into the car on the FLAT flank;
// the stand-in is only ever seen crowned, so it is judged crowned, by area.
// The crown itself folds a sliver of every flank over at the shoulder lip
// and the plan taper: 0.007 to 0.28% of the area on the shipped lofts,
// 0.007 to 0.22% on the stand-in. Earcut's cut was up to 1.5% (zx). A
// triangle written the wrong way round is a hole a few percent wide.
const MAX_INWARD = 0.005;

const fail = [];

/** A copy of `geo` that draws only the triangles whose z range holds `z`.
 *  It shares the position attribute, so a ray hits exactly what it would
 *  hit on the whole shell, a hundred times sooner on a 90k-triangle loft. */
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

/** The two flanks across the doors: |x| apart where both face sideways. */
function gapOf(stand, loft) {
  stand.computeBoundingBox();
  const bb = stand.boundingBox;
  const len = bb.max.z - bb.min.z, h = bb.max.y - bb.min.y;
  const ys = Array.from({ length: 8 }, (_, i) => bb.min.y + h * (0.2 + (0.4 * i) / 7));
  const gaps = [];
  for (let k = 0; k < 12; k++) {
    const z = bb.min.z + len * (0.2 + (0.6 * k) / 11);
    const a = rakeAt(stand, z, ys), b = rakeAt(loft, z, ys);
    for (let i = 0; i < ys.length; i++)
      if (a[i] && b[i] && a[i].nx >= 0.9 && b[i].nx >= 0.9) gaps.push(Math.abs(a[i].x - b[i].x));
  }
  gaps.sort((p, q) => p - q);
  const q = (f) => (gaps.length ? gaps[Math.min(gaps.length - 1, Math.floor(f * gaps.length))] : NaN);
  return { n: gaps.length, median: q(0.5), p90: q(0.9), max: gaps.length ? gaps[gaps.length - 1] : NaN };
}

/** check-shell-caps' measure, on a stand-in body that is already crowned.
 *  The caps are ExtrudeGeometry's material group 0 (both lids), split by
 *  side; the rest follows that script line for line. */
function capsOf(geo) {
  const pos = geo.attributes.position.array;
  const idx = geo.index;
  const g0 = geo.groups.find((g) => g.materialIndex === 0);
  if (!g0) return null;
  const sides = { right: { sign: 1, tris: [] }, left: { sign: -1, tris: [] } };
  for (let t = g0.start; t < g0.start + g0.count; t += 3) {
    const v = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
    for (const s of Object.values(sides)) if (v.every((i) => s.sign * pos[i * 3] > 0)) s.tris.push(v);
  }
  const key = (i) => `${Math.round(pos[i * 3 + 1] * 1e6)},${Math.round(pos[i * 3 + 2] * 1e6)}`;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const at = (i, out) => out.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
  const out = {};
  for (const [name, s] of Object.entries(sides)) {
    const edges = new Map(), valence = new Map(), normals = [], thin = [], shape = new Set();
    let inward = 0, total = 0;
    s.tris.forEach((v, ti) => {
      at(v[0], a); at(v[1], b); at(v[2], c);
      const longest = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
      const nn = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
      const twiceArea = nn.length();
      total += twiceArea;
      if (twiceArea > 1e-12 && nn.x * s.sign < 0) inward += twiceArea;
      thin.push(twiceArea / Math.max(longest, 1e-12) < THIN);
      normals.push(nn.divideScalar(Math.max(twiceArea, 1e-18)));
      const ks = v.map(key);
      shape.add([...ks].sort().join("|"));
      for (let e = 0; e < 3; e++) {
        const p = ks[e], q = ks[(e + 1) % 3];
        const ek = p < q ? `${p}|${q}` : `${q}|${p}`;
        if (!edges.has(ek)) edges.set(ek, { ts: [], i: v[e], j: v[(e + 1) % 3] });
        edges.get(ek).ts.push(ti);
        valence.set(p, (valence.get(p) ?? 0) + 1);
      }
    });
    let crease = 0;
    for (const { ts, i, j } of edges.values()) {
      if (ts.length !== 2 || thin[ts[0]] || thin[ts[1]]) continue;
      at(i, a); at(j, b);
      const len = a.distanceTo(b);
      if (len < LONG_EDGE) continue;
      let deg = THREE.MathUtils.radToDeg(Math.acos(Math.max(-1, Math.min(1, normals[ts[0]].dot(normals[ts[1]])))));
      if (deg > 90) deg = 180 - deg;
      if (deg > FOLD_DEG) crease += len;
    }
    out[name] = {
      tris: s.tris.length, outline: valence.size, inward: total > 0 ? inward / total : 0, crease,
      fan: s.tris.length ? Math.max(...valence.values()) / s.tris.length : 0, shape,
    };
  }
  out.mirrored = out.right.shape.size === out.left.shape.size && [...out.right.shape].every((k) => out.left.shape.has(k));
  return out;
}

/** The shipped body, raw (loftOf hands it out crowned). */
const loader = new GLTFLoader();
const rawBody = (style) =>
  new Promise((res) => {
    const buf = readFileSync(`public/models/car-${style}.glb`);
    loader.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "", (g) => {
      let body = null;
      g.scene.updateMatrixWorld(true);
      g.scene.traverse((o) => {
        if (o.isMesh && o.name.toLowerCase() === "body") {
          body = o.geometry.clone();
          body.applyMatrix4(o.matrixWorld);
        }
      });
      res(body);
    }, () => res(null));
  });

/** Run the TypeScript rule on the shipped right flank, crown fit only (the
 *  loft's cut is not Delaunay and is not meant to be): swaps it would make. */
function parityOf(geo, style) {
  const pos = geo.attributes.position;
  const idx = geo.index;
  let capx = 0;
  for (let i = 0; i < pos.count; i++) capx = Math.max(capx, Math.abs(pos.getX(i)));
  const local = new Map();
  const X = [], Y = [], Z = [];
  const id = (i) => {
    const k = `${Math.round(pos.getY(i) * 1e6)},${Math.round(pos.getZ(i) * 1e6)}`;
    if (!local.has(k)) { local.set(k, X.length); X.push(pos.getX(i)); Y.push(pos.getY(i)); Z.push(pos.getZ(i)); }
    return local.get(k);
  };
  const tris = [];
  for (let t = 0; t < idx.count / 3; t++) {
    const v = [idx.getX(3 * t), idx.getX(3 * t + 1), idx.getX(3 * t + 2)];
    if (v.every((i) => pos.getX(i) > capx - ON_FLANK)) tris.push(v.map(id));
  }
  const st = crownStations(geo);
  if (!st || tris.length !== X.length - 2) return { swaps: -1, tris: tris.length, outline: X.length };
  const cut = cutFlank(tris, Float64Array.from(X), Float64Array.from(Y), Float64Array.from(Z), st, crownFor(style, "body"), false);
  return { swaps: cut ? cut.swaps : -1, tris: tris.length, outline: X.length };
}

const mm = (v) => (Number.isFinite(v) ? (v * 1000).toFixed(0) : "-").padStart(4);
console.log("style  | fit | shoulder mm: stand-in (stations) loft, ratio | flank gap mm: median p90 max (rays) | caps: tris, crease, fan, inward | parity");
for (const style of STYLES) {
  const car = createCar({ style, body: 0xffffff, kit: "street" });
  let body = null;
  car.traverse((o) => { if (o.isMesh && o.userData.shell === "body") body = o.geometry; });
  if (!body) { fail.push(`${style}: no body shell on the car`); continue; }
  const row = [style.padEnd(7)];

  const fit = body.userData.flankFit === true;
  const stored = body.userData.flankCut === "table";
  const fresh = body.userData.flankCutVerified === true;
  row.push(!fit ? " NO  " : stored && fresh ? " yes " : " stale ");
  if (!fit) fail.push(`${style}: the stand-in's flank was left as earcut cut it (fitFlankToCrown fell back)`);
  else if (!stored) fail.push(`${style}: src/game/flankcuts.ts has no cut for this body, so every page load computes it — run npm run gen:flankcuts`);
  else if (!fresh) fail.push(`${style}: the cut stored in src/game/flankcuts.ts is not the one the rule gives today — run npm run gen:flankcuts`);

  const loft = (await loftOf(style))?.body;
  if (!loft) {
    fail.push(`${style}: public/models/car-${style}.glb has no body`);
    console.log(row.join("|"));
    continue;
  }
  const e1 = edgeOf(body), e2 = edgeOf(loft);
  const ratio = e2.m > 0 ? e1.m / e2.m : 0;
  row.push(` edge ${mm(e1.m)} (${e1.stations}/10) ${mm(e2.m)}  ${ratio.toFixed(1).padStart(4)}x `);
  if (e1.m > STANDIN_FLOOR && ratio > STANDIN_RATIO)
    fail.push(`${style}: the stand-in's shoulder rolls ${mm(e1.m).trim()} mm against the loft's ${mm(e2.m).trim()} — the car changes shape when the download lands`);

  const gap = gapOf(body, loft);
  row.push(` gap ${mm(gap.median)} ${mm(gap.p90)} ${mm(gap.max)} (${gap.n}) `);
  if (!(gap.n >= 24)) fail.push(`${style}: only ${gap.n} rays met both flanks side-on`);
  else if (gap.median > GAP_MEDIAN || gap.p90 > GAP_P90)
    fail.push(`${style}: the two flanks are ${mm(gap.median).trim()} mm apart at the median, ${mm(gap.p90).trim()} at the 90th percentile`);

  const caps = capsOf(body);
  if (!caps) {
    fail.push(`${style}: no cap group on the stand-in body`);
  } else {
    const r = caps.right;
    row.push(` caps ${String(r.tris).padStart(4)} ${r.crease.toFixed(1).padStart(6)} m ${(r.fan * 100).toFixed(0).padStart(3)}% ${(r.inward * 100).toFixed(2)}% in `);
    if (!caps.mirrored) fail.push(`${style}: the stand-in's left flank is not its right one mirrored`);
    for (const [side, s] of [["right", caps.right], ["left", caps.left]]) {
      if (s.tris !== s.outline - 2) fail.push(`${style} ${side}: ${s.tris} flank triangles on ${s.outline} outline points`);
      if (s.inward > MAX_INWARD)
        fail.push(`${style} ${side}: ${(s.inward * 100).toFixed(2)}% of the crowned flank faces into the car (over ${MAX_INWARD * 100}%)`);
      if (s.crease > MAX_CREASE) fail.push(`${style} ${side}: ${s.crease.toFixed(1)} m of folded flank edge, over ${MAX_CREASE}`);
      if (s.fan > MAX_FAN) fail.push(`${style} ${side}: ${(s.fan * 100).toFixed(0)}% of the flank's triangles meet at one point`);
    }
  }

  const raw = await rawBody(style);
  const par = raw ? parityOf(raw, style) : { swaps: -1 };
  row.push(` ${par.swaps === 0 ? "0 swaps" : par.swaps < 0 ? "n/a" : par.swaps + " swaps"}`);
  if (par.swaps !== 0)
    fail.push(`${style}: the shipped flank is not a fixed point of cars.ts cutFlank (${par.swaps < 0 ? `${par.tris} triangles on ${par.outline} points, or it did not settle` : `${par.swaps} swaps`}) — the TypeScript rule and build_assets.py's no longer agree`);

  console.log(row.join("|"));
}

if (fail.length) {
  console.log(`\n${fail.length} problem${fail.length === 1 ? "" : "s"}:`);
  for (const f of fail) console.log(`  - ${f}`);
  process.exit(1);
}
console.log("\nthe stand-in bodies have the loft's flank");
