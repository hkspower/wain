#!/usr/bin/env node
/**
 * What JavaScript actually reaches a phone.   npm run audit:js
 *
 * `npm run lint` checks the source. This checks the build — a different
 * question, and the one a visitor on a Kuwaiti mobile connection pays for.
 * Weight is measured gzipped, per route, from the chunks each page's HTML
 * really references, because the number on disk and the number over the wire
 * are not close: the polyfill chunk alone is 110KB on disk and 0 bytes to any
 * browser made this decade.
 *
 * The checks are ordered by how quietly each one fails.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "out");
const CHUNKS = join(OUT, "_next/static/chunks");

if (!existsSync(OUT)) {
  console.log("audit-js: no out/ — run `npm run build` first");
  process.exit(0);
}

const errors = [];
const warnings = [];
const err = (m) => errors.push(m);
const warn = (m) => warnings.push(m);
const kb = (n) => `${(n / 1024).toFixed(1)}K`;

/** Every page in the export, and the chunks its HTML asks for. */
function pages(dir = OUT, acc = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) pages(p, acc);
    else if (e.name === "index.html") acc.push(p);
  }
  return acc;
}
const gzCache = new Map();
const gzOf = (rel) => {
  if (!gzCache.has(rel)) {
    const p = join(OUT, rel);
    gzCache.set(rel, existsSync(p) ? gzipSync(readFileSync(p), { level: 9 }).length : 0);
  }
  return gzCache.get(rel);
};

const routes = pages().map((p) => {
  const html = readFileSync(p, "utf8");
  const chunks = [...new Set(html.match(/_next\/static\/chunks\/[^"']+?\.js/g) ?? [])];
  // A nomodule script is never fetched by a browser that supports modules,
  // which is every browser this site targets. Counting it would overstate the
  // payload by ~38K and hide real regressions underneath it.
  const modern = chunks.filter((c) => {
    const tag = html.match(new RegExp(`<script[^>]*${basename(c).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[^>]*>`, "i"));
    return !(tag && /nomodule/i.test(tag[0]));
  });
  return {
    route: p.slice(OUT.length, -"index.html".length) || "/",
    chunks: modern,
    gz: modern.reduce((a, c) => a + gzOf(c), 0),
  };
});

/* ── 1. Source maps must not ship ─────────────────────────────────────────
   A map hands over the original TypeScript, comments and all. */
const maps = [];
(function findMaps(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) findMaps(p);
    else if (e.name.endsWith(".map")) maps.push(p.slice(OUT.length + 1));
  }
})(OUT);
if (maps.length) err(`${maps.length} source map(s) shipped: ${maps.slice(0, 3).join(", ")}`);

const withRef = readdirSync(CHUNKS)
  .filter((f) => f.endsWith(".js"))
  .filter((f) => /sourceMappingURL/.test(readFileSync(join(CHUNKS, f), "utf8")));
if (withRef.length) err(`${withRef.length} chunk(s) carry a sourceMappingURL`);

/* ── 2. Nothing unreachable should be deployed ────────────────────────── */
const all = readdirSync(CHUNKS).filter((f) => f.endsWith(".js"));
const corpus = [];
(function read(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) read(p);
    else if (/\.(html|js|txt|json)$/.test(e.name)) corpus.push([p, readFileSync(p, "utf8")]);
  }
})(OUT);
for (const f of all) {
  const id = f.split(/[.-]/)[0];
  const referenced = corpus.some(
    ([p, t]) => p !== join(CHUNKS, f) && (t.includes(f) || new RegExp(`\\b${id}\\b`).test(t))
  );
  if (!referenced) warn(`${f} (${kb(statSync(join(CHUNKS, f)).size)}) is referenced by nothing`);
}

/* ── 3. Per-route weight, against a budget ────────────────────────────────
   The budget is a ratchet, not a target: it sits just above where the site
   is today so that a regression is loud and a reduction is free.

   175 → 176 on 3 October, deliberately and once. /search crossed it by 0.1K
   with the owner's «better picks»: answer-order.ts (heat, price, the hour,
   the reviews) now orders /search as well as سالم, so the two answer the
   same question the same way. The review table was re-encoded first (0.3K
   back); loading the module lazily would have hidden the cost from this audit
   without saving a byte for the visitor, which is the one thing a budget must
   not be gamed by.

   176 → 177 on 2 November, deliberately and once, by the owner's answer. The
   polish sweep (50a52ba4) moved /search from 180,006 to 180,236 bytes gzipped
   (176.01K against 176K). The sweep's own cost is what the rise pays for: the
   accessibility labels and roles on the rating and price badges, and the
   shared helpers (foldWords, fromArabicDigits) that replaced copies in the
   same modules. Nothing was lazy-loaded to make the number fit.

   177 → 178 on 2 December, deliberately and once, by the owner's answer.
   /callcenter sat at exactly 177.0K, and the owner's link from it to /explore
   («تصفّح كل الأماكن») took it over by a fraction of a kilobyte. Embedding the
   explore list instead was tried first and measured: next/dynamic still
   counted it here, and a runtime import() would have hidden it, which the
   paragraph above rules out. The owner chose the link and the rise. */
