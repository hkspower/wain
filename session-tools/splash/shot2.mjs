import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const b = await chromium.launch({ args: ["--no-sandbox"] });
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
p.setDefaultTimeout(120000);
p.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE", m.text().slice(0, 160)); });
await p.goto("http://localhost:3000/race", { waitUntil: "domcontentloaded" });
const el = p.locator('[aria-label="Startup"]');
try { await el.waitFor({ state: "visible", timeout: 5000 }); console.log("visible"); await p.screenshot({ path: process.argv[2] }); }
catch (e) { console.log("not visible:", e.message.slice(0, 120)); }
await b.close();
