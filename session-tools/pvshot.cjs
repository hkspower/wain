const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  for (const [name, vp, mobile] of [["desk", { width: 1280, height: 720 }, false], ["phone", { width: 390, height: 780 }, true]]) {
    const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile });
    const p = await ctx.newPage();
    const errs = []; p.on("pageerror", e => errs.push(String(e))); p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
    await p.goto("http://localhost:8765/index.html", { waitUntil: "load", timeout: 60000 });
    await p.waitForFunction(() => window.__panoReady === true, null, { timeout: 60000 });
    await p.waitForTimeout(800);
    await p.screenshot({ path: process.argv[2] + `/pv-${name}-1.png` });
    if (!mobile) { await p.mouse.move(640, 360); await p.mouse.down(); await p.mouse.move(340, 330, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(400); }
    const st = await p.evaluate(() => window.__pano());
    console.log(name, JSON.stringify(st), "errors:", errs.length, errs.slice(0, 2).join("|"));
    await p.screenshot({ path: process.argv[2] + `/pv-${name}-2.png` });
    await ctx.close();
  }
  await b.close();
})().catch(e => { console.error("FAIL", e.message); process.exit(1); });
