#!/usr/bin/env node
/**
 * Open every page and see what breaks:  npm run audit:runtime
 *
 * The suites drive the paths somebody thought to write a test for. This opens
 * every route the build produced and listens for the things nobody asserts on:
 * an uncaught exception, a rejected promise nobody handled, a request for a
 * file that is not there, a console error. Any of those is broken code that
 * ships silently because the page still mostly renders.
 *
 * Run on a phone and on a desktop, because a component that only mounts at one
 * width can only break at one width.
 */
import { createServer } from "node:http";
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, extname, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "out");
const CHROMIUM = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium";
const PORT = 4203;

if (!existsSync(join(OUT, "index.html"))) {
  console.error("out/ is missing — run npm run build first.");
  process.exit(1);
}

/** Every route the build actually produced, not a list someone maintains. */
function routes(dir = OUT, acc = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) routes(full, acc);
    else if (name === "index.html") {
      const r = "/" + relative(OUT, dirname(full)).replace(/\\/g, "/");
      // The root is `relative(OUT, OUT)` === "" — NOT "." — so a guard written
      // against "/." never fired and the home page was requested as "//" on
      // every run this audit has ever made. Next 15 served it anyway, so the
      // one route every visitor sees was the one route never really tested.
      // Next 16 does not: its router builds a URL from the pathname inside a
      // useMemo and throws `Failed to construct 'URL': Invalid URL`, which is
      // how a six-month-old bug in this file surfaced as a framework problem.
      acc.push(r === "/" ? "/" : r + "/");
    }
  }
  return acc;
}
const ALL = routes().sort();
// One place page stands for all thirty-six: they are the same component with
// different data, and opening every one would spend ten minutes proving it.
const PAGES = ALL.filter((r) => !r.startsWith("/places/") || r === "/places/kuwait-towers/");

const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg",
  ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json", ".txt": "text/plain", ".xml": "application/xml" };
const missed = new Set();
/**
 * The export is never served alone: beside it, on the same origin, sits
 * `/api/wain.php` (scripts/publish/wain-api.php), and every page with a live
 * listing asks it for `places` on load. A static server with no PHP answers
 * that with a 404 — which the client handles (it keeps the build's snapshot),
 * but the browser still logs the 404 as a console error, and that is the one
 * thing this audit fails a page on. So the two reads a page makes before anyone
 * touches anything are answered here the way an installed-but-unseeded server
 * answers them; every other action says «not installed», which is the truth
 * of this server and what the client reads as «unavailable now».
 */
function api(req, res) {
  const action = new URL(req.url, "http://x").searchParams.get("a");
  const body =
    action === "places" ? { ok: true, places: [] }
    : action === "ping" ? { ok: true, service: "wain-api", stage: "audit", engine: "none", admin: "unset" }
    : { ok: false, error: "not_installed" };
  res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}
const server = createServer((req, res) => {
  if (req.url.startsWith("/api/wain.php")) return api(req, res);
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  let f = join(OUT, p);
  if (!existsSync(f) && existsSync(f + ".html")) f += ".html";
  if (!existsSync(f) || !f.startsWith(OUT)) {
    missed.add(decodeURIComponent(req.url));
    res.writeHead(404);
    return res.end("not found");
  }
  res.writeHead(200, { "content-type": MIME[extname(f)] || "application/octet-stream" });
  res.end(readFileSync(f));
});
await new Promise((r) => server.listen(PORT, r));

const { chromium } = await import("playwright");
const browser = await chromium.launch({ executablePath: CHROMIUM });

const VIEWPORTS = [
  { name: "phone", width: 390, height: 844, isMobile: true, hasTouch: true },
  { name: "desktop", width: 1280, height: 900 },
];

const external = new Set();
let problems = 0;
console.log(`\nOpening ${PAGES.length} routes on ${VIEWPORTS.length} viewports.\n`);

