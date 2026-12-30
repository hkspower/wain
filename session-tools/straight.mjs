import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--use-gl=angle","--enable-webgl","--no-sandbox"], headless: true });
const p = await b.newPage({ viewport: { width: 900, height: 520 } }); p.setDefaultTimeout(600000);
await p.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
await p.evaluate(() => { localStorage.setItem("gulf-road-nights-onboarded","2"); localStorage.setItem("gulf-road-nights-coach","3"); });
await p.reload({ waitUntil: "networkidle" }); await p.click("text=START ENGINE");
await p.waitForFunction(() => !!window.__grnEngine?.scene?.getObjectByName("road"), null, { timeout: 600000 });
console.log(await p.evaluate(() => {
  const e = window.__grnEngine, T = window.__grnThree; const a = new T.Vector3(), c = new T.Vector3(), d = new T.Vector3();
  const L = e.track.length; const res = [];
  for (let s = 100; s < L - 100; s += 25) {
    e.track.pointAt(s - 45, a); e.track.pointAt(s, c); e.track.pointAt(s + 45, d);
    const h1 = Math.atan2(c.x - a.x, c.z - a.z), h2 = Math.atan2(d.x - c.x, d.z - c.z);
    let dh = Math.abs(h2 - h1); if (dh > Math.PI) dh = 2 * Math.PI - dh;
    res.push([s, dh, Math.abs(c.y - a.y) + Math.abs(d.y - c.y)]);
  }
  res.sort((x, y) => (x[1] + x[2] * 0.02) - (y[1] + y[2] * 0.02));
  return JSON.stringify(res.slice(0, 6));
}));
await b.close();
