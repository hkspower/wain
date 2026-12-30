// Opens the game as a new player sees it (Demon Hunter is the car a new save starts in), pictures the menu, then starts the engine.
import { connect } from "./lib.mjs";
import { writeFileSync } from "node:fs";
const S = new URL(".", import.meta.url).pathname; const t0 = Date.now(); const say = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s  ${m}`);
const { page } = await connect();
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message)); page.on("console", (m) => { if (m.type() === "error") console.log("  console:", m.text().slice(0, 220)); });
await page.setViewportSize({ width: 960, height: 540 });
await page.goto("http://localhost:3000/race", { waitUntil: "domcontentloaded" }); say("page open");
await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3");
  localStorage.setItem("gulf-road-nights-settings", JSON.stringify({ sky: "night", weather: "clear" })); });
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__grnAttract?.cars?.[0]?.userData.wholeCarVerdict, null, { timeout: 240000 });
say("menu car: " + JSON.stringify(await page.evaluate(() => { const c = window.__grnAttract.cars[0].userData; return { whole: c.wholeCar, verdict: c.wholeCarVerdict, wheels: c.wheels.length, plan: c.wheelPlan, wheelR: c.wheelR }; })));
await page.waitForTimeout(4000); await page.screenshot({ path: S + "menu.png", timeout: 120000 }); say("menu pictured");
if (process.argv[2] !== "menu") {
  await page.click("text=START ENGINE");
  await page.waitForFunction(() => !!window.__grnEngine && !!window.__grnThree && !!window.__grnEngine.scene?.getObjectByName("road"), null, { timeout: 600000 }); say("engine up");
  await page.evaluate(() => { const e = window.__grnEngine; e.skipCinematic?.(); e.setPaused(true); }); say("paused");
}
process.exit(0);
