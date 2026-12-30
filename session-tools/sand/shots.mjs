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
const S_AT = 1000;
for (const [name, sign] of [["desert-left", -1], ["desert-right", 1]]) {
  const png = await page.evaluate(([S_AT, sign]) => {
    const THREE = window.__grnThree, e = window.__grnEngine, track = e.track;
    e.setPaused(true); e.applyQualityTier("high");
    e.timeReal = false; e.timeCycling = false; e.setExposure(0, false);
    e.timeHours = 2.5; e.world.setTimeOfDay(2.5); e.applyDaylight();
    e.player.s = S_AT; e.player.lat = 0; e.player.speed = 0;
    for (let i = 0; i < 40; i++) { e.setTouchInput({ throttle: 0, brake: 0, steer: 0 }); e.update(1 / 60); e.player.s = S_AT; e.player.speed = 0; e.player.lat = 0; }
    const P = new THREE.Vector3(); track.pointAt(S_AT, P);
    const side = new THREE.Vector3(); track.sideAt(S_AT, side);
    const hw = track.halfWidthAt(S_AT);
    const off = hw + 6;
    const C = new THREE.Vector3(P.x + side.x * off * sign, 2.4, P.z + side.z * off * sign);
    const T = new THREE.Vector3(P.x + side.x * (off + 260) * sign, 2.0, P.z + side.z * (off + 260) * sign);
    e.camera.position.copy(C);
    e.camera.lookAt(T);
    e.camera.fov = 60; e.camera.updateProjectionMatrix();
    for (let i = 0; i < 3; i++) e.composer.render();
    return e.renderer.domElement.toDataURL("image/png");
  }, [S_AT, sign]);
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(png.split(",")[1], "base64"));
  console.log(name, "ok");
}
await browser.close();
