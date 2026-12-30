import { THREE, loadGlb, procedural, crownShell, CROWN, profiles } from "./flank.mjs";
const style = process.argv[2];
for (const kind of ["A", "P"]) {
  const g = kind === "A" ? loadGlb(style) : procedural(style);
  const raw = g.attributes.position.clone();
  const info = crownShell(g, CROWN[style]);
  const rows = [];
  for (let k = 0; k < 32; k++) rows.push(`${k}:z${(info.z0 + (k + 0.5) / 32 * info.span).toFixed(2)} lo${info.botY[k].toFixed(3)} hi${info.topY[k].toFixed(3)} hw${info.halfW[k].toFixed(3)}`);
  console.log(kind, style, "z0", info.z0.toFixed(3), "span", info.span.toFixed(3));
  console.log("  " + rows.join("\n  "));
}
