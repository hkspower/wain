const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
  const page = await b.newPage({ viewport: { width: 960, height: 540 } });
  page.setDefaultTimeout(400000);
  await page.goto("http://localhost:3000/race", { waitUntil: "networkidle", timeout: 400000 });
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
  await page.reload({ waitUntil: "networkidle" });
  await page.click("text=START ENGINE");
  await page.waitForFunction(() => !!window.__grnEngine, null, { timeout: 400000 });
  for (const car of process.argv.slice(3)) {
    await page.evaluate((car) => {
      localStorage.setItem("gulf-road-nights-garage", JSON.stringify({ car, cars: [car], owned: [], kd: 99999, equipped: { paint: "paint-white", glow: "glow-none" } }));
      window.__grnEngine.applyGarage();
    }, car);
    await page.waitForFunction(() => window.__grnEngine.carBody?.userData?.wholeCarVerdict, null, { timeout: 120000 }).catch(() => {});
    await page.waitForTimeout(3000);
    const v = await page.evaluate(() => {
      const u = window.__grnEngine.carBody.userData;
      return { v: u.wholeCarVerdict, wheelR: +(u.wheelR || 0).toFixed(3), wheels: u.wheels.map((g) => { let sp = null, meshes = 0; g.traverse((o) => { if (o.userData.spokes !== undefined) sp = o.userData.spokes; if (o.isMesh) meshes++; }); return { sp, meshes, y: +g.position.y.toFixed(2) }; }) };
    });
    console.log(car, JSON.stringify(v));
    await page.screenshot({ path: `${process.argv[2]}/${car}.png` });
  }
  await b.close();
})().catch(e => { console.error("FAIL", e.message.slice(0, 250)); process.exit(1); });
