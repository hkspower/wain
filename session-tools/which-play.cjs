const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const pg = await ctx.newPage();
  await pg.goto("http://localhost:3000/en", { waitUntil: "networkidle", timeout: 180000 });
  const r = await pg.evaluate(() => [...document.querySelectorAll("a")].filter(a => /Play/.test(a.innerText) && a.getBoundingClientRect().width < 40).map(a => ({ cls: a.className, html: a.outerHTML.slice(0, 220), w: a.getBoundingClientRect().width, h: a.getBoundingClientRect().height, ms: getComputedStyle(a).minWidth, pad: getComputedStyle(a).padding, fs: getComputedStyle(a).fontSize })));
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
