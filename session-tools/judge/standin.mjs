// Judge check: stand-in body edge m, position hash, bbox, index diff. cwd = a repo copy.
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
  const g = by.body;
  g.computeBoundingBox();
  const m = measure(g);
  out[style] = {
    pos: h(g.attributes.position.array), nrm: h(g.attributes.normal.array), idx: Array.from(g.index.array),
    bb: [g.boundingBox.min.toArray(), g.boundingBox.max.toArray()], edge: m.edgeM, spans: m.spans,
    canopy: h(by.canopy.attributes.position.array) + "/" + h(by.canopy.index.array),
    roof: by.roof ? h(by.roof.attributes.position.array) + "/" + h(by.roof.index.array) : null,
  };
  console.log(`${style.padEnd(7)} pos ${out[style].pos} edge ${(m.edgeM * 1000).toFixed(0)} mm  spans ${m.spans.map((s) => (s * 1000).toFixed(0)).join(",")}`);
}
console.log(`import ${tImport.toFixed(0)} ms`);
writeFileSync(process.argv[2], JSON.stringify(out));
