// Scratch prototype (read-only w.r.t. the repo): re-cut the procedural body's
// flank caps the way tools/blender/build_assets.py cuts the loft's
// (constrained Delaunay, then Lawson swaps toward the crown), index buffer
// only, and measure what caredges / check-shell-caps / shellFit would say.
//
//   cd /home/user/wain && node --experimental-strip-types --no-warnings \
//     --import ./tools/parity/ts-resolve.mjs <this file> [styles...]
import * as THREE from "three";
import { readFileSync } from "node:fs";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import "/home/user/wain/tests/lib/dom-stub.mjs";
import { crownFor, crownShell } from "/home/user/wain/src/game/cars.ts";
import { shellFit } from "/home/user/wain/src/game/models.ts";
import { loftOf } from "/home/user/wain/tests/lib/loft.mjs";

const PR = JSON.parse(readFileSync("/home/user/wain/tools/blender/profiles.json", "utf8"));
const PLAN_HOLD = 0.41, NST = 32;

function smoothNormals(geo, flatCaps = false, eps = 1e-4) {
  const pos = geo.attributes.position, index = geo.index;
  const triCount = (index ? index.count : pos.count) / 3;
  const vert = (t, k) => (index ? index.getX(t * 3 + k) : t * 3 + k);
  const key = (i) => `${Math.round(pos.getX(i) / eps)},${Math.round(pos.getY(i) / eps)},${Math.round(pos.getZ(i) / eps)}`;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), fn = new THREE.Vector3();
  const sum = new Map(); const cap = new Int8Array(triCount);
  for (let t = 0; t < triCount; t++) {
    const i0 = vert(t, 0), i1 = vert(t, 1), i2 = vert(t, 2);
    a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2);
    fn.crossVectors(e1.subVectors(c, b), e2.subVectors(a, b));
    const len = fn.length(); if (len < 1e-18) continue;
    if (flatCaps && Math.abs(fn.z) / len > 0.99999) { cap[t] = fn.z > 0 ? 1 : -1; continue; }
    for (const i of [i0, i1, i2]) { const k = key(i); const s = sum.get(k); if (s) s.add(fn); else sum.set(k, fn.clone()); }
  }
  const nor = new Float32Array(pos.count * 3); const n = new THREE.Vector3();
  for (let t = 0; t < triCount; t++) for (let k = 0; k < 3; k++) {
    const i = vert(t, k);
    if (cap[t]) n.set(0, 0, cap[t]); else { const s = sum.get(key(i)); if (!s) continue; n.copy(s).normalize(); }
    nor[i * 3] = n.x; nor[i * 3 + 1] = n.y; nor[i * 3 + 2] = n.z;
  }
  geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
}

function extrude(points, width, bevel, bottomPoints) {
  const shape = new THREE.Shape();
  const top = points.slice(0, points.length - bottomPoints);
  shape.moveTo(top[0][0], top[0][1]);
  shape.splineThru(top.slice(1).map(([x, y]) => new THREE.Vector2(x, y)));
  for (let i = points.length - bottomPoints; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  let geo = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 9, curveSegments: 28 });
  geo.translate(0, 0, -(width - bevel * 2) / 2);
  smoothNormals(geo, true, 1e-3);
  geo = mergeVertices(geo, 1e-3);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

