const { chromium } = require("playwright");
const out = process.argv[2];
const metresLabel = (m) => {
  const v = Math.max(0, Math.round(m));
  return v >= 1000 ? `${(v / 1000).toFixed(1)} km` : `${Math.round(v / 10) * 10} m`;
};
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const p = await ctx.newPage(); p.setDefaultTimeout(400000);
  await p.goto("http://localhost:3000/race", { waitUntil: "networkidle", timeout: 400000 });
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
  await p.reload({ waitUntil: "networkidle" });
  await p.click("text=START ENGINE");
  await p.waitForFunction(() => !!window.__grnEngine && !!window.__grnAreas, null, { timeout: 400000 });
  await p.waitForTimeout(4000);
  await p.keyboard.down("ArrowUp");

  const sample = () => p.evaluate(() => {
    const eng = window.__grnEngine;
    const areas = window.__grnAreas;
    const m = eng.track.wrap(eng.player.s);
    let exp = null;
    for (let i = 0; i < areas.length; i++) {
      if (m < areas[i].to) {
        const nx = areas[(i + 1) % areas.length];
        const edge = Number.isFinite(areas[i].to) ? areas[i].to : eng.track.length;
        exp = { name: nx.name, metres: Math.max(0, edge - m), here: areas[i].name };
        break;
      }
    }
    const panel = [...document.querySelectorAll("div")].find(
      (d) => d.children.length === 4 && d.children[0].textContent === "NEXT"
    );
    if (panel) panel.id = "grn-next-panel";
    const txt = panel ? [...panel.children].map((c) => c.textContent) : null;
    return { s: eng.player.s, m, exp, txt, speed: eng.player.sp ?? null };
  });

  const rows = [];
  for (let k = 0; k < 14; k++) {
    await p.waitForTimeout(1500);
    const r = await sample();
    rows.push(r);
  }
  await p.keyboard.up("ArrowUp");
  await p.waitForTimeout(500);
  const shot = await sample();
  rows.push(shot);
  await p.locator("#grn-next-panel").first().screenshot({ path: out + "/next-panel.png" });
  await p.screenshot({ path: out + "/hud-full.png" });

  let mismatches = 0;
  for (const r of rows) {
    if (!r.txt || !r.exp) { console.log("no panel or no expectation", JSON.stringify(r).slice(0, 200)); mismatches++; continue; }
    const [tag, name, ar, dist] = r.txt;
    const wantDist = metresLabel(r.exp.metres);
    const nameOk = name === r.exp.name;
    const distDelta = Math.abs(Math.max(0, r.exp.metres) - parseFloat(dist) * (dist.includes("km") ? 1000 : 1));
    console.log(
      `s=${r.s.toFixed(0).padStart(6)} here=${r.exp.here.padEnd(20)} panel: ${tag} ${name} [${ar}] ${dist} | engine: ${r.exp.name} ${wantDist} (raw ${r.exp.metres.toFixed(1)} m) ${nameOk && dist === wantDist ? "MATCH" : nameOk ? "dist differs by " + wantDist + " vs " + dist : "NAME DIFFERS"}`
    );
    if (!nameOk || dist !== wantDist) mismatches++;
  }
  console.log(mismatches ? `MISMATCHES: ${mismatches}` : "all samples match");
  await b.close();
})().catch((e) => { console.error("FAIL", e.message.slice(0, 400)); process.exit(1); });
