import * as M from "./model.mjs";const {V}=M;
// The picture: s 1300, lat -1.75, eye 6.6 ahead, across 2.7 (car +x is the driver's LEFT when z is forward), 0.75 up; look -0.6, 0, 0.55; fov 40; 960x540; e 0.78
const s=1300,lat=-1.75,T=M.tang(s),P=M.pose(s,lat,.02),rgt=V.norm(V.cross(T,[0,1,0])),plusX=V.mul(rgt,-1);
const at=q=>V.add(V.add(V.add(P,T,q[0]),plusX,q[1]),[0,1,0],q[2]);
const eye=at([6.6,2.7,.75]),look=at([-.6,0,.55]),f=V.norm(V.sub(look,eye)),r=V.norm(V.cross(f,[0,1,0])),u=V.cross(r,f),tf=Math.tan(20*Math.PI/180);
const rig=M.rig(2.5);console.log("sunAlt",rig.sunAlt.toFixed(2),"tangent",T.map(v=>v.toFixed(2)).join(),"key dir",rig.key.d.map(v=>v.toFixed(2)).join(),"view",f.map(v=>v.toFixed(2)).join(),"view.key(h)",V.dot(V.norm([f[0],0,f[2]]),V.norm([rig.key.d[0],0,rig.key.d[2]])).toFixed(2));
const sc={rig,T,P0:M.pose(s,0,.02),lamps:M.lampsNear(s),pools:M.lampsNear(s,0),heads:M.heads(P,T)};
for(const w of [1,0]){console.log("--- wetness",w);
for(const [k,x,y] of [["leftNear",.13,.85],["left",.13,.63],["centreNear",.52,.85],["rightNear",.86,.8],["rightMid",.87,.59],["far",.73,.52],["farther",.7,.478]]){
 const d=V.norm(V.add(V.add(f,r,(2*x-1)*tf*16/9),u,(1-2*y)*tf)),t=(eye[1]-.02-P[1]+.02)/-d[1],p=V.add(eye,d,t);
 const o=M.point(p,eye,sc,M.now(w),2*tf/540,.78,(.65/.78)**2);console.log(k.padEnd(11),"d",o.d.toFixed(1).padStart(5),"graze",o.graze.toFixed(1).padStart(4),"rad",o.rad.toFixed(3),"screen",o.rgb.join(),`(${o.p10}-${o.p90})`," ",M.fmt(o.terms));}}
