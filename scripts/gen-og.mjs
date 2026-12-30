/**
 * Per-place Open Graph cards.
 *
 * Every place page pointed at one shared og.jpg, so sharing any of the
 * seventeen on WhatsApp showed the same picture. This composites each place's
 * own drawing, name and area into its own 1200×630 card: the header of its
 * page, at the size of a preview.
 *
 * Until 22 December the drawing was whatever stood at the top of the page,
 * which for thirty-nine places was their category's: برج التحرير went out on
 * WhatsApp under two cropped spheres of أبراج الكويت.
 *
 * Two engines, each doing what it is good at:
 *
 *   Chromium lays out the card. It has the real IBM Plex Sans Arabic and it
 *   shapes Arabic correctly — rasterising the SVG directly would need the font
 *   installed system-wide and would still risk unjoined letterforms.
 *
 *   sharp does the raster finish: a little grain, so the gradient does not
 *   band under the JPEG compression these get served with, then the encode.
 *
 * Run: npm run build && npm run og
 *
 * It reads the built site, and serves out/ itself to do so. Set OG_BASE to
 * point it at a server you are already running instead.
 */
import sharp from "sharp";
import { logoWord } from "./lib/logo.mjs";

// Playwright is NOT a dependency of this project: the generated cards are
// committed, so a normal build and deploy never needs it. It is only required
// to REGENERATE them, which is why this fails with a sentence rather than a
// module-not-found stack.
let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch {
  console.error(
    "gen-og needs Playwright, which this project does not depend on.\n" +
    "  npm i -D playwright && npx playwright install chromium\n" +
    "The cards in public/og/ are committed, so you only need this after\n" +
    "changing a place's name, area, rating or art."
  );
  process.exit(1);
}
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { createServer } from "node:http";
import { join, extname } from "node:path";

const SITE = join(process.cwd(), "out");
const OG_PORT = 4173;
const OUT = "public/og";
const W = 1200;
const H = 630;

/**
 * dir="ltr" on the card is deliberate. The page this is injected into is
 * dir="rtl", so logical insets flipped the whole layout — the first run put
 * the coral edge on the wrong side and ran the art straight through the name.
 * The card is a fixed canvas, so its lanes are physical; only the Arabic text
 * block is RTL.
 */
function card({ nameAr, name, areaAr, rating, art }) {
  // Long names need to come down a step or they wrap into three lines.
  const nameSize = nameAr.length > 18 ? 58 : nameAr.length > 13 ? 66 : 80;
  // The drawing's ground is at 40 of its 48 units: the line across the card.
  const size = 468, top = 58, ground = top + (size * 40) / 48;
  return `
<div dir="ltr" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
            background:linear-gradient(160deg,#023550 0%,#002238 55%,#001425 100%);
            color:#ffffff;font-family:'IBM Plex Sans Arabic',system-ui,sans-serif;">

  <!-- PlaceDrawing: the place's own drawing, on a line as wide as the card. -->
  <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.25"
       stroke-linecap="round" stroke-linejoin="round"
       style="--w2:1.15;position:absolute;left:76px;top:${top}px;width:${size}px;height:${size}px;overflow:visible;">${art}</svg>

  <!-- Above the line: what and where. -->
  <div dir="rtl" style="position:absolute;right:64px;bottom:${H - ground + 34}px;width:560px;">
    <div style="font-size:${nameSize}px;font-weight:700;line-height:1.2;text-wrap:balance;">${nameAr}</div>
    <div dir="ltr" style="margin-top:6px;font-size:28px;color:#bce0f5;text-align:right;">${name}</div>
    <div style="margin-top:16px;font-size:26px;color:#daeefa;">${areaAr}</div>
  </div>

  <!-- Under it: whose card this is. 224px here is the logo's smallest, 56px,
       in the 300px picture a chat shows; the gap is the clear space it asks for. -->
  <div dir="rtl" style="position:absolute;right:64px;top:${ground + 40}px;display:flex;align-items:center;gap:28px;">
    ${logoWord(224, "dark")}
    ${rating ? `<span style="display:inline-flex;align-items:center;gap:8px;background:rgba(255,255,255,0.13);
                 padding:9px 16px;border-radius:999px;font-size:22px;font-weight:600;line-height:1;">
      <svg viewBox="0 0 24 24" style="width:20px;height:20px;" fill="#fbb724"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5-5.8-3-5.8 3 1.1-6.5L2.6 9.4l6.5-.9z"/></svg>
      ${rating}
    </span>` : ""}
    <span style="font-size:22px;color:#bce0f5;">وين الطلعة اليوم؟</span>
  </div>
</div>`;
}

/**
 * Monochrome gaussian grain from a fixed seed.
 *
 * xorshift32 for the uniforms and Box–Muller to shape them — the second
 * Box–Muller value is discarded, which costs nothing at this size and keeps
 * the loop readable. Grey (128) is the no-op for an overlay blend, so the
 * grain only ever nudges a pixel either side of what is underneath it.
 */
function grainPixels(w, h, sigma, seed = 0x7761696e /* "wain" */) {
  let s = seed >>> 0;
  const rnd = () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
  const px = Buffer.allocUnsafe(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    const u = Math.max(rnd(), 1e-9);
    const g = 128 + sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd());
    const c = g < 0 ? 0 : g > 255 ? 255 : Math.round(g);
    px[i * 3] = c;
    px[i * 3 + 1] = c;
    px[i * 3 + 2] = c;
  }
  return px;
}

