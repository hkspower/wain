// Settings screen: pictures and checks. Run one build at a time.
//
//   node shoot.mjs <label before|after> <base url> <out dir> [pictures|checks|all]
//
// Opens the game the way a player does: the race page, the main menu, then
// SETTINGS. Pictures are taken at device pixel ratio 2; the checks run at 1.
import { chromium } from "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/settings/repo/node_modules/playwright-core/index.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { existsSync } from "node:fs";

const [label, base, outDir, mode = "all"] = process.argv.slice(2);
if (!label || !base || !outDir) {
  console.error("usage: shoot.mjs <before|after> <base> <outDir> [pictures|checks|all]");
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });
const exe = [process.env.CHROME_PATH, "/usr/bin/google-chrome", "/usr/bin/chromium"].filter(Boolean).find((p) => existsSync(p));
const browser = await chromium.launch({
  executablePath: exe,
  args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--autoplay-policy=no-user-gesture-required"],
  headless: true,
});

const VIEWPORTS = [
  { name: "phone", w: 390, h: 844, mobile: true },
  { name: "land", w: 844, h: 390, mobile: true },
  { name: "desk", w: 1280, h: 720, mobile: false },
];
const report = { label, checks: {}, notes: [] };
const seed = () => {
  if (!sessionStorage.getItem("seeded")) {
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("gulf-road-nights-onboarded", "2");
    localStorage.setItem("gulf-road-nights-coach", "3");
  }
};

async function openSettings(vp, dsf) {
  const ctx = await browser.newContext({
    viewport: { width: vp.w, height: vp.h },
    deviceScaleFactor: dsf,
    isMobile: vp.mobile,
    hasTouch: vp.mobile,
    locale: "en-US",
  });
  await ctx.addInitScript(seed);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => report.notes.push(`pageerror ${vp.name}: ${e.message}`));
  await page.goto(`${base}/race`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await page.waitForSelector("nav[aria-label='Main menu']", { timeout: 180000 });
  await page.waitForTimeout(2200);
  await page.locator("button", { hasText: "SETTINGS" }).first().click();
  await page.waitForSelector("button:has-text('DONE')", { timeout: 30000 });
  await page.waitForTimeout(600);
  return { ctx, page };
}

// The scrolling panel that holds the DONE button.
const scroller = (page) =>
  page.evaluateHandle(() => {
    let el = [...document.querySelectorAll("button")].find((b) => /DONE/.test(b.textContent))?.parentElement ?? null;
    while (el && !(el.scrollHeight > el.clientHeight + 4 && getComputedStyle(el).overflowY.startsWith("auto"))) el = el.parentElement;
    return el;
  });

async function pictures(vp, page) {
  const h = await scroller(page);
  const max = await page.evaluate((el) => (el ? el.scrollHeight - el.clientHeight : 0), h);
  const stops = [["top", 0], ["mid", 0.4], ["low", 0.75], ["end", 1]];
  for (const [name, f] of stops) {
    if (f === 0 && vp.name !== "phone") {
      // keep the desktop and landscape top frames as the main pictures
    }
    await page.evaluate(([el, y]) => { if (el) el.scrollTop = y; }, [h, Math.round(max * f)]);
    await page.waitForTimeout(350);
    const file = `${outDir}/${label}-${vp.name}-${name}.png`;
    await page.screenshot({ path: file });
  }
  await page.evaluate((el) => { if (el) el.scrollTop = 0; }, h);
}

async function measure(vp, page) {
  const r = await page.evaluate(() => {
    const dlg = [...document.querySelectorAll("button")].find((b) => /DONE/.test(b.textContent))?.closest("div.absolute") ?? document.body;
    const small = [];
    for (const el of dlg.querySelectorAll("button, input[type='range'], [role='switch'], [role='radio'], summary")) {
      const b = el.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      if (el.getAttribute("tabindex") === "-1" || el.closest("[aria-hidden='true']")) continue;
      if (b.height < 44 || b.width < 44) small.push(`${el.tagName} ${(el.textContent || el.getAttribute("aria-label") || el.id || "").trim().slice(0, 40)} ${Math.round(b.width)}x${Math.round(b.height)}`);
    }
    return {
      pageOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      panelOverflowX: dlg.scrollWidth - dlg.clientWidth,
      smallTargets: small,
      count: dlg.querySelectorAll("button, input[type='range']").length,
    };
  });
  report.checks[vp.name] = r;
}

async function keyboard(page) {
  const out = {};
  // Focus lands inside the screen when it opens.
  out.openFocus = await page.evaluate(() => document.activeElement?.getAttribute("role") ?? document.activeElement?.tagName);
  // Tab stays inside the screen: press Tab many times and see it never leaves.
  let leaves = 0;
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press("Tab");
    const inside = await page.evaluate(() => !!document.activeElement?.closest("[role='dialog']"));
    if (!inside) leaves++;
  }
  out.tabLeavesScreen = leaves;
  // A radio group: arrow keys move and choose.
  await page.locator("[data-quality-option='ultra']").focus();
  await page.keyboard.press("ArrowRight");
  out.arrowMovesChoice = await page.evaluate(() => document.activeElement?.getAttribute("data-quality-option"));
  // Space and Enter on a switch.
  const sw = page.locator("[role='switch']").first();
  const before = await sw.getAttribute("aria-checked");
  await sw.focus();
  await page.keyboard.press("Space");
  const after = await sw.getAttribute("aria-checked");
  out.switchSpace = `${before} -> ${after}`;
  await page.keyboard.press("Space");
  // Escape closes; the race underneath stays paused.
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  out.escCloses = !(await page.locator("button:has-text('DONE')").isVisible().catch(() => false));
  return out;
}

