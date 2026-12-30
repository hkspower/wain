import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--use-gl=angle","--enable-webgl","--no-sandbox","--disable-dev-shm-usage"], headless: true });
const page = await browser.newPage({ viewport: { width: 1000, height: 560 } });
page.setDefaultTimeout(600000);
await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded","2"); localStorage.setItem("gulf-road-nights-coach","3"); });
await page.reload({ waitUntil: "networkidle" });
await page.click("text=START ENGINE");
await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 600000 });
const rows = await page.evaluate(async () => {
  const e = window.__grnEngine; e.setPaused(true);
  const list = (await fetch("/api/grn/v1/cars").then((r) => r.json())); const cars = list.cars ?? list;
  const Z = { throttle: 0, brake: 0, steer: 0 };
  const deg = (x) => x * 57.2958;
  const out = [];
  for (const c of cars) {
    localStorage.setItem("gulf-road-nights-garage", JSON.stringify({ car: c.id, cars: [c.id], kd: 999999, builds: {} }));
    e.applyGarage();
    const place = (v) => { e.player.s = 2275; e.player.lat = 0; e.player.speed = v; e.heading = 0; e.steerSmooth = 0; e.driftYaw = 0; e.slipVel = 0; e.roll = 0; e.pitch = 0; e.wheelspin = 0;
      for (const t of e.traffic) t.s = e.track.wrap(e.player.s + e.track.length / 2); if (e.rival) { e.rival.s = e.track.wrap(e.player.s + e.track.length / 2); e.rival.speed = 0; } };
    // 1. corner at 25 m/s: peak roll, time to settle upright, swing past upright
    place(25); let peak = 0;
    for (let i = 0; i < 72; i++) { e.setTouchInput({ throttle: 0.4, brake: 0, steer: 1 }); e.player.speed = 25; e.update(1/60); if (Math.abs(e.roll) > Math.abs(peak)) peak = e.roll; }
    const sign = Math.sign(peak) || 1; let settle = null, back = 0;
    for (let i = 0; i < 360; i++) { e.setTouchInput({ throttle: 0.4, brake: 0, steer: 0 }); e.player.speed = 25; e.heading = 0; e.update(1/60);
      back = Math.max(back, -sign * e.roll); if (settle === null && Math.abs(e.roll) < 0.004 && i > 5) settle = i / 60; }
    // 2. parked, hands off: nothing should move
    place(0); const s0 = e.player.s; let vmin = 0, vmax = 0;
    for (let i = 0; i < 240; i++) { e.setTouchInput(Z); e.update(1/60); vmin = Math.min(vmin, e.player.speed); vmax = Math.max(vmax, e.player.speed); }
    const creep = e.player.s - s0;
    // 3. brake to a stop from 20 m/s, release everything: does it roll back?
    place(20); for (let i = 0; i < 600 && e.player.speed > 0.01; i++) { e.setTouchInput({ throttle: 0, brake: 1, steer: 0 }); e.update(1/60); }
    const s1 = e.player.s; let vmin2 = 0;
    for (let i = 0; i < 300; i++) { e.setTouchInput(Z); e.update(1/60); vmin2 = Math.min(vmin2, e.player.speed); }
    // 4. full throttle from rest then lift: pitch comes back without swinging through
    place(0); let pk = 0;
    for (let i = 0; i < 120; i++) { e.setTouchInput({ throttle: 1, brake: 0, steer: 0 }); e.update(1/60); if (Math.abs(e.pitch) > Math.abs(pk)) pk = e.pitch; }
    out.push({ id: c.id, name: c.name, peak: deg(Math.abs(peak)), settle, back: deg(back), creep, vmin, vmax, rev: e.player.s - s1, vmin2, squat: deg(Math.abs(pk)) });
  }
  return out;
});
console.log("car                    corner-roll  settle  past-upright  parked-creep  rolls-back-after-stop  launch-squat");
for (const r of rows) console.log(`${r.name.padEnd(22)} ${r.peak.toFixed(2).padStart(7)}°  ${(r.settle ?? NaN).toFixed(2).padStart(5)}s  ${r.back.toFixed(2).padStart(8)}°   ${r.creep.toFixed(3).padStart(8)} m   ${r.rev.toFixed(3).padStart(8)} m (vmin ${r.vmin2.toFixed(3)})  ${r.squat.toFixed(2).padStart(7)}°`);
await browser.close();
