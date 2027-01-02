#!/usr/bin/env node
/**
 * Every place's page opens with the place itself:  npm run audit:hero
 * (needs npm run build; another export can be named: node scripts/audit-hero.mjs <dir>)
 *
 * The header of a place's page is its own drawing beside its name, in front of
 * the sun, standing on a line as wide as the box with the sea under it (23
 * December). All 52 pages are read, at four widths:
 *
 *   - the drawing is the one its card shows, and nobody else's page has it (one
 *     that has closed is on no list, so the second is all that holds it);
 *   - it is whole, and so is the sun: neither runs past the edge of the header;
 *   - no words, chip or button lie on either, and none are cut (the buttons
 *     stand on the sea, which is what it is there for);
 *   - the line it stands on reaches both edges, the sea fills the rest, and it
 *     comes over a drawing that stands in water.
 *
 * A page that holds a picture instead (a photograph, or a landmark's generated
 * one) is held to the picture's rules: loaded, tagged «صورة توضيحية» when it is
 * generated, and whole at 3:2 over the name on a phone. Beside the name it is as
 * tall as the box (a strip stood empty under it on a tablet), which may cut its
 * sides, by a fifth at most.
 *
 * ALL of them, because this used to read two. Until 22 December thirteen
 * places had a scene of their own and the rest borrowed their category's,
 * drawn 160 units tall for a band that shows 111. The two this sampled both had
 * their own, so it passed while 35 pages cut the heads off their towers and
 * four opened on somebody else's tower altogether.
 */
import { createServer } from "node:http";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.argv[2] ? join(process.cwd(), process.argv[2]) : join(ROOT, "out");
const CHROMIUM = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium";
const PORT = 4231;
const WIDTHS = [320, 390, 768, 1280];

const PICTURE_RATIO = 3 / 2;

if (!existsSync(join(OUT, "index.html"))) {
  console.error("out/ is missing — run npm run build first.");
  process.exit(1);
}

const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg",
  ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon",
  ".webp": "image/webp", ".avif": "image/avif",
  ".webmanifest": "application/manifest+json", ".txt": "text/plain", ".xml": "application/xml" };
const server = createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  let f = join(OUT, p);
  if (!existsSync(f) && existsSync(f + ".html")) f += ".html";
  if (!existsSync(f) || !f.startsWith(OUT)) { res.writeHead(404); return res.end("nope"); }
  res.writeHead(200, { "content-type": MIME[extname(f)] || "application/octet-stream" });
  res.end(readFileSync(f));
});
await new Promise((r) => server.listen(PORT, "127.0.0.1", r));
const BASE = `http://127.0.0.1:${PORT}`;

const { chromium } = await import("playwright");
const browser = await chromium.launch({ executablePath: CHROMIUM });
const open = async (width) => {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: "ar-KW", serviceWorkers: "block" });
  const page = await ctx.newPage();
  await page.route((u) => !u.href.startsWith(BASE), (r) => r.abort());
  return page;
};

/** A drawing as the set of its shapes, whatever their weight or order. The sun
 *  behind it, and the header's line and sea, are the scene and not the place. */
const SHAPES = `(svg) => [...svg.querySelectorAll("path,circle,rect,line,ellipse")]
  .filter((e) => !e.matches("[data-ground-line],[data-sea],[data-sun]"))
  .map((e) => e.tagName + ["d","cx","cy","r","x","y","width","height","x1","y1","x2","y2"].map((a) => e.getAttribute(a) ?? "").join(","))`;

/* What each place's card draws. /explore is drawn in the browser. */
const cards = await (async () => {
  const page = await open(1280);
  await page.goto(`${BASE}/explore/`, { waitUntil: "load" });
  await page.locator("[data-card-band]").first().waitFor({ timeout: 15000 });
  const out = await page.evaluate((shapes) => {
    const of = new Function(`return ${shapes}`)();
    return Object.fromEntries([...document.querySelectorAll('main a[href^="/places/"]:has([data-card-band])')].map((a) => {
      const svg = a.querySelector("[data-card-band] svg");
      return [a.getAttribute("href").split("/")[2], svg ? of(svg) : null];
    }));
  }, SHAPES);
  await page.context().close();
  return out;
})();

