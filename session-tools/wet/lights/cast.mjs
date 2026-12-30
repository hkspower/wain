import * as THREE from "/home/user/wain/node_modules/three/build/three.module.js"; import { V } from "./model.mjs";
export function cast(cam, look, fov, W, H, x, y) {
  const c = new THREE.PerspectiveCamera(fov, W / H, 0.1, 1000); c.position.set(...cam); c.lookAt(...look); c.updateMatrixWorld(true); c.updateProjectionMatrix();
  const v = new THREE.Vector3((x / W) * 2 - 1, 1 - (y / H) * 2, 0.5).unproject(c); const d = V.norm(V.sub([v.x, v.y, v.z], cam)); if (d[1] >= 0) return null; return V.add(cam, V.mul(d, -cam[1] / d[1]));
}
