import { DataUtils } from "/home/user/wain/node_modules/three/build/three.module.js";
import { readFileSync } from "node:fs";
export const V = { sub: (a, b) => a.map((v, i) => v - b[i]), add: (a, b) => a.map((v, i) => v + b[i]), mul: (a, k) => a.map((v) => v * k), dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len: (a) => Math.hypot(...a), norm: (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); } };
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
export const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const STOPS = [[0, "#0b0d14"], [0.42, "#161a24"], [0.5, "#bfbbad"], [0.56, "#2e2d2a"], [0.72, "#0b0c10"], [1, "#050506"]].map(([t, h]) => [t, hex(h)]);
function dome(d) {
  const t = Math.acos(Math.max(-1, Math.min(1, d[1]))) / Math.PI;
  let i = 1; while (i < STOPS.length - 1 && t > STOPS[i][0]) i++;
  const [t0, a] = STOPS[i - 1], [t1, b] = STOPS[i], k = Math.max(0, Math.min(1, (t - t0) / (t1 - t0)));
  return a.map((v, j) => lin((v + (b[j] - v) * k) / 255));
}
const BALLS = [];
for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; BALLS.push({ p: [Math.cos(a) * 34, 11 + (i % 3) * 3, Math.sin(a) * 34], r: 1.6, c: [11.5, 12, 13.2] }); }
BALLS.push({ p: [-34, 38, -14], r: 3.4, c: [9.5, 10, 12] });
for (const b of BALLS) { b.d = V.norm(b.p); b.cos = Math.cos(Math.asin(b.r / V.len(b.p))); }
const envL = (d) => { for (const b of BALLS) if (V.dot(d, b.d) > b.cos) return b.c; return dome(d); };
const ham = (i) => { let b = i; b = ((b << 16) | (b >>> 16)) >>> 0; b = (((b & 0x55555555) << 1) | ((b & 0xaaaaaaaa) >>> 1)) >>> 0; b = (((b & 0x33333333) << 2) | ((b & 0xcccccccc) >>> 2)) >>> 0; b = (((b & 0x0f0f0f0f) << 4) | ((b & 0xf0f0f0f0) >>> 4)) >>> 0; b = (((b & 0x00ff00ff) << 8) | ((b & 0xff00ff00) >>> 8)) >>> 0; return b / 4294967296; };
export function prefilter(R, rough, N = 1024) {
  const a = rough * rough, up = Math.abs(R[1]) < 0.99 ? [0, 1, 0] : [1, 0, 0];
  const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const T = V.norm(cross(up, R)), B = cross(R, T);
  let s = [0, 0, 0], w = 0;
  for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N, ph = 2 * Math.PI * ham(i);
    const ct = Math.sqrt((1 - u) / (1 + (a * a - 1) * u)), st = Math.sqrt(1 - ct * ct);
    const h = V.add(V.add(V.mul(T, st * Math.cos(ph)), V.mul(B, st * Math.sin(ph))), V.mul(R, ct));
    const l = V.sub(V.mul(h, 2 * V.dot(R, h)), R), nl = V.dot(R, l);
    if (nl > 0) { s = V.add(s, V.mul(dome(l), nl)); w += nl; }
  }
  const out = V.mul(s, 1 / w), lamps = [0, 0, 0];
  for (const b of BALLS) {
    const om = 2 * Math.PI * (1 - b.cos), nl = V.dot(R, b.d); if (nl <= 0) continue;
    const h = V.norm(V.add(b.d, R)), nh = V.dot(R, h), D = (a * a) / (Math.PI * (nh * nh * (a * a - 1) + 1) ** 2);
    for (let k = 0; k < 3; k++) lamps[k] += ((b.c[k] * D) / 4 * nl * om) / (w / N);
  }
  return { dome: out, lamps };
}
export function irradiance(n = [0, 1, 0]) {
  let s = [0, 0, 0], w = 0; const N = 180;
  for (let i = 0; i < N; i++) for (let j = 0; j < 2 * N; j++) {
    const th = ((i + 0.5) / N) * Math.PI, ph = ((j + 0.5) / N) * Math.PI, d = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
    const c = V.dot(n, d); if (c <= 0) continue; const k = c * Math.sin(th); s = V.add(s, V.mul(envL(d), k)); w += k;
  }
  return V.mul(s, 1 / w);
}
const src = readFileSync("/home/user/wain/node_modules/three/src/renderers/shaders/DFGLUTData.js", "utf8");
const LUT = src.slice(src.indexOf("[") + 1, src.indexOf("] )")).split(",").map((v) => DataUtils.fromHalfFloat(parseInt(v.trim(), 16)));
export function dfg(rough, nv) {
  const x = Math.max(0, Math.min(15, rough * 16 - 0.5)), y = Math.max(0, Math.min(15, nv * 16 - 0.5)), x0 = Math.min(14, Math.floor(x)), y0 = Math.min(14, Math.floor(y)), fx = x - x0, fy = y - y0;
  const at = (i, j, k) => LUT[(j * 16 + i) * 2 + k];
  return [0, 1].map((k) => (at(x0, y0, k) * (1 - fx) + at(x0 + 1, y0, k) * fx) * (1 - fy) + (at(x0, y0 + 1, k) * (1 - fx) + at(x0 + 1, y0 + 1, k) * fx) * fy);
}
export function iblSpec(rough, nv, F0 = 0.04) { const [a, b] = dfg(rough, nv); const ss = F0 * a + b, E = a + b, Ems = 1 - E, Fa = F0 + (1 - F0) / 21; return { ss, ms: ((ss * Fa) / (1 - Ems * Fa)) * Ems }; }
export function ggx(L, Vv, n, rough, F0 = 0.04) {
  const a = rough * rough, a2 = a * a, h = V.norm(V.add(L, Vv)), nl = Math.max(0, V.dot(n, L)), nv = Math.max(0, V.dot(n, Vv)), nh = Math.max(0, V.dot(n, h)), vh = Math.max(0, V.dot(Vv, h));
  const F = F0 + (1 - F0) * (1 - vh) ** 5, Vis = 0.5 / Math.max(1e-6, nl * Math.sqrt(a2 + (1 - a2) * nv * nv) + nv * Math.sqrt(a2 + (1 - a2) * nl * nl)), D = a2 / (Math.PI * (nh * nh * (a2 - 1) + 1) ** 2);
  return { f: F * Vis * D, nl };
}
export function screen(c, e, { lift = 1, bright = 1.12, contrast = 1.18, sat = 1.08 } = {}) {
  let v = c.map((x) => (x * e) / 0.6);
  v = [0.59719 * v[0] + 0.35458 * v[1] + 0.04823 * v[2], 0.076 * v[0] + 0.90834 * v[1] + 0.01566 * v[2], 0.0284 * v[0] + 0.13383 * v[1] + 0.83777 * v[2]].map((x) => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081));
  v = [1.60475 * v[0] - 0.53108 * v[1] - 0.07367 * v[2], -0.10208 * v[0] + 1.10813 * v[1] - 0.00605 * v[2], -0.00327 * v[0] - 0.07276 * v[1] + 1.07602 * v[2]].map((x) => srgb(Math.max(0, Math.min(1, x))));
  const bp = 0.006; v = v.map((x) => x ** 1.06).map((x) => (x * x) / (x + bp) / (1 - bp));
  const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const w = (1 - ss(0, 0.3, luma(v))) * lift; v = v.map((x) => x + (x ** 0.8 - x) * w + 0.008 * w);
  v = v.map((x) => x ** (1 / bright));
  const p = 0.22; v = v.map((x) => (x < p ? p * (x / p) ** contrast : 1 - (1 - p) * (Math.max(1e-5, (1 - x) / (1 - p))) ** contrast));
  v = v.map((x) => { if (x < 0.86) return x; const s = Math.min(1, (x - 0.86) / 0.14); return 0.86 + 0.14 * ((-s + 1) * s * s + s); });
  const l1 = luma(v), t = ss(0.55, 1, l1) * 0.55; v = v.map((x) => x + (l1 - x) * t);
  const lg = luma(v); v = v.map((x) => Math.max(0, lg + (x - lg) * sat));
  return Math.round(luma(v) * 255);
}
