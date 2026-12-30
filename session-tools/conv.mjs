import sharp from "/home/user/wain/node_modules/sharp/lib/index.js";
import { readdirSync, statSync } from "node:fs";
const [src, dst] = process.argv.slice(2);
for (const f of readdirSync(src).filter((x) => x.endsWith(".png"))) {
  const id = f.replace(/\.png$/, "");
  const out = `${dst}/${id}.webp`;
  await sharp(`${src}/${f}`).resize(1080, 405, { fit: "fill" }).flatten({ background: "#000" }).webp({ quality: 82 }).toFile(out);
  console.log(id, statSync(out).size);
}
