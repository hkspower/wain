// Compare the real createCar body before (repo) and after (scratch patch).
import * as THREE from "three";
import "/home/user/wain/tests/lib/dom-stub.mjs";
const t0 = performance.now();
const NEW = await import(process.env.PATCH + "/src/game/cars.ts");
const tNew = performance.now() - t0;
const t1 = performance.now();
const OLD = await import("/home/user/wain/src/game/cars.ts");
const tOld = performance.now() - t1;
const { edgeM } = await import("./lib.mjs");
const { loftOf } = await import("/home/user/wain/tests/lib/loft.mjs");
console.log(`import cars.ts: patched ${tNew.toFixed(0)} ms, repo ${tOld.toFixed(0)} ms`);
const bodyOf = (M, style) => { const car = M.createCar({ style, body: 0xffffff, accent: 0x222222, kit: "street" }); let b = null; car.traverse((o) => { if (o.isMesh && o.userData.shell === "body") b = o.geometry; }); return b; };
for (const style of ["sedan", "zx", "gtr", "rx7", "hatch", "pony", "pickup", "super", "suv"]) {
  const a = bodyOf(OLD, style), b = bodyOf(NEW, style);
  const pa = a.attributes.position.array, pb = b.attributes.position.array;
  let dpos = 0; for (let i = 0; i < pa.length; i++) dpos = Math.max(dpos, Math.abs(pa[i] - pb[i]));
  const ia = a.index.array, ib = b.index.array; let dIdx = 0; for (let i = 0; i < ia.length; i++) if (ia[i] !== ib[i]) dIdx++;
  const lid = a.groups.find((g) => g.materialIndex === 0);
  a.computeBoundingBox(); b.computeBoundingBox();
  const loft = await loftOf(style);
  const fa = OLD.crownFor ? (await import("/home/user/wain/src/game/models.ts")).shellFit(loft.body, a) : null;
  const fb = (await import(process.env.PATCH + "/src/game/models.ts")).shellFit(loft.body.clone(), b);
  console.log(`${style.padEnd(7)} positions max Δ ${dpos}  index entries changed ${dIdx}/${ia.length} (lid ${lid.count})  bbox same ${a.boundingBox.equals(b.boundingBox)}  ` +
    `edge m ${(edgeM(a) * 1000).toFixed(0)} -> ${(edgeM(b) * 1000).toFixed(0)} mm (loft ${(edgeM(loft.body) * 1000).toFixed(0)})  shellFit box ${(fa.box*1000).toFixed(1)}/${(fb.box*1000).toFixed(1)} skin ${(fa.skin*1000).toFixed(1)}/${(fb.skin*1000).toFixed(1)} ok ${fa.ok}/${fb.ok}`);
}
