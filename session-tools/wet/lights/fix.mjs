globalThis.PFN = 64;
import { frame } from "./lap.mjs"; import * as M from "./model.mjs"; const { V } = M;
const half = (f) => (L) => { if (L.pools) L.pools = V.mul(L.pools, f); };
for (const [s, hour, kmh] of [[1300, 2.5, 120], [1321, 2.5, 120], [5335, 2.5, 120], [5335, 23, 60], [3858, 2.5, 120], [6601, 23, 120], [3436, 2.5, 200]]) for (const [n, wet, o] of [["dry", 0, {}], ["wet now", 1, {}], ["1-0.5w", 1, { rough: .46 }], ["1-0.4w", 1, { rough: .552 }], ["1-0.4w + pool x0.6", 1, { rough: .552, fix: half(.6) }], ["shower now (0.7)", .7, {}], ["shower 1-0.4w", .7, { rough: .92 * .72 }]]) { const f = frame(s, -1.75, kmh, wet, hour, o); console.log(s, hour, kmh, n.padEnd(20), `p10/50/90/max ${f.p10}/${f.p50}/${f.p90}/${f.max} >=200 ${(f.over200 * 100).toFixed(0)}%`); }
