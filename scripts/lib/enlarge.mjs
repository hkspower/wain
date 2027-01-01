/**
 * Enlarge a flat drawing and keep its edges.
 *
 * An ordinary enlargement spreads each edge over as many pixels as it grew by,
 * and the home picture then looked soft on every screen with more pixels than
 * the master has. So each pixel near an edge is taken from a little further off
 * it, twice, and the soft step between two colours closes up again. Every
 * colour is one the enlargement already had: nothing is sharpened past it, so
 * there is no halo along a line and no colour that was not in the drawing.
 *
 * For flat art with outlines only. On a photograph it would make plastic.
 */
import sharp from "sharp";

const K = 4; // how many times larger, before it is made into the sizes served
const PASSES = 2;
const REACH = 2.6; // the furthest a pixel is taken from, in enlarged pixels

/** What decides the result, for a file name that changes with it. */
export const ENLARGE = `${K}x ${PASSES}p ${REACH}`;

/** `raw` is RGB, `w` × `h`. Gives a sharp instance of it, K times larger. */
export async function enlarge(raw, w, h) {
  const W = w * K;
  const H = h * K;
  let from = await sharp(raw, { raw: { width: w, height: h, channels: 3 } }).resize(W, H, { kernel: "cubic" }).raw().toBuffer();
  for (let pass = 0; pass < PASSES; pass++) {
    // How strong the edge is at each pixel: the biggest step in any one colour.
    const edge = new Uint8Array(W * H);
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = (y * W + x) * 3;
        let most = 0;
        for (let c = 0; c < 3; c++) {
          const step = Math.abs(from[i + 3 + c] - from[i - 3 + c]) + Math.abs(from[i + W * 3 + c] - from[i - W * 3 + c]);
          if (step > most) most = step;
        }
        edge[y * W + x] = Math.min(255, most);
      }
    }
    const soft = await sharp(edge, { raw: { width: W, height: H, channels: 1 } }).blur(1.6).extractChannel(0).raw().toBuffer();
    const to = Buffer.allocUnsafe(from.length);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const k = y * W + x;
        const o = k * 3;
        const dx = soft[x < W - 2 ? k + 2 : k] - soft[x > 1 ? k - 2 : k];
        const dy = soft[y < H - 2 ? k + 2 * W : k] - soft[y > 1 ? k - 2 * W : k];
        const slope = Math.hypot(dx, dy);
        if (slope < 3) {
          // Flat, or the sky's own gradient: left as it is.
          to[o] = from[o];
          to[o + 1] = from[o + 1];
          to[o + 2] = from[o + 2];
          continue;
        }
        const r = Math.min(REACH, slope / 10) / slope;
        const sx = Math.min(W - 1.001, Math.max(0, x - dx * r));
        const sy = Math.min(H - 1.001, Math.max(0, y - dy * r));
        const fx = sx - (sx | 0);
        const fy = sy - (sy | 0);
        const a = ((sy | 0) * W + (sx | 0)) * 3;
        const b = a + W * 3;
        for (let c = 0; c < 3; c++)
          to[o + c] = (from[a + c] * (1 - fx) + from[a + 3 + c] * fx) * (1 - fy) + (from[b + c] * (1 - fx) + from[b + 3 + c] * fx) * fy + 0.5;
      }
    }
    from = to;
  }
  return sharp(from, { raw: { width: W, height: H, channels: 3 } });
}
