const { chromium } = require("playwright");
const out = process.argv[2];
(async () => {
  const b = await chromium.launch({ args: ["--no-sandbox"] });
  for (const [name, vp] of [["desktop", { width: 1280, height: 800 }], ["phone", { width: 390, height: 844 }]]) {
    const p = await (await b.newContext({ viewport: vp })).newPage();
    p.setDefaultTimeout(120000);
    for (const [pg, path] of [["en", "/en"], ["ar", "/"]]) {
      await p.goto("http://localhost:3000" + path, { waitUntil: "networkidle", timeout: 120000 });
      await p.waitForTimeout(800);
      await p.screenshot({ path: `${out}/${pg}-${name}.png` });
      console.log(pg, name, "ok");
    }
  }
  await b.close();
})().catch((e) => { console.error("FAIL", e.message.slice(0, 200)); process.exit(1); });
