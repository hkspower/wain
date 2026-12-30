import { PAINTS, deltaE } from "/home/user/wain/src/game/paints.ts";
const existing = PAINTS.filter((p) => !["paint-amber","paint-cobalt","paint-charcoal","paint-crimson","paint-jade","paint-pearl"].includes(p.id)).map((p) => p.hex);
// Best hex for a target hue region: maximise the minimum distance to existing paints.
function best(seeds: number[]): { hex: number; d: number } {
  let top = { hex: 0, d: -1 };
  for (let r = 0; r < 256; r += 8) for (let g = 0; g < 256; g += 8) for (let b = 0; b < 256; b += 8) {
    const hex = (r << 16) | (g << 8) | b;
    if (seeds.length && !seeds.some((s) => s === hex)) { /* search whole gamut */ }
    let m = Infinity;
    for (const e of existing) { const d = deltaE(hex, e); if (d < m) m = d; if (m <= top.d) break; }
    if (m > top.d) top = { hex, d: m };
  }
  return top;
}
const want = ["amber", "cobalt", "charcoal", "crimson", "jade", "pearl"];
// Add each pick to the existing set so the next pick avoids it too.
const picked: number[] = [];
for (const w of want) {
  const b = best([]);
  const hex = b.hex.toString(16).padStart(6, "0");
  console.log(w, "#" + hex, "min dE", b.d.toFixed(1));
  existing.push(b.hex); picked.push(b.hex);
}
