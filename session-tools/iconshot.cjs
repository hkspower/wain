const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ args: ["--no-sandbox"] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  p.setDefaultTimeout(240000);
  for (const [name, url] of [["explore", "/en/explore"], ["place", "/en/places/tower"]]) {
    await p.goto("http://localhost:3000" + url, { waitUntil: "networkidle", timeout: 240000 }).catch(e => console.log("nav", name, e.message.slice(0,80)));
    await p.waitForTimeout(1500);
    await p.screenshot({ path: process.argv[2] + `/${name}.png` });
    const info = await p.evaluate(() => [...document.querySelectorAll("svg")].slice(0, 40).map(s => { const r = s.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }).filter(x => x[0] > 0));
    console.log(name, JSON.stringify(info.slice(0, 12)));
  }
  await b.close();
})().catch(e => { console.error("FAIL", e.message.slice(0, 200)); process.exit(1); });
