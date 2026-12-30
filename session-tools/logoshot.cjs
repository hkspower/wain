const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
  for (const [name, vp] of [["desk", { width: 1280, height: 800 }], ["phone", { width: 390, height: 800 }]]) {
    const page = await b.newPage({ viewport: vp });
    page.setDefaultTimeout(240000);
    await page.goto("http://localhost:3000/race", { waitUntil: "domcontentloaded" });
    await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: process.argv[2] + `/splash-${name}.png` });
    await page.waitForSelector("text=START ENGINE", { timeout: 240000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: process.argv[2] + `/menu-${name}.png` });
    await page.close();
  }
  await b.close();
})().catch(e => { console.error("FAIL", e.message.slice(0, 200)); process.exit(1); });
