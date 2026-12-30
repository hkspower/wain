// Scratch analysis: authored vs procedural body flank after crownShell.
import * as THREE from "/home/user/wain/node_modules/three/build/three.module.js";
import { readFileSync } from "node:fs";

const ROOT = "/home/user/wain";
const profiles = JSON.parse(readFileSync(`${ROOT}/tools/blender/profiles.json`, "utf8"));

const CROWN = {
  zx: { tuck: 0.075, roof: 0.032, shoulder: 0.58, plan: 0.28, smooth: true },
  rx7: { tuck: 0.075, roof: 0.032, shoulder: 0.58, plan: 0.28, smooth: true },
  gtr: { tuck: 0.068, roof: 0.030, shoulder: 0.60, plan: 0.28, smooth: true },
  pony: { tuck: 0.062, roof: 0.028, shoulder: 0.68, plan: 0.24, smooth: true },
  sedan: { tuck: 0.045, roof: 0.026, shoulder: 0.62, plan: 0.24, smooth: true },
  super: { tuck: 0.095, roof: 0.034, shoulder: 0.44, plan: 0.32, smooth: true },
  pickup: { tuck: 0.042, roof: 0.020, shoulder: 0.70, plan: 0.12, smooth: true },
  hatch: { tuck: 0.034, roof: 0.022, shoulder: 0.64, plan: 0.20, smooth: true },
  suv: { tuck: 0.040, roof: 0.024, shoulder: 0.62, plan: 0.16, smooth: true },
};

// verbatim port of crownShell's displacement (normals not needed: raycast uses face normals)
function crownShell(geo, c) {
  const pos = geo.attributes.position;
  const n = pos.count;
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const z0 = bb.min.z, span = bb.max.z - z0;
  const N = 32;
  const maxX = new Float32Array(N).fill(1e-4), maxY = new Float32Array(N).fill(-1e9), minY = new Float32Array(N).fill(1e9);
  const station = (z) => Math.min(N - 1, Math.max(0, Math.floor(((z - z0) / span) * N)));
  for (let i = 0; i < n; i++) {
    const k = station(pos.getZ(i));
    const ax = Math.abs(pos.getX(i)); if (ax > maxX[k]) maxX[k] = ax;
    const y = pos.getY(i); if (y > maxY[k]) maxY[k] = y; if (y < minY[k]) minY[k] = y;
  }
  const sm = (a, fill) => { const out = new Float32Array(N); for (let k = 0; k < N; k++) { let s = 0, w = 0; for (let d = -1; d <= 1; d++) { const j = k + d; if (j < 0 || j >= N) continue; if (!Number.isFinite(a[j]) || a[j] === fill) continue; s += a[j]; w++; } out[k] = w ? s / w : a[k]; } return out; };
  const halfW = sm(maxX, 1e-4), topY = sm(maxY, -1e9), botY = sm(minY, 1e9);
  const lerp = (a, b, t) => a + (b - a) * t;
  const info = { halfW, topY, botY, z0, span };
  for (let i = 0; i < n; i++) {
    let k0, k1, kt;
    if (c.smooth) { const f = Math.min(N - 1, Math.max(0, ((pos.getZ(i) - z0) / span) * N - 0.5)); k0 = Math.floor(f); k1 = Math.min(N - 1, k0 + 1); kt = f - k0; }
    else { k0 = k1 = station(pos.getZ(i)); kt = 0; }
    const hw = lerp(halfW[k0], halfW[k1], kt), hi = lerp(topY[k0], topY[k1], kt), lo = lerp(botY[k0], botY[k1], kt);
    if (!(hw > 1e-3) || !(hi - lo > 1e-3)) continue;
    const x = pos.getX(i), y = pos.getY(i);
    const u = Math.min(1, Math.abs(x) / hw);
    const t = Math.min(1, Math.max(0, (y - lo) / (hi - lo)));
    const d = (t - c.shoulder) / (t >= c.shoulder ? 1 - c.shoulder : c.shoulder || 1);
    const pull = c.tuck * (1 - Math.cos(Math.min(1, Math.abs(d)) * Math.PI)) * 0.5;
    const zf = (pos.getZ(i) - z0) / span;
    const past = Math.max(0, Math.abs(zf - 0.5) - 0.41);
    const nip = (c.plan ?? 0) * (1 - Math.cos(Math.min(1, past / (0.5 - 0.41)) * Math.PI)) * 0.5;
    pos.setX(i, x * (1 - pull) * (1 - nip));
    if (t > 0.5) { const w = (t - 0.5) / 0.5; pos.setY(i, y - c.roof * u * u * w * w); }
  }
  pos.needsUpdate = true;
  geo.computeBoundingBox(); geo.computeBoundingSphere();
  return info;
}