/** The grain, and the encode. */
async function finish(png) {
  // Gaussian grain, kept low — enough to stop flat gradients banding on the
  // heavy JPEG compression these get served under, not enough to see.
  //
  // Generated here rather than by libvips, which reseeds its noise on every
  // call: identical input produced different bytes each run, so re-running
  // this script rewrote all 36 JPEGs whether anything had changed or not. A
  // generator whose output churns for no reason cannot be checked against what
  // is committed, and 36 binary files of pure noise is a diff nobody can read.
  // Seeded, the same card is the same file, and a diff means a real change.
  const grain = await sharp(grainPixels(W, H, 5), {
    raw: { width: W, height: H, channels: 3 },
  }).png().toBuffer();

  return sharp(png)
    .composite([{ input: grain, blend: "overlay" }])
    .jpeg({ quality: 82, chromaSubsampling: "4:4:4", mozjpeg: true })
    .toBuffer();
}

// Same shape of read as gen-schema: the source of truth is places.ts, and the
// \s* after the colon matters because long values wrap onto their own line.
const src = readFileSync("src/lib/places.ts", "utf8");
const str = (b, k) => (b.match(new RegExp(`${k}:\\s*"((?:[^"\\\\]|\\\\.)*)"`)) || [])[1];
const num = (b, k) => (b.match(new RegExp(`${k}:\\s*([-\\d.]+)`)) || [])[1];
const places = src
  .slice(src.indexOf("export const places"))
  .split(/\n {2}\{\n/)
  .slice(1)
  .map((b) => ({
    slug: str(b, "slug"),
    nameAr: str(b, "nameAr"),
    name: str(b, "name"),
    areaAr: str(b, "areaAr"),
    rating: num(b, "rating"),
  }));

/**
 * Serve out/ ourselves, unless someone has already pointed OG_BASE somewhere.
 *
 * The line above used to say "Run: npm run og (after a build)", and following
 * it exactly gave ERR_CONNECTION_REFUSED: the script read the built site over
 * HTTP but started nothing to serve it, and the port it expected was written
 * down in no document. Every sibling script here — audit:runtime, audit:color,
 * test:shouq, test:journey — starts its own server, so this one now does too.
 */
async function serveOut() {
  if (process.env.OG_BASE) return { base: process.env.OG_BASE, stop: () => {} };
  if (!existsSync(join(SITE, "index.html"))) {
    console.error("gen-og: out/ is missing — run npm run build first.");
    process.exit(1);
  }
  const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
    ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg",
    ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon",
    ".webmanifest": "application/manifest+json", ".txt": "text/plain", ".xml": "application/xml" };
  const server = createServer((req, res) => {
    let p = decodeURIComponent(req.url.split("?")[0]);
    if (p.endsWith("/")) p += "index.html";
    let f = join(SITE, p);
    if (!existsSync(f) && existsSync(f + ".html")) f += ".html";
    if (!existsSync(f) || !f.startsWith(SITE)) { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { "content-type": MIME[extname(f)] ?? "application/octet-stream" });
    res.end(readFileSync(f));
  });
  await new Promise((r) => server.listen(OG_PORT, "127.0.0.1", r));
  return { base: `http://127.0.0.1:${OG_PORT}`, stop: () => server.close() };
}

const { base: BASE, stop: stopServer } = await serveOut();

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || process.env.PLAYWRIGHT_CHROMIUM || "/opt/pw-browsers/chromium",
});
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const page = await ctx.newPage();

let made = 0;
for (const p of places) {
  // Load the real page first: it carries the font and the hero art we lift.
  await page.goto(`${BASE}/places/${p.slug}/`, { waitUntil: "networkidle" });
  await page.waitForTimeout(120);

  /* By the attribute that says what it is, not by a class: the first selector
     this had was `div.rounded-3xl.shadow-lg svg`, and it matched nothing from
     the day the corner changed. */
  const art = await page.evaluate(() => document.querySelector("[data-place-hero] svg[data-drawing]")?.innerHTML ?? "");
  if (!art) {
    console.warn(`og: no drawing found for ${p.slug} — skipped`);
    continue;
  }

  const arabicDigits = p.rating && String(p.rating).replace(".", "٫").replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
  const html = card({ ...p, rating: arabicDigits, art });
  // Sixteen places have no rating, and until 22 December their cards said
  // «undefined» beside a star, in every WhatsApp chat they were sent to.
  if (/undefined|null|NaN/.test(html)) throw new Error(`og: ${p.slug}'s card says ${html.match(/undefined|null|NaN/)[0]}`);
  await page.evaluate((html) => { document.body.innerHTML = html; document.body.style.margin = "0"; }, html);
  await page.waitForTimeout(80);

  const raw = await page.screenshot({ clip: { x: 0, y: 0, width: W, height: H } });
  writeFileSync(`${OUT}/${p.slug}.jpg`, await finish(raw));
  made++;
}

await browser.close();
stopServer();
console.log(`gen-og: ${made} cards written to ${OUT}/ ✓`);
if (made !== places.length) {
  console.warn(`gen-og: expected ${places.length} — check the warnings above`);
  process.exitCode = 1;
}
