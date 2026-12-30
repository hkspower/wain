import { PAINTS, GLOWS, COVERS, deltaE } from "/home/user/wain/src/game/paints.ts";
import { PARTS } from "/home/user/wain/src/game/mods.ts";
const NEW = [
  { id: "paint-oud", hex: 0x382e05, family: "warm", name: "Oud Dark", ar: "عود داكن", price: 200 },
  { id: "paint-coral", hex: 0xf75745, family: "loud", name: "Sunset Coral", ar: "مرجاني غروب", price: 300 },
  { id: "paint-orchid", hex: 0xab2b85, family: "loud", name: "Orchid", ar: "أوركيد", price: 300 },
  { id: "paint-antique", hex: 0xae7e0f, family: "warm", name: "Antique Gold", ar: "ذهبي عتيق", price: 250 },
  { id: "paint-lagoon", hex: 0x04616c, family: "cool", name: "Lagoon Teal", ar: "تيل اللاغون", price: 250 },
  { id: "paint-datepalm", hex: 0x243b02, family: "cool", name: "Date Palm", ar: "أخضر النخيل", price: 200 },
  { id: "paint-terracotta", hex: 0xb16a59, family: "warm", name: "Terracotta", ar: "طيني محروق", price: 200 },
  { id: "paint-coffee", hex: 0x533f37, family: "warm", name: "Coffee", ar: "قهوة", price: 200 },
];
const allPaintHex = [...PAINTS.map((p) => p.hex), ...NEW.map((p) => p.hex)];
let worstPaint = { d: 1e9 };
for (let i = 0; i < allPaintHex.length; i++) for (let j = i + 1; j < allPaintHex.length; j++) {
  const d = deltaE(allPaintHex[i], allPaintHex[j]); if (d < worstPaint.d) worstPaint = { d, i, j };
}
console.log("paints after adding 8: closest pair dE", worstPaint.d.toFixed(2), "(need >= 12)");
for (const n of NEW) { const d = Math.min(...PAINTS.map((p) => deltaE(p.hex, n.hex))); console.log(n.id, "nearest existing dE", d.toFixed(1)); }
// HSL helpers
const toHsl = (hex) => { const r = ((hex >> 16) & 255) / 255, g = ((hex >> 8) & 255) / 255, b = (hex & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; let h = 0, s = 0;
  if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h /= 6; }
  return [h, s, l]; };
const fromHsl = (h, s, l) => { const f = (p, q, t) => { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1/6) return p + (q - p) * 6 * t; if (t < 1/2) return q; if (t < 2/3) return p + (q - p) * (2/3 - t) * 6; return p; };
  let r, g, b; if (s === 0) r = g = b = l; else { const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q; r = f(p, q, h + 1/3); g = f(p, q, h); b = f(p, q, h - 1/3); }
  const c = (x) => Math.round(x * 255); return (c(r) << 16) | (c(g) << 8) | c(b); };
const hex6 = (x) => "0x" + x.toString(16).padStart(6, "0");
const allPaints = [...PAINTS.map((p) => ({ id: p.id, hex: p.hex })), ...NEW.map((p) => ({ id: p.id, hex: p.hex, name: p.name, ar: p.ar }))];
const names = Object.fromEntries(PARTS.filter((p) => p.cat === "paint").map((p) => [p.id, [p.name, p.ar]]));
for (const n of NEW) names[n.id] = [n.name, n.ar];
// Glow candidates: neon of each paint's hue, or a cool light for the neutrals.
const glowAcc = GLOWS.map((g) => ({ id: g.id, hex: g.hex, existing: true }));
const glowNew = [];
for (const p of allPaints) {
  const [h, s, l] = toHsl(p.hex);
  const gh = s >= 0.18 ? fromHsl(h, 1, 0.6) : fromHsl(h, 0.25, 0.86);
  if (Math.min(...glowAcc.map((g) => deltaE(g.hex, gh))) < 9) continue;
  const id = "glow-" + p.id.replace(/^paint-/, "");
  glowAcc.push({ id, hex: gh }); glowNew.push({ id, hex: gh, from: p.id, neutral: s < 0.18, dark: l < 0.25 });
}
const coverAcc = COVERS.map((c) => ({ id: c.id, hex: c.hex }));
const coverNew = [];
for (const p of allPaints) {
  const [h, s, l] = toHsl(p.hex);
  const ch = s >= 0.18 ? fromHsl(h, s, Math.max(0.12, l * 0.55)) : fromHsl(h, s, Math.max(0.1, l * 0.6));
  if (Math.min(...coverAcc.map((c) => deltaE(c.hex, ch))) < 12) continue;
  const id = "cover-" + p.id.replace(/^paint-/, "");
  coverAcc.push({ id, hex: ch }); coverNew.push({ id, hex: ch, from: p.id, neutral: s < 0.18, dark: l < 0.25 });
}
console.log("new glows", glowNew.length, "-> total", glowAcc.length, "| new covers", coverNew.length, "-> total", coverAcc.length);
console.log("glow closest pair", Math.min(...glowAcc.flatMap((a, i) => glowAcc.slice(i + 1).map((b) => deltaE(a.hex, b.hex)))).toFixed(1));
console.log("cover closest pair", Math.min(...coverAcc.flatMap((a, i) => coverAcc.slice(i + 1).map((b) => deltaE(a.hex, b.hex)))).toFixed(1));
const { writeFileSync } = await import("node:fs");
writeFileSync(process.argv[2], JSON.stringify({ NEW, glowNew, coverNew, names }, null, 1));
console.log("wrote", process.argv[2]);
