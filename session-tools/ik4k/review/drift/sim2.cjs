// Approximate replay of the drift stage's lateral accel and roll (engine.ts 6296-6601,
// drift.ts handbrake branch, attitude.ts). Simplifications, stated: speed falls linearly
// from 240 km/h to the 236 km/h the JSON reports; curvature is the constant read off the
// brake still at the same s (-1.55 m/s2 at 160 km/h); the understeer/load/tow/brake factors
// on yaw authority are one constant f, calibrated on the COMMITTED frame only.
const dt = 1 / 60;
const C = -1.55 / Math.pow(160 / 3.6, 2); // road curvature near s=2420
function run(o, f, verbose) {
  let steer = 0, angle = 0, heading = 0, slipVel = 0, prevBeta = o.prevBeta ?? 0;
  let roll = (o.roll0 ?? 0) * Math.PI / 180, rollVel = 0, lat = 0;
  const v0 = 240 / 3.6, v1 = 236 / 3.6, N = o.frames;
  for (let n = 1; n <= N; n++) {
    const v = v0 + (v1 - v0) * n / N;
    steer += (1 - steer) * Math.min(1, dt * o.steerRate);
    const grip = o.gripAccel * o.gripScale + Math.min(6, 1.6 * Math.pow(v / 70, 2));
    heading += steer * Math.min(1.6, grip / v) * f * dt;
    heading = Math.max(-0.45, Math.min(0.45, heading));
    // drift.ts, handbrake entry
    const side = Math.sign(angle), est = Math.abs(angle) > 0.12;
    let rate = 0;
    const dir = Math.abs(steer) > 0.12 ? Math.sign(steer) : side;
    if (dir !== 0) {
      const target = dir * 0.66 * Math.min(1, Math.abs(steer) + 0.45);
      if (!(Math.sign(angle) === dir && Math.abs(angle) > Math.abs(target))) rate += (target - angle) * o.engage;
    }
    if (est) rate += side * Math.abs(steer) * 0.42;
    angle += rate * dt;
    const push = Math.max(-8, Math.min(8, C * v * v * 0.22 * 0.88));
    slipVel += (push - slipVel * 2.5) * dt;
    const scrub = 1 - 0.5 * Math.min(1, Math.abs(angle) / 0.5);
    const beta = Math.atan2(Math.sin(heading) * v * scrub + slipVel, Math.max(1, v));
    const betaRate = (beta - prevBeta) / dt; prevBeta = beta;
    lat = (C * v + betaRate) * v;
    const target = Math.max(-1, Math.min(1, -lat / 14)) * o.rollMax;
    rollVel += ((target - roll) * 95 - rollVel * 13.5) * dt;
    roll += rollVel * dt;
    if (verbose) console.log(n, 'yaw', (angle * 57.2958).toFixed(1), 'lat', lat.toFixed(2), 'roll', (roll * 57.2958).toFixed(2));
  }
  return { lat, roll: roll * 180 / Math.PI, yaw: angle * 180 / Math.PI, heading };
}
const rollMax = (degPerG) => degPerG * (14 / 9.81) * Math.PI / 180;
const old = { frames: 23, steerRate: 13, engage: 3.4, gripAccel: 18 * (1 - 48 / 4000) + 0.2, gripScale: 1, rollMax: rollMax(2.4 * 0.72), roll0: 0.38 };
const neu = { frames: 20, steerRate: 14.3, engage: 4.1, gripAccel: old.gripAccel, gripScale: 1.12, rollMax: rollMax(2.4 * 1.2 * 0.72), roll0: 0.48 };
// calibrate f on the committed latAccel 7.07
let lo = 0.5, hi = 2;
for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (run(old, m).lat < 7.07) lo = m; else hi = m; }
const f = (lo + hi) / 2;
console.log('curvature', C.toExponential(3), 'curvature term at 236 km/h', (C * Math.pow(236 / 3.6, 2)).toFixed(2), 'calibrated f', f.toFixed(3));
const a = run(old, f), b = run(neu, f);
console.log('committed replay: lat', a.lat.toFixed(2), 'roll', a.roll.toFixed(2), '(JSON 7.07, -0.94)');
console.log('new replay:       lat', b.lat.toFixed(2), 'roll', b.roll.toFixed(2), '(JSON 8.14, -1.32)');
// attribution: change one thing at a time from the committed setup
const only = (patch) => run({ ...old, ...patch }, f);
const g = only({ gripScale: 1.12 }), r = only({ rollMax: neu.rollMax }), d = only({ frames: 20, engage: 4.1 }), s = only({ steerRate: 14.3 });
console.log('only grip 1.12:        lat', g.lat.toFixed(2), 'roll', g.roll.toFixed(2));
console.log('only roll x1.2:        lat', r.lat.toFixed(2), 'roll', r.roll.toFixed(2));
console.log('only drift engage 4.1: lat', d.lat.toFixed(2), 'roll', d.roll.toFixed(2));
console.log('only steer rate 14.3:  lat', s.lat.toFixed(2), 'roll', s.roll.toFixed(2));
if (process.argv[2] === 'v') { console.log('--- new, per frame'); run(neu, f, true); }
{
  const camLat = (r) => { const psi = r.heading * 0.85 + r.yaw * Math.PI / 180; return 1.75 - (6.5 * Math.sin(psi) - 4 * Math.cos(psi)); };
  console.log('--- camLat from the replayed heading (cam = car - 6.5 fwd - 4 side, body yaw = 0.85*heading + driftYaw)');
  console.log('committed heading', a.heading.toFixed(4), 'camLat', camLat(a).toFixed(3), '(JSON 1.04)');
  console.log('new       heading', b.heading.toFixed(4), 'camLat', camLat(b).toFixed(3), '(JSON 1.06)');
}
