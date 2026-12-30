const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  for (const u of ['/en/explore', '/game']) {
    await p.goto('http://localhost:3000' + u, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(1500);
    const h = await p.evaluate(() => [...document.querySelectorAll('h1,h2,h3,h4')].map(x => x.tagName + ' ' + x.textContent.trim().slice(0, 28)));
    console.log(u, h.slice(0, 14).join(' | '));
  }
  await b.close();
})();
