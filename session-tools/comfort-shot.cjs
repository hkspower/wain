const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--use-gl=angle","--enable-webgl","--no-sandbox","--disable-dev-shm-usage"] });
  const S = process.env.S;
  for (const mode of ["dark", "light"]) {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto("http://localhost:3000/race", { waitUntil: "domcontentloaded", timeout: 300000 });
    await page.evaluate((m) => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded","2"); localStorage.setItem("gulf-road-nights-coach","3"); localStorage.setItem("gulf-road-nights-settings", JSON.stringify({ comfort: m })); }, mode);
    await page.reload({ waitUntil: "networkidle", timeout: 300000 });
    await page.waitForTimeout(3000);
    await page.screenshot({ path: `${S}/comfort-${mode}-menu.png` });
    // settings
    await page.click('button[aria-label="Settings"]', { timeout: 120000 }).catch(e => console.log("settings click:", e.message.slice(0,80)));
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${S}/comfort-${mode}-settings.png` });
    console.log(mode, "errors:", errs.length, errs.slice(0,2).join(" | "));
    await ctx.close();
  }
  await b.close();
})();
