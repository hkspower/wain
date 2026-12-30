const { chromium } = require("playwright");
const out = process.argv[2];
(async () => {
  const b = await chromium.launch({ args: ["--no-sandbox"] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })).newPage();
  p.setDefaultTimeout(120000);
  for (const [name, path] of [["home", "/en"], ["explore", "/en/explore"], ["about", "/en/about"]]) {
    await p.goto("http://localhost:3000" + path, { waitUntil: "networkidle", timeout: 120000 });
    await p.waitForTimeout(1200);
    await p.screenshot({ path: `${out}/${name}.png`, fullPage: false });
    console.log(name, "ok");
  }
  await b.close();
})().catch((e) => { console.error("FAIL", e.message.slice(0, 300)); process.exit(1); });