/** Read in the page: everything this file asserts, as sentences. */
const read = ({ shapes, card, ratio }) => {
  const bad = [];
  const header = document.querySelector("[data-place-header]");
  const hero = document.querySelector("[data-place-hero]");
  if (!header || !hero) return { kind: "none", bad: ["no header"] };
  const h = header.getBoundingClientRect();
  const inside = (r, by = 0.5) => r.left >= h.left - by && r.right <= h.right + by && r.top >= h.top - by && r.bottom <= h.bottom + by;

  // The words, line by line: a box is as wide as its column, its text is not.
  const words = [];
  const walk = document.createTreeWalker(header, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode()); ) {
    // A picture carries its own labels («صورة توضيحية»); they are part of it.
    if (!n.data.trim() || n.parentElement.closest(".sr-only,[data-place-hero]")) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    for (const r of range.getClientRects()) words.push({ r, t: n.data.trim().slice(0, 24) });
  }
  for (const a of header.querySelectorAll("a,li")) words.push({ r: a.getBoundingClientRect(), t: `[${a.textContent.trim().slice(0, 20)}]` });
  for (const { r, t } of words) if (!inside(r)) bad.push(`«${t}» runs past the header`);
  for (const el of header.querySelectorAll("h1,p,li,a")) if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline") bad.push(`«${el.textContent.trim().slice(0, 24)}» is cut`);

  if (hero.dataset.heroKind === "picture") {
    const b = hero.getBoundingClientRect();
    const img = hero.querySelector("img");
    const is = b.width / b.height;
    if (innerWidth < 640 ? Math.abs(is - ratio) > 0.01 : is > ratio + 0.01 || is < ratio * 0.8) bad.push(`the picture is ${is.toFixed(2)}:1${innerWidth < 640 ? ", not 3:2" : " beside the name"}`);
    if (innerWidth >= 640 && Math.abs(b.height - h.height) > 1) bad.push(`the picture is ${Math.round(b.height)}px tall in a box of ${Math.round(h.height)}`);
    if (!img?.complete || !img.naturalWidth) bad.push("the picture did not load");
    if (img?.hasAttribute("data-generated") && !hero.querySelector("[data-illustrative]")) bad.push("a generated picture with no «صورة توضيحية»");
    for (const { r, t } of words) if (r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top) bad.push(`«${t}» is on the picture`);
    return { kind: "picture", bad };
  }

  const svg = hero.querySelector("svg");
  if (!svg) return { kind: "drawing", bad: ["no drawing"] };
  // The same drawing as the card's, shape for shape.
  const mine = new Function(`return ${shapes}`)()(svg);
  if (!mine.length) return { kind: "drawing", bad: ["no drawing"] };
  const extra = mine.filter((s) => !card?.includes(s));
  const missing = (card ?? []).filter((s) => !mine.includes(s));
  if (!card && !document.querySelector("[data-closed]")) bad.push("no card to compare with");
  if (card && (extra.length || missing.length)) bad.push(`not the drawing on its card (${extra.length} other shapes, ${missing.length} missing)`);

  const box = (e) => {
    const g = e.getBBox(), m = e.getScreenCTM(), half = parseFloat(getComputedStyle(e).strokeWidth) / 2 || 0;
    return { left: (g.x - half) * m.a + m.e, right: (g.x + g.width + half) * m.a + m.e, top: (g.y - half) * m.d + m.f, bottom: (g.y + g.height + half) * m.d + m.f };
  };
  const line = svg.querySelector("[data-ground-line]");
  const sea = svg.querySelector("[data-sea]");
  const all = [...svg.querySelectorAll("path,circle,rect,line,ellipse")].filter((e) => e !== line && e !== sea && e.getAttribute("opacity") !== "0").map(box);
  if (!svg.querySelector("[data-sun]")) bad.push("no sun behind it");
  if (all.some((r) => !inside(r))) bad.push("part of the drawing is cut by the header");
  const d = { left: Math.min(...all.map((r) => r.left)), right: Math.max(...all.map((r) => r.right)), top: Math.min(...all.map((r) => r.top)), bottom: Math.max(...all.map((r) => r.bottom)) };
  const size = svg.getBoundingClientRect().height;
  if (size < 100) bad.push(`the drawing is ${Math.round(size)}px`);
  for (const { r, t } of words) if (r.left < d.right && r.right > d.left && r.top < d.bottom && r.bottom > d.top) bad.push(`«${t}» is on the drawing`);
  const l = line && box(line);
  if (!l) bad.push("it stands on nothing");
  else if (l.left > h.left || l.right < h.right) bad.push("the line under it stops short of an edge");
  const w = sea && box(sea);
  if (!w) bad.push("no sea under it");
  else if (w.left > h.left || w.right < h.right || w.bottom < h.bottom) bad.push("the sea stops short of an edge");
  // What stands in water has the sea over it. Under it, sand showed in the
  // hollows of the wave, below a flat wall or hull.
  const wet = /c4 0 4 /.test(line?.getAttribute("d") ?? "");
  if (wet && sea && svg.querySelector(":scope > g").compareDocumentPosition(sea) & Node.DOCUMENT_POSITION_PRECEDING)
    bad.push("the sea is behind what stands in it");
  return { kind: "drawing", bad, drawing: mine.join(" ") };
};

const slugs = readdirSync(join(OUT, "places")).filter((s) => existsSync(join(OUT, "places", s, "index.html")));
const queue = [...slugs];
const kinds = {}, problems = [], drawn = {};
await Promise.all([0, 1, 2].map(async () => {
  const page = await open(WIDTHS[0]);
  for (let slug; (slug = queue.shift()); ) {
    await page.setViewportSize({ width: WIDTHS[0], height: 900 });
    await page.goto(`${BASE}/places/${slug}/`, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      const r = await page.evaluate(read, { shapes: SHAPES, card: cards[slug] ?? null, ratio: PICTURE_RATIO });
      if (width === WIDTHS[0]) {
        kinds[r.kind] = (kinds[r.kind] ?? 0) + 1;
        if (r.drawing) (drawn[r.drawing] ??= []).push(slug);
      }
      for (const b of r.bad) problems.push(`${width}px ${slug}: ${b}`);
    }
  }
  await page.context().close();
}));
await browser.close();
server.close();
for (const same of Object.values(drawn)) if (same.length > 1) problems.push(`one drawing on ${same.length} pages: ${same.join(", ")}`);

console.log("── the top of a place's page: the place itself ──");
console.log(`  ${slugs.length} pages at ${WIDTHS.join(", ")}px: ${Object.entries(kinds).map(([k, n]) => `${n} ${k}`).join(", ")}`);
for (const p of problems.slice(0, 40)) console.log(`  ✗ ${p}`);
if (problems.length > 40) console.log(`  … and ${problems.length - 40} more`);
console.log(problems.length ? `\n${problems.length} problem(s)` : "  every one is its own drawing, whole, with nothing on it ✓");
process.exit(problems.length ? 1 : 0);
