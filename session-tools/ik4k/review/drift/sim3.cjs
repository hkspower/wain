// Approximate replay of speed, pitch and wing for the drift stage.
// Unknown: the engine's thrust at 240 km/h (E, m/s2, before the driveGrip cut). Calibrated so the
// COMMITTED run ends inside the speed band its JSON implies (236 km/h rounded AND wing 0.413).
const dt = 1 / 60;
function run(o, E, f = 1.116) {
  let steer = 0, angle = 0, heading = 0, v = 240 / 3.6, prev = o.prevSpeed / 3.6;
  let pitch = 2.61 * Math.PI / 180, pitchVel = 0;
  for (let n = 1; n <= o.frames; n++) {
    const driveGrip = 1 - Math.min(0.55, Math.abs(angle) * 1.1);
    const drag = (0.0012 * v * v + 1.2) * 0.35;
    v = Math.max(0, v + (E * (1 - v / 115) / (1 - (240 / 3.6) / 115) * driveGrip - drag) * dt);
    steer += (1 - steer) * Math.min(1, dt * o.steerRate);
    const grip = o.gripAccel * o.gripScale + Math.min(6, 1.6 * Math.pow(v / 70, 2));
    heading += steer * Math.min(1.6, grip / v) * f * dt;
    v *= 1 - Math.abs(heading) * Math.min(1, v / 40) * 0.3 * dt;
    const side = Math.sign(angle), est = Math.abs(angle) > 0.12;
    let rate = 0;
    const dir = Math.abs(steer) > 0.12 ? Math.sign(steer) : side;
    if (dir !== 0) {
      const target = dir * 0.66 * Math.min(1, Math.abs(steer) + 0.45);
      if (!(Math.sign(angle) === dir && Math.abs(angle) > Math.abs(target))) rate += (target - angle) * o.engage;
    }
    if (est) rate += side * Math.abs(steer) * 0.42;
    angle += rate * dt;
    const scrubRate = Math.abs(angle) > 0.12 ? (0.05 + Math.abs(angle) * 0.24) * (1 - 0.55) : 0;
    v *= 1 - scrubRate * dt;
    const longAccel = (v - prev) / dt; prev = v;
    const target = Math.max(-0.02, Math.min(0.045, -longAccel * 0.0039));
    pitchVel += ((target - pitch) * 120 - pitchVel * 16) * dt;
    pitch += pitchVel * dt;
  }
  const vv = Math.min(1, v / 70);
  return { kmh: v * 3.6, pitch: pitch * 180 / Math.PI, wing: 0.5 - vv * vv * 0.1 };
}
const gA = 18 * (1 - 48 / 4000) + 0.2;
const old = { frames: 23, steerRate: 13, engage: 3.4, gripAccel: gA, gripScale: 1, prevSpeed: 155 };
const neu = { frames: 20, steerRate: 14.3, engage: 4.1, gripAccel: gA, gripScale: 1.12, prevSpeed: 160 };
for (const E of [0, 2, 4, 6, 8, 10]) {
  const a = run(old, E), b = run(neu, E);
  console.log('E', E, '| committed', a.kmh.toFixed(2), 'km/h pitch', a.pitch.toFixed(2), 'wing', a.wing.toFixed(4),
    '| new', b.kmh.toFixed(2), 'km/h pitch', b.pitch.toFixed(2), 'wing', b.wing.toFixed(4));
}
