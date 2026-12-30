import { createRequire } from "node:module";
import { writeFileSync, mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const OUT = process.argv[2]; mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage", "--force-color-profile=srgb"] });
const page = await browser.newPage({ viewport: { width: 2560, height: 1440 } });
page.setDefaultTimeout(600000);
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
for (const glow of ["glow-cyan", "glow-red"]) {
  await page.evaluate((glow) => {
    localStorage.clear();
    localStorage.setItem("gulf-road-nights-onboarded", "2");
    localStorage.setItem("gulf-road-nights-coach", "3");
    localStorage.setItem("gulf-road-nights-settings", JSON.stringify({ sky: "night" }));
    localStorage.setItem("gulf-road-nights-garage", JSON.stringify({
      kd: 60000, car: "black-demon", cars: ["black-demon"],
      builds: { "black-demon": { owned: [glow], equipped: { paint: "paint-white", glow } } },
    }));
  }, glow);
  await page.reload({ waitUntil: "networkidle" });
  await page.click("text=START ENGINE");
  await page.waitForFunction(() => !!window.__grnDebug && !!window.__grnEngine.track, null, { timeout: 600000 });
  await page.waitForTimeout(3000);
  const png = await page.evaluate(() => {
    const THREE = window.__grnThree, e = window.__grnEngine, track = e.track;
    e.setPaused(true); e.applyQualityTier("high");
    e.timeReal = false; e.timeCycling = false; e.setExposure(0, false);
    e.timeHours = 2.5; e.world.setTimeOfDay(2.5); e.applyDaylight();
    const S_AT = 1000;
    e.player.s = S_AT; e.player.lat = 0; e.player.speed = 0;
    for (let i = 0; i < 40; i++) { e.setTouchInput({ throttle: 0, brake: 0, steer: 0 }); e.update(1 / 60); e.player.s = S_AT; e.player.speed = 0; e.player.lat = 0; }
    const P = new THREE.Vector3(); track.pointAt(S_AT, P);
    const side = new THREE.Vector3(); track.sideAt(S_AT, side);
    const C = new THREE.Vector3(P.x + side.x * 5.5, 0.9, P.z + side.z * 5.5);
    e.camera.position.copy(C);
    e.camera.lookAt(P.x, 0.2, P.z);
    e.camera.fov = 50; e.camera.updateProjectionMatrix();
    for (let i = 0; i < 3; i++) e.composer.render();
    return e.renderer.domElement.toDataURL("image/png");
  });
  writeFileSync(`${OUT}/underglow-${glow}.png`, Buffer.from(png.split(",")[1], "base64"));
  console.log(glow, "ok");
}
await browser.close();