/** crownShell's stations, measured once; returns crown(x,y,z,out). Same arithmetic. */
function crownField(geo, c) {
  const pos = geo.attributes.position, n = pos.count;
  geo.computeBoundingBox();
  const bb = geo.boundingBox, z0 = bb.min.z, span = bb.max.z - z0, N = NST;
  const maxX = new Float32Array(N).fill(1e-4), maxY = new Float32Array(N).fill(-1e9), minY = new Float32Array(N).fill(1e9);
  const station = (z) => Math.min(N - 1, Math.max(0, Math.floor(((z - z0) / span) * N)));
  for (let i = 0; i < n; i++) {
    const k = station(pos.getZ(i)); const ax = Math.abs(pos.getX(i));
    if (ax > maxX[k]) maxX[k] = ax; const y = pos.getY(i);
    if (y > maxY[k]) maxY[k] = y; if (y < minY[k]) minY[k] = y;
  }
  const sm = (a, fill) => { const out = new Float32Array(N); for (let k = 0; k < N; k++) { let s = 0, w = 0; for (let d = -1; d <= 1; d++) { const j = k + d; if (j < 0 || j >= N) continue; if (!Number.isFinite(a[j]) || a[j] === fill) continue; s += a[j]; w++; } out[k] = w ? s / w : a[k]; } return out; };
  const halfW = sm(maxX, 1e-4), topY = sm(maxY, -1e9), botY = sm(minY, 1e9);
  const lerp = (a, b, t) => a + (b - a) * t;
  return (x, y, z, out) => {
    let k0, k1, kt;
    if (c.smooth) { const f = Math.min(N - 1, Math.max(0, ((z - z0) / span) * N - 0.5)); k0 = Math.floor(f); k1 = Math.min(N - 1, k0 + 1); kt = f - k0; }
    else { k0 = k1 = station(z); kt = 0; }
    const hw = lerp(halfW[k0], halfW[k1], kt), hi = lerp(topY[k0], topY[k1], kt), lo = lerp(botY[k0], botY[k1], kt);
    out[0] = x; out[1] = y; out[2] = z;
    if (!(hw > 1e-3) || !(hi - lo > 1e-3)) return out;
    const u = Math.min(1, Math.abs(x) / hw);
    const t = Math.min(1, Math.max(0, (y - lo) / (hi - lo)));
    const d = (t - c.shoulder) / (t >= c.shoulder ? 1 - c.shoulder : c.shoulder || 1);
    const pull = c.tuck * (1 - Math.cos(Math.min(1, Math.abs(d)) * Math.PI)) * 0.5;
    const zf = (z - z0) / span;
    const past = Math.max(0, Math.abs(zf - 0.5) - PLAN_HOLD);
    const nip = (c.plan ?? 0) * (1 - Math.cos(Math.min(1, past / (0.5 - PLAN_HOLD)) * Math.PI)) * 0.5;
    out[0] = x * (1 - pull) * (1 - nip);
    if (t > 0.5) { const w = (t - 0.5) / 0.5; out[1] = y - c.roof * u * u * w * w; }
    return out;
  };
}

const LAT = new Map();
const lattice = (m) => { if (!LAT.has(m)) { const L = []; for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) L.push([i / m, j / m, (m - i - j) / m]); LAT.set(m, L); } return LAT.get(m); };
const FLANK_THIN = 1e-6, FLANK_SAMPLE = 0.05;

