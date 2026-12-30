import { THREE, loadGlb, procedural, crownShell, CROWN, profiles } from "./flank.mjs";
import { sections, sample, edge } from "./slice.mjs";
const [style, fs] = process.argv.slice(2);
const f = +fs, c = CROWN[style];
const W2 = profiles[style].body.width / 2;
for (const kind of ["A", "P"]) {
  const g = kind === "A" ? loadGlb(style) : procedural(style);
  const raw = g.attributes.position.clone();
  const I = crownShell(g, c);
  const r = edge(g, f);
  const lerp = (a, b, t) => a + (b - a) * t;
  const why = (k) => {
    const x = raw.getX(k), y = raw.getY(k), z = raw.getZ(k);
    const ff = Math.min(31, Math.max(0, ((z - I.z0) / I.span) * 32 - 0.5)); const k0 = Math.floor(ff), k1 = Math.min(31, k0 + 1), kt = ff - k0;
    const hi = lerp(I.topY[k0], I.topY[k1], kt), lo = lerp(I.botY[k0], I.botY[k1], kt);
    const t = Math.min(1, Math.max(0, (y - lo) / (hi - lo)));
    const d = (t - c.shoulder) / (t >= c.shoulder ? 1 - c.shoulder : c.shoulder);
    const pull = c.tuck * (1 - Math.cos(Math.min(1, Math.abs(d)) * Math.PI)) * 0.5;
    const zf = (z - I.z0) / I.span, past = Math.max(0, Math.abs(zf - 0.5) - 0.41);
    const nip = c.plan * (1 - Math.cos(Math.min(1, past / 0.09) * Math.PI)) * 0.5;
    return `(z${z.toFixed(2)} y${y.toFixed(3)} t${t.toFixed(2)} pull${pull.toFixed(3)} nip${nip.toFixed(3)} -> x${g.attributes.position.getX(k).toFixed(3)})`;
  };
  console.log(`${kind} ${style} f=${f} span=${(r.span * 1000).toFixed(0)}mm  deck@${r.at[r.deck]?.y.toFixed(3)} flank@${r.at[r.fl]?.y.toFixed(3)}`);
  // normal sign of the deck face
  const dk = r.at[r.deck];
  if (dk) {
    const ii = dk.s.ii, v = ii.map((k) => new THREE.Vector3().fromBufferAttribute(g.attributes.position, k));
    const n = new THREE.Vector3().crossVectors(v[1].clone().sub(v[0]), v[2].clone().sub(v[0])).normalize();
    console.log(`   deck face normal (${n.x.toFixed(2)}, ${n.y.toFixed(2)}, ${n.z.toFixed(2)})`);
  }
  const seen = new Set();
  for (let i = r.deck; i >= Math.max(0, r.deck - 80); i--) {
    const s = r.at[i].s; if (seen.has(s.t)) continue; seen.add(s.t);
    const cap = s.ii.every((k) => Math.abs(Math.abs(raw.getX(k)) - W2) < 1e-4);
    if (!cap) continue;
    console.log(`   y${r.at[i].y.toFixed(3)} |nx|${s.nx.toFixed(2)} CAP ` + s.ii.map(why).join(" "));
  }
}
