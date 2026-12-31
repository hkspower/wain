/**
 * The street pictures of a still map, for the browser suites.
 *
 * OpenStreetMap cannot be reached from where these run, so a one-pixel picture
 * stands in for every tile, served as theirs are (CORS open to all). What a
 * picture SHOWS is not needed to check the map: its own address says which
 * square of the world it is, so where it is drawn says where every place on it
 * must be, whatever the page's own sums made of it.
 */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

export const TILES = 'https://tile.openstreetmap.org/**';

/** Serve every tile, and keep what each was asked with. */
export async function serveTiles(page) {
  const asked = [];
  await page.route(TILES, async (route) => {
    const req = route.request();
    asked.push({ url: req.url(), headers: await req.allHeaders() });
    await route.fulfill({
      body: PIXEL,
      headers: { 'content-type': 'image/png', 'access-control-allow-origin': '*' },
    });
  });
  return asked;
}

/** In the page: the pictures of one frame, in the frame's own pixels. */
export const STILL = `(frame) => {
  const o = frame.getBoundingClientRect();
  return [...frame.querySelectorAll('[data-still-map] img')].map((img) => {
    const r = img.getBoundingClientRect();
    const [, z, x, y] = (img.getAttribute('src').match(/\\/(\\d+)\\/(\\d+)\\/(\\d+)\\.png/) ?? []).map(Number);
    return { z, x, y, l: r.left - o.left - frame.clientLeft, t: r.top - o.top - frame.clientTop, w: r.width, h: r.height, cors: img.crossOrigin };
  });
}`;

/** Where a place stands in the frame, going by the picture it is drawn on. */
export const onTiles = (tile, { lat, lng }) => {
  const n = 2 ** tile.z;
  const x = ((lng + 180) / 360) * n;
  const y = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n;
  return { x: tile.l + (x - tile.x) * tile.w, y: tile.t + (y - tile.y) * tile.h };
};

/** Whether the pictures are one mosaic with no bare strip of frame: each where
 *  its neighbours say, square, and together over all of `w` × `h`. */
export function mosaic(tiles, w, h) {
  if (!tiles.length) return 'no pictures';
  const [a] = tiles;
  for (const t of tiles) {
    if (t.z !== a.z) return `two zooms: ${a.z} and ${t.z}`;
    if (Math.abs(t.w / t.h - 1) > 0.02) return `not square: ${t.w.toFixed(1)}×${t.h.toFixed(1)}`;
    const dx = t.l - (a.l + (t.x - a.x) * a.w), dy = t.t - (a.t + (t.y - a.y) * a.h);
    if (Math.abs(dx) > 1.5 || Math.abs(dy) > 1.5) return `${t.x}/${t.y} is ${dx.toFixed(1)}, ${dy.toFixed(1)} out of line`;
  }
  const edge = [
    Math.min(...tiles.map((t) => t.l)),
    Math.min(...tiles.map((t) => t.t)),
    Math.max(...tiles.map((t) => t.l + t.w)) - w,
    Math.max(...tiles.map((t) => t.t + t.h)) - h,
  ];
  if (edge[0] > 0.6 || edge[1] > 0.6 || edge[2] < -0.6 || edge[3] < -0.6)
    return `a strip is bare: ${edge.map((v) => v.toFixed(1)).join(' ')}`;
  return '';
}
