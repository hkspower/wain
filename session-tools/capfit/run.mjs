import * as THREE from "three";
import "/home/user/wain/tests/lib/dom-stub.mjs";
import { crownFor, crownShell } from "/home/user/wain/src/game/cars.ts";
import { build, BODIES, measure } from "../standin_p/model.mjs";
import { fitCaps, crownStations, crownPoint } from "./fit.mjs";

const only = process.argv[2];
const mode = process.argv[3] || "fit";

function capMetric(rawGeo, crownedGeo) {
  const pos = rawGeo.attributes.position, idx = rawGeo.index, cr = crownedGeo.attributes.position;
  let capx = 0; for (let i = 0; i < pos.count; i++) capx = Math.max(capx, Math.abs(pos.getX(i)));
  const res = {};
  for (const sgn of [1, -1]) {
    const tris = [];
    for (let t = 0; t < idx.count / 3; t++) { const v = [0, 1, 2].map((k) => idx.getX(3 * t + k)); if (v.every((i) => sgn * pos.getX(i) > capx - 1e-5)) tris.push(v); }
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
    const normals = [], thin = [], edges = new Map(), val = new Map();
    let inward = 0;
    tris.forEach((v, ti) => {
      A.fromBufferAttribute(pos, v[0]); B.fromBufferAttribute(pos, v[1]); C.fromBufferAttribute(pos, v[2]);
      const nf = new THREE.Vector3().crossVectors(B.clone().sub(A), C.clone().sub(A)); if (nf.length() > 1e-12 && nf.x * sgn < 0) inward++;
      A.fromBufferAttribute(cr, v[0]); B.fromBufferAttribute(cr, v[1]); C.fromBufferAttribute(cr, v[2]);
      const longest = Math.max(A.distanceTo(B), B.distanceTo(C), C.distanceTo(A));
      const nn = new THREE.Vector3().crossVectors(B.clone().sub(A), C.clone().sub(A));
      const tw = nn.length(); thin.push(tw / Math.max(longest, 1e-12) < 2e-3); normals.push(nn.divideScalar(Math.max(tw, 1e-18)));
      for (let e = 0; e < 3; e++) { const p = v[e], q = v[(e + 1) % 3]; const k = p < q ? `${p}|${q}` : `${q}|${p}`; if (!edges.has(k)) edges.set(k, { ts: [], i: p, j: q }); edges.get(k).ts.push(ti); val.set(p, (val.get(p) ?? 0) + 1); }
    });
    let crease = 0;
    for (const { ts, i, j } of edges.values()) {
      if (ts.length !== 2 || thin[ts[0]] || thin[ts[1]]) continue;
      A.fromBufferAttribute(cr, i); B.fromBufferAttribute(cr, j); const len = A.distanceTo(B); if (len < 0.3) continue;
      let deg = THREE.MathUtils.radToDeg(Math.acos(Math.max(-1, Math.min(1, normals[ts[0]].dot(normals[ts[1]]))))); if (deg > 90) deg = 180 - deg;
      if (deg > 2) crease += len;
    }
    res[sgn > 0 ? "R" : "L"] = { tris: tris.length, outline: val.size, inward, crease, fan: Math.max(...val.values()) / tris.length };
  }
  return res;
}

const rows = [];
for (const style of Object.keys(BODIES)) {
  if (only && only !== "all" && style !== only) continue;
  const spec = crownFor(style, "body");
  const { raw } = build(style, { crown: false });
  // baseline
  const g0 = raw.clone(); crownShell(g0, spec);
  const m0 = measure(g0);
  const c0 = capMetric(raw, g0);
  // drift of the point evaluator against crownShell
  const st = crownStations(raw.attributes.position); const tmp = [0, 0]; let drift = 0;
  const rp = raw.attributes.position, gp = g0.attributes.position;
  for (let i = 0; i < rp.count; i++) { crownPoint(st, spec, rp.getX(i), rp.getY(i), rp.getZ(i), tmp); drift = Math.max(drift, Math.abs(Math.fround(tmp[0]) - gp.getX(i)), Math.abs(Math.fround(tmp[1]) - gp.getY(i))); }
  // fitted
  const r1 = raw.clone(); r1.index = raw.index.clone();
  const t0 = performance.now();
  const info = fitCaps(r1, spec, { delaunayOnly: mode === "del", noDelaunay: mode === "nodel" });
  const ms = performance.now() - t0;
  const g1 = r1.clone(); crownShell(g1, spec);
  const m1 = measure(g1);
  const c1 = capMetric(r1, g1);
  // positions identical?
  let pd = 0; const p1 = g1.attributes.position; for (let i = 0; i < p1.count; i++) pd = Math.max(pd, Math.abs(p1.getX(i) - gp.getX(i)), Math.abs(p1.getY(i) - gp.getY(i)), Math.abs(p1.getZ(i) - gp.getZ(i)));
  const bb0 = g0.boundingBox, bb1 = g1.boundingBox;
  const bbd = Math.max(...["x", "y", "z"].flatMap((a) => [Math.abs(bb0.min[a] - bb1.min[a]), Math.abs(bb0.max[a] - bb1.max[a])]));
  console.log(`${style.padEnd(7)} edge m ${(m0.edgeM * 1000).toFixed(0).padStart(4)} -> ${(m1.edgeM * 1000).toFixed(0).padStart(4)} mm  spans [${m1.spans.map((s) => (s * 1000).toFixed(0)).join(",")}]  ` +
    `crease R ${c0.R.crease.toFixed(1)} -> ${c1.R.crease.toFixed(1)} m L ${c1.L.crease.toFixed(1)}  fan ${(c0.R.fan * 100).toFixed(0)} -> ${(c1.R.fan * 100).toFixed(0)}%  inward ${c1.R.inward}/${c1.L.inward}  tris ${c1.R.tris}/${c1.R.outline}  ` +
    `pos diff ${pd}  bbox diff ${bbd}  drift ${drift.toExponential(1)}  ${ms.toFixed(0)} ms (del ${info.delPasses}, fit ${info.fitPasses} passes, ${info.memo} tris costed, ${info.evals} evals)`);
  rows.push({ style, m0, m1 });
}
