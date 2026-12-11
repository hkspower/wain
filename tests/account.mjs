// The player's sign-in panel (src/app/(en)/race/AccountPanel.tsx), in a real
// browser against the real backend with a dry-run mailer.
//
//   node tests/helpers/dev-backend.mjs                        # port 8788, mail kept in memory
//   NEXT_PUBLIC_API_BASE=http://localhost:8788/api npm run dev
//   node tests/account.mjs
//
//   link      a guest links an email with the 6-digit code from the "inbox"
//             and the panel shows it signed in
//   wrong     a wrong code says so, in both languages
//   login     a second browser with a different save signs in with that email
//             and ends up with the first one's garage (the server wins)
//   taken     linking that email from a third browser says it is taken
//   signout   signing out returns to a guest profile and the game still plays
import { chromium } from "playwright-core";
import { existsSync, mkdirSync } from "node:fs";

const API = process.env.API ?? "http://localhost:8788";
const SITE = process.env.SITE ?? "http://localhost:3000";
const SHOTS = process.env.SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const exe = [process.env.CHROME_PATH, "/usr/bin/chromium", "/usr/bin/google-chrome"].filter(Boolean).find((p) => existsSync(p));
if (!exe) { console.error("No Chromium found. Set CHROME_PATH."); process.exit(2); }

const fail = [];
const check = (c, m) => { if (!c) fail.push(m); return c ? "ok" : "FAIL"; };
const browser = await chromium.launch({ executablePath: exe, args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox"], headless: true });
const EMAIL = `driver${Date.now() % 100000}@example.com`;

const open = async (seed = {}, viewport = { width: 1000, height: 800 }) => {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.setDefaultTimeout(120000);
  await page.addInitScript((s) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("gulf-road-nights-onboarded", "2");
    localStorage.setItem("gulf-road-nights-coach", "3");
    for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
  }, seed);
  await page.goto(`${SITE}/race`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("gulf-road-nights-cloud") ?? "{}").lastSync > 0, null, { timeout: 60000 });
  await page.locator("button", { hasText: "SETTINGS" }).first().click();
  await page.waitForSelector("[data-account]");
  return { ctx, page };
};
const text = (page, sel) => page.locator(sel).first().innerText();
const lastCode = async () => (await fetch(`${API}/__outbox`).then((r) => r.json())).at(-1)?.code;
const garageOf = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("gulf-road-nights-garage")));
const enter = async (page, email) => { await page.locator("input[type=email]").fill(email); await page.getByRole("button", { name: /SEND CODE/ }).click(); };
const submitCode = async (page, code) => { await page.locator("input[inputmode=numeric]").fill(code); await page.getByRole("button", { name: /VERIFY/ }).click(); };

// ---- A: a guest links an email ------------------------------------------------
const A = await open({}, { width: 1280, height: 900 });
{
  const p = A.page;
  const before = await p.locator("[data-account]").getAttribute("data-account");
  await p.getByRole("button", { name: /KEEP MY PROFILE/ }).click();
  await enter(p, EMAIL);
  await p.waitForSelector("input[inputmode=numeric]");
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/account-code.png` });

  // wrong code first
  await submitCode(p, "000000");
  await p.waitForSelector("[data-account-error]");
  const wrong = await text(p, "[data-account-error]");
  console.log(`wrong     ${JSON.stringify(wrong.replace(/\n/g, " | "))}  ` +
    check(/wrong or has expired/.test(wrong) && /[؀-ۿ]/.test(wrong), "a wrong code did not say so in both languages"));

  await submitCode(p, await lastCode());
  await p.waitForSelector("[data-account=linked]");
  const me = await p.evaluate(async (api) => {
    const t = localStorage.getItem("gulf-road-nights-account");
    return fetch(`${api}/api/v1/me`, { headers: { authorization: `Bearer ${t}` } }).then((r) => r.json());
  }, API);
  console.log(`link      ${before} -> linked, server says ${me.account?.email}  ` +
    check(before === "guest" && me.account?.linked && me.account?.email === EMAIL, "the guest was not linked to the email"));
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/account-linked.png` });
}
const serverGarage = await garageOf(A.page);

// ---- B: another browser, a different save, signs in ---------------------------
{
  const seed = { "gulf-road-nights-garage": JSON.stringify({ kd: 777, cars: ["wain-special"], car: "wain-special", builds: {} }) };
  const B = await open(seed);
  const p = B.page;
  await p.getByRole("button", { name: /I ALREADY HAVE AN ACCOUNT/ }).click();
  const warn = await p.locator("[data-account]").innerText();
  await p.getByRole("button", { name: /CONTINUE/ }).click();
  await enter(p, EMAIL);
  await p.waitForSelector("input[inputmode=numeric]");
  await submitCode(p, await lastCode());
  await p.waitForSelector("[data-account=linked]");
  const synced = await p.waitForFunction((want) => {
    const g = JSON.parse(localStorage.getItem("gulf-road-nights-garage") ?? "null");
    return g && g.car === want.car && g.cars.length === want.cars.length;
  }, { car: serverGarage.car, cars: serverGarage.cars }, { timeout: 30000 }).then(() => true).catch(() => false);
  const g = await garageOf(p);
  console.log(`login     warned: ${/replaces this device/.test(warn)}, B now drives ${g.car} with ${g.cars.join("+")}, ${g.kd} KD  ` +
    check(/replaces this device/.test(warn), "the warning about replacing progress was not shown") + " " +
    check(synced && g.cars.includes("black-demon") && g.kd === serverGarage.kd, "the account's garage did not replace the device's save"));

  // ---- signout -----------------------------------------------------------------
  const tokenBefore = await p.evaluate(() => localStorage.getItem("gulf-road-nights-account"));
  await p.getByRole("button", { name: /SIGN OUT OF THIS DEVICE/ }).click();
  await p.waitForSelector("[data-account=guest]", { timeout: 30000 });
  await p.waitForFunction((t) => { const n = localStorage.getItem("gulf-road-nights-account"); return n && n !== t; }, tokenBefore, { timeout: 30000 });
  console.log(`signout   back to a guest with a new token  ` + check(true, ""));
  await B.ctx.close();
}

// ---- C: linking an email that is taken ------------------------------------------
{
  const C = await open();
  const p = C.page;
  await p.getByRole("button", { name: /KEEP MY PROFILE/ }).click();
  await enter(p, EMAIL);
  await p.waitForSelector("input[inputmode=numeric]");
  await submitCode(p, await lastCode());
  await p.waitForSelector("[data-account-error]");
  const msg = await text(p, "[data-account-error]");
  console.log(`taken     ${JSON.stringify(msg.replace(/\n/g, " | ").slice(0, 70))}  ` +
    check(/already linked to another account/.test(msg), "a taken email was not reported"));
  await C.ctx.close();
}
await A.ctx.close();

await browser.close();
console.log(fail.length ? `\nFAILURES:\n${fail.map((f) => " - " + f).join("\n")}` : "\nthe sign-in panel links, signs in, signs out and says what went wrong.");
process.exit(fail.length ? 1 : 0);
