import * as THREE from "three";
import { readFileSync } from "node:fs";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import "/home/user/wain/tests/lib/dom-stub.mjs";
import { crownFor, crownShell } from "/home/user/wain/src/game/cars.ts";
import { loftOf } from "/home/user/wain/tests/lib/loft.mjs";
const PR = JSON.parse(readFileSync("/home/user/wain/tools/blender/profiles.json", "utf8"));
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
const ray = new THREE.Raycaster(); ray.far = 60;
const hitX = (mesh, y, z) => { ray.set(new THREE.Vector3(6, y, z), new THREE.Vector3(-1, 0, 0)); const h = ray.intersectObject(mesh, false); return h.length ? h[0].point.x : null; };
for (const style of ["sedan", "zx", "pony", "suv", "gtr"]) {
  const b = PR[style].body, spec = crownFor(style, "body");
  const loft = await loftOf(style);
  const A = new THREE.Mesh(loft.body); A.updateMatrixWorld(true);
  const out = [style.padEnd(6)];
  for (const [label, sp] of [["full", spec], ["plan0", { ...spec, plan: 0 }], ["tuck0", { ...spec, tuck: 0 }]]) {
    const g = extrude(b.points, b.width, b.bevel, b.bottom ?? 2); crownShell(g, sp);
    const P = new THREE.Mesh(g); P.updateMatrixWorld(true);
    g.computeBoundingBox(); const bb = g.boundingBox;
    const d = [];
    for (const frac of [0.2, 0.4, 0.6, 0.8]) {
      const y = bb.min.y + (bb.max.y - bb.min.y) * frac;
      for (let i = 0; i <= 30; i++) {
        const z = bb.min.z + (bb.max.z - bb.min.z) * (0.2 + 0.6 * i / 30);
        const p = hitX(P, y, z), a = hitX(A, y, z);
        if (p !== null && a !== null) d.push(Math.abs(p - a) * 1000);
      }
    }
    d.sort((x, y) => x - y);
    out.push(`${label}: median |gap| ${d[d.length >> 1].toFixed(0)} mm, max ${d[d.length - 1].toFixed(0)}`);
  }
  console.log(out.join("   "));
}