/** tris: [a,b,c] over vertex ids; P(id) -> [x,y,z] flat; crown field. */
function fitFlank(tris, P, crown, { delaunay = true, fit = true, maxM = 40 } = {}) {
  const ids = [...new Set(tris.flat())];
  const flat = new Map(ids.map((i) => [i, P(i)]));
  const crowned = new Map(ids.map((i) => { const p = flat.get(i); return [i, crown(p[0], p[1], p[2], [0, 0, 0])]; }));
  const f2 = (i) => { const p = flat.get(i); return [p[2], p[1]]; };
  const turn = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const sign0 = Math.sign(turn(f2(tris[0][0]), f2(tris[0][1]), f2(tris[0][2])));
  const memo = new Map(); let evals = 0;
  const g = [0, 0, 0];
  const cost = (a, b, c) => {
    const key = [a, b, c].sort((x, y) => x - y).join(",");
    let hit = memo.get(key); if (hit) return hit;
    const v = [flat.get(a), flat.get(b), flat.get(c)], w = [crowned.get(a), crowned.get(b), crowned.get(c)];
    const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    const edge = Math.max(d(v[0], v[1]), d(v[1], v[2]), d(v[2], v[0]));
    const ux = v[1][0] - v[0][0], uy = v[1][1] - v[0][1], uz = v[1][2] - v[0][2];
    const wx = v[2][0] - v[0][0], wy = v[2][1] - v[0][1], wz = v[2][2] - v[0][2];
    const area = 0.5 * Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx);
    const L = lattice(Math.min(maxM, Math.max(2, Math.ceil(edge / FLANK_SAMPLE))));
    let s = 0;
    for (const [l0, l1, l2] of L) {
      crown(l0 * v[0][0] + l1 * v[1][0] + l2 * v[2][0], l0 * v[0][1] + l1 * v[1][1] + l2 * v[2][1], l0 * v[0][2] + l1 * v[1][2] + l2 * v[2][2], g);
      const ex = g[0] - (l0 * w[0][0] + l1 * w[1][0] + l2 * w[2][0]);
      const ey = g[1] - (l0 * w[0][1] + l1 * w[1][1] + l2 * w[2][1]);
      s += ex * ex + ey * ey;
    }
    evals += L.length;
    hit = [area * (s / L.length), (2 * area) / Math.max(edge, 1e-12)];
    memo.set(key, hit); return hit;
  };
  // In-circle on (z, y), for a ccw (a,b,c): > 0 when d is inside.
  const inCircle = (a, b, c, d) => {
    const [ax, ay] = f2(a), [bx, by] = f2(b), [cx, cy] = f2(c), [dx, dy] = f2(d);
    const adx = ax - dx, ady = ay - dy, bdx = bx - dx, bdy = by - dy, cdx = cx - dx, cdy = cy - dy;
    return (adx * adx + ady * ady) * (bdx * cdy - cdx * bdy) - (bdx * bdx + bdy * bdy) * (adx * cdy - cdx * ady) + (cdx * cdx + cdy * cdy) * (adx * bdy - bdx * ady);
  };
  let T = tris.map((t) => [...t]);
  const pass = (decide) => {
    let total = 0;
    for (let it = 0; it < 4000; it++) {
      const edges = new Map();
      T.forEach((t, ti) => { for (let k = 0; k < 3; k++) { const i = t[k], j = t[(k + 1) % 3]; const key = i < j ? `${i},${j}` : `${j},${i}`; let e = edges.get(key); if (!e) edges.set(key, e = { a: Math.min(i, j), b: Math.max(i, j), ts: [] }); e.ts.push(ti); } });
      const used = new Set(); let swaps = 0;
      for (const { a: a0, b: b0, ts } of edges.values()) {
        if (ts.length !== 2 || used.has(ts[0]) || used.has(ts[1])) continue;
        let a = a0, b = b0;
        const t1 = T[ts[0]], t2 = T[ts[1]];
        const c = t1.find((v) => v !== a && v !== b), d = t2.find((v) => v !== a && v !== b);
        if (turn(f2(a), f2(b), f2(c)) < 0) [a, b] = [b, a];
        if (turn(f2(c), f2(a), f2(d)) <= 0 || turn(f2(d), f2(b), f2(c)) <= 0) continue;
        if (!decide(a, b, c, d, t1, t2)) continue;
        T[ts[0]] = [c, a, d]; T[ts[1]] = [c, d, b];
        used.add(ts[0]); used.add(ts[1]); swaps++;
      }
      total += swaps;
      if (!swaps) return total;
    }
    throw new Error("did not settle");
  };
  let dSwaps = 0, fSwaps = 0;
  // (a,b,c) is ccw here, d on the other side of ab.
  if (delaunay) dSwaps = pass((a, b, c, d) => inCircle(a, b, c, d) > 1e-18);
  if (fit) fSwaps = pass((a, b, c, d, t1, t2) => {
    const n1 = cost(c, a, d), n2 = cost(c, d, b);
    if (n1[1] < FLANK_THIN || n2[1] < FLANK_THIN) return false;
    return n1[0] + n2[0] < (cost(...t1)[0] + cost(...t2)[0]) * (1 - 1e-6) - 1e-15;
  });
  // Restore the lid's winding.
  T = T.map(([a, b, c]) => (Math.sign(turn(f2(a), f2(b), f2(c))) === sign0 ? [a, b, c] : [a, c, b]));
  return { tris: T, dSwaps, fSwaps, evals };
}

/** Replace both lids of an extruded shell; returns stats. */
export function refitCaps(geo, spec, opts) {
  const pos = geo.attributes.position, index = geo.index;
  const grp = geo.groups.find((g) => g.materialIndex === 0);
  const P = (i) => [pos.getX(i), pos.getY(i), pos.getZ(i)];
  const right = [], left = [], rightSlots = [], leftSlots = [];
  for (let t = grp.start / 3; t < (grp.start + grp.count) / 3; t++) {
    const v = [index.getX(3 * t), index.getX(3 * t + 1), index.getX(3 * t + 2)];
    if (v.every((i) => pos.getX(i) > 0)) { right.push(v); rightSlots.push(t); }
    else if (v.every((i) => pos.getX(i) < 0)) { left.push(v); leftSlots.push(t); }
    else throw new Error("mixed lid triangle");
  }
  const crown = crownField(geo, spec);
  const t0 = performance.now();
  const r = fitFlank(right, P, crown, opts);
  const ms = performance.now() - t0;
  // Mirror onto the left lid by (y, z).
  const key = (i) => `${Math.round(pos.getY(i) * 1e5)},${Math.round(pos.getZ(i) * 1e5)}`;
  const leftBy = new Map(); for (const t of left) for (const i of t) leftBy.set(key(i), i);
  const arr = index.array;
  r.tris.forEach((t, k) => { const s = rightSlots[k]; arr[3 * s] = t[0]; arr[3 * s + 1] = t[1]; arr[3 * s + 2] = t[2]; });
  r.tris.forEach((t, k) => { const s = leftSlots[k]; const m = t.map((i) => leftBy.get(key(i))); arr[3 * s] = m[0]; arr[3 * s + 1] = m[2]; arr[3 * s + 2] = m[1]; });
  index.needsUpdate = true;
  return { ...r, ms, n: right.length };
}

