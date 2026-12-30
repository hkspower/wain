// HUD pictures in fixed race states, from the LOCAL dev server only.
// usage: node pictures.mjs <tag> <WxH> <dpr> [base=http://localhost:3081]
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
const REPO = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hudalign/repo";
const { chromium } = createRequire(REPO + "/package.json")("playwright-core");
const [, , TAG = "run", SIZE = "1280x720", DPR = "1", BASE = "http://localhost:3081"] = process.argv;
const [W, H] = SIZE.split("x").map(Number);
const touch = W < 900;
const OUT = `/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hudalign/pictures`;
mkdirSync(OUT, { recursive: true });
const B = (a) => ({ rivalName: "Abu Shanab", rivalArabic: "أبو شنب", playerSp: 78, rivalSp: 41, raceKm: 5, leftKm: 3.2, ...a });
const STATES = {
  lead: { battle: B({}), duel: null, rivalDist: -37, tow: 0, boost: null, drift: null, nos: { charge: 0.64, firing: false, ready: true } },
  behind: { battle: B({ playerSp: 19, rivalSp: 66, leftKm: 0.32 }), duel: null, rivalDist: 8, tow: 0, boost: null, drift: { active: true, deg: 31, score: 90, chain: 2, spinning: false, kd: 0 }, nos: { charge: 0.52, firing: true, ready: true } },
  duel: { battle: null, duel: { opponent: "Bader", you: 62, them: 80, gap: 24 }, rivalDist: null, tow: 0, boost: null, drift: null, nos: null },
  free: { battle: null, duel: null, rivalDist: 40, canFlash: true, tow: 0.6, boost: 0.4, drift: null, nos: { charge: 1, firing: false, ready: true } },
};
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: Number(DPR), ...(touch ? { hasTouch: true, isMobile: true } : {}) });
const p = await ctx.newPage();
p.setDefaultTimeout(120000);
await ctx.route("**/*", (r) => (r.request().url().startsWith(BASE) ? r.continue() : r.abort()));
await p.goto(BASE + "/race", { waitUntil: "load" });
await p.evaluate(() => { try { localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); } catch {} });
await p.reload({ waitUntil: "load" });
await p.waitForTimeout(3000);
for (let i = 0; i < 12; i++) {
  await p.locator("text=START ENGINE").first().click({ timeout: 15000 }).catch(() => {});
  if (await p.waitForFunction(() => !!window.__grnDebug, null, { timeout: 20000 }).then(() => 1, () => 0)) break;
}
await p.waitForTimeout(6000);
await p.evaluate(() => {
  const e = window.__grnEngine, real = e.events.onHud.bind(e.events);
  window.__last = null;
  e.events.onHud = (d) => { window.__last = d; real(d); };
  window.__real = real;
});
await p.waitForFunction(() => window.__last);
await p.evaluate(() => window.__grnEngine.setPaused(true));
await p.waitForTimeout(500);
for (const [name, st] of Object.entries(STATES)) {
  await p.evaluate((st) => window.__real({ ...window.__last, ...st }), st);
  await p.waitForTimeout(600);
  const file = `${OUT}/${TAG}-${SIZE}-x${DPR}-${name}.png`;
  await p.screenshot({ path: file });
  console.log("wrote", file);
}
await browser.close();
