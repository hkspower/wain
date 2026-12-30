const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle','--enable-webgl','--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1000, height: 560 } }); p.setDefaultTimeout(300000);
  p.on('console', m => { if (/sfx|sample|decode/i.test(m.text())) console.log('console:', m.text().slice(0, 160)); });
  await p.addInitScript(() => { localStorage.setItem('gulf-road-nights-onboarded','2'); localStorage.setItem('gulf-road-nights-coach','3'); });
  await p.goto('http://localhost:3000/race', { waitUntil: 'domcontentloaded' });
  await p.getByText(/START ENGINE|CONTINUE/).first().click();
  await p.waitForFunction(() => !!window.__grnDebug, null, { timeout: 300000 });
  await p.waitForTimeout(6000);
  const r = await p.evaluate(async () => {
    const s = window.__grnEngine.sound;
    const out = { samplesBefore: [...s.samples.keys()] };
    const man = await (await fetch('/audio/sfx/manifest.json')).json();
    out.manifestKeys = Object.keys(man);
    const e = man.bump;
    const buf = await (await fetch('/audio/sfx/' + e.file)).arrayBuffer();
    out.bytes = buf.byteLength;
    try { const raw = await s.ctx.decodeAudioData(buf.slice(0)); out.decoded = { ch: raw.numberOfChannels, len: raw.length, sr: raw.sampleRate }; } catch (err) { out.decodeError = String(err); }
    try { await s.loadSfxManifest(); out.afterReload = [...s.samples.keys()]; } catch (err) { out.reloadError = String(err); }
    return out;
  });
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
