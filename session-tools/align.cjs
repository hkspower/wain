const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  for (const [vn, vp] of [['d', { width: 1280, height: 800 }], ['m', { width: 390, height: 844 }]]) {
    const p = await b.newPage({ viewport: vp });
    for (const u of ['/', '/explore', '/about', '/places/kuwait-towers']) {
      await p.goto('http://localhost:3000' + u, { waitUntil: 'domcontentloaded', timeout: 120000 });
      await p.waitForTimeout(1500);
      const ov = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      console.log(vn, u, 'hscroll', ov);
      await p.screenshot({ path: `al-${vn}-${u.replace(/\//g, '_') || 'home'}.png`, fullPage: true });
    }
    await p.close();
  }
  await b.close();
})();
