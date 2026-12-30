import { build } from "./model.mjs";
const [st, zq] = [process.argv[2], +process.argv[3]];
const { raw, geo, log, B } = build(st);
const rp = raw.attributes.position, cp = geo.attributes.position;
// vertices on the +x half at the profile sample nearest zq, from the cap edge across the bevel to the wall
let best = 1e9; for (let i = 0; i < rp.count; i++) if (rp.getX(i) > 0 && rp.getY(i) > 0.4) best = Math.min(best, Math.abs(rp.getZ(i) - zq));
const seen = new Set();
const out = [];
for (let i = 0; i < rp.count; i++) {
  if (!(rp.getX(i) > 0) || rp.getY(i) < 0.4) continue;
  if (Math.abs(Math.abs(rp.getZ(i) - zq) - best) > 2e-3) continue;
  const k = `${rp.getX(i).toFixed(4)},${rp.getY(i).toFixed(4)}`; if (seen.has(k)) continue; seen.add(k);
  const I = log.info[i];
  out.push({ x0: rp.getX(i), y0: rp.getY(i), z: rp.getZ(i), t: I.t, p: I.pull / B.crown.tuck, x: cp.getX(i), y: cp.getY(i) });
}
out.sort((a, b) => b.x0 - a.x0 || a.y0 - b.y0);
console.log(`${st}: one top-band ring near z=${zq} (cap edge -> bevel -> wall), tuck ${B.crown.tuck}, halfW ${B.w/2}`);
for (const o of out.slice(0, 12)) console.log(`raw x${o.x0.toFixed(4)} y${o.y0.toFixed(3)} z${o.z.toFixed(3)} | t${o.t.toFixed(2)} pull${o.p.toFixed(2)}T | crowned x${o.x.toFixed(3)} y${o.y.toFixed(3)}`);
