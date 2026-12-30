import { chromium } from "playwright-core";
const out = process.argv[2];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ["--no-sandbox", "--disable-dev-shm-usage"], headless: true });
for (const [w, h] of [[1280, 800]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  page.setDefaultTimeout(120000);
  page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
  await page.goto("http://localhost:3000/race", { waitUntil: "networkidle" });
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("gulf-road-nights-onboarded", "2");
    localStorage.setItem("gulf-road-nights-coach", "3");
    localStorage.setItem("gulf-road-nights-garage", JSON.stringify({ kd: 3000, cars: ["wain-special"], car: "wain-special", builds: {} }));
  });
  await page.reload({ waitUntil: "networkidle" });
  await page.click("text=GARAGE");
  await page.waitForSelector("text=SHOWROOM", { timeout: 60000 });
  await page.click("[data-garage-tab='performance']");
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/perf-${w}.png` });
  const card = page.locator("[data-part='brakes-sport']");
  await card.scrollIntoViewIfNeeded();
  await card.click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/detail-${w}.png` });
  const kd0 = await page.evaluate(() => JSON.parse(localStorage.getItem("gulf-road-nights-garage")).kd);
  await page.waitForTimeout(800);
  if (w < 640) await page.click("[role=dialog] button:has-text('BUY')"); else await card.click(); // second action buys
  await page.waitForTimeout(500);
  const g = await page.evaluate(() => JSON.parse(localStorage.getItem("gulf-road-nights-garage")));
  console.log(w, "kd", kd0, "->", g.kd, "brakes", g.builds?.["wain-special"]?.equipped?.brakes);
  await page.screenshot({ path: `${out}/bought-${w}.png` });
  // remove
  const rm = page.locator("button:has-text('REMOVE')");
  if (await rm.count()) { await rm.first().click(); await page.waitForTimeout(400); }
  const g2 = await page.evaluate(() => JSON.parse(localStorage.getItem("gulf-road-nights-garage")));
  console.log(w, "after remove brakes", g2.builds?.["wain-special"]?.equipped?.brakes, "kd", g2.kd);
  // keyboard: Escape closes panel, not garage
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  console.log(w, "dialog after esc", await page.locator("[role=dialog]").count(), "garage still", await page.locator("text=SHOWROOM").count());
  // stock part: intake-basic
  await page.locator("[data-part='intake-basic']").click();
  await page.waitForTimeout(300);
  console.log(w, "stock remove btn", await page.locator("[role=dialog] button:has-text('REMOVE')").count());
  await page.keyboard.press("Escape");
  // arrow nav
  await page.locator("[data-part='intake-basic']").focus();
  await page.keyboard.press("ArrowRight");
  console.log(w, "focus after right", await page.evaluate(() => document.activeElement?.dataset?.part));
  await page.keyboard.press("ArrowDown");
  console.log(w, "focus after down", await page.evaluate(() => document.activeElement?.dataset?.part));
  await page.click("[data-garage-tab='style']");
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${out}/style-${w}.png` });
  await page.locator("[data-part^='glow-']").nth(1).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/style-detail-${w}.png` });
  await page.close();
}
await browser.close();
