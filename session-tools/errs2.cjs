const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); p.setDefaultTimeout(600000);
  const errs = [];
  p.on("pageerror", e => errs.push("PAGE " + String(e).slice(0, 400)));
  p.on("console", m => { if (m.type() === "error") errs.push("CONSOLE " + m.text().slice(0, 300)); });
  await p.goto("http://localhost:3000/race", { waitUntil: "load", timeout: 600000 });
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
  await p.reload({ waitUntil: "load" });
  await p.click("text=START ENGINE", { timeout: 600000 });
  for (let i = 0; i < 20; i++) { await p.waitForTimeout(20000); const ok = await p.evaluate(() => !!window.__grnEngine).catch(() => false); if (ok) { console.log("engine up after", (i + 1) * 20, "s"); break; } }
  console.log(JSON.stringify(errs.slice(0, 8), null, 1));
  await b.close();
})().catch(e => { console.error("FAIL", e.message.slice(0, 200)); process.exit(1); });
