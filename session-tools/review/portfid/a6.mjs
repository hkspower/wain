import * as THREE from "three";
import "./tests/lib/dom-stub.mjs";
const cars = await import("./src/game/cars.ts");
const { crownShell } = cars;
const recs = globalThis.__flank.filter((r) => r.flank === "crown");
const STY = ["sedan", "super", "pickup", "suv", "zx", "pony", "gtr", "rx7", "hatch"];
const probe = { 8: [[0.850, 1.543], [0.853, 1.527]], 2: [[0.910, -1.869]], 0: [[0.783, 1.615]] };
for (const [kk, pts] of Object.entries(probe)) {
  const k = +kk; const r = recs[k];
  const raw = r.raw.attributes.position;
  for (const g of [["ear", crownShell(r.raw.clone(), r.crown)], ["fit", r.final]]) {
    const [name, geo] = g;
    const P = geo.attributes.position, idx = geo.index;
    for (const [py, pz] of pts) {
      // find raw vertex on right cap at (py,pz)
      let capx = 0; for (let i = 0; i < raw.count; i++) capx = Math.max(capx, Math.abs(raw.getX(i)));
      let vi = -1, best = 1e9;
      for (let i = 0; i < raw.count; i++) if (raw.getX(i) > capx - 1e-5) { const d = Math.hypot(raw.getY(i) - py, raw.getZ(i) - pz); if (d < best) { best = d; vi = i; } }
      const key = (i) => `${Math.round(P.getX(i)/1e-4)},${Math.round(P.getY(i)/1e-4)},${Math.round(P.getZ(i)/1e-4)}`;
      const kv = key(vi);
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
      const lines = []; const sum = new THREE.Vector3();
      for (let t = 0; t < idx.count / 3; t++) {
        const v = [0,1,2].map((q) => idx.getX(3*t+q));
        if (!v.some((i) => key(i) === kv)) continue;
        a.fromBufferAttribute(P, v[0]); b.fromBufferAttribute(P, v[1]); c.fromBufferAttribute(P, v[2]);
        const fn = new THREE.Vector3().crossVectors(new THREE.Vector3().subVectors(c, b), new THREE.Vector3().subVectors(a, b));
        sum.add(fn);
        const isCap = v.every((i) => raw.getX(i) > capx - 1e-5);
        const longest = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
        if (isCap) lines.push(`cap area ${(fn.length()/2*1e4).toFixed(2)}cm2 long ${longest.toFixed(3)} n ${fn.clone().normalize().toArray().map((x)=>x.toFixed(2)).join(",")}`);
        else lines.push(`wall area ${(fn.length()/2*1e4).toFixed(3)}cm2 n ${fn.clone().normalize().toArray().map((x)=>x.toFixed(2)).join(",")}`);
      }
      console.log(`${STY[k]} ${name} v@(${py},${pz}) sum n ${sum.clone().normalize().toArray().map((x)=>x.toFixed(2)).join(",")}`);
      for (const l of lines.filter((l)=>l.startsWith("cap"))) console.log("   ", l);
      const walls = lines.filter((l)=>l.startsWith("wall"));
      console.log(`    walls: ${walls.length}`, walls.slice(0,4).join(" ; "));
    }
  }
}
