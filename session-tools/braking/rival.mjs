// rival.mjs [rival index] [player car] [lapSeconds]: a battle driven by an autopilot; what the rival does with its speed.
import { connect } from "./lib.mjs"; const { page } = await connect(); const ri = +(process.argv[2] ?? 0), car = process.argv[3] ?? "sahara-v12", secs = +(process.argv[4] ?? 60);
const out = await page.evaluate(([ri, car, secs, traffic]) => {
  const e = window.__grnEngine; e.setPaused(true); e.tune = window.__grnShowroom.tuneFor(car); e.locked = false; e.cine = null; e.rollingStart = null; e.inBattle = false; e.rivalIndex = ri; e.spawnRival(); const r = e.rival; const V3 = e.v1.constructor;
  e.player.s = 200; e.player.lat = 0; e.player.speed = 40; e.heading = 0; e.steerSmooth = 0; e.driftYaw = 0; e.slipVel = 0; e.ds.spinT = 0; e.player.sp = 100; r.sp = 100; r.s = e.track.wrap(e.player.s + 5); r.speed = 40; e.events.onBattleStart = () => {}; e.events.onBattleEnd = () => {}; e.startBattle(r); e.bstat.dist = -1e9; e.player.s = 200; e.player.lat = 0; r.s = 205; r.speed = e.player.speed = 40; e.fuel = e.tune.tankLitres; e.outOfFuel = false;
  if (!window.__quiet) { window.__quiet = e.composer.render.bind(e.composer); e.composer.render = () => {}; } const tr = e.traffic.map((t) => [t.lat, t.speed, t.homeLat]); if (!traffic) for (const t of e.traffic) { t.lat = 200; t.homeLat = 200; }
  const T = { rival: r.def.name, dt: 1 / 60, peakDecel: 0, over1g: 0, brakeEvents: 0, maxLatG: 0, latGover2: 0, through: 0, throughPlayer: 0, playerBrakeFrames: 0, bumps: 0, frames: 0, corners: {}, worst: null, minGap: 1e9, maxGap: -1e9, lampSeen: new Set() };
  let was = false; const b0 = e.events.onBump; e.events.onBump = () => { T.bumps++; };
  for (let i = 0; i < secs * 60; i++) {
    const p = e.player; const steer = Math.max(-1, Math.min(1, -((p.lat - (window.__lane ?? 0)) * 0.11 + e.heading * 2.4))); e.setTouchInput({ throttle: 1, brake: 0, steer });
    const v0 = r.speed; e.bumpCooldown = 9; e.fuel = e.tune.tankLitres; p.sp = 100; r.sp = 100; e.update(1 / 60); if (!e.rival || e.rival !== r) { T.ended = i / 60; break; }
    const a = (r.speed - v0) * 60; T.frames++; if (-a > T.peakDecel) { T.peakDecel = -a; T.worst = { atS: Math.round(r.s), kmh: Math.round(v0 * 3.6), gap: Math.round(e.track.deltaAhead(p.s, r.s)) }; }
    const br = a < -9.81; if (br) T.over1g++; if (br && !was) T.brakeEvents++; was = br;
    const lg = Math.abs(e.curvatureAt(r.s)) * r.speed * r.speed / 9.81; T.maxLatG = Math.max(T.maxLatG, lg); if (lg > 2) T.latGover2++;
    const key = Math.round(r.s / 10) * 10; if ([0, 720, 1510, 2720, 3060, 8480].includes(key)) T.corners[key] = `${Math.round(r.speed * 3.6)} km/h ${lg.toFixed(1)} g`;
    for (const t of e.traffic) if (Math.abs(e.track.deltaAhead(r.s, t.s)) < 3.2 && Math.abs(t.lat - r.lat) < 1.5) { T.through++; if (T.lastThrough !== t || i - T.lastI > 60) { T.carsDrivenThrough = (T.carsDrivenThrough ?? 0) + 1; } T.lastThrough = t; T.lastI = i; break; }
    const g = e.track.deltaAhead(p.s, r.s); T.minGap = Math.min(T.minGap, g); T.maxGap = Math.max(T.maxGap, g); if (Math.abs(g) < 3.5 && Math.abs(p.lat - r.lat) < 1.5) T.throughPlayer++;
    if (r.braking) T.brakingFrames = (T.brakingFrames ?? 0) + 1; T.gapSum = (T.gapSum ?? 0) + g; T.spGap = (T.spGap ?? 0) + (g > 4 ? 1.7 + Math.min(g, 160) * 0.04 + (g > 230 ? 16 : 0) : g < -4 ? -(1.7 + Math.min(-g, 160) * 0.04 + (-g > 230 ? 16 : 0)) : 0) / 60; const lm = +(r.mesh.userData.tailMat?.emissiveIntensity ?? 0).toFixed(2); if (T.lastLamp !== undefined && lm !== T.lastLamp) T.lampChanges = (T.lampChanges ?? 0) + 1; T.lastLamp = lm; T.lampSeen.add(+(r.mesh.userData.tailMat?.emissiveIntensity ?? 0).toFixed(2));
  }
  e.traffic.forEach((t, i) => { t.lat = tr[i][0]; t.homeLat = tr[i][2]; }); e.events.onBump = b0; e.inBattle = false; T.lampSeen = [...T.lampSeen]; T.meanGap = Math.round(T.gapSum / T.frames); T.playerSpLost = +T.spGap.toFixed(1); delete T.gapSum; delete T.spGap; delete T.lastLamp; T.playerKmh = Math.round(e.player.speed * 3.6); T.peakDecelG = +(T.peakDecel / 9.81).toFixed(2); T.over1gSeconds = +(T.over1g / 60).toFixed(2); T.latGover2Seconds = +(T.latGover2 / 60).toFixed(1); T.throughTrafficSeconds = +(T.through / 60).toFixed(2); T.insidePlayerSeconds = +(T.throughPlayer / 60).toFixed(2);
  for (const k of ["over1g", "latGover2", "through", "throughPlayer", "peakDecel", "playerBrakeFrames"]) delete T[k]; delete T.lastThrough; delete T.lastI; return T;
}, [ri, car, secs, process.argv[5] === "traffic"]);
console.log(JSON.stringify(out)); process.exit(0);
