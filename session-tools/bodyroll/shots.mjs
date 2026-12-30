// Three cars in the same corner, before and after: same page, same moment, same camera; only the body's pose differs.
// "Before" poses the shell with the old law's numbers (its own roll at that force, turned about the road, wheels solved the old way).
import { createRequire } from "node:module"; import { writeFileSync } from "node:fs";
const { chromium } = createRequire("/home/user/wain/package.json")("playwright-core");
const OLD = { "jahra-pickup": 9.25, "sahara-v12": 2.96, "black-demon": 2.08 };
const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", headless: true, args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"] });
const p = await b.newPage({ viewport: { width: 760, height: 520 } }); p.setDefaultTimeout(1200000); p.on("pageerror", (e) => console.log("PAGEERROR", e.message));
await p.goto("http://localhost:3041/race", { waitUntil: "domcontentloaded" });
await p.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); localStorage.setItem("gulf-road-nights-garage", JSON.stringify({ kd: 0, cars: ["jahra-pickup", "sahara-v12", "black-demon"], car: "jahra-pickup", builds: {} })); });
await p.reload({ waitUntil: "domcontentloaded" }); await p.click("text=START ENGINE"); await p.waitForFunction(() => !!window.__grnEngine && !!window.__grnShowroom, null); console.log("in game");
await p.evaluate(() => { const e = window.__grnEngine; e.setPaused(true); e.skipCinematic?.(); window.__loop = e.composer.render.bind(e.composer); e.composer.render = () => {}; });
for (const id of Object.keys(OLD)) {
  await p.evaluate(async (car) => { const e = window.__grnEngine; localStorage.setItem("gulf-road-nights-garage", JSON.stringify({ kd: 0, cars: [car], car, builds: {} })); e.refreshGarage ? e.refreshGarage() : e.applyGarage(); for (let i = 0; i < 400 && !e.carBody.userData.wholeCarVerdict; i++) await new Promise((r) => setTimeout(r, 200)); }, id);
  for (const when of ["after", "before"]) {
    const url = await p.evaluate(([w, old]) => { const e = window.__grnEngine, T = window.__grnThree; const away = e.track.wrap(3060 + e.track.length / 2);
      if (w === "after") { e.heading = 0; e.driftYaw = 0; e.steerSmooth = 0; e.slipVel = 0; e.roll = e.rollVel = e.pitch = e.pitchVel = e.sway = 0;
        for (let i = 0; i < 150; i++) { for (const t of e.traffic) t.s = away; if (e.rival) { e.rival.s = away; e.rival.speed = 0; } e.player.s = 3060; e.player.lat = 0; e.player.speed = 46; e.prevSpeed = 46; e.setTouchInput({ throttle: 0.3, brake: 0, steer: 0 }); e.update(1 / 60); } }
      const g = Math.abs(e.latAccel) / 9.81;
      if (w === "before") { const roll = Math.sign(e.roll) * Math.min(1, Math.abs(e.latAccel) / 14) * old * Math.PI / 180, pitch = e.pitch; e.carBody.rotation.z = roll; e.carBody.position.set(0, 0, 0); const sc = e.carBody.scale; for (const wh of e.carBody.userData.wheels) { const u = wh.userData; const x = u.restX * sc.x, z = wh.position.z * sc.z, r = u.restY * sc.y; wh.position.x = u.restX; wh.position.y = (r - Math.cos(pitch) * Math.sin(roll) * x + Math.sin(pitch) * z) / (Math.cos(roll) * Math.cos(pitch)) / sc.y; wh.rotation.z = -roll * 0.8; } }
      const m = e.playerMesh; m.updateMatrixWorld(true); const cam = e.camera; const at = m.localToWorld(new T.Vector3(0.25, 0.62, 0)); cam.position.copy(m.localToWorld(new T.Vector3(0.0, 0.95, -6.4))); cam.up.set(0, 1, 0); cam.lookAt(at); cam.fov = 34; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
      window.__loop(); return { png: e.renderer.domElement.toDataURL("image/png"), g, roll: e.carBody.rotation.z * 57.2958 }; }, [when, OLD[id]]);
    writeFileSync(`shots/${id}-${when}.png`, Buffer.from(url.png.split(",")[1], "base64")); console.log(id, when, url.g.toFixed(2), "g", url.roll.toFixed(2), "deg");
  }
}
await b.close();
