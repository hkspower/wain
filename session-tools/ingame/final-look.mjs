// Pictures of the car in the open race, for the owner: a stop from speed with the wing up, and the driving view with the game's own dials.
import { connect } from "./lib.mjs";
import { writeFileSync } from "node:fs";
const { page } = await connect(); const t0 = Date.now(); const say = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s  ${m}`);
await page.setViewportSize({ width: 1600, height: 900 }); await page.waitForTimeout(800);
const shoot = async (name, how) => {
  const r = await page.evaluate(({ s, kmh, brake, steps, cam, aim, fov }) => {
    const e = window.__grnEngine, T = window.__grnThree; e.skipCinematic?.(); e.setPaused(true); if (e.raf) { cancelAnimationFrame(e.raf); e.raf = 0; }
    e.setView("chase"); e.setExposure(0, false); e.setManualExposure(1.1);
    const away = e.track.wrap(s + e.track.length / 2); e.player.s = s; e.player.lat = 1.75; e.player.speed = kmh / 3.6; e.prevSpeed = e.player.speed; e.roll = e.pitch = e.heading = e.driftYaw = 0;
    for (let i = 0; i < steps; i++) { for (const t of e.traffic) t.s = away; if (e.rival) { e.rival.s = away; e.rival.speed = 0; } if (!brake) { e.player.speed = kmh / 3.6; } e.setTouchInput({ steer: 0, throttle: brake ? 0 : 0.4, brake }); e.update(1 / 60); }
    const b = e.carBody; b.updateMatrixWorld(true); const c = e.camera;
    c.position.copy(b.localToWorld(new T.Vector3(...cam))); c.lookAt(b.localToWorld(new T.Vector3(...aim))); c.fov = fov; c.updateProjectionMatrix(); c.updateMatrixWorld(true); e.updateBeamVisibility?.();
    while (e.probeFace !== 0) e.renderProbe(); for (let i = 0; i < 6; i++) e.renderProbe();
    e.composer.render(); e.composer.render();
    return { png: e.renderer.domElement.toDataURL("image/png"), size: e.renderer.getDrawingBufferSize(new T.Vector2()).toArray(), wing: +((b.userData.wing?.rotation.x ?? 0) * 57.3).toFixed(1), kmh: +(e.player.speed * 3.6).toFixed(0), lamp: +b.userData.tailMat.emissiveIntensity.toFixed(2) };
  }, how);
  writeFileSync(`final-${name}.png`, Buffer.from(r.png.split(",")[1], "base64")); say(`${name}  ${r.size.join("x")}  wing ${r.wing} deg, ${r.kmh} km/h, tail lamps ${r.lamp}`);
};
const all = {
  front: { s: 1300, kmh: 60, brake: 0, steps: 30, cam: [3.1, 0.85, 5.6], aim: [0.15, 0.62, 0.1], fov: 34 },
  brake: { s: 1300, kmh: 200, brake: 1, steps: 34, cam: [-3.0, 1.5, -5.2], aim: [0.1, 0.72, -0.4], fov: 38 },
  side: { s: 1300, kmh: 60, brake: 0, steps: 30, cam: [7.4, 1.0, 0.6], aim: [0, 0.62, 0.15], fov: 38 },
};
for (const n of process.argv.slice(2)) await shoot(n, all[n]);
process.exit(0);
