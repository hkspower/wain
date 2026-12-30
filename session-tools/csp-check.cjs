const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox", "--autoplay-policy=no-user-gesture-required"] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage(); p.setDefaultTimeout(300000);
  const csp = [], failed = [];
  p.on("console", (m) => { const t = m.text(); if (/Content Security Policy|Refused to|CSP/i.test(t)) csp.push(`[${m.type()}] ${t.slice(0, 220)}`); });
  p.on("requestfailed", (r) => failed.push(`${r.failure()?.errorText} ${r.url().slice(0, 140)}`));
  p.on("response", (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url().slice(0, 140)}`); });
  for (const path of ["/", "/en", "/race"]) {
    await p.goto(`http://localhost:3100${path}`, { waitUntil: "networkidle", timeout: 300000 });
    console.log(path, "loaded, title:", await p.title());
  }
  await p.goto("http://localhost:3100/race", { waitUntil: "networkidle" });
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
  await p.reload({ waitUntil: "networkidle" });
  await p.click("text=START ENGINE");
  await p.waitForFunction(() => !!window.__grnEngine, null, { timeout: 300000 });
  await p.waitForTimeout(5000);
  const fontsOk = await p.evaluate(() => document.fonts.status);
  console.log("engine up; document.fonts:", fontsOk);
  console.log("CSP messages:", csp.length ? csp.join("\n") : "none");
  console.log("failed/4xx:", failed.length ? failed.slice(0, 15).join("\n") : "none");
  await b.close();
})().catch((e) => { console.error("FAIL", e.message.slice(0, 300)); process.exit(1); });
