// From the open menu into the race: click START ENGINE, note when the car's model is in, then pause.
import { connect } from "./lib.mjs";
const t0 = Date.now(); const say = (m) => console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s  ${m}`);
const { page } = await connect();
page.on("pageerror", (e) => console.log("PAGEERROR:", e.message)); page.on("console", (m) => { if (m.type() === "error") console.log("  console:", m.text().slice(0, 220)); });
await page.click("text=START ENGINE"); say("clicked");
await page.waitForFunction(() => !!window.__grnEngine?.carBody, null, { timeout: 600000 }); say("engine exists");
await page.waitForFunction(() => window.__grnEngine.carBody.userData.wholeCarVerdict, null, { timeout: 600000 });
say("car: " + JSON.stringify(await page.evaluate(() => { const c = window.__grnEngine.carBody.userData; return { whole: c.wholeCar, verdict: c.wholeCarVerdict, wheels: c.wheels.length, plan: c.wheelPlan, wheelR: c.wheelR, rMul: c.wheels.map((w) => w.userData.rMul), tips: c.exhaustTips?.length, dims: c.dims }; })));
await page.waitForFunction(() => !!window.__grnThree && !!window.__grnEngine.scene?.getObjectByName("road"), null, { timeout: 600000 }); say("world up");
await page.evaluate(() => { const e = window.__grnEngine; e.skipCinematic?.(); e.setPaused(true); }); say("paused"); process.exit(0);
