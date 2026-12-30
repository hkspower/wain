import { chromium } from "playwright-core";
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--use-gl=angle","--enable-webgl","--no-sandbox"], headless: true });
const page = await browser.newPage({ viewport: { width: 1000, height: 560 } }); page.setDefaultTimeout(600000);
await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded","2"); localStorage.setItem("gulf-road-nights-coach","3"); });
await page.reload({ waitUntil: "networkidle" }); await page.click("text=START ENGINE");
await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 600000 });
console.log(await page.evaluate(() => {
  const e = window.__grnEngine; e.setPaused(true);
  const Z = { throttle: 0, brake: 0, steer: 0 }; const rows = [];
  e.player.s = 2275; e.player.lat = 0; e.player.speed = 20; e.heading = 0; e.steerSmooth = 0; e.driftYaw = 0; e.slipVel = 0;
  for (const t of e.traffic) t.s = e.track.wrap(e.player.s + e.track.length / 2);
  let i = 0;
  for (; i < 600 && e.player.speed > 0.01; i++) { e.setTouchInput({ throttle: 0, brake: 1, steer: 0 }); e.update(1/60); }
  rows.push(`stopped after ${i} frames, speed ${e.player.speed.toFixed(4)}, pitch ${e.pitch.toFixed(4)}`);
  for (let k = 0; k < 300; k++) { e.setTouchInput(Z); e.update(1/60); if (k % 30 === 0) rows.push(`t+${(k/60).toFixed(1)}s speed ${e.player.speed.toFixed(3)} s=${e.player.s.toFixed(2)} pitch ${e.pitch.toFixed(4)} brakeLock ${e.bs?.lock?.toFixed?.(2)} throttle ${e.throttle}`); }
  return rows.join("\n");
}));
await browser.close();
