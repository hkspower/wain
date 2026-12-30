// Render the Gulf Road at night from the default chase camera, paused.
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
const OUT = process.env.OUT;
mkdirSync(OUT, { recursive: true });
const C = [process.env.CHROME_PATH, "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome", "/usr/bin/chromium"].filter(Boolean);
const exe = C.find((p) => existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"] });
for (const [w, h, tag] of [[1280, 640, "d"]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.setDefaultTimeout(180000);
  await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
  await page.reload({ waitUntil: "networkidle" });
  await page.click("text=START ENGINE");
  await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 180000 });
  await page.waitForTimeout(3000);
  await page.evaluate(() => { const e = window.__grnEngine; e.setPaused(true); e.timeHours = 13; e.world.setTimeOfDay(13); e.player.s = 3240; e.player.lat = 0; });
  await page.waitForTimeout(1500);
  const d = await page.evaluate(() => {
    const e = window.__grnEngine;
    if (e.composer) e.composer.render(); else e.renderer.render(e.scene ?? e.world.scene, e.camera);
    return e.renderer.domElement.toDataURL("image/png");
  });
  writeFileSync(`${OUT}/canal-${tag}.png`, Buffer.from(d.split(",")[1], "base64"));
  console.log("SHOT", `${OUT}/canal-${tag}.png`);
  await page.close();
}
await browser.close();
