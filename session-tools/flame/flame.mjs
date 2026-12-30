// Backfire flame: drive, lift hard, render the burst (chase cam + close on the tips).
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { writeFileSync, mkdirSync } from "node:fs";
const OUT = process.argv[2]; mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage", "--force-color-profile=srgb"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
page.setDefaultTimeout(300000);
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
await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 300000 });
await page.waitForTimeout(3000);
const shots = await page.evaluate(() => {
  const THREE = window.__grnThree, e = window.__grnEngine;
  e.setPaused(true); e.applyQualityTier("high");
  e.timeReal = false; e.timeCycling = false; e.setExposure(0, false);
  e.timeHours = 2.5; e.world.setTimeOfDay(2.5); e.applyDaylight();
  const away = () => { const far = e.track.wrap(e.player.s + e.track.length / 2); for (const t of e.traffic) t.s = far; if (e.rival) { e.rival.s = far; e.rival.speed = 0; } };
  let s = 20261211; const rnd = Math.random;
  Math.random = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const W = e.renderer.domElement.width, H = e.renderer.domElement.height;
  const cvs = document.createElement("canvas"); cvs.width = W; cvs.height = H; const ctx = cvs.getContext("2d");
  const grab = () => { for (let i = 0; i < 3; i++) e.composer.render(); ctx.drawImage(e.renderer.domElement, 0, 0); return cvs.toDataURL("image/png"); };
  const out = {};
  const run = (label, cam) => {
    e.player.s = 587; e.player.lat = 0; e.heading = 0; e.steerSmooth = 0; e.driftYaw = 0; e.slipVel = 0; e.shake = 0;
    e.flameFx.update(9, {});
    for (let i = 0; i < 90; i++) { away(); e.player.speed = Math.max(e.player.speed, 42); e.setTouchInput({ throttle: 1, brake: 0, steer: 0 }); e.update(1 / 60); e.player.lat = 0; }
    let best = null, peak = -1;
    for (let k = 0; k < 8; k++) {
      away(); e.setTouchInput({ throttle: 0, brake: 0, steer: 0 }); e.update(1 / 60); e.player.lat = 0;
      if (k >= 1 && e.flameFx.alive > peak) {
        peak = e.flameFx.alive;
        if (cam) cam();
        best = grab();
      }
    }
    out[label] = { png: best, alive: peak, car: e.carBody.userData?.carId ?? null };
  };
  run("chase", null);
  run("tips", () => {
    const tips = e.carBody.userData.exhaustTips;
    const t = e.carBody.localToWorld(tips[0].clone());
    const back = e.carBody.localToWorld(tips[0].clone().add(new THREE.Vector3(0, 0, -1.2)));
    const side = e.carBody.localToWorld(tips[0].clone().add(new THREE.Vector3(2.6, 0.55, -2.4)));
    e.camera.position.copy(side); e.camera.lookAt(t.clone().lerp(back, 0.45));
    e.camera.fov = 40; e.camera.updateProjectionMatrix();
  });
  Math.random = rnd;
  return out;
});
for (const [k, v] of Object.entries(shots)) {
  if (v.png) writeFileSync(`${OUT}/flame-${k}.png`, Buffer.from(v.png.split(",")[1], "base64"));
  console.log(k, "flame particles", v.alive, "car", v.car);
}
await browser.close();
