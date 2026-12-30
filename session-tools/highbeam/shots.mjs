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
await page.waitForFunction(() => !!window.__grnDebug && !!window.__grnEngine.track, null, { timeout: 600000 });
await page.waitForTimeout(3000);
for (const [name, on] of [["low-beam", false], ["high-beam", true]]) {
  const png = await page.evaluate((on) => {
    const e = window.__grnEngine;
    e.setPaused(true); e.applyQualityTier("high");
    e.timeReal = false; e.timeCycling = false; e.setExposure(0, false);
    e.timeHours = 2.5; e.world.setTimeOfDay(2.5); e.applyDaylight();
    e.setHighBeam(on);
    const S_AT = 1000;
    for (let i = 0; i < 90; i++) {
      e.player.s = S_AT; e.player.lat = 0; e.player.speed = 22;
      e.setTouchInput({ throttle: 0, brake: 0, steer: 0 });
      e.update(1 / 60);
    }
    const THREE = window.__grnThree, track = e.track;
    const P = new THREE.Vector3(); track.pointAt(S_AT, P);
    const T = new THREE.Vector3(); track.tangentAt(S_AT, T);
    const N = new THREE.Vector3(); track.sideAt(S_AT, N);
    const C = new THREE.Vector3(P.x + T.x * 5 - N.x * 3.5, 1.1, P.z + T.z * 5 - N.z * 3.5);
    const A = new THREE.Vector3(P.x + T.x * 60, 0.4, P.z + T.z * 60);
    e.camera.position.copy(C); e.camera.lookAt(A); e.camera.fov = 55; e.camera.updateProjectionMatrix();
    for (let i = 0; i < 3; i++) e.composer.render();
    return e.renderer.domElement.toDataURL("image/png");
  }, on);
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(png.split(",")[1], "base64"));
  console.log(name, "ok");
}
await browser.close();
