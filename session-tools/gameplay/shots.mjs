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
const png = await page.evaluate(() => {
  const e = window.__grnEngine;
  e.setPaused(true); e.applyQualityTier("high");
  e.timeReal = false; e.timeCycling = false; e.setExposure(0, false);
  e.timeHours = 19; e.world.setTimeOfDay(19); e.applyDaylight();
  const S_AT = 2000;
  // Traffic a few car lengths ahead in the player's lane and the next lane; the rival beside.
  const ahead = e.traffic.slice(0, 3);
  ahead.forEach((t, i) => { t.s = e.track.wrap(S_AT + 22 + i * 14); t.lat = i === 1 ? 1.75 : -1.75; t.speed = 22; });
  if (e.rival) { e.rival.s = e.track.wrap(S_AT + 9); e.rival.lat = -1.75; e.rival.speed = 25; }
  for (let i = 0; i < 90; i++) {
    e.player.s = S_AT; e.player.lat = 0; e.player.speed = 25;
    e.setTouchInput({ throttle: 0.4, brake: 0, steer: 0 });
    ahead.forEach((t, k) => { t.s = e.track.wrap(t.s + 25 / 60); });
    e.update(1 / 60);
  }
  for (let i = 0; i < 3; i++) e.composer.render();
  return e.renderer.domElement.toDataURL("image/png");
});
writeFileSync(`${OUT}/gameplay-traffic.png`, Buffer.from(png.split(",")[1], "base64"));
console.log("ok");
await browser.close();
