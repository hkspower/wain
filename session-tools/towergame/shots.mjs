// In-game night views of Kuwait Towers, from the road side, aimed up at them.
import { createRequire } from "node:module";
import { writeFileSync, mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const OUT = process.argv[2]; mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage", "--force-color-profile=srgb"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.setDefaultTimeout(600000);
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem("gulf-road-nights-onboarded", "2");
  localStorage.setItem("gulf-road-nights-coach", "3");
  localStorage.setItem("gulf-road-nights-settings", JSON.stringify({ sky: "night" }));
});
await page.reload({ waitUntil: "networkidle" });
await page.click("text=START ENGINE");
await page.waitForFunction(() => !!window.__grnDebug && !!window.__grnEngine.track, null, { timeout: 600000 });
await page.waitForTimeout(3000);
const VIEWS = [["wide", 330, 15, 40], ["close", 180, 10, 50], ["night-low", 260, 4, 35]];
for (const [name, dist, height, fov] of VIEWS) {
  const png = await page.evaluate(([dist, height, fov]) => {
    const THREE = window.__grnThree, e = window.__grnEngine;
    e.setPaused(true); e.applyQualityTier("high");
    e.timeReal = false; e.timeCycling = false; e.setExposure(0, false);
    e.timeHours = 2.5; e.world.setTimeOfDay(2.5); e.applyDaylight();
    e.player.s = 1500; e.player.lat = 0; e.player.speed = 0; e.heading = 0; e.steerSmooth = 0; e.driftYaw = 0; e.slipVel = 0; e.shake = 0;
    const track = e.track;
    const p0 = new THREE.Vector3(); track.pointAt(117, p0);
    const side = new THREE.Vector3(); track.sideAt(117, side);
    const P = new THREE.Vector3(p0.x + side.x * -95, 0, p0.z + side.z * -95);
    const R = new THREE.Vector3(); e.track.pointAt(117, R);
    const d = new THREE.Vector3(R.x - P.x, 0, R.z - P.z).normalize();
    const C = new THREE.Vector3(P.x + d.x * dist, P.y + height, P.z + d.z * dist);
    for (let i = 0; i < 6; i++) { e.setTouchInput({ throttle: 0, brake: 0, steer: 0 }); e.update(1 / 60); e.player.s = 1500; e.player.speed = 0; }
    e.camera.position.copy(C);
    e.camera.lookAt(P.x, P.y + 80, P.z);
    e.camera.fov = fov; e.camera.updateProjectionMatrix();
    for (let i = 0; i < 3; i++) e.composer.render();
    return e.renderer.domElement.toDataURL("image/png");
  }, [dist, height, fov]);
  writeFileSync(`${OUT}/kuwait-towers-${name}.png`, Buffer.from(png.split(",")[1], "base64"));
  console.log(name, "ok");
}
await browser.close();
