// Shared: the real engine in node, one car at a time, only the player's own step run.
const M = await import(process.cwd() + "/src/game/mods.ts"); const { buildEngine } = await import(process.cwd() + "/tests/lib/node-engine.mjs");
export const G = 9.81, CARS = M.CARS, mods = M;
export const e = await buildEngine({ kd: 0, cars: ["wain-special"], car: "wain-special", builds: {} });
e.traffic.length = 0; if (e.rival) { e.scene.remove(e.rival.mesh); e.rival = null; } e.updateDriver = () => {}; e.lapStartAt = -1e9;
export const tuneOf = (id, eq = {}) => { const b = M.freshBuild(id); for (const [slot, part] of Object.entries(eq)) { b.owned.push(part); b.equipped[slot] = part; } return M.computeEffects({ kd: 0, cars: [id], car: id, builds: { [id]: b } }); };
export const set = (tune) => { e.tune = tune; };
/** Put the car on the road at a speed, everything at rest. */
export const place = (kmh, s = 2400, lat = 0) => { const p = e.player; p.s = s; p.lat = lat; p.speed = kmh / 3.6; e.prevSpeed = p.speed; for (const k of ["heading", "steerSmooth", "driftYaw", "slipVel", "shake", "prevBeta", "roll", "rollVel", "pitch", "pitchVel", "sway", "boost"]) e[k] = 0; if (e.ls) e.ls.pitchG = 0; e.locked = false; e.cine = null; Object.assign(e.ds, { angle: 0, run: 0, chain: 1, spinT: 0, spinRate: 0, spinSwept: 0, sinceSlide: 99, lastSide: 0, lastSteer: 0, feintT: 0 }); Object.assign(e.bs, { lock: 0, temp: 0, pulse: 0 }); if (e.foot) e.foot.press = 0; e.touch.drift = false; e.fuel = e.tune.tankLitres; e.outOfFuel = false; e.load = undefined ?? e.load; e.wheelspin = 0; if (e.steering) e.steering = e.constructor.freshSteering?.() ?? Object.assign(e.steering, Object.fromEntries(Object.keys(e.steering).map((k) => [k, 0]))); e.setTouchInput({ throttle: 0, brake: 0, steer: 0 }); };
export const step = (inp, dt = 1 / 60) => { e.setTouchInput(inp); e.updatePlayer(dt); };
export const wet = (w) => { e.weather.wetness = w; e.raining = w > 0; e.rainIntensity = w; };
/** Hold speed by hand. */
export const holdSpeed = (kmh) => { e.player.speed = kmh / 3.6; e.prevSpeed = kmh / 3.6; };
/** A plain driver: flat out, steers for the middle of the road with a little lead. Buttons only if `digital`. */
export const autopilot = (o = {}) => { const p = e.player; const err = (o.lat ?? 0) - p.lat; const want = Math.max(-0.2, Math.min(0.2, err / Math.max(12, p.speed * 0.9))) - e.slipVel / Math.max(10, p.speed); let steer = Math.max(-1, Math.min(1, (want - e.heading) * (o.gain ?? 9))); if (o.digital) steer = Math.abs(steer) > 0.35 ? Math.sign(steer) : 0; return { throttle: 1, brake: 0, steer }; };
export const lap = (o = {}, dt = 1 / 60) => { place(100, 60); let t = 0, dist = 0, top = 0, wall = 0, maxLat = 0, drift = 0; while (dist < e.track.length && t < 400) { const was = e.player.speed; step(autopilot(o), dt); dist += e.player.speed * dt; t += dt; top = Math.max(top, e.player.speed * 3.6); maxLat = Math.max(maxLat, Math.abs(e.player.lat)); drift = Math.max(drift, Math.abs(e.driftYaw)); if (was - e.player.speed > 3) wall++; } return { t, top, wall, maxLat, drift: drift * 57.3 }; };
