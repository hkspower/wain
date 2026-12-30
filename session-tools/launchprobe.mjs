import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ["--use-gl=angle","--enable-webgl","--no-sandbox","--disable-dev-shm-usage"] });
const page = await b.newPage({ viewport: { width: 800, height: 500 } });
page.setDefaultTimeout(180000);
await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded","2"); localStorage.setItem("gulf-road-nights-coach","3"); });
await page.reload({ waitUntil: "networkidle" });
await page.click("text=START ENGINE");
await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 180000 });
for (const diff of ["diff-open", "lsd"]) {
  const out = await page.evaluate(([diff]) => {
    const e = window.__grnEngine;
    const g = JSON.parse(localStorage.getItem("gulf-road-nights-garage") ?? "{}");
    g.car = "sahara-v12"; g.kd = 99999; g.cars = [...new Set([...(g.cars ?? []), "sahara-v12"])];
    g.builds = g.builds ?? {};
    g.builds["sahara-v12"] = { owned: ["diff-open", "lsd"], equipped: { paint: "paint-white", glow: "glow-none", diff } };
    localStorage.setItem("gulf-road-nights-garage", JSON.stringify(g));
    e.applyGarage(); e.setPaused(true); e.locked = false;
    e.player.s = 2400; e.player.lat = 0; e.player.speed = 0; e.heading = 0; e.steerSmooth = 0; e.driftYaw = 0; e.slipVel = 0; e.shake = 0;
    for (const t of e.traffic) t.s = e.track.wrap(e.player.s + e.track.length / 2);
    const rows = []; let t100 = null;
    for (let i = 0; i < 60 * 8; i++) {
      e.setTouchInput({ throttle: 1 }); e.update(1 / 60);
      if (i % 30 === 29) rows.push([((i + 1) / 60).toFixed(1), (e.player.speed * 3.6).toFixed(0), e.wheelspin.toFixed(2), e.tune.tractionMult, (e.load?.driveScale ?? 0).toFixed(3), e.driftYaw.toFixed(3)].join(" "));
      if (t100 === null && e.player.speed * 3.6 >= 100) t100 = (i + 1) / 60;
    }
    return { diff, tractionMult: e.tune.tractionMult, understeer: e.tune.understeerMult, t100, rows: rows.slice(0, 8) };
  }, [diff]);
  console.log(JSON.stringify(out));
}
await b.close();
