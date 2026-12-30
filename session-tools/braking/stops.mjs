// stops.mjs <repo root>: straight-line stops on the game's own brake, grip and tune code.
const R = process.argv[2]; const M = (f) => import(`${R}/src/game/${f}.ts`);
const { HANDLING: H } = await M("handling"); const { solveBrakes, newBrakeState, brakeCeiling } = await M("brakes"); const { gripAtSpeed } = await M("grip"); const { CARS, computeEffects, defaultGarage, freshBuild } = await M("mods");
const tune = (id, brakes) => { const b = structuredClone(freshBuild(id)); if (brakes !== undefined) { b.equipped = { ...b.equipped, brakes }; if (brakes) b.owned = [...new Set([...b.owned, brakes])]; } return computeEffects({ kd: 0, cars: [id], car: id, builds: { [id]: b } }, id); };
const stop = (t, kmh, pedal, wet = 0, dt = 1 / 60) => {
  const s = newBrakeState(); let v = kmh / 3.6, d = 0, n = 0, peak = 0, lock = 0;
  while (v > 0.3 && n < 60 * 30) {
    const grip = gripAtSpeed(t.gripAccel * H.cornerGripScale * (1 - H.wetGripLoss * wet), t.downforce, v);
    const p = typeof pedal === "function" ? pedal(n * dt, t, grip, s) : pedal;
    const b = solveBrakes(s, { dt, brake: p, speed: v, latDemand: 0, grip, steer: 0, throttle: 0, tune: t });
    const a = b.decel + 0.0012 * v * v + 1.2; v = Math.max(0, v - a * dt); d += v * dt; n++; peak = Math.max(peak, a / 9.81); lock = Math.max(lock, b.lock);
  }
  return { d: +d.toFixed(1), t: +(n * dt).toFixed(2), g: +peak.toFixed(2), lock: +lock.toFixed(2) };
};
const best = (t, kmh, wet = 0) => { let m = null; for (let p = 0.2; p <= 1.001; p += 0.01) { const r = stop(t, kmh, p, wet); if (!m || r.d < m.d) m = { ...r, p: +p.toFixed(2) }; } return m; };
if (process.argv[3] === "json") { const out = {}; for (const c of CARS) for (const k of [undefined, "", "brakes-sport", "brakes-race", "brakes-carbon"]) for (const w of [0, 1]) { const t = tune(c.id, k); out[`${c.id}|${k ?? "asSold"}|${w}`] = [stop(t, 100, 1, w), stop(t, 200, 1, w), best(t, 100, w), best(t, 200, w)]; } console.log(JSON.stringify(out)); process.exit(0); }
console.log("AS SOLD, pedal flat (dry)".padEnd(28), "abs  grip force ceil@50", " | 100-0 m/s/peak g/lock | 200-0 m/s | best 100-0 (pedal) | WET 100-0 flat/best");
for (const c of CARS) { const t = tune(c.id); const g = gripAtSpeed(t.gripAccel * H.cornerGripScale, t.downforce, 14); const a = stop(t, 100, 1), b = stop(t, 200, 1), m = best(t, 100), w = stop(t, 100, 1, 1), wb = best(t, 100, 1);
  console.log(c.id.padEnd(16), (t.hasAbs ? "ABS" : "none").padEnd(5), t.gripAccel.toFixed(1), t.brakeForce.toFixed(1), brakeCeiling(t, 0, g).toFixed(1), "|", `${a.d} m ${a.t} s ${a.g} g lock ${a.lock}`, "|", `${b.d} m ${b.t} s`, "|", `${m.d} m at ${m.p}`, "|", `${w.d}/${wb.d} at ${wb.p}`); }
console.log("\nBRAKE KITS, pedal flat, 100-0 dry (and 200-0)");
for (const id of ["wain-special", "sharq-hatch", "jahra-pickup", "gulf-coupe-rs", "zeta-300", "falcon-720", "black-demon"]) console.log(id.padEnd(16), ["", "brakes-sport", "brakes-race", "brakes-carbon"].map((k) => { const t = tune(id, k); const a = stop(t, 100, 1), b = stop(t, 200, 1), m = best(t, 100); return `${(k || "stock").replace("brakes-", "")}: ${a.d}/${b.d} m (best ${m.d} at ${m.p})`; }).join("  "));
