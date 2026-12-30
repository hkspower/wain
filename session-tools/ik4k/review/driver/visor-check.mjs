import * as THREE from '/home/user/wain/node_modules/three/build/three.module.js';
const centroid = (geo, m) => { const p = geo.attributes.position; const c = new THREE.Vector3(); const v = new THREE.Vector3(); for (let i=0;i<p.count;i++){ v.fromBufferAttribute(p,i).applyMatrix4(m); c.add(v);} return c.multiplyScalar(1/p.count); };
// procedural visor as in characters.ts
const proc = new THREE.Mesh(new THREE.SphereGeometry(0.139, 14, 10, Math.PI * 0.32, Math.PI * 0.36, Math.PI * 0.34, Math.PI * 0.3));
proc.rotation.y = -Math.PI/2; proc.updateMatrix();
console.log('procedural visor centroid in crown frame', centroid(proc.geometry, proc.matrix).toArray().map(v=>+v.toFixed(3)));
// authored visor: glTF bounds centre (0, -0.0165, -0.105) -> same mesh rotation
const c = new THREE.Vector3(0, (-0.0627+0.0297)/2, (-0.143-0.0681)/2).applyMatrix4(proc.matrix);
console.log('authored visor bounds centre in crown frame', c.toArray().map(v=>+v.toFixed(3)));
// torus: procedural plane
const t = new THREE.TorusGeometry(0.16, 0.018, 8, 24); t.computeBoundingBox();
console.log('procedural rim bbox', t.boundingBox.min.toArray().map(v=>+v.toFixed(3)), t.boundingBox.max.toArray().map(v=>+v.toFixed(3)));
// rim normal of authored (local Y) after wheel joint: rotation.x = rake -0.42, rotation.z = -2.04 (Euler XYZ)
const w = new THREE.Object3D(); w.rotation.set(-0.42, 0, -2.04); w.updateMatrix();
const n = new THREE.Vector3(0,1,0).transformDirection(w.matrix);
console.log('authored rim axis (joint local Y) in rig frame at handWheel -2.04:', n.toArray().map(v=>+v.toFixed(3)), ' procedural axis (local Z):', new THREE.Vector3(0,0,1).transformDirection(w.matrix).toArray().map(v=>+v.toFixed(3)));
// grips
const R=0.16, rot=-2.04, carry=Math.max(-1.05,Math.min(1.05,rot)), slide=carry-rot;
for (const [name,g] of [['side -1 (gripLeft)',Math.PI*0.72],['side +1 (gripRight)',Math.PI*0.28]]) {
  const local = new THREE.Vector3(Math.cos(g+slide)*R, Math.sin(g+slide)*R, 0);
  // distance to authored rim circle (radius R in local XZ plane)
  const inPlane = Math.hypot(local.x, local.z); const d = Math.hypot(inPlane - R, local.y);
  const rig = local.clone().applyMatrix4(w.matrix).add(new THREE.Vector3(0,0.44,0.24));
  console.log(name, 'local', local.toArray().map(v=>+v.toFixed(3)), 'rig-frame', rig.toArray().map(v=>+v.toFixed(3)), 'distance to authored rim centreline', d.toFixed(3), 'm; to procedural rim', Math.abs(Math.hypot(local.x,local.y)-R).toFixed(3));
}
