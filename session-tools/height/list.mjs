import { chromium } from "playwright-core";
import { existsSync } from "node:fs";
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
const out = await page.evaluate(() => {
  const THREE = window.__grnThree; const e = window.__grnEngine;
  e.carBody.updateMatrixWorld(true);
  const rows = [];
  e.carBody.traverse((o) => {
    if (!o.isMesh) return;
    const b = new THREE.Box3().setFromObject(o);
    const s = b.getSize(new THREE.Vector3());
    rows.push({ name: o.name || "", mat: o.material?.name || "", vis: o.visible, x: +s.x.toFixed(2), y: +s.y.toFixed(2), z: +s.z.toFixed(2), ymax: +b.max.y.toFixed(3), ymin: +b.min.y.toFixed(3), noShadow: !!o.userData.noShadow });
  });
  return rows;
});
out.sort((a, b) => b.ymax - a.ymax);
for (const r of out.slice(0, 60)) console.log(JSON.stringify(r));
console.log("meshes", out.length);
await browser.close();
