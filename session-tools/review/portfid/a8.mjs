import "./tests/lib/dom-stub.mjs";
const cars = await import("./src/game/cars.ts");
const recs = globalThis.__flank.filter((r) => r.flank === "crown");
let tot = 0;
for (const r of recs) { const g = r.raw.clone(); const t0 = performance.now(); cars.fitFlankToCrown(g, r.crown); const dt = performance.now() - t0; tot += dt; }
console.log("fit total ms", tot.toFixed(0));
