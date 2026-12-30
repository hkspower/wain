import { THREE, loadGlb, procedural, crownShell, CROWN } from "./flank.mjs";
import { edge } from "./slice.mjs";
for (const style of Object.keys(CROWN)) {
  const row = [style.padEnd(7)];
  for (const kind of ["A", "P"]) {
    const g = kind === "A" ? loadGlb(style) : procedural(style);
    crownShell(g, CROWN[style]);
    let down = 0, up = 0, blank = 0;
    for (let k = 0; k < 10; k++) {
      const r = edge(g, 0.3 + 0.06 * k);
      if (!(r.span > r.step * 3)) { blank++; continue; }
      const v = r.at[r.deck].s.ii.map((i) => new THREE.Vector3().fromBufferAttribute(g.attributes.position, i));
      const n = new THREE.Vector3().crossVectors(v[1].clone().sub(v[0]), v[2].clone().sub(v[0]));
      if (n.y < 0) down++; else up++;
    }
    row.push(`${kind}: deck faces down ${down}, up ${up}, blank ${blank}`);
  }
  console.log(row.join("   "));
}
