import { build, measure } from "./model.mjs";
const [st, ov] = [process.argv[2], JSON.parse(process.argv[3] || "{}")];
const { raw, geo, log, B } = build(st, { override: ov });
const m = measure(geo);
const rp = raw.attributes.position, idx = geo.index, W2 = B.w / 2;
for (const sec of m.sections) {
  if (!(sec.span > 0.05)) continue;
  // list distinct cap triangles crossed between deck and flank, with their far vertices
  const tris = [];
  for (let i = sec.deck; i >= sec.flankAt; i--) { const fi = sec.at[i].fi; if (!tris.length || tris.at(-1).fi !== fi) tris.push({ fi, y: sec.at[i].y, x: sec.at[i].x, nx: sec.at[i].nx }); }
  console.log(`${st} ${JSON.stringify(ov)} f=${sec.f} span ${(sec.span*1000).toFixed(0)}mm`);
  for (const t of tris.slice(0, 8)) {
    const v = [0,1,2].map((k) => idx.getX(t.fi*3+k));
    const cap = v.every((i) => Math.abs(Math.abs(rp.getX(i)) - W2) < 1e-6);
    console.log(`  y${t.y.toFixed(3)} x${t.x.toFixed(3)} nx${t.nx.toFixed(2)} ${cap ? "CAP" : "bev"} ` + (cap ? v.map((i) => `z${rp.getZ(i).toFixed(2)}/y${rp.getY(i).toFixed(2)} t${log.info[i].t.toFixed(2)} p${(log.info[i].pull/(B.crown.tuck||1)).toFixed(2)} n${log.info[i].nip.toFixed(2)}`).join("  ") : ""));
  }
  break;
}
