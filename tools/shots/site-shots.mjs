#!/usr/bin/env node
// The website's preview pictures: real frames of the game, one of the new cars in each.
//
//   npm run dev                                   # or a production build, see --base
//   node tools/shots/site-shots.mjs               # all of them
//   node tools/shots/site-shots.mjs night rain    # just those
//   node tools/shots/site-shots.mjs --base http://127.0.0.1:3012 --out press/shots
//
// The set this replaces was the old white coupe parked in the middle of the road, most of it
// under a day sky, one still carrying the game's previous name. The page says "Real frames from
// the game, not mock-ups", so nothing here is drawn, composited or retouched: the engine is
// paused, the hour, place, weather and cars are set, the game takes its own steps to settle, and
// what is written is the game's own canvas. Only the camera is ours, and it stands on the road.
//
// `node scripts/build-site-images.mjs` turns the PNGs into public/images/shots/*.webp.
import { chromium } from "playwright-core";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

const argv = process.argv.slice(2);
const opt = (name, fallback) => { const i = argv.indexOf(name); return i < 0 ? fallback : argv.splice(i, 2)[1]; };
const BASE = opt("--base", "http://localhost:3000");
const OUT = opt("--out", "press/shots");
const TIER = opt("--tier", "high");
const W = Number(opt("--w", "1920")), H = Math.round((W / 16) * 9);
const exe = [
  process.env.CHROME_PATH,
  process.env.PLAYWRIGHT_BROWSERS_PATH && `${process.env.PLAYWRIGHT_BROWSERS_PATH}/chromium`,
  "/opt/pw-browsers/chromium", "/usr/bin/chromium", "/usr/bin/google-chrome",
].filter(Boolean).find((p) => existsSync(p));
if (!exe) { console.error("No Chromium found. Set CHROME_PATH."); process.exit(2); }
mkdirSync(OUT, { recursive: true });

// m: metres from the start line. cam and look: [ahead, across, up] in metres from the car, where
// across is toward the car's own +x. ev: stops over the meter's night floor.
// mate: another car on the road, `ahead` metres in front, in its own lane.
const SHOTS = [
  { name: "night", car: "black-demon", m: 2203, cam: [-6.0, 2.7, 0.85], look: [3.4, -1.1, 1.25], fov: 42, exposure: 0.98 },
  { name: "towers", car: "zeta-300-gtr", m: -150, cam: [-7.2, 2.6, 1.25], look: [9, -0.6, 2.6], fov: 46 },
  { name: "towersday", car: "zeta-300-gtr", m: -150, cam: [-7.2, 2.6, 1.25], look: [9, -0.6, 2.6], fov: 46, hour: 16.5, exposure: 1.0 },
  { name: "rain", car: "black-demon", m: 1281, cam: [6.6, 2.7, 0.75], look: [-0.6, 0, 0.55], fov: 40, wx: "downpour", exposure: 0.65 },
  { name: "city", car: "kaiju-r", m: 587, cam: [-6.2, -2.9, 1.05], look: [4, 0.8, 1.7], fov: 48 },
  { name: "coast", car: "falcon-720", m: 1300, cam: [5.6, -3.4, 0.95], look: [-0.8, 0.3, 0.6], fov: 42 },
  { name: "love", car: "sharq-hatch", m: 6155, cam: [-6.0, 2.6, 1.2], look: [6, -0.8, 1.7], fov: 46 },
  { name: "station", car: "jahra-pickup", m: 3888, cam: [-6.6, -2.6, 1.4], look: [6, 1.6, 1.3], fov: 48 },
  { name: "drift", car: "hawally-2t", m: 2400, cam: [-6.2, 3.6, 1.2], look: [0.2, 0, 0.6], fov: 40, drift: true },
  { name: "ring", car: "zeta-300", m: 5400, cam: [6.8, 2.5, 0.95], look: [-1.2, -0.6, 0.6], fov: 42, mate: { car: "sahara-v12", ahead: -7, lat: 1.75 } },
  { name: "dawn", car: "sahara-v12", m: 2203, cam: [-6.6, 2.8, 1.1], look: [4, -0.6, 1.1], fov: 44, hour: 5.7 },
];
const wanted = argv.filter((a) => !a.startsWith("--"));
const list = wanted.length ? SHOTS.filter((s) => wanted.includes(s.name)) : SHOTS;
if (!list.length) { console.error(`no such picture. known: ${SHOTS.map((s) => s.name).join(", ")}`); process.exit(2); }

