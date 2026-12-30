// feel.mjs: braking in the real engine, stepped by hand at 60 Hz. Prints one JSON line per measurement.
import { connect } from "./lib.mjs"; const { page } = await connect();
const out = await page.evaluate(() => {
  const e = window.__grnEngine; e.setPaused(true); const R = {};
  const set = (id) => { e.tune = window.__grnShowroom.tuneFor(id); };
  const place = (kmh) => { kmh = Math.min(kmh, e.tune.topSpeedKmh - 8); e.locked = false; e.cine = null; e.player.s = 2300; e.player.lat = 0; e.player.speed = kmh / 3.6; e.heading = 0; e.steerSmooth = 0; e.driftYaw = 0; e.slipVel = 0; e.shake = 0; e.ds.run = 0; e.ds.chain = 1; e.ds.spinT = 0; e.ds.sinceSlide = 99; e.ds.lastSide = 0; e.ds.lastSteer = 0; e.ds.feintT = 0; e.bs.lock = 0; e.bs.temp = 0; e.bs.pulse = 0; e.touch.drift = false; e.boost = 0;
    for (const t of e.traffic) t.s = e.track.wrap(e.player.s + e.track.length / 2); if (e.rival) e.rival.s = e.track.wrap(e.player.s + e.track.length / 2); e.setTouchInput({ throttle: 0, brake: 0, steer: 0 }); if (e.foot) e.foot.press = 0; e.fuel = e.tune.tankLitres; e.outOfFuel = false; if (!window.__quiet) { window.__quiet = e.composer.render.bind(e.composer); e.composer.render = () => {}; } for (let i = 0; i < 3; i++) { const v = e.player.speed; e.update(1 / 60); e.player.speed = v; } };
  const stop = (id, from, to, inp) => { set(id); place(from); let d = 0, n = 0, pk = 0, lock = 0; while (e.player.speed * 3.6 > to && n < 1800) { const b = e.player.speed; e.setTouchInput(inp); e.update(1 / 60); d += e.player.speed / 60; n++; pk = Math.max(pk, (b - e.player.speed) * 60 / 9.81); lock = Math.max(lock, e.bs.lock); e.player.lat = 0; } return `${d.toFixed(1)} m ${(n / 60).toFixed(2)} s peak ${pk.toFixed(2)} g lock ${lock.toFixed(2)}`; };
  const cars = ["wain-special", "jahra-pickup", "gulf-coupe-rs", "sahara-v12", "zeta-300-gtr", "black-demon"];
  R.brakeOnly = Object.fromEntries(cars.map((c) => [c, stop(c, 200, 1, { brake: 1, throttle: 0, steer: 0 })]));
  R.gasHeldToo = Object.fromEntries(cars.map((c) => [c, stop(c, 200, 1, { brake: 1, throttle: 1, steer: 0 })]));
  const dodge = (id, brake, secs) => { set(id); place(200); let lat = 0, d = 0, lk = 0, lt = 0; for (let i = 0; i < secs * 60; i++) { e.setTouchInput({ brake, throttle: 0, steer: 1 }); e.update(1 / 60); d += e.player.speed / 60; lk = Math.max(lk, e.bs.lock); lt += e.bs.lock / 60; if (Math.abs(e.player.lat) > 4.5) { lat += e.player.lat; e.player.lat = 0; } } return `${(lat + e.player.lat).toFixed(1)} m across in ${d.toFixed(0)} m, now ${(e.player.speed * 3.6).toFixed(0)} km/h, nose ${(e.heading * 57.3).toFixed(1)} deg, slide ${(e.driftYaw * 57.3).toFixed(1)} deg, lock peak ${lk.toFixed(2)} for ${lt.toFixed(2)} s`; };
  R.dodgeHalfSecond = Object.fromEntries(cars.map((c) => [c, { free: dodge(c, 0, 0.5), braking: dodge(c, 1, 0.5) }]));
  R.dodgeOneSecond = Object.fromEntries(cars.map((c) => [c, { free: dodge(c, 0, 1), braking: dodge(c, 1, 1) }]));
  // pedal: how the slowing builds after the press
  const build = (id) => { set(id); place(200); const a = []; for (let i = 0; i < 24; i++) { const b = e.player.speed; e.setTouchInput({ brake: 1, throttle: 0, steer: 0 }); e.update(1 / 60); a.push(+((b - e.player.speed) * 60 / 9.81).toFixed(2)); } return a.join(" "); };
  R.build = { "wain-special": build("wain-special"), "black-demon": build("black-demon") };
  R.rivalLamps = e.rival ? { lens: e.rival.mesh.userData.tailMat?.emissiveIntensity, core: e.rival.mesh.userData.tailCoreMat?.emissiveIntensity } : null; R.trafficLamps = e.traffic[0].mesh.userData.tailMat?.emissiveIntensity; R.sharedTail = new Set(e.traffic.map((t) => t.mesh.userData.tailMat?.uuid)).size + " tail materials on " + e.traffic.length + " cars";
  return R;
});
console.log(JSON.stringify(out, null, 1)); process.exit(0);
