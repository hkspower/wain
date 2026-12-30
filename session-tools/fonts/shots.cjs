const { chromium } = require('playwright');
const prefix = process.argv[2];
const out = process.argv[3];
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  const pages = [['home', '/'], ['en', '/en'], ['about', '/about'], ['place', '/places/kuwait-towers'], ['game', '/game'], ['race', '/race']];
  for (const [vn, vp] of [['d', { width: 1280, height: 800 }], ['m', { width: 390, height: 844 }]]) {
    const p = await b.newPage({ viewport: vp, deviceScaleFactor: 1 });
    await p.addInitScript(() => { try { localStorage.setItem('gulf-road-nights-onboarded', '2'); localStorage.setItem('gulf-road-nights-coach', '3'); document.cookie = 'nr_cookie_notice=1; Path=/'; } catch (e) {} });
    for (const [n, u] of pages) {
      await p.goto('http://localhost:3000' + u, { waitUntil: 'domcontentloaded', timeout: 180000 });
      await p.evaluate(() => document.fonts.ready);
      await p.waitForTimeout(n === 'race' ? 9000 : 2500);
      await p.screenshot({ path: `${out}/${prefix}-${vn}-${n}.png` });
    }
    await p.close();
  }
  await b.close();
})();
