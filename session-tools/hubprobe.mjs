import { chromium } from "/home/user/wain/node_modules/playwright-core/index.mjs";
import { existsSync } from "node:fs";
const exe = ["/usr/bin/chromium", "/usr/bin/google-chrome", "/opt/pw-browsers/chromium"].find((p) => existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"], headless: true });
const page = await browser.newPage({ viewport: { width: 900, height: 520 } });
page.setDefaultTimeout(120000);
await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
await page.reload({ waitUntil: "networkidle" });
await page.click("text=START ENGINE");
await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 120000 });
await page.waitForFunction(() => window.__grnEngine?.rival?.mesh?.userData?.wholeCarVerdict === "loaded" || !window.__grnEngine?.rival?.mesh?.userData?.wholeCar, null, { timeout: 180000 }).catch(() => {}); await page.waitForTimeout(3000);
const out = await page.evaluate(() => {
  const e = window.__grnEngine;
  const r = e.rival;
  e.setPaused(true);
  const V = e.camera.position.constructor;
  const away = e.track.wrap(3060 + e.track.length / 2);
  for (const t of e.traffic) t.s = away;
  e.player.s = 2400; e.player.speed = 30; e.player.lat = 0;
  e.setTouchInput({ throttle: 0, brake: 0, steer: 0 });
  r.state = "cruise"; r.lat = 0; r.targetLat = 0;
  const wheelInfo = (mesh) => {
    mesh.updateWorldMatrix(true, true);
    const R = mesh.userData.wheelR; const rest0 = mesh.userData.wheels.map((w) => w.userData.restY);
    return {
      R,
      scale: [mesh.scale.x, mesh.scale.y, mesh.scale.z],
      meshY: mesh.position.y,
      wheels: mesh.userData.wheels.map((w, i) => {
        w.updateWorldMatrix(true, false);
        const wy = new V().setFromMatrixPosition(w.matrixWorld).y;
        return { i, local: [w.position.x, w.position.y, w.position.z].map((v) => +v.toFixed(4)), restY: w.userData.restY, hub: +((wy - mesh.position.y - R) * 1000).toFixed(2), rotZ: +w.rotation.z.toFixed(4) };
      }),
    };
  };
  const samples = [];
  for (let i = 0; i < 90; i++) {
    r.s = 3040 + i * 0.4; r.speed = 33; r.sp = 100;
    e.update(1 / 60);
    r.speed = 33;
    if (i === 0 || i === 30 || i === 60 || i === 89) {
      const info = wheelInfo(r.mesh);
      samples.push({ i, roll: +(r.body.roll * 180 / Math.PI).toFixed(2), info });
    }
  }
  return { car: r.def.carId, samples };
});
console.log(JSON.stringify(out, null, 1));
await browser.close();
