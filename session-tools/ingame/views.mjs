// The five driving views as the engine itself frames them, at 100 km/h in the open race.
import { connect } from "./lib.mjs";
import { writeFileSync } from "node:fs";
const { page } = await connect(); const t0 = Date.now();
for (const v of process.argv.slice(2)) {
  const r = await page.evaluate(async (v) => {
    const e = window.__grnEngine, T = window.__grnThree; e.skipCinematic?.(); e.setPaused(true); if (e.raf) { cancelAnimationFrame(e.raf); e.raf = 0; }
    e.setExposure(0, false); e.setManualExposure(1.1); e.setView(v);
    const away = e.track.wrap(1300 + e.track.length / 2); e.player.s = 1300; e.player.lat = 1.75; e.player.speed = 100 / 3.6; e.prevSpeed = e.player.speed; e.roll = e.pitch = e.heading = e.driftYaw = 0;
    for (let i = 0; i < 90; i++) { for (const t of e.traffic) t.s = away; if (e.rival) e.rival.s = away; e.player.speed = 100 / 3.6; e.setTouchInput({ steer: 0, throttle: 0.3, brake: 0 }); e.update(1 / 60); }
    e.composer.render(); e.composer.render(); const c = e.carBody.worldToLocal(e.camera.position.clone());
    return { png: e.renderer.domElement.toDataURL("image/png"), at: c.toArray().map((x) => +x.toFixed(2)), fov: +e.camera.fov.toFixed(1), view: e.view };
  }, v);
  writeFileSync(`shot-${v}.png`, Buffer.from(r.png.split(",")[1], "base64")); console.log(`${v}  camera in the car's frame ${r.at}  fov ${r.fov}  ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
process.exit(0);
