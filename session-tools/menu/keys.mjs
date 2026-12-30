// Keyboard and gamepad on the main menu, desktop, one pass.
//   node keys.mjs <baseUrl>
// A standard gamepad is faked before the page loads: its buttons and stick
// are driven from here. It never starts a race; the GARAGE row is the one
// opened, and B closes it.
import { chromium } from "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/menu/repo/node_modules/playwright-core/index.mjs";

const base = process.argv[2] || "http://localhost:3071";
const EXE = "/opt/pw-browsers/chromium-1243/real/chrome-linux64/chrome";
const browser = await chromium.launch({
  executablePath: EXE,
  args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"],
  headless: true,
});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: "reduce" });
await ctx.addInitScript(() => {
  window.__pad = {
    id: "Xbox 360 Controller (XInput STANDARD GAMEPAD Vendor: 045e Product: 028e)",
    index: 0, connected: true, mapping: "standard", axes: [0, 0, 0, 0], timestamp: 0,
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
  };
  navigator.getGamepads = () => [window.__pad];
});
const page = await ctx.newPage();
page.setDefaultTimeout(60000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const fail = [];
const check = (ok, msg) => { console.log(`${ok ? "ok  " : "FAIL"} ${msg}`); if (!ok) fail.push(msg); };

await page.goto(`${base}/race`, { waitUntil: "networkidle" });
await page.evaluate(() => {
  localStorage.clear();
  localStorage.setItem("gulf-road-nights-onboarded", "2");
  localStorage.setItem("gulf-road-nights-attract", "rolling");
  localStorage.setItem("gulf-road-nights-coach", "3");
});
await page.reload({ waitUntil: "networkidle" });
await page.waitForSelector("nav[aria-label='Main menu']");
// The startup splash sits over the menu for 2.6 s; wait it out.
await page.waitForSelector("[role=dialog][aria-label=Startup]", { state: "detached" }).catch(() => {});
await page.waitForTimeout(800);

const sel = () => page.evaluate(() => [...document.querySelectorAll("nav[aria-label='Main menu'] button")]
  .findIndex((b) => b.getAttribute("aria-current") === "true"));
const frames = (n = 4) => page.evaluate((n) => new Promise((r) => {
  let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f);
}), n);
const pressPad = async (i) => {
  await page.evaluate((i) => { window.__pad.buttons[i].pressed = true; }, i);
  await frames(3);
  await page.evaluate((i) => { window.__pad.buttons[i].pressed = false; }, i);
  await frames(3);
};
const stick = async (y) => {
  await page.evaluate((y) => { window.__pad.axes[1] = y; }, y);
  await frames(4);
  await page.evaluate(() => { window.__pad.axes[1] = 0; });
  await frames(3);
};

// --- Keyboard ---
check(await sel() === 0, "the menu opens on START ENGINE");
await page.keyboard.press("ArrowDown"); check(await sel() === 1, "ArrowDown moves to GARAGE");
await page.keyboard.press("ArrowDown"); check(await sel() === 2, "ArrowDown moves to CRUISE ONLINE");
await page.keyboard.press("ArrowUp"); await page.keyboard.press("ArrowUp");
check(await sel() === 0, "ArrowUp moves back to START ENGINE");
await page.keyboard.press("ArrowUp"); check(await sel() === 5, "ArrowUp off the top wraps to CREDITS");
await page.keyboard.press("ArrowDown"); check(await sel() === 0, "ArrowDown off the bottom wraps to START ENGINE");

// Focus ring: a keyboard user tabbing to a row sees it.
await page.locator("nav[aria-label='Main menu'] button").nth(3).focus();
await page.keyboard.press("ArrowDown"); // keyboard was the last input, so focus shows
const ring = await page.evaluate(() => {
  const b = document.querySelector("nav[aria-label='Main menu'] button:focus-visible");
  return b ? { label: b.querySelector(".menu-item-label")?.textContent, outline: getComputedStyle(b).outlineStyle + " " + getComputedStyle(b).outlineWidth } : null;
});
check(!!ring, `a keyboard-focused row shows the focus ring (${ring ? ring.label + ", " + ring.outline : "none"})`);
await page.locator("nav[aria-label='Main menu'] button").nth(0).focus();
await page.keyboard.press("ArrowUp"); // back to row 0 cleanly
await page.keyboard.press("ArrowDown");
await page.evaluate(() => document.activeElement && document.activeElement.blur());

// Enter on a control outside the list is that control's key. The gear
// opens Settings; the race behind it must not start.
await page.locator("button[aria-label='Settings']").focus();
await page.keyboard.press("Enter");
await page.waitForTimeout(400);
const menuKept = await page.evaluate(() => !!document.querySelector("nav[aria-label='Main menu']") && !window.__grnEngine);
check(menuKept, "Enter on the Settings gear does not start the race behind it");
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
await page.evaluate(() => document.activeElement && document.activeElement.blur());

// --- Gamepad ---
await page.evaluate(() => {
  const ev = new Event("gamepadconnected");
  ev.gamepad = window.__pad;
  window.dispatchEvent(ev);
});
await page.waitForTimeout(300);
const footer = await page.evaluate(() => [...document.querySelectorAll(".grn-label")].find((e) => /to choose/.test(e.textContent || ""))?.textContent?.trim() ?? "");
check(/D-pad or stick to choose/.test(footer), `the footer names the pad once one is connected ("${footer}")`);
const start = await sel();
await pressPad(13); check(await sel() === start + 1, "D-pad down moves the selection");
await stick(0.9); check(await sel() === start + 2, "the left stick down moves the selection");
await pressPad(12); check(await sel() === start + 1, "D-pad up moves the selection back");
// GARAGE is row 1. A opens it, B closes it.
check(await sel() === 1, "the selection is on GARAGE before A");
await pressPad(0);
await page.waitForTimeout(400);
const garageOpen = await page.evaluate(() => !!document.querySelector(".garage-backdrop") || /SUPERCARS|SPORT CARS|NORMAL CARS/i.test(document.body.innerText));
check(garageOpen, "A on GARAGE opens the garage");
await pressPad(1);
await page.waitForTimeout(400);
const closed = await page.evaluate(() => !document.querySelector(".garage-backdrop") && !!document.querySelector("nav[aria-label='Main menu']"));
check(closed, "B closes the garage and the menu is back");
check(await sel() === 1, "the selection is still on GARAGE after the garage closes");

check(errors.length === 0, `no page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
await browser.close();
console.log(fail.length ? `\n${fail.length} failure(s)` : "\nall menu keyboard and gamepad checks passed");
process.exit(fail.length ? 1 : 0);
