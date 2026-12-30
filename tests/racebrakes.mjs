// Braking in a race, in the running game: real keys, the phone's button, a
// trigger, and the lamps on every car you can come up behind.
//
// tests/braking.mjs proves the arithmetic. This proves the car on the road
// answers to it: that S reaches the foot, that W stops pushing when S goes
// down, that a car with no anti-lock still turns with the brakes on, that a
// rival with a lead drives instead of stabbing at a switch, and that a rear
// lamp lights on somebody else's car when they brake.
//
//   npm run dev            # in another shell
//   npm run test:racebrakes
import { chromium } from "playwright-core";
import { existsSync } from "node:fs";

const exe = [
  process.env.CHROME_PATH,
  process.env.PLAYWRIGHT_BROWSERS_PATH && `${process.env.PLAYWRIGHT_BROWSERS_PATH}/chromium/chrome-linux/chrome`,
  process.env.PLAYWRIGHT_BROWSERS_PATH && `${process.env.PLAYWRIGHT_BROWSERS_PATH}/chromium`,
  "/usr/bin/chromium",
].filter(Boolean).find((p) => existsSync(p));
if (!exe) { console.error("No Chromium found. Set CHROME_PATH, or run: npx playwright install chromium"); process.exit(2); }
const browser = await chromium.launch({
  executablePath: exe,
  args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"],
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
page.setDefaultTimeout(180000);
const errors = [];
page.on("pageerror", (e) => { errors.push(e.message); console.log("PAGEERROR:", e.message); });
await page.goto("http://localhost:3000/race", { waitUntil: "domcontentloaded" });
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem("gulf-road-nights-onboarded", "2");
  localStorage.setItem("gulf-road-nights-coach", "3");
});
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
await page.click("text=START ENGINE");
await page.waitForFunction(() => !!window.__grnEngine && !!window.__grnDebug && !!window.__grnTail && !!window.__grnShowroom, null, { timeout: 180000 });

const fail = [];
const check = (c, m) => { if (!c) fail.push(m); return c ? "ok" : "FAIL"; };

await page.evaluate(() => {
  const e = window.__grnEngine;
  e.skipCinematic?.();
  e.setPaused(true); // stepped by hand from here
  window.__stage = (id, kmh) => {
    e.tune = window.__grnShowroom.tuneFor(id);
    e.locked = false; e.cine = null; e.rollingStart = null; e.inBattle = false;
    e.player.s = 2300; e.player.lat = 0; e.player.speed = kmh / 3.6;
    e.heading = 0; e.steerSmooth = 0; e.driftYaw = 0; e.slipVel = 0; e.shake = 0; e.boost = 0;
    Object.assign(e.ds, { run: 0, chain: 1, spinT: 0, sinceSlide: 99, lastSide: 0, lastSteer: 0, feintT: 0 });
    Object.assign(e.bs, { lock: 0, temp: 0, pulse: 0 });
    e.foot.press = 0; e.pad.brake = 0; e.touch.drift = false;
    e.fuel = e.tune.tankLitres; e.outOfFuel = false;
    for (const t of e.traffic) t.s = e.track.wrap(e.player.s + e.track.length / 2);
    if (e.rival) e.rival.s = e.track.wrap(e.player.s + e.track.length / 2);
    e.setTouchInput({ throttle: 0, brake: 0, steer: 0 });
  };
  /** Roll to a stop on whatever is held, or for `secs`. */
  window.__roll = (secs = 30) => {
    let d = 0, n = 0, lock = 0, locked = 0, across = 0;
    while (e.player.speed > 0.3 && n < secs * 60) {
      e.update(1 / 60);
      d += e.player.speed / 60; n++;
      lock = Math.max(lock, e.bs.lock);
      if (e.bs.lock > 0.35) locked += 1 / 60;
      if (Math.abs(e.player.lat) > 4.5) { across += e.player.lat; e.player.lat = 0; } // clear of the wall
    }
    return { d: +d.toFixed(1), t: +(n / 60).toFixed(2), lock: +lock.toFixed(2), locked: +locked.toFixed(2), across: +(across + e.player.lat).toFixed(1), kmh: Math.round(e.player.speed * 3.6) };
  };
});
/** From 200 km/h with these keys held down for real. Pressed first, then the
 *  car is put on the road and rolled in one call: the page's own frames run
 *  between two calls, and they were braking the car before it was measured. */
const held = async (car, keys, secs = 30, kmh = 200) => {
  for (const k of keys) await page.keyboard.down(k);
  const r = await page.evaluate(([c, v, s]) => { window.__stage(c, v); return window.__roll(s); }, [car, kmh, secs]);
  for (const k of keys) await page.keyboard.up(k);
  return r;
};

