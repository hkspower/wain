// The street props as separate files, with a data file that describes them.
//
//   npm run dev
//   node tools/shots/street-assets.mjs --out /tmp/street-assets
//
// Runs the seven exporters (lamp, palm, road, signs, bridges, building,
// towers) into a work folder, then gathers every GLB they wrote into
// <out>/glb/<id>.glb and writes <out>/street-assets.json: one record per
// file with what the game calls it, the exporter it came from, its size
// in metres, triangle and material counts, the meshes in it and a SHA-1,
// all read from the GLB itself. The building and the towers are exported at
// true size (--scale 1), not as the 1:10 scale models the render tools use.
//
// A prop that a file holds more than one of (the signs file has two
// groups) lists them under "groups". Nothing here is invented: if the
// exporter did not write it, it is not in the list.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const OUT = arg("out", "press/street-assets");
const WORK = join(OUT, "_work");
// Exported at true size where the exporter takes a scale.
const EXPORTERS = [
  ["lamp", "street-lamp", []],
  ["palm", "palms", []],
  ["road", "road", []],
  ["signs", "street-signs", []],
  ["bridges", "bridges", []],
  ["building", "city-building", ["--scale", "1"]],
  ["towers", "kuwait-towers", ["--scale", "1"]],
];

rmSync(WORK, { recursive: true, force: true });
mkdirSync(join(OUT, "glb"), { recursive: true });
for (const [name, , extra] of EXPORTERS) {
  const r = spawnSync("node", [`tools/shots/export-${name}.mjs`, "--out", join(WORK, name), ...extra], { stdio: "inherit" });
  if (r.status !== 0) { console.error(`export-${name} failed (${r.status})`); process.exit(1); }
}

/** The JSON chunk of a GLB. */
const readGlb = (file) => {
  const b = readFileSync(file);
  if (b.readUInt32LE(0) !== 0x46546c67) throw new Error(`${file} is not a GLB`);
  const len = b.readUInt32LE(12);
  return JSON.parse(b.subarray(20, 20 + len).toString("utf8"));
};

/** World bounds of a glTF scene: every mesh's POSITION accessor box carried through its node chain. */
const bounds = (g) => {
  const mul = (a, b) => {
    const o = new Array(16).fill(0);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return o;
  };
  const local = (n) => {
    if (n.matrix) return n.matrix;
    const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
    const [sx, sy, sz] = n.scale ?? [1, 1, 1];
    const [tx, ty, tz] = n.translation ?? [0, 0, 0];
    return [
      (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
      2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
      2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
      tx, ty, tz, 1,
    ];
  };
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const visit = (i, parent) => {
    const n = g.nodes[i];
    const m = mul(parent, local(n));
    if (n.mesh !== undefined) {
      for (const p of g.meshes[n.mesh].primitives) {
        const a = g.accessors[p.attributes.POSITION];
        if (!a.min || !a.max) continue;
        for (let k = 0; k < 8; k++) {
          const c = [k & 1 ? a.max[0] : a.min[0], k & 2 ? a.max[1] : a.min[1], k & 4 ? a.max[2] : a.min[2]];
          for (let d = 0; d < 3; d++) {
            const v = m[0 + d] * c[0] + m[4 + d] * c[1] + m[8 + d] * c[2] + m[12 + d];
            if (v < lo[d]) lo[d] = v;
            if (v > hi[d]) hi[d] = v;
          }
        }
      }
    }
    for (const c of n.children ?? []) visit(c, m);
  };
  const ident = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const root of g.scenes[g.scene ?? 0].nodes) visit(root, ident);
  return { min: lo, max: hi, size: hi.map((v, i) => +(v - lo[i]).toFixed(3)) };
};

const tris = (g, meshIdx) => {
  let t = 0;
  for (const p of g.meshes[meshIdx].primitives) {
    const a = p.indices !== undefined ? g.accessors[p.indices] : g.accessors[p.attributes.POSITION];
    t += Math.floor(a.count / 3);
  }
  return t;
};

const records = [];
for (const [name, family] of EXPORTERS) {
  const dir = join(WORK, name, "glb");
  if (!existsSync(dir)) continue;
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".glb")).sort()) {
    const id = f.replace(/\.glb$/, "");
    const dest = join(OUT, "glb", f);
    copyFileSync(join(dir, f), dest);
    const g = readGlb(dest);
    const bb = bounds(g);
    // triangles per top-level group, when a file holds more than one prop
    const roots = g.scenes[g.scene ?? 0].nodes;
    const groups = roots.length > 1
      ? roots.map((i) => {
          const sub = { ...g, scenes: [{ nodes: [i] }], scene: 0 };
          let t = 0;
          const walk = (k) => { const n = g.nodes[k]; if (n.mesh !== undefined) t += tris(g, n.mesh); (n.children ?? []).forEach(walk); };
          walk(i);
          return { name: g.nodes[i].name ?? `node-${i}`, triangles: t, size_m: bounds(sub).size };
        })
      : undefined;
    let triangles = 0;
    for (const n of g.nodes) if (n.mesh !== undefined) triangles += tris(g, n.mesh);
    records.push({
      id,
      family,
      exporter: `tools/shots/export-${name}.mjs`,
      file: `glb/${f}`,
      bytes: statSync(dest).size,
      sha1: createHash("sha1").update(readFileSync(dest)).digest("hex"),
      size_m: bb.size,
      triangles,
      meshes: g.meshes.length,
      materials: (g.materials ?? []).map((m) => m.name ?? "(unnamed)"),
      images: (g.images ?? []).length,
      ...(groups ? { groups } : {}),
    });
  }
}
rmSync(WORK, { recursive: true, force: true });

const doc = {
  note: "Street props exported from the running game. size_m is width x height x depth in metres in glTF axes (Y up). Building and towers are true size.",
  count: records.length,
  totals: { triangles: records.reduce((s, r) => s + r.triangles, 0), bytes: records.reduce((s, r) => s + r.bytes, 0) },
  assets: records,
};
writeFileSync(join(OUT, "street-assets.json"), JSON.stringify(doc, null, 2) + "\n");
for (const r of records) console.log(`${r.id.padEnd(22)} ${String(r.triangles).padStart(6)} tris  ${r.size_m.join(" x ")} m  ${(r.bytes / 1024).toFixed(0)} KB`);
console.log(`\n${records.length} assets, ${doc.totals.triangles} triangles, ${(doc.totals.bytes / 1048576).toFixed(2)} MB -> ${OUT}`);
