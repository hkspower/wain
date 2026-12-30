const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  for (const u of ['/', '/explore', '/about', '/places/kuwait-towers', '/places/jacc']) {
    await p.goto('http://localhost:3000' + u, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await p.waitForTimeout(2500);
    const t = await p.evaluate(() => {
      const out = [];
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let n; while ((n = w.nextNode())) {
        const s = n.textContent.trim();
        if (/[A-Za-z]{3,}/.test(s) && !n.parentElement.closest('script,style')) out.push(s.slice(0, 90));
      }
      return out;
    });
    console.log('== ' + u + ' lang=' + await p.evaluate(() => document.documentElement.lang));
    console.log([...new Set(t)].slice(0, 40).join('\n'));
  }
  await b.close();
})();
