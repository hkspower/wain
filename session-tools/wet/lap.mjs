// The player's view: chase camera, 100 km/h, meter at its 0.65 floor, full lift. Every 97 m of the lap, three race hours.
import * as M from "./model.mjs";const {V}=M;
const v=27.8,back=6.3+v*.02+v*(1/5.5-1/60),up=2.8+v*.007,L=M.track.length,pix=2*Math.tan(28.5*Math.PI/180)/1080,q=(a,p)=>a.slice().sort((x,y)=>x-y)[Math.min(a.length-1,a.length*p|0)];
export const DIST=[4,8,14,22,35,60],LAT=[-5.25,-1.75,1.75,5.25];
export function lap(name,mat,hours=[.5,2.5,4.5],step=97,n=12){const lu=[],rad=[],T={},hot=[];let far=[];
 for(const h of hours){const rig=M.rig(h);for(let s=0;s<L;s+=step){const t=M.tang(s),P=M.pose(s,-1.75,.02),eye=V.add(V.add(P,t,-back),[0,1,0],up),lamps=M.lampsNear(s),pools=M.lampsNear(s,0),heads=M.heads(P,t);
  for(const d of DIST)for(const lt of LAT){const p=M.pose(s+d,lt,.02),tt=M.tang(s+d),sc={rig,T:tt,P0:M.pose(s+d,0,.02),lamps,pools,heads};p[1]=P[1];const o=M.point(p,eye,sc,mat,pix,.65,1,n);const y=.2126*o.rgb[0]+.7152*o.rgb[1]+.0722*o.rgb[2];lu.push(y);rad.push(o.rad);for(const k in o.terms)T[k]=(T[k]??0)+o.terms[k];if(y>200)hot.push([h,s,d,lt]);}}}
 const m=lu.length;console.log(name.padEnd(34),"luma p10",q(lu,.1)|0,"p50",q(lu,.5)|0,"p90",q(lu,.9)|0,"p99",q(lu,.99)|0,"| >160",(100*lu.filter(x=>x>160).length/m).toFixed(1)+"%",">200",(100*lu.filter(x=>x>200).length/m).toFixed(1)+"%","| mean rad",(rad.reduce((a,b)=>a+b)/m).toFixed(3),"|",M.fmt(Object.fromEntries(Object.entries(T).map(([k,x])=>[k,x/m]))));return{lu,rad,hot};}
if(process.argv[1].endsWith("lap.mjs")){for(const w of [0,.7,1])lap("as shipped, wetness "+w,M.now(w));for(const h of [.5,2.5,4.5,5.5])lap("wet 1, hour "+h,M.now(1),[h]);for(const h of [.5,2.5,4.5])lap("dry, hour "+h,M.now(0),[h]);}
