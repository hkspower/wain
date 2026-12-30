// Replica of the handbrake branch of solveDrift (src/game/drift.ts) with the
// steer smoother (engine.ts 6296), for the ik4k drift stage: steer 1, throttle 1,
// handbrake held, speed > 55 m/s, driftAngleMult 1.
function run(label, steerRate, engage, established = 0.12, overRotate = 0.42, critical = 0.72) {
  const dt = 1 / 60;
  let steer = 0, angle = 0, frames = 0;
  const log = [];
  while (frames < 360 && Math.abs(angle) < 0.55) {
    steer += (1 - steer) * Math.min(1, dt * steerRate);
    const side = Math.sign(angle);
    const est = Math.abs(angle) > established;
    const into = est && Math.sign(steer) === side ? Math.abs(steer) : 0;
    let rate = 0;
    const dir = Math.abs(steer) > 0.12 ? Math.sign(steer) : side;
    if (dir !== 0) {
      const cap = (0.38 + 0.28 * 1) * 1 * 1;
      const target = dir * cap * Math.min(1, Math.abs(steer) + 0.45);
      const beyond = Math.sign(angle) === dir && Math.abs(angle) > Math.abs(target);
      if (!beyond) rate += (target - angle) * engage;
    }
    if (est) {
      rate += side * into * (0.35 + 1 * 0.65) * overRotate;
      const excess = Math.abs(angle) - critical;
      if (excess > 0) rate += side * excess * 1.6;
    }
    angle += rate * dt;
    frames++;
    log.push(angle);
  }
  console.log(label, 'frames', frames, 'angle rad', angle.toFixed(4), 'deg', (angle * 180 / Math.PI).toFixed(2),
    'steerSmooth', steer.toFixed(5), 'front inner', (-steer * 0.52).toFixed(4),
    'prev angle deg', (log[log.length - 2] * 180 / Math.PI).toFixed(2));
}
run('committed (steerRate 13, engage 3.4)', 13, 3.4);
run('new       (steerRate 14.3, engage 4.1)', 14.3, 4.1);
run('only engage changed', 13, 4.1);
run('only steerRate changed', 14.3, 3.4);
