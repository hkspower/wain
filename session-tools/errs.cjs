const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); p.setDefaultTimeout(200000);
  const errs = [];
  p.on("pageerror", e => errs.push("PAGE " + String(e).slice(0, 300)));
  p.on("console", m => { if (m.type() === "error") errs.push("CONSOLE " + m.text().slice(0, 300)); });
  await p.goto("http://localhost:3000/race", { waitUntil: "load", timeout: 200000 });
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
  await p.reload({ waitUntil: "load" });
  await p.waitForTimeout(20000);
  console.log(JSON.stringify(errs.slice(0, 6), null, 1));
  console.log("startBtn", await p.locator("text=START ENGINE").count());
  await b.close();
})().catch(e => { console.error("FAIL", e.message.slice(0, 200)); process.exit(1); });
