import { createRequire } from "node:module";
import { writeFileSync, mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const OUT = process.argv[2]; mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage", "--force-color-profile=srgb"] });
const page = await browser.newPage({ viewport: { width: 2560, height: 1440 } });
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
await page.waitForFunction(() => !!window.__grnDebug && !!window.__grnEngine.track && !!window.__grnEngine.rival, null, { timeout: 600000 });
await page.waitForTimeout(3000);
for (const view of ["chase", "side"]) {
  const png = await page.evaluate((view) => {
    const THREE = window.__grnThree, e = window.__grnEngine, track = e.track;
    e.setPaused(true); e.applyQualityTier("high");
    e.timeReal = false; e.timeCycling = false; e.setExposure(0, false);
    e.timeHours = 2.5; e.world.setTimeOfDay(2.5); e.applyDaylight();
    const S_AT = 1000;
    const far = track.wrap(S_AT + track.length / 2);
    for (const t of e.traffic) t.s = far;
    for (let i = 0; i < 80; i++) {
      for (const t of e.traffic) t.s = far;
      e.player.s = S_AT; e.player.lat = -1.75; e.player.speed = 30;
      e.rival.s = track.wrap(S_AT + 1.5); e.rival.lat = 1.75; e.rival.speed = 30;
      e.setTouchInput({ throttle: 0.6, brake: 0, steer: 0 });
      e.update(1 / 60);
    }
    if (view === "side") {
      const P = new THREE.Vector3(); track.pointAt(S_AT, P);
      const N = new THREE.Vector3(); track.sideAt(S_AT, N);
      const T = new THREE.Vector3(); track.tangentAt(S_AT, T);
      const C = new THREE.Vector3(P.x + N.x * 9 + T.x * -3, 1.3, P.z + N.z * 9 + T.z * -3);
      e.camera.position.copy(C); e.camera.lookAt(P.x, 0.7, P.z); e.camera.fov = 45; e.camera.updateProjectionMatrix();
    }
    for (let i = 0; i < 3; i++) e.composer.render();
    return e.renderer.domElement.toDataURL("image/png");
  }, view);
  writeFileSync(`${OUT}/rival-${view}.png`, Buffer.from(png.split(",")[1], "base64"));
  console.log(view, "ok");
}
await browser.close();