const BUDGET_KB = 178;
routes.sort((a, b) => b.gz - a.gz);
for (const r of routes) {
  if (r.gz / 1024 > BUDGET_KB) err(`${r.route} ships ${kb(r.gz)} (${r.gz} B) of JS, over the ${BUDGET_KB}K budget`);
}

/* سالم's typing help (lib/salem-suggest.ts) must stay on demand. On
   9 December /callcenter had 81 bytes of its budget left and the owner chose
   not to raise it, so the module is reached only by a runtime import() on
   first focus. A static import anywhere would pull it into a page's first
   load: its MARKER string in any chunk a page's HTML names fails here, by
   route. The three routes that hold the chat are printed to the byte. */
for (const r of routes) {
  const carries = r.chunks.find((c) => {
    const f = join(OUT, decodeURIComponent(c));
    return existsSync(f) && readFileSync(f, "utf8").includes("__SALEM_SUGGEST__");
  });
  if (carries) err(`${r.route} loads lib/salem-suggest.ts up front (${carries}); it must stay a runtime import()`);
}
for (const name of ["/callcenter/", "/salem/", "/search/"]) {
  const r = routes.find((x) => x.route === name);
  if (r) console.log(`  ${name.padEnd(13)} ${r.gz} bytes gzipped (${kb(r.gz)} of ${BUDGET_KB}K)`);
}

/* ── 4. What every page pays regardless ───────────────────────────────────
   The shared floor is the number that matters most: it is paid by the
   privacy page and the About page, which have nothing to run. */
const shared = routes
  .map((r) => new Set(r.chunks))
  .reduce((a, b) => new Set([...a].filter((x) => b.has(x))));
const sharedGz = [...shared].reduce((a, c) => a + gzOf(c), 0);

/* ── 5. Does a page with no places ship the place catalogue? ──────────────
   This is the check that found something, and the first diagnosis was wrong.
   It blamed WainAi, which is a static import in the root layout — but WainAi
   imports no places at all. The real path was four edges long and ran through
   a module nobody would look at:

     layout → Footer/AppTabBar → OrdersLink → orders/queue → place-rows → places

   (The footer has since been removed; OrdersLink now hangs off the Navbar,
   and the same edge would put the catalogue on every page from there.)

   `place-rows.ts` imported two clamp helpers from the catalogue's module, and
   that one edge put all 36 records on all 46 pages. Splitting the vocabulary
   into `place-kit.ts` and repointing the four consumers took the shared floor
   from 130.9K to 122.5K gzipped.

   Guessing which import is responsible is exactly the mistake this check
   exists to prevent — measure, then trace the graph. */
const STATIC_ROUTES = ["/privacy/", "/about/"];
const placeNames = [...readFileSync(join(ROOT, "src/lib/places.ts"), "utf8")
  .matchAll(/nameAr:\s*"([^"]+)"/g)].map((m) => m[1]);
for (const route of STATIC_ROUTES) {
  const r = routes.find((x) => x.route === route);
  if (!r) continue;
  const text = r.chunks
    .map((c) => (existsSync(join(OUT, c)) ? readFileSync(join(OUT, c), "utf8") : ""))
    .join("");
  const found = placeNames.filter((n) => text.includes(n));
  if (found.length > placeNames.length / 2)
    warn(
      `${route} carries ${found.length}/${placeNames.length} place records — it has no map and no list. ` +
        `Trace the VALUE-import graph out of app/layout.tsx: a type-only import is erased, a value ` +
        `import is not, and the edge that does it is usually several modules deep.`
    );
}

/* ── 6. Our own console statements ────────────────────────────────────────
   The linter bans console in src/**, so anything here came from a dependency
   — but a stray one of ours would be worth knowing about. */
