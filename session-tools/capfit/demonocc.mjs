import * as THREE from "three";
import { pathToFileURL } from "node:url";
const root = process.cwd();
await import(pathToFileURL(`${root}/tests/lib/dom-stub.mjs`).href);
const { createCar } = await import(pathToFileURL(`${root}/src/game/cars.ts`).href);
const { wearLoft } = await import(pathToFileURL(`${root}/tests/lib/loft.mjs`).href);
const opts = JSON.parse(process.argv[2]);
const style = opts.style;
for (const worn of [false, true]) {
  const g = createCar(opts);
  if (worn) await wearLoft(g, style);
  g.scale.set(1, 1, 1); g.updateMatrixWorld(true);
  const solids = [];
  g.traverse((m) => { if (!m.isMesh || !m.visible || m.userData.decal || m.userData.noShadow) return; const c = new THREE.Mesh(m.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })); c.matrixWorld.copy(m.matrixWorld); c.userData.tag = m.userData.flank ?? m.userData.shell ?? m.name ?? "?"; solids.push(c); });
  const marks = []; g.traverse((o) => { if (o.isMesh && String(o.userData.decal ?? "").startsWith(opts.livery === "demon" ? "demon-flank" : "x")) marks.push(o); });
  const hits = new Map(); let total = 0;
  const ray = new THREE.Raycaster();
  for (const o of marks) {
    const pa = o.geometry.getAttribute("position"), idx = o.geometry.getIndex();
    const tris = idx ? idx.count / 3 : pa.count / 3;
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), n = new THREE.Vector3(), p = new THREE.Vector3();
    for (let t = 0; t < tris; t++) {
      const ii = [0, 1, 2].map((k) => (idx ? idx.getX(t * 3 + k) : t * 3 + k));
      A.fromBufferAttribute(pa, ii[0]).applyMatrix4(o.matrixWorld); B.fromBufferAttribute(pa, ii[1]).applyMatrix4(o.matrixWorld); C.fromBufferAttribute(pa, ii[2]).applyMatrix4(o.matrixWorld);
      n.copy(B).sub(A).cross(C.clone().sub(A)).normalize();
      p.copy(A).add(B).add(C).divideScalar(3).addScaledVector(n, 0.002);
      ray.set(p, n); ray.far = 3; total++;
      const h = ray.intersectObjects(solids, false)[0];
      if (h) hits.set(h.object.userData.tag, (hits.get(h.object.userData.tag) ?? 0) + 1);
    }
  }
  console.log(`${worn ? "loft    " : "stand-in"} ${total} mark triangles; first hit along the normal: ${JSON.stringify(Object.fromEntries(hits))}`);
}