async function gamepad(page) {
  // A pad the page can read. Connected through the same event the browser sends.
  await page.evaluate(() => {
    const pad = {
      id: "Xbox 360 Controller (STANDARD GAMEPAD Vendor: 045e Product: 028e)",
      index: 0, connected: true, mapping: "standard", timestamp: 0,
      axes: [0, 0, 0, 0],
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    };
    window.__pad = pad;
    navigator.getGamepads = () => [pad];
    const ev = new Event("gamepadconnected");
    Object.defineProperty(ev, "gamepad", { value: pad });
    window.dispatchEvent(ev);
  });
  const press = async (i, ms = 90) => {
    await page.evaluate((i) => { window.__pad.buttons[i].pressed = true; }, i);
    await page.waitForTimeout(ms);
    await page.evaluate((i) => { window.__pad.buttons[i].pressed = false; }, i);
    await page.waitForTimeout(120);
  };
  const focusName = () => page.evaluate(() => {
    const a = document.activeElement;
    return a ? `${a.tagName}:${(a.getAttribute("aria-label") || a.textContent || a.id || "").trim().slice(0, 28)}` : "none";
  });
  const out = {};
  // The screen gets focus on open, so D-pad down goes to the first control.
  await page.evaluate(() => document.querySelector("[role='dialog']")?.focus());
  await press(13);
  out.dpadDownFirst = await focusName();
  await press(13);
  out.dpadDownSecond = await focusName();
  // LB/RB: jump to the next group heading.
  await press(5);
  out.rbJumpsTo = await focusName();
  // A on a switch toggles it: go to the first switch and press A.
  await page.locator("[role='switch']").first().focus();
  const s0 = await page.locator("[role='switch']").first().getAttribute("aria-checked");
  await press(0);
  const s1 = await page.locator("[role='switch']").first().getAttribute("aria-checked");
  out.aToggles = `${s0} -> ${s1}`;
  await press(0); // back
  // Right on a slider steps it.
  await page.locator("input[type='range']").first().focus();
  const v0 = await page.locator("input[type='range']").first().inputValue();
  await press(15);
  const v1 = await page.locator("input[type='range']").first().inputValue();
  out.sliderRight = `${v0} -> ${v1}`;
  // Left on a choice moves the choice.
  await page.locator("[data-quality-option='auto']").focus();
  await press(15);
  out.rightOnChoice = await page.evaluate(() => document.activeElement?.getAttribute("data-quality-option"));
  // Start closes the screen, and does not open the pause menu underneath.
  await press(9, 90);
  await page.waitForTimeout(400);
  out.startCloses = !(await page.locator("button:has-text('DONE')").isVisible().catch(() => false));
  out.pauseUnderneath = await page.locator("[aria-label='Paused']").count();
  return out;
}

async function reset(page) {
  // Change resolution, then reset the Picture group, confirm, and see it go back.
  await page.locator("[data-resolution-option='720']").first().click().catch(() => {});
  const sel1 = await page.evaluate(() => JSON.parse(localStorage.getItem("gulf-road-nights-settings") || "{}").resolution);
  await page.locator("button[aria-label='Reset Picture to defaults']").first().click().catch(() => {});
  await page.waitForTimeout(250);
  const asked = await page.locator("[role='group'][aria-label*='Reset']").count();
  await page.locator("[role='group'][aria-label*='Reset'] button:has-text('Reset')").first().click().catch(() => {});
  await page.waitForTimeout(300);
  const sel2 = await page.evaluate(() => JSON.parse(localStorage.getItem("gulf-road-nights-settings") || "{}").resolution);
  return { changedTo: sel1, askedFirst: asked > 0, afterReset: sel2 };
}

try {
  if (mode === "pictures" || mode === "all") {
    for (const dsf of [2]) {
      for (const vp of VIEWPORTS) {
        const { ctx, page } = await openSettings(vp, dsf);
        await pictures(vp, page);
        await ctx.close();
      }
    }
  }
  if (mode === "checks" || mode === "all") {
    for (const vp of VIEWPORTS) {
      const { ctx, page } = await openSettings(vp, 1);
      await measure(vp, page);
      if (vp.name === "phone" && label === "after") {
        report.checks.keyboard = await keyboard(page);
        const again = await openSettings(vp, 1);
        report.checks.gamepad = await gamepad(again.page);
        report.checks.reset = await reset(again.page);
        await again.ctx.close();
      }
      await ctx.close();
    }
  }
} catch (e) {
  report.notes.push(`error: ${e.stack || e.message}`);
} finally {
  writeFileSync(`${outDir}/${label}-report.json`, JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  await browser.close();
}
