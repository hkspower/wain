globalThis.PFN = 96;
import * as THREE from "/home/user/wain/node_modules/three/build/three.module.js";
import * as M from "./model.mjs"; import { shade, total, track, rig } from "./road.mjs";
const { V } = M, a3 = (v) => [v.x, v.y, v.z], p = new THREE.Vector3(), q = new THREE.Vector3();
const LAG = 1 / 5.5 - 1 / 60, EXP = 0.65;
export function chase(s, lat, kmh) { // chase rig: arm + trailing, 52 deg + speed stretch (top 330 km/h)
  const v = kmh / 3.6, car = a3(track.pose(s, lat, p, q)), fw = a3(track.tangentAt(s, p)), back = 6.3 + 0.02 * v, sc = s - v * LAG;
  const c = a3(track.pose(sc, lat, p, q)), f2 = a3(track.tangentAt(sc, p)), cam = V.add(c, V.mul(f2, -back)); cam[1] += 2.8 + 0.007 * v;
  const look = V.add(car, V.mul(fw, 14)); look[1] += 1.4; return { cam, look, fov: 52 + (v / (330 / 3.6)) * 18, car, fw };
}
export function rays({ cam, look, fov }) {
  const c = new THREE.PerspectiveCamera(fov, 16 / 9, 0.1, 1000); c.position.set(...cam); c.lookAt(...look); c.updateMatrixWorld(true); c.updateProjectionMatrix(); return (x, y) => { const v = new THREE.Vector3(x * 2 - 1, 1 - y * 2, 0.5).unproject(c), d = V.norm(V.sub(a3(v), cam)); return d[1] >= -0.004 ? null : V.add(cam, V.mul(d, -cam[1] / d[1])); };
}
function onRoad(P, s, camS) { // nearest lateral offset by a local search along s
  let best = 1e9, lat = 0; for (let d = -20; d <= 160; d += 4) { track.pointAt(s + d, p); const dx = P[0] - p.x, dz = P[2] - p.z, D = Math.hypot(dx, dz); if (D < best) { best = D; track.sideAt(s + d, q); lat = dx * q.x + dz * q.z; } } return Math.abs(lat) < 7.3 && best < 9;
}
export function frame(s, lat, kmh, wet, hour, o = {}) {
  const c = chase(s, lat, kmh), ray = rays(c), out = [], sum = {};
  for (let j = 0; j < 9; j++) for (let i = 0; i < 13; i++) {
    const x = (i + 0.5) / 13, y = 0.46 + (j + 0.5) * 0.06, P = ray(x, y); if (!P || !onRoad(P, s)) continue;
    if (Math.abs(x - 0.5) < 0.12 && y > 0.66) continue; // the car itself
    const L = shade({ P, cam: c.cam, wet, hour, carS: s, carLat: lat, ...o }); if (o.fix) o.fix(L); const T = total(L);
    out.push({ x, y, Y: M.luma(T), scr: M.screen(T, EXP), L }); for (const k in L) sum[k] = (sum[k] ?? 0) + M.luma(L[k]);
  }
  out.sort((a, b) => a.scr - b.scr); const Q = (f) => out[Math.floor(f * (out.length - 1))]?.scr; const n = out.length;
  return { n, p10: Q(0.1), p50: Q(0.5), p90: Q(0.9), max: Q(1), over200: out.filter((o) => o.scr >= 200).length / n, over160: out.filter((o) => o.scr >= 160).length / n, mean: Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, v / n])), out };
}
if (process.argv[2] === "run") {
  const agg = {};
  for (const hour of [23, 2.5, 4.5]) { const rows = [];
    for (let s = 60; s < track.length; s += 211) { const a = frame(s, -1.75, 120, 0, hour), b = frame(s, -1.75, 120, 1, hour); const R = rig(hour), fw = a3(track.tangentAt(s, p)); rows.push({ s, mf: V.dot(R.key, fw) / Math.hypot(R.key[0], R.key[2]), a, b }); }
    const avg = (f) => rows.reduce((x, r) => x + f(r), 0) / rows.length;
    console.log(`hour ${hour}: ${rows.length} places. mean of frame medians dry ${avg((r) => r.a.p50).toFixed(0)} wet ${avg((r) => r.b.p50).toFixed(0)}; p90 dry ${avg((r) => r.a.p90).toFixed(0)} wet ${avg((r) => r.b.p90).toFixed(0)}; share of road >=200 dry ${(avg((r) => r.a.over200) * 100).toFixed(1)}% wet ${(avg((r) => r.b.over200) * 100).toFixed(1)}%; >=160 dry ${(avg((r) => r.a.over160) * 100).toFixed(1)}% wet ${(avg((r) => r.b.over160) * 100).toFixed(1)}%`);
    const ks = [...new Set(rows.flatMap((r) => Object.keys(r.b.mean)))]; console.log("  mean Y by layer, dry -> wet:", ks.map((k) => `${k} ${avg((r) => r.a.mean[k] ?? 0).toFixed(4)}->${avg((r) => r.b.mean[k] ?? 0).toFixed(4)}`).join("  "));
    for (const r of [...rows].sort((x, y) => y.b.p90 - x.b.p90).slice(0, 5)) console.log(`  worst: ${r.s} m, moon ahead ${r.mf.toFixed(2)}: dry p50/p90/max ${r.a.p50}/${r.a.p90}/${r.a.max}, wet ${r.b.p50}/${r.b.p90}/${r.b.max}, over200 ${(r.b.over200 * 100).toFixed(0)}%, moon.spec mean ${(r.b.mean["moon.spec"] ?? 0).toFixed(3)}`);
  }
}
