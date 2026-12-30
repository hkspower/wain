globalThis.PFN = 64;
import * as THREE from "/home/user/wain/node_modules/three/build/three.module.js";
import * as M from "./model.mjs"; import { frame } from "./lap.mjs"; import { shade, total, track, rig } from "./road.mjs"; import { cast } from "./cast.mjs";
const { V } = M, a3 = (v) => [v.x, v.y, v.z], p = new THREE.Vector3(), q = new THREE.Vector3();
const k = (key, f) => (L) => { if (L[key]) L[key] = V.mul(L[key], f); };
const seq = (...fs) => (L) => fs.forEach((f) => f(L));
const opts = {
  "dry": [0, {}],
  "wet as shipped (rough x0.35)": [1, {}],
  "A pools x0.55 wet": [1, { fix: k("pools", 0.55) }],
  "B rough x0.5": [1, { rough: 0.46 }],
  "C rough x0.6": [1, { rough: 0.552 }],
  "D rough x0.7": [1, { rough: 0.644 }],
  "E moon+fill spec gone": [1, { fix: seq(k("moon.spec", 0), k("fill.spec", 0)) }],
  "F headlamps x0.5": [1, { headK: 0.5 }],
  "G pools x0.55 + rough x0.5": [1, { rough: 0.46, fix: k("pools", 0.55) }],
  "H pools x0.55 + rough x0.6": [1, { rough: 0.552, fix: k("pools", 0.55) }],
};
const s = 1300, lat = -1.75, car = a3(track.pose(s, lat, p, q)), fw = a3(track.tangentAt(s, p)), X = V.mul(a3(track.sideAt(s, p)), -1);
const at = (q) => { const o = V.add(V.add(car, V.mul(fw, q[0])), V.mul(X, q[1])); o[1] = q[2]; return o; };
const cam = at([6.6, 2.7, 0.75]), look = at([-0.6, 0, 0.55]);
for (const [name, [wet, o]] of Object.entries(opts)) {
  const rows = []; for (const hour of [23, 2.5]) for (let s = 60; s < track.length; s += 211 * 2) rows.push(frame(s, -1.75, 120, wet, hour, o));
  const avg = (f) => rows.reduce((x, r) => x + f(r), 0) / rows.length, mx = (f) => Math.max(...rows.map(f));
  const st = [[860, 360], [700, 400], [700, 500], [100, 320], [60, 400]].map(([x, y]) => { const P = cast(cam, look, 40, 960, 540, x, y), L = shade({ P, cam, wet, hour: 2.5, carS: s, carLat: lat, ...o }); o.fix?.(L); return M.screen(total(L), 0.78, { lift: 0.694 }); });
  const st65 = [[860, 360], [100, 320]].map(([x, y]) => { const P = cast(cam, look, 40, 960, 540, x, y), L = shade({ P, cam, wet, hour: 2.5, carS: s, carLat: lat, ...o }); o.fix?.(L); return M.screen(total(L), 0.65); });
  console.log(`${name.padEnd(30)} chase p10 ${avg((r) => r.p10).toFixed(0)} p50 ${avg((r) => r.p50).toFixed(0)} p90 ${avg((r) => r.p90).toFixed(0)} brightest ${mx((r) => r.max)} >=200 ${(avg((r) => r.over200) * 100).toFixed(1)}% (worst place ${(mx((r) => r.over200) * 100).toFixed(0)}%) >=160 ${(avg((r) => r.over160) * 100).toFixed(1)}% | still ${st.join(" ")}`);
}
