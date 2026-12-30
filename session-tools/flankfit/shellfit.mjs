import "/home/user/wain/tests/lib/dom-stub.mjs";
import { loftOf } from "/home/user/wain/tests/lib/loft.mjs";
import { shellFit } from "/home/user/wain/src/game/models.ts";
import { BODIES, extrudeProfile, crownShell, BODY_EDGE } from "../standin_p/model.mjs";
import { fitCaps } from "./fit.mjs";
process.env.MIRROR = "1";
for (const style of Object.keys(BODIES)) {
  const B = BODIES[style]; const loft = await loftOf(style);
  const out = [style.padEnd(7)];
  for (const mode of ["none", "fit"]) {
    const raw = extrudeProfile(B.pts, B.w, BODY_EDGE, 2);
    if (mode === "fit") fitCaps(raw, B.crown);
    crownShell(raw, B.crown);
    const f = shellFit(loft.body.clone(), raw);
    out.push(`${mode}: box ${(f.box * 1000).toFixed(2)} skin ${(f.skin * 1000).toFixed(2)} ${f.reason}`);
  }
  console.log(out.join("  |  "));
}
