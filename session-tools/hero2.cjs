const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  for (const [n, vp] of [['d', {width:1280,height:800}], ['m', {width:390,height:844}]]) {
    const p = await b.newPage({ viewport: vp });
    await p.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded', timeout: 120000 });
    await p.waitForTimeout(2500);
    await p.screenshot({ path: `hero2-${n}.png` });
    await p.close();
  }
  await b.close();
})();
