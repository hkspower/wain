// Load a copy of the game's modules by folder, with the "before" copy given the plain answers it had.
export async function load(dir) {
  const [h, grip, gears, engines, mods, accel] = await Promise.all(["handling", "grip", "gears", "engines", "mods", "accel"].map((m) => import(`${dir}/${m}.ts`)));
  let cp = {};
  try { cp = await import(`${dir}/carpower.ts`); } catch {}
  const G = {
    H: h.HANDLING, ...grip, ...gears, ...engines, ...mods, ...accel, ...cp,
  };
  if (!G.stepPush) {
    G.gearsOf = () => G.GEARS; G.clutchRev = (e) => e.peakAt; G.boostShare = () => 1;
    G.newPush = () => ({ gas: 0, spool: 0 }); G.stepPush = (p, thr) => { p.gas = thr; return p; };
    const st = G.showroomTune; const plain = { pickup: Infinity, flywheel: 1, engineBrake: 1, shift: G.H.shiftUpTime };
    G.showroomTune = (id) => ({ ...st(id), answer: plain, engineBrake: 1 });
  }
  return G;
}
