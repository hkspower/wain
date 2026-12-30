import { chromium } from "/home/user/wain/node_modules/playwright-core/index.mjs";
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--ignore-certificate-errors"], ...(proxy ? { proxy: { server: proxy } } : {}) });
const out = process.argv[2];
const results = [];
for (const [w, h, tag] of [[1280, 800, "desktop"], [390, 844, "phone"]]) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
  const bad = [], hosts = new Map(), errors = [];
  page.on("response", (r) => { const u = new URL(r.url()); hosts.set(u.host, (hosts.get(u.host) ?? 0) + 1); if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push("console: " + m.text().slice(0, 200)); });
  await page.goto("https://www.nightracergame.com/", { waitUntil: "networkidle", timeout: 120000 });
  await page.screenshot({ path: `${out}/live-home-${tag}.png`, timeout: 180000, animations: "disabled" });
  await page.goto("https://www.nightracergame.com/game", { waitUntil: "networkidle", timeout: 120000 });
  await page.screenshot({ path: `${out}/live-game-${tag}.png`, timeout: 180000, animations: "disabled" });
  if (tag === "desktop") {
    await page.goto("https://www.nightracergame.com/race", { waitUntil: "networkidle", timeout: 120000 });
    await page.evaluate(() => { localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
    await page.reload({ waitUntil: "networkidle", timeout: 120000 });
    await page.click("text=START ENGINE", { timeout: 60000 });
    let up = false;
    for (let i = 0; i < 120 && !up; i++) { up = await page.evaluate(() => !!window.__grnDebug); if (!up) await page.waitForTimeout(1000); }
    await page.waitForTimeout(8000);
    const swap = await page.evaluate(() => JSON.stringify(window.__grnEngine?.carBody?.userData?.shellSwap ?? null));
    await page.screenshot({ path: `${out}/live-race-${tag}.png`, timeout: 180000, animations: "disabled" });
    results.push({ tag, booted: up, shellSwap: swap });
  }
  results.push({ tag, bad: bad.slice(0, 20), hosts: Object.fromEntries(hosts), errors: errors.slice(0, 10) });
  await page.close();
}
console.log(JSON.stringify(results, null, 1));
await browser.close();
