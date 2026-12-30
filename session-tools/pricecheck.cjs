const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ args: ["--no-sandbox"] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage(); p.setDefaultTimeout(240000);
  await p.goto("http://localhost:3000/en/explore", { waitUntil: "networkidle", timeout: 240000 });
  await p.evaluate(() => { const c = document.querySelector('[role="img"][aria-label^="Price level"]'); if (c) c.closest("a, article, div")?.scrollIntoView({ block: "center" }); });
  await p.waitForTimeout(800);
  const el = p.locator('[aria-label^="Price level"]').first();
  await el.screenshot({ path: process.argv[2] + "/price.png", timeout: 60000 }).catch(e => console.log("no price", e.message.slice(0,80)));
  console.log(await el.count());
  await b.close();
})().catch(e => { console.error("FAIL", e.message.slice(0, 200)); process.exit(1); });
