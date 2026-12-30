const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-gl=angle','--enable-webgl','--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1000, height: 560 } }); p.setDefaultTimeout(300000);
  await p.addInitScript(() => { localStorage.setItem('gulf-road-nights-onboarded','2'); localStorage.setItem('gulf-road-nights-coach','3'); });
  await p.goto('http://localhost:3000/race', { waitUntil: 'domcontentloaded' });
  await p.getByText(/START ENGINE|CONTINUE/).first().click();
  await p.waitForFunction(() => !!window.__grnDebug, null, { timeout: 300000 });
  await p.evaluate(() => window.__grnEngine?.skipCinematic?.());
  await p.waitForTimeout(5000);
  const r = await p.evaluate(async () => {
    const e = window.__grnEngine, m = e.music, v = e.voice;
    const o = {};
    o.music = m ? { enabled: m.enabled, haveTracks: m.haveTracks, started: m.started, level: m.level, tracks: [...m.tracks.entries()].map(([k, el]) => [k, el.paused, el.readyState, el.currentTime, el.error && el.error.code]), norm: [...m.norm.entries()] } : null;
    o.voice = { enabled: v.enabled, clips: v.clips.size, hasMix: !!v.mixCtx };
    v.speak('x', {}, 'announcer-start');
    await new Promise(r => setTimeout(r, 2500));
    const a = v.clipAudio;
    o.clip = a ? { paused: a.paused, readyState: a.readyState, t: a.currentTime, err: a.error && a.error.code, src: a.src.slice(-40) } : null;
    o.ctx = e.sound.ctx.state;
    return o;
  });
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
