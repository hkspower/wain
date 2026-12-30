import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const browser = await chromium.launch({ args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"] });
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
page.setDefaultTimeout(600000);
await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
await page.reload({ waitUntil: "networkidle" });
await page.click("text=START ENGINE");
await page.waitForFunction(() => !!window.__grnDebug && !!window.__grnEngine.track, null, { timeout: 600000 });
await page.waitForTimeout(3000);
const out = await page.evaluate(() => {
  const THREE = window.__grnThree, e = window.__grnEngine, track = e.track;
  e.setPaused(true);
  // Find straight stretches: tangent barely turns over 120 m.
  const turn = (s) => { const a = new THREE.Vector3(), b = new THREE.Vector3(); track.tangentAt(s, a); track.tangentAt(s + 120, b); return Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z); };
  const straights = [];
  for (let s = 100; s < track.length - 300 && straights.length < 3; s += 25) if (Math.abs(turn(s)) < 0.01 && Math.abs(turn(s + 140)) < 0.01) { straights.push(s); s += 400; }
  const run = (s0, steer) => {
    const far = track.wrap(s0 + track.length / 2);
    for (const t of e.traffic) t.s = far;
    if (e.rival) { e.rival.s = far; e.rival.speed = 0; }
    e.player.s = s0; e.player.lat = 0; e.player.speed = 25; e.heading = 0; e.steerSmooth = 0; e.driftYaw = 0; e.slipVel = 0;
    let peakYaw = 0, latEnd = 0;
    for (let i = 0; i < 100; i++) {
      for (const t of e.traffic) t.s = far;
      e.setTouchInput({ throttle: 0.4, brake: 0, steer });
      e.touch.drift = false;
      e.update(1 / 60);
      peakYaw = Math.max(peakYaw, Math.abs(e.driftYaw) * 180 / Math.PI);
    }
    return { v: +e.player.speed.toFixed(2), lat: +e.player.lat.toFixed(2), heading: +e.heading.toFixed(3), peakYawDeg: +peakYaw.toFixed(1), turn120: +turn(s0).toFixed(4) };
  };
  const res = { straights, at2000: { turn: +turn(2000).toFixed(4) } };
  for (const s0 of [2000, ...straights]) {
    res[s0] = { left: run(s0, -1), right: run(s0, 1) };
  }
  return res;
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
