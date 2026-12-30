import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const OUT = process.argv[2];
const browser = await chromium.launch({ args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"] });
for (const [w, h, dsf] of [[1280, 800, 1], [390, 844, 2]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dsf });
  page.setDefaultTimeout(300000);
  await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(2500);
  await page.getByText("HOW TO PLAY", { exact: false }).first().click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/howto-${w}.png` });
  console.log(w, "ok");
  await page.close();
}
await browser.close();
