import * as THREE from '/home/user/wain/node_modules/three/build/three.module.js';
const W=3840,H=2160;
function proj(s){
  const cam = new THREE.PerspectiveCamera(30, W/H, 0.1, 100);
  cam.position.set(3.6, 0.62, 0.3); cam.lookAt(0, 0.58, 0.05); cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
  const P = (v) => { const p = v.clone().multiplyScalar(s).project(cam); return [Math.round((p.x+1)/2*W), Math.round((1-p.y)/2*H)]; };
  const w = new THREE.Object3D(); w.position.set(0,0.44,0.24); w.rotation.set(-0.42, 0, -2.04); w.updateMatrix();
  const out = {};
  out.wheelHub = P(new THREE.Vector3(0,0.44,0.24));
  out.handFar_top = P(new THREE.Vector3(0.056,0.577,0.179));
  out.handNear = P(new THREE.Vector3(0.158,0.415,0.251));
  out.headJoint = P(new THREE.Vector3(0,0.52,0.02));
  const hoop=[], rim=[];
  for (let i=0;i<12;i++){ const a=i/12*Math.PI*2;
    hoop.push(P(new THREE.Vector3(Math.cos(a)*0.16,0,Math.sin(a)*0.16).applyMatrix4(w.matrix)));
    rim.push(P(new THREE.Vector3(Math.cos(a)*0.16,Math.sin(a)*0.16,0).applyMatrix4(w.matrix))); }
  out.authoredHoop = hoop; out.proceduralRim = rim;
  return out;
}
for (const s of [0.88, 0.93, 0.98]) { console.log('scale', s); const o = proj(s); for (const k in o) console.log('  ', k, JSON.stringify(o[k])); }
