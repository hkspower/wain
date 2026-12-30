// The HUD in the real game, on the copy's own server (port 3002): free road, race, nitrous, phone.
import { createRequire } from "node:module"; const { chromium } = createRequire("/home/user/wain/package.json")("playwright-core");
const out = process.argv[2]; const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"] });
const touch = process.argv[3] === "phone"; const ctx = await b.newContext(touch ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 720 } }); const p = await ctx.newPage(); p.setDefaultTimeout(240000); p.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 200)));
await p.goto("http://localhost:3002/race", { waitUntil: "networkidle" });
await p.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); }); await p.reload({ waitUntil: "networkidle" });
for (let i = 0; i < 8; i++) { await p.click("text=START ENGINE", { timeout: 20000 }).catch(() => {}); if (await p.waitForFunction(() => !!window.__grnDebug, null, { timeout: 25000 }).then(() => 1, () => 0)) break; }
await p.waitForTimeout(5000);
const shot = async (n) => { await p.screenshot({ path: `${out}/${n}.png` }); console.log("shot", n); };
await shot(`${touch ? "phone" : "desk"}-road`);
console.log(await p.evaluate(() => { const e = window.__grnEngine; return JSON.stringify({ nos: e.tune?.hasNos, rival: e.rival?.def?.name, keys: Object.keys(window).filter((k) => k.startsWith("__grn")).slice(0, 40), battle: Object.getOwnPropertyNames(Object.getPrototypeOf(e)).filter((n) => /battle|race|flash/i.test(n)) }); }));
await p.evaluate(() => { const e = window.__grnEngine; e.tune.hasNos = true; e.nosCharge = 1; });
if (true) { console.log(await p.evaluate(() => { const e = window.__grnEngine; e.startBattle(e.rival, true); e.keys.add("w"); return "battle " + e.inBattle; })); await p.waitForTimeout(9000); await shot(`${touch ? "phone" : "desk"}-race`); }
await p.evaluate(() => { const e = window.__grnEngine; e.keys.add("n"); e.keys.add("w"); }); await p.waitForTimeout(1600); await shot(`${touch ? "phone" : "desk"}-nos`); await b.close();
