const { chromium } = require("playwright");
const out = process.argv[2];
const metresLabel = (m) => {
  const v = Math.max(0, Math.round(m));
  return v >= 1000 ? `${(v / 1000).toFixed(1)} km` : `${Math.round(v / 10) * 10} m`;
};
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const p = await ctx.newPage(); p.setDefaultTimeout(400000);
  await p.goto("http://localhost:3000/race", { waitUntil: "networkidle", timeout: 400000 });
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); });
  await p.reload({ waitUntil: "networkidle" });
  await p.click("text=START ENGINE");
  await p.waitForFunction(() => !!window.__grnEngine && !!window.__grnAreas, null, { timeout: 400000 });
  await p.waitForTimeout(3000);

  const L = await p.evaluate(() => window.__grnEngine.track.length);
  const edges = await p.evaluate(() => window.__grnAreas.map((a) => a.to).filter(Number.isFinite));
  const pts = [];
  for (const t of edges) pts.push(t - 3, t + 3);
  pts.push(L - 3, 3); // the lap seam
  console.log(`lap ${L} m, edges ${edges.join(", ")}`);

  let bad = 0, near = 0, n = 0;
  for (const s of pts) {
    await p.evaluate((v) => {
      const e = window.__grnEngine;
      e.player.s = e.track.wrap(v);
      e.player.sp = 0;
    }, s);
    await p.waitForTimeout(2000);
    const r = await p.evaluate(() => {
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
      const txt = panel ? [...panel.children].map((c) => c.textContent) : null;
      const area = document.querySelector("[class*='grn-label']")?.textContent ?? "";
      return { s: m, exp, txt };
    });
    n++;
    if (!r.txt || !r.exp) { console.log(`s=${s.toFixed(0)} NO PANEL`); bad++; continue; }
    const [, name, ar, dist] = r.txt;
    const dm = dist.includes("km") ? parseFloat(dist) * 1000 : parseFloat(dist);
    const exact = dist === metresLabel(r.exp.metres);
    const nameOk = name === r.exp.name;
    const diff = Math.abs(dm - r.exp.metres);
    let verdict;
    if (!nameOk) { verdict = "NAME DIFFERS"; bad++; }
    else if (exact) verdict = "match";
    else if (diff <= 6) { verdict = `match (within rounding/drift, ${diff.toFixed(1)} m)`; near++; }
    else { verdict = `DISTANCE OFF by ${diff.toFixed(1)} m`; bad++; }
    console.log(`s=${r.s.toFixed(1).padStart(7)} here=${r.exp.here.padEnd(20)} panel: ${name} [${ar}] ${dist} | engine: ${r.exp.name} ${metresLabel(r.exp.metres)} (raw ${r.exp.metres.toFixed(1)}) -> ${verdict}`);

  }
  console.log(`\n${n} points, ${bad} failing, ${near} within drift`);
  await p.screenshot({ path: out + "/hud-after-edges.png" });
  await b.close();
})().catch((e) => { console.error("FAIL", e.message.slice(0, 400)); process.exit(1); });
