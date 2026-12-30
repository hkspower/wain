// The nine shop cars in the running game, stepped by hand on the straight, against the node drive.
import { createRequire } from "node:module";
import { existsSync, readdirSync } from "node:fs";
const { chromium } = createRequire("/home/user/wain/package.json")("playwright-core");
import { load } from "./game.mjs";
import { measure, drive } from "./repo/tests/lib/pull.mjs";
const G = await load("/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/carpower/repo/src/game");
const root = "/opt/pw-browsers";
const exe = readdirSync(root).filter((d) => d.startsWith("chromium-")).flatMap((d) => [`${root}/${d}/real/chrome-linux64/chrome`, `${root}/${d}/chrome-linux/chrome`, `${root}/${d}/chrome-linux64/chrome`]).find((p) => existsSync(p));
const b = await chromium.launch({ executablePath: exe, headless: true, args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"] });
const page = await b.newPage({ viewport: { width: 480, height: 270 } });
page.setDefaultTimeout(900000);
const errs = []; page.on("pageerror", (e) => errs.push(e.message));
await page.goto("http://localhost:3051/race", { waitUntil: "domcontentloaded" });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForSelector("text=START ENGINE"); await page.waitForTimeout(3000); await page.click("text=START ENGINE");
await page.waitForFunction(() => window.__grnEngine && window.__grnShowroom?.tuneFor && window.__grnDebug, null, { timeout: 900000 });
await page.evaluate(() => { window.__grnEngine.skipCinematic?.(); window.__grnEngine.setPaused(true); });
const shop = ["black-demon", "zeta-300-gtr", "kaiju-r", "sahara-v12", "falcon-720", "zeta-300", "hawally-2t", "jahra-pickup", "sharq-hatch"];
let bad = 0;
for (const id of shop) {
  const r = await page.evaluate((id) => {
    const e = window.__grnEngine; e.locked = false; e.tune = window.__grnShowroom.tuneFor(id);
    const step = (thr) => { e.player.s = 2400; e.player.lat = 0; e.heading = 0; e.steerSmooth = 0; e.driftYaw = 0; e.slipVel = 0; e.fuel = 60; for (const t of e.traffic) t.s = e.track.wrap(2400 + e.track.length / 2); if (e.rival) { e.rival.s = e.track.wrap(2400 + e.track.length / 2); } e.setTouchInput({ throttle: thr, brake: 0, steer: 0 }); e.updatePlayer(1 / 60); };
    const rest = (v) => { e.player.speed = v; e.gearHeld = 0; e.shiftT = 0; e.boost = 0; for (let i = 0; i < 90; i++) { step(0); e.player.speed = v; } };
    rest(0); const out = { t60: null, t100: null, t200: null, m1000: null, gears: [] }; let d = 0, spin = 0, g = 0;
    for (let i = 1; i < 60 * 90; i++) { step(1); const k = e.player.speed * 3.6, t = i / 60; d += e.player.speed / 60; spin = Math.max(spin, e.wheelspin);
      if (e.gearHeld !== g) { out.gears.push(Math.round(k)); g = e.gearHeld; }
      out.t60 ??= k >= 60 ? t : null; out.t100 ??= k >= 100 ? t : null; out.t200 ??= k >= 200 ? t : null; out.m1000 ??= d >= 1000 ? t : null; if (out.m1000 && (out.t200 || t > 60)) break; }
    rest(80 / 3.6); let t = 0; while (e.player.speed * 3.6 < 120 && t < 20) { step(1); t += 1 / 60; } out.t80120 = +t.toFixed(2); out.spin = +spin.toFixed(1);
    e.player.speed = e.tune.topSpeedKmh / 3.6; for (let i = 0; i < 600; i++) step(1); out.top = +(e.player.speed * 3.6).toFixed(1); out.gov = e.tune.topSpeedKmh; out.redline = e.tune.engine.redlineRpm; out.revTop = +e.revShown.toFixed(2);
    return out;
  }, id);
  const m = measure(G, G.showroomTune(id));
  const f = (a, n) => a === null || n === null ? `${a}/${n}` : `${a.toFixed(2)}/${n.toFixed(2)}`;
  const off = Math.max(...["t60", "t100", "t200", "t80120", "m1000"].filter((k) => r[k] !== null && m[k] !== null).map((k) => Math.abs(r[k] - m[k]) / m[k]));
  if (off > 0.05) bad++;
  console.log(id.padEnd(14), ["t60", "t100", "t200", "t80120", "m1000"].map((k) => `${k} ${f(r[k], m[k])}`).join("  "), ` worst ${(off * 100).toFixed(1)}%  spin ${r.spin}  holds ${r.top}/${r.gov} at ${r.revTop} of ${r.redline}  gears ${r.gears.join(",")}`);
}
console.log(errs.length ? "PAGE ERRORS " + errs.slice(0, 3).join(" | ") : "no page errors", `(game / node), ${bad} cars over 5% apart`);
await b.close(); process.exit(bad || errs.length ? 1 : 0);
