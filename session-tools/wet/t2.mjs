import * as THREE from "/home/user/wain/node_modules/three/build/three.module.js";
import * as M from "./model.mjs"; import { shade, total, track, rig } from "./road.mjs";
const { V } = M, a3 = (v) => [v.x, v.y, v.z], p = new THREE.Vector3(), q = new THREE.Vector3();
// the still's camera
const s = 1300, lat = -1.75, car = a3(track.pose(s, lat, p, q)), fw = a3(track.tangentAt(s, p)), rt = a3(track.sideAt(s, p));
const R = rig(2.5); console.log("tangent", fw.map((v) => v.toFixed(2)), "side", rt.map((v) => v.toFixed(2)), "moon", R.key.map((v) => v.toFixed(2)), "moon.fw", V.dot(R.key, fw).toFixed(2), "moon.right", V.dot(R.key, rt).toFixed(2));
export function cast(cam, look, fov, W, H, x, y) {
  const c = new THREE.PerspectiveCamera(fov, W / H, 0.1, 1000); c.position.set(...cam); c.lookAt(...look); c.updateMatrixWorld(true); c.updateProjectionMatrix();
  const v = new THREE.Vector3((x / W) * 2 - 1, 1 - (y / H) * 2, 0.5).unproject(c); const d = V.norm(V.sub(a3(v), cam)); if (d[1] >= 0) return null; const t = -cam[1] / d[1]; return V.add(cam, V.mul(d, t));
}
const at = (q, X) => { const o = V.add(V.add(car, V.mul(fw, q[0])), V.mul(X, q[1])); o[1] = q[2]; return o; };
for (const sgn of [1, -1]) { // the car's +x is either side of travel; the picture decides
  const X = V.mul(rt, sgn), cam = at([6.6, 2.7, 0.75], X), look = at([-0.6, 0, 0.55], X);
  console.log("car +x =", sgn > 0 ? "right" : "left");
  for (const [x, y, meas] of [[860, 360, 171], [800, 330, 169], [700, 320, 167], [700, 400, 168], [700, 500, 159], [900, 520, 144], [480, 500, 169], [300, 450, 168], [100, 320, 216], [60, 500, 223]]) {
    const P = cast(cam, look, 40, 960, 540, x, y); if (!P) { console.log(x, y, "sky"); continue; }
    const rel = V.sub(P, car), o = shade({ P, cam, wet: 1, hour: 2.5, carS: s, carLat: lat }), T = total(o);
    console.log(x, y, `ahead ${V.dot(rel, fw).toFixed(1)} right ${V.dot(rel, rt).toFixed(1)}`, "Y", M.luma(T).toFixed(3), "screen", M.screen(T, 0.78, { lift: (0.65 / 0.78) ** 2 }), "measured", meas, Object.entries(o).filter(([, c]) => M.luma(c) > 0.003).map(([k, c]) => `${k} ${M.luma(c).toFixed(3)}`).join("  "));
  }
}