const ourStrings = ["wain:", "شوق", "الطلعة"];
let ourConsole = 0;
for (const f of all) {
  const t = readFileSync(join(CHUNKS, f), "utf8");
  for (const m of t.matchAll(/console\.(log|debug)\(/g)) {
    const around = t.slice(Math.max(0, m.index - 300), m.index + 300);
    if (ourStrings.some((s) => around.includes(s))) ourConsole++;
  }
}
if (ourConsole) warn(`${ourConsole} console.log/debug call(s) sit next to our own strings`);

/* ── 7. Weight nothing asks for up front, and nothing here could see ──────
   Everything above measures a route by the chunks its HTML references. A
   chunk reached only by a runtime `import()` appears in no HTML, so it is
   invisible to every check above it — and the biggest thing in this build is
   exactly that: Leaflet, behind «حرّك الخريطة», deliberately kept off a
   /search route with about 15K of room under the budget.

   Invisible is fine as long as it stays on demand, and it did not. The
   service worker's precache was «everything under _next/static/», so the
   45K carefully kept off the route was downloaded by every visitor at
   install time anyway, with «80 files precached» in the build log as the
   only trace. The weight was not on the route and was not in this audit and
   was still being paid.

   So both halves are asserted: what the on-demand set weighs, and that the
   offline layer is not quietly handing it out. */
const staticFiles = [];
(function walkStatic(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walkStatic(p);
    else staticFiles.push(p.slice(OUT.length));
  }
})(join(OUT, "_next/static"));