// --- 1. Demon Hunter, sold with ceramic brakes and no anti-lock ---
const s = await held("black-demon", ["s"]);
const ws = await held("black-demon", ["w", "s"]);
console.log(`keys        Demon Hunter 200-0 on S ${s.d} m (lock ${s.lock}); with W still down ${ws.d} m`);
check(s.lock < 0.1, `the S key locks the wheels in a straight line (${s.lock})`);
check(s.d < 45, `200-0 took ${s.d} m: it was 51.5 with the wheels locked, and the kit is worth 40.5`);
check(ws.d < s.d * 1.05, `the gas still fights the brakes: ${ws.d} m with W held against ${s.d} m without`);

const phone = await page.evaluate(() => { window.__stage("black-demon", 200); const e = window.__grnEngine; e.setTouchInput({ brake: 1, throttle: 1 }); return window.__roll(); });
console.log(`phone       both buttons held ${phone.d} m`);
check(Math.abs(phone.d - ws.d) < 0.5, "the phone's buttons and the keys stop the same car differently");

const flat = await page.evaluate(() => { window.__stage("black-demon", 200); window.__grnEngine.pad.brake = 1; const r = window.__roll(); window.__grnEngine.pad.brake = 0; return r; });
console.log(`trigger     pulled all the way ${flat.d} m (lock ${flat.lock})`);
check(flat.lock > 0.9 && flat.d > s.d + 5, "a trigger pulled all the way no longer locks a car with no anti-lock");

// --- 2. Braking and turning at once ---
const turn = await held("black-demon", ["s", "d"], 1);
console.log(`dodge       a second of S and D from 200: ${turn.across} m across the road, wheels locked ${turn.locked} s, down to ${turn.kmh} km/h`);
check(Math.abs(turn.across) > 5, `braking and turning moves the car ${turn.across} m in a second: it ploughs straight on (it was 2.9)`);
check(turn.locked < 0.3, `the wheels stay locked for ${turn.locked} s of a turn`);

// --- 3. A car with anti-lock is where it was ---
const abs = await held("sahara-v12", ["s"]);
console.log(`anti-lock   Sahara V12 200-0 on S ${abs.d} m`);
check(abs.d > 52 && abs.d < 58 && abs.lock === 0, `a car with anti-lock moved: ${abs.d} m from 200, it was 55.1`);

// --- 4. At a standstill the two pedals still fight: that is a burnout ---
const burn = await page.evaluate(() => {
  window.__stage("sahara-v12", 0);
  const e = window.__grnEngine;
  e.setTouchInput({ brake: 1, throttle: 1 });
  let spin = 0;
  for (let i = 0; i < 40; i++) { e.update(1 / 60); spin = Math.max(spin, e.wheelspin); }
  return { gas: e.throttle, spin: +spin.toFixed(1), kmh: +(e.player.speed * 3.6).toFixed(1) };
});
console.log(`burnout     both pedals at a standstill: gas ${burn.gas}, wheelspin ${burn.spin} m/s², ${burn.kmh} km/h`);
check(burn.gas === 1 && burn.spin > 0.5, "holding the brake at a standstill cuts the gas, so there is no burnout");

// --- 5. The rival, ahead and matched ---
const pace = await page.evaluate(() => {
  const e = window.__grnEngine;
  window.__stage("sharq-hatch", 120);
  e.rivalIndex = 0;
  e.spawnRival();
  const r = e.rival;
  e.events.onBattleStart = () => {};
  e.startBattle(r);
  e.bstat.dist = -1e9;
  // On the old switch, 120 m clear, with you holding nine tenths of the
  // speed it is matched to: the one place it could never settle.
  const hold = (e.tune.topSpeedKmh / 3.6) * 0.92;
  e.player.s = 200; r.s = 318; r.speed = e.player.speed = hold;
  for (const t of e.traffic) { t.lat = 200; t.homeLat = 200; }
  let stabs = 0, was = false, worst = 0, far = 0;
  for (let i = 0; i < 60 * 25; i++) {
    const v = r.speed;
    e.player.speed = hold;
    e.player.sp = r.sp = 100;
    e.setTouchInput({ throttle: 1, brake: 0, steer: Math.max(-1, Math.min(1, -(e.player.lat * 0.11 + e.heading * 2.4))) });
    e.update(1 / 60);
    const shed = (v - r.speed) * 60;
    worst = Math.max(worst, shed);
    if (shed > 9.81 && !was) stabs++;
    was = shed > 9.81;
    far = Math.max(far, e.track.deltaAhead(e.player.s, r.s));
  }
  return { stabs, worst: +(worst / 9.81).toFixed(2), far: Math.round(far) };
});
console.log(`rival       25 s in front, up to ${pace.far} m clear: ${pace.stabs} stabs of the brakes, worst ${pace.worst} g`);
check(pace.far > 100, `the rival never got far enough ahead (${pace.far} m) to be tested`);
check(pace.stabs === 0, `a rival with a lead stabbed its brakes ${pace.stabs} times in 25 s (it was once every third of a second)`);

