// One sound a move, and none when muted.
//
//   npm run dev
//   node tests/menusounds.mjs            (BASE=http://localhost:3021 for another server)
//
// A page cannot be heard by a test, so the menus keep a log of what they
// played (window.__grnMenuSounds, written only when a sound really starts).
// Every way of moving is driven for real: arrow keys, the mouse, a finger, and
// a gamepad in the garage. For each one the log must grow by exactly the
// sounds that were earned, which is the claim that is easy to get wrong: a
// hover also sets the selection, a tap also takes focus, and opening a screen
// moves focus into it.
import { chromium } from "playwright-core";
import { existsSync } from "node:fs";

const BASE = process.env.BASE ?? "http://localhost:3000";
const exe = [process.env.CHROME_PATH, "/opt/pw-browsers/chromium", "/usr/bin/chromium", "/usr/bin/google-chrome"].filter(Boolean).find((p) => existsSync(p));
if (!exe) { console.error("No Chromium found. Set CHROME_PATH."); process.exit(2); }
const browser = await chromium.launch({ executablePath: exe, args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"] });
const fail = [];

const open = async (context, settings = {}) => {
  const page = await (await browser.newContext(context)).newPage();
  page.setDefaultTimeout(180000);
  page.on("pageerror", (e) => fail.push("page error: " + e.message.slice(0, 160)));
  await page.addInitScript((s) => {
    localStorage.setItem("gulf-road-nights-onboarded", "2");
    localStorage.setItem("gulf-road-nights-coach", "3");
    localStorage.setItem("gulf-road-nights-garage", JSON.stringify({ kd: 60, cars: ["sharq-hatch"], car: "sharq-hatch", builds: {} }));
    localStorage.setItem("gulf-road-nights-settings", JSON.stringify(s));
  }, settings);
  await page.goto(BASE + "/race", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("nav[aria-label='Main menu'] button");
  await page.waitForFunction(() => Array.isArray(window.__grnMenuSounds));
  return page;
};
/** What sounded while `act` ran. */
const during = async (page, act) => {
  const from = await page.evaluate(() => window.__grnMenuSounds.length);
  await act();
  await page.waitForTimeout(260);
  return page.evaluate((n) => window.__grnMenuSounds.slice(n), from);
};
const want = (what, got, exp) => {
  const ok = JSON.stringify(got) === JSON.stringify(exp);
  console.log(`${ok ? "ok  " : "FAIL"} ${what.padEnd(46)} ${got.join(", ") || "silent"}`);
  if (!ok) fail.push(`${what}: ${JSON.stringify(got)}, wanted ${JSON.stringify(exp)}`);
};
const item = (page, i) => page.locator("nav[aria-label='Main menu'] button").nth(i);

{ // --- keyboard and mouse ---
  const page = await open({ viewport: { width: 1100, height: 700 } });
  want("page load", await page.evaluate(() => [...window.__grnMenuSounds]), []);
  await page.mouse.move(1090, 690);
  await page.keyboard.press("Shift"); // the first gesture: wakes the sound, moves nothing
  await page.waitForTimeout(300);
  want("arrow down", await during(page, () => page.keyboard.press("ArrowDown")), ["move"]);
  want("arrow down, five times", await during(page, async () => { for (let i = 0; i < 5; i++) { await page.keyboard.press("ArrowDown"); await page.waitForTimeout(320); } }), Array(5).fill("move"));
  want("arrow up", await during(page, () => page.keyboard.press("ArrowUp")), ["move"]);
  want("mouse on to an item", await during(page, () => item(page, 1).hover()), ["move"]);
  want("mouse moving inside it", await during(page, async () => { const b = await item(page, 1).boundingBox(); await page.mouse.move(b.x + 20, b.y + 8); await page.mouse.move(b.x + b.width - 20, b.y + 10); }), []);
  want("mouse off it and back", await during(page, async () => { await page.mouse.move(1090, 690); await item(page, 1).hover(); }), []);
  const settings = page.locator("nav[aria-label='Main menu'] button", { hasText: "SETTINGS" });
  want("mouse on to Settings", await during(page, () => settings.hover()), ["move"]);
  want("Settings opens", await during(page, () => settings.click()), ["open"]);
  want("Escape closes it", await during(page, () => page.keyboard.press("Escape")), ["back"]);
  await item(page, 1).hover();
  want("Garage opens", await during(page, () => item(page, 1).click()), ["open"]);
  await page.waitForTimeout(900);

  // The garage: a gamepad moves focus. One press, one sound, and a held stick is one press.
  await page.evaluate(() => {
    window.__pad = { connected: true, id: "test pad", axes: [0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) };
    navigator.getGamepads = () => [window.__pad];
  });
const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  // Held for real frames, not for milliseconds: the garage reads the pad once a frame.
  const press = async (i) => { await page.evaluate((i) => { window.__pad.buttons[i].pressed = true; }, i); await frames(); await page.evaluate((i) => { window.__pad.buttons[i].pressed = false; }, i); await frames(); };
  await page.mouse.move(2, 690);
  const first = await during(page, () => press(13));
  console.log(`     gamepad finds its place                        ${first.join(", ") || "silent"}`);
  for (const [name, b] of [["gamepad right, next tab", 15], ["gamepad right again", 15], ["gamepad left", 14]]) want(name, await during(page, () => press(b)), ["move"]);
  await page.locator("[data-garage-tab='cars'], [data-garage-tab='showroom']").first().click();
  await page.waitForTimeout(400);
  want("a locked or dear car", await during(page, async () => {
    const box = await page.evaluate(() => { const b = [...document.querySelectorAll(".garage-backdrop button:disabled")].find((x) => { const r = x.getBoundingClientRect(); return r.width > 60 && r.top > 150 && r.top < innerHeight - 80; }); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + 30]; });
    if (!box) { fail.push("no locked car on screen to press"); return; }
    await page.mouse.move(...box); await page.mouse.down(); await page.mouse.up();
  }), ["refuse"]);
  want("gamepad back", await during(page, () => press(1)), ["back"]);
  await page.context().close();
}

{ // --- a finger: no hover, and the tap itself is the one sound ---
  const page = await open({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  const settings = page.locator("nav[aria-label='Main menu'] button", { hasText: "SETTINGS" });
  await settings.scrollIntoViewIfNeeded();
  want("tap Settings, the first touch of all", await during(page, () => settings.tap()), ["open"]);
  await page.context().close();
}

{ // --- effects at zero ---
  const page = await open({ viewport: { width: 1100, height: 700 } }, { sfxVolume: 0 });
  await page.keyboard.press("Shift");
  want("effects at zero: moving", await during(page, async () => { for (let i = 0; i < 4; i++) { await page.keyboard.press("ArrowDown"); await page.waitForTimeout(90); } }), []);
  want("effects at zero: opening", await during(page, async () => { await item(page, 1).hover(); await item(page, 1).click(); }), []);
  await page.context().close();
}

{ // --- the start, last: it takes the menu away ---
  const page = await open({ viewport: { width: 700, height: 420 } });
  await item(page, 0).hover();
  await page.waitForTimeout(200);
  want("START ENGINE", (await during(page, () => item(page, 0).click())).slice(0, 1), ["confirm"]);
}

console.log(fail.length ? `\nFAILURES:\n - ${fail.join("\n - ")}` : "\none sound a move, none when muted");
await browser.close();
process.exit(fail.length ? 1 : 0);
