// What the meter reads: invert the two chase stills (same place, dry and wet) back to scene light and take the log mean, as DownsampleShader does.
import { createRequire } from "node:module"; import * as M from "./model.mjs";
const sharp = createRequire("/home/user/wain/package.json")("sharp");
const inv = new Float64Array(256).fill(NaN); for (let l = -13; l < 3; l += 0.002) { const Y = 2 ** l, s = M.screen([Y, Y, Y], 0.55); if (Number.isNaN(inv[s])) inv[s] = Y; } if (Number.isNaN(inv[0])) inv[0] = 0.0002; for (let i = 1; i < 256; i++) if (Number.isNaN(inv[i])) inv[i] = inv[i - 1];
for (const f of ["coast", "rain"]) {
  const { data, info } = await sharp(`press/shots/${f}.png`).removeAlpha().raw().toBuffer({ resolveWithObject: true }); let s = 0, n = 0;
  for (let y = 0; y < info.height; y += 3) for (let x = 0; x < info.width; x += 3) { if ((x < 295 && (y < 180 || y > 590)) || (x > 1450 && (y < 125 || y > 610))) continue; const o = (y * info.width + x) * 3; s += Math.log2(Math.max(2e-4, inv[Math.round(0.2126 * data[o] + 0.7152 * data[o + 1] + 0.0722 * data[o + 2])])); n++; }
  const lum = 2 ** (s / n); console.log(f, "log-mean scene luminance", lum.toFixed(4), "meter asks for", (0.017 / lum).toFixed(3), "-> clamped", Math.min(1.25, Math.max(0.65, 0.017 / lum)));
}
console.log("floor binds above luminance", (0.017 / 0.65).toFixed(4));
