#!/usr/bin/env node
/**
 * شوق and سالم's faces, cut from their pictures:   npm run faces
 *
 *   brand-source/{shouq,salem}.jpg  →  public/find/{shouq,salem}-{160,384}.webp
 *
 * Two sizes, because a face is drawn at two: a circle of 28 to 52px (the chat,
 * a card, the list of calls), which is 156 pixels on a 3x phone, and the call
 * screen's and her page's 100 to 144, which is 336. Until 1 January there was
 * one file each, hers 320 pixels and his 144, and his call screen drew his at
 * 336: more than twice its size, and blurred.
 *
 * CUT is the square the pages have shown since 29 September, found again by
 * matching the old files against the pictures to the pixel, so the faces stand
 * in their circles exactly as they did. src/lib/faces.ts names what this writes.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CUT = {
  shouq: { left: 0, top: 10, width: 520, height: 520 },
  salem: { left: 40, top: 20, width: 600, height: 600 },
};

for (const [who, square] of Object.entries(CUT)) {
  for (const px of [160, 384]) {
    const { size } = await sharp(join(ROOT, `brand-source/${who}.jpg`))
      .extract(square)
      .resize(px, px)
      .webp({ quality: 84, effort: 6 })
      .toFile(join(ROOT, `public/find/${who}-${px}.webp`));
    console.log(`  public/find/${who}-${px}.webp  ${(size / 1024).toFixed(1)}K`);
  }
}
