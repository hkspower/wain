// Shadow end of a frame: p1 of luma, the mean colour of the darkest 2%, its chroma,
// and which way the pixels under 40/255 lean (B - R). Same questions as
// tools/shots/stillblacks.mjs, asked of any image.
const sharp = require("/home/user/wain/node_modules/sharp");
(async () => {
  for (const f of process.argv.slice(2)) {
    const { data, info } = await sharp(f).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const n = info.width * info.height;
    const luma = new Float32Array(n);
    const hist = new Uint32Array(256);
    for (let i = 0; i < n; i++) {
      const y = 0.2126 * data[i * 3] + 0.7152 * data[i * 3 + 1] + 0.0722 * data[i * 3 + 2];
      luma[i] = y; hist[Math.min(255, Math.round(y))]++;
    }
    let acc = 0, p1 = 0, cut = 0;
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (!p1 && acc >= n * 0.01) p1 = v; if (!cut && acc >= n * 0.02) cut = v; }
    // darkest 2%: pixels below the cut level, topped up pro rata at the cut level
    let sr = 0, sg = 0, sb = 0, cnt = 0, below = 0;
    for (let i = 0; i < n; i++) if (luma[i] < cut) below++;
    const need = n * 0.02 - below, atCut = hist[cut] || 1;
    for (let i = 0; i < n; i++) {
      const w = luma[i] < cut ? 1 : Math.round(luma[i]) === cut ? Math.max(0, need) / atCut : 0;
      if (w <= 0) continue;
      sr += data[i * 3] * w; sg += data[i * 3 + 1] * w; sb += data[i * 3 + 2] * w; cnt += w;
    }
    const m = [sr, sg, sb].map((v) => v / cnt);
    let br = 0, ch = 0, k = 0, crushed = 0;
    for (let i = 0; i < n; i++) {
      if (luma[i] < 40) { const r = data[i * 3], g = data[i * 3 + 1], b = data[i * 3 + 2]; br += b - r; ch += Math.max(r, g, b) - Math.min(r, g, b); k++; }
      if (luma[i] <= 2) crushed++;
    }
    console.log(`${f.split("/").slice(-2).join("/")}  ${info.width}x${info.height}`);
    console.log(`  at or under 2/255: ${(100 * crushed / n).toFixed(1)} %   p1 luma ${p1}   under 40: ${(100 * k / n).toFixed(1)} % (mean B-R ${(br / Math.max(1, k)).toFixed(1)}, chroma ${(ch / Math.max(1, k)).toFixed(1)})`);
    console.log(`  darkest 2%: mean RGB ${m.map((v) => v.toFixed(1)).join(",")}  chroma ${(Math.max(...m) - Math.min(...m)).toFixed(1)}  R-B ${(m[0] - m[2]).toFixed(1)}`);
  }
})();
