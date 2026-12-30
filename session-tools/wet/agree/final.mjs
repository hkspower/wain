import {lap} from "../lap.mjs";import * as M from "../model.mjs";const {V}=M;const Yl=c=>Math.round(.2126*c[0]+.7152*c[1]+.0722*c[2]);
const H=[.5,2.5,4.5];const r7=w=>({rough:1-.3*w,albedo:1,env:1}),r6=w=>({rough:1-.4*w,albedo:1,env:1});
const log=console.log;
const D=lap("dry",M.now(0),H,97,6),N=lap("wet now",M.now(1),H,97,6),A=lap("wet 1-.3w",r7(1),H,97,6),B=lap("wet 1-.4w",r6(1),H,97,6),N7=lap("shower now",M.now(.7),H,97,6),A7=lap("shower 1-.3w",r7(.7),H,97,6),B7=lap("shower 1-.4w",r6(.7),H,97,6);
const cmp=(n,a,b)=>{const d=a.lu.map((x,i)=>x-b.lu[i]).sort((x,y)=>x-y);log(n,"levels p1/10/50/90/99/max",[.01,.1,.5,.9,.99,.9999].map(q=>d[d.length*q|0].toFixed(0)).join("/"),"brighter by >3 in",(100*d.filter(x=>x>3).length/d.length).toFixed(1)+"%");};
cmp("1-.3w minus now",A,N);cmp("1-.4w minus now",B,N);cmp("1-.3w minus dry",A,D);cmp("now minus dry",N,D);cmp("shower 1-.3w minus shower now",A7,N7);
for(const h of [20,22,23,5.3])for(const [k,m] of [["now",M.now(1)],["1-.3w",r7(1)]])lap(`hour ${h} ${k}`,m,[h],194,6);
const pix=2*Math.tan(40*Math.PI/180)/1080;for(const [nm,s,lt] of [["bumper toward the moon",4578,0],["bumper 5335",5335,-3.5]]){const t=M.tang(s),P=M.pose(s,-1.75,.02),e=V.add(V.add(P,t,2.2),[0,1,0],.5),w={rig:M.rig(2.5),lamps:M.lampsNear(s),pools:M.lampsNear(s,0),heads:M.heads(P,t)};for(const [k,m] of [["dry",M.now(0)],["now",M.now(1)],["1-.4w",r6(1)],["1-.3w",r7(1)]])log(nm.padEnd(24),k.padEnd(6),[5,10,20,35,60].map(d=>{const p=M.pose(s+d,lt,.02);p[1]=P[1];return Yl(M.point(p,e,{...w,T:M.tang(s+d),P0:M.pose(s+d,0,.02)},m,pix,.65,1,20).rgb);}).join(" "));}
