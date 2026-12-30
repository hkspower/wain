import * as M from "../model.mjs";const {V}=M;const Yl=c=>.2126*c[0]+.7152*c[1]+.0722*c[2];
export function pic(name,{s=1300,cam=[6.6,2.7,.75],look=[-.6,0,.55],fov=40,hour=2.5,e=.78,m}){
const T=M.tang(s),P=M.pose(s,-1.75,.02),rgt=V.norm(V.cross(T,[0,1,0])),X=V.mul(rgt,-1),at=q=>V.add(V.add(V.add(P,T,q[0]),X,q[1]),[0,1,0],q[2]),eye=at(cam),lk=at(look),f=V.norm(V.sub(lk,eye)),r=V.norm(V.cross(f,[0,1,0])),u=V.cross(r,f),tf=Math.tan(fov/2*Math.PI/180);
const rig=M.rig(hour),sc={rig,T,P0:M.pose(s,0,.02),lamps:M.lampsNear(s),pools:M.lampsNear(s,0),heads:M.heads(P,T)};const L=[],R=[];const lift=Math.min(1,(.65/e)**2);
for(let j=0;j<8;j++)for(let i=0;i<14;i++){const x=(i+.5)/14,y=.52+(j+.5)*.06;if(x>.27&&x<.66&&y<.67)continue;const d=V.norm(V.add(V.add(f,r,(2*x-1)*tf*16/9),u,(1-2*y)*tf));if(d[1]>-.004)continue;const t=(eye[1]-P[1])/-d[1],p=V.add(eye,d,t);if(Math.abs(V.dot(V.sub(p,P),rgt)-1.75)>7.3||t>90)continue;const o=M.point(p,eye,sc,m,2*tf/540,e,lift,10);L.push(Yl(o.rgb));}
L.sort((a,b)=>a-b);const q=z=>Math.round(L[Math.min(L.length-1,L.length*z|0)]);const vk=V.dot(V.norm([f[0],0,f[2]]),V.norm([rig.key.d[0],0,rig.key.d[2]]));
console.log(name.padEnd(46),"moon in view dir",vk.toFixed(2),`p10/50/90/max ${q(.1)}/${q(.5)}/${q(.9)}/${q(1)}`,"n",L.length);}
const now=M.now(1),dry=M.now(0),A={rough:.7,albedo:1,env:1},A6={rough:.6,albedo:1,env:1},B={rough:.35,albedo:.6,env:1,sp:.35,pool:.6},Ap={rough:.7,albedo:1,env:1,pool:.7};
for(const e of [.78,.65,.5])for(const [k,m] of [["dry",dry],["now",now],["rough .6",A6],["rough .7",A],["rough .7 pool .7",Ap],["B full",B]])pic(`1300 e${e} ${k}`,{e,m});
for(const e of [.65])for(const [k,m] of [["dry",dry],["now",now],["rough .6",A6],["rough .7",A],["rough .7 pool .7",Ap]]){pic(`1281 e${e} ${k}`,{s:1281,e,m});pic(`1300 other side of car e${e} ${k}`,{e,m,cam:[6.6,-2.7,.75]});pic(`1281 other side e${e} ${k}`,{s:1281,e,m,cam:[6.6,-2.7,.75]});pic(`1281 from behind e${e} ${k}`,{s:1281,e,m,cam:[-6.6,2.7,1.1]});}
