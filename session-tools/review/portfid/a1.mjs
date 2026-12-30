import * as THREE from "three";
import "./tests/lib/dom-stub.mjs";
const cars = await import("./src/game/cars.ts");
const { crownStations, crownShell, cutFlank, crownPoint } = cars;
const recs = globalThis.__flank.filter((r) => r.flank === "crown");
console.log("records", globalThis.__flank.length, "crown-flank", recs.length);

function capOf(geo, sign) {
  const pos = geo.attributes.position, idx = geo.index;
  let capx = 0;
  for (let i = 0; i < pos.count; i++) capx = Math.max(capx, Math.abs(pos.getX(i)));
  const slots = [];
  for (let t = 0; t < idx.count / 3; t++) {
    const v = [0, 1, 2].map((k) => idx.getX(3 * t + k));
    if (v.every((i) => sign * pos.getX(i) > capx - 1e-5)) slots.push({ t, v });
  }
  return { capx, slots };
}
const yz = (pos, v) => `${Math.round(pos.getY(v) * 1e6)},${Math.round(pos.getZ(v) * 1e6)}`;

for (const r of recs) {
  const { raw, fitted, final, crown } = r;
  const pos = raw.attributes.position;
  const R0 = capOf(raw, 1), R1 = capOf(fitted, 1), L1 = capOf(fitted, -1);
  const tag = `n=${pos.count} idx=${raw.index.array.constructor.name} groups=${JSON.stringify(final.groups)}`;
  // validity of fitted right cap (flat)
  let neg = 0, zero = 0, areaSum = 0, rawArea = 0, rawNeg = 0;
  const nxOf = (p, v) => {
    const [a, b, c] = v;
    return (p.getY(b) - p.getY(a)) * (p.getZ(c) - p.getZ(a)) - (p.getZ(b) - p.getZ(a)) * (p.getY(c) - p.getY(a));
  };
  for (const { v } of R1.slots) { const s = nxOf(fitted.attributes.position, v); if (s < 0) neg++; if (s === 0) zero++; areaSum += Math.abs(s) / 2; }
  for (const { v } of R0.slots) { const s = nxOf(pos, v); if (s < 0) rawNeg++; rawArea += Math.abs(s) / 2; }
  // edge structure
  const edgeCount = (slots) => {
    const m = new Map();
    for (const { v } of slots) for (let k = 0; k < 3; k++) { const i = v[k], j = v[(k + 1) % 3]; const key = i < j ? `${i},${j}` : `${j},${i}`; m.set(key, (m.get(key) ?? 0) + 1); }
    return m;
  };
  const e0 = edgeCount(R0.slots), e1 = edgeCount(R1.slots);
  const bnd = (m) => new Set([...m].filter(([, c]) => c === 1).map(([k]) => k));
  const b0 = bnd(e0), b1 = bnd(e1);
  const over = [...e1.values()].filter((c) => c > 2).length;
  const sameB = b0.size === b1.size && [...b0].every((k) => b1.has(k));
  // directed edge consistency (manifold orientation) on fitted right cap
  const dir = new Map(); let dirBad = 0;
  for (const { v } of R1.slots) for (let k = 0; k < 3; k++) { const key = `${v[k]}>${v[(k + 1) % 3]}`; if (dir.has(key)) dirBad++; dir.set(key, 1); }
  // fixed point of stage 2
  const verts = []; const local = new Map();
  for (const { v } of R1.slots) for (const i of v) if (!local.has(i)) { local.set(i, verts.length); verts.push(i); }
  const P = fitted.attributes.position;
  const X = Float64Array.from(verts, (v) => P.getX(v)), Y = Float64Array.from(verts, (v) => P.getY(v)), Z = Float64Array.from(verts, (v) => P.getZ(v));
  const st = crownStations(fitted);
  const fp = cutFlank(R1.slots.map(({ v }) => v.map((i) => local.get(i))), X, Y, Z, st, crown, false);
  // left mirrored?
  const shapeR = new Set(R1.slots.map(({ v }) => v.map((i) => yz(P, i)).sort().join("|")));
  const shapeL = new Set(L1.slots.map(({ v }) => v.map((i) => yz(P, i)).sort().join("|")));
  const mirrored = shapeR.size === shapeL.size && [...shapeR].every((k) => shapeL.has(k));
  let lneg = 0;
  for (const { v } of L1.slots) if (nxOf(P, v) > 0) lneg++;
  // slots identical sets?
  const sameSlots = R0.slots.map((s) => s.t).join() === R1.slots.map((s) => s.t).join();
  console.log(`${tag}\n  caps R ${R1.slots.length} L ${L1.slots.length} outline ${verts.length} | rawNeg ${rawNeg} neg ${neg} zero ${zero} lWrong ${lneg} | area ${rawArea.toFixed(6)} -> ${areaSum.toFixed(6)} | over2 ${over} sameBoundary ${sameB} dirBad ${dirBad} | fixedPoint swaps ${fp?.swaps} | mirrored ${mirrored} sameSlots ${sameSlots}`);
}
