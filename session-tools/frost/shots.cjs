const { chromium } = require("playwright");
const out = process.argv[2];
const pages = [["home-en", "/en"], ["about-en", "/en/about"], ["explore-en", "/en/explore"], ["place-en", "/en/places/kuwait-towers"], ["about-ar", "/ar/about"], ["home-ar", "/ar"]];
(async () => {
  const b = await chromium.launch({ args: ["--no-sandbox"] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })).newPage();
  p.setDefaultTimeout(120000);
  for (const [name, path] of pages) {
    const r = await p.goto("http://localhost:3000" + path, { waitUntil: "networkidle", timeout: 120000 });
    await p.waitForTimeout(1000);
    await p.screenshot({ path: `${out}/${name}.png`, fullPage: true });
    console.log(name, r ? r.status() : "?");
  }
  await b.close();
})().catch((e) => { console.error("FAIL", e.message.slice(0, 300)); process.exit(1); });
