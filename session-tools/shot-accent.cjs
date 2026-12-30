const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
  const pages = [["en", "/en"], ["explore", "/en/explore"], ["place", "/en/places/kuwait-towers"], ["ar", "/"], ["about", "/en/about"]];
  for (const [n, p] of pages) for (const [vw, w] of [["m", 390], ["d", 1280]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: w < 500 ? 2 : 1 });
    const pg = await ctx.newPage();
    await pg.goto("http://localhost:3020" + p, { waitUntil: "networkidle", timeout: 120000 }).catch(() => {});
    await pg.screenshot({ path: `${process.env.S}/acc-${n}-${vw}.png` });
    await ctx.close();
  }
  await b.close();
})();
