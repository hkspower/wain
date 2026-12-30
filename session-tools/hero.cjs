const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  await p.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.waitForTimeout(2000);
  await p.screenshot({ path: 'hero-m.png' });
  await b.close();
})();
