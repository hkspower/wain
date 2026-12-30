import { pathToFileURL } from "node:url";
const R="/home/user/wain/"; const T = await import(pathToFileURL(R+"node_modules/three/build/three.module.js").href);
const { Track, FORECOURT } = await import(R+"src/game/track.ts"); const tr=new Track(); const V=T.Vector3;
const world=(s,lat,y=0)=>{const p=new V(),t=new V(); tr.pose(s,lat,p,t); p.y=y; return p;};
// q = [ahead, left(+x), up]
function view(name,m,lat,cam,look,fov,marks){ const at=m<0?tr.length+m:m; const c=world(at,lat), f=new V(), right=new V(); tr.tangentAt(at,f); tr.sideAt(at,right); const d=right.clone().negate();
 const pt=(q)=>c.clone().addScaledVector(f,q[0]).addScaledVector(d,q[1]).setY(q[2]); const C=new T.PerspectiveCamera(fov,16/9,.1,6000); C.position.copy(pt(cam)); C.lookAt(pt(look)); C.updateMatrixWorld(true); C.updateProjectionMatrix();
 const pr=(p)=>{const v=p.clone().project(C); const z=p.clone().applyMatrix4(C.matrixWorldInverse).z; return z>0?"behind":`x ${(v.x*.5+.5).toFixed(2)} y ${(.5-v.y*.5).toFixed(2)}`;};
 console.log(`\n${name}: cam lat ${(lat-cam[1]).toFixed(2)} car-centre ${pr(pt([0,0,.6]))} nose ${pr(pt([2.3,0,.6]))} tail ${pr(pt([-2.3,0,.6]))}`); for (const [k,s,l,y] of marks) console.log("   ",k,pr(world(s,l,y))); }
const canopy=[["canopy near corner",3888,8.5,6],["canopy far road corner",3912,8.5,6],["canopy far back corner",3912,24.5,6],["pumps ~s3900 lat14",3900,14,1.2],["price board side",3920,9,4]];
view("site-shots station",3888,-1.75,[-6.6,-2.6,1.4],[6,1.6,1.3],48,canopy);
view("site-shots station mirrored",3888,-1.75,[-6.6,2.6,1.4],[6,-1.6,1.3],48,canopy);
view("map night (as written)",2203,1.75,[-8.2,-3.4,1.9],[4,.6,.95],42,[["palm lat-9 s2230",2230,-9,4]]);
view("map night (x flipped)",2203,1.75,[-8.2,3.4,1.9],[4,-.6,.95],42,[["palm lat-9 s2230",2230,-9,4]]);
view("map rain brake cam",1300,1.75,[-5.2,-3.0,1.5],[-.4,.1,.72],38,[]);
view("site-shots coast",1300,-1.75,[5.6,-3.4,.95],[-.8,.3,.6],42,[["water line s1250 lat-55",1250,-55,0],["water line s1100",1100,-55,0],["promenade s1290 lat-10",1290,-10,0],["inland s1250 lat30",1250,30,8]]);
console.log("half width at 587, 2400, 3888:",tr.halfWidthAt(587).toFixed(1),tr.halfWidthAt(2400).toFixed(1),tr.halfWidthAt(3888).toFixed(1));
