// Fast cross-section: intersect triangles with plane z=const, then for each y take the outermost +x hit.
import { THREE, loadGlb, procedural, crownShell, CROWN } from "./flank.mjs";

export function sections(geo, z) {
  const pos = geo.attributes.position, idx = geo.index;
  const tri = idx ? idx.count / 3 : pos.count / 3;
  const segs = [];
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const nrm = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (let t = 0; t < tri; t++) {
    const ii = [0, 1, 2].map((k) => (idx ? idx.getX(t * 3 + k) : t * 3 + k));
    for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pos, ii[k]);
    const s = v.map((p) => p.z - z);
    if ((s[0] > 0 && s[1] > 0 && s[2] > 0) || (s[0] < 0 && s[1] < 0 && s[2] < 0)) continue;
    const pts = [];
    for (let k = 0; k < 3; k++) {
      const a = v[k], b = v[(k + 1) % 3], sa = s[k], sb = s[(k + 1) % 3];
      if ((sa <= 0 && sb > 0) || (sa > 0 && sb <= 0)) { const u = sa / (sa - sb); pts.push([a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u]); }
    }
    if (pts.length < 2) continue;
    nrm.crossVectors(e1.subVectors(v[1], v[0]), e2.subVectors(v[2], v[0]));
    const L = nrm.length(); if (!(L > 1e-14)) continue;
    segs.push({ p: pts[0], q: pts[1], nx: Math.abs(nrm.x / L), t, ii });
  }
  return segs;
}

export function sample(segs, ymin, ymax, n = 600) {
  const at = [];
  for (let i = 0; i <= n; i++) {
    const y = ymin + ((ymax - ymin) * i) / n;
    let best = null;
    for (const s of segs) {
      const [x0, y0] = s.p, [x1, y1] = s.q;
      if ((y0 - y) * (y1 - y) > 0 || y0 === y1) continue;
      const u = (y - y0) / (y1 - y0); const x = x0 + (x1 - x0) * u;
      if (!best || x > best.x) best = { y, x, nx: s.nx, s };
    }
    if (best) at.push(best);
  }
  return at;
}

export function edge(geo, f) {
  geo.computeBoundingBox();
  const bb = geo.boundingBox;
  const zMid = (bb.min.z + bb.max.z) / 2;
  const z = zMid + f * (bb.max.z - zMid);
  const at = sample(sections(geo, z), bb.min.y, bb.max.y);
  let deck = -1; for (let i = at.length - 1; i >= 0; i--) if (at[i].nx <= 0.26) { deck = i; break; }
  let fl = -1; for (let i = deck; i >= 0; i--) if (at[i].nx >= 0.97) { fl = i; break; }
  const span = deck > 0 && fl >= 0 ? at[deck].y - at[fl].y : -1;
  return { span, at, deck, fl, z, step: (bb.max.y - bb.min.y) / 600 };
}

export function median(geo) {
  const s = [];
  for (let k = 0; k < 10; k++) { const r = edge(geo, 0.3 + 0.06 * k); if (r.span > r.step * 3) s.push(r.span); }
  s.sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
}

if (process.argv[2] === "run") {
  const styles = process.argv[3] ? process.argv[3].split(",") : Object.keys(CROWN);
  for (const style of styles) {
    const A = loadGlb(style); crownShell(A, CROWN[style]);
    const P = procedural(style); crownShell(P, CROWN[style]);
    console.log(`${style.padEnd(7)} procedural ${(median(P) * 1000).toFixed(0).padStart(4)} mm   authored ${(median(A) * 1000).toFixed(0).padStart(3)} mm`);
  }
}