const referencedByHtml = new Set();
for (const [p, t] of corpus) {
  if (!p.endsWith(".html")) continue;
  // Same two normalisations gen-sw.mjs needs, and for the same reason: the
  // leading slash is optional in the markup, and the place pages' shared
  // route chunk is URL encoded there (`%5Bslug%5D`) while the file on disk
  // keeps its brackets. Skip either and a chunk 52 pages use reads as dead.
  for (const m of t.matchAll(/\/?_next\/static\/[^"'()\\\s]+?\.(?:js|css)/g)) {
    referencedByHtml.add(decodeURIComponent(m[0].startsWith("/") ? m[0] : `/${m[0]}`));
  }
}

const onDemandAll = staticFiles.filter((f) => /\.(js|css)$/.test(f) && !referencedByHtml.has(f));

/* شوق's call widget has been served from here since 2 October
   (scripts/vendor-widget.mjs): ~460K gzipped of somebody else's bundle,
   fetched on the call button and nowhere else. It is NOT ours to slim, so it
   has a ceiling of its own rather than swallowing the ratchet below, where it
   would make every other on-demand regression of ours invisible. It is still
   on demand, so the precache check further down includes it. */
const isWidget = (f) => f.startsWith("/_next/static/media/convai-");
const widgetFiles = onDemandAll.filter(isWidget);
const widgetGz = widgetFiles.reduce((a, f) => a + gzOf(f.slice(1)), 0);
const WIDGET_BUDGET_KB = 500;
if (widgetFiles.length > 1) err(`${widgetFiles.length} copies of the call widget ship — an old one was not cleaned: ${widgetFiles.join(", ")}`);
if (widgetGz / 1024 > WIDGET_BUDGET_KB)
  err(`the call widget is ${kb(widgetGz)}, over its ${WIDGET_BUDGET_KB}K ceiling — read the upgrade before taking it`);
const onDemand = onDemandAll.filter((f) => !isWidget(f));
const onDemandGz = onDemand.reduce((a, f) => a + gzOf(f.slice(1)), 0);

/* A ratchet like the route budget: just above where the build sits, so an
   accidental eager import is loud and a reduction is free. */
const ON_DEMAND_BUDGET_KB = 260;
if (onDemandGz / 1024 > ON_DEMAND_BUDGET_KB)
  err(`${kb(onDemandGz)} is loaded on demand, over the ${ON_DEMAND_BUDGET_KB}K ceiling`);

/* The map specifically, because it is the part a visitor waits for after a
   tap. Found by content rather than by filename: the chunk name is a content
   hash and changes on every edit to it. */
const MAP_BUDGET_KB = 60;
const mapChunks = onDemand.filter((f) => {
  const p = join(OUT, f.slice(1));
  return existsSync(p) && /leaflet/i.test(readFileSync(p, "utf8").slice(0, 4000));
});
const mapGz = mapChunks.reduce((a, f) => a + gzOf(f.slice(1)), 0);
if (mapChunks.length && mapGz / 1024 > MAP_BUDGET_KB)
  err(`the live map costs ${kb(mapGz)} on tap, over the ${MAP_BUDGET_KB}K ceiling`);

/* The regression this section exists for. A file in both sets is on demand
   in name only. */
if (existsSync(join(OUT, "sw.js"))) {
  const sw = readFileSync(join(OUT, "sw.js"), "utf8");
  const precached = onDemandAll.filter((f) => sw.includes(`"${f}"`));
  if (precached.length)
    err(
      `${precached.length} on-demand file(s) are in the service worker precache, so every visitor ` +
        `downloads them anyway: ${precached.slice(0, 3).join(", ")}`
    );
}

/* ── 8. The landmarks' pictures are named where they are drawn ────────────
   gen-landmarks.mjs writes three modules. landmark-cards.g.ts holds the cards'
   strips, and PlaceCard carries it into client bundles on purpose.
   landmarks.g.ts holds the page tops' 3:2 files with their alt, for server code
   alone. landmark-slides.g.ts holds the slideshow's six, for its own script,
   which the home view asks for and no page's HTML does. Imported anywhere else,
   either one puts every picture's file names into the JavaScript of whatever
   route reaches it. A 3:2 file is told from a strip by its name: a strip's says
   `-card-`. */
const SLIDE_FILE = /\/home\/landmarks\/[a-z-]+-[0-9a-f]{10}-(?:480|960|1440)\.(?:avif|webp)/g;
const inShow = new Set(readFileSync(join(ROOT, "src/lib/landmark-slides.g.ts"), "utf8").match(SLIDE_FILE));
let slideChunks = 0;
for (const f of staticFiles.filter((x) => x.endsWith(".js"))) {
  const named = readFileSync(join(OUT, f.slice(1)), "utf8").match(SLIDE_FILE) ?? [];
  if (!named.length) continue;
  slideChunks++;
  const other = named.find((n) => !inShow.has(n));
  if (other) err(`${f} names a page-top picture (${other}) — a client component imports landmarks.g.ts, which is server-only`);
  const loads = routes.filter((r) => r.chunks.some((c) => f.endsWith(c)));
  if (loads.length) err(`${f} names the slideshow's pictures and ${loads.length} page(s) load it at once (${loads[0].route}) — only LandmarksShow may import landmark-slides.g.ts, and only through LandmarksShowLazy`);
}
if (slideChunks > 1) err(`${slideChunks} chunks name the slideshow's pictures — only LandmarksShow may import landmark-slides.g.ts`);

/* ── report ───────────────────────────────────────────────────────────── */
// `all` is the top level of chunks/ only; the app/ subtree is route chunks,
// which are referenced by their own page by construction.
console.log(`audit-js: ${routes.length} routes, ${all.length} shared chunks\n`);
console.log(`  every page pays ${kb(sharedGz)} gzipped in ${shared.size} shared chunks`);
console.log(`  lightest ${routes.at(-1).route} ${kb(routes.at(-1).gz)}   heaviest ${routes[0].route} ${kb(routes[0].gz)}   budget ${BUDGET_KB}K\n`);
const show = routes.filter((r) => !r.route.startsWith("/places/") || r.route === "/places/kuwait-towers/");
for (const r of show.slice(0, 12)) console.log(`  ${kb(r.gz).padStart(7)}  ${r.route}  (${r.gz} B of ${BUDGET_KB * 1024})`);
console.log(
  `\n  on demand, in no page's HTML: ${kb(onDemandGz)} in ${onDemand.length} files` +
    (mapChunks.length ? `  — the live map is ${kb(mapGz)} of it` : "") +
    (widgetFiles.length ? `\n  شوق's call widget, from this origin: ${kb(widgetGz)} (ceiling ${WIDGET_BUDGET_KB}K)` : "") +
    `\n  none of it precached, so it is paid only by whoever asks for it`
);
if (!maps.length && !withRef.length) console.log(`\n  ✓ no source maps, no sourceMappingURL`);

if (warnings.length) { console.log(""); for (const w of warnings) console.log(`  ⚠ ${w}`); }
if (errors.length) { console.log(""); for (const e of errors) console.log(`  ✗ ${e}`); }
console.log(
  `\n${errors.length} error${errors.length === 1 ? "" : "s"}, ` +
    `${warnings.length} warning${warnings.length === 1 ? "" : "s"}`
);
process.exit(errors.length ? 1 : 0);
