const t0=Date.now(); const { buildEngine } = await import(process.cwd()+"/tests/lib/node-engine.mjs");
const e = await buildEngine(); console.log("built", Date.now()-t0, "ms", e.track.length);
const t1=Date.now(); e.setPaused?.(true); for (let i=0;i<600;i++) { e.setTouchInput({throttle:1,brake:0,steer:0}); e.update(1/60); } console.log("600 frames", Date.now()-t1, "ms", e.player.speed*3.6, e.player.lat, e.roll);
process.exit(0);
