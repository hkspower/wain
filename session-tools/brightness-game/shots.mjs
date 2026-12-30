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
  localStorage.setItem("gulf-road-nights-settings", JSON.stringify({ sky: "night", brightness: 1.0 }));
});
await page.reload({ waitUntil: "networkidle" });
await page.click("text=START ENGINE");
await page.waitForFunction(() => !!window.__grnDebug && !!window.__grnEngine.track, null, { timeout: 600000 });
await page.waitForTimeout(3000);
for (const b of [0.7, 1.0, 1.5]) {
  await page.evaluate((b) => {
    const e = window.__grnEngine;
    e.setBrightness(b);
  }, b);
  const png = await page.evaluate(() => {
    const e = window.__grnEngine, track = e.track;
    e.setPaused(true); e.applyQualityTier("high");
    e.timeReal = false; e.timeCycling = false; e.setExposure(0, false);
    e.timeHours = 2.5; e.world.setTimeOfDay(2.5); e.applyDaylight();
    const S_AT = 2000;
    for (let i = 0; i < 60; i++) { e.player.s = S_AT; e.player.lat = 0; e.player.speed = 22; e.setTouchInput({ throttle: 0, brake: 0, steer: 0 }); e.update(1 / 60); }
    for (let i = 0; i < 3; i++) e.composer.render();
    return e.renderer.domElement.toDataURL("image/png");
  });
  writeFileSync(`${OUT}/brightness-${b.toFixed(1)}.png`, Buffer.from(png.split(",")[1], "base64"));
  console.log("brightness", b, "ok");
}
await browser.close();
