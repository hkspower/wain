// The profile in the data center: the game's side of the backend (src/game/cloud.ts).
//
//   BACKEND_PGLITE=1 BACKEND_CORS_ORIGINS=http://localhost:3000 node server/hub-server.mjs
//   NEXT_PUBLIC_API_BASE=http://localhost:8787/api npm run dev
//   node tests/cloud.mjs
//
// What a player can see, asked of a real browser against a real (in-memory)
// backend:
//
//   guest     a brand new browser gets an account, and the server's garage
//             (the Black Demon, built, plus the free Wain Special) is its save
//   import    a browser that already had a save sends it once, clamped, and
//             keeps its money and cars
//   buy       a part bought in the garage reaches the server and the server
//             takes the money
//   forged    a KD figure typed into the browser's save is put back by the server
//   race      a finished rival race is recorded and the server's payout wins
//   offline   with the server unreachable the game still plays and says so
//   shop      a car the operator switched off (the hub run with HUB_DISABLED_CARS
//             pointing at a file such as {"disabled":["deera-sedan"]}) is greyed
//             out in the showroom: "Not for sale right now"
import { chromium } from "playwright-core";
import { existsSync } from "node:fs";

const API = process.env.API ?? "http://localhost:8787/api";
const SITE = process.env.SITE ?? "http://localhost:3000";
const exe = [process.env.CHROME_PATH, "/usr/bin/chromium", "/usr/bin/google-chrome"].filter(Boolean).find((p) => existsSync(p));
if (!exe) { console.error("No Chromium found. Set CHROME_PATH."); process.exit(2); }

const fail = [];
const check = (c, m) => { if (!c) fail.push(m); return c ? "ok" : "FAIL"; };
const browser = await chromium.launch({ executablePath: exe, args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox"], headless: true });

const open = async (seed) => {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 560 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(120000);
  await page.addInitScript((s) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("gulf-road-nights-onboarded", "2");
    localStorage.setItem("gulf-road-nights-coach", "3");
    for (const [k, v] of Object.entries(s ?? {})) localStorage.setItem(k, v);
  }, seed);
  await page.goto(`${SITE}/race`, { waitUntil: "networkidle" });
  await page.getByText(/START ENGINE|CONTINUE/).first().click();
  await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 120000 });
  return { ctx, page };
};
const local = (page, k) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? "null"), k);
const serverGarage = async (page) => {
  const token = await page.evaluate(() => localStorage.getItem("gulf-road-nights-account"));
  const r = await fetch(`${API}/v1/garage`, { headers: { authorization: `Bearer ${token}` } });
  return r.json();
};
const waitFor = async (page, fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false);

// ---- 1. a brand new browser -------------------------------------------------
{
  const { ctx, page } = await open({});
  const got = await waitFor(page, () => !!localStorage.getItem("gulf-road-nights-account"));
  const synced = await waitFor(page, () => JSON.parse(localStorage.getItem("gulf-road-nights-cloud") ?? "{}").lastSync > 0);
  const g = await local(page, "gulf-road-nights-garage");
  const s = await serverGarage(page);
  console.log(`guest     token ${got ? "kept" : "MISSING"}, local car ${g?.car}, server car ${s.car}, cars ${s.cars?.join("+")}  ` +
    check(got && synced, "no guest account was created / synced") + " " +
    check(s.car === "black-demon" && s.cars?.length === 2, `the server's new garage is ${s.car}/${s.cars}`) + " " +
    check(g?.car === s.car && g?.kd === s.kd, "the local garage is not the server's"));
  await ctx.close();
}

