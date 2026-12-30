import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const OUT = process.argv[2];
const browser = await chromium.launch({ args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage", "--force-color-profile=srgb"] });
for (const [w, h] of [[1280, 800], [390, 844]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: w < 500 ? 2 : 1 });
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
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${OUT}/game-${w}.png` });
  await page.evaluate(() => window.__grnInvite({ from: 2, name: "Badr", tag: "KW", wager: 200 }));
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/match-request-${w}.png` });
  console.log(w, "ok");
  await page.close();
}
await browser.close();
