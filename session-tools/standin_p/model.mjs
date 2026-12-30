// Read-only replica of cars.ts extrudeProfile + crownShell (copied logic), to
// look at the procedural body flank. Nothing in the repo is touched.
import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const BODY_DROP = 0.086;
export const BODY_EDGE = 0.026;
const PLAN_HOLD = 0.41;

function smoothNormals(geo, flatCaps = false, eps = 1e-4) {
  const pos = geo.attributes.position;
  const index = geo.index;
  const triCount = (index ? index.count : pos.count) / 3;
  const vert = (t, k) => (index ? index.getX(t * 3 + k) : t * 3 + k);
  const key = (i) => `${Math.round(pos.getX(i) / eps)},${Math.round(pos.getY(i) / eps)},${Math.round(pos.getZ(i) / eps)}`;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), fn = new THREE.Vector3();
  const sum = new Map();
  const cap = new Int8Array(triCount);
  for (let t = 0; t < triCount; t++) {
    const i0 = vert(t, 0), i1 = vert(t, 1), i2 = vert(t, 2);
    a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2);
    fn.crossVectors(e1.subVectors(c, b), e2.subVectors(a, b));
    const len = fn.length();
    if (len < 1e-18) continue;
    if (flatCaps && Math.abs(fn.z) / len > 0.99999) { cap[t] = fn.z > 0 ? 1 : -1; continue; }
    for (const i of [i0, i1, i2]) { const k = key(i); const s = sum.get(k); if (s) s.add(fn); else sum.set(k, fn.clone()); }
  }
  const nor = new Float32Array(pos.count * 3);
  const n = new THREE.Vector3();
  for (let t = 0; t < triCount; t++) for (let k = 0; k < 3; k++) {
    const i = vert(t, k);
    if (cap[t]) n.set(0, 0, cap[t]);
    else { const s = sum.get(key(i)); if (!s) continue; n.copy(s).normalize(); }
    nor[i * 3] = n.x; nor[i * 3 + 1] = n.y; nor[i * 3 + 2] = n.z;
  }
  geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
}

export function crownShell(geo, c, log) {
  const pos = geo.attributes.position;
  const n = pos.count;
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const z0 = bb.min.z, z1 = bb.max.z, span = z1 - z0;
  const N = 32;
  const maxX = new Float32Array(N).fill(1e-4), maxY = new Float32Array(N).fill(-1e9), minY = new Float32Array(N).fill(1e9);
  const station = (z) => Math.min(N - 1, Math.max(0, Math.floor(((z - z0) / span) * N)));
  for (let i = 0; i < n; i++) {
    const k = station(pos.getZ(i)); const ax = Math.abs(pos.getX(i));
    if (ax > maxX[k]) maxX[k] = ax; const y = pos.getY(i);
    if (y > maxY[k]) maxY[k] = y; if (y < minY[k]) minY[k] = y;
  }
  const sm = (a, fill) => { const out = new Float32Array(N); for (let k = 0; k < N; k++) { let s = 0, w = 0; for (let d = -1; d <= 1; d++) { const j = k + d; if (j < 0 || j >= N) continue; if (!Number.isFinite(a[j]) || a[j] === fill) continue; s += a[j]; w++; } out[k] = w ? s / w : a[k]; } return out; };
  const halfW = sm(maxX, 1e-4), topY = sm(maxY, -1e9), botY = sm(minY, 1e9);
  if (c.loGlobal) botY.fill(bb.min.y);
  if (log) log.rawMinY = minY, log.rawMaxY = maxY;
  const lerp = (a, b, t) => a + (b - a) * t;
  const info = new Array(n);
  for (let i = 0; i < n; i++) {
    let k0, k1, kt;
    if (c.smooth) { const f = Math.min(N - 1, Math.max(0, ((pos.getZ(i) - z0) / span) * N - 0.5)); k0 = Math.floor(f); k1 = Math.min(N - 1, k0 + 1); kt = f - k0; }
    else { k0 = k1 = station(pos.getZ(i)); kt = 0; }
    const hw = lerp(halfW[k0], halfW[k1], kt), hi = lerp(topY[k0], topY[k1], kt), lo = lerp(botY[k0], botY[k1], kt);
    if (!(hw > 1e-3) || !(hi - lo > 1e-3)) continue;
    const x = pos.getX(i), y = pos.getY(i);
    const u = Math.min(1, Math.abs(x) / hw);
    const t = Math.min(1, Math.max(0, (y - lo) / (hi - lo)));
    const d = (t - c.shoulder) / (t >= c.shoulder ? 1 - c.shoulder : c.shoulder || 1);
    const pull = c.tuck * (1 - Math.cos(Math.min(1, Math.abs(d)) * Math.PI)) * 0.5;
    const zf = (pos.getZ(i) - z0) / span;
    const past = Math.max(0, Math.abs(zf - 0.5) - PLAN_HOLD);
    const nip = (c.plan ?? 0) * (1 - Math.cos(Math.min(1, past / (0.5 - PLAN_HOLD)) * Math.PI)) * 0.5;
    pos.setX(i, x * (1 - pull) * (1 - nip));
    let dy = 0;
    if (t > 0.5) { const w = (t - 0.5) / 0.5; dy = c.roof * u * u * w * w; pos.setY(i, y - dy); }
    info[i] = { t, pull, nip, dy, hw, hi, lo, zf };
  }
  pos.needsUpdate = true;
  smoothNormals(geo);
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  if (log) Object.assign(log, { info, halfW, topY, botY, z0, span });
  return geo;
}

