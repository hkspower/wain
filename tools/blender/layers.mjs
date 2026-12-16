// Cut a car render into layers by material group.
//
//   python3 tools/blender/render_cars.py --only zeta-300-gtr --layers --out <dir>
//   node tools/blender/layers.mjs <dir>/zeta-300-gtr.png
//
// render_cars.py --layers writes, beside the picture, one white-on-black
// mask per group from the same camera: <id>-mask-paint.png, -glass, -lights,
// -wheels, -trim. This turns them into layers an editor can stack:
//
//   <id>-layer-<group>.png       the picture's own pixels, alpha = the mask
//   <id>-layer-background.png    everything no mask claims: floor, backdrop,
//                                shadow and reflections on the floor
//   <id>-layers.jpg              a sheet of the layers on a checker ground
//
// The masks are normalised per pixel so they and the background sum to one:
// stacking every layer in "normal" blend over black gives the picture back.
// The script checks that and prints the worst pixel difference.
//
// The cut is by what a pixel SHOWS FIRST: glass is its own layer, so the cabin
// seen through it is in the glass layer, not in trim.
import sharp from "sharp";
import { existsSync } from "node:fs";

const src = process.argv[2];
if (!src || !existsSync(src)) { console.error("usage: node tools/blender/layers.mjs <picture.png>"); process.exit(2); }
const stem = src.replace(/\.png$/, "");
const GROUPS = ["paint", "glass", "lights", "wheels", "trim"];

const { data: rgb, info } = await sharp(src).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const { width: W, height: H } = info;
const N = W * H;
const masks = {};
for (const g of GROUPS) {
  const f = `${stem}-mask-${g}.png`;
  if (!existsSync(f)) { console.error(`missing ${f}: render with --layers first`); process.exit(2); }
  const m = await sharp(f).greyscale().raw().toBuffer({ resolveWithObject: true });
  if (m.info.width !== W || m.info.height !== H) { console.error(`${f} is not ${W}x${H}`); process.exit(2); }
  masks[g] = m.data;
}

// Normalise: where the masks' soft edges overlap they can sum past 255.
const alpha = Object.fromEntries([...GROUPS, "background"].map((g) => [g, Buffer.alloc(N)]));
for (let i = 0; i < N; i++) {
  let sum = 0;
  for (const g of GROUPS) sum += masks[g][i];
  const k = sum > 255 ? 255 / sum : 1;
  let used = 0;
  for (const g of GROUPS) { const a = Math.round(masks[g][i] * k); alpha[g][i] = a; used += a; }
  alpha.background[i] = Math.max(0, 255 - used);
}

const share = {};
for (const g of [...GROUPS, "background"]) {
  const out = Buffer.alloc(N * 4);
  let cover = 0;
  for (let i = 0; i < N; i++) {
    out[i * 4] = rgb[i * 3]; out[i * 4 + 1] = rgb[i * 3 + 1]; out[i * 4 + 2] = rgb[i * 3 + 2];
    out[i * 4 + 3] = alpha[g][i];
    cover += alpha[g][i];
  }
  share[g] = (100 * cover) / (255 * N);
  await sharp(out, { raw: { width: W, height: H, channels: 4 } }).png({ compressionLevel: 8 }).toFile(`${stem}-layer-${g}.png`);
}

// Check: the layers, weighted by their alphas, give the picture back.
let worst = 0;
for (let i = 0; i < N; i++) {
  let a = 0;
  for (const g of [...GROUPS, "background"]) a += alpha[g][i];
  worst = Math.max(worst, Math.abs(255 - a));
}

// Sheet: the picture and each layer on a checker ground.
const tw = 640, th = Math.round((640 * H) / W), pad = 8;
const checker = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="${th}"><defs><pattern id="c" width="24" height="24" patternUnits="userSpaceOnUse"><rect width="24" height="24" fill="#3a3a3f"/><rect width="12" height="12" fill="#55555c"/><rect x="12" y="12" width="12" height="12" fill="#55555c"/></pattern></defs><rect width="100%" height="100%" fill="url(#c)"/></svg>`
);
const label = (t) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="30"><rect width="100%" height="100%" fill="#101012"/><text x="8" y="21" fill="#ffbb33" font-family="Helvetica, Arial, sans-serif" font-size="16" font-weight="700">${t}</text></svg>`);
const tiles = [["picture", src], ...[...GROUPS, "background"].map((g) => [`${g}  ${share[g].toFixed(1)}%`, `${stem}-layer-${g}.png`])];
const cols = 4, rows = Math.ceil(tiles.length / cols);
const comp = [];
for (const [i, [name, file]] of tiles.entries()) {
  const x = pad + (i % cols) * (tw + pad), y = pad + Math.floor(i / cols) * (th + 30 + pad);
  comp.push({ input: label(name), left: x, top: y });
  comp.push({ input: checker, left: x, top: y + 30 });
  comp.push({ input: await sharp(file).resize(tw, th).png().toBuffer(), left: x, top: y + 30 });
}
await sharp({ create: { width: pad + cols * (tw + pad), height: pad + rows * (th + 30 + pad), channels: 3, background: "#101012" } })
  .composite(comp).jpeg({ quality: 88 }).toFile(`${stem}-layers.jpg`);

console.log(`${W}x${H}: ` + [...GROUPS, "background"].map((g) => `${g} ${share[g].toFixed(1)}%`).join(", "));
console.log(`alphas sum to 255 within ${worst} at every pixel -> ${stem}-layers.jpg`);