// ---- measures ---------------------------------------------------------------
export function edgeM(geo) {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const probe = new THREE.Mesh(geo); probe.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(); ray.far = 60;
  const org = new THREE.Vector3(), dir = new THREE.Vector3(-1, 0, 0);
  const zMid = (bb.min.z + bb.max.z) / 2; const spans = [];
  for (let s = 0; s < 10; s++) {
    const z = zMid + (0.3 + 0.06 * s) * (bb.max.z - zMid);
    const at = [];
    for (let i = 0; i <= 600; i++) {
      const y = bb.min.y + ((bb.max.y - bb.min.y) * i) / 600;
      org.set(30, y, z); ray.set(org, dir);
      const h = ray.intersectObject(probe, false);
      if (!h.length || !h[0].face) continue;
      at.push({ y, x: h[0].point.x, nx: Math.abs(h[0].face.normal.x) });
    }
    let deck = -1; for (let i = at.length - 1; i >= 0; i--) if (at[i].nx <= 0.26) { deck = i; break; }
    let fl = -1; for (let i = deck; i >= 0; i--) if (at[i].nx >= 0.97) { fl = i; break; }
    const step = (bb.max.y - bb.min.y) / 600;
    const span = deck > 0 && fl >= 0 ? at[deck].y - at[fl].y : -1;
    if (span > step * 3) spans.push(span);
  }
  const s = [...spans].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
}

function capMetrics(geo, flatPos, tris) {
  // check-shell-caps' crease and fan on one flank (crowned positions from geo).
  const cr = geo.attributes.position.array;
  const key = (i) => `${Math.round(flatPos[i * 3 + 1] * 1e6)},${Math.round(flatPos[i * 3 + 2] * 1e6)}`;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const at = (i, o) => o.set(cr[i * 3], cr[i * 3 + 1], cr[i * 3 + 2]);
  const edges = new Map(), val = new Map(), N = [], thin = [];
  tris.forEach((v, ti) => {
    at(v[0], a); at(v[1], b); at(v[2], c);
    const longest = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
    const nn = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a));
    const tw = nn.length(); thin.push(tw / Math.max(longest, 1e-12) < 2e-3); N.push(nn.divideScalar(Math.max(tw, 1e-18)));
    const ks = v.map(key);
    for (let e = 0; e < 3; e++) { const p = ks[e], q = ks[(e + 1) % 3]; const ek = p < q ? `${p}|${q}` : `${q}|${p}`; if (!edges.has(ek)) edges.set(ek, { ts: [], i: v[e], j: v[(e + 1) % 3] }); edges.get(ek).ts.push(ti); val.set(p, (val.get(p) ?? 0) + 1); }
  });
  let crease = 0;
  for (const { ts, i, j } of edges.values()) {
    if (ts.length !== 2 || thin[ts[0]] || thin[ts[1]]) continue;
    at(i, a); at(j, b); const len = a.distanceTo(b); if (len < 0.3) continue;
    let deg = THREE.MathUtils.radToDeg(Math.acos(Math.max(-1, Math.min(1, N[ts[0]].dot(N[ts[1]]))))); if (deg > 90) deg = 180 - deg;
    if (deg > 2) crease += len;
  }
  let nonSide = 0, side = 0;
  tris.forEach((v, ti) => { at(v[0], a); at(v[1], b); at(v[2], c); const ar = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).length() / 2; if (Math.abs(N[ti].x) >= Math.cos(15 * Math.PI / 180)) side += ar; else nonSide += ar; });
  return { crease, fan: Math.max(...val.values()) / tris.length, side15: side / (side + nonSide) };
}

