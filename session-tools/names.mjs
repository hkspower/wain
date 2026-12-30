import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--use-gl=angle","--enable-webgl","--no-sandbox"], headless: true });
const p = await b.newPage({ viewport: { width: 900, height: 520 } }); p.setDefaultTimeout(600000);
await p.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
await p.evaluate(() => { localStorage.setItem("gulf-road-nights-onboarded","2"); localStorage.setItem("gulf-road-nights-coach","3"); });
await p.reload({ waitUntil: "networkidle" }); await p.click("text=START ENGINE");
await p.waitForFunction(() => !!window.__grnEngine?.scene?.getObjectByName("road"), null, { timeout: 600000 });
console.log(await p.evaluate(() => { const m = {}; window.__grnEngine.scene.traverse((o) => { if (o.isMesh && /sign/i.test(o.name + (o.parent?.name ?? ""))) m[(o.name||"?")+(o.isInstancedMesh?"*"+o.count:"")] = (m[(o.name||"?")+(o.isInstancedMesh?"*"+o.count:"")]||0)+1; }); return JSON.stringify(m); }));
await b.close();
