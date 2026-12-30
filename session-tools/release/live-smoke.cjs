const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle','--enable-webgl','--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.setDefaultTimeout(300000);
  const errs = [], bad = [], hosts = {}, fonts = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('response', r => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url().replace('https://www.nightracergame.com', '')); });
  p.on('requestfailed', r => bad.push('FAILED ' + r.url().replace('https://www.nightracergame.com', '')));
  p.on('request', r => { const h = new URL(r.url()).host; hosts[h] = (hosts[h] || 0) + 1; if (/\.woff2/.test(r.url())) fonts.push(r.url().split('/').pop()); });
  await p.addInitScript(() => { localStorage.setItem('gulf-road-nights-onboarded','2'); localStorage.setItem('gulf-road-nights-coach','3'); });
  await p.goto('https://www.nightracergame.com/race', { waitUntil: 'domcontentloaded' });
  await p.getByText(/START ENGINE|CONTINUE/).first().click();
  await p.waitForFunction(() => !!window.__grnDebug, null, { timeout: 300000 });
  await p.evaluate(() => window.__grnEngine?.skipCinematic?.());
  await p.waitForTimeout(8000);
  const info = await p.evaluate(() => { const e = window.__grnEngine; return { audio: e.sound?.ctx?.state, musicNorm: e.music ? [...e.music.norm.entries()].map(([k, v]) => k + ' ' + (20 * Math.log10(v)).toFixed(1) + ' dB') : null, samples: [...(e.sound?.samples?.keys?.() ?? [])] }; });
  console.log(JSON.stringify({ booted: true, info, pageErrors: errs.slice(0, 5), badResponses: bad.slice(0, 10), hosts, fontFiles: fonts.length }, null, 1));
  await b.close();
})();
