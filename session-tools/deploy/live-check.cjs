const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  p.setDefaultTimeout(120000);
  const bad = [], errs = [];
  p.on("response", (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url().slice(0, 120)}`); });
  p.on("pageerror", (e) => errs.push(e.message.slice(0, 160)));
  p.on("console", (m) => { if (m.type() === "error") errs.push("console: " + m.text().slice(0, 160)); });
  await p.goto("https://www.nightracergame.com/race", { waitUntil: "networkidle", timeout: 120000 });
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
  await p.reload({ waitUntil: "networkidle" });
  try { await p.click("text=START ENGINE", { timeout: 60000 }); } catch (e) { errs.push("no START ENGINE: " + e.message.slice(0, 80)); }
  await p.waitForTimeout(25000);
  const started = await p.evaluate(() => !!window.__grnDebug).catch(() => false);
  console.log("engine debug present:", started);
  console.log("HTTP failures:", bad.length); bad.slice(0, 15).forEach((x) => console.log("  " + x));
  console.log("errors:", errs.length); errs.slice(0, 10).forEach((x) => console.log("  " + x));
  await p.screenshot({ path: process.argv[2] });
  await b.close();
})().catch((e) => { console.error("FAIL", e.message.slice(0, 300)); process.exit(1); });
