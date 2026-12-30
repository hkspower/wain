const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ args: ["--no-sandbox"] });
  const page = await b.newPage({ viewport: { width: 390, height: 800 } });
  await page.goto("http://localhost:3000/race", { waitUntil: "commit", timeout: 240000 });
  await page.waitForSelector("[aria-label=Startup]", { timeout: 240000 });
  const info = await page.evaluate(() => { const d = document.querySelector("[aria-label=Startup]"); return d ? { imgs: [...d.querySelectorAll("img")].map(i => i.getAttribute("src")), text: d.textContent } : null; });
  console.log(JSON.stringify(info));
  const menu = await page.evaluate(() => 0);
  await b.close();
})().catch(e => { console.error("FAIL", e.message.slice(0, 200)); process.exit(1); });
