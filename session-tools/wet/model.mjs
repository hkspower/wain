// The road material, shaded on the CPU the way three r184 shades it (GGX + multiscatter + DFG table +
// GGX-prefiltered env), with the game's own asphalt maps, light rig, lamps, cookie, pools and grade.
import { readFileSync } from "node:fs";
const S=1024;
class Grad{constructor(x0,y0,x1,y1){this.x0=x0;this.x1=x1;this.st=[];}addColorStop(t,c){this.st.push([t,c.match(/[\d.]+/g).map(Number)]);}
 at(t){const s=this.st;t=Math.min(1,Math.max(0,t));for(let i=1;i<s.length;i++)if(t<=s[i][0]){const k=(t-s[i-1][0])/(s[i][0]-s[i-1][0]);return s[i][1].map((v,j)=>s[i-1][1][j]+(v-s[i-1][1][j])*k);}return s[s.length-1][1];}}
const canvases=[];
globalThis.Path2D=class{moveTo(){}lineTo(){}closePath(){}};
globalThis.document={createElement:()=>{const cv={width:0,height:0,data:null};canvases.push(cv);const ctx={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4),width:w,height:h}),
 getImageData:(x,y,w,h)=>({data:cv.data?cv.data.slice():new Uint8ClampedArray(w*h*4)}),putImageData(i){cv.data=i.data.slice();},
 createLinearGradient:(a,b,c,d)=>new Grad(a,b,c,d),createRadialGradient:()=>({addColorStop(){}}),
 fillRect(x,y,w,h){const g=this.fillStyle;if(!(g instanceof Grad)||!cv.data)return;for(let X=Math.max(0,Math.ceil(x));X<Math.min(S,x+w);X++){const c=g.at((X-g.x0)/(g.x1-g.x0)),a=c[3];for(let Y=0;Y<S;Y++){const o=(Y*S+X)*4;for(let i=0;i<3;i++)cv.data[o+i]=cv.data[o+i]*(1-a)+c[i]*a;}}},
 stroke(){},fill(){},beginPath(){},moveTo(){},lineTo(){}};cv.getContext=()=>ctx;return cv;}};
globalThis.window??={};globalThis.self??=globalThis;
const R="/home/user/wain/src/game/";
const {asphaltSurface}=await import(R+"world.ts");
const {Track}=await import(R+"track.ts");
export const {LOW_BEAM,cookieValue}=await import(R+"lowbeam.ts");
export const THREE=await import("/home/user/wain/node_modules/three/build/three.module.js");
const surf=asphaltSurface();
const cd=surf.map.image.data, rd=surf.roughnessMap.image.data, nd=surf.normalMap.image.data;
export const lin=v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;};
const LIN=Array.from({length:256},(_,i)=>lin(i));
{let m=[0,0,0],r=0;for(let i=0;i<S*S;i++){for(let k=0;k<3;k++)m[k]+=LIN[cd[i*4+k]];r+=rd[i*4+1]/255;}
 console.log("asphalt mean linear albedo",m.map(v=>+(v/S/S).toFixed(4)),"mean roughness",(r/S/S).toFixed(3));
 const L=[];for(let i=0;i<S*S;i+=7)L.push(rd[i*4+1]/255);L.sort((a,b)=>a-b);console.log("roughness p1,p10,p50,p90",[.01,.1,.5,.9].map(q=>L[L.length*q|0].toFixed(3)).join(" "));}
