const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"] });
  const page = await b.newPage({ viewport: { width: 960, height: 540 } });
  const errs = []; page.on("pageerror", e => errs.push(String(e).slice(0, 160)));
  page.setDefaultTimeout(240000);
  await page.goto("http://localhost:3000/race", { waitUntil: "networkidle", timeout: 240000 });
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
  await page.reload({ waitUntil: "networkidle" });
  await page.click("text=START ENGINE");
  await page.waitForFunction(() => !!window.__grnEngine, null, { timeout: 240000 });
  for (const car of process.argv.slice(3)) {
    await page.evaluate((car) => {
      localStorage.setItem("gulf-road-nights-garage", JSON.stringify({ car, cars: [car], owned: [], kd: 99999, equipped: { paint: "paint-red", glow: "glow-none" } }));
      window.__grnEngine.applyGarage();
    }, car);
    await page.waitForFunction(() => window.__grnEngine.carBody?.userData?.wholeCarVerdict, null, { timeout: 120000 }).catch(() => {});
    await page.waitForTimeout(2500);
    const v = await page.evaluate(() => { const u = window.__grnEngine.carBody.userData; return { v: u.wholeCarVerdict, w: u.wholeCar, R: +(u.wheelR || 0).toFixed(2) }; });
    console.log(car, JSON.stringify(v));
    await page.screenshot({ path: `${process.argv[2]}/game-${car}.png` });
  }
  console.log("errors", errs.length, errs.slice(0, 2).join(" | "));
  await b.close();
})().catch(e => { console.error("FAIL", e.message.slice(0, 250)); process.exit(1); });
