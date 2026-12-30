const fs = require("fs");
const buf = fs.readFileSync(process.argv[2]);
const jlen = buf.readUInt32LE(12);
const j = JSON.parse(buf.slice(20, 20 + jlen).toString("utf8"));
const nodes = j.nodes.map((n, i) => ({ i, name: n.name, mesh: n.mesh, t: n.translation, r: n.rotation, s: n.scale, kids: n.children }));
for (const n of nodes) console.log(JSON.stringify(n));
console.log("meshes:", j.meshes.length, "materials:", (j.materials || []).map(m => m.name).join(", "));
j.meshes.forEach((m, mi) => {
  const p = m.primitives[0];
  const acc = j.accessors[p.attributes.POSITION];
  const tris = p.indices !== undefined ? j.accessors[p.indices].count / 3 : j.accessors[p.attributes.POSITION].count / 3;
  console.log("mesh", mi, m.name, "min", acc.min.map(v => v.toFixed(3)).join(","), "max", acc.max.map(v => v.toFixed(3)).join(","), "tris", Math.round(tris), "mat", p.material);
});
