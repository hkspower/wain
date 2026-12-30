const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage(); p.setDefaultTimeout(400000);
  await p.goto("http://localhost:3000/race", { waitUntil: "networkidle", timeout: 400000 });
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
  await p.reload({ waitUntil: "networkidle" });
  await p.click("text=START ENGINE");
  await p.waitForFunction(() => !!window.__grnEngine, null, { timeout: 400000 });
  await p.waitForTimeout(4000);
  await p.keyboard.down("ArrowUp");
  await p.waitForTimeout(6000);
  await p.keyboard.up("ArrowUp");
  await p.waitForTimeout(1000);
  await p.screenshot({ path: process.argv[2] + "/hud-desktop.png" });
  console.log("hud desktop ok");
  await b.close();
})().catch(e => { console.error("FAIL", e.message.slice(0, 300)); process.exit(1); });
