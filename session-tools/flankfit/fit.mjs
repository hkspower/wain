// Scratch experiment (outside the repo): re-cut the stand-in body's flank
// caps the way tools/blender/build_assets.py cuts the loft's (CDT, then
// Lawson swaps toward the crown), index buffer only, then crown + measure.
import { BODIES, extrudeProfile, crownShell, measure, BODY_EDGE } from "../standin_p/model.mjs";

const PLAN_HOLD = 0.41, N = 32;
const FLANK_THIN = 1e-6, FLANK_SAMPLE = 0.05;

// crownShell's station pass, kept, so any point can be crowned.
export function crownAt(geo, c) {
  const pos = geo.attributes.position; const n = pos.count;
  geo.computeBoundingBox(); const bb = geo.boundingBox;
  const z0 = bb.min.z, span = bb.max.z - z0;
  const maxX = new Float32Array(N).fill(1e-4), maxY = new Float32Array(N).fill(-1e9), minY = new Float32Array(N).fill(1e9);
  const station = (z) => Math.min(N - 1, Math.max(0, Math.floor(((z - z0) / span) * N)));
  for (let i = 0; i < n; i++) { const k = station(pos.getZ(i)); const ax = Math.abs(pos.getX(i)); if (ax > maxX[k]) maxX[k] = ax; const y = pos.getY(i); if (y > maxY[k]) maxY[k] = y; if (y < minY[k]) minY[k] = y; }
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

const turn = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
function inCircle(a, b, c, d) { // a,b,c CCW -> >0 if d inside
  const adx = a[0] - d[0], ady = a[1] - d[1], bdx = b[0] - d[0], bdy = b[1] - d[1], cdx = c[0] - d[0], cdy = c[1] - d[1];
  return (adx * adx + ady * ady) * (bdx * cdy - cdx * bdy) - (bdx * bdx + bdy * bdy) * (adx * cdy - cdx * ady) + (cdx * cdx + cdy * cdy) * (adx * bdy - bdx * ady);
}

// One Lawson pass engine: `better(c,a,d,b, t1,t2)` decides a swap of diagonal ab -> cd.
function lawson(tris, flat, better, maxPass = 4000) {
  for (let pass = 0; pass < maxPass; pass++) {
    const edges = new Map();
    tris.forEach((t, ti) => { for (let k = 0; k < 3; k++) { const i = t[k], j = t[(k + 1) % 3]; const key = i < j ? i * 1e6 + j : j * 1e6 + i; (edges.get(key) ?? edges.set(key, []).get(key)).push(ti); } });
    const used = new Set(); let swaps = 0;
    for (const [key, ts] of edges) {
      if (ts.length !== 2 || used.has(ts[0]) || used.has(ts[1])) continue;
      let a = Math.floor(key / 1e6), b = key % 1e6;
      const t1 = tris[ts[0]], t2 = tris[ts[1]];
      const c = t1.find((v) => v !== a && v !== b), d = t2.find((v) => v !== a && v !== b);
      if (turn(flat[a], flat[b], flat[c]) < 0) [a, b] = [b, a];
      if (turn(flat[c], flat[a], flat[d]) <= 0 || turn(flat[d], flat[b], flat[c]) <= 0) continue;
      if (better(a, b, c, d, t1, t2)) { tris[ts[0]] = [c, a, d]; tris[ts[1]] = [c, d, b]; used.add(ts[0]); used.add(ts[1]); swaps++; }
    }
    if (!swaps) return pass;
  }
  throw new Error("did not settle");
}

const LAT = new Map();
const lattice = (m) => { if (!LAT.has(m)) { const L = []; for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) L.push([i / m, j / m, (m - i - j) / m]); LAT.set(m, L); } return LAT.get(m); };

