// Prototype (scratch, outside the repo): re-cut the procedural body's flank
// caps by the Blender builder's recipe (CDT, then Lawson swaps toward the
// crown), changing ONLY the index buffer, then crown and measure.
import * as THREE from "three";

const PLAN_HOLD = 0.41;
const N = 32;

/** crownShell's station measurement, kept so any point can be asked. */
export function crownStations(pos) {
  const n = pos.count;
  let z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) { const z = pos.getZ(i); if (z < z0) z0 = z; if (z > z1) z1 = z; }
  // computeBoundingBox reads float32 positions; same here.
  const span = z1 - z0;
  const maxX = new Float32Array(N).fill(1e-4), maxY = new Float32Array(N).fill(-1e9), minY = new Float32Array(N).fill(1e9);
  const station = (z) => Math.min(N - 1, Math.max(0, Math.floor(((z - z0) / span) * N)));
  for (let i = 0; i < n; i++) {
    const k = station(pos.getZ(i)); const ax = Math.abs(pos.getX(i));
    if (ax > maxX[k]) maxX[k] = ax; const y = pos.getY(i);
    if (y > maxY[k]) maxY[k] = y; if (y < minY[k]) minY[k] = y;
  }
  const sm = (a, fill) => { const out = new Float32Array(N); for (let k = 0; k < N; k++) { let s = 0, w = 0; for (let d = -1; d <= 1; d++) { const j = k + d; if (j < 0 || j >= N) continue; if (!Number.isFinite(a[j]) || a[j] === fill) continue; s += a[j]; w++; } out[k] = w ? s / w : a[k]; } return out; };
  return { z0, span, halfW: sm(maxX, 1e-4), topY: sm(maxY, -1e9), botY: sm(minY, 1e9) };
}

/** crownShell's per-vertex arithmetic for one point. out = [x, y]. */
export function crownPoint(st, c, x, y, z, out) {
  const z0 = st.z0, span = st.span, halfW = st.halfW, topY = st.topY, botY = st.botY;
  let k0, k1, kt;
  if (c.smooth) { const f = Math.min(N - 1, Math.max(0, ((z - z0) / span) * N - 0.5)); k0 = Math.floor(f); k1 = Math.min(N - 1, k0 + 1); kt = f - k0; }
  else { k0 = k1 = Math.min(N - 1, Math.max(0, Math.floor(((z - z0) / span) * N))); kt = 0; }
  const hw = halfW[k0] + (halfW[k1] - halfW[k0]) * kt, hi = topY[k0] + (topY[k1] - topY[k0]) * kt, lo = botY[k0] + (botY[k1] - botY[k0]) * kt;
  out[0] = x; out[1] = y;
  if (!(hw > 1e-3) || !(hi - lo > 1e-3)) return out;
  const u = Math.min(1, Math.abs(x) / hw);
  const t = Math.min(1, Math.max(0, (y - lo) / (hi - lo)));
  const d = (t - c.shoulder) / (t >= c.shoulder ? 1 - c.shoulder : c.shoulder || 1);
  const pull = c.tuck * (1 - Math.cos(Math.min(1, Math.abs(d)) * Math.PI)) * 0.5;
  const zf = (z - z0) / span;
  const past = Math.max(0, Math.abs(zf - 0.5) - PLAN_HOLD);
  const nip = past > 0 ? (c.plan ?? 0) * (1 - Math.cos(Math.min(1, past / (0.5 - PLAN_HOLD)) * Math.PI)) * 0.5 : 0;
  out[0] = x * (1 - pull) * (1 - nip);
  if (t > 0.5) { const w = (t - 0.5) / 0.5; out[1] = y - c.roof * u * u * w * w; }
  return out;
}

const turn = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
function inCircle(a, b, c, d) { // >0: d inside circumcircle of ccw abc
  const adx = a[0] - d[0], ady = a[1] - d[1], bdx = b[0] - d[0], bdy = b[1] - d[1], cdx = c[0] - d[0], cdy = c[1] - d[1];
  return (adx * adx + ady * ady) * (bdx * cdy - cdx * bdy) - (bdx * bdx + bdy * bdy) * (adx * cdy - cdx * ady) + (cdx * cdx + cdy * cdy) * (adx * bdy - bdx * ady);
}

