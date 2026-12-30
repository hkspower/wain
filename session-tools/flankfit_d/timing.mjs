import { readFileSync } from "node:fs";
import "/home/user/wain/tests/lib/dom-stub.mjs";
import { crownFor } from "/home/user/wain/src/game/cars.ts";
import { crownField, fitFlank } from "./lib.mjs";
import * as L from "./lib.mjs";
const PR = JSON.parse(readFileSync("/home/user/wain/tools/blender/profiles.json", "utf8"));
// warm-up JIT on one body, then time each stage
const { refitCaps } = L;
for (const style of ["zx", "sedan", "gtr", "rx7", "hatch", "pony", "pickup", "super", "suv"]) {
  const b = PR[style].body;
  const tt = [];
  for (const opts of [{ delaunay: true, fit: false }, { delaunay: true, fit: true }]) {
    const g = (await import("./lib.mjs")).extrudeForTiming(b.points, b.width, b.bevel, b.bottom);
    const st = refitCaps(g, crownFor(style, "body"), opts);
    tt.push(st.ms.toFixed(0));
  }
  console.log(style, "delaunay only", tt[0], "ms; delaunay+fit", tt[1], "ms");
}
