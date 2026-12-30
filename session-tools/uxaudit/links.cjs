const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const pages = ['/', '/explore', '/about', '/places/kuwait-towers', '/en', '/en/explore', '/en/about', '/en/places/kuwait-towers', '/game', '/hub'];
  const all = new Map();
  for (const u of pages) {
    await p.goto('http://localhost:3000' + u, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(1200);
    const hrefs = await p.evaluate(() => [...new Set([...document.querySelectorAll('a[href]')].map(a => a.getAttribute('href')).filter(h => h.startsWith('/')))]);
    const en = u.startsWith('/en');
    const cross = hrefs.filter(h => en ? /^\/(places|explore|about)(\/|$)/.test(h) : /^\/en(\/|$)/.test(h));
    console.log(u.padEnd(26), hrefs.length, 'links', cross.length ? 'CROSS-LANGUAGE: ' + cross.slice(0, 4).join(', ') : 'ok');
    for (const h of hrefs) all.set(h, (all.get(h) || 0) + 1);
  }
  // every distinct internal link must resolve
  const bad = [];
  for (const h of all.keys()) { const r = await p.request.get('http://localhost:3000' + h.split('#')[0]); if (r.status() >= 400) bad.push(r.status() + ' ' + h); }
  console.log(all.size, 'distinct internal links;', bad.length ? 'BROKEN: ' + bad.join(', ') : 'all resolve');
  await b.close();
})();
