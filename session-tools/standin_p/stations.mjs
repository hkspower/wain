import { build } from "./model.mjs";
const st = process.argv[2] || "sedan";
const { raw, log, B } = build(st);
const N = 32;
console.log(`${st}: per-station raw minY/maxY and smoothed lo/hi (car z from ${log.z0.toFixed(2)}, bucket ${(log.span/N).toFixed(3)} m); global minY ${Math.min(...log.rawMinY).toFixed(3)}`);
for (let k = 0; k < N; k++) {
  const z = log.z0 + (k + 0.5) * log.span / N;
  console.log(`k${String(k).padStart(2)} z${z.toFixed(2).padStart(6)} rawMin ${log.rawMinY[k].toFixed(3)} rawMax ${log.rawMaxY[k].toFixed(3)}  lo ${log.botY[k].toFixed(3)} hi ${log.topY[k].toFixed(3)}  hi-lo ${(log.topY[k]-log.botY[k]).toFixed(3)}`);
}
// top-edge cap vertices (|x| = W/2 before crown, highest at their z) along the bonnet
const rp = raw.attributes.position;
const W2 = B.w / 2;
const top = new Map();
for (let i = 0; i < rp.count; i++) {
  if (Math.abs(rp.getX(i) - W2) > 1e-6) continue;
  const zk = rp.getZ(i).toFixed(4);
  const I = log.info[i];
  if (!top.has(zk) || rp.getY(i) > top.get(zk).y) top.set(zk, { z: rp.getZ(i), y: rp.getY(i), I, i });
}
const rows = [...top.values()].filter((r) => r.y > 0.45).sort((a, b) => b.z - a.z);
console.log("\ncap top-edge vertices, +x side (z, y, t, pull/tuck, nip, x after):");
for (const r of rows.filter((_, j) => j % +(process.argv[3] || 3) === 0)) console.log(`z${r.z.toFixed(3)} y${r.y.toFixed(3)} t${r.I.t.toFixed(2)} pull${(r.I.pull / B.crown.tuck).toFixed(2)}T nip${r.I.nip.toFixed(3)} x${(W2 * (1 - r.I.pull) * (1 - r.I.nip)).toFixed(3)}`);
