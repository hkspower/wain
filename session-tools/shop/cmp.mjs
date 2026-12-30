// Every old build, on every car, must race with exactly the numbers it had before.
const A=await import(process.argv[2]+"/base/src/game/mods.ts"), B=await import(process.argv[2]+"/repo/src/game/mods.ts");
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;let n=0,bad=0;
for(const c of A.CARS)for(let k=0;k<14;k++){const mk=(M)=>M.freshBuild(c.id);const a=mk(A);if(k)for(const p of A.PARTS)if(rnd()<0.18){if(!a.owned.includes(p.id))a.owned.push(p.id);if(A.EXCLUSIVE_CATS.has(p.cat))a.equipped[p.cat]=p.id;}
 const g={kd:0,cars:[c.id],car:c.id,builds:{[c.id]:a}};const x=A.computeEffects(structuredClone(g),c.id),y=B.computeEffects(structuredClone(g),c.id);n++;for(const f of Object.keys(x))if(JSON.stringify(x[f])!==JSON.stringify(y[f])){bad++;if(bad<6)console.log(c.id,f,JSON.stringify(x[f])?.slice(0,60),"->",JSON.stringify(y[f])?.slice(0,60));}}
console.log(`${n} old builds compared, ${bad} numbers moved`);
