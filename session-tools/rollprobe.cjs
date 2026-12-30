const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
  const p = await (await b.newContext({ viewport: { width: 960, height: 540 } })).newPage();
  p.setDefaultTimeout(900000);
  await p.goto("http://localhost:3000/race", { waitUntil: "networkidle", timeout: 900000 });
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
  await p.reload({ waitUntil: "networkidle" });
  await p.click("text=START ENGINE");
  await p.waitForFunction(() => !!window.__grnEngine, null, { timeout: 900000 });
  const run = (steer) => p.evaluate((steer) => {
    const e = window.__grnEngine;
    e.setPaused(true);
    const at = 2400;
    const away = e.track.wrap(at + e.track.length / 2);
    e.roll = 0; e.rollVel = 0; e.pitch = 0; e.pitchVel = 0; e.heading = 0; e.driftYaw = 0; e.prevBeta = 0;
    const out = [];
    for (let i = 0; i < 60; i++) {
      for (const t of e.traffic) t.s = away;
      if (e.rival) { e.rival.s = away; e.rival.speed = 0; }
      e.player.lat = 0; e.player.s = at; e.player.speed = 40 / 3.6;
      e.setTouchInput({ throttle: 0, brake: 0, steer });
      e.update(1 / 60);
      if (i % 5 === 0 || i < 6) out.push([i, +(e.roll * 57.3).toFixed(3), +e.latAccel.toFixed(2), +e.heading.toFixed(4)]);
    }
    return out;
  }, steer);
  const L = await run(-0.6), R = await run(0.6);
  console.log("LEFT (frame, roll deg, lat m/s2, heading)", JSON.stringify(L));
  console.log("RIGHT", JSON.stringify(R));
  await b.close();
})().catch(e => { console.error("FAIL", e.message.slice(0, 200)); process.exit(1); });
