import { build, BODIES } from "../standin_p/model.mjs";
const { fitCaps } = await import(process.env.FIT === "2" ? "./fit2.mjs" : "./fit.mjs");
const specs = Object.fromEntries(Object.entries(BODIES).map(([k, b]) => [k, b.crown]));
for (let round = 0; round < 3; round++) {
  let tot = 0, totDel = 0; const parts = [];
  for (const style of Object.keys(BODIES)) {
    const { raw } = build(style, { crown: false });
    const a = raw.clone(); a.index = raw.index.clone();
    const t0 = performance.now(); fitCaps(a, specs[style], { delaunayOnly: true }); const t1 = performance.now();
    const b = raw.clone(); b.index = raw.index.clone();
    const t2 = performance.now(); fitCaps(b, specs[style]); const t3 = performance.now();
    tot += t3 - t2; totDel += t1 - t0; parts.push(`${style} ${(t3 - t2).toFixed(0)}`);
  }
  console.log(`round ${round}: full ${tot.toFixed(0)} ms (delaunay-only ${totDel.toFixed(0)} ms)  ${parts.join(" ")}`);
}
// extrude cost for scale
let te = 0; for (const style of Object.keys(BODIES)) { const t = performance.now(); build(style, { crown: false }); te += performance.now() - t; }
console.log(`extrude+merge of 9 bodies: ${te.toFixed(0)} ms`);