function loadGlb(style, name = "Body") {
  const b = readFileSync(`${ROOT}/public/models/car-${style}.glb`);
  const jl = b.readUInt32LE(12);
  const j = JSON.parse(b.slice(20, 20 + jl).toString());
  const binOff = 20 + jl + 8;
  const mesh = j.meshes.find((m) => m.name === name);
  const prim = mesh.primitives[0];
  const acc = (i) => { const a = j.accessors[i]; const bv = j.bufferViews[a.bufferView]; const off = binOff + (bv.byteOffset || 0) + (a.byteOffset || 0); return { a, off }; };
  const P = acc(prim.attributes.POSITION);
  const pos = new Float32Array(P.a.count * 3);
  for (let i = 0; i < pos.length; i++) pos[i] = b.readFloatLE(P.off + i * 4);
  const I = acc(prim.indices);
  const idx = new Uint32Array(I.a.count);
  const sz = I.a.componentType === 5125 ? 4 : 2;
  for (let i = 0; i < idx.length; i++) idx[i] = sz === 4 ? b.readUInt32LE(I.off + i * 4) : b.readUInt16LE(I.off + i * 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

function procedural(style, part = "body") {
  const p = profiles[style][part];
  const pts = p.points, bottom = p.bottom ?? 2;
  const shape = new THREE.Shape();
  const top = pts.slice(0, pts.length - bottom);
  shape.moveTo(top[0][0], top[0][1]);
  shape.splineThru(top.slice(1).map(([x, y]) => new THREE.Vector2(x, y)));
  for (let i = pts.length - bottom; i < pts.length; i++) shape.lineTo(pts[i][0], pts[i][1]);
  shape.closePath();
  const w = p.width, bevel = p.bevel;
  const geo = new THREE.ExtrudeGeometry(shape, { depth: w - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 9, curveSegments: 28 });
  geo.translate(0, 0, -(w - bevel * 2) / 2);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

function probe(geo, f, label, verbose) {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.FrontSide }));
  m.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(); ray.far = 60;
  const zMid = (bb.min.z + bb.max.z) / 2;
  const z = zMid + f * (bb.max.z - zMid);
  const at = [];
  for (let i = 0; i <= 600; i++) {
    const y = bb.min.y + ((bb.max.y - bb.min.y) * i) / 600;
    ray.set(new THREE.Vector3(30, y, z), new THREE.Vector3(-1, 0, 0));
    const h = ray.intersectObject(m, false);
    if (!h.length || !h[0].face) continue;
    at.push({ y, x: h[0].point.x, nx: Math.abs(h[0].face.normal.x), fi: h[0].faceIndex });
  }
  let deck = -1; for (let i = at.length - 1; i >= 0; i--) if (at[i].nx <= 0.26) { deck = i; break; }
  let fl = -1; for (let i = deck; i >= 0; i--) if (at[i].nx >= 0.97) { fl = i; break; }
  const span = deck > 0 && fl >= 0 ? at[deck].y - at[fl].y : -1;
  if (verbose) {
    console.log(`${label} f=${f} z=${z.toFixed(3)} deck y=${at[deck]?.y.toFixed(3)} flank y=${at[fl]?.y.toFixed(3)} span=${(span * 1000).toFixed(0)}mm`);
    const lo = Math.max(0, (fl >= 0 ? fl : deck) - 12);
    const s = at.slice(lo, deck + 3).reverse().map((h) => `${h.y.toFixed(3)}:${h.x.toFixed(3)}:${h.nx.toFixed(2)}`);
    console.log("   " + s.join(" "));
  }
  return { span, at, z };
}

export { THREE, loadGlb, procedural, crownShell, probe, CROWN, profiles };

if (process.argv[1].endsWith("flank.mjs") && process.argv[2] === "run") {
  const styles = process.argv[3] ? process.argv[3].split(",") : Object.keys(CROWN);
  for (const style of styles) {
    const A = loadGlb(style); crownShell(A, CROWN[style]);
    const P = procedural(style); crownShell(P, CROWN[style]);
    const med = (g) => { const s = []; for (let k = 0; k < 10; k++) { const r = probe(g, 0.3 + 0.06 * k, "", false); if (r.span > (g.boundingBox.max.y - g.boundingBox.min.y) / 600 * 3) s.push(r.span); } s.sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
    console.log(`${style.padEnd(7)} edge m  procedural ${(med(P) * 1000).toFixed(0)} mm   authored ${(med(A) * 1000).toFixed(0)} mm`);
  }
}
