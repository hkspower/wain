import { THREE, loadGlb, procedural, crownShell, CROWN, profiles } from "./flank.mjs";
import { sections, sample } from "./slice.mjs";
const [style, fs, kinds, nS] = process.argv.slice(2);
for (const kind of (kinds || "A,P").split(",")) {
  const g = kind === "A" ? loadGlb(style) : procedural(style);
  crownShell(g, CROWN[style]);
  g.computeBoundingBox(); const bb = g.boundingBox;
  const zMid = (bb.min.z + bb.max.z) / 2, z = zMid + +fs * (bb.max.z - zMid);
  const at = sample(sections(g, z), bb.min.y, bb.max.y);
  const n = +(nS || 40);
  const out = [];
  for (let i = at.length - 1; i >= Math.max(0, at.length - n); i--) {
    const h = at[i], v = h.s.ii.map((k) => new THREE.Vector3().fromBufferAttribute(g.attributes.position, k));
    const nn = new THREE.Vector3().crossVectors(v[1].clone().sub(v[0]), v[2].clone().sub(v[0])).normalize();
    out.push(`${h.y.toFixed(3)}:${h.x.toFixed(3)}:${h.nx.toFixed(2)}${nn.y < 0 ? "v" : "^"}`);
  }
  console.log(`${kind} ${style} f=${fs} z=${z.toFixed(3)}\n  ` + out.join(" "));
}
