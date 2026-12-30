import { loadGlb } from "./flank.mjs";
for (const s of ["zx", "sedan"]) {
  const g = loadGlb(s); const p = g.attributes.position; const xs = new Set();
  for (let i = 0; i < p.count; i++) { const x = p.getX(i); if (x > 0) xs.add(x.toFixed(5)); }
  const a = [...xs].map(Number).sort((a, b) => a - b);
  console.log(s, "distinct +x ring values", a.length, "min", a[0], "max", a[a.length - 1], "outermost 4:", a.slice(-4).map((v) => v.toFixed(5)).join(" "));
}
