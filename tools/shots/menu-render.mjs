// The main menu and the mods garage at full size.
//
//   npm run dev
//   node tools/shots/menu-render.mjs [--out press/hud/render]
//
//   menu-main.png         the main menu, 2560x1440
//   menu-garage-*.png     the garage's SHOWROOM, PERFORMANCE and STYLE (mods) tabs, 2560x1440
import { chromium } from "playwright-core";
import { existsSync, mkdirSync } from "node:fs";

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const OUT = arg("out", "press/hud/render");
mkdirSync(OUT, { recursive: true });
const exe = [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/chromium"].filter(Boolean).find((p) => existsSync(p));
if (!exe) { console.error("no Chromium: set CHROME_PATH"); process.exit(2); }
const browser = await chromium.launch({ executablePath: exe, args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"] });
const ctx = await browser.newContext({ viewport: { width: 2560, height: 1440 } });
const page = await ctx.newPage();
page.setDefaultTimeout(300000);
await page.addInitScript(() => {
  localStorage.setItem("gulf-road-nights-onboarded", "2");
  localStorage.setItem("gulf-road-nights-coach", "3");
  if (!localStorage.getItem("gulf-road-nights-garage"))
    localStorage.setItem("gulf-road-nights-garage", JSON.stringify({ kd: 48000, cars: ["black-demon", "wain-special"], car: "black-demon", builds: {} }));
});
await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
await page.getByText(/START ENGINE|CONTINUE/).first().waitFor();
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(4000);          // the menu's car turns; let it settle in the light
await page.screenshot({ path: `${OUT}/menu-main.png` });
console.log("  menu-main.png");
await page.locator("button", { hasText: "GARAGE" }).first().click();
await page.waitForSelector("text=SHOWROOM");
for (const [tab, name] of [["showroom", "SHOWROOM"], ["performance", "PERFORMANCE"], ["style", "STYLE"]]) {
  await page.click(`[data-garage-tab="${tab}"]`);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/menu-garage-${tab}.png` });
  console.log(`  menu-garage-${tab}.png`);
}
await browser.close();
