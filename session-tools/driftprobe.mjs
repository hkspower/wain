import { chromium } from "playwright-core";
import { writeFileSync } from "node:fs";
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ["--use-gl=angle","--enable-webgl","--no-sandbox","--disable-dev-shm-usage"] });
const page = await b.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(180000);
page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded","2"); localStorage.setItem("gulf-road-nights-coach","3"); localStorage.setItem("gulf-road-nights-settings", JSON.stringify({ sky: "night" })); });
await page.reload({ waitUntil: "networkidle" });
await page.click("text=START ENGINE");
await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 180000 });
await page.waitForTimeout(2000);
const r = await page.evaluate(() => {
  const e = window.__grnEngine; e.setPaused(true); e.locked = false;
  const kd0 = JSON.parse(localStorage.getItem("gulf-road-nights-garage") ?? "{}").kd ?? null;
  const dt = 1 / 60; let maxYaw = 0, spun = false, startedAt = null;
  const step = (n, input, v) => { for (let i = 0; i < n; i++) { e.setTouchInput(input); e.touch.drift = !!input.drift; if (v) e.player.speed = Math.max(e.player.speed, v); e.update(dt); maxYaw = Math.max(maxYaw, Math.abs(e.driftYaw)); window.__maxRun = Math.max(window.__maxRun || 0, e.ds.run); window.__maxKd = Math.max(window.__maxKd || 0, e.driftKd); window.__lat = Math.max(window.__lat||0, Math.abs(e.player.lat)); if (e.ds.spinT > 0) spun = true; } };
  let bumps = 0; const pb = e.events.onBump; e.events.onBump = () => { bumps++; pb?.(); };
  const centre = (n, thr) => { for (let i = 0; i < n; i++) { const st = Math.max(-1, Math.min(1, -(e.player.lat * 0.11 + e.heading * 2.4))); e.setTouchInput({ throttle: thr, steer: st, brake: 0 }); e.touch.drift = false; e.update(dt); maxYaw = Math.max(maxYaw, Math.abs(e.driftYaw)); window.__maxRun = Math.max(window.__maxRun || 0, e.ds.run); window.__maxKd = Math.max(window.__maxKd || 0, e.driftKd); } };
  centre(120, 1);
  e.player.speed = 12.5; step(20, { throttle: 1, steer: 1, drift: true }, 12.5);
  const lowSpeedYaw = Math.abs(e.driftYaw); const before = 0;
  centre(180, 0.6);
  e.player.speed = 30; step(14, { throttle: 1, steer: 0.8, drift: true }, 30);
  step(50, { throttle: 0.9, steer: 0.25, drift: false }, 29);
  const held = Math.abs(e.driftYaw), run = e.ds.run;
  centre(240, 0.5);
  window.__lat = bumps;
  const kd1 = JSON.parse(localStorage.getItem("gulf-road-nights-garage") ?? "{}").kd ?? null;
  const quads = e.skidPos ? Array.from({ length: e.skidPos.length / 18 }, (_, i) => e.skidPos[i * 18] !== 0 || e.skidPos[i * 18 + 2] !== 0).filter(Boolean).length : 0;
  return { kd0, kd1, lowSpeedYawDeg: +(lowSpeedYaw * 57.3).toFixed(1), beforeDeg: +(before*57.3).toFixed(1), heldDeg: +(held * 57.3).toFixed(1), maxYawDeg: +(maxYaw * 57.3).toFixed(1), run: Math.round(run), spun, skidQuads: quads, driftKd: e.driftKd, maxRun: Math.round(window.__maxRun), maxKd: window.__maxKd, bumps: window.__lat, half: +e.track.halfWidthAt(e.player.s).toFixed(1), inBattle: e.inBattle, cine: !!e.cine };
});
console.log(JSON.stringify(r));
const png = await page.evaluate(() => {
  const e = window.__grnEngine; const p = e.skidPos; let n = 0, cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < p.length; i += 3) { if (p[i] === 0 && p[i+2] === 0) continue; cx += p[i]; cy += p[i+1]; cz += p[i+2]; n++; }
  cx /= n; cy /= n; cz /= n;
  // the densest stretch: the last 60 quads written
  const h = ((e.skidHead - 30 + 900) % 900) * 18; const tx = p[h], ty = p[h+1], tz = p[h+2];
  const cam = e.camera.clone(); cam.position.set(tx + 5, ty + 9, tz + 5); cam.lookAt(tx, ty, tz); cam.updateMatrixWorld();
  e.renderer.render(e.scene, cam);
  return e.renderer.domElement.toDataURL("image/jpeg", 0.9);
});
writeFileSync(process.argv[2], Buffer.from(png.split(",")[1], "base64"));
await b.close();
