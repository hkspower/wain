globalThis.PFN = 128;
import * as THREE from "/home/user/wain/node_modules/three/build/three.module.js";
import * as M from "./model.mjs"; import { shade, total, track, rig } from "./road.mjs"; import { cast } from "./cast.mjs"; import { chase, rays } from "./lap.mjs";
const { V } = M, a3 = (v) => [v.x, v.y, v.z], p = new THREE.Vector3(), q = new THREE.Vector3();
function view(name, s, lat, cam, look, fov, e, lift, y0 = 0.5, hour = 2.5, keep = () => true) {
  const car = a3(track.pose(s, lat, p, q)), fw = a3(track.tangentAt(s, p)), rt = a3(track.sideAt(s, p)); const ray = rays({ cam, look, fov });
  for (const wet of [0, 1]) { const sum = {}, scr = []; let peakH = 0, peakM = 0;
    for (let j = 0; j < 14; j++) for (let i = 0; i < 24; i++) { const x = (i + .5) / 24, y = y0 + (j + .5) * (1 - y0) / 14, P = ray(x, y); if (!P) continue; const rel = V.sub(P, car), a = V.dot(rel, fw), r = V.dot(rel, rt) + lat; if (Math.abs(r) > 7.2 || Math.abs(a) > 90 || !keep(x, y, a, V.dot(rel, rt))) continue;
      const L = shade({ P, cam, wet, hour, carS: s, carLat: lat }); for (const k in L) sum[k] = (sum[k] ?? 0) + M.luma(L[k]); const h = ["headlamps.spec", "headlamps.diff", "headlamps.retro"].reduce((t, k) => t + (L[k] ? M.luma(L[k]) : 0), 0); peakH = Math.max(peakH, h); peakM = Math.max(peakM, L["moon.spec"] ? M.luma(L["moon.spec"]) : 0); scr.push(M.screen(total(L), e, { lift })); }
    scr.sort((a, b) => a - b); const n = scr.length, Q = (f) => scr[Math.floor(f * (n - 1))], T = Object.values(sum).reduce((a, b) => a + b, 0);
    const g = { pools: (sum.pools ?? 0) + (sum.streaks ?? 0), "moon+fill mirror": (sum["moon.spec"] ?? 0) + (sum["fill.spec"] ?? 0), "sky bake": sum["ibl.dome"], "lamps in the bake": sum["ibl.lampballs"], headlamps: (sum["headlamps.spec"] ?? 0) + (sum["headlamps.diff"] ?? 0) + (sum["headlamps.retro"] ?? 0), "street spots": (sum["streetspots.spec"] ?? 0) + (sum["streetspots.diff"] ?? 0) };
    console.log(`${name} ${wet ? "WET" : "dry"} n=${n} screen p10/50/90/max ${Q(.1)}/${Q(.5)}/${Q(.9)}/${Q(1)} mean Y ${(T / n).toFixed(3)} |`, Object.entries(g).map(([k, v]) => `${k} ${(v / n).toFixed(3)} (${(v / T * 100).toFixed(0)}%)`).join(", "), `| peak headlamps ${peakH.toFixed(3)} moon ${peakM.toFixed(3)}`); }
}
const s = 1300, lat = -1.75, car = a3(track.pose(s, lat, p, q)), fw = a3(track.tangentAt(s, p)), X = V.mul(a3(track.sideAt(s, p)), -1);
const at = (q) => { const o = V.add(V.add(car, V.mul(fw, q[0])), V.mul(X, q[1])); o[1] = q[2]; return o; };
view("the still (0.78)      ", s, lat, at([6.6, 2.7, 0.75]), at([-0.6, 0, 0.55]), 40, 0.78, 0.694, 0.5, 2.5, (x, y, a, r) => !(a > -2.6 && a < 2.6 && Math.abs(r) < 1));
{ const c = chase(s, lat, 120); view("chase, same place     ", s, lat, c.cam, c.look, c.fov, 0.65, 1, 0.47, 2.5, (x, y) => !(Math.abs(x - .5) < .12 && y > .66)); }
{ const c = chase(5335, lat, 120); view("chase, moon ahead 5335", 5335, lat, c.cam, c.look, c.fov, 0.65, 1, 0.47, 2.5, (x, y) => !(Math.abs(x - .5) < .12 && y > .66)); }
{ const s2 = 1321, c = chase(s2, lat, 120); view("chase, between lamps  ", s2, lat, c.cam, c.look, c.fov, 0.65, 1, 0.47, 2.5, (x, y) => !(Math.abs(x - .5) < .12 && y > .66)); }
{ const s3 = 5335, c0 = a3(track.pose(s3, lat, p, q)), f0 = a3(track.tangentAt(s3, p)), cam = V.add(V.add(c0, V.mul(f0, 2.2)), [0, 0.6, 0]), look = V.add(V.add(c0, V.mul(f0, 32)), [0, 0.6, 0]); view("bumper, moon ahead    ", s3, lat, cam, look, 78, 0.65, 1, 0.5, 2.5); }
