import { pathToFileURL } from "node:url";
const R="/home/user/wain/"; const T = await import(pathToFileURL(R+"node_modules/three/build/three.module.js").href);
const { Track, STATIONS, LANES, DRIFT_PLAZA } = await import(R+"src/game/track.ts");
const tr=new Track(); const V=T.Vector3; console.log("lap",tr.length.toFixed(1));
const world=(s,lat,y=0)=>{const p=new V(),t=new V(); tr.pose(s,lat,p,t); p.y=y; return p;};
const SH={
 night:{m:2203,cam:[-6.4,2.9,1.15],look:[3.2,-0.5,.95],fov:44},
 towers:{m:-150,cam:[-7.2,2.6,1.25],look:[9,-.6,2.6],fov:46},
 rain:{m:1300,cam:[6.6,2.7,.75],look:[-.6,0,.55],fov:40},
 city:{m:587,cam:[-6.2,-2.9,1.05],look:[4,.8,1.7],fov:48},
 coast:{m:1300,cam:[5.6,-3.4,.95],look:[-.8,.3,.6],fov:42},
 love:{m:6155,cam:[-6,2.6,1.2],look:[6,-.8,1.7],fov:46},
 station:{m:3888,cam:[-6.6,-2.6,1.4],look:[6,1.6,1.3],fov:48},
 ring:{m:5400,cam:[6.8,2.5,.95],look:[-1.2,-.6,.6],fov:42},
 dawn:{m:2203,cam:[-6.6,2.8,1.1],look:[4,-.6,1.1],fov:44},
};
const marks={
 towers:[["tower base",117,-95,0],["tower 60m",117,-95,60],["tower top 114",117,-95,114]],
 station:[["apron centre",3900,19,0],["canopy near-left",3888,14,5],["canopy far-left",3912,14,5],["canopy far",3912,24,5],["fore edge 3930",3930,17,0],["pumps lat14 s3900",3900,14,1]],
 love:[["sign",6180,9,4.2]],
 city:[["flyover?",700,0,6],["inland +40 at 640",640,25,20],["inland at 700",700,30,20],["inland at 800",800,30,20],["sea side 640",640,-30,0]],
 coast:[["sea edge behind (s1200)",1200,-55,0],["inland s1200",1200,30,10]],
 night:[["palm/sea",2260,-9,4],["inland s2280",2280,30,20]],
 rain:[["sea edge s1200",1200,-55,0],["inland s1240",1240,30,20]],
};
for (const [n,s] of Object.entries(SH)) {
  const at=s.m<0?tr.length+s.m:s.m; const c=world(at,-1.75); const f=new V(); tr.tangentAt(at,f); const right=new V(); tr.sideAt(at,right); const d=right.clone().multiplyScalar(-1);
  // +x of a body whose +z is forward: up x forward
  const chk=new V(0,1,0).cross(f); if (n==="night") console.log("car +x is left(sea):",chk.dot(d).toFixed(2));
  const pt=(q)=>c.clone().addScaledVector(f,q[0]).addScaledVector(d,q[1]).setY(q[2]);
  const cam=new T.PerspectiveCamera(s.fov,16/9,.1,6000); cam.position.copy(pt(s.cam)); cam.lookAt(pt(s.look)); cam.updateMatrixWorld(true); cam.updateProjectionMatrix();
  const pr=(p)=>{const v=p.clone().project(cam); const z=p.clone().applyMatrix4(cam.matrixWorldInverse).z; return z>0?"behind camera":`x ${(v.x*.5+.5).toFixed(2)} y ${(.5-v.y*.5).toFixed(2)}`;};
  console.log(`\n${n} at ${at.toFixed(0)}: camera lat ${(-1.75-s.cam[1]).toFixed(2)}, car centre ${pr(pt([0,0,.6]))}, nose ${pr(pt([2.3,0,.6]))} tail ${pr(pt([-2.3,0,.6]))} wheelbottom ${pr(pt([-1.9,.9,0]))} ${pr(pt([-1.9,-.9,0]))}`);
  for (const [k,ss,l,y] of marks[n]??[]) console.log("   ",k,pr(world(ss,l,y)));
}
