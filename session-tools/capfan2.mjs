// Scratch: measure the PROCEDURAL body flank (ExtrudeGeometry cap) with the
// same fan/crease metric scripts/check-shell-caps.mjs applies to the GLBs.
// Read-only: writes nothing.
import * as THREE from "three";
import { readFileSync } from "node:fs";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import "/home/user/wain/tests/lib/dom-stub.mjs";
import { crownFor, crownShell, createCar } from "/home/user/wain/src/game/cars.ts";

const P = JSON.parse(readFileSync("/home/user/wain/tools/blender/profiles.json", "utf8"));
const BODY_DROP = 0;

function extrude(points, width, bevel, bottomPoints) {
  points = points.map(([x, y]) => [x, y - BODY_DROP]);
  const shape = new THREE.Shape();
  const top = points.slice(0, points.length - bottomPoints);
  shape.moveTo(top[0][0], top[0][1]);
  shape.splineThru(top.slice(1).map(([x, y]) => new THREE.Vector2(x, y)));
  for (let i = points.length - bottomPoints; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  let geo = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel,
    bevelSegments: 9, curveSegments: 28,
  });
  geo.translate(0, 0, -(width - bevel * 2) / 2);
  geo.deleteAttribute("normal"); geo.deleteAttribute("uv");
  geo = mergeVertices(geo, 1e-3);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

const LONG_EDGE = 0.3, FOLD_DEG = 2, THIN = 2e-3, ON_FLANK = 1e-5;
function measure(geo, style) {
  const pos = geo.attributes.position, idx = geo.index;
  const tri = (t, k) => (idx ? idx.getX(t * 3 + k) : t * 3 + k);
  const triCount = (idx ? idx.count : pos.count) / 3;
  let capx = 0;
  for (let i = 0; i < pos.count; i++) capx = Math.max(capx, Math.abs(pos.getX(i)));
  const flat = new Float32Array(pos.array);
  const key = (i) => `${Math.round(flat[i * 3 + 1] * 1e6)},${Math.round(flat[i * 3 + 2] * 1e6)}`;
  const s = { tris: [] };
  for (let t = 0; t < triCount; t++) {
    const v = [tri(t, 0), tri(t, 1), tri(t, 2)];
    if (v.every((i) => flat[i * 3] > capx - ON_FLANK)) s.tris.push(v);
  }
  crownShell(geo, crownFor(style, "body"));
  const cr = geo.attributes.position.array;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const at = (arr, i, out) => out.set(arr[i * 3], arr[i * 3 + 1], arr[i * 3 + 2]);
  const edges = new Map(), valence = new Map(), normals = [], thin = [];
  let longestEdge = 0;
  s.tris.forEach((v, ti) => {
    at(cr, v[0], a); at(cr, v[1], b); at(cr, v[2], c);
    const longest = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
    longestEdge = Math.max(longestEdge, longest);
    const nn = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
    const twice = nn.length();
    thin.push(twice / Math.max(longest, 1e-12) < THIN);
    normals.push(nn.divideScalar(Math.max(twice, 1e-18)));
    const ks = v.map(key);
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
    at(cr, i, a); at(cr, j, b);
    const len = a.distanceTo(b);
    if (len < LONG_EDGE) continue;
    let deg = THREE.MathUtils.radToDeg(Math.acos(Math.max(-1, Math.min(1, normals[ts[0]].dot(normals[ts[1]])))));
    if (deg > 90) deg = 180 - deg;
    if (deg > FOLD_DEG) crease += len;
  }
  const thinShare = thin.filter(Boolean).length / Math.max(1, thin.length);
  return {
    tris: s.tris.length, outline: valence.size, crease: +crease.toFixed(1),
    fan: +(Math.max(...valence.values()) / s.tris.length * 100).toFixed(0),
    longestEdge: +longestEdge.toFixed(2), thinPct: +(thinShare * 100).toFixed(0),
  };
}

for (const style of Object.keys(P)) {
  if (style === "rig") continue;
  const b = P[style].body;
  const geo = extrude(b.points, b.width, b.bevel, b.bottom ?? 2);
  const nVerts = geo.attributes.position.count;
  const r = measure(geo, style);
  // Compare with the game's own procedural body, built by createCar.
  const car = createCar({ style, body: 0xffffff, accent: 0x222222, kit: "street" });
  let body = null;
  car.traverse((o) => { if (o.isMesh && o.userData.shell === "body") body = o.geometry; });
  body.computeBoundingBox(); geo.computeBoundingBox();
  const uniq = (g) => { const s = new Set(); const p = g.attributes.position; for (let i = 0; i < p.count; i++) s.add(`${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`); return s; }; const U1 = uniq(body), U2 = uniq(geo); let miss = 0; for (const k of U2) if (!U1.has(k)) miss++; const same = `${U2.size}/${U1.size} miss ${miss}`;
  const dbb = Math.max(
    Math.abs(body.boundingBox.max.x - geo.boundingBox.max.x),
    Math.abs(body.boundingBox.max.y - geo.boundingBox.max.y),
    Math.abs(body.boundingBox.min.z - geo.boundingBox.min.z));
  console.log(`${style.padEnd(7)} flank tris ${String(r.tris).padStart(4)} outline ${String(r.outline).padStart(4)}  crease ${String(r.crease).padStart(6)} m  fan ${String(r.fan).padStart(3)}%  longest ${r.longestEdge} m  thin ${r.thinPct}%   replica==game verts:${same} bboxDiff ${(dbb*1000).toFixed(2)} mm`);
}
