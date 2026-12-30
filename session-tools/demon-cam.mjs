import { chromium } from "playwright-core";
const S = process.argv[2];
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--use-gl=angle","--enable-webgl","--no-sandbox"], headless: true });
for (const [w,h,tag] of [[1280,720,"desk"],[390,844,"phone"]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.setDefaultTimeout(180000);
  await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded","2"); localStorage.setItem("gulf-road-nights-coach","3");
    localStorage.setItem("gulf-road-nights-garage", JSON.stringify({ car: "black-demon", cars: ["black-demon"], kd: 99999, builds: {} })); });
  await page.reload({ waitUntil: "networkidle" });
  await page.click("text=START ENGINE");
  await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 120000 });
  await page.evaluate(() => { const e = window.__grnEngine; e.setPaused(false); });
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(6000);
  await page.screenshot({ path: `${S}/drive/demon-${tag}-straight.png` });
  await page.keyboard.down("ArrowLeft");
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${S}/drive/demon-${tag}-left.png` });
  await page.close();
}
await browser.close();
