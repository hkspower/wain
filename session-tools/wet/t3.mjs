import * as THREE from "/home/user/wain/node_modules/three/build/three.module.js";
import * as M from "./model.mjs"; import { shade, total, track, rig } from "./road.mjs";
const { V } = M, a3 = (v) => [v.x, v.y, v.z], p = new THREE.Vector3(), q = new THREE.Vector3();
export function cast(cam, look, fov, W, H, x, y) {
  const c = new THREE.PerspectiveCamera(fov, W / H, 0.1, 1000); c.position.set(...cam); c.lookAt(...look); c.updateMatrixWorld(true); c.updateProjectionMatrix();
  const v = new THREE.Vector3((x / W) * 2 - 1, 1 - (y / H) * 2, 0.5).unproject(c); const d = V.norm(V.sub(a3(v), cam)); if (d[1] >= 0) return null; return V.add(cam, V.mul(d, -cam[1] / d[1]));
}
const s = 1300, car = a3(track.pose(s, 0, p, q)), fw = a3(track.tangentAt(s, p)), rt = a3(track.sideAt(s, p));
const cam = V.add(V.add(car, V.mul(fw, -6.3)), [0, 2.8, 0]), look = V.add(V.add(car, V.mul(fw, 14)), [0, 1.4, 0]);
const pts = [[480,640,146,163],[560,560,125,149],[700,520,92,120],[720,470,62,88],[850,470,73,88],[1000,520,57,67],[960,560,73,77],[1040,640,77,77],[1100,700,77,79],[1200,800,74,92],[1300,860,71,91],[1400,800,62,96],[500,760,133,156],[380,680,150,157],[300,640,148,153],[1300,700,59,90]];
for (const wet of [0, 1]) { console.log(wet ? "WET" : "DRY"); for (const [x, y, dry, w] of pts) {
  const P = cast(cam, look, 52, 1600, 900, x, y), rel = V.sub(P, car), o = shade({ P, cam, wet, hour: 2.5, carS: s, carLat: 0 }), T = total(o);
  console.log(`${x},${y} ahead ${V.dot(rel, fw).toFixed(1)} right ${V.dot(rel, rt).toFixed(1)} Y ${M.luma(T).toFixed(3)} at .55/.65: ${M.screen(T, 0.55)}/${M.screen(T, 0.65)} measured ${wet ? w : dry} |`, Object.entries(o).filter(([, c]) => M.luma(c) > 0.002).map(([k, c]) => `${k} ${M.luma(c).toFixed(3)}`).join("  "));
} }
