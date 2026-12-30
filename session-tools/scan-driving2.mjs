import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome",
  args: ["--use-gl=angle","--enable-webgl","--no-sandbox","--disable-dev-shm-usage"], headless: true });
console.log("car                   card100  t100   100-0m   100-0s  latG@80  yaw@80");
const ids = await (async () => { const r = await fetch("http://localhost:3000/api/grn/v1/cars").then((x) => x.json()); return (r.cars ?? r).map((c) => ({ id: c.id, name: c.name, card100: c.zeroTo100s })); })();
const rows = [];
for (const car of ids) {
  const page = await browser.newPage({ viewport: { width: 1000, height: 560 } });
  page.setDefaultTimeout(180000);
  await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded","2"); localStorage.setItem("gulf-road-nights-coach","3"); });
  await page.reload({ waitUntil: "networkidle" });
  await page.click("text=START ENGINE");
  await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 120000 });
  const r = await page.evaluate((car) => {
    const e = window.__grnEngine; e.setPaused(true);
    localStorage.setItem("gulf-road-nights-garage", JSON.stringify({ car: car.id, cars: [car.id], kd: 999999, builds: {} }));
    e.applyGarage();
    const place = (v) => { e.player.s = 2400; e.player.lat = 0; e.player.speed = v; e.heading = 0; e.steerSmooth = 0; e.driftYaw = 0; e.slipVel = 0;
      for (const t of e.traffic) t.s = e.track.wrap(e.player.s + e.track.length / 2); };
    place(0); let t100 = null;
    for (let i = 0; i < 60*20; i++) { e.setTouchInput({ throttle: 1 }); e.heading = 0; e.slipVel = 0; e.player.lat = 0; e.update(1/60); if (e.player.speed*3.6 >= 100) { t100 = (i+1)/60; break; } }
    place(100/3.6); let dist = 0, tb = 0;
    for (let i = 0; i < 60*20 && e.player.speed > 0.3; i++) { e.setTouchInput({ brake: 1 }); e.heading = 0; e.slipVel = 0; e.player.lat = 0;
      const v0 = e.player.speed; e.update(1/60); dist += (v0 + e.player.speed)/2/60; tb = (i+1)/60; }
    place(80/3.6);
    for (let i = 0; i < 30; i++) { e.setTouchInput({ throttle: 0.3, steer: 1 }); e.player.speed = 80/3.6; e.update(1/60); }
    const h0 = e.heading;
    for (let i = 0; i < 90; i++) { e.setTouchInput({ throttle: 0.3, steer: 1 }); e.player.speed = 80/3.6; e.update(1/60); }
    const yaw = Math.abs(e.heading - h0) / 1.5;
    return { t100: t100 && +t100.toFixed(2), brakeM: +dist.toFixed(1), brakeS: +tb.toFixed(2), latG80: +((80/3.6)*yaw/9.81).toFixed(2), yaw80: +yaw.toFixed(2) };
  }, car);
  rows.push({ ...car, ...r });
  await page.close();
  console.log(`${car.name.padEnd(22)} ${String(car.card100).padStart(5)} ${String(r.t100).padStart(6)} ${String(r.brakeM).padStart(7)} ${String(r.brakeS).padStart(7)} ${String(r.latG80).padStart(8)} ${String(r.yaw80).padStart(7)}`);
}
await browser.close();
