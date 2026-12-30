import { createRequire } from "node:module";
const sharp = createRequire("/home/user/wain/package.json")("sharp");
sharp.concurrency(1);
const out = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/live-map/name/";
const [name, w, cols, ...files] = process.argv.slice(2);
const W = +w, C = +cols, tiles = [];
for (const f of files) { const { data, info } = await sharp(f).resize({ width: W, height: Math.round(W * 1.4), fit: "inside" }).flatten({ background: "#000" }).jpeg().toBuffer({ resolveWithObject: true }); tiles.push({ data, h: info.height }); }
let y = 0; const comp = [];
for (let i = 0; i < tiles.length; i += C) { const r = tiles.slice(i, i + C); r.forEach((t, k) => comp.push({ input: t.data, left: k * W, top: y })); y += Math.max(...r.map((t) => t.h)); }
await sharp({ create: { width: C * W, height: y, channels: 3, background: "#222" } }).composite(comp).jpeg({ quality: 80 }).toFile(out + name);
console.log(name, C * W, y);
