import { createRequire } from "node:module";
const require = createRequire("/home/user/wain/package.json");
const sharp = require("sharp");
const f = process.argv[2];
const pts = JSON.parse(process.argv[3]);
const { data, info } = await sharp(f).removeAlpha().raw().toBuffer({ resolveWithObject: true });
console.log(f, info.width, info.height);
for (const [x, y, r = 6] of pts) {
  const a = [0, 0, 0], l = []; let n = 0;
  for (let j = y - r; j <= y + r; j++) for (let i = x - r; i <= x + r; i++) {
    const o = (j * info.width + i) * 3; if (o < 0 || i < 0 || i >= info.width || j >= info.height) continue;
    const p = [data[o], data[o + 1], data[o + 2]]; for (let k = 0; k < 3; k++) a[k] += p[k]; n++;
    l.push(0.2126 * p[0] + 0.7152 * p[1] + 0.0722 * p[2]);
  }
  l.sort((p, q) => p - q);
  console.log([x, y].join(","), a.map((v) => Math.round(v / n)).join(","), "luma p10/50/90", [0.1, 0.5, 0.9].map((q) => Math.round(l[Math.floor(q * (l.length - 1))])).join("/"));
}
