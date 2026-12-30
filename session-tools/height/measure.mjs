// Built-car bounding boxes (metres) for one car per style, from the running game.
import { chromium } from "playwright-core";
import { existsSync } from "node:fs";
const CARS = (process.env.CARS || "black-demon,zeta-300,efreet-rx,gulf-coupe-rs,anniversary-30,jahra-pickup,storm-s8,deera-sedan,kaiju-r,sharq-hatch,salmiya-turbo,hawally-2t,falcon-720,sahara-v12,wain-special").split(",");
const exe = [process.env.CHROME_PATH, "/opt/pw-browsers/chromium-1243/chrome-linux64/chrome", "/usr/bin/chromium"].filter(Boolean).find((p) => existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"] });
const page = await browser.newPage({ viewport: { width: 1000, height: 640 } });
page.setDefaultTimeout(180000);
await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
await page.reload({ waitUntil: "networkidle" });
await page.click("text=START ENGINE");
await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 180000 });
await page.waitForTimeout(2000);
for (const id of CARS) {
  const r = await page.evaluate((carId) => {
    const THREE = window.__grnThree; const e = window.__grnEngine;
    localStorage.setItem("gulf-road-nights-garage", JSON.stringify({ car: carId, cars: [carId], owned: [], kd: 99999, equipped: { paint: "paint-white", glow: "glow-none" } }));
    e.applyGarage();
    const car = e.carBody;
    car.updateMatrixWorld(true);
    // Body only: the paint, glass, seam and sun-band meshes. Spoilers, lamps,
    // wheels and trim use other materials and are left out.
    const BODY = new Set(["paint", "glass", "seam", "sun-band"]);
    const box = new THREE.Box3();
    car.traverse((o) => { if (o.isMesh && BODY.has(o.material?.name)) box.expandByObject(o); });
    const s = box.getSize(new THREE.Vector3());
    return { len: s.z, wid: s.x, hgt: s.y, minY: box.min.y, top: box.max.y };
  }, id);
  console.log(id.padEnd(16), `len ${r.len.toFixed(3)}  wid ${r.wid.toFixed(3)}  top ${r.top.toFixed(3)}  bottom ${r.minY.toFixed(3)}`);
}
await browser.close();
