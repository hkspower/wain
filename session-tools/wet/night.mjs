// Second check, DRY: night.png. s 2203, lat -1.75, eye -6.4, 2.9, 1.15; look 3.2,-.5,.95; fov 44
import * as M from "./model.mjs";const {V}=M;
const s=2203,lat=-1.75,T=M.tang(s),P=M.pose(s,lat,.02),rgt=V.norm(V.cross(T,[0,1,0])),X=V.mul(rgt,-1);const at=q=>V.add(V.add(V.add(P,T,q[0]),X,q[1]),[0,1,0],q[2]);
const eye=at([-6.4,2.9,1.15]),f=V.norm(V.sub(at([3.2,-.5,.95]),eye)),r=V.norm(V.cross(f,[0,1,0])),u=V.cross(r,f),tf=Math.tan(22*Math.PI/180);
const sc={rig:M.rig(2.5),T,P0:M.pose(s,0,.02),lamps:M.lampsNear(s),pools:M.lampsNear(s,0),heads:M.heads(P,T)};
for(const [k,x,y] of [["near",.22,.91],["mid",.2,.685],["pool",.25,.54],["far",.27,.4925]]){const d=V.norm(V.add(V.add(f,r,(2*x-1)*tf*16/9),u,(1-2*y)*tf)),t=(eye[1]-P[1])/-d[1],p=V.add(eye,d,t),o=M.point(p,eye,sc,M.now(0),2*tf/540,.78,(.65/.78)**2);console.log(k.padEnd(6),"d",o.d.toFixed(1),"rad",o.rad.toFixed(3),"screen",o.rgb.join()," ",M.fmt(o.terms));}