// --- 6. ...and off the line: it pulls like a car, not at 1.3 g ---
const start = await page.evaluate(() => {
  const e = window.__grnEngine;
  window.__stage("wain-special", 50);
  e.rivalIndex = 0;
  e.spawnRival();
  const r = e.rival;
  e.startBattle(r);
  e.bstat.dist = -1e9;
  e.player.s = r.s = 200; r.speed = e.player.speed = 14;
  for (const t of e.traffic) { t.lat = 200; t.homeLat = 200; }
  let far = 0, near = 0;
  for (let i = 0; i < 60 * 20; i++) {
    e.setTouchInput({ throttle: 1, brake: 0, steer: Math.max(-1, Math.min(1, -(e.player.lat * 0.11 + e.heading * 2.4))) });
    e.update(1 / 60);
    const g = e.track.deltaAhead(e.player.s, r.s);
    far = Math.max(far, g); near = Math.min(near, g);
  }
  return { far: Math.round(far), near: Math.round(near), me: Math.round(e.player.sp), them: Math.round(r.sp) };
});
console.log(`first race  the free car flat out for 20 s from the flag: ${start.far} m behind at worst, points ${start.me} to ${start.them}`);
check(start.far < 40 && start.me > 50, `the first rival is ${start.far} m clear of a driver who made no mistake (it was 170), who has ${start.me} points left`);

// --- 7. Brake lamps on everybody else ---
const lamps = await page.evaluate(() => {
  const e = window.__grnEngine, T = window.__grnTail;
  const lens = (m) => +(m.userData.tailCoreMat ?? m.userData.tailMat).emissiveIntensity.toFixed(2);
  const out = { idle: T.coreIdle, brake: T.coreBrake };
  const r = e.rival;
  out.rivalRolling = lens(r.mesh);
  // Out of your tow and far too fast for where it is: it has to brake.
  r.s = e.track.wrap(e.player.s + 40); r.speed = e.player.speed * 1.5;
  e.update(1 / 60); out.rivalBraking = lens(r.mesh);
  for (let i = 0; i < 240; i++) { e.player.sp = r.sp = 100; e.update(1 / 60); }
  out.rivalSettled = lens(r.mesh);
  e.inBattle = false; r.state = "cruise";
  // A civilian closing on a slower one in its lane.
  const a = e.traffic[0], b = e.traffic[1];
  b.lat = a.lat = b.homeLat = a.homeLat = 1.75; b.s = e.track.wrap(e.player.s + 200); a.s = e.track.wrap(b.s - 10); a.speed = 30; b.speed = 15;
  e.update(1 / 60); out.trafficBraking = lens(a.mesh); out.trafficAhead = lens(b.mesh);
  for (let i = 0; i < 300; i++) e.update(1 / 60);
  out.trafficSettled = lens(a.mesh);
  // Another player, whose pedal never crosses the wire: only their speed does.
  e.upsertRemote(9902, "Tester", "#cc2222");
  const o = e.remotes.get(9902);
  o.mesh.visible = true; o.snapSpeed = 60; o.accel = -25; e.update(1 / 60); out.playerBraking = lens(o.mesh);
  o.accel = -4; for (let i = 0; i < 30; i++) e.update(1 / 60); out.playerLifting = lens(o.mesh);
  e.removeRemote(9902);
  return out;
});
console.log(`lamps       rolling ${lamps.idle}, on the brakes ${lamps.brake}: rival ${lamps.rivalRolling} > ${lamps.rivalBraking} > ${lamps.rivalSettled}, ` +
  `traffic ${lamps.trafficBraking} > ${lamps.trafficSettled}, another player ${lamps.playerBraking} > ${lamps.playerLifting}`);
check(lamps.rivalRolling === lamps.idle && lamps.rivalBraking === lamps.brake && lamps.rivalSettled === lamps.idle, "a rival's brake lamps do not follow its brakes");
check(lamps.trafficBraking === lamps.brake && lamps.trafficAhead === lamps.idle && lamps.trafficSettled === lamps.idle, "traffic's brake lamps do not follow its brakes");
check(lamps.playerBraking === lamps.brake && lamps.playerLifting === lamps.idle, "another player's brake lamps do not follow their speed");

check(errors.length === 0, `${errors.length} page errors`);
console.log(fail.length ? `\nFAILURES (${fail.length}):\n- ${fail.join("\n- ")}` : "\nPASS");
await browser.close();
process.exit(fail.length ? 1 : 0);
