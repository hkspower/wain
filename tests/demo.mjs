// The sample race on the website (src/app/(en)/demo, src/demo/), in a real
// browser, the way a visitor meets it:
//
//   npm run dev -- -p 3091            # or any running site
//   SITE=http://localhost:3091 node tests/demo.mjs
//
// What it checks:
//   desktop   /demo opens; the start screen shows; a race starts; the throttle
//             held from GO drives the car to the finish; the result screen
//             shows a place, a time and the line about the full game.
//   storage   a real saved player (garage, career, progress, runs, account)
//             is planted in the browser's own localStorage first. After the
//             whole race, that storage is byte-for-byte what it was, and the
//             page made no read or write of any "gulf-road-nights-" key on it.
//             The race ran on the page's memory store, and that store held the
//             sample car and nothing else.
//   network   no WebSocket was opened and no request went to the hub (port
//             8787, a /api/v1/ path, or any /api/ path).
//   errors    no uncaught page error and no console error.
//   phone     390x844 at 2x: the start button is tappable, the touch pads
//             appear, a finger on the throttle moves the car, a finger on the
//             brake slows it, and the race ends on the result screen. No
//             horizontal scroll.
//   landscape 844x390: the pads appear inside the viewport while racing.
//   arabic    /demo/ar opens right-to-left and starts a race.
//
// Set SHOTS=<dir> to save screenshots. Set ONLY=desktop,phone,landscape,arabic
// to run part of it.
import { chromium } from "playwright-core";
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const SITE = process.env.SITE ?? "http://localhost:3091";
const SHOTS = process.env.SHOTS;
const ONLY = new Set((process.env.ONLY ?? "desktop,phone,landscape,arabic").split(",").map((s) => s.trim()));
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const shot = (page, name) => (SHOTS ? page.screenshot({ path: join(SHOTS, `${name}.png`) }) : null);

const C = [
  process.env.CHROME_PATH,
  process.env.PLAYWRIGHT_BROWSERS_PATH && `${process.env.PLAYWRIGHT_BROWSERS_PATH}/chromium/chrome-linux/chrome`,
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].filter(Boolean);
const exe = C.find((p) => existsSync(p));
if (!exe) {
  console.error("No Chromium found. Set CHROME_PATH.");
  process.exit(2);
}

const fail = [];
const check = (ok, what) => {
  if (!ok) fail.push(what);
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  return ok;
};

// A player's real save, planted before the page's own scripts run. Nothing the
// demo does may change any of it.
const PLAYER_SAVE = {
  "gulf-road-nights-garage": JSON.stringify({
    kd: 123456,
    cars: ["black-demon", "wain-special", "hawally-2t"],
    car: "black-demon",
    builds: {},
  }),
  "gulf-road-nights-career": JSON.stringify({ races: 7, wins: 4, streak: 2, bestStreak: 3 }),
  "gulf-road-nights-progress": "3",
  "gulf-road-nights-settings": JSON.stringify({ quality: "high", haptics: true }),
  "gulf-road-nights-runs": JSON.stringify({ done: ["first-lap"] }),
  "gulf-road-nights-player": "visitor-test-id",
  "gulf-road-nights-account": "test-token-not-real",
};

// Runs before any page script. It keeps the page's real localStorage object
// (window.__realLS), logs every call that reaches the real Storage methods
// (window.__realCalls), and plants PLAYER_SAVE once per tab.
function initScript(save) {
  window.__realLS = window.localStorage;
  window.__quiet = false;
  window.__realCalls = [];
  for (const m of ["getItem", "setItem", "removeItem", "clear", "key"]) {
    const orig = Storage.prototype[m];
    Storage.prototype[m] = function (...args) {
      if (!window.__quiet) window.__realCalls.push({ m, k: args.length ? String(args[0]) : null });
      return orig.apply(this, args);
    };
  }
  if (!sessionStorage.getItem("planted")) {
    sessionStorage.setItem("planted", "1");
    window.__quiet = true;
    for (const [k, v] of Object.entries(save)) window.__realLS.setItem(k, v);
    window.__quiet = false;
  }
}

