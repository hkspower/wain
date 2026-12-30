const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const p = await ctx.newPage();
  await p.addInitScript(() => { document.cookie = 'nr_cookie_notice=1; Path=/'; });
  for (const u of ['/game', '/hub']) {
    await p.goto('http://localhost:3000' + u, { waitUntil: 'domcontentloaded' });
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(1200);
    const r = await p.evaluate(() => {
      const out = {};
      for (const el of document.querySelectorAll('body *')) {
        if (el.children.length || !el.textContent.trim()) continue;
        const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
        const fs = parseFloat(getComputedStyle(el).fontSize);
        if (fs < 12) { const k = fs + 'px ' + el.className.toString().slice(0, 50); (out[k] ||= []).push(el.textContent.trim().slice(0, 22)); }
      }
      return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.length + ' e.g. ' + v.slice(0, 3).join(' / ')]));
    });
    console.log(u, JSON.stringify(r, null, 1));
    await p.screenshot({ path: `${process.argv[2]}/phone-${u.slice(1)}.png`, fullPage: false });
  }
  await b.close();
})();