export function extrudeProfile(points, width, bevel, bottomPoints = 2) {
  points = points.map(([x, y]) => [x, y - BODY_DROP]);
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
  geo.userData.shape = shape;
  return geo;
}

export const BODIES = {
  sedan: { w: 1.84, crown: { tuck: 0.045, roof: 0.026, shoulder: 0.62, plan: 0.24, smooth: true }, pts: [[2.2, 0.34],[2.26, 0.62],[2.12, 0.78],[1.35, 0.9],[0.4, 0.97],[-1.45, 0.95],[-2.18, 0.86],[-2.27, 0.62],[-2.2, 0.34],[-1.85, 0.24],[1.85, 0.24]] },
  super: { w: 2.055, crown: { tuck: 0.095, roof: 0.034, shoulder: 0.44, plan: 0.32, smooth: true }, pts: [[2.14, 0.28],[2.2, 0.5],[2.05, 0.6],[1.3, 0.66],[0.72, 0.74],[-0.5, 0.9],[-1.35, 0.94],[-2.02, 0.9],[-2.2, 0.72],[-2.26, 0.42],[-2.16, 0.26],[-1.85, 0.2],[1.8, 0.2]] },
  pickup: { w: 1.96, crown: { tuck: 0.042, roof: 0.020, shoulder: 0.70, plan: 0.12, smooth: true }, pts: [[2.5, 0.4],[2.58, 0.76],[2.46, 0.94],[1.55, 1.04],[0.92, 1.07],[-0.58, 1.07],[-0.66, 1.0],[-2.42, 0.99],[-2.56, 0.92],[-2.62, 0.52],[-2.5, 0.3],[-2.1, 0.24],[2.1, 0.24]] },
  suv: { w: 1.93, crown: { tuck: 0.040, roof: 0.024, shoulder: 0.62, plan: 0.16, smooth: true }, pts: [[2.3, 0.42],[2.4, 0.8],[2.3, 1.0],[1.5, 1.08],[0.95, 1.12],[-2.18, 1.12],[-2.34, 1.04],[-2.42, 0.58],[-2.3, 0.36],[-1.95, 0.28],[1.95, 0.28]] },
  zx: { w: 2.08, crown: { tuck: 0.075, roof: 0.032, shoulder: 0.58, plan: 0.28, smooth: true }, pts: [[2.36, 0.3],[2.42, 0.54],[2.3, 0.64],[1.0, 0.78],[0.2, 0.87],[-1.6, 0.86],[-2.26, 0.76],[-2.34, 0.48],[-2.26, 0.28],[-1.9, 0.2],[1.95, 0.2]] },
  pony: { w: 1.92, crown: { tuck: 0.062, roof: 0.028, shoulder: 0.68, plan: 0.24, smooth: true }, pts: [[2.42, 0.26],[2.47, 0.42],[2.38, 0.55],[1.62, 0.66],[0.52, 0.79],[-0.62, 0.86],[-1.72, 0.885],[-2.32, 0.85],[-2.45, 0.58],[-2.38, 0.3],[-2.0, 0.2],[2.0, 0.2]] },
  gtr: { w: 1.985, crown: { tuck: 0.068, roof: 0.030, shoulder: 0.60, plan: 0.28, smooth: true }, pts: [[2.28, 0.3],[2.36, 0.68],[2.18, 0.82],[1.1, 0.94],[0.45, 1.0],[-1.3, 1.0],[-2.1, 0.97],[-2.28, 0.66],[-2.2, 0.32],[-1.88, 0.22],[1.88, 0.22]] },
  rx7: { w: 1.961, crown: { tuck: 0.075, roof: 0.032, shoulder: 0.58, plan: 0.28, smooth: true }, pts: [[2.28, 0.28],[2.34, 0.48],[2.22, 0.58],[1.3, 0.7],[0.5, 0.85],[-1.1, 0.88],[-1.95, 0.78],[-2.2, 0.52],[-2.14, 0.28],[-1.82, 0.2],[1.88, 0.2]] },
  hatch: { w: 1.811, crown: { tuck: 0.034, roof: 0.022, shoulder: 0.64, plan: 0.20, smooth: true }, pts: [[2.02, 0.34],[2.12, 0.68],[1.98, 0.84],[1.52, 0.94],[1.04, 1.0],[-1.38, 1.0],[-1.94, 0.97],[-2.08, 0.64],[-2.0, 0.34],[-1.7, 0.22],[1.7, 0.22]] },
};