/** Lawson passes over interior edges. `better(c,a,d,b,t1,t2)` says whether
 *  re-cutting the strictly convex quad (t1 = c,a,b side; t2 = d side) along cd helps. */
function lawson(tris, p2, better, label, maxPass = 4000) {
  for (let pass = 0; pass < maxPass; pass++) {
    const edges = new Map();
    tris.forEach((t, ti) => { for (let k = 0; k < 3; k++) { const i = t[k], j = t[(k + 1) % 3]; const key = i < j ? i * 100000 + j : j * 100000 + i; const e = edges.get(key); if (e) e.push(ti); else edges.set(key, [ti]); } });
    const used = new Set(); let swaps = 0;
    for (const [key, ts] of edges) {
      if (ts.length !== 2 || used.has(ts[0]) || used.has(ts[1])) continue;
      let a = Math.floor(key / 100000), b = key % 100000;
      const t1 = tris[ts[0]], t2 = tris[ts[1]];
      const c = t1.find((v) => v !== a && v !== b), d = t2.find((v) => v !== a && v !== b);
      if (turn(p2[a], p2[b], p2[c]) < 0) [a, b] = [b, a];
      if (turn(p2[c], p2[a], p2[d]) <= 0 || turn(p2[d], p2[b], p2[c]) <= 0) continue;
      if (better(a, b, c, d, t1, t2)) { tris[ts[0]] = [c, a, d]; tris[ts[1]] = [c, d, b]; used.add(ts[0]); used.add(ts[1]); swaps++; }
    }
    if (!swaps) return { tris, passes: pass };
  }
  throw new Error(`${label}: did not settle`);
}

const FLANK_THIN = 1e-6, FLANK_SAMPLE = 0.05;
const LAT = new Map();
function lattice(m) { if (!LAT.has(m)) { const L = []; for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) L.push([i / m, j / m, (m - i - j) / m]); LAT.set(m, L); } return LAT.get(m); }

/**
 * Re-cut both flank caps of a merged, rotated, UNCROWNED extrusion so the
 * crowned flank is as close as it can be to the crowned surface. Index
 * buffer only.
 */
