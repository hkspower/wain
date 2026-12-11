// The game's HUD, rendered at full size on a moving car.
//
//   npm run dev
//   node tools/shots/hud-render.mjs [--out press/hud/render]
//
// A fresh save drives the Black Demon. For each scene the car is placed on
// the road, given a speed and the throttle, the engine is stepped so the
// gauges, gear and readouts settle, and the composited page (the WebGL scene
// with the DOM HUD over it) is saved as a PNG:
//
//   hud-night-2560.png    night, 112 km/h, desktop 2560x1440
//   hud-dusk-2560.png     golden hour, 168 km/h, desktop 2560x1440
//   hud-phone-2532.png    night, 112 km/h, a phone held sideways (844x390 at 3x)
import { chromium } from "playwright-core";
import { existsSync, mkdirSync } from "node:fs";

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const OUT = arg("out", "press/hud/render");
mkdirSync(OUT, { recursive: true });
const exe = [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/chromium"].filter(Boolean).find((p) => existsSync(p));
if (!exe) { console.error("no Chromium: set CHROME_PATH"); process.exit(2); }
const browser = await chromium.launch({ executablePath: exe, args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"] });

const scenes = [
  { file: "hud-night-2560.png", w: 2560, h: 1440, dsf: 1, hours: 1.5, kmh: 112 },
  { file: "hud-dusk-2560.png", w: 2560, h: 1440, dsf: 1, hours: 17.6, kmh: 168 },
  { file: "hud-phone-2532.png", w: 844, h: 390, dsf: 3, hours: 1.5, kmh: 112, touch: true },
];
for (const sc of scenes) {
  const ctx = await browser.newContext({ viewport: { width: sc.w, height: sc.h }, deviceScaleFactor: sc.dsf, hasTouch: !!sc.touch, isMobile: !!sc.touch });
  const page = await ctx.newPage();
  page.setDefaultTimeout(300000);
  page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
  await page.addInitScript(() => {
    localStorage.setItem("gulf-road-nights-onboarded", "2");
    localStorage.setItem("gulf-road-nights-coach", "3");
  });
  await page.goto("http://localhost:3000/race", { waitUntil: "domcontentloaded" });
  await page.getByText(/START ENGINE|CONTINUE/).first().click();
  await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 300000 });
  await page.evaluate(() => window.__grnEngine?.skipCinematic?.());
  await page.waitForFunction(
    () => [...document.querySelectorAll("span,div")].some((e) => e.textContent === "km/h" && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })),
    null, { timeout: 300000 }
  );
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(({ hours, kmh }) => {
    const e = window.__grnEngine;
    e.setPaused(true);
    e.applyQualityTier("high");
    e.timeReal = false; e.timeCycling = false;
    e.timeHours = hours; e.world.setTimeOfDay(hours); e.applyDaylight();
    const away = e.track.wrap(2203 + e.track.length / 2);
    for (const t of e.traffic) t.s = away;
    if (e.rival) { e.rival.s = away; e.rival.speed = 0; }
    e.player.s = 2203; e.player.lat = 0; e.player.heading = 0;
    for (let i = 0; i < 90; i++) {
      e.player.speed = kmh / 3.6;
      e.setTouchInput({ throttle: 0.55 });
      e.heading = 0; e.slipVel = 0; e.player.lat = 0;
      e.update(1 / 60);
    }
    e.composer.render();
  }, sc);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/${sc.file}` });
  console.log(`  ${sc.file}`);
  await ctx.close();
}
await browser.close();
console.log(`HUD renders -> ${OUT}`);
