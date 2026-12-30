const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  await p.goto('http://localhost:3000/about', { waitUntil: 'domcontentloaded' });
  await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(2000);
  const r = await p.evaluate(() => {
    const para = [...document.querySelectorAll('main p')].find(x => /[؀-ۿ]/.test(x.textContent));
    const cs = getComputedStyle(para);
    const loaded = [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family + ' ' + f.weight);
    return { family: cs.fontFamily, weight: cs.fontWeight, size: cs.fontSize, loaded, ffArabic: getComputedStyle(document.documentElement).getPropertyValue('--ff-arabic'), fontArabic: getComputedStyle(document.body).getPropertyValue('--font-arabic') };
  });
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
