// The Black Demon's exhaust tips, read from the running game (cars.ts
// exhaustTips), for tools/blender/render_backfire.py.
//
//   npm run dev
//   node tools/shots/backfire-tips.mjs <out.json>

import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch({ args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"] });
const page = await browser.newPage({ viewport: { width: 900, height: 520 } });
page.setDefaultTimeout(600000);
await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
await page.reload({ waitUntil: "networkidle" });
await page.click("text=START ENGINE");
await page.waitForFunction(() => !!window.__grnEngine?.carBody?.userData?.exhaustTips, null, { timeout: 600000 });
const r = await page.evaluate(() => {
  const e = window.__grnEngine;
  const tips = e.carBody.userData.exhaustTips.map((v) => [v.x, v.y, v.z]);
  const dims = e.carBody.userData.dims ?? null;
  return { tips, dims, car: e.carBody.userData.carId ?? null };
});
writeFileSync(process.argv[2], JSON.stringify(r, null, 1));
console.log(JSON.stringify(r).slice(0, 400));
await browser.close();
