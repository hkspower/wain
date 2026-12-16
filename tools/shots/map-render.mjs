// The game's map HUD at full size: the corner minimap and the opened map.
//
//   npm run dev
//   node tools/shots/map-render.mjs [--out press/hud/render]
//
//   map-corner.png   the minimap as it sits in the HUD, 4x (element screenshot)
//   map-open.png     the opened full map, 2560x1440
import { chromium } from "playwright-core";
import { existsSync, mkdirSync } from "node:fs";

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const OUT = arg("out", "press/hud/render");
mkdirSync(OUT, { recursive: true });
const exe = [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/chromium"].filter(Boolean).find((p) => existsSync(p));
if (!exe) { console.error("no Chromium: set CHROME_PATH"); process.exit(2); }
const browser = await chromium.launch({ executablePath: exe, args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"] });

// --width/--height set the opened map's size (default 2560x1440; 3840x2160 for 4K).
const FULL_W = Number(arg("width", 2560)), FULL_H = Number(arg("height", 1440));
for (const sc of [{ w: 1280, h: 720, dsf: 4, corner: true }, { w: FULL_W, h: FULL_H, dsf: 1, corner: false }]) {
  const ctx = await browser.newContext({ viewport: { width: sc.w, height: sc.h }, deviceScaleFactor: sc.dsf });
  const page = await ctx.newPage();
  page.setDefaultTimeout(300000);
  await page.addInitScript(() => {
    localStorage.setItem("gulf-road-nights-onboarded", "2");
    localStorage.setItem("gulf-road-nights-coach", "3");
  });
  await page.goto("http://localhost:3000/race", { waitUntil: "domcontentloaded" });
  await page.getByText(/START ENGINE|CONTINUE/).first().click();
  await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 300000 });
  await page.evaluate(() => window.__grnEngine?.skipCinematic?.());
  await page.waitForSelector('button[aria-label="Open the full map"]:not([disabled])');
  await page.evaluate(() => document.fonts.ready);
  // Somewhere along the lap, with the car moving, so the position dot and the route read.
  await page.evaluate(() => {
    const e = window.__grnEngine;
    e.setPaused(true);
    e.timeReal = false; e.timeCycling = false; e.timeHours = 1.5; e.world.setTimeOfDay(1.5); e.applyDaylight();
    const away = e.track.wrap(3100 + e.track.length / 2);
    for (const t of e.traffic) t.s = away;
    if (e.rival) { e.rival.s = away; e.rival.speed = 0; }
    e.player.s = 3100; e.player.lat = 0;
    for (let i = 0; i < 60; i++) { e.player.speed = 30; e.setTouchInput({ throttle: 0.5 }); e.heading = 0; e.slipVel = 0; e.update(1 / 60); }
    e.composer.render();
  });
  await page.waitForTimeout(600);
  const btn = page.locator('button[aria-label="Open the full map"]');
  if (sc.corner) {
    await btn.screenshot({ path: `${OUT}/map-corner.png` });
    console.log("  map-corner.png");
  } else {
    await btn.click();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/map-open.png` });
    console.log("  map-open.png");
  }
  await ctx.close();
}
await browser.close();
