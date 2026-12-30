import { build, measure } from "./model.mjs";

const [style, sArg, every = "4"] = process.argv.slice(2);
const { raw, geo, log, B } = build(style);
const m = measure(geo);
const sec = m.sections[+sArg];
const rp = raw.attributes.position, cp = geo.attributes.position, idx = geo.index;
const W2 = B.w / 2;
const kind = (fi) => {
  const v = [0, 1, 2].map((k) => idx.getX(fi * 3 + k));
  const onCap = v.every((i) => Math.abs(Math.abs(rp.getX(i)) - W2) < 1e-6);
  const onWall = v.every((i) => Math.abs(Math.abs(rp.getX(i)) - (W2 - 0.026)) < 1e-6);
  return { v, k: onCap ? "CAP" : onWall ? "WALL" : "BEVEL" };
};
console.log(`${style} f=${sec.f} z=${sec.z.toFixed(3)} zf=${((sec.z - log.z0) / log.span).toFixed(3)} span=${(sec.span * 1000).toFixed(0)}mm deck@${sec.at[sec.deck]?.y.toFixed(3)} flank@${sec.at[sec.flankAt]?.y.toFixed(3)}`);
let last = -1;
for (let i = sec.at.length - 1; i >= 0; i--) {
  const h = sec.at[i];
  if (h.y < (sec.at[sec.flankAt]?.y ?? 0) - (+process.env.BELOW || 0.06)) break;
  if (h.y > sec.at[sec.deck].y + 0.02) continue;
  const { v, k } = kind(h.fi);
  const show = (i % +every === 0) || h.fi !== last;
  const changed = h.fi !== last;
  last = h.fi;
  if (!show) continue;
  const vs = v.map((j) => {
    const I = log.info[j];
    return `(z${rp.getZ(j).toFixed(3)} y${rp.getY(j).toFixed(3)} t${I.t.toFixed(2)} p${(I.pull / B.crown.tuck).toFixed(2)}T n${I.nip.toFixed(3)} >x${cp.getX(j).toFixed(3)})`;
  }).join(" ");
  console.log(`y${h.y.toFixed(3)} x${h.x.toFixed(3)} nx${h.nx.toFixed(2)} ${k.padEnd(5)} f${h.fi}${changed ? "*" : " "} ${k === "BEVEL" && process.env.V !== "1" ? "" : vs}`);
}
