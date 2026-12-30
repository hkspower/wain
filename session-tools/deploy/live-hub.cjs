const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  p.setDefaultTimeout(120000);
  const hub = [], errs = [], bad = [];
  p.on("request", (r) => { if (r.url().includes("8787")) hub.push(r.url()); });
  p.on("response", (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url().slice(0, 100)}`); });
  p.on("pageerror", (e) => errs.push(e.message.slice(0, 120)));
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 120)); });
  await p.goto("https://www.nightracergame.com/race", { waitUntil: "networkidle", timeout: 120000 });
  await p.waitForTimeout(4000);
  console.log("requests to 8787:", hub.length);
  console.log("HTTP failures:", bad.length, bad.slice(0, 3));
  console.log("console errors:", errs.length, errs.slice(0, 3));
  await b.close();
})().catch((e) => { console.error("FAIL", e.message.slice(0, 200)); process.exit(1); });
