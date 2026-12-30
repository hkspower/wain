const { chromium } = require("playwright");
const out = process.argv[2];
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
  for (const [name, vp] of [["phone", { width: 390, height: 844 }], ["desktop", { width: 1280, height: 800 }]]) {
    const p = await (await b.newContext({ viewport: vp, deviceScaleFactor: 1 })).newPage();
    p.setDefaultTimeout(120000);
    await p.goto("http://localhost:3000/race", { waitUntil: "networkidle", timeout: 300000 });
    await p.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
    await p.reload({ waitUntil: "networkidle" });
    await p.click("text=GARAGE", { timeout: 300000 });
    await p.waitForTimeout(2500);
    await p.screenshot({ path: `${out}/garage-${name}.png` });
    console.log(name, "ok");
    await p.context().close();
  }
  await b.close();
})().catch((e) => { console.error("FAIL", e.message.slice(0, 300)); process.exit(1); });
