const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  await p.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded', timeout: 120000 });
  for (let y = 0; y < 4000; y += 400) { await p.evaluate(v => window.scrollTo(0, v), y); await p.waitForTimeout(250); }
  await p.waitForTimeout(1500);
  const r = await p.evaluate(() => [...document.querySelectorAll('figure img')].map(i => [i.complete, i.naturalWidth, i.src.slice(-40)]));
  console.log(JSON.stringify(r));
  await b.close();
})();
