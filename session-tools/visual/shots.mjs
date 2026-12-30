import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const OUT = process.argv[2];
const b = await chromium.launch({ args: ["--no-sandbox"] });
for (const [w, h] of [[1280, 800], [390, 844]]) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: w < 500 ? 2 : 1 });
  p.setDefaultTimeout(120000);
  await p.goto("http://localhost:3000/race", { waitUntil: "domcontentloaded" });
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
  await p.reload({ waitUntil: "domcontentloaded" });
  await p.waitForTimeout(4000);
  await p.screenshot({ path: `${OUT}/menu-${w}.png` });
  await p.close();
}
await b.close();
console.log("ok");
