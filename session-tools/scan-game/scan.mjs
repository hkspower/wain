import { chromium } from "playwright-core";
const OUT = process.argv[2];
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ["--no-sandbox", "--use-gl=angle", "--enable-webgl"] });
const results = [];
const pages = [["home", "/"], ["explore", "/explore"], ["about", "/about"], ["game", "/game"], ["hub", "/hub"], ["race", "/race"], ["notfound", "/nope-404"]];
for (const [w, h, tag] of [[1280, 800, "d"], [390, 844, "m"]]) {
  for (const [name, path] of pages) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    const errs = [], bad = [];
    p.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 160)); });
    p.on("pageerror", (e) => errs.push("PAGEERROR " + e.message.slice(0, 160)));
    p.on("response", (r) => { if (r.status() >= 400 && !r.url().includes("8787")) bad.push(r.status() + " " + new URL(r.url()).pathname.slice(0, 80)); });
    let row = { screen: name, width: w, status: "ok" };
    try {
      await p.goto("http://localhost:3000" + path, { waitUntil: "networkidle", timeout: 240000 });
      await p.waitForTimeout(800);
      row.overflowX = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      row.emptyButtons = await p.evaluate(() => [...document.querySelectorAll("button,a")].filter((el) => !el.textContent.trim() && !el.getAttribute("aria-label") && el.offsetParent).length);
      await p.screenshot({ path: `${OUT}/${name}-${tag}.jpg`, type: "jpeg", quality: 72 });
    } catch (e) { row.status = "error: " + String(e.message).slice(0, 120); }
    row.consoleErrors = [...new Set(errs)].slice(0, 5);
    row.badResponses = [...new Set(bad)].slice(0, 5);
    results.push(row);
    await p.close();
  }
}
await b.close();
console.log(JSON.stringify(results, null, 1));
