import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const OUT = process.argv[2];
const b = await chromium.launch({ args: ["--no-sandbox"] });
for (const [w, h] of [[1280, 800], [390, 844]]) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: w < 500 ? 2 : 1 });
  p.setDefaultTimeout(120000);
  await p.goto("http://localhost:3000/dev/cars", { waitUntil: "networkidle" });
  await p.waitForTimeout(3500); // the startup splash closes after 2.6 s
  await p.screenshot({ path: `${OUT}/dev-cars-full-${w}.png`, fullPage: true });
  console.log(w, "ok");
  await p.close();
}
await b.close();
