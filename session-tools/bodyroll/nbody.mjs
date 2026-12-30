// in-node: per-frame cost by part, and the body checks that need the engine
const { buildEngine } = await import(process.cwd()+"/tests/lib/node-engine.mjs");
const e = await buildEngine(); e.setPaused(true);
const time = (k, f) => { const t = performance.now(); f(); return performance.now()-t; };
const P = Object.getPrototypeOf(e); const cost = {};
for (const k of Object.getOwnPropertyNames(P)) { if (["constructor","update","trackCar"].includes(k)) continue; const d = Object.getOwnPropertyDescriptor(P,k); if (typeof d.value !== "function") continue; const f = d.value; P[k] = function (...a) { const t = performance.now(); try { return f.apply(this,a); } finally { const c = (cost[k] ??= [0,0]); c[0] += performance.now()-t; c[1]++; } }; }
const t = performance.now(); for (let i=0;i<120;i++) { e.setTouchInput({throttle:1,brake:0,steer:0}); e.update(1/60); } console.log("120 frames", (performance.now()-t).toFixed(0));
console.log(Object.entries(cost).sort((a,b)=>b[1][0]-a[1][0]).slice(0,22).map(([k,v])=>k+" "+v[0].toFixed(0)+"ms/"+v[1]).join("\n"));
process.exit(0);
