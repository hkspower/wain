const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
  const pages = [["home-en","/en"],["home-ar","/"],["explore-en","/en/explore"],["explore-ar","/explore"],["place-en","/en/places/kuwait-towers"],["place-ar","/places/kuwait-towers"],["about-en","/en/about"],["about-ar","/about"],["game","/game"]];
  const report = {};
  for (const [name, path] of pages) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const pg = await ctx.newPage();
    await pg.goto("http://localhost:3000" + path, { waitUntil: "networkidle", timeout: 180000 }).catch(() => {});
    await pg.waitForTimeout(800);
    const r = await pg.evaluate(() => {
      const vw = window.innerWidth;
      const out = { overflowPx: document.documentElement.scrollWidth - vw, small: [], tiny: [], noAlt: 0, wide: [] };
      const vis = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none"; };
      for (const el of document.querySelectorAll("a, button, input, select, summary, textarea")) {
        if (!vis(el)) continue;
        const r = el.getBoundingClientRect();
        const inline = el.tagName === "A" && el.closest("p, li") && getComputedStyle(el).display === "inline";
        if (!inline && Math.min(r.width, r.height) < 40) out.small.push(`${el.tagName.toLowerCase()} "${(el.innerText || el.getAttribute("aria-label") || "").trim().slice(0, 24)}" ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
      for (const el of document.querySelectorAll("body *")) {
        if (!vis(el)) continue;
        const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
        if (!own) continue;
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (fs < 12) out.tiny.push(`${Math.round(fs * 10) / 10}px "${el.textContent.trim().slice(0, 22)}"`);
      }
      out.noAlt = [...document.querySelectorAll("img")].filter((i) => !i.hasAttribute("alt")).length;
      for (const el of document.querySelectorAll("body *")) { const r = el.getBoundingClientRect(); if (r.right > vw + 1 && vis(el) && !el.closest("[style*='overflow']")) out.wide.push(el.tagName.toLowerCase() + "." + String(el.className).slice(0, 30) + " right=" + Math.round(r.right)); }
      out.wide = out.wide.slice(0, 5);
      out.small = [...new Set(out.small)].slice(0, 10);
      out.tiny = [...new Set(out.tiny)].slice(0, 8);
      out.height = document.documentElement.scrollHeight;
      return out;
    });
    report[name] = r;
    await pg.screenshot({ path: `${process.env.S}/phone-audit/${name}.png`, fullPage: false });
    await ctx.close();
  }
  console.log(JSON.stringify(report, null, 1));
  await b.close();
})();
