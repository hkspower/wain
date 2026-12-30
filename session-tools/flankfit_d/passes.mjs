import { readFileSync } from "node:fs";
import "/home/user/wain/tests/lib/dom-stub.mjs";
import { crownFor } from "/home/user/wain/src/game/cars.ts";
import * as L from "./lib2.mjs";
const PR = JSON.parse(readFileSync("/home/user/wain/tools/blender/profiles.json", "utf8"));
for (const style of ["zx", "super", "suv"]) {
  const b = PR[style].body; L.PASSES.length = 0;
  const g = L.extrudeForTiming(b.points, b.width, b.bevel, b.bottom);
  const st = L.refitCaps(g, crownFor(style, "body"), {});
  console.log(style, "passes delaunay/fit", L.PASSES.join("/"), "ms", st.ms.toFixed(0), "cost lattice evals", st.evals);
}