const ray = new THREE.Raycaster(); ray.far = 60;
const hitX = (mesh, y, z) => { ray.set(new THREE.Vector3(6, y, z), new THREE.Vector3(-1, 0, 0)); const h = ray.intersectObject(mesh, false); return h.length ? h[0].point.x : null; };
function flankGap(Pgeo, Ageo) {
  const P = new THREE.Mesh(Pgeo), A = new THREE.Mesh(Ageo); P.updateMatrixWorld(true); A.updateMatrixWorld(true);
  Pgeo.computeBoundingBox(); const bb = Pgeo.boundingBox; const d = [];
  for (const frac of [0.2, 0.4, 0.6, 0.8]) {
    const y = bb.min.y + (bb.max.y - bb.min.y) * frac;
    for (let i = 0; i <= 30; i++) {
      const z = bb.min.z + (bb.max.z - bb.min.z) * (0.2 + 0.6 * i / 30);
      const p = hitX(P, y, z), a = hitX(A, y, z);
      if (p !== null && a !== null) d.push(Math.abs(p - a) * 1000);
    }
  }
  d.sort((x, y) => x - y);
  return { med: d[d.length >> 1], max: d[d.length - 1] };
}

const SLOT = (process.argv.find((a) => a.startsWith("--slot=")) ?? "--slot=body").slice(7);
const styles = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const maxM = Number((process.argv.find((a) => a.startsWith("--maxm=")) ?? "--maxm=40").slice(7));
const list = styles.length ? styles : Object.keys(PR).filter((s) => s !== "rig");
for (const style of list) {
  const b = PR[style][SLOT], spec = crownFor(style, SLOT); if (!b) continue;
  const loft = await loftOf(style);
  const Ab = loft[SLOT];
  const before = extrude(b.points, b.width, b.bevel, b.bottom ?? 2);
  const flatPos = new Float32Array(before.attributes.position.array);
  const grp = before.groups.find((g) => g.materialIndex === 0);
  const rightTris = (g) => { const out = []; for (let t = grp.start / 3; t < (grp.start + grp.count) / 3; t++) { const v = [g.index.getX(3 * t), g.index.getX(3 * t + 1), g.index.getX(3 * t + 2)]; if (v.every((i) => flatPos[i * 3] > 0)) out.push(v); } return out; };
  const after = before.clone();
  const st = refitCaps(after, spec, { maxM });
  const rb = rightTris(before), ra = rightTris(after);
  crownShell(before, spec); crownShell(after, spec);
  const mb = capMetrics(before, flatPos, rb), ma = capMetrics(after, flatPos, ra);
  const eb = edgeM(before), ea = edgeM(after), eA = edgeM(Ab);
  before.computeBoundingBox(); after.computeBoundingBox();
  const bbd = Math.max(...["min", "max"].flatMap((k) => ["x", "y", "z"].map((c) => Math.abs(before.boundingBox[k][c] - after.boundingBox[k][c]))));
  const fitB = shellFit(Ab, before), fitA = shellFit(Ab.clone(), after);
  const gb = flankGap(before, Ab), ga = flankGap(after, Ab);
  console.log(`${style.padEnd(7)} edge m stand-in ${(eb * 1000).toFixed(0).padStart(4)} -> ${(ea * 1000).toFixed(0).padStart(3)} mm (authored ${(eA * 1000).toFixed(0)})` +
    `  crease ${mb.crease.toFixed(1)} -> ${ma.crease.toFixed(1)} m  fan ${(mb.fan * 100).toFixed(0)} -> ${(ma.fan * 100).toFixed(0)}%` +
    `  side15 ${(mb.side15 * 100).toFixed(0)} -> ${(ma.side15 * 100).toFixed(0)}%  gap-to-loft med ${gb.med.toFixed(0)} -> ${ga.med.toFixed(0)} mm (max ${gb.max.toFixed(0)} -> ${ga.max.toFixed(0)})` +
    `  bboxΔ ${(bbd * 1000).toFixed(3)} mm  fit ${fitB.ok}/${fitA.ok}` +
    `  [n ${st.n}, delaunay ${st.dSwaps}, fit ${st.fSwaps}, ${st.ms.toFixed(0)} ms, ${(st.evals / 1e6).toFixed(1)}M evals]`);
}
