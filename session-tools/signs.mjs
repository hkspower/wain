import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--use-gl=angle","--enable-webgl","--no-sandbox"], headless: true });
const p = await b.newPage({ viewport: { width: 900, height: 520 } }); p.setDefaultTimeout(600000);
await p.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
await p.evaluate(() => { localStorage.setItem("gulf-road-nights-onboarded","2"); localStorage.setItem("gulf-road-nights-coach","3"); });
await p.reload({ waitUntil: "networkidle" }); await p.click("text=START ENGINE");
await p.waitForFunction(() => !!window.__grnEngine?.scene?.getObjectByName("road"), null, { timeout: 600000 });
console.log(await p.evaluate(() => { const m = {}; window.__grnEngine.scene.traverse((o) => { if (!o.isMesh) return; const mats = Array.isArray(o.material) ? o.material : [o.material]; const hit = mats.some((x) => /sign/i.test(x?.name ?? "")) || /sign/i.test(o.name) || /sign/i.test(o.parent?.name ?? ""); if (hit) { const k = `${o.name || "?"}|${mats.map((x) => x?.name).join(",")}${o.isInstancedMesh ? "*" + o.count : ""}|parent:${o.parent?.name}`; m[k] = (m[k] || 0) + 1; } }); return JSON.stringify(m, null, 1); }));
await b.close();
