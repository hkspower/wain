import { THREE, loadGlb, procedural, crownShell, CROWN, profiles } from "./flank.mjs";
import { sections, sample, edge } from "./slice.mjs";
const [style, fs, which] = process.argv.slice(2);
const f = +fs;
const W2 = profiles[style].body.width / 2;
for (const kind of (which || "A,P").split(",")) {
  const g = kind === "A" ? loadGlb(style) : procedural(style);
  const raw = g.attributes.position.clone();
  const info = crownShell(g, CROWN[style]);
  const r = edge(g, f);
  console.log(`${kind} ${style} f=${f} z=${r.z.toFixed(3)} span=${(r.span*1000).toFixed(0)}mm deck=${r.at[r.deck]?.y.toFixed(3)} flank=${r.at[r.fl]?.y.toFixed(3)}`);
  const lo = Math.max(0, r.fl - 6), hi = Math.min(r.at.length - 1, r.deck + 4);
  for (let i = hi; i >= lo; i--) {
    const h = r.at[i];
    // classify the hit triangle by its UNCROWNED vertices
    const ov = h.s.ii.map((k) => [raw.getX(k), raw.getY(k), raw.getZ(k)]);
    const cap = ov.every((p) => Math.abs(Math.abs(p[0]) - W2) < 1e-4);
    const xs = ov.map((p) => p[0].toFixed(3)).join("/");
    const ys = ov.map((p) => p[1].toFixed(3)).join("/");
    const zs = ov.map((p) => p[2].toFixed(3)).join("/");
    console.log(`  y=${h.y.toFixed(3)} x=${h.x.toFixed(3)} |nx|=${h.nx.toFixed(2)} ${cap ? "CAP " : "wall"} raw x ${xs}  y ${ys}  z ${zs}`);
  }
}
