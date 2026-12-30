globalThis.PFN = 64;
import * as THREE from "/home/user/wain/node_modules/three/build/three.module.js";
import * as M from "./model.mjs"; import { shade, total, track, rig } from "./road.mjs"; import { rays } from "./lap.mjs";
const { V } = M, a3 = (v) => [v.x, v.y, v.z], p = new THREE.Vector3(), q = new THREE.Vector3(), lat = -1.75;
function still(s, hour, e, rough, wet = 1, pool = 1) {
  const car = a3(track.pose(s, lat, p, q)), fw = a3(track.tangentAt(s, p)), X = V.mul(a3(track.sideAt(s, p)), -1), at = (q) => { const o = V.add(V.add(car, V.mul(fw, q[0])), V.mul(X, q[1])); o[1] = q[2]; return o; };
  const cam = at([6.6, 2.7, 0.75]), ray = rays({ cam, look: at([-0.6, 0, 0.55]), fov: 40 }), scr = [];
  for (let j = 0; j < 8; j++) for (let i = 0; i < 14; i++) { const P = ray((i + .5) / 14, .54 + (j + .5) * .0575); if (!P) continue; const rel = V.sub(P, car), a = V.dot(rel, fw), r = -V.dot(rel, X) + lat; if (Math.abs(r) > 7.2 || a < -60 || (Math.abs(a) < 2.6 && Math.abs(r - lat) < 1)) continue; const L = shade({ P, cam, wet, hour, carS: s, carLat: lat, rough }); if (L.pools) L.pools = V.mul(L.pools, pool); scr.push(M.screen(total(L), e, { lift: Math.min(1, (.65 / e) ** 2) })); }
  scr.sort((a, b) => a - b); const Q = (f) => scr[Math.floor(f * (scr.length - 1))]; return `${Q(.1)}/${Q(.5)}/${Q(.9)}/${Q(1)}`;
}
console.log("same frame, m 1300: dry .78", still(1300, 2.5, .78, undefined, 0), "| wet .78", still(1300, 2.5, .78), "| wet .65", still(1300, 2.5, .65), "| fix .78", still(1300, 2.5, .78, .552), "| fix .65", still(1300, 2.5, .65, .552), "| fix+pool .65", still(1300, 2.5, .65, .552, 1, .6));
for (const hour of [1, 2.5, 4]) for (const s of [1260, 1281, 1323, 1365]) console.log(hour, s, "now .65", still(s, hour, .65), "fix .65", still(s, hour, .65, .552));
