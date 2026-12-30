const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ args: ["--no-sandbox"] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  p.setDefaultTimeout(60000);
  const hub = [], errs = [];
  p.on("request", (r) => { if (r.url().includes("8787")) hub.push(r.url()); });
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 120)); });
  await p.goto("http://localhost:3100/race", { waitUntil: "networkidle" });
  await p.waitForTimeout(3000);
  console.log("requests to 8787:", hub.length, hub.slice(0, 3));
  console.log("console errors:", errs.length, errs.slice(0, 3));
  await b.close();
})().catch((e) => { console.error("FAIL", e.message.slice(0, 200)); process.exit(1); });
