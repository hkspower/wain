// Scratch: caredges' "edge m" on the procedural body, crowned with variants of
// its own CrownSpec, to see which crown term makes the stand-in flank lean.
import * as THREE from "three";
import { readFileSync } from "node:fs";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import "/home/user/wain/tests/lib/dom-stub.mjs";
import { crownFor, crownShell } from "/home/user/wain/src/game/cars.ts";
const P = JSON.parse(readFileSync("/home/user/wain/tools/blender/profiles.json", "utf8"));
function extrude(points, width, bevel, bottomPoints) {
  const shape = new THREE.Shape();
  const top = points.slice(0, points.length - bottomPoints);
  shape.moveTo(top[0][0], top[0][1]);
  shape.splineThru(top.slice(1).map(([x, y]) => new THREE.Vector2(x, y)));
  for (let i = points.length - bottomPoints; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  let geo = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 9, curveSegments: 28 });
  geo.translate(0, 0, -(width - bevel * 2) / 2);
  geo.deleteAttribute("normal"); geo.deleteAttribute("uv");
  geo = mergeVertices(geo, 1e-3);
  geo.rotateY(-Math.PI / 2);
  return geo;
}
function edgeM(geo) {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const probe = new THREE.Mesh(geo); probe.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(); ray.far = 60;
  const org = new THREE.Vector3(), dir = new THREE.Vector3(-1, 0, 0);
  const zMid = (bb.min.z + bb.max.z) / 2, spans = [];
  for (let s = 0; s < 10; s++) {
    const z = zMid + (0.3 + 0.06 * s) * (bb.max.z - zMid);
    const at = [];
    for (let i = 0; i <= 600; i++) {
      const y = bb.min.y + ((bb.max.y - bb.min.y) * i) / 600;
      org.set(30, y, z); ray.set(org, dir);
      const h = ray.intersectObject(probe, false);
      if (!h.length || !h[0].face) continue;
      at.push({ y, nx: Math.abs(h[0].face.normal.x) });
    }
    let deck = -1; for (let i = at.length - 1; i >= 0; i--) if (at[i].nx <= 0.26) { deck = i; break; }
    let fl = -1; for (let i = deck; i >= 0; i--) if (at[i].nx >= 0.97) { fl = i; break; }
    const step = (bb.max.y - bb.min.y) / 600;
    const span = deck > 0 && fl >= 0 ? at[deck].y - at[fl].y : -1;
    if (span > step * 3) spans.push(span);
  }
  spans.sort((a, b) => a - b);
  return spans.length ? Math.round(spans[Math.floor(spans.length / 2)] * 1000) : 0;
}
const out = [];
for (const style of ["sedan", "zx", "gtr", "rx7", "hatch", "pony", "pickup", "super", "suv"]) {
  const b = P[style].body, spec = crownFor(style, "body");
  const row = [style];
  for (const [label, sp] of [["full", spec], ["plan0", { ...spec, plan: 0 }], ["tuck0", { ...spec, tuck: 0 }], ["tuck0plan0", { ...spec, tuck: 0, plan: 0 }], ["none", null]]) {
    const g = extrude(b.points, b.width, b.bevel, b.bottom ?? 2);
    if (sp) crownShell(g, sp);
    row.push(`${label} ${edgeM(g)}`);
  }
  console.log(row.join("  "));
}
