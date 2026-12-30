// Dump every mesh of every car variant (world-space bbox) so two builds can
// be diffed. Run with cwd = a mirror of the repo.
import * as THREE from "three";
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const root = process.cwd();
await import(pathToFileURL(`${root}/tests/lib/dom-stub.mjs`).href);
const { createCar } = await import(pathToFileURL(`${root}/src/game/cars.ts`).href);
const { DEFAULT_LOGO } = await import(pathToFileURL(`${root}/src/game/teams.ts`).href);
const { loftOf, wearLoft } = await import(pathToFileURL(`${root}/tests/lib/loft.mjs`).href);

const STYLES = ["sedan", "zx", "gtr", "rx7", "hatch", "pony", "pickup", "super", "suv"];
const VARIANTS = {
  street: { body: 0xffffff, accent: 0x222222, kit: "street" },
  dressed: { body: 0x3366cc, accent: 0x007a3d, kit: "attack", raceKit: true, stickers: true, stickerNumber: 7, fullStripe: true, stripes: "twin", carbon: "panels", crew: { name: "Night", tag: "NR", logo: DEFAULT_LOGO }, spoiler: true, name: "Test" },
  demon: { body: 0x0b0a0d, accent: 0x007a3d, kit: "attack", raceKit: true, livery: "demon" },
  police: { body: 0xffffff, accent: 0x111111, livery: "police", simple: true },
  traffic: { body: 0x777777, simple: true },
};
const out = {};
const t0 = performance.now();
for (const style of STYLES) {
  for (const [vn, v] of Object.entries(VARIANTS)) {
    for (const worn of [false, true]) {
      if (worn && v.simple) continue;
      let car;
      try { car = createCar({ ...v, style }); } catch (e) { out[`${style}/${vn}`] = { error: String(e) }; continue; }
      if (worn) await wearLoft(car, style);
      car.updateMatrixWorld(true);
      const rec = {};
      const seen = new Map();
      car.traverse((o) => {
        if (!o.isMesh && !o.isLine && !o.isPoints) return;
        let p = o, path = [];
        while (p && p !== car) { path.unshift(p.name || p.type); p = p.parent; }
        const mat = Array.isArray(o.material) ? o.material[0] : o.material;
        let k = `${path.join("/")}|${o.geometry?.type}|${o.geometry?.attributes?.position?.count}|${mat?.type}:${mat?.color?.getHexString?.() ?? ""}:${mat?.map ? "map" : ""}`;
        const c = (seen.get(k) ?? 0) + 1; seen.set(k, c); k = `${k}#${c}`;
        if (o.userData.shell) { rec[k] = { shell: o.userData.shell }; return; }
        const bb = new THREE.Box3().setFromObject(o);
        rec[k] = { min: bb.min.toArray(), max: bb.max.toArray() };
      });
      out[`${style}/${vn}/${worn ? "loft" : "standin"}`] = rec;
    }
  }
}
writeFileSync(process.argv[2], JSON.stringify(out));
console.log(`wrote ${Object.keys(out).length} cars in ${(performance.now() - t0).toFixed(0)} ms`);
