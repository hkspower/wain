const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  for (const [name, vp] of [['desk', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
    const p = await b.newPage({ viewport: vp, deviceScaleFactor: 1 });
    await p.goto('http://localhost:3000/race', { waitUntil: 'domcontentloaded', timeout: 120000 });
    await p.waitForTimeout(6000);
    const skip = p.getByText('SKIP', { exact: false }).first();
    if (await skip.count()) { await skip.click({ timeout: 3000 }).catch(() => {}); }
    await p.waitForTimeout(2500);
    await p.screenshot({ path: `menu-${name}.png` });
    await p.close();
  }
  await b.close();
})();
