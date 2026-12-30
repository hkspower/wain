import { createRequire } from "node:module";
import { writeFileSync, mkdirSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");
const OUT = process.argv[2]; mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage", "--force-color-profile=srgb"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.setDefaultTimeout(600000);
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem("gulf-road-nights-onboarded", "2");
  localStorage.setItem("gulf-road-nights-coach", "3");
  localStorage.setItem("gulf-road-nights-settings", JSON.stringify({ sky: "night" }));
});
await page.reload({ waitUntil: "networkidle" });
await page.click("text=START ENGINE");
await page.waitForFunction(() => !!window.__grnDebug && !!window.__grnEngine.track, null, { timeout: 600000 });
await page.waitForTimeout(3000);
const SCENES = [
  ["rolling-low", { speed0: 6, frames: 90, throttle: 0.15, brake: 0, steer: 0, drift: false }],
  ["full-speed", { speed0: 30, frames: 600, throttle: 1, brake: 0, steer: 0, drift: false }],
  ["drift", { speed0: 40, frames: 90, throttle: 0.9, brake: 0, steer: 1, drift: true }],
  ["brake", { speed0: 45, frames: 240, throttle: 0, brake: 1, steer: 0, drift: false }],
  ["left", { speed0: 25, frames: 100, throttle: 0.4, brake: 0, steer: -1, drift: false }],
  ["right", { speed0: 25, frames: 100, throttle: 0.4, brake: 0, steer: 1, drift: false }],
];
const rows = [];
for (const [name, sc] of SCENES) {
  const r = await page.evaluate((sc) => {
    const e = window.__grnEngine, track = e.track;
    e.setPaused(true); e.applyQualityTier("high");
    e.timeReal = false; e.timeCycling = false; e.setExposure(0, false);
    e.timeHours = 2.5; e.world.setTimeOfDay(2.5); e.applyDaylight();
    const far = track.wrap(2000 + track.length / 2);
    for (const t of e.traffic) t.s = far;
    if (e.rival) { e.rival.s = far; e.rival.speed = 0; }
    e.player.s = 2000; e.player.lat = 0; e.player.speed = sc.speed0;
    e.heading = 0; e.steerSmooth = 0; e.driftYaw = 0; e.slipVel = 0;
    const s0 = e.player.s;
    let peakRoll = 0, peakSlip = 0, peakYaw = 0, v0 = e.player.speed, stopFrames = -1;
    for (let i = 0; i < sc.frames; i++) {
      for (const t of e.traffic) t.s = far;
      e.setTouchInput({ throttle: sc.throttle, brake: sc.brake, steer: sc.steer });
      e.touch.drift = sc.drift;
      e.update(1 / 60);
      e.player.lat = Math.max(-3, Math.min(3, e.player.lat));
      const roll = Math.abs(e.carBody.rotation.z) * 180 / Math.PI;
      peakRoll = Math.max(peakRoll, roll);
      peakYaw = Math.max(peakYaw, Math.abs(e.driftYaw) * 180 / Math.PI);
      if (stopFrames < 0 && e.player.speed < 0.5) stopFrames = i;
    }
    e.touch.drift = false;
    for (let i = 0; i < 3; i++) e.composer.render();
    const dist = track.wrap(e.player.s - s0);
    return {
      v0, vEnd: +e.player.speed.toFixed(1), kmh: +(e.player.speed * 3.6).toFixed(0), dist: +dist.toFixed(1),
      peakRollDeg: +peakRoll.toFixed(2), peakDriftYawDeg: +peakYaw.toFixed(1),
      steerSmooth: +e.steerSmooth.toFixed(2), heading: +e.heading.toFixed(3),
      stoppedAfterS: stopFrames < 0 ? null : +(stopFrames / 60).toFixed(2),
      png: e.renderer.domElement.toDataURL("image/png"),
    };
  }, sc);
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.png.split(",")[1], "base64"));
  delete r.png;
  rows.push({ scene: name, ...r });
  console.log(name, JSON.stringify(r));
}
writeFileSync(`${OUT}/results.json`, JSON.stringify(rows, null, 1));
await browser.close();
