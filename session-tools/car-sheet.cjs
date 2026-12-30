const sharp = require("/home/user/wain/node_modules/sharp");
const fs = require("fs");
const dir = "/home/user/wain/press/renders";
const out = process.argv[2];
const names = fs.readdirSync(dir).filter(f => f.endsWith(".png")).map(f => f.replace(/\.png$/, "")).sort();
const W = 480, H = 270, LABEL = 46, COLS = 4, GAP = 16, PAD = 40, HEAD = 120;
const rows = Math.ceil(names.length / COLS);
const width = PAD * 2 + COLS * W + (COLS - 1) * GAP;
const height = HEAD + rows * (H + LABEL) + (rows - 1) * GAP + PAD;
const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
(async () => {
  const comps = [];
  for (let i = 0; i < names.length; i++) {
    const c = i % COLS, r = Math.floor(i / COLS);
    const x = PAD + c * (W + GAP);
    const y = HEAD + r * (H + LABEL + GAP);
    const img = await sharp(`${dir}/${names[i]}.png`).resize(W, H, { fit: "cover" }).toBuffer();
    comps.push({ input: img, left: x, top: y });
    const label = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${LABEL}"><text x="0" y="30" fill="#ffbb33" font-family="Helvetica, Arial, sans-serif" font-size="22" font-weight="700" letter-spacing="1">${esc(names[i].toUpperCase())}</text></svg>`);
    comps.push({ input: label, left: x, top: y + H + 4 });
  }
  const head = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${HEAD}"><text x="${PAD}" y="62" fill="#ffffff" font-family="Helvetica, Arial, sans-serif" font-size="42" font-weight="800">Night Racers: the cars</text><text x="${PAD}" y="100" fill="rgba(255,255,255,0.7)" font-family="Helvetica, Arial, sans-serif" font-size="20">${names.length} cars, Blender studio renders</text></svg>`);
  comps.unshift({ input: head, left: 0, top: 0 });
  await sharp({ create: { width, height, channels: 3, background: "#0b0c0f" } }).composite(comps).png().toFile(out);
  console.log(out, width, height, names.length, names.join(","));
})();
