// boot.mjs [port]: a new player, straight into the road, paused; every other script then steps the engine by hand.
import { connect } from "./lib.mjs"; const port = process.argv[2] ?? "3000"; const { page } = await connect(); const t0 = Date.now(); const say = (m) => console.log(((Date.now() - t0) / 1000).toFixed(0) + " s", m);
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message)); await page.setViewportSize({ width: 640, height: 360 });
const cdp = await page.context().newCDPSession(page); await cdp.send("Network.clearBrowserCache");
await page.goto(`http://localhost:${port}/race`, { waitUntil: "domcontentloaded" });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); localStorage.setItem("gulf-road-nights-settings", JSON.stringify({ sky: "night", weather: "clear" })); });
await page.reload({ waitUntil: "domcontentloaded" }); await page.waitForSelector("text=START ENGINE"); await page.waitForTimeout(2000); await page.click("text=START ENGINE"); say("started");
await page.waitForFunction(() => window.__grnEngine && window.__grnShowroom?.tuneFor && window.__grnDebug, null, { timeout: 600000 }); await page.evaluate(() => { const e = window.__grnEngine; e.skipCinematic?.(); e.setPaused(true); }); say("ready, paused"); process.exit(0);
