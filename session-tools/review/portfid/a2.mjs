import * as THREE from "three";
import "./tests/lib/dom-stub.mjs";
const cars = await import("./src/game/cars.ts");
const { crownStations, crownShell, cutFlank, crownPoint } = cars;
const recs = globalThis.__flank.filter((r) => r.flank === "crown");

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
const ZERO = { tuck: 0, roof: 0, shoulder: 0.5, plan: 0, smooth: true };
for (const r of recs) {
  const { raw, crown } = r;
  const P = raw.attributes.position;
  const R0 = capOf(raw, 1);
  const verts = []; const local = new Map();
  for (const { v } of R0.slots) for (const i of v) if (!local.has(i)) { local.set(i, verts.length); verts.push(i); }
  const X = Float64Array.from(verts, (v) => P.getX(v)), Y = Float64Array.from(verts, (v) => P.getY(v)), Z = Float64Array.from(verts, (v) => P.getZ(v));
  const st = crownStations(raw);
  const tris0 = R0.slots.map(({ v }) => v.map((i) => local.get(i)));
  const d = cutFlank(tris0, X, Y, Z, st, ZERO, true);
  // local Delaunay check on result
  const n = X.length;
  const turn = (p, q, r) => (Z[q] - Z[p]) * (Y[r] - Y[p]) - (Y[q] - Y[p]) * (Z[r] - Z[p]);
  const inC = (a, b, cc, dd) => {
    const adx = Z[a] - Z[dd], ady = Y[a] - Y[dd], bdx = Z[b] - Z[dd], bdy = Y[b] - Y[dd], cdx = Z[cc] - Z[dd], cdy = Y[cc] - Y[dd];
    return (adx * adx + ady * ady) * (bdx * cdy - cdx * bdy) - (bdx * bdx + bdy * bdy) * (adx * cdy - cdx * ady) + (cdx * cdx + cdy * cdy) * (adx * bdy - bdx * ady);
  };
  const edges = new Map();
  d.tris.forEach((t, ti) => { for (let k = 0; k < 3; k++) { const i = t[k], j = t[(k + 1) % 3]; const key = i < j ? i * n + j : j * n + i; (edges.get(key) ?? edges.set(key, []).get(key)).push(ti); } });
  let viol = 0, near = 0, minAbs = Infinity, worst = 0;
  for (const [key, ts] of edges) {
    if (ts.length !== 2) continue;
    let a = Math.floor(key / n), b = key % n;
    const t1 = d.tris[ts[0]], t2 = d.tris[ts[1]];
    const cc = t1.find((v) => v !== a && v !== b), dd = t2.find((v) => v !== a && v !== b);
    if (turn(a, b, cc) < 0) [a, b] = [b, a];
    const convex = turn(cc, a, dd) > 0 && turn(dd, b, cc) > 0;
    const ic = inC(cc, a, b, dd);
    // scale: product of squared edge lengths
    const s = Math.max(Math.abs(Z[a]-Z[dd]),Math.abs(Y[a]-Y[dd]),Math.abs(Z[b]-Z[dd]),Math.abs(Y[b]-Y[dd]),Math.abs(Z[cc]-Z[dd]),Math.abs(Y[cc]-Y[dd]))**4;
    if (convex && ic > 1e-18) viol++;
    if (convex && Math.abs(ic) < 1e-9 * s) near++;
    minAbs = Math.min(minAbs, Math.abs(ic) / s);
  }
  // stage-2 run from earcut start without delaunay vs with
  const full = cutFlank(tris0, X, Y, Z, st, crown, true);
  const noD = cutFlank(tris0, X, Y, Z, st, crown, false);
  const setOf = (T) => new Set(T.map((t) => [...t].sort((p, q) => p - q).join(",")));
  const sF = setOf(full.tris), sN = setOf(noD.tris);
  const diff = [...sF].filter((k) => !sN.has(k)).length;
  console.log(`n=${n} stage1 swaps ${d ? "ok" : "null"} viol ${viol} nearCocircular ${near} minRel ${minAbs.toExponential(2)} | stage2 swaps ${full.swaps}; without Delaunay ${noD.swaps}, tris differing ${diff}`);
}