export function build(style, { crown = true, override } = {}) {
  const B = BODIES[style];
  const raw = extrudeProfile(B.pts, B.w, BODY_EDGE, 2);
  const geo = raw.clone();
  const log = {};
  if (crown) crownShell(geo, { ...B.crown, ...(override || {}) }, log);
  return { raw, geo, log, B };
}

// caredges' measure, in substance.
export function measure(geo) {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const probe = new THREE.Mesh(geo);
  probe.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(); ray.far = 60;
  const org = new THREE.Vector3(), dir = new THREE.Vector3(-1, 0, 0);
  const zMid = (bb.min.z + bb.max.z) / 2;
  const spans = []; const sections = [];
  for (let s = 0; s < 10; s++) {
    const z = zMid + (0.3 + 0.06 * s) * (bb.max.z - zMid);
    const at = [];
    for (let i = 0; i <= 600; i++) {
      const y = bb.min.y + ((bb.max.y - bb.min.y) * i) / 600;
      org.set(30, y, z); ray.set(org, dir);
      const h = ray.intersectObject(probe, false);
      if (!h.length || !h[0].face) continue;
      at.push({ y, x: h[0].point.x, nx: Math.abs(h[0].face.normal.x), fi: h[0].faceIndex });
    }
    let deck = -1; for (let i = at.length - 1; i >= 0; i--) if (at[i].nx <= 0.26) { deck = i; break; }
    let flankAt = -1; for (let i = deck; i >= 0; i--) if (at[i].nx >= 0.97) { flankAt = i; break; }
    const step = (bb.max.y - bb.min.y) / 600;
    const span = deck > 0 && flankAt >= 0 ? at[deck].y - at[flankAt].y : -1;
    if (span > step * 3) spans.push(span);
    sections.push({ s, f: +(0.3 + 0.06 * s).toFixed(2), z, at, deck, flankAt, span });
  }
  const sorted = [...spans].sort((a, b) => a - b);
  return { edgeM: sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0, spans, sections, bb };
}
