import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--use-gl=angle","--enable-webgl","--no-sandbox","--disable-dev-shm-usage"] });
const ctx = await b.newContext({ viewport: { width: 2560, height: 1440 } }); const page = await ctx.newPage(); page.setDefaultTimeout(600000);
await page.addInitScript(() => { localStorage.setItem("gulf-road-nights-onboarded","2"); localStorage.setItem("gulf-road-nights-coach","3");
  if (!localStorage.getItem("gulf-road-nights-garage")) localStorage.setItem("gulf-road-nights-garage", JSON.stringify({ kd: 48000, cars: ["black-demon","wain-special"], car: "black-demon", builds: {} })); });
await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
await page.getByText(/START ENGINE|CONTINUE/).first().waitFor();
await page.evaluate(() => document.fonts.ready);
await page.locator("button", { hasText: "GARAGE" }).first().click();
await page.waitForTimeout(3000);
console.log(await page.evaluate(() => [...document.querySelectorAll("[data-garage-tab]")].map((e) => e.dataset.garageTab).join(",") || "no tabs"));
for (const tab of ["showroom","performance","style"]) {
  const el = page.locator(`[data-garage-tab="${tab}"]`);
  if (await el.count()) { await el.first().click(); await page.waitForTimeout(2500); }
  await page.screenshot({ path: `${process.argv[2]}/menu-garage-${tab}.png` }); console.log("shot", tab);
}
await b.close();
