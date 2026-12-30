import {lap} from "../lap.mjs";import * as M from "../model.mjs";const {V}=M;const Yl=c=>Math.round(.2126*c[0]+.7152*c[1]+.0722*c[2]);
export const C={
"dry":M.now(0),"wet now":M.now(1),
"A rough .6":{rough:.6,albedo:1,env:1},
"A5 rough .5":{rough:.5,albedo:1,env:1},
"A7 rough .7":{rough:.7,albedo:1,env:1},
"F rough .6 pool .6":{rough:.6,albedo:1,env:1,pool:.6},
"C rough .6 pool .6 col .6":{rough:.6,albedo:.6,env:1,pool:.6},
"C2 rough .6 pool .75 col .75":{rough:.6,albedo:.75,env:1,pool:.75},
"E sp .35 only":{rough:.35,albedo:1,env:1,sp:.35},
"E5 sp .5 only":{rough:.35,albedo:1,env:1,sp:.5},
"B sp .35 pool .6 col .6":{rough:.35,albedo:.6,env:1,pool:.6,sp:.35},
};
const D=lap("dry",C.dry,[.5,2.5],194,8);
for(const k in C){if(k==="dry")continue;const r=lap(k,C[k],[.5,2.5],194,8);const q=r.rad.map((x,i)=>x/D.rad[i]).sort((a,b)=>a-b);console.log("     ratio to dry p10/50/90",q[q.length*.1|0].toFixed(2),q[q.length>>1].toFixed(2),q[q.length*.9|0].toFixed(2));}
const v=27.8,back=6.3+v*.02+v*(1/5.5-1/60),up=2.8+v*.007,pix=2*Math.tan(28.5*Math.PI/180)/1080;
for(const [nm,s,h] of [["toward the moon 4578",4578,2.5],["5335",5335,2.5],["3858",3858,2.5],["picture's place 1300",1300,2.5],["between lamps 1281",1281,2.5]]){console.log("\n"+nm+"  luma 8/14/22/35/60 m, lane +1.75");const t=M.tang(s),P=M.pose(s,-1.75,.02),e=V.add(V.add(P,t,-back),[0,1,0],up),w={rig:M.rig(h),lamps:M.lampsNear(s),pools:M.lampsNear(s,0),heads:M.heads(P,t)};for(const k in C)console.log("  "+k.padEnd(30),[8,14,22,35,60].map(d=>{const p=M.pose(s+d,1.75,.02);p[1]=P[1];return Yl(M.point(p,e,{...w,T:M.tang(s+d),P0:M.pose(s+d,0,.02)},C[k],pix,.65,1,30).rgb);}).join(" "));}
