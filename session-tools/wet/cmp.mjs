import {lap} from "./lap.mjs";import * as M from "./model.mjs";const {V}=M;const Yl=c=>Math.round(.2126*c[0]+.7152*c[1]+.0722*c[2]);
export const C={"dry":M.now(0),"wet now":M.now(1),
"B r.60 c.6 p.6":{rough:.6,albedo:.6,env:1,pool:.6},
"E r.35 sp.35 c.6 p.6":{rough:.35,albedo:.6,env:1,pool:.6,sp:.35},
"F r.45 sp.45 c.6 p.6":{rough:.45,albedo:.6,env:1,pool:.6,sp:.45},
"G r.60 sp.6 c.6 p.6":{rough:.6,albedo:.6,env:1,pool:.6,sp:.6},
"H r.35 sp.35 c1 p1":{rough:.35,albedo:1,env:1,sp:.35},
"I r.60 only":{rough:.6,albedo:1,env:1}};
for(const k in C)lap(k,C[k],[.5,2.5],194,8);
// the picture, with each
const s=1300,T=M.tang(s),P=M.pose(s,-1.75,.02),rgt=V.norm(V.cross(T,[0,1,0])),X=V.mul(rgt,-1),at=q=>V.add(V.add(V.add(P,T,q[0]),X,q[1]),[0,1,0],q[2]),eye=at([6.6,2.7,.75]),f=V.norm(V.sub(at([-.6,0,.55]),eye)),r=V.norm(V.cross(f,[0,1,0])),u=V.cross(r,f),tf=Math.tan(20*Math.PI/180);
const sc={rig:M.rig(2.5),T,P0:M.pose(s,0,.02),lamps:M.lampsNear(s),pools:M.lampsNear(s,0),heads:M.heads(P,T)};
console.log("\nthe picture: leftNear left centreNear rightNear rightMid far farther");for(const k in C)console.log("  "+k.padEnd(24),[[.13,.85],[.13,.63],[.52,.85],[.86,.8],[.87,.59],[.73,.52],[.7,.478]].map(([x,y])=>{const d=V.norm(V.add(V.add(f,r,(2*x-1)*tf*16/9),u,(1-2*y)*tf)),p=V.add(eye,d,(eye[1]-P[1])/-d[1]);return String(Yl(M.point(p,eye,sc,C[k],2*tf/540,.78,.694,40).rgb)).padStart(4);}).join(""));
// toward the moon, chase
const v=27.8,back=6.3+v*.02+v*(1/5.5-1/60),up=2.8+v*.007,pix=2*Math.tan(28.5*Math.PI/180)/1080,hb=4578;{const t=M.tang(hb),Q=M.pose(hb,-1.75,.02),e2=V.add(V.add(Q,t,-back),[0,1,0],up),w={rig:M.rig(2.5),lamps:M.lampsNear(hb),pools:M.lampsNear(hb,0),heads:M.heads(Q,t)};
console.log("\ntoward the moon, chase, s 4578, 4 8 14 22 35 60 m ahead, luma by lane line 1.75 / keyS");for(const k in C)console.log("  "+k.padEnd(24),[4,8,14,22,35,60].map(d=>{const p=M.pose(hb+d,1.75,.02);p[1]=Q[1];const o=M.point(p,e2,{...w,T:M.tang(hb+d),P0:M.pose(hb+d,0,.02)},C[k],pix,.65,1,30);return Yl(o.rgb)+"/"+o.terms.keyS.toFixed(2);}).join("  "));}
