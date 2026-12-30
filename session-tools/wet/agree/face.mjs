import * as M from "../model.mjs";const {V}=M;import {track,rig} from "../lights/road.mjs";import * as THREE from "/home/user/wain/node_modules/three/build/three.module.js";
const p=new THREE.Vector3();
for(const s of [1300,3436,3858,4578,5335,7056]){const t=M.tang(s),k=M.rig(2.5).key.d,k2=rig(2.5).key;track.tangentAt(s,p);const f=[p.x,0,p.z];const h=V.norm([k[0],0,k[2]]),h2=V.norm([k2[0],0,k2[2]]);const side=V.cross(t,[0,1,0]);console.log(s,"face M1",V.dot(t,h).toFixed(3),"side(right+)",V.dot(side,h).toFixed(3),"M2",V.dot(f,h2).toFixed(3));}
