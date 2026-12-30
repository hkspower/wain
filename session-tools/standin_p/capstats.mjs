import { build, BODIES } from "./model.mjs";
for (const st of Object.keys(BODIES)) {
  const { raw, B } = build(st, { override: { tuck: 0, plan: 0, roof: 0 } });
  const rp = raw.attributes.position, idx = raw.index, W2 = B.w / 2;
  const pts = raw.userData.shape.extractPoints(28).shape;
  let capTris = 0, big = 0, huge = 0; const verts = new Set();
  let zmin = 1e9, zmax = -1e9; let botVerts = 0;
  for (let t = 0; t < idx.count / 3; t++) {
    const v = [0,1,2].map((k) => idx.getX(t*3+k));
    if (!v.every((i) => Math.abs(rp.getX(i) - W2) < 1e-6)) continue;
    capTris++; v.forEach((i) => verts.add(i));
    const zs = v.map((i) => rp.getZ(i)); const ext = Math.max(...zs) - Math.min(...zs);
    if (ext > 1) big++; if (ext > 3) huge++;
  }
  for (const i of verts) { zmin = Math.min(zmin, rp.getZ(i)); zmax = Math.max(zmax, rp.getZ(i)); if (rp.getY(i) < 0.3) botVerts++; }
  const nb = B.pts.length; const rock = B.pts.slice(nb - 2).map(([x]) => x);
  console.log(`${st.padEnd(7)} contour pts ${pts.length}, +x cap: ${verts.size} verts (all on outline), ${capTris} tris, ${big} tris spanning >1 m of length, ${huge} >3 m; verts below y0.3: ${botVerts}; rocker = one straight segment ${rock[0]}..${rock[1]} (${(Math.abs(rock[0]-rock[1])).toFixed(2)} m, no vertices between)`);
}