// --- maths
export const V={add:(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k],sub:(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot:(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],len:a=>Math.hypot(...a),norm:a=>{const l=Math.hypot(...a)||1;return[a[0]/l,a[1]/l,a[2]/l];},cross:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],mul:(a,k)=>[a[0]*k,a[1]*k,a[2]*k],mix:(a,b,t)=>[0,1,2].map(i=>a[i]+(b[i]-a[i])*t)};
const sat=x=>Math.min(1,Math.max(0,x)), ss=(a,b,x)=>{const t=sat((x-a)/(b-a));return t*t*(3-2*t);};
// --- DFG table
const src=readFileSync("/home/user/wain/node_modules/three/src/renderers/shaders/DFGLUTData.js","utf8");
const hx=src.match(/0x[0-9a-f]{4}/g).map(h=>THREE.DataUtils.fromHalfFloat(parseInt(h,16)));
export function dfg(r,nv){const X=sat(r)*16-.5,Y=sat(nv)*16-.5,f=(x,y,c)=>hx[(Math.min(15,Math.max(0,y))*16+Math.min(15,Math.max(0,x)))*2+c],x0=Math.floor(X),y0=Math.floor(Y),fx=X-x0,fy=Y-y0;return[0,1].map(c=>(f(x0,y0,c)*(1-fx)+f(x0+1,y0,c)*fx)*(1-fy)+(f(x0,y0+1,c)*(1-fx)+f(x0+1,y0+1,c)*fx)*fy);}
// --- the baked night (env.ts): dome, lamps, moon. The towers stand outside the dome's 60 m, so they are behind it.
const hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
export const DOME=[[0,"#0b0d14"],[.42,"#161a24"],[.5,"#bfbbad"],[.56,"#2e2d2a"],[.72,"#0b0c10"],[1,"#050506"]].map(([t,h])=>[t,hex(h)]);
const discs=[];for(let i=0;i<8;i++){const a=i/8*Math.PI*2,p=[Math.cos(a)*34,11+(i%3)*3,Math.sin(a)*34],l=V.len(p);discs.push([V.mul(p,1/l),Math.cos(Math.asin(1.6/l)),[11.5,12,13.2]]);}
{const p=[-34,38,-14],l=V.len(p);discs.push([V.mul(p,1/l),Math.cos(Math.asin(3.4/l)),[9.5,10,12]]);}
export const opt={band:1,lamps:1};
export function env(d){for(const [c,k,L] of discs)if(V.dot(c,d)>k)return V.mul(L,opt.lamps);
 const t=Math.acos(Math.min(1,Math.max(-1,d[1])))/Math.PI;for(let i=1;i<DOME.length;i++)if(t<=DOME[i][0]){const k=(t-DOME[i-1][0])/(DOME[i][0]-DOME[i-1][0]);return[0,1,2].map(j=>lin(DOME[i-1][1][j]+(DOME[i][1][j]-DOME[i-1][1][j])*k)*opt.band);}return[0,0,0];}
const N=1024,H=[];for(let i=0;i<N;i++){let b=i,v=0,f=.5;while(b){v+=f*(b&1);b>>=1;f/=2;}H.push([i/N,v]);}
const basis=n=>{const u=Math.abs(n[1])<.99?[0,1,0]:[1,0,0],t=V.norm(V.cross(u,n));return[t,V.cross(n,t)];};
const cache=new Map();
export function pre(dir,r){ // GGX prefilter with N=V=R, weight NdotL (PMREMGenerator). Cached on a 0.5 deg / 0.01 grid.
 const el=Math.round(Math.asin(dir[1])*360/Math.PI)/2,az=Math.round(Math.atan2(dir[2],dir[0])*180/Math.PI/2)*2,rq=Math.round(r*100)/100,key=el+","+az+","+rq+","+opt.band+","+opt.lamps;
 let c=cache.get(key);if(c)return c;const e=el*Math.PI/180,A=az*Math.PI/180,n=[Math.cos(e)*Math.cos(A),Math.sin(e),Math.cos(e)*Math.sin(A)],[t,b]=basis(n),a=rq*rq;let s=[0,0,0],w=0;
 for(const[u,v]of H){const ct=Math.sqrt((1-v)/(1+(a*a-1)*v)),st=Math.sqrt(1-ct*ct),p=2*Math.PI*u,h=V.add(V.add(V.mul(t,st*Math.cos(p)),b,st*Math.sin(p)),n,ct),l=V.sub(V.mul(h,2*ct),n),nl=V.dot(n,l);if(nl<=0)continue;const q=env(l);s=V.add(s,q,nl);w+=nl;}
 c=V.mul(s,1/w);cache.set(key,c);return c;}
// --- the rig at an hour (setTimeOfDay, night weight 1)
const NL=c=>{const y=.2126*c[0]+.7152*c[1]+.0722*c[2];return c.map(v=>y+(v-y)*.5);};
export function rig(h){const sa=Math.sin((h-6)/24*2*Math.PI),az=(h-6)/24*2*Math.PI,k=[Math.cos(az)*520,520*Math.tan(26*Math.PI/180),Math.sin(az)*520*(sa>=0?1:-1)];
 const f=[-k[0]*.62,Math.min(k[1]*.9,Math.max(120,k[1]*.42)),-k[2]*.62];
 return{sunAlt:sa,key:{d:V.norm(k),c:V.mul(NL([.75,.82,1]),1.15)},fill:{d:V.norm(f),c:V.mul(NL([.43,.5615,.7]),1.15*.3)},hs:V.mul(NL([.195,.22,.27]),.55),hg:V.mul([.058,.056,.052],.55)};}
