import { THREE, loadGlb, procedural, crownShell, CROWN, profiles } from "./flank.mjs";
const styles = (process.argv[2] || Object.keys(CROWN).join(",")).split(",");
for (const style of styles) {
  const W2 = profiles[style].body.width / 2;
  const row = [style.padEnd(7)];
  for (const kind of ["A", "P"]) {
    const g = kind === "A" ? loadGlb(style) : procedural(style);
    const pos = g.attributes.position, idx = g.index;
    const raw = pos.clone();
    crownShell(g, CROWN[style]);
    const triN = (idx ? idx.count : pos.count) / 3;
    const vi = (t, k) => (idx ? idx.getX(t * 3 + k) : t * 3 + k);
    let area = 0, vert = 0, leanBonnet = 0, areaBonnet = 0, maxDz = 0, tris = 0;
    const capVerts = new Set();
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
    g.computeBoundingBox(); const bb = g.boundingBox; const zMid = (bb.min.z + bb.max.z) / 2;
    for (let t = 0; t < triN; t++) {
      const v = [vi(t, 0), vi(t, 1), vi(t, 2)];
      if (!v.every((i) => raw.getX(i) > W2 - 1e-5)) continue; // right flank only
      tris++;
      v.forEach((i) => capVerts.add(`${raw.getY(i).toFixed(5)},${raw.getZ(i).toFixed(5)}`));
      const zs = v.map((i) => raw.getZ(i)); maxDz = Math.max(maxDz, Math.max(...zs) - Math.min(...zs));
      a.fromBufferAttribute(pos, v[0]); b.fromBufferAttribute(pos, v[1]); c.fromBufferAttribute(pos, v[2]);
      n.crossVectors(b.clone().sub(a), c.clone().sub(a)); const ar = n.length() / 2; if (!(ar > 1e-12)) continue;
      const nx = Math.abs(n.x / (2 * ar));
      area += ar; if (nx >= 0.966) vert += ar;
      const cz = (a.z + b.z + c.z) / 3;
      if (cz > zMid + 0.3 * (bb.max.z - zMid) && cz < zMid + 0.84 * (bb.max.z - zMid)) { areaBonnet += ar; if (nx < 0.966) leanBonnet += ar; }
    }
    row.push(`${kind}: outline ${String(capVerts.size).padStart(4)} tris ${String(tris).padStart(4)} maxDz ${maxDz.toFixed(2)}m  <=15deg ${(100 * vert / area).toFixed(1)}%  bonnet-zone leaning ${(100 * leanBonnet / Math.max(areaBonnet, 1e-9)).toFixed(1)}%`);
  }
  console.log(row.join("  |  "));
}
