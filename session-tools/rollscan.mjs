import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--use-gl=angle","--enable-webgl","--no-sandbox","--disable-dev-shm-usage"], headless: true });
const ids = await fetch("http://localhost:3000/api/grn/v1/cars").then((r) => r.json()).then((r) => (r.cars ?? r).map((c) => ({ id: c.id, name: c.name })));
console.log("car                    peak roll  settle  back-swing  idle-creep  reverse-after-stop");
for (const car of ids) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 560 } });
  page.setDefaultTimeout(300000);
  await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded","2"); localStorage.setItem("gulf-road-nights-coach","3"); });
  await page.reload({ waitUntil: "networkidle" });
  await page.click("text=START ENGINE");
  await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 300000 });
  const r = await page.evaluate((id) => {
    const e = window.__grnEngine; e.setPaused(true);
    localStorage.setItem("gulf-road-nights-garage", JSON.stringify({ car: id, cars: [id], kd: 999999, builds: {} }));
    e.applyGarage();
    const place = (v) => { e.player.s = 2400; e.player.lat = 0; e.player.speed = v; e.heading = 0; e.steerSmooth = 0; e.driftYaw = 0; e.slipVel = 0; e.roll = 0; e.pitch = 0;
      for (const t of e.traffic) t.s = e.track.wrap(e.player.s + e.track.length / 2); if (e.rival) { e.rival.s = e.track.wrap(e.player.s + e.track.length / 2); e.rival.speed = 0; } };
    const deg = (x) => x * 57.2958;
    // 1. a corner at 25 m/s, 1.2 s of full lock, then let go
    place(25); let peak = 0, sign = 0;
    for (let i = 0; i < 72; i++) { e.setTouchInput({ throttle: 0.4, steer: 1 }); e.player.speed = 25; e.update(1/60); if (Math.abs(e.roll) > Math.abs(peak)) { peak = e.roll; } }
    sign = Math.sign(peak) || 1;
    let settle = null, back = 0;
    for (let i = 0; i < 360; i++) { e.setTouchInput({ throttle: 0.4, steer: 0 }); e.player.speed = 25; e.heading = 0; e.update(1/60);
      back = Math.max(back, -sign * e.roll); // swing to the far side of upright
      if (settle === null && Math.abs(e.roll) < 0.004 && i > 5) settle = i / 60; }
    // 2. parked: no input, nothing should move
    place(0); const s0 = e.player.s; let vmin = 0;
    for (let i = 0; i < 240; i++) { e.setTouchInput({}); e.update(1/60); vmin = Math.min(vmin, e.player.speed); }
    const creep = e.player.s - s0;
    // 3. stop from 20 m/s with the brake, release: does it roll back?
    place(20); for (let i = 0; i < 400 && e.player.speed > 0.01; i++) { e.setTouchInput({ brake: 1 }); e.update(1/60); }
    const s1 = e.player.s; let vmin2 = 0;
    for (let i = 0; i < 240; i++) { e.setTouchInput({}); e.update(1/60); vmin2 = Math.min(vmin2, e.player.speed); }
    return { peak: deg(Math.abs(peak)), settle, back: deg(back), creep, vmin, rev: e.player.s - s1, vmin2 };
  }, car.id);
  console.log(`${car.name.padEnd(22)} ${r.peak.toFixed(2).padStart(7)}°  ${(r.settle ?? NaN).toFixed(2).padStart(5)}s  ${r.back.toFixed(2).padStart(8)}°   ${r.creep.toFixed(3).padStart(7)} m   ${r.rev.toFixed(3).padStart(7)} m (vmin ${r.vmin2.toFixed(3)})`);
  await page.close();
}
await browser.close();
