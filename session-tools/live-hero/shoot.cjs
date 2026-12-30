const { chromium } = require("playwright");
const out = process.argv[2];
const BASE = "https://www.nightracergame.com";
(async () => {
  const b = await chromium.launch();
  for (const [name, url, w, h, dpr] of [["en-phone", "/en", 390, 844, 3], ["ar-phone", "/", 390, 844, 3], ["en-desktop", "/en", 1280, 800, 2]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    const p = await ctx.newPage();
    const res = await p.goto(BASE + url + "?v=" + Date.now(), { waitUntil: "networkidle", timeout: 60000 });
    const ok = p.getByRole("button", { name: /^(OK|حسنا)$/ });
    if (await ok.count()) await ok.first().click().catch(() => {});
    await p.waitForTimeout(700);
    await p.screenshot({ path: `${out}/${name}.png` });
    console.log(name, res.status(), p.url().split("?")[0]);
    await ctx.close();
  }
  await b.close();
})().catch((e) => { console.error("SHOOT FAILED", e.message); process.exit(1); });
