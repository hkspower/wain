// Reload the page as a new player (or as GARAGE=<json> says) and go straight into a paused race.
import { connect } from "./lib.mjs";
const t0 = Date.now(); const say = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s  ${m}`);
const { page } = await connect();
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
await page.setViewportSize({ width: 960, height: 540 });
const cdp = await page.context().newCDPSession(page); await cdp.send("Network.clearBrowserCache"); // a rebuilt model keeps its file name
await page.goto("http://localhost:3000/race", { waitUntil: "domcontentloaded" });
await page.evaluate((g) => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3");
  localStorage.setItem("gulf-road-nights-settings", JSON.stringify({ sky: "night", weather: "clear" })); if (g) localStorage.setItem("gulf-road-nights-garage", g); }, process.env.GARAGE ?? null);
await page.reload({ waitUntil: "domcontentloaded" }); await page.waitForSelector("text=START ENGINE"); await page.waitForTimeout(2500); await page.click("text=START ENGINE"); say("started");
await page.waitForFunction(() => window.__grnEngine?.carBody?.userData.wholeCarVerdict && window.__grnThree && window.__grnEngine.scene?.getObjectByName("road"), null, { timeout: 600000 }); say("car in, world up");
await page.evaluate(() => { const e = window.__grnEngine; e.skipCinematic?.(); e.setPaused(true); });
await page.waitForFunction(() => { let n = 0, a = 0; window.__grnEngine.carBody.traverse((o) => { if (o.isMesh && o.userData.wheelPart === "tire" && (o.parent?.userData.spokes ?? 0) > 0) { n++; if (o.geometry.userData.authored) a++; } }); return n > 0 && a === n; }, null, { timeout: 200000 }).then(() => say("wheel models in"), () => say("wheel models did not arrive"));
say("ready"); process.exit(0);
