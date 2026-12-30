const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
  const pages = [["home", "/en"], ["explore", "/en/explore"], ["place", "/en/places/kuwait-towers"], ["arplace", "/places/kuwait-towers"], ["arexplore", "/explore"], ["nf", "/en/nope"], ["about", "/en/about"]];
  for (const [n, p] of pages) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
    const pg = await ctx.newPage();
    await pg.goto("http://localhost:3000" + p, { waitUntil: "networkidle", timeout: 120000 }).catch(() => {});
    await pg.screenshot({ path: `${process.env.S}/ico-${n}.png` });
    await ctx.close();
  }
  await b.close();
})();
