const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  p.setDefaultTimeout(60000);
  await p.goto("http://localhost:3000/race", { waitUntil: "networkidle", timeout: 120000 });
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
  await p.reload({ waitUntil: "networkidle" });
  const btns = await p.$$eval("button, [role=button], a", (els) => els.map((e) => (e.innerText || "").trim()).filter(Boolean).slice(0, 40));
  console.log("BEFORE START:", JSON.stringify(btns));
  await p.click("text=START ENGINE");
  await p.waitForTimeout(4000);
  const btns2 = await p.$$eval("button, [role=button], a", (els) => els.map((e) => (e.innerText || "").trim()).filter(Boolean).slice(0, 60));
  console.log("AFTER START:", JSON.stringify(btns2));
  await b.close();
})().catch((e) => { console.error("FAIL", e.message.slice(0, 200)); process.exit(1); });