const browser = await chromium.launch({
  executablePath: exe,
  args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage", "--force-color-profile=srgb"],
});
const page = await browser.newPage({ viewport: { width: 480, height: 270 } }); // small until the world is built
page.setDefaultTimeout(300000);
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message.slice(0, 200)));
// A build made for the live site asks it for its models. They are answered from BASE instead, so a
// build can be photographed before its files are live.
await page.route(/^https:\/\/www\.nightracergame\.com\//, async (route) => {
  const u = new URL(route.request().url());
  const a = await fetch(BASE + u.pathname + u.search).catch(() => null);
  if (!a) return route.abort();
  await route.fulfill({
    status: a.status, contentType: a.headers.get("content-type") ?? "",
    headers: { "access-control-allow-origin": "*" }, body: Buffer.from(await a.arrayBuffer()),
  });
});
await page.goto(`${BASE}/race`, { waitUntil: "load" });
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem("gulf-road-nights-onboarded", "2");
  localStorage.setItem("gulf-road-nights-coach", "3");
  localStorage.setItem("gulf-road-nights-settings", JSON.stringify({ sky: "night", weather: "clear" }));
});
await page.reload({ waitUntil: "load" });
// Signs are painted when the engine is built, so every face is loaded before that.
await page.evaluate(async () => {
  await Promise.all([...document.fonts].map((f) => f.load().catch(() => null)));
  await document.fonts.ready;
});
for (let i = 0; i < 12; i++) {
  await page.locator("text=START ENGINE").first().click({ timeout: 15000 }).catch(() => {});
  if (await page.waitForFunction(() => !!window.__grnEngine && !!window.__grnThree, null, { timeout: 20000 }).then(() => true, () => false)) break;
}
await page.waitForFunction(() => ["road", "cityBlocks", "street-columns", "palm-trunks"].every((n) => !!window.__grnEngine.scene?.getObjectByName(n)));

// The world is built, so the game's own frame loop stops here. It went on drawing full-size frames
// behind every staging step, paused or not, and on a software renderer that was nine tenths of the
// time. From here on nothing is drawn but what this script asks for.
await page.evaluate(async () => {
  const count = () => { let n = 0; window.__grnEngine.scene.traverse((o) => { if (o.isMesh) n++; }); return n; };
  let last = -1, still = 0;
  for (let i = 0; i < 60 && still < 4; i++) { const n = count(); still = n === last ? still + 1 : 0; last = n; await new Promise((r) => setTimeout(r, 700)); }
  window.requestAnimationFrame = () => 0;
});
await page.setViewportSize({ width: W, height: H });
await page.evaluate(() => window.__grnEngine.resize());

