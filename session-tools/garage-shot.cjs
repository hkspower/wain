const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--use-gl=angle","--enable-webgl","--no-sandbox","--disable-dev-shm-usage"] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.goto("http://localhost:3000/race", { waitUntil: "domcontentloaded", timeout: 300000 });
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded","2"); localStorage.setItem("gulf-road-nights-coach","3"); localStorage.setItem("gulf-road-nights-settings", JSON.stringify({ comfort: "light" })); });
  await page.reload({ waitUntil: "networkidle", timeout: 300000 });
  await page.waitForTimeout(2500);
  await page.click("text=GARAGE", { timeout: 120000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${process.env.S}/garage-light.png` });
  await b.close();
})();
