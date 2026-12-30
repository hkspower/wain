// look.mjs <WxH> <name>=<cam x,y,z>/<aim x,y,z>/<fov> ... : pictures of the player's car in the open race, camera given in the car's own frame (x side, y up, z forward).
// Options before the shots: s=<metres along the lap> lat=<lane> steer=<rad> brake=1 tier=<low|medium|high> ev=<stops>
import { connect } from "./lib.mjs";
import { writeFileSync } from "node:fs";
const { page } = await connect();
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
const [size, ...rest] = process.argv.slice(2); const [W, H] = size.split("x").map(Number); const opt = {}, shots = [];
for (const a of rest) { const [k, v] = a.split("="); if (v.includes("/")) shots.push([k, ...v.split("/").map((p) => p.split(",").map(Number))]); else opt[k] = v; }
const v = page.viewportSize(); if (!v || v.width !== W || v.height !== H) { await page.setViewportSize({ width: W, height: H }); await page.waitForTimeout(600); }
await page.evaluate((o) => {
  const e = window.__grnEngine; e.skipCinematic?.(); e.setPaused(true);
  if (e.raf) { cancelAnimationFrame(e.raf); e.raf = 0; }
  if (o.tier) e.applyQualityTier(o.tier);
  if (o.ev !== undefined) { e.setExposure(0, false); e.setManualExposure(0.55 * Math.pow(2, Number(o.ev))); }
  if (o.s !== undefined) { const away = e.track.wrap(Number(o.s) + e.track.length / 2); for (const t of e.traffic) t.s = away; if (e.rival) { e.rival.s = away; e.rival.speed = 0; }
    e.player.s = Number(o.s); e.player.lat = Number(o.lat ?? 1.75); e.player.speed = Number(o.kmh ?? 0) / 3.6; e.prevSpeed = e.player.speed; e.roll = 0; e.pitch = 0; e.heading = 0; e.driftYaw = 0;
    for (let i = 0; i < 3; i++) { e.setTouchInput({ steer: 0, throttle: 0, brake: Number(o.brake ?? 0) }); e.update(1 / 60); } }
  if (o.steer !== undefined) e.carBody.userData.wheels[0].rotation.y = Number(o.steer);
}, opt);
for (const [name, cam, aim, [fov]] of shots) {
  const t = Date.now();
  const r = await page.evaluate(({ cam, aim, fov, probe }) => {
    const e = window.__grnEngine, T = window.__grnThree, b = e.carBody; b.updateMatrixWorld(true);
    const c = e.camera; c.position.copy(b.localToWorld(new T.Vector3(...cam))); c.lookAt(b.localToWorld(new T.Vector3(...aim))); c.fov = fov; c.updateProjectionMatrix(); c.updateMatrixWorld(true);
    e.updateBeamVisibility?.();
    if (probe) { while (e.probeFace !== 0) e.renderProbe(); for (let i = 0; i < 6; i++) e.renderProbe(); }
    e.composer.render(); e.composer.render();
    return { png: e.renderer.domElement.toDataURL("image/png"), size: e.renderer.getDrawingBufferSize(new T.Vector2()).toArray(), tris: e.renderer.info.render.triangles, calls: e.renderer.info.render.calls };
  }, { cam, aim, fov, probe: shots[0][0] === name });
  writeFileSync(`shot-${name}.png`, Buffer.from(r.png.split(",")[1], "base64")); console.log(`${name}  ${((Date.now() - t) / 1000).toFixed(1)} s  ${r.size.join("x")}`);
}
process.exit(0);