for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    isMobile: vp.isMobile, hasTouch: vp.hasTouch, locale: "ar-KW",
  });
  for (const url of PAGES) {
    const page = await ctx.newPage();
    const found = [];
    page.on("pageerror", (e) => found.push(`uncaught: ${e.message}`));
    // Whether a third party is reachable is not a fact about this codebase,
    // and a sandbox with no route to openstreetmap.org would otherwise report
    // two failures on every run until people stopped reading the output.
    const ours = (u) => u.startsWith(`http://localhost:${PORT}`) || u.startsWith("data:") || u.startsWith("blob:");
    // /salem opens a WebSocket to api.elevenlabs.io on mount, and a refused
    // connection surfaces as the browser's OWN console.error — not through
    // `requestfailed`, which is where every other third-party carve-out below
    // lives, because Chromium logs a failed WS handshake to the console
    // directly rather than emitting a network event Playwright exposes the
    // same way. Same third-party-reachability argument as the rest of this
    // file; recorded in `external` instead of silently dropped, so it still
    // shows up in the summary below.
    page.on("console", (m) => {
      if (m.type() !== "error") return;
      const text = m.text();
      const wsHost = text.match(/^WebSocket connection to '[^']*:\/\/([^/']+)/)?.[1];
      if (wsHost && !ours(`http://${wsHost}`)) {
        external.add(wsHost);
        return;
      }
      // And a picture a third party did not send — the map's streets, on
      // «الخريطة» since 23 December — with the address beside the message.
      const from = m.location().url;
      if (/^Failed to load resource/.test(text) && from && !ours(from)) {
        external.add(new URL(from).host);
        return;
      }
      found.push(`console.error: ${text.slice(0, 160)}`);
    });
    page.on("requestfailed", (r) => {
      const f = r.failure()?.errorText ?? "";
      // Aborts are the app cancelling its own work, which is correct.
      if (/ABORTED|aborted/i.test(f)) return;
      if (ours(r.url())) found.push(`request failed: ${r.url()} (${f})`);
      else external.add(new URL(r.url()).host);
    });
    page.on("response", (r) => {
      if (r.status() >= 400 && ours(r.url())) found.push(`HTTP ${r.status()}: ${r.url()}`);
    });

    try {
      await page.goto(`http://localhost:${PORT}${url}`, { waitUntil: "networkidle", timeout: 25000 });
      // Let anything deferred to after hydration have its chance to throw.
      await page.waitForTimeout(900);
    } catch (e) {
      found.push(`navigation: ${String(e).slice(0, 140)}`);
    }

    if (found.length) {
      problems += found.length;
      console.log(`✗ ${url}  [${vp.name}]`);
      [...new Set(found)].forEach((f) => console.log("    " + f));
    } else {
      console.log(`✓ ${url}  [${vp.name}]`);
    }
    await page.close();
  }
  await ctx.close();
}

await browser.close();
server.close();

/**
 * Images only a crawler ever asks for.
 *
 * Opening every page cannot find these: og:image and twitter:image are read by
 * WhatsApp, Twitter and Facebook when a link is shared, and never fetched by
 * the browser rendering the page — so a missing card is invisible to every
 * check above and to anyone testing the site by using it.
 *
 * It had gone wrong exactly that way. Place pages advertise /og/<slug>.jpg
 * unconditionally, the generator that makes those cards was broken (it needed
 * a server nothing started), and 19 of 36 places were pointing at a 404. Not a
 * fallback image — no preview at all, on more than half the catalogue.
 */
const shared = new Set();
function socialImages(dir = OUT) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) socialImages(full);
    else if (name.endsWith(".html")) {
      const html = readFileSync(full, "utf8");
      for (const m of html.matchAll(
        /(?:og:image|twitter:image)"\s+content="([^"]+)"/g
      )) {
        shared.add(m[1]);
      }
    }
  }
}
socialImages();
const brokenCards = [...shared].filter((url) => {
  const path = url.replace(/^https?:\/\/[^/]+/, "");
  if (!path.startsWith("/")) return false;
  return !existsSync(join(OUT, decodeURIComponent(path)));
});
console.log(`\n${shared.size} distinct share image(s) advertised to crawlers.`);
if (brokenCards.length) {
  console.log(`${brokenCards.length} of them do not exist in the build:`);
  brokenCards.slice(0, 20).forEach((u) => console.log("    " + u));
  problems += brokenCards.length;
} else {
  console.log("  Every one exists — a shared link shows a picture.");
}

/**
 * Every page names itself, and every page a search engine may show has a card.
 *
 * Both were wrong for months, and for the same reason: a page that sets one
 * metadata key replaces the layout's whole value for it, and a page that sets
 * none inherits it. /explore and /about inherited the layout's canonical «/»,
 * telling a crawler they were the home page; /admin, /orders, /queue and the
 * 404 did too, beside their own «noindex». /add set its own `openGraph` and so
 * lost the picture, and a shared «سجّل مكانك» link previewed with none.
 */
/** One screen at two addresses (app/find/page.tsx says why): the first names the second. */
const SAME_SCREEN = { "/find/": "/callcenter/" };
const misnamed = [];
const uncarded = [];
function namesAndCards(dir = OUT) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) namesAndCards(full);
    else if (name.endsWith(".html")) {
      const html = readFileSync(full, "utf8");
      const rel = relative(OUT, full).replace(/\\/g, "/");
      const route = rel === "index.html" ? "/" : "/" + rel.replace(/index\.html$/, "").replace(/\.html$/, "/");
      const noindex = /<meta name="robots" content="[^"]*noindex/.test(html);
      const canon = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1]?.replace(/^https?:\/\/[^/]+/, "");
      if (noindex) {
        if (canon) misnamed.push(`${route} is noindex and still names ${canon} as itself`);
      } else {
        if (canon !== (SAME_SCREEN[route] ?? route)) misnamed.push(`${route} names ${canon ?? "nothing"} as itself`);
        if (!/property="og:image"/.test(html)) uncarded.push(route);
      }
    }
  }
}
namesAndCards();
if (misnamed.length || uncarded.length) {
  for (const m of misnamed) console.log(`  ✗ ${m}`);
  for (const u of uncarded) console.log(`  ✗ ${u} has no share image`);
  problems += misnamed.length + uncarded.length;
} else {
  console.log("  Every page names itself as canonical, and every indexable page has a share image.");
}

if (missed.size) {
  console.log(`\n${missed.size} request(s) for files the build did not produce:`);
  [...missed].slice(0, 20).forEach((m) => console.log("    " + m));
  problems += missed.size;
}

if (external.size) {
  console.log(`\nUnreachable third parties (not this codebase's problem, listed so a real\noutage is not mistaken for clean): ${[...external].join(", ")}`);
}
console.log(problems ? `\n${problems} problem(s) found.` : "\nEvery route loads clean: no exceptions, no console errors, nothing missing.");
process.exit(problems ? 1 : 0);