export function fitCaps(geo, c, opts = {}) {
  const pos = geo.attributes.position, idx = geo.index;
  let capx = 0; for (let i = 0; i < pos.count; i++) capx = Math.max(capx, Math.abs(pos.getX(i)));
  const sides = { 1: [], [-1]: [] };
  const triCount = idx.count / 3;
  for (let t = 0; t < triCount; t++) {
    const v = [idx.getX(3 * t), idx.getX(3 * t + 1), idx.getX(3 * t + 2)];
    for (const s of [1, -1]) if (v.every((i) => s * pos.getX(i) > capx - 1e-5)) sides[s].push(t);
  }
  const right = sides[1].map((t) => [idx.getX(3 * t), idx.getX(3 * t + 1), idx.getX(3 * t + 2)]);
  const verts = [...new Set(right.flat())];
  const local = new Map(verts.map((v, i) => [v, i]));
  const p2 = verts.map((v) => [pos.getZ(v), pos.getY(v)]);
  const p3 = verts.map((v) => [pos.getX(v), pos.getY(v), pos.getZ(v)]);
  let tris = right.map((t) => t.map((v) => local.get(v)));
  const n = verts.length;
  if (tris.length !== n - 2) throw new Error(`cap ${tris.length} tris on ${n}`);

  // 1. Delaunay (constrained by the outline: boundary edges are never interior).
  const del = opts.noDelaunay ? { tris, passes: 0 } : lawson(tris, p2, (a, b, cc, d) => inCircle(p2[cc], p2[a], p2[b], p2[d]) > 1e-18, "delaunay");
  tris = del.tris;

  // 2. Swaps toward the crown.
  const st = crownStations(pos);
  const tmp = [0, 0];
  const crowned = p3.map(([x, y, z]) => { crownPoint(st, c, x, y, z, tmp); return [tmp[0], tmp[1], z]; });
  const memo = new Map();
  let evals = 0;
  const cost = (a, b, cc) => {
    const k = [a, b, cc].sort((x, y) => x - y).join(",");
    let hit = memo.get(k); if (hit) return hit;
    const v = [p3[a], p3[b], p3[cc]], w = [crowned[a], crowned[b], crowned[cc]];
    const L = (P, Q) => Math.hypot(P[0] - Q[0], P[1] - Q[1], P[2] - Q[2]);
    const edge = Math.max(L(v[0], v[1]), L(v[1], v[2]), L(v[2], v[0]));
    const area = 0.5 * Math.abs(turn([v[0][2], v[0][1]], [v[1][2], v[1][1]], [v[2][2], v[2][1]]));
    const lat = lattice(Math.min(40, Math.max(2, Math.ceil(edge / FLANK_SAMPLE))));
    let s = 0;
    for (const [l0, l1, l2] of lat) {
      const x = l0 * v[0][0] + l1 * v[1][0] + l2 * v[2][0], y = l0 * v[0][1] + l1 * v[1][1] + l2 * v[2][1], z = l0 * v[0][2] + l1 * v[1][2] + l2 * v[2][2];
      crownPoint(st, c, x, y, z, tmp); evals++;
      const fx = l0 * w[0][0] + l1 * w[1][0] + l2 * w[2][0], fy = l0 * w[0][1] + l1 * w[1][1] + l2 * w[2][1];
      const gx = tmp[0] - fx, gy = tmp[1] - fy;
      s += gx * gx + gy * gy;
    }
    hit = [area * s / lat.length, 2 * area / Math.max(edge, 1e-12)];
    memo.set(k, hit); return hit;
  };
  let fit = { passes: 0 };
  if (!opts.delaunayOnly) {
    fit = lawson(tris, p2, (a, b, cc, d, t1, t2) => {
      const n1 = cost(cc, a, d), n2 = cost(cc, d, b);
      if (n1[1] < FLANK_THIN || n2[1] < FLANK_THIN) return false;
      return n1[0] + n2[0] < (cost(...t1)[0] + cost(...t2)[0]) * (1 - 1e-6) - 1e-15;
    }, "fit");
    tris = fit.tris;
  }

  // 3. Write back: right faces +x, left is the mirror image, reversed.
  const leftOf = new Map();
  const key = (i) => `${Math.round(pos.getY(i) * 1e6)},${Math.round(pos.getZ(i) * 1e6)}`;
  const leftVerts = new Map();
  for (const t of sides[-1]) for (let k = 0; k < 3; k++) { const v = idx.getX(3 * t + k); leftVerts.set(key(v), v); }
  for (const v of verts) { const l = leftVerts.get(key(v)); if (l === undefined) throw new Error("no mirror vertex"); leftOf.set(v, l); }
  const out = idx.array;
  tris.forEach((t, i) => {
    let [a, b, cc] = t;
    // Facing +x: in (z, y) with x out of the page toward the viewer from +x,
    // a triangle faces +x when (z,y) turn is negative (z right-to-left seen from +x).
    // Decide by the 3D normal instead.
    const A = p3[a], B = p3[b], C = p3[cc];
    const nx = (B[1] - A[1]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[1] - A[1]);
    if (nx < 0) [b, cc] = [cc, b];
    const ga = verts[a], gb = verts[b], gc = verts[cc];
    const tr = sides[1][i];
    out[3 * tr] = ga; out[3 * tr + 1] = gb; out[3 * tr + 2] = gc;
    const tl = sides[-1][i];
    out[3 * tl] = leftOf.get(ga); out[3 * tl + 1] = leftOf.get(gc); out[3 * tl + 2] = leftOf.get(gb);
  });
  idx.needsUpdate = true;
  return { n, tris: tris.length, delPasses: del.passes, fitPasses: fit.passes, evals, memo: memo.size };
}