export function fitCaps(geo, c, { fit = true } = {}) {
  const pos = geo.attributes.position, idx = geo.index.array;
  const P = (i) => [pos.getX(i), pos.getY(i), pos.getZ(i)];
  const crown = crownAt(geo, c);
  const tmp = [0, 0, 0];
  const stats = {};
  for (const side of (process.env.MIRROR ? [1] : [1, -1])) {
    const slots = [];
    let sign = 0;
    for (let t = 0; t < idx.length / 3; t++) {
      const [a, b, cc] = [idx[3 * t], idx[3 * t + 1], idx[3 * t + 2]].map(P);
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [cc[0] - a[0], cc[1] - a[1], cc[2] - a[2]];
      const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
      const len = Math.hypot(nx, ny, nz);
      if (len < 1e-18 || Math.abs(nx) / len < 0.99999 || Math.sign(a[0]) !== side) continue;
      slots.push(t);
    }
    const tris = slots.map((t) => [idx[3 * t], idx[3 * t + 1], idx[3 * t + 2]]);
    const verts = [...new Set(tris.flat())];
    const flat = []; const ring = []; const crowned = [];
    for (const v of verts) { const p = P(v); flat[v] = [p[2], p[1]]; ring[v] = p; crowned[v] = crown(p[0], p[1], p[2], [0, 0, 0]); }
    sign = Math.sign(turn(flat[tris[0][0]], flat[tris[0][1]], flat[tris[0][2]]));
    // 1. Delaunay by flips (earcut -> CDT)
    const dPass = lawson(tris, flat, (a, b, c2, d) => inCircle(flat[a], flat[b], flat[c2], flat[d]) > 1e-18);
    // 2. Toward the crown
    const memo = new Map(); const NV = pos.count;
    const cost = (a, b, c2) => {
      let lo_ = Math.min(a, b, c2), hi_ = Math.max(a, b, c2); const key = (lo_ * NV + (a + b + c2 - lo_ - hi_)) * NV + hi_;
      let hit = memo.get(key); if (hit) return hit;
      const va = ring[a], vb = ring[b], vc = ring[c2];
      const d3 = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      const edge = Math.max(d3(va, vb), d3(vb, vc), d3(vc, va));
      const ux = vb[0] - va[0], uy = vb[1] - va[1], uz = vb[2] - va[2], wx = vc[0] - va[0], wy = vc[1] - va[1], wz = vc[2] - va[2];
      const area = 0.5 * Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx);
      const L = lattice(Math.min(+(process.env.LATMAX ?? 40), Math.max(2, Math.ceil(edge / FLANK_SAMPLE))));
      const ca = crowned[a], cb = crowned[b], cc = crowned[c2];
      let s = 0;
      for (const [p, q, r] of L) {
        const o = crown(p * va[0] + q * vb[0] + r * vc[0], p * va[1] + q * vb[1] + r * vc[1], p * va[2] + q * vb[2] + r * vc[2], tmp);
        const gx = o[0] - (p * ca[0] + q * cb[0] + r * cc[0]), gy = o[1] - (p * ca[1] + q * cb[1] + r * cc[1]);
        s += gx * gx + gy * gy;
      }
      hit = [area * s / L.length, 2 * area / Math.max(edge, 1e-12)];
      memo.set(key, hit); return hit;
    };
    let fPass = 0;
    if (fit) fPass = lawson(tris, flat, (a, b, c2, d, t1, t2) => {
      const n1 = cost(c2, a, d), n2 = cost(c2, d, b);
      if (n1[1] < FLANK_THIN || n2[1] < FLANK_THIN) return false;
      return n1[0] + n2[0] < (cost(...t1)[0] + cost(...t2)[0]) * (1 - 1e-6) - 1e-15;
    });
    // write back with the cap's own facing
    tris.forEach((t, k) => {
      if (Math.sign(turn(flat[t[0]], flat[t[1]], flat[t[2]])) !== sign) t = [t[0], t[2], t[1]];
      idx[3 * slots[k]] = t[0]; idx[3 * slots[k] + 1] = t[1]; idx[3 * slots[k] + 2] = t[2];
    });
    stats[side] = { tris: tris.length, verts: verts.length, dPass, fPass, memo: memo.size };
  }
  if (process.env.MIRROR) {
    // left cap: same triangles through the mirrored vertices, turned over
    const key = (i) => `${Math.round(pos.getY(i) * 1e6)},${Math.round(pos.getZ(i) * 1e6)}`;
    const L = [], R = [];
    for (let t = 0; t < idx.length / 3; t++) {
      const v = [idx[3 * t], idx[3 * t + 1], idx[3 * t + 2]];
      const [a, b, cc] = v.map(P);
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [cc[0] - a[0], cc[1] - a[1], cc[2] - a[2]];
      const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
      const len = Math.hypot(nx, ny, nz);
      if (len < 1e-18 || Math.abs(nx) / len < 0.99999) continue;
      (a[0] > 0 ? R : L).push(t);
    }
    const left = new Map();
    for (const t of L) for (let k = 0; k < 3; k++) left.set(key(idx[3 * t + k]), idx[3 * t + k]);
    if (L.length !== R.length) throw new Error("caps differ");
    R.forEach((t, k) => { const s = L[k]; const m = [0, 2, 1].map((j) => left.get(key(idx[3 * t + j]))); if (m.some((x) => x === undefined)) throw new Error("no mirror"); idx[3 * s] = m[0]; idx[3 * s + 1] = m[1]; idx[3 * s + 2] = m[2]; });
  }
  geo.index.needsUpdate = true;
  return stats;
}

if (process.argv[1].endsWith("fit.mjs")) {
  const mode = process.argv[2] ?? "fit";
  const SHIPPED = { sedan: 18, zx: 17, rx7: 27, pony: 16, super: 23, suv: 21, gtr: 15, hatch: 21, pickup: 22 };
  for (const style of Object.keys(BODIES)) {
    const B = BODIES[style];
    const raw = extrudeProfile(B.pts, B.w, BODY_EDGE, 2);
    const base = raw.clone(); crownShell(base, B.crown);
    const t0 = performance.now();
    const st = mode === "none" ? {} : fitCaps(raw, B.crown, { fit: mode === "fit" });
    const ms = performance.now() - t0;
    crownShell(raw, B.crown);
    const m = measure(raw), m0 = measure(base);
    const bbd = Math.max(...["min", "max"].flatMap((k) => ["x", "y", "z"].map((a) => Math.abs(raw.boundingBox[k][a] - base.boundingBox[k][a]))));
    console.log(`${style.padEnd(7)} edge ${(m0.edgeM * 1000).toFixed(0).padStart(4)} -> ${(m.edgeM * 1000).toFixed(0).padStart(4)} mm (shipped ${SHIPPED[style]}, ratio ${(m.edgeM * 1000 / SHIPPED[style]).toFixed(2)})  spans ${m.spans.map((s) => (s * 1000).toFixed(0)).join(",")}  bbox drift ${(bbd * 1000).toFixed(3)} mm  ${ms.toFixed(0)} ms  ${JSON.stringify(st)}`);
  }
}
