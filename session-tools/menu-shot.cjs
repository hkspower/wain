const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--use-gl=angle","--enable-webgl","--no-sandbox","--disable-dev-shm-usage"] });
  for (const [name, w, h] of [["desktop", 1280, 800], ["phone", 390, 844]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w < 500 ? 2 : 1 });
    const page = await ctx.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto("http://localhost:3000/race", { waitUntil: "networkidle", timeout: 300000 });
    await page.waitForTimeout(4000);
    await page.screenshot({ path: `${process.env.S}/menu-${name}.png` });
    console.log(name, "page errors:", errs.length, errs.slice(0, 2).join(" | "));
    await ctx.close();
  }
  await b.close();
})();
