const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true });
  const p = await ctx.newPage();
  await p.addInitScript(() => { document.cookie = 'nr_cookie_notice=1; Path=/'; });
  for (const [n, u, y] of [['place', '/places/kuwait-towers', 0], ['en-explore', '/en/explore', 0], ['game', '/game', 0], ['game-faq', '/game', 5200], ['hub', '/hub', 0]]) {
    await p.goto('http://localhost:3000' + u, { waitUntil: 'domcontentloaded' }); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(1500);
    if (y) { await p.evaluate(v => window.scrollTo(0, document.body.scrollHeight - 1700), y); await p.waitForTimeout(600); }
    await p.screenshot({ path: process.argv[2] + `/ux-${n}.png` });
  }
  await b.close();
})();
