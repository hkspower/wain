import { build, BODIES } from "../standin_p/model.mjs";
import { crownStations, crownPoint } from "./fit2.mjs";
const { raw } = build("sedan", { crown: false });
const st = crownStations(raw.attributes.position); const c = BODIES.sedan.crown; const out = [0, 0];
for (let r = 0; r < 3; r++) { const t = performance.now(); let s = 0; for (let i = 0; i < 2e6; i++) { crownPoint(st, c, 0.92, 0.3 + (i % 1000) * 0.0006, -2.2 + (i % 4400) * 0.001, out); s += out[0]; } console.log(`2M crownPoint: ${(performance.now() - t).toFixed(0)} ms`, s > 0); }
