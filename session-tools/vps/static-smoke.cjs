const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle','--enable-webgl','--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.setDefaultTimeout(300000);
  const errs = [], bad = [], ext = new Set();
  p.on('pageerror', e => errs.push(e.message));
  p.on('response', r => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url()); });
  p.on('requestfailed', r => bad.push('FAILED ' + r.url()));
  p.on('request', r => { const u = new URL(r.url()); if (u.host !== 'localhost:3100') ext.add(u.host); });
  await p.addInitScript(() => { localStorage.setItem('gulf-road-nights-onboarded','2'); localStorage.setItem('gulf-road-nights-coach','3'); });
  await p.goto('http://localhost:3100/race', { waitUntil: 'domcontentloaded' });
  await p.getByText(/START ENGINE|CONTINUE/).first().click();
  await p.waitForFunction(() => !!window.__grnDebug, null, { timeout: 300000 });
  await p.evaluate(() => window.__grnEngine?.skipCinematic?.());
  await p.waitForTimeout(6000);
  const info = await p.evaluate(() => ({ speed: window.__grnEngine.player?.speed, ctx: window.__grnEngine.sound?.ctx?.state }));
  console.log(JSON.stringify({ booted: true, info, pageErrors: errs.slice(0, 5), badResponses: bad.slice(0, 12), externalHosts: [...ext] }, null, 1));
  await b.close();
})();
