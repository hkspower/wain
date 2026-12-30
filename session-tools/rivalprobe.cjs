const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
  const page = await b.newPage({ viewport: { width: 640, height: 360 } });
  page.setDefaultTimeout(400000);
  await page.goto("http://localhost:3020/race", { waitUntil: "networkidle", timeout: 400000 });
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
  await page.reload({ waitUntil: "networkidle" });
  await page.click("text=START ENGINE");
  await page.waitForFunction(() => !!window.__grnEngine, null, { timeout: 400000 });
  await page.evaluate(() => window.__grnEngine.spawnRival());
  await page.waitForTimeout(6000);
  const v = await page.evaluate(() => { const e = window.__grnEngine; const m = e.rival?.mesh; if (!m) return "no rival"; const u = m.userData; let meshes = 0; m.traverse(o => { if (o.isMesh) meshes++; }); return { whole: u.wholeCar, verdict: u.wholeCarVerdict, meshes, scale: [m.scale.x, m.scale.y, m.scale.z], visible: m.visible, pos: [m.position.x | 0, m.position.y, m.position.z | 0], kids: m.children.length, wheelR: u.wheelR }; });
  console.log(JSON.stringify(v));
  await b.close();
})().catch(e => { console.error("FAIL", e.message.slice(0, 200)); process.exit(1); });
