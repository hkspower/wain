import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome",
  args: ["--use-gl=angle","--enable-webgl","--no-sandbox","--disable-dev-shm-usage"], headless: true });
const page = await browser.newPage({ viewport: { width: 1000, height: 560 } });
page.setDefaultTimeout(180000);
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded","2"); localStorage.setItem("gulf-road-nights-coach","3"); });
await page.reload({ waitUntil: "networkidle" });
await page.click("text=START ENGINE");
await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 120000 });
const rows = await page.evaluate(async () => {
  const e = window.__grnEngine;
  const res = await fetch("/api/grn/v1/cars").then((r) => r.json());
  const list = res.cars ?? res;
  e.setPaused(true);
  const out = [];
  const reset = (id) => {
    localStorage.setItem("gulf-road-nights-garage", JSON.stringify({ car: id, cars: [id], kd: 999999,
      builds: { [id]: window.__grnFreshBuild ? window.__grnFreshBuild(id) : { owned: [], equipped: {} } } }));
    e.applyGarage(); e.player.s = 2400; e.player.lat = 0; e.player.speed = 0;
    e.heading = 0; e.steerSmooth = 0; e.driftYaw = 0; e.slipVel = 0;
    for (const t of e.traffic) t.s = e.track.wrap(e.player.s + e.track.length / 2);
  };
  const step = (input) => { e.setTouchInput(input); e.heading = input.keepHeading ? 0 : e.heading; e.update(1/60); };
  for (const car of list) {
    reset(car.id);
    // 0-100
    let t100 = null;
    for (let i = 0; i < 60*15; i++) { e.setTouchInput({ throttle: 1 }); e.heading = 0; e.slipVel = 0; e.player.lat = 0; e.update(1/60);
      if (t100 === null && e.player.speed*3.6 >= 100) { t100 = (i+1)/60; break; } }
    // 100-0 braking from 100 km/h, straight
    reset(car.id); e.player.speed = 100/3.6; let dist = 0, tb = 0;
    for (let i = 0; i < 60*20 && e.player.speed > 0.3; i++) { e.setTouchInput({ brake: 1 }); e.heading = 0; e.slipVel = 0; e.player.lat = 0;
      const v0 = e.player.speed; e.update(1/60); dist += (v0 + e.player.speed)/2/60; tb = (i+1)/60; }
    // steady corner at 80 km/h: heading change over 1.5 s at full steer, speed held
    reset(car.id); e.player.speed = 80/3.6;
    for (let i = 0; i < 30; i++) { e.setTouchInput({ throttle: 0.3, steer: 1 }); e.player.speed = 80/3.6; e.update(1/60); }
    const h0 = e.heading; let sMax = 0;
    for (let i = 0; i < 90; i++) { e.setTouchInput({ throttle: 0.3, steer: 1 }); e.player.speed = 80/3.6; e.update(1/60); sMax = Math.max(sMax, Math.abs(e.steerSmooth)); }
    const yaw = Math.abs(e.heading - h0) / 1.5;
    out.push({ id: car.id, name: car.name, card100: car.zeroTo100s, t100: t100 && +t100.toFixed(2),
      brakeM: +dist.toFixed(1), brakeS: +tb.toFixed(2), latG80: +((80/3.6)*yaw/9.81).toFixed(2), yaw80: +yaw.toFixed(2), steerMax: +sMax.toFixed(2) });
  }
  return out;
});
console.log("car                   card100  t100   100-0m   100-0s  latG@80  yaw@80");
for (const r of rows) console.log(`${r.name.padEnd(22)} ${String(r.card100).padStart(5)} ${String(r.t100).padStart(6)} ${String(r.brakeM).padStart(7)} ${String(r.brakeS).padStart(7)} ${String(r.latG80).padStart(8)} ${String(r.yaw80).padStart(7)}`);
await browser.close();