async function realSnapshot(page) {
  return page.evaluate(() => {
    window.__quiet = true;
    const s = window.__realLS;
    const out = {};
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      out[k] = s.getItem(k);
    }
    window.__quiet = false;
    return out;
  });
}

const browser = await chromium.launch({
  executablePath: exe,
  args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--autoplay-policy=no-user-gesture-required"],
  headless: true,
});

// One context per visit. Records every request, socket, error and console error.
async function visit(viewport, opts = {}) {
  const ctx = await browser.newContext({ viewport, ...opts });
  const page = await ctx.newPage();
  page.setDefaultTimeout(600000);
  const log = { requests: [], sockets: [], pageErrors: [], consoleErrors: [] };
  page.on("request", (r) => log.requests.push(r.url()));
  page.on("websocket", (ws) => log.sockets.push(ws.url()));
  page.on("pageerror", (e) => log.pageErrors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") log.consoleErrors.push(m.text());
  });
  await page.addInitScript(initScript, PLAYER_SAVE);
  return { ctx, page, log };
}

const hubHits = (urls) =>
  urls.filter((u) => /:8787(\/|$)/.test(u) || /\/api\/v1\//.test(u) || /^wss?:/.test(u));
const apiHits = (urls) => urls.filter((u) => /\/api\//.test(u));

const SPEED = /(\d+)\s*km\/h/;
async function speedNow(page) {
  const text = await page.evaluate(() => document.body.innerText);
  const m = text.match(SPEED);
  return m ? Number(m[1]) : null;
}

async function startRace(page) {
  await page.getByRole("button", { name: "Start the race" }).click();
  await page.waitForFunction(() => document.body.innerText.includes("km/h"), null, { timeout: 600000 });
}

async function waitForGo(page) {
  await page.waitForFunction(() => document.body.innerText.includes("GO"), null, { timeout: 600000 });
}

async function waitForResult(page) {
  await page.waitForFunction(() => /(1st|2nd) place|المركز (الأول|الثاني)/.test(document.body.innerText), null, {
    timeout: 900000,
  });
}

// Center of an element in CSS pixels, for a touch event.
async function center(loc) {
  const b = await loc.boundingBox();
  if (!b) throw new Error("element has no box");
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
}

async function touchDown(cdp, pt) {
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: pt.x, y: pt.y, id: 1 }] });
}
async function touchUp(cdp) {
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- desktop
if (ONLY.has("desktop")) {
  console.log("\n== desktop 1280x720");
  const { ctx, page, log } = await visit({ width: 1280, height: 720 });
  await page.goto(`${SITE}/demo`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Start the race" }).waitFor();
  await shot(page, "desktop-start");

  const swapped = await page.evaluate(() => window.localStorage !== window.__realLS);
  check(swapped, "the page runs on its own memory store, not the browser's localStorage");
  check(await page.getByRole("link", { name: "Play the full game" }).count() > 0, "the full game link is on the start screen");

  const before = await realSnapshot(page);
  check(Object.keys(before).length === Object.keys(PLAYER_SAVE).length, "the planted player save is in place before the race");

  await startRace(page);
  await page.waitForFunction(() => document.querySelector("canvas") !== null);
  const garage = await page.evaluate(() => JSON.parse(window.localStorage.getItem("gulf-road-nights-garage") ?? "null"));
  check(garage && garage.car === "sharq-hatch" && garage.cars.length === 1, "the race's garage holds the sample car and nothing else");
  check(garage && garage.kd === 10, "the race's balance is the default starting balance, not the player's");

  await waitForGo(page);
  await page.keyboard.down("w");
  const t0 = Date.now();
  let peak = 0;
  while (Date.now() - t0 < 12000) {
    const s = await speedNow(page);
    if (s !== null) peak = Math.max(peak, s);
    await sleep(500);
  }
  check(peak > 30, `holding the throttle from GO builds speed (peak ${peak} km/h)`);
  await shot(page, "desktop-race");

  await waitForResult(page);
  await page.keyboard.up("w");
  await sleep(500);
  const text = await page.evaluate(() => document.body.innerText);
  check(/You won|You lost/.test(text), "the result screen says won or lost");
  check(/(1st|2nd) place/.test(text), "the result screen shows the place");
  check(/\d:\d\d\.\d\d/.test(text), "the result screen shows a race time");
  check(text.includes("The full game has eight rivals"), "the result screen has the line about the full game");
  await shot(page, "desktop-result");

  const after = await realSnapshot(page);
  check(JSON.stringify(after) === JSON.stringify(before), "the real localStorage is unchanged after a full race");
  const calls = await page.evaluate(() => window.__realCalls);
  const gameCalls = calls.filter((c) => c.k === null || c.k.startsWith("gulf-road-nights-"));
  check(gameCalls.length === 0, `no read or write of a gulf-road-nights- key reached the real storage (${gameCalls.length} calls)`);
  const other = [...new Set(calls.filter((c) => c.k !== null).map((c) => c.k))];
  console.log(`     (other keys touched on the real storage: ${other.length ? other.join(", ") : "none"})`);

  check(log.sockets.length === 0, "no WebSocket was opened");
  check(hubHits(log.requests).length === 0, "no request went to the hub");
  check(apiHits(log.requests).length === 0, "no request went to any /api/ path");
  check(log.pageErrors.length === 0, `no uncaught page error (${log.pageErrors.join(" | ")})`);
  check(log.consoleErrors.length === 0, `no console error (${log.consoleErrors.slice(0, 3).join(" | ")})`);

  // Race again: a second race starts from the same seeded garage.
  await page.getByRole("button", { name: "Race again" }).click();
  await page.waitForFunction(() => document.body.innerText.includes("km/h"), null, { timeout: 600000 });
  check(true, "race again starts a new race");
  await ctx.close();
}

// ----------------------------------------------------------------- phone
if (ONLY.has("phone")) {
  console.log("\n== phone 390x844 @2x, touch");
  const { ctx, page, log } = await visit(
    { width: 390, height: 844 },
    { deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  );
  await page.goto(`${SITE}/demo`, { waitUntil: "networkidle" });
  const start = page.getByRole("button", { name: "Start the race" });
  await start.waitFor();
  await shot(page, "phone-start");
  const scrollW = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(scrollW <= 0, `no horizontal scroll on the phone (overflow ${scrollW}px)`);
  const sb = await start.boundingBox();
  check(sb && sb.height >= 44, "the start button is at least 44px tall");

  await start.tap();
  await page.waitForFunction(() => document.body.innerText.includes("km/h"), null, { timeout: 600000 });
  const cdp = await ctx.newCDPSession(page);
  const throttle = page.locator('button[aria-label="throttle"], button[aria-label="Throttle"]');
  const brake = page.locator('button[aria-label="Brake"], button[aria-label="brake"]');
  const left = page.locator('button[aria-label="steer left"]');
  const right = page.locator('button[aria-label="steer right"]');
  for (const [name, loc] of [["throttle", throttle], ["brake", brake], ["steer left", left], ["steer right", right]]) {
    const n = await loc.count();
    check(n === 1, `touch pad "${name}" is on the race screen`);
    if (n === 1) {
      const b = await loc.boundingBox();
      check(b && b.x >= 0 && b.y >= 0 && b.x + b.width <= 390 && b.y + b.height <= 844, `touch pad "${name}" is inside the phone screen`);
    }
  }
  // Count the pointer events the pads receive: the touch reached them.
  await page.evaluate(() => {
    window.__padHits = {};
    for (const el of document.querySelectorAll("button[aria-label]")) {
      const label = el.getAttribute("aria-label");
      el.addEventListener("pointerdown", () => (window.__padHits[label] = (window.__padHits[label] ?? 0) + 1));
    }
  });

  await waitForGo(page);
  // Throttle: a finger held on the throttle pad for a few seconds.
  await touchDown(cdp, await center(throttle));
  await sleep(9000);
  const accelSpeed = (await speedNow(page)) ?? 0;
  check(accelSpeed > 30, `a finger on the throttle moves the car (${accelSpeed} km/h after 9 s)`);
  await shot(page, "phone-race");
  // Steer, briefly, and keep the throttle down.
  await touchDown(cdp, await center(left));
  await sleep(400);
  await touchUp(cdp);
  // Brake: release the throttle, then hold the brake pad.
  await touchUp(cdp);
  await touchDown(cdp, await center(brake));
  const beforeBrake = (await speedNow(page)) ?? accelSpeed;
  await sleep(3000);
  const afterBrake = (await speedNow(page)) ?? beforeBrake;
  await touchUp(cdp);
  check(afterBrake < beforeBrake, `a finger on the brake slows the car (${beforeBrake} to ${afterBrake} km/h)`);
  const hits = await page.evaluate(() => window.__padHits);
  check((hits["Brake"] ?? hits["brake"] ?? 0) > 0 && (hits["throttle"] ?? hits["Throttle"] ?? 0) > 0, "the pads received the touches");
  check((hits["steer left"] ?? 0) > 0, "the steer pad received a touch");

  // Finish: throttle down again until the result screen.
  await touchDown(cdp, await center(throttle));
  await waitForResult(page);
  await touchUp(cdp);
  await sleep(400);
  const text = await page.evaluate(() => document.body.innerText);
  check(/You won|You lost/.test(text), "the phone result screen says won or lost");
  check(/(1st|2nd) place/.test(text), "the phone result screen shows the place");
  const rb = await page.getByRole("button", { name: "Race again" }).boundingBox();
  check(rb && rb.x >= 0 && rb.x + rb.width <= 390, "the result buttons fit the phone width");
  await shot(page, "phone-result");
  const scrollW2 = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(scrollW2 <= 0, "no horizontal scroll on the phone result screen");

  check(log.sockets.length === 0, "phone: no WebSocket was opened");
  check(hubHits(log.requests).length === 0, "phone: no request went to the hub");
  check(log.pageErrors.length === 0, `phone: no uncaught page error (${log.pageErrors.join(" | ")})`);
  check(log.consoleErrors.length === 0, `phone: no console error (${log.consoleErrors.slice(0, 3).join(" | ")})`);
  await ctx.close();
}

// ------------------------------------------------------------- landscape
if (ONLY.has("landscape")) {
  console.log("\n== phone landscape 844x390, touch");
  const { ctx, page } = await visit({ width: 844, height: 390 }, { isMobile: true, hasTouch: true });
  await page.goto(`${SITE}/demo`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Start the race" }).tap();
  await page.waitForFunction(() => document.body.innerText.includes("km/h"), null, { timeout: 600000 });
  await sleep(1500);
  await shot(page, "landscape-race");
  for (const name of ["Throttle", "Brake", "steer left", "steer right"]) {
    const loc = page.locator(`button[aria-label="${name}"]`);
    const n = await loc.count();
    const b = n ? await loc.first().boundingBox() : null;
    check(b && b.x >= 0 && b.y >= 0 && b.x + b.width <= 844 && b.y + b.height <= 390, `landscape: pad "${name}" is on screen`);
  }
  const scrollW = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(scrollW <= 0, "landscape: no horizontal scroll");
  await ctx.close();
}

// ---------------------------------------------------------------- arabic
if (ONLY.has("arabic")) {
  console.log("\n== arabic /demo/ar");
  const { ctx, page, log } = await visit({ width: 1280, height: 720 });
  await page.goto(`${SITE}/demo/ar`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "ابدأ السباق" }).waitFor();
  const dir = await page.evaluate(() => document.documentElement.getAttribute("dir"));
  const lang = await page.evaluate(() => document.documentElement.getAttribute("lang"));
  check(dir === "rtl" && lang === "ar", `arabic page is rtl and lang=ar (${dir}, ${lang})`);
  await shot(page, "arabic-start");
  await page.getByRole("button", { name: "ابدأ السباق" }).click();
  await page.waitForFunction(() => document.body.innerText.includes("km/h"), null, { timeout: 600000 });
  check(true, "arabic race starts");
  check(log.pageErrors.length === 0, `arabic: no uncaught page error (${log.pageErrors.join(" | ")})`);
  check(hubHits(log.requests).length === 0, "arabic: no request went to the hub");
  await ctx.close();
}

await browser.close();
if (fail.length) {
  console.log(`\n${fail.length} check(s) failed:`);
  for (const f of fail) console.log(`  - ${f}`);
  process.exit(1);
}
console.log("\nall demo checks passed");
