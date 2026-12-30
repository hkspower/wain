// In-game night captures of each bridge: an approach view, and the view under it.
import { createRequire } from "node:module";
import { writeFileSync, mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const OUT = process.argv[2]; mkdirSync(OUT, { recursive: true });
const BRIDGES = [["overpass-640", 640], ["overpass-2180", 2180], ["canal-3300", 3300], ["overpass-4180", 4180], ["overpass-6250", 6250], ["overpass-7720", 7720]];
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
await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 600000 });
await page.waitForTimeout(3000);
for (const [name, s] of BRIDGES) {
  for (const [view, at] of [["approach", s - 45], ["under", s]]) {
    const png = await page.evaluate(([at]) => {
      const e = window.__grnEngine;
      e.setPaused(true); e.applyQualityTier("high");
      e.timeReal = false; e.timeCycling = false; e.setExposure(0, false);
      e.timeHours = 2.5; e.world.setTimeOfDay(2.5); e.applyDaylight();
      const away = () => { const far = e.track.wrap(e.player.s + e.track.length / 2); for (const t of e.traffic) t.s = far; if (e.rival) { e.rival.s = far; e.rival.speed = 0; } };
      e.player.s = at; e.player.lat = 0; e.player.speed = 0; e.heading = 0; e.steerSmooth = 0; e.driftYaw = 0; e.slipVel = 0; e.shake = 0;
      for (let i = 0; i < 60; i++) { away(); e.player.speed = 0; e.setTouchInput({ throttle: 0, brake: 0, steer: 0 }); e.update(1 / 60); e.player.lat = 0; e.player.s = at; }
      for (let i = 0; i < 3; i++) e.composer.render();
      return e.renderer.domElement.toDataURL("image/png");
    }, [at]);
    writeFileSync(`${OUT}/${name}-${view}.png`, Buffer.from(png.split(",")[1], "base64"));
    console.log(name, view, "ok");
  }
}
await browser.close();
