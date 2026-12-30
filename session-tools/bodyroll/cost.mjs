const A = await import(process.cwd() + "/src/game/attitude.ts"); const M = await import(process.cwd() + "/src/game/mods.ts");
const spec = M.rollSpecFor ? M.rollSpecFor() : M.rollMaxFor(); const a = { roll: 0, pitch: 0, rollVel: 0, pitchVel: 0, sway: 0 };
for (let k = 0; k < 5; k++) { const t = performance.now(); for (let i = 0; i < 2e6; i++) A.stepAttitude(a, Math.sin(i * 0.01) * 9, Math.cos(i * 0.02) * 5, spec, 1 / 60); var n = (performance.now() - t) / 2e6 * 1e6; }
console.log(n.toFixed(0), "ns a car a frame;", (n * 48 / 1e3).toFixed(1), "us for 48 cars, of a 16667 us frame");
