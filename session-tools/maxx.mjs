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
for (const style of ["sedan", "zx", "gtr", "rx7", "hatch", "pony", "pickup", "super", "suv"]) {
  const b = P[style].body;
  const g = extrude(b.points, b.width, b.bevel, b.bottom ?? 2);
  const pos0 = new Float32Array(g.attributes.position.array);
  crownShell(g, crownFor(style, "body"));
  const p = g.attributes.position;
  let best = -1, bi = 0;
  for (let i = 0; i < p.count; i++) if (p.getX(i) > best) { best = p.getX(i); bi = i; }
  g.computeBoundingBox();
  const bb = g.boundingBox;
  const zf = (p.getZ(bi) - bb.min.z) / (bb.max.z - bb.min.z);
  // pull at the top/bottom of the flank cap at mid-car
  console.log(`${style.padEnd(7)} halfW ${(b.width/2).toFixed(3)}  crowned maxX ${best.toFixed(3)} (in by ${((b.width/2-best)*1000).toFixed(0)} mm) at y ${p.getY(bi).toFixed(3)} zf ${zf.toFixed(2)}  tuck*halfW ${(b.crown.tuck*b.width/2*1000).toFixed(0)} mm`);
}
