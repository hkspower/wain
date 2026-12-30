import { BODIES, extrudeProfile, BODY_EDGE } from "../standin_p/model.mjs";
import { fitCaps } from "./fit.mjs";
for (let rep = 0; rep < 3; rep++) {
  let tot = 0, totX = 0; const row = [];
  for (const style of Object.keys(BODIES)) {
    const B = BODIES[style];
    let t0 = performance.now(); const raw = extrudeProfile(B.pts, B.w, BODY_EDGE, 2); const tx = performance.now() - t0;
    t0 = performance.now(); fitCaps(raw, B.crown); const tf = performance.now() - t0;
    tot += tf; totX += tx; row.push(`${style} ${tf.toFixed(0)}`);
  }
  console.log(`rep ${rep}: extrude total ${totX.toFixed(0)} ms, fit (both sides) total ${tot.toFixed(0)} ms :: ${row.join(", ")}`);
}
