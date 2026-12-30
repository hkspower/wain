// Hash every shell's crowned positions and index, plus caredges' edge m for
// the body (stand-in and loft), plus the cap metric. cwd = a mirror.
import * as THREE from "three";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const root = process.cwd();
await import(pathToFileURL(`${root}/tests/lib/dom-stub.mjs`).href);
const t0 = performance.now();
const { createCar } = await import(pathToFileURL(`${root}/src/game/cars.ts`).href);
const tImport = performance.now() - t0;
const { loftOf } = await import(pathToFileURL(`${root}/tests/lib/loft.mjs`).href);
const { shellFit } = await import(pathToFileURL(`${root}/src/game/models.ts`).href);
const { measure } = await import("/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/standin_p/model.mjs");

const STYLES = ["sedan", "zx", "gtr", "rx7", "hatch", "pony", "pickup", "super", "suv"];
const h = (a) => createHash("sha1").update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest("hex").slice(0, 12);
const out = { tImport };
for (const style of STYLES) {
  const car = createCar({ style, body: 0xffffff, kit: "street" });
  const by = {};
  car.traverse((o) => { if (o.isMesh && o.userData.shell) by[o.userData.shell] = o.geometry; });
  const loft = await loftOf(style);
  const row = {};
  for (const slot of ["body", "canopy", "roof"]) {
    const g = by[slot];
    if (!g) continue;
    g.computeBoundingBox();
    row[slot] = { pos: h(g.attributes.position.array), idx: g.index ? h(g.index.array) : null, bb: [g.boundingBox.min.toArray(), g.boundingBox.max.toArray()], fitFlag: g.userData.flankFit ?? null };
    if (loft?.[slot]) { const f = shellFit(loft[slot], g); row[slot].fit = { ok: f.ok, reason: f.reason ?? null, box: f.box ?? f.boxDrift ?? null, skin: f.skin ?? f.surface ?? null }; }
  }
  row.edgeStandin = measure(by.body).edgeM;
  row.edgeLoft = loft?.body ? measure(loft.body).edgeM : null;
  out[style] = row;
  console.log(`${style.padEnd(7)} body pos ${row.body.pos} idx ${row.body.idx} fit ${JSON.stringify(row.body.fit)}  edge m stand-in ${(row.edgeStandin * 1000).toFixed(0)} loft ${(row.edgeLoft * 1000).toFixed(0)}  canopy ${row.canopy?.pos}/${row.canopy?.idx} roof ${row.roof?.pos}/${row.roof?.idx}`);
}
console.log(`import cars.ts: ${tImport.toFixed(0)} ms`);
writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