let wearing = "";
for (const shot of list) {
  const t = Date.now();
  if (shot.car !== wearing) {
    await page.evaluate(({ car, tier }) => {
      const e = window.__grnEngine;
      e.setPaused(true);
      localStorage.setItem("gulf-road-nights-garage", JSON.stringify({
        car, cars: [car], owned: [], kd: 99999, equipped: { paint: "paint-white", glow: "glow-none" }, // the card's own colour
      }));
      e.applyGarage();
      e.applyQualityTier(tier);
    }, { car: shot.car, tier: TIER });
    // The car's own model and tyres arrive after the car does. Two quiet seconds with no new
    // geometry is "arrived": a picture taken before that is of the stand-in.
    await page.evaluate(async () => {
      const count = () => { let n = 0; window.__grnEngine.carBody.traverse((o) => { if (o.isMesh) n += o.geometry.attributes.position?.count ?? 0; }); return n; };
      let last = -1, still = 0;
      for (let i = 0; i < 120 && still < 8; i++) { const n = count(); still = n === last ? still + 1 : 0; last = n; await new Promise((r) => setTimeout(r, 500)); }
    });
    wearing = shot.car;
  }
  const r = await page.evaluate(async (s) => {
    const e = window.__grnEngine, T = window.__grnThree, V = T.Vector3;
    const hour = s.hour ?? 2.5, at = s.m < 0 ? e.track.length + s.m : s.m, lat = s.lat ?? -1.75;
    e.timeReal = false; e.timeCycling = false; e.timeHours = hour;
    e.world.setTimeOfDay(hour); e.applyDaylight();
    e.setWeather(s.wx ?? "clear"); e.weather.wetness = s.wx ? 1 : 0;
    e.setHighBeam(false);
    if (s.mate && e.rival && e.rival.def.carId !== s.mate.car) {
      for (let i = 0; i < 12 && e.rival.def.carId !== s.mate.car; i++) { e.rivalIndex = i; e.spawnRival(); }
    }
    const far = () => {
      const f = e.track.wrap(at + e.track.length / 2);
      for (const c of e.traffic) c.s = f;
      if (!e.rival) return;
      if (s.mate) { e.rival.s = e.track.wrap(e.player.s + s.mate.ahead); e.rival.lat = e.rival.targetLat = s.mate.lat; e.rival.speed = 25; }
      else { e.rival.s = f; e.rival.speed = 0; }
    };
    const v = s.drift ? 38 : 25, N = s.drift ? 150 : 24;
    Object.assign(e, { heading: 0, steerSmooth: 0, slipVel: 0, driftYaw: 0, roll: 0, rollVel: 0, pitch: 0, pitchVel: 0 });
    if (s.drift && window.__grnDriftModel) Object.assign(e.ds, window.__grnDriftModel.newDriftState());
    e.touch.drift = !!s.drift;
    for (let i = 0; i < N; i++) {
      e.player.s = e.track.wrap(at + ((i - N) * v) / 60); e.player.lat = lat; e.player.speed = v; e.prevSpeed = v;
      far();
      e.setTouchInput({ steer: s.drift ? 1 : 0, throttle: s.drift ? 1 : 0.3, brake: 0 });
      e.update(1 / 60);
      if (s.drift && Math.abs(e.driftYaw) > 0.5) break;
      if (i % 20 === 0) await new Promise((f) => setTimeout(f, 0));
    }
    e.touch.drift = false;
    e.carBody.updateWorldMatrix(true, true);
    const m = e.carBody.matrixWorld, c = new V().setFromMatrixPosition(m);
    const f = new V().setFromMatrixColumn(m, 2).setY(0).normalize(), d = new V().setFromMatrixColumn(m, 0).setY(0).normalize();
    const point = (q) => c.clone().addScaledVector(f, q[0]).addScaledVector(d, q[1]).setY(c.y + q[2]);
    const cam = e.camera;
    cam.position.copy(point(s.cam)); cam.lookAt(point(s.look)); cam.fov = s.fov;
    cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    e.updateBeamVisibility();
    // The paint's reflections are of where the car stands now, not of where the last picture was.
    if (e.renderProbe) { while (e.probeFace !== 0) e.renderProbe(); for (let i = 0; i < 6; i++) e.renderProbe(); }
    // The meter adapts a step a frame and a frame here is seconds, so the exposure it settles at is
    // set outright: its night floor lifted by a third of a stop, or the game's own daylight setting.
    e.setExposure(0, false); e.setManualExposure(s.exposure ?? 0.78);
    for (let i = 0; i < 3; i++) e.composer.render();
    const p = e.track.pointAt(at, new V()), side = e.track.sideAt(at, new V());
    return { png: e.renderer.domElement.toDataURL("image/png"), car: s.car, mate: s.mate ? e.rival?.def.carId : undefined,
      size: e.renderer.getDrawingBufferSize(new T.Vector2()).toArray(), yaw: +e.driftYaw.toFixed(2),
      camFromMiddle: +((cam.position.x - p.x) * side.x + (cam.position.z - p.z) * side.z).toFixed(1) };
  }, shot);
  writeFileSync(`${OUT}/${shot.name}.png`, Buffer.from(r.png.split(",")[1], "base64"));
  delete r.png;
  console.log(`${shot.name.padEnd(10)} ${((Date.now() - t) / 1000).toFixed(0)} s ${JSON.stringify(r)}`);
}
await browser.close();
console.log(`${list.length} pictures in ${OUT}/`);
