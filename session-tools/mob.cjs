const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await p.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.waitForTimeout(2000);
  await p.screenshot({ path: 'mob-top.png' });
  await p.evaluate(() => window.scrollTo(0, 900)); await p.waitForTimeout(800);
  await p.screenshot({ path: 'mob-mid.png' });
  await b.close();
})();
