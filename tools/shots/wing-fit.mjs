// Where the game stands each rear wing on a car, as numbers, for tools that build the same wing finer.
//
//   node --experimental-strip-types tools/shots/wing-fit.mjs whole-r35 [out.json]
//
// render_extra_wings.py --car ... --fit out.json puts the picture's wing on those same feet.
import { readFileSync, writeFileSync } from "node:fs";
import { Skin, findSeat, fitWing, surfaceKind, isWingNode, LEFT_BEHIND } from "../../src/game/wingfit.ts";

const SIZE = { 5120: ["getInt8", 1, 127], 5121: ["getUint8", 1, 255], 5122: ["getInt16", 2, 32767], 5123: ["getUint16", 2, 65535], 5125: ["getUint32", 4, 1], 5126: ["getFloat32", 4, 1] };
const WIDE = { SCALAR: 1, VEC2: 2, VEC3: 3 };
function open(path) {
  const b = readFileSync(path), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n));
  const view = new DataView(b.buffer, b.byteOffset), bin = 28 + n;
  return { j, read: (i) => {
    const a = j.accessors[i], v = j.bufferViews[a.bufferView], [get, bytes, top] = SIZE[a.componentType], w = WIDE[a.type];
    const step = v.byteStride ?? bytes * w, from = bin + (v.byteOffset ?? 0) + (a.byteOffset ?? 0), out = new Float32Array(a.count * w);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < w; c++) out[k * w + c] = view[get](from + k * step + c * bytes, true) / (a.normalized ? top : 1);
    return out;
  } };
}

/** A finished model's bodywork, without its wheels and its own wing. */
export function carSkin(name) {
  const { j, read } = open(`public/models/${name}.glb`), tri = [], kind = [], neck = LEFT_BEHIND[name];
  const walk = (i, at, by) => {
    const d = j.nodes[i];
    if (isWingNode(d.name ?? "") || (d.name ?? "").startsWith("wheel")) return;
    const T = (d.translation ?? [0, 0, 0]).map((v, k) => v * by[k] + at[k]), S = (d.scale ?? [1, 1, 1]).map((v, k) => v * by[k]);
    for (const p of d.mesh === undefined ? [] : j.meshes[d.mesh].primitives) {
      const P = read(p.attributes.POSITION), I = read(p.indices), m = j.materials[p.material] ?? {};
      for (let q = 0; q < I.length; q += 3) {
        const v = [0, 1, 2].flatMap((e) => [0, 1, 2].map((c) => P[I[q + e] * 3 + c] * S[c] + T[c]));
        if (neck && m.name === "carbon" && [0, 3, 6].every((e) => Math.abs(Math.abs(v[e]) - neck[0]) < neck[1] && v[e + 1] > neck[2] && v[e + 2] < neck[3])) continue;
        tri.push(...v);
        kind.push(surfaceKind(m.name ?? "", m.doubleSided || (v[5] - v[2]) * (v[6] - v[0]) - (v[3] - v[0]) * (v[8] - v[2]) > 0));
      }
    }
    for (const c of d.children ?? []) walk(c, T, S);
  };
  for (const r of j.scenes[0].nodes) walk(r, [0, 0, 0], [1, 1, 1]);
  return new Skin(new Float32Array(tri), new Uint8Array(kind));
}

/** The eight, as the game reads them. */
export function wingModels() {
  const { j, read } = open("public/models/wings.glb");
  return j.nodes[0].children.map((i) => j.nodes[i]).filter((d) => d.extras).map((d) => ({
    ...d.extras, name: d.name,
    parts: d.children.flatMap((c) => j.meshes[j.nodes[c].mesh].primitives.map((p) => ({
      role: j.nodes[c].extras.role, material: j.materials[p.material].name,
      position: read(p.attributes.POSITION), normal: read(p.attributes.NORMAL), uv: read(p.attributes.TEXCOORD_0), index: read(p.indices),
    }))),
  }));
}

if (process.argv[1]?.endsWith("wing-fit.mjs")) {
  const [car = "whole-r35", out] = process.argv.slice(2);
  const skin = carSkin(car), seat = findSeat(skin);
  const fits = Object.fromEntries(wingModels().map((m) => { const f = fitWing(m, skin, seat); return [m.name, f && { place: f.place, ...f.how }]; }));
  const text = JSON.stringify({ car, tail: skin.tail, fits }, null, 1);
  if (out) writeFileSync(out, text);
  else console.log(text);
}
