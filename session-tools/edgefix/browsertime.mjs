import { chromium } from "/home/user/wain/node_modules/playwright-core/index.mjs";
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox"] });
for (const rate of [1, 1, 4, 4]) {
  const page = await browser.newPage();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate });
  await page.goto("http://localhost:3000/race", { waitUntil: "load", timeout: 300000 });
  await page.evaluate(() => { localStorage.setItem("gulf-road-nights-onboarded", "2"); });
  await page.reload({ waitUntil: "load", timeout: 300000 });
  await page.click("text=START ENGINE", { timeout: 300000 });
  await page.waitForFunction(() => Array.isArray(globalThis.__flankMs) && globalThis.__flankMs.length >= 9, null, { timeout: 300000 });
  const ms = await page.evaluate(() => globalThis.__flankMs);
  console.log(`cpu x${rate}: ${ms.map((x) => x.toFixed(0)).join(",")} = ${ms.reduce((a, b) => a + b, 0).toFixed(0)} ms`);
  await page.close();
}
await browser.close();
