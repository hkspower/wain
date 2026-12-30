import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"], headless: true });
for (const path of ["/", "/en", "/game", "/race", "/hub"]) {
  const p = await b.newPage(); await p.goto("http://localhost:3000" + path, { waitUntil: "load" }); await p.waitForTimeout(2500);
  console.log(path.padEnd(7), await p.locator('[aria-label="Cookie notice"], [aria-label="ملاحظة الكوكيز"]').count());
  await p.close();
}
await b.close();
