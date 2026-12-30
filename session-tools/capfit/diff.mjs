import { readFileSync } from "node:fs";
const A = JSON.parse(readFileSync("anchors_base.json")), B = JSON.parse(readFileSync("anchors_new.json"));
let same = 0, moved = [], missing = [];
const byName = new Map();
for (const car of Object.keys(A)) {
  const a = A[car], b = B[car];
  if (!b) { missing.push(car); continue; }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (!a[k] || !b[k]) { missing.push(`${car} ${k} ${a[k] ? "gone" : "new"}`); continue; }
    if (a[k].shell) { same++; continue; }
    const d = Math.max(...[0, 1, 2].flatMap((i) => [Math.abs(a[k].min[i] - b[k].min[i]), Math.abs(a[k].max[i] - b[k].max[i])]));
    if (d < 1e-7) { same++; continue; }
    moved.push({ car, k, d });
    const nm = k.replace(/#\d+$/, "").split("/").slice(-2).join("/");
    const key = `${car.split("/")[2]} ${nm}`;
    const e = byName.get(key) ?? { n: 0, max: 0, cars: new Set() };
    e.n++; e.max = Math.max(e.max, d); e.cars.add(car.split("/")[0]); byName.set(key, e);
  }
}
console.log(`unchanged ${same}, moved ${moved.length}, missing/new ${missing.length}`);
missing.slice(0, 20).forEach((m) => console.log("  ", m));
console.log([...byName.entries()].sort((x, y) => y[1].max - x[1].max).map(([k, e]) => `${(e.max * 1000).toFixed(1).padStart(7)} mm  x${e.n}  ${k}  [${[...e.cars].join(",")}]`).join("\n"));
