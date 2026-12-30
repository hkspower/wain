// Hash all 27 procedural shells (pos, normal, index) + edge m. cwd = repo root.
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const root = process.cwd();
await import(pathToFileURL(`${root}/tests/lib/dom-stub.mjs`).href);
const t0 = performance.now();
const { createCar } = await import(pathToFileURL(`${root}/src/game/cars.ts`).href);
const tImport = performance.now() - t0;
const { measure } = await import("/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/standin_p/model.mjs");
const STYLES = ["sedan", "zx", "gtr", "rx7", "hatch", "pony", "pickup", "super", "suv"];
const h = (a) => createHash("sha1").update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest("hex").slice(0, 12);
const out = { tImport };
for (const style of STYLES) {
  const car = createCar({ style, body: 0xffffff, kit: "street" });
  const by = {};
  car.traverse((o) => { if (o.isMesh && o.userData.shell) by[o.userData.shell] = o.geometry; });
  const rec = {};
  for (const k of ["body", "canopy", "roof"]) {
    const g = by[k]; if (!g) continue;
    g.computeBoundingBox();
    rec[k] = { pos: h(g.attributes.position.array), nrm: h(g.attributes.normal.array), idx: h(g.index.array),
      bb: [g.boundingBox.min.toArray(), g.boundingBox.max.toArray()].flat().map((v) => +v.toFixed(7)).join(","), fit: g.userData.flankFit };
  }
  const m = measure(by.body);
  rec.edge = Math.round(m.edgeM * 1000);
  out[style] = rec;
  console.log(`${style.padEnd(7)} edge ${String(rec.edge).padStart(4)} mm  body pos ${rec.body.pos} idx ${rec.body.idx} nrm ${rec.body.nrm} fit ${rec.body.fit}  canopy ${rec.canopy.pos}/${rec.canopy.idx}  roof ${rec.roof ? rec.roof.pos + "/" + rec.roof.idx : "-"}`);
}
console.log(`import ${tImport.toFixed(0)} ms`);
writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
