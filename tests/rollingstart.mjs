// The rolling start, after the film: three horns, both cars held at the start
// speed with no throttle until the flag, and the flag on the third horn. A
// throttle before the third horn is a false start: the horns begin again.
//
//   npm run dev
//   node tests/rollingstart.mjs
import { chromium } from "playwright-core";
import { existsSync } from "node:fs";

const C = [
  process.env.CHROME_PATH,
  process.env.PLAYWRIGHT_BROWSERS_PATH && `${process.env.PLAYWRIGHT_BROWSERS_PATH}/chromium/chrome-linux/chrome`,
  process.env.PLAYWRIGHT_BROWSERS_PATH && `${process.env.PLAYWRIGHT_BROWSERS_PATH}/chromium`,
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].filter(Boolean);
const exe = C.find((p) => existsSync(p));
if (!exe) {
  console.error("No Chromium found. Set CHROME_PATH, or run: npx playwright install chromium");
  process.exit(2);
}
const browser = await chromium.launch({
  executablePath: exe,
  args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"],
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 900, height: 520 } });
page.setDefaultTimeout(180000);
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem("gulf-road-nights-onboarded", "2");
  localStorage.setItem("gulf-road-nights-coach", "3");
});
await page.reload({ waitUntil: "networkidle" });
await page.click("text=START ENGINE");
await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 180000 });
await page.waitForTimeout(2000);

const fail = [];
const check = (c, m) => { if (!c) fail.push(m); return c ? "ok" : "FAIL"; };

// Put the car and the rival side by side, then take the film's path to the flag.
const run = await page.evaluate(() => {
  const e = window.__grnEngine;
  e.setPaused(true);
  const setup = () => {
    e.spawnRival();
    const r = e.rival;
    e.inBattle = false;
    e.locked = false;
    e.cine = null;
    e.player.s = 2400;
    e.player.lat = 0;
    e.player.speed = 14;
    e.heading = 0;
    e.steerSmooth = 0;
    e.slipVel = 0;
    e.touch.throttle = 0;
    r.s = e.track.wrap(2400 + 20);
    r.lat = 5.25;
    r.speed = 14;
    r.state = "cruise";
    return r;
  };
  const sound = e.sound;
  const horns = [];
  let t = 0;
  let hornOnCount = 0;
  if (sound) {
    const realOn = sound.hornOn.bind(sound);
    const realOff = sound.hornOff.bind(sound);
    sound.hornOn = () => { horns.push(+t.toFixed(2)); hornOnCount++; realOn(); };
    sound.hornOff = () => realOff();
  }
  const step = () => { e.update(1 / 60); t += 1 / 60; };

  // Run 1: no throttle. Three horns, held, then the flag.
  const r = setup();
  horns.length = 0; t = 0;
  e.startBattle(r, true);
  let held = true, throttleLocked = true, speedsMatched = true;
  let goAt = null;
  for (let i = 0; i < 240; i++) {
    step();
    if (e.rollingStart) {
      if (Math.abs(e.player.speed - 14) > 1e-6 || Math.abs(r.speed - 14) > 1e-6) held = false;
      if (e.throttle !== 0) throttleLocked = false;
      if (Math.abs(e.player.speed - r.speed) > 1e-6) speedsMatched = false;
    } else if (goAt === null) {
      goAt = +t.toFixed(2);
      break;
    }
  }
  const run1 = { horns: horns.slice(), goAt, held, throttleLocked, speedsMatched, hornOnCount };

  // Run 2: a throttle before the third horn. The horns must begin again.
  const r2 = setup();
  horns.length = 0; t = 0; hornOnCount = 0;
  e.startBattle(r2, true);
  let falseStartSeen = false;
  for (let i = 0; i < 40; i++) step(); // about 0.66 s: the first horn has sounded
  e.touch.throttle = 1;
  for (let i = 0; i < 6; i++) step();
  const afterJump = e.rollingStart ? e.rollingStart.horns : -1;
  falseStartSeen = afterJump === 0;
  e.touch.throttle = 0;
  const hornsBeforeRestart = horns.length;
  let goAt2 = null;
  for (let i = 0; i < 360; i++) {
    step();
    if (!e.rollingStart) { goAt2 = +t.toFixed(2); break; }
  }
  const run2 = { falseStartSeen, afterJump, hornsBeforeRestart, hornsTotal: horns.length, goAt2 };

  e.touch.throttle = 0;
  e.inBattle = false;
  e.rollingStart = null;
  return { run1, run2 };
});

const { run1, run2 } = run;
console.log("three horns, one second apart, and the flag on the third");
console.log(`  horns at ${run1.horns.join(", ")} s, flag at ${run1.goAt} s  ${check(run1.horns.length === 3 && run1.goAt !== null && run1.goAt >= run1.horns[2], `horns ${run1.horns.join(",")} flag ${run1.goAt}`)}`);
console.log(`  both cars held at 14 m/s until the flag  ${check(run1.held, "a car moved off the start speed during the horns")}`);
console.log(`  no throttle until the flag  ${check(run1.throttleLocked, "throttle reached the car before the flag")}`);
console.log(`  the two cars matched in speed  ${check(run1.speedsMatched, "the cars drifted apart in speed")}`);
console.log("false start: a throttle before the third horn");
console.log(`  horns reset to zero  ${check(run2.falseStartSeen, `horns after the jump: ${run2.afterJump}`)}`);
console.log(`  horns begin again to three, then the flag  ${check(run2.hornsTotal >= 4 && run2.goAt2 !== null, `horns ${run2.hornsTotal}, flag ${run2.goAt2}`)}`);

await browser.close();
if (fail.length) {
  console.log(`\n${fail.length} problem${fail.length === 1 ? "" : "s"}:`);
  for (const f of fail) console.log(`  - ${f}`);
  process.exit(1);
}
console.log("\nthe rolling start holds, horns, and resets on a false start");