// --- surface sampling: average of the maps over the pixel's footprint
export function footprint(u,v,across,along,vAxis){ // u,v in texels; across/along in texels
 const w=Math.max(across,along/16,.7),nA=Math.max(1,Math.min(16,Math.round(along/w))),nB=Math.max(1,Math.min(6,Math.round(w)));let c=[0,0,0],r=0,n=[0,0,0],k=0;
 for(let i=0;i<nA;i++)for(let j=0;j<nB;j++)for(let q=0;q<nB;q++){const X=((u+(j+.5)*w/nB-w/2)%S+S)%S|0,Y=((v+(i+.5)*along/nA-along/2+(q+.5)*w/nB-w/2)%S+S)%S|0,o=(Y*S+X)*4;for(let z=0;z<3;z++){c[z]+=LIN[cd[o+z]];n[z]+=nd[o+z]/255*2-1;}r+=rd[o+1]/255;k++;}
 return{c:V.mul(c,1/k),r:r/k,n:V.mul(n,1/k)};}
const F=(f0,vh)=>f0+(1-f0)*2**((-5.55473*vh-6.98316)*vh);
function spec(L,Vd,n,rough){const a=rough*rough,h=V.norm(V.add(L,Vd)),nl=sat(V.dot(n,L)),nv=sat(V.dot(n,Vd)),nh=sat(V.dot(n,h)),vh=sat(V.dot(Vd,h)),a2=a*a,g=.5/Math.max(nl*Math.sqrt(a2+(1-a2)*nv*nv)+nv*Math.sqrt(a2+(1-a2)*nl*nl),1e-6),den=nh*nh*(a2-1)+1,D=a2/(Math.PI*den*den),f0=.04;
 const dv=dfg(rough,nv),dl=dfg(rough,nl),fv=f0*dv[0]+dv[1],fl=f0*dl[0]+dl[1],ev=1-dv[0]-dv[1],el=1-dl[0]-dl[1],fa=f0+(1-f0)*.047619,ms=fv*fl*fa/(1-ev*el*fa+1e-6)*ev*el;return F(f0,vh)*g*D+ms;}
