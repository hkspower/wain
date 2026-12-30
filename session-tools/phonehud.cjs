const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); p.setDefaultTimeout(1400000);
  await p.goto("http://localhost:3000/race", { waitUntil: "networkidle", timeout: 1400000 });
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
  await p.reload({ waitUntil: "networkidle" });
  await p.click("text=START ENGINE");
  await p.waitForFunction(() => !!window.__grnEngine, null, { timeout: 1400000 });
  await p.waitForTimeout(5000);
  await p.screenshot({ path: process.argv[2] + "/phone-hud.png" });
  await b.close();
})().catch(e => { console.error("FAIL", e.message.slice(0, 200)); process.exit(1); });
