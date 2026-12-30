const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
  const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage(); p.setDefaultTimeout(600000);
  await p.goto("http://localhost:3000/race", { waitUntil: "networkidle", timeout: 600000 });
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
  await p.reload({ waitUntil: "networkidle" });
  await p.click("text=START ENGINE");
  await p.waitForFunction(() => !!window.__grnEngine, null, { timeout: 600000 });
  for (const car of process.argv.slice(3)) {
    await p.evaluate((car) => {
      localStorage.setItem("gulf-road-nights-garage", JSON.stringify({ car, cars: [car], owned: [], kd: 99999, equipped: { paint: "paint-white", glow: "glow-none" } }));
      window.__grnEngine.applyGarage();
    }, car);
    await p.waitForFunction((car) => window.__grnEngine.carBody?.userData?.wholeCar === undefined || window.__grnEngine.carBody?.userData?.wholeCarVerdict, car, { timeout: 180000 }).catch(() => {});
    await p.waitForTimeout(6000);
    await p.screenshot({ path: `${process.argv[2]}/ingame-${car}.png` });
    console.log("shot", car);
  }
  await b.close();
})().catch(e => { console.error("FAIL", e.message.slice(0, 250)); process.exit(1); });