// --- lamps (pickLamps): the four nearest, 290 cd, decay 2, 40 m, 1.13 rad, penumbra .5
export const track=new Track();
export const pose=(s,lat,y=0)=>{const p=new THREE.Vector3(),t=new THREE.Vector3();track.pose(s,lat,p,t);return[p.x,p.y+y,p.z];};
export const tang=s=>{const t=new THREE.Vector3();track.tangentAt(s,t);return[t.x,t.y,t.z];};
export function lampsNear(s0,n=4){const o=[],c=Math.round(s0/42);for(let i=c-6;i<=c+6;i++){const sg=((i%2)+2)%2===0?1:-1;o.push({i,s:i*42,sg,p:pose(i*42,sg*5.8,12),pool:pose(i*42,sg*4.6,.045)});}const q=pose(s0,0);o.forEach(l=>l.d=Math.hypot(l.p[0]-q[0],l.p[2]-q[2]));o.sort((a,b)=>a.d-b.d);return n?o.slice(0,n):o;}
const LC=[0xe8,0xf0,0xff].map(lin);
const cookieCache=new Map();const cookie=(b,y,p)=>cookieValue(b,"low",y,p);
export const HALO=[0xff,0xf2,0xcc].map(lin);
/** Radiance terms of the road at world p, seen from eye. m: {rough, albedo, env} multipliers = what setWetness writes. */
export function shade(p,eye,sc,m,fp){
 const Vd=V.norm(V.sub(eye,p)),d=V.len(V.sub(eye,p)),T=sc.T,Sd=V.norm(V.cross(T,[0,1,0]));
 let nm=[fp.n[0]*.55*(m.ns??1),fp.n[1]*.55*(m.ns??1),fp.n[2]];nm=V.norm(nm);const n=V.norm(V.add(V.add(V.mul(Sd,nm[0]),T,nm[1]),[0,1,0],nm[2]));
 const rough=Math.min(1,Math.max(fp.r*m.rough,.0525)),alb=V.mul(fp.c,m.albedo);
 const o={key:[0,0,0],keyS:[0,0,0],fill:[0,0,0],fillS:[0,0,0],lamp:[0,0,0],lampS:[0,0,0],head:[0,0,0],headS:[0,0,0],envD:[0,0,0],envS:[0,0,0],hemi:[0,0,0],pool:[0,0,0]};
 const dir=(L,col,D,Sx,k=1)=>{const nl=sat(V.dot(n,L));if(!nl)return;const s=spec(L,Vd,n,rough)*nl*k*(m.sp??1)*((Sx==="keyS"||Sx==="fillS")?(m.dirS??1):1);for(let i=0;i<3;i++){o[D][i]+=col[i]*nl*k*alb[i]/Math.PI;o[Sx][i]+=col[i]*s;}};
 dir(sc.rig.key.d,sc.rig.key.c,"key","keyS",sc.keyShadow??1);dir(sc.rig.fill.d,sc.rig.fill.c,"fill","fillS");
 for(const l of sc.lamps){const v=V.sub(l.p,p),r=V.len(v),L=V.mul(v,1/r),ax=V.norm(V.sub(l.p,l.pool)),ca=V.dot(L,ax),at=ss(Math.cos(1.13),Math.cos(1.13*.5),ca)*Math.max(0,1-(r/40)**4)**2/(r*r)*290*(1-ss(38,52,l.d));if(at>0)dir(L,V.mul(LC,at),"lamp","lampS");}
 for(const h of sc.heads??[]){const v=V.sub(h.p,p),r=V.len(v),L=V.mul(v,1/r),f=V.mul(L,-1),z=V.dot(f,h.f),x=V.dot(f,h.r),y=V.dot(f,h.u);if(z<=0)continue;const ck=cookie("halogen",Math.atan(x/z)*180/Math.PI,Math.atan(y/z)*180/Math.PI),at=ck*1500*Math.max(0,1-(r/95)**4)**2/r**1.4;if(at<=0)continue;const col=V.mul(HALO,at);dir(L,col,"head","headS");const ob=sat(V.dot(Vd,L)),nl=sat(V.dot(n,L)),re=6*ob**120*nl;for(let i=0;i<3;i++)o.head[i]+=re*col[i]*alb[i]/Math.PI;}
 const nv=sat(V.dot(n,Vd)),g=dfg(rough,nv),fs=.04*g[0]+g[1],ems=1-g[0]-g[1],fav=.04+.96*.047619,ms=fs*fav/(1-ems*fav)*ems;let rv=V.sub(V.mul(n,2*V.dot(n,Vd)),Vd);rv=V.norm(V.mix(rv,n,rough**4));
 const ra=pre(rv,rough),ir=pre(n,1);for(let i=0;i<3;i++){o.envS[i]=(ra[i]*fs+ms*ir[i])*m.env*(m.sp??1);o.envD[i]=alb[i]*(1-fs-ms)*ir[i]*m.env;o.hemi[i]=(sc.rig.hg[i]+(sc.rig.hs[i]-sc.rig.hg[i])*(.5*n[1]+.5))*alb[i]/Math.PI;}
 // painted pools, additive over the road whatever it is made of
 for(const l of sc.pools){const q=V.sub(p,l.pool),t=tang(l.s),x=V.dot(q,V.norm(V.cross(t,[0,1,0])))/(17*.85),z=V.dot(q,t)/(17*1.55),rr=Math.hypot(x,z);if(rr<1){const st=[[4/64,232,240,255,.74],[.34*60/64+4/64,216,229,250,.4],[.62*60/64+4/64,206,220,246,.15],[1,198,214,242,0]];let c=st[0].slice(1);for(let i=1;i<4;i++)if(rr>st[i-1][0]&&rr<=st[i][0]){const k=(rr-st[i-1][0])/(st[i][0]-st[i-1][0]);c=[1,2,3,4].map(j=>st[i-1][j]+(st[i][j]-st[i-1][j])*k);}const a=c[3]*.42*(m.pool??1);for(let i=0;i<3;i++)o.pool[i]+=lin(c[i])*a;}}
 const fog=1-Math.exp(-((.0009*d)**2)),sum=[0,0,0];for(const k in o)for(let i=0;i<3;i++){if(k!=="pool")o[k][i]*=1-fog;sum[i]+=o[k][i];}
 for(let i=0;i<3;i++)sum[i]+=[.007,.008,.012][i]*fog;return{o,sum,rough,n};}
