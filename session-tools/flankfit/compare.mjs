// Scratch: baseline vs Delaunay-only vs Delaunay+crown-fit on the stand-in body,
// measured against the shipped loft. Nothing in the repo is touched.
import * as THREE from "three";
import "/home/user/wain/tests/lib/dom-stub.mjs";
import { loftOf } from "/home/user/wain/tests/lib/loft.mjs";
import { BODIES, extrudeProfile, crownShell, measure, BODY_EDGE } from "../standin_p/model.mjs";
import { fitCaps } from "./fit.mjs";
process.chdir("/home/user/wain");

function capStats(raw, crowned) {
  const p0 = raw.attributes.position.array, p1 = crowned.attributes.position.array, idx = raw.index.array;
  let capx = 0; for (let i = 0; i < p0.length; i += 3) capx = Math.max(capx, Math.abs(p0[i]));
  const tris = [];
  for (let t = 0; t < idx.length / 3; t++) { const v = [idx[3 * t], idx[3 * t + 1], idx[3 * t + 2]]; if (v.every((i) => p0[i * 3] > capx - 1e-5)) tris.push(v); }
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  const at = (i, o) => o.set(p1[i * 3], p1[i * 3 + 1], p1[i * 3 + 2]);
  const nrm = [], thin = [], edges = new Map(), val = new Map();
  let area = 0, side = 0;
  tris.forEach((v, ti) => {
    at(v[0], A); at(v[1], B); at(v[2], C);
    const longest = Math.max(A.distanceTo(B), B.distanceTo(C), C.distanceTo(A));
    const n = new THREE.Vector3().crossVectors(B.clone().sub(A), C.clone().sub(A));
    const tw = n.length(); thin.push(tw / Math.max(longest, 1e-12) < 2e-3); n.divideScalar(Math.max(tw, 1e-18)); nrm.push(n);
    area += tw / 2; if (Math.abs(n.x) > Math.cos(Math.PI / 12)) side += tw / 2;
    for (let e = 0; e < 3; e++) { const i = v[e], j = v[(e + 1) % 3]; const k = i < j ? `${i}|${j}` : `${j}|${i}`; (edges.get(k) ?? edges.set(k, []).get(k)).push(ti); val.set(i, (val.get(i) ?? 0) + 1); }
  });
  let crease = 0;
  for (const [k, ts] of edges) {
    if (ts.length !== 2 || thin[ts[0]] || thin[ts[1]]) continue;
    const [i, j] = k.split("|").map(Number); at(i, A); at(j, B); const len = A.distanceTo(B); if (len < 0.3) continue;
    let deg = THREE.MathUtils.radToDeg(Math.acos(Math.max(-1, Math.min(1, nrm[ts[0]].dot(nrm[ts[1]]))))); if (deg > 90) deg = 180 - deg;
    if (deg > 2) crease += len;
  }
  return { tris: tris.length, crease, fan: Math.max(...val.values()) / tris.length, side: side / area };
}
const ray = new THREE.Raycaster(); ray.far = 60;
const hitX = (mesh, y, z) => { ray.set(new THREE.Vector3(6, y, z), new THREE.Vector3(-1, 0, 0)); const h = ray.intersectObject(mesh, false); return h.length ? h[0].point.x : null; };
function gap(g, A) {
  const P = new THREE.Mesh(g); P.updateMatrixWorld(true); g.computeBoundingBox(); const bb = g.boundingBox; const d = [];
  for (const frac of [0.2, 0.3, 0.4, 0.5, 0.6]) { const y = bb.min.y + (bb.max.y - bb.min.y) * frac;
    for (let i = 0; i <= 40; i++) { const z = bb.min.z + (bb.max.z - bb.min.z) * (0.1 + 0.8 * i / 40); const p = hitX(P, y, z), a = hitX(A, y, z); if (p !== null && a !== null) d.push((p - a) * 1000); } }
  const ab = d.map(Math.abs).sort((x, y) => x - y);
  return `med ${ab[ab.length >> 1].toFixed(0)} p90 ${ab[Math.floor(ab.length * 0.9)].toFixed(0)} min ${Math.min(...d).toFixed(0)}`;
}
for (const style of Object.keys(BODIES)) {
  const B = BODIES[style];
  const loft = await loftOf(style); const Am = new THREE.Mesh(loft.body); Am.updateMatrixWorld(true);
  const row = [style.padEnd(7)];
  for (const mode of ["none", "cdt", "fit"]) {
    const raw = extrudeProfile(B.pts, B.w, BODY_EDGE, 2);
    if (mode !== "none") fitCaps(raw, B.crown, { fit: mode === "fit" });
    const g = raw.clone(); crownShell(g, B.crown);
    const s = capStats(raw, g); const m = measure(g);
    row.push(`${mode}: edge ${(m.edgeM * 1000).toFixed(0)} crease ${s.crease.toFixed(0)}m fan ${(s.fan * 100).toFixed(0)}% side15 ${(s.side * 100).toFixed(0)}% gap(${gap(g, Am)})`);
  }
  console.log(row.join(" | "));
}
