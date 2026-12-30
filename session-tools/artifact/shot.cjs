const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  for (const [n,w,h] of [["desk",1280,800],["phone",390,844]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    await p.goto("file://" + process.argv[2] + "/hero-preview.html");
    await p.waitForTimeout(300);
    await p.screenshot({ path: process.argv[2] + "/" + n + ".png" });
    await ctx.close();
  }
  await b.close();
})();
