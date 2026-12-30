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
// Shuwaikh Residential starts where Ras Al-Ard ends (COAST_END_M = 3423 m). Block 1 is the first stretch.
const S0 = 3423, BLOCK_S = S0 + 90;
const VIEWS = [["street", null], ["side", 70]];
for (const [name, lat] of VIEWS) {
  const png = await page.evaluate(([S0, BLOCK_S, lat]) => {
    const THREE = window.__grnThree, e = window.__grnEngine, track = e.track;
    e.setPaused(true); e.applyQualityTier("high");
    e.timeReal = false; e.timeCycling = false; e.setExposure(0, false);
    e.timeHours = 2.5; e.world.setTimeOfDay(2.5); e.applyDaylight();
    e.player.s = BLOCK_S; e.player.lat = 0; e.player.speed = 0; e.heading = 0; e.steerSmooth = 0; e.driftYaw = 0; e.slipVel = 0; e.shake = 0;
    for (let i = 0; i < 60; i++) { e.setTouchInput({ throttle: 0, brake: 0, steer: 0 }); e.update(1 / 60); e.player.s = BLOCK_S; e.player.speed = 0; e.player.lat = 0; }
    if (lat !== null) {
      const P = new THREE.Vector3(); track.pointAt(BLOCK_S, P);
      const side = new THREE.Vector3(); track.sideAt(BLOCK_S, side);
      const A = new THREE.Vector3(); track.pointAt(BLOCK_S + 30, A);
      const C = new THREE.Vector3(P.x + side.x * lat, 22, P.z + side.z * lat);
      e.camera.position.copy(C);
      e.camera.lookAt(P.x, 12, P.z);
      e.camera.fov = 48; e.camera.updateProjectionMatrix();
    }
    for (let i = 0; i < 3; i++) e.composer.render();
    return e.renderer.domElement.toDataURL("image/png");
  }, [S0, BLOCK_S, lat]);
  writeFileSync(`${OUT}/shuwaikh-block1-${name}.png`, Buffer.from(png.split(",")[1], "base64"));
  console.log(name, "ok");
}
await browser.close();
