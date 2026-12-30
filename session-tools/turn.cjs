const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--use-gl=angle","--enable-webgl","--no-sandbox","--disable-dev-shm-usage"] });
  const page = await b.newPage({ viewport: { width: 900, height: 520 } });
  page.setDefaultTimeout(600000);
  await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded","2"); localStorage.setItem("gulf-road-nights-coach","3"); });
  await page.reload({ waitUntil: "networkidle" });
  await page.click("text=START ENGINE");
  await page.waitForFunction(() => !!window.__grnDebug && !!window.__grnEngine, null, { timeout: 600000 });
  await page.waitForTimeout(2000);
  const res = await page.evaluate(() => {
    const e = window.__grnEngine;
    e.setPaused(true);
    e.timeReal = false; e.timeCycling = false; e.timeHours = 12.5; e.world.setTimeOfDay(12.5); e.applyDaylight();
    const out = [];
    const run = (speedKmh, steerDir) => {
      const away = e.track.wrap(3060 + e.track.length / 2);
      for (const t of e.traffic) t.s = away;
      if (e.rival) { e.rival.s = away; e.rival.speed = 0; }
      e.player.s = 2400; e.player.lat = 0; e.player.speed = speedKmh / 3.6; e.heading = 0; e.driftYaw = 0; e.roll = 0; e.pitch = 0;
      e.setTouchInput({ throttle: 0.3, brake: 0, steer: 0 });
      for (let i = 0; i < 30; i++) { e.setTouchInput({ throttle: 0.3, brake: 0, steer: 0 }); e.update(1/60); e.player.speed = speedKmh/3.6; }
      const samples = [];
      const h0 = e.heading ?? 0;
      let t90 = null, steerAt90 = null;
      for (let i = 0; i < 150; i++) {
        e.setTouchInput({ throttle: 0.2, brake: 0, steer: steerDir });
        e.update(1/60);
        e.player.speed = speedKmh/3.6;
        const eff = e.steerSmooth ?? e.steer ?? null;
        if (eff !== null && t90 === null && Math.abs(eff) >= 0.9 * Math.abs(steerDir)) t90 = i / 60;
        if (i % 15 === 14) samples.push({ t: +((i+1)/60).toFixed(2), steerEff: eff === null ? null : +Number(eff).toFixed(3), yawRate: e.yawRate !== undefined ? +Number(e.yawRate).toFixed(3) : null, latAccel: e.latAccel !== undefined ? +Number(e.latAccel).toFixed(2) : null, speed: +(e.player.speed*3.6).toFixed(0), heading: +(((e.heading ?? 0)-h0)*180/Math.PI).toFixed(1) });
      }
      return { speedKmh, steerDir, t90, samples, keys: Object.keys(e).filter(k => /steer|yaw|lat/i.test(k)).slice(0, 25) };
    };
    out.push(run(60, 1), run(120, 1));
    return out;
  });
  console.log(JSON.stringify(res, null, 1).slice(0, 5000));
  await b.close();
})();
