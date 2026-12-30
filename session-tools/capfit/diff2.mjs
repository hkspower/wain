import { readFileSync } from "node:fs";
const A = JSON.parse(readFileSync("anchors_base.json")), B = JSON.parse(readFileSync("anchors_new.json"));
const bd = (p, q) => Math.max(...[0, 1, 2].flatMap((i) => [Math.abs(p.min[i] - q.min[i]), Math.abs(p.max[i] - q.max[i])]));
const groups = new Map();
for (const car of Object.keys(A)) {
  const [style, vn, worn] = car.split("/");
  if (worn !== "standin") continue;
  const sa = A[car], la = A[`${style}/${vn}/loft`], sb = B[car], lb = B[`${style}/${vn}/loft`];
  for (const k of Object.keys(sa)) {
    if (sa[k].shell || !sb[k]) continue;
    const g = k.replace(/#\d+$/, "").replace(/\|BufferGeometry\|\d+/, "|BufferGeometry");
    const e = groups.get(g) ?? { standinMoved: 0, popBase: 0, popNew: 0, loftMoved: 0, styles: new Set(), n: 0 };
    e.standinMoved = Math.max(e.standinMoved, bd(sa[k], sb[k]));
    if (la?.[k] && lb?.[k]) {
      e.popBase = Math.max(e.popBase, bd(sa[k], la[k]));
      e.popNew = Math.max(e.popNew, bd(sb[k], lb[k]));
      e.loftMoved = Math.max(e.loftMoved, bd(la[k], lb[k]));
    } else e.noLoft = true;
    if (bd(sa[k], sb[k]) > 1e-6) e.styles.add(style);
    e.n++;
    groups.set(g, e);
  }
}
const mm = (v) => (v * 1000).toFixed(1).padStart(6);
console.log("standin moved | loft moved | swap pop before -> after | mesh");
for (const [g, e] of [...groups.entries()].filter(([, e]) => e.standinMoved > 1e-6 || e.loftMoved > 1e-6).sort((x, y) => y[1].standinMoved - x[1].standinMoved))
  console.log(`${mm(e.standinMoved)} | ${mm(e.loftMoved)} | ${e.noLoft ? "   (no loft twin)    " : `${mm(e.popBase)} -> ${mm(e.popNew)}`} | ${g} [${[...e.styles].join(",")}]`);
const still = [...groups.values()].filter((e) => e.standinMoved <= 1e-6 && e.loftMoved <= 1e-6).length;
console.log(`unmoved mesh groups: ${still} of ${groups.size}`);