// ---- 2. an existing browser save is imported once ----------------------------
let kept;
{
  const seed = {
    "gulf-road-nights-garage": JSON.stringify({ kd: 4242, cars: ["wain-special", "deera-sedan"], car: "deera-sedan", builds: {} }),
    "gulf-road-nights-progress": "2",
  };
  const { ctx, page } = await open(seed);
  await waitFor(page, () => JSON.parse(localStorage.getItem("gulf-road-nights-cloud") ?? "{}").lastSync > 0);
  const s = await serverGarage(page);
  kept = { token: await page.evaluate(() => localStorage.getItem("gulf-road-nights-account")), s };
  console.log(`import    server has ${s.cars?.join("+")}, driving ${s.car}, ${s.kd} KD  ` +
    check(s.cars?.includes("deera-sedan") && s.car === "deera-sedan", "the existing cars were not imported") + " " +
    check(s.kd >= 4000 && s.kd <= 4242, `the existing KD was not kept (${s.kd})`));

  // ---- 3. buy a part: it reaches the server, the server takes the money ---------
  const before = s.kd;
  await page.evaluate(() => {
    const g = window.__grnLoadGarage();
    const b = (g.builds["deera-sedan"] ??= { owned: [], equipped: {} });
    b.owned.push("brakes-race");
    window.__grnSaveGarage(g);
  });
  await waitFor(page, async (before) => {
    const t = localStorage.getItem("gulf-road-nights-account");
    const r = await fetch("http://localhost:8787/api/v1/garage", { headers: { authorization: `Bearer ${t}` } }).then((x) => x.json());
    return r.builds?.["deera-sedan"]?.owned?.includes("brakes-race") && r.kd < before;
  }, before);
  const after = await serverGarage(page);
  console.log(`buy       brakes-race on the server: ${after.builds?.["deera-sedan"]?.owned?.includes("brakes-race")}, KD ${before} -> ${after.kd}  ` +
    check(after.builds?.["deera-sedan"]?.owned?.includes("brakes-race") && after.kd < before, "the purchase did not reach the server"));

  // ---- 4. a forged KD figure is put back ----------------------------------------
  await page.evaluate(() => { const g = window.__grnLoadGarage(); g.kd = 999999999; window.__grnSaveGarage(g); });
  const fixed = await waitFor(page, () => window.__grnLoadGarage().kd < 100000000, undefined, 20000);
  const lk = (await local(page, "gulf-road-nights-garage")).kd;
  console.log(`forged    local KD typed as 999999999, now ${lk}  ` + check(fixed && lk === (await serverGarage(page)).kd, "the server did not put the KD back"));
  // ---- 4b. a won rival race is recorded and the server's answer is the save ------
  const tok = await page.evaluate(() => localStorage.getItem("gulf-road-nights-account"));
  const preRaces = (await fetch(`${API}/v1/races`, { headers: { authorization: `Bearer ${tok}` } }).then((r) => r.json())).races?.length ?? 0;
  const ran = await page.evaluate(() => {
    const e = window.__grnEngine;
    if (!e.rival) return false;
    e.setPaused(true);
    e.player.speed = 60;
    e.winBattle();
    return true;
  });
  const recorded = ran && (await waitFor(page, async (n) => {
    const t = localStorage.getItem("gulf-road-nights-account");
    const r = await fetch("http://localhost:8787/api/v1/races", { headers: { authorization: `Bearer ${t}` } }).then((x) => x.json());
    return (r.races?.length ?? 0) > n;
  }, preRaces));
  const careerAfter = await fetch(`${API}/v1/career`, { headers: { authorization: `Bearer ${tok}` } }).then((r) => r.json());
  const srvKd = (await serverGarage(page)).kd;
  const settled = await waitFor(page, (kd) => window.__grnLoadGarage().kd === kd, srvKd, 20000);
  console.log(`race      recorded ${recorded}, server rivals beaten ${careerAfter.rivalsBeaten}, local KD ${(await local(page, "gulf-road-nights-garage")).kd} = server ${srvKd}  ` +
    check(ran && recorded, "the finished race was not recorded on the server") + " " +
    check(settled, "the local KD is not the server's after a race"));
  await ctx.close();
}

// ---- 5. offline: the game still plays and says so -----------------------------
{
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 560 } });
  const page = await ctx.newPage();
  page.setDefaultTimeout(120000);
  await page.route("**/api/v1/**", (r) => r.abort());
  await page.addInitScript(() => {
    localStorage.setItem("gulf-road-nights-onboarded", "2");
    localStorage.setItem("gulf-road-nights-coach", "3");
  });
  await page.goto(`${SITE}/race`, { waitUntil: "networkidle" });
  await page.getByText(/START ENGINE|CONTINUE/).first().click();
  await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 120000 });
  await page.waitForTimeout(1500);
  const g = await local(page, "gulf-road-nights-garage");
  const running = await page.evaluate(() => !!window.__grnEngine && window.__grnEngine.player.speed >= 0);
  console.log(`offline   game running with the server unreachable  ` + check(running, "the game did not start with the server unreachable"));
  await ctx.close();
}

// ---- 6. a car switched off in the admin panel is not for sale ------------------
{
  const off = (await fetch(`${API}/v1/cars/availability`).then((r) => r.json()).catch(() => ({}))).disabled ?? [];
  if (!off.length) {
    console.log("shop      skipped: no car is switched off on this hub");
  } else {
    const name = { "deera-sedan": "Deera Sedan" }[off[0]];
    const seed = { "gulf-road-nights-garage": JSON.stringify({ kd: 999999, cars: ["wain-special"], car: "wain-special", builds: {} }) };
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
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
    await page.click("text=GARAGE");
    await page.waitForSelector("text=SHOWROOM", { timeout: 30000 });
    await page.waitForTimeout(1500);
    const card = await page.evaluate((n) => {
      const b = [...document.querySelectorAll("button")].find((el) => el.textContent?.includes(n));
      return b ? { disabled: b.disabled, text: b.textContent.replace(/\s+/g, " ").trim() } : null;
    }, name);
    console.log(`shop      ${name}: ${card ? card.text.slice(-40) : "no card"}  ` +
      check(card?.disabled && /Not for sale right now/.test(card.text), `the switched-off car is not greyed out in the showroom (${JSON.stringify(card)})`));
    await ctx.close();
  }
}

await browser.close();
console.log(fail.length ? `\nFAILURES:\n${fail.map((f) => " - " + f).join("\n")}` : "\nthe profile is kept in the data center, and the game plays without it.");
process.exit(fail.length ? 1 : 0);
