const { chromium } = require("playwright");
const out = process.argv[2];
(async () => {
  const b = await chromium.launch();
  for (const [name, url, w, h, dpr] of [
    ["en-desktop", "/en", 1280, 800, 2], ["ar-desktop", "/", 1280, 800, 2],
    ["en-phone", "/en", 390, 844, 3], ["ar-phone", "/", 390, 844, 3],
    ["en-wide", "/en", 1920, 1080, 1], ["en-tablet", "/en", 820, 1180, 1], ["en-phone-land", "/en", 844, 390, 2],
  ]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    await ctx.addInitScript(() => { try { localStorage.setItem("cookie-notice", "1"); } catch {} });
    const p = await ctx.newPage();
    const errs = [];
    p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
    await p.goto("http://localhost:3000" + url, { waitUntil: "networkidle" });
    await p.waitForTimeout(600);
    await p.screenshot({ path: `${out}/${name}.png` });
    const info = await p.evaluate(() => {
      const s = document.querySelector("section svg image");
      const sec = document.querySelector("section");
      const r = s.getBoundingClientRect(), q = sec.getBoundingClientRect();
      return { badge: [Math.round(r.width), Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)], hero: [Math.round(q.width), Math.round(q.height), Math.round(q.left + q.width / 2), Math.round(q.top + q.height / 2)], scrollW: document.documentElement.scrollWidth, h1: document.querySelector("h1")?.textContent, preload: !!document.querySelector('link[rel=preload][as=image]') };
    });
    console.log(name, JSON.stringify(info), errs.length ? "ERRORS " + errs.slice(0, 2).join(" | ") : "no console errors");
    await ctx.close();
  }
  await b.close();
})();
