import { chromium } from "playwright-core";
import { existsSync } from "node:fs";
const exe = ["/opt/pw-browsers/chromium-1243/chrome-linux64/chrome", "/usr/bin/chromium"].find((p) => existsSync(p));
const browser = await chromium.launch({ executablePath: exe, args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"] });
const page = await browser.newPage({ viewport: { width: 1000, height: 640 } });
page.setDefaultTimeout(180000);
await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
await page.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
await page.reload({ waitUntil: "networkidle" });
await page.click("text=START ENGINE");
await page.waitForFunction(() => !!window.__grnDebug, null, { timeout: 180000 });
await page.waitForTimeout(2000);
const r = await page.evaluate(() => {
  const e = window.__grnEngine; const THREE = window.__grnThree;
  const sc = e.scene ?? e.world?.scene;
  let canal = null; sc.traverse((o) => { if (o.isGroup && o.children.some((c) => c.geometry?.parameters?.width === 12)) canal = o; });
  const out = { playerS: e.player?.s, canal: !!canal };
  if (canal) { const p = new THREE.Vector3(); canal.getWorldPosition(p); out.canalPos = [p.x, p.y, p.z].map((v) => +v.toFixed(1)); }
  const cp = new THREE.Vector3(); e.carBody.getWorldPosition(cp); out.carPos = [cp.x, cp.y, cp.z].map((v) => +v.toFixed(1));
  return out;
});
console.log(JSON.stringify(r));
await browser.close();
