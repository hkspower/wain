import * as M from "./model.mjs";
const E = M.irradiance(); console.log("E/pi road", E.map((v) => v.toFixed(4)));
console.log("reflected-ray elevation (= grazing angle on a flat road), prefiltered dome + lamps (azimuth 0 = on a lamp, 22 = between)");
for (const r of [0.322, 0.46, 0.6, 0.92]) for (const el of [1, 2, 3.4, 5, 8, 12, 20, 26]) {
  const row = [0, 22.5].map((az) => { const a = az * Math.PI / 180, e = el * Math.PI / 180; const N = [0, 1, 0]; let R = [Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)]; const k = r ** 4; R = M.V.norm(R.map((v, i) => v + (N[i] - v) * k)); const p = M.prefilter(R, r); return `${M.luma(p.dome).toFixed(3)}+${M.luma(p.lamps).toFixed(3)}`; });
  const s = M.iblSpec(r, Math.sin(el * Math.PI / 180)); console.log(r, el, row.join("  "), "Fss", s.ss.toFixed(3), "ms", s.ms.toFixed(4));
}
for (const L of [0.01, 0.02, 0.05, 0.1, 0.2, 0.3, 0.5]) console.log("Y", L, "screen at .78 (still lift .69)", M.screen([L * 0.97, L, L * 1.08], 0.78, { lift: (0.65 / 0.78) ** 2 }), " at .65", M.screen([L * 0.97, L, L * 1.08], 0.65), " at .55", M.screen([L * 0.97, L, L * 1.08], 0.55));
