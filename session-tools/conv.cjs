const sharp = require("sharp");
const fs = require("fs"), path = require("path");
const [src, dst] = process.argv.slice(2);
(async () => {
  for (const f of fs.readdirSync(src).filter((x) => x.endsWith(".png"))) {
    const id = f.replace(/\.png$/, "");
    const out = path.join(dst, id + ".webp");
    await sharp(path.join(src, f)).resize(1080, 405, { fit: "fill" }).flatten({ background: "#000" }).webp({ quality: 82 }).toFile(out);
    console.log(id, fs.statSync(out).size);
  }
  const a = await sharp("public/images/cars/storm-s8.webp").raw().toBuffer();
  const b = await sharp(path.join(dst, "storm-s8.webp")).raw().toBuffer();
  let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  console.log("storm-s8 mean abs diff (0-1):", (s / a.length / 255).toFixed(4));
})();
