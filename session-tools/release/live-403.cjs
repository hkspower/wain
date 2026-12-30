const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] });
  for (const path of ['/', '/race', '/game', '/hub']) {
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
    const bad = [];
    p.on('response', async r => { if (r.status() >= 400) { const q = r.request(); bad.push(`${r.status()} ${q.method()} ${q.resourceType()} ${r.url().replace('https://www.nightracergame.com', '')} rsc=${q.headers()['rsc'] ?? '-'} purpose=${q.headers()['next-router-prefetch'] ?? q.headers()['purpose'] ?? '-'}`); } });
    await p.addInitScript(() => { localStorage.setItem('gulf-road-nights-onboarded','2'); });
    await p.goto('https://www.nightracergame.com' + path, { waitUntil: 'load', timeout: 120000 });
    await p.waitForTimeout(4000);
    console.log(path.padEnd(7), bad.length ? bad.join(' | ') : 'no 4xx/5xx');
    await p.close();
  }
  await b.close();
})();