export const Y=c=>.2126*c[0]+.7152*c[1]+.0722*c[2];
// --- exposure -> ACES -> sRGB -> grade (default settings: brightness 1.12, contrast 1.18, saturation 1.08)
export function screen(c,e,lift=1){let v=c.map(x=>x*e/.6);const a=[.59719*v[0]+.35458*v[1]+.04823*v[2],.076*v[0]+.90834*v[1]+.01566*v[2],.0284*v[0]+.13383*v[1]+.83777*v[2]].map(x=>(x*(x+.0245786)-.000090537)/(x*(.983729*x+.432951)+.238081));
 let r=[1.60475*a[0]-.53108*a[1]-.07367*a[2],-.10208*a[0]+1.10813*a[1]-.00605*a[2],-.00327*a[0]-.07276*a[1]+1.07602*a[2]].map(sat).map(x=>x<=.0031308?x*12.92:1.055*x**(1/2.4)-.055);
 r=r.map(x=>x**1.06).map(x=>x*x/(x+.006)/.994);const w=(1-ss(0,.3,Y(r)))*lift;r=r.map(x=>x+(x**.8-x)*w+.008*w).map(x=>x**(1/1.12));
 r=r.map(x=>x<.22?.22*(x/.22)**1.18:1-.78*((1-x)/.78)**1.18).map(x=>{if(x<.86)return x;const s=sat((x-.86)/.14);return .86+.14*((-s+1)*s*s+s);});
 let l=Y(r);const t=ss(.55,1,l)*.55;r=r.map(x=>x+(l-x)*t);l=Y(r);r=r.map(x=>Math.max(0,l+(x-l)*1.08));const mx=Math.max(...r),mn=Math.min(...r),rm=1-sat((mx-mn)/Math.max(mx,1e-4)),b=1+.8*rm*rm*ss(.02,.08,Y(r));l=Y(r);r=r.map(x=>Math.max(0,l+(x-l)*b));return r.map(x=>Math.round(255*sat(x)));}
export const heads=(p,T,lat=.62,y=.6,z=2.1)=>{const r=V.norm(V.cross(T,[0,1,0])),f=V.norm([T[0],-.012,T[2]]),u=V.cross(r,f);return[-1,1].map(k=>({p:V.add(V.add(V.add(p,r,k*lat),T,z),[0,1,0],y),f,r,u}));};
/** Average over many texels at one road point: scene radiance (mean of terms) and mean screen luma. */
export function point(p,eye,sc,m,pix,e,lift=1,n=80){const d=V.len(V.sub(eye,p)),sg=(eye[1]-p[1])/d,ac=d*pix/(14/S),al=ac/sg,acc={},sm=[0,0,0];let scr=[0,0,0],hi=[];const ip=V.sub(p,sc.P0),T=sc.T,Sd=V.norm(V.cross(T,[0,1,0])),lat=V.dot(ip,Sd)+(sc.lat0??0);
 for(let i=0;i<n;i++){const u=(lat/14+.5)*S+((i*37)%41-20)*.7,v=(i*617.13)%S,fp=footprint(u,v,ac,al);const r=shade(p,eye,sc,m,fp);for(const k in r.o){acc[k]=(acc[k]??0)+Y(r.o[k])/n;}for(let j=0;j<3;j++)sm[j]+=r.sum[j]/n;const q=screen(r.sum,e,lift);hi.push(Y(q));scr=V.add(scr,q,1/n);}
 hi.sort((a,b)=>a-b);return{terms:acc,rad:Y(sm),rgb:scr.map(Math.round),p10:Math.round(hi[n*.1|0]),p90:Math.round(hi[n*.9|0]),graze:Math.asin(sg)*180/Math.PI,d};}
/** What setWetness writes, and what reaches the GPU: envMapIntensity is replaced by scene.environmentIntensity (1) because roadMat.envMap is null. */
export const now=w=>({rough:1-.65*w,albedo:1,env:1});
export const fmt=t=>Object.entries(t).filter(([,v])=>v>5e-4).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`${k} ${v.toFixed(3)}`).join("  ");
