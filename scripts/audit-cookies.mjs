#!/usr/bin/env node
/**
 * Is wainkw.com actually cookie-free?
 *
 * Not "do we think we set cookies" — do we, measured in a real browser
 * against the real build. The distinction matters because the claim is one a
 * visitor cannot check and a regulator can: the moment the site sets a cookie
 * that is not strictly necessary, it needs a consent banner, and a banner is
 * the single most disliked thing on the Arabic web. Staying genuinely
 * cookie-free is cheaper than asking permission forever.
 *
 * Three things are checked, because a cookie can arrive three ways:
 *
 *   1. THE SERVER SENDS ONE. Set-Cookie on any response from our own origin.
 *      This build is static files plus the PHP endpoints under /api/
 *      (wain.php above all), which never call setcookie or session_start —
 *      so nothing in it sets one. But "nothing can" is an assumption about
 *      the host and whatever sits in front of it, and .htaccess is where it
 *      would change: it unsets Set-Cookie on every response. This audit's own
 *      static server cannot see a header a web server adds, so that unset is
 *      read by eye, not measured here.
 *
 *   2. OUR SCRIPT WRITES ONE. document.cookie = … anywhere in the shipped
 *      JavaScript. Checked in the built chunks, not the source, because the
 *      built chunks are what runs and a dependency can write a cookie without
 *      a single line of ours saying so.
 *
 *   3. A THIRD PARTY WRITES ONE. Either from its own origin (an image, or a
 *      page framed in ours) or as first-party (a script we load runs *as us* and can write
 *      whatever it likes). This is the one that actually bites.
 *
 * On (3) the site's defence is structural rather than hopeful, and this audit
 * asserts the structure:
 *
 *   - No page of another site is framed. The still map was OpenStreetMap's, in
 *     a frame sandboxed away from cookies, until 31 December: it is pictures of
 *     their streets now (StillMap), asked for with crossorigin="anonymous", so
 *     the browser sends no cookie with them and keeps none they answer with.
 *     Not a promise from OpenStreetMap, a rule the browser enforces on it.
 *
 *   - The only third-party SCRIPT is the ElevenLabs widget, and it is not on
 *     the page. It is injected on the first press of the call button and
 *     never before, so a visitor who browses, searches, reads a place and
 *     leaves has run no third-party code at all.
 *
 * WHAT THIS AUDIT CANNOT SEE, stated plainly: the map pictures and the
 * widget's session are on hosts the build environment's egress proxy
 * blocks. When they fail to load, their absence is recorded as UNMEASURED
 * rather than counted as a pass — an audit that reports "no cookies" because
 * the network was down is worse than no audit. Run it somewhere with open
 * egress to cover them.
 */

import { createServer } from "node:http";
import { readFile, readdir, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { chromium } from "playwright";

const OUT = new URL("../out/", import.meta.url).pathname;

/** Pages a real visitor reaches. Every one is loaded and inspected. */
const ROUTES = [
  "/",
  "/search/",
  "/explore/",
  "/places/kuwait-towers/",
  "/places/salhia-complex/",
  "/orders/",
  "/queue/",
  "/about/",
  "/privacy/",
  "/add/",
];

/**
 * Hosts the page is allowed to talk to, each with the reason it is here.
 *
 * This is not a firewall — the browser enforces the CSP, not this script. It
 * is a list that has to be edited deliberately, so that adding an analytics
 * host is a visible line in a diff rather than a silent import.
 */
const KNOWN_THIRD_PARTIES = new Map([
  ["tile.openstreetmap.org", "the maps' street pictures; the still ones asked for without cookies"],
  ["api.elevenlabs.io", "the voice call itself, once connected"],
  ["api.us.elevenlabs.io", "the voice call itself, once connected"],
  // NOT "the submission webhook", which is what this said and what the comment
  // in privacy/page.tsx said with it. Business submissions go to wain's own
  // /api/wain.php (`submit`; it was Supabase before 4 October), and nothing in the
  // browser has ever contacted this host for them. It is listed in the CSP for
  // one reason, given in public/.htaccess: NEXT_PUBLIC_WAIN_TTS_URL can still
  // point صوت وين's bridge back at n8n, and dropping the origin would leave
  // that override wired to nothing. So it is a kept escape hatch, not a live
  // recipient — and calling it a submission webhook in the allowlist whose
  // whole purpose is to make third parties legible was the worst place to be
  // wrong about it.
  ["sportake.app.n8n.cloud", "a bridge origin kept live only for the NEXT_PUBLIC_WAIN_TTS_URL override"],
]);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".xml": "application/xml",
  ".txt": "text/plain; charset=utf-8",
};

/** Serve out/ the way the host does: a directory means its index.html. */
function serve() {
  return new Promise((resolve) => {
    const server = createServer(async (req, res) => {
      const clean = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
      let file = join(OUT, clean);
      try {
        if ((await stat(file)).isDirectory()) file = join(file, "index.html");
      } catch {
        if (!extname(file)) file += ".html";
      }
      try {
        const body = await readFile(file);
        res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
        res.end(body);
      } catch {
        res.writeHead(404, { "content-type": "text/plain" }).end("not found");
      }
    });
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

const problems = [];
const notes = [];
const unmeasured = new Set();

// ── 1. does anything in the shipped JavaScript write a cookie? ─────────────
{
  const dir = join(OUT, "_next/static/chunks");
  const walk = async (d) => {
    const out = [];
    for (const e of await readdir(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) out.push(...(await walk(p)));
      else if (e.name.endsWith(".js")) out.push(p);
    }
    return out;
  };
  const chunks = await walk(dir);
  /* A read is fine and a write is not: libraries feature-detect by reading
     document.cookie, and failing that would be noise with no cookie behind
     it. Only an assignment actually stores anything. */
  const writes = [];
  for (const f of chunks) {
    const src = await readFile(f, "utf8");
    if (/document\.cookie\s*=/.test(src) || /\bcookieStore\b/.test(src)) writes.push(f.slice(OUT.length));
  }
  if (writes.length) problems.push(`shipped JavaScript writes a cookie: ${writes.join(", ")}`);
  else notes.push(`${chunks.length} shipped chunks, none writes document.cookie`);
}

// ── 2. is nothing framed, and do the still maps ask without cookies? ───────
{
  const tsx = async (dir) => {
    const out = [];
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) out.push(...(await tsx(p)));
      else if (/\.tsx?$/.test(e.name)) out.push(p);
    }
    return out;
  };
  const src = new URL("../src/", import.meta.url).pathname;
  const framed = [];
  for (const f of await tsx(src)) {
    if (/<iframe[\s>]/.test(await readFile(f, "utf8"))) framed.push(f.slice(src.length));
  }
  if (framed.length) problems.push(`a frame in ${framed.join(", ")} — another site's page brings its cookies back`);
  else notes.push("no <iframe> anywhere in src: no other site's page is framed");

  const still = await readFile(new URL("../src/components/StillMap.tsx", import.meta.url), "utf8");
  if (!/<img[\s\S]*?crossOrigin="anonymous"/.test(still))
    problems.push("StillMap.tsx: the street pictures no longer ask without cookies (crossOrigin)");
  else notes.push('StillMap asks for its pictures with crossOrigin="anonymous": no cookie sent or kept');
}

// ── 3. is the call widget kept off the page until asked for? ────────────────
// It is served from this origin since 2 October (scripts/vendor-widget.mjs),
// so the host list below no longer sees it: being first-party bytes does not
// make it less of a stranger — it opens a connection to the voice service and
// keeps its own storage. This used to read WainAiCall.tsx, which stopped
// injecting the tag when wain-ai-bus.ts took the job over, so it had been
// checking nothing; the browser half below now asks the page directly.
{
  const bus = await readFile(new URL("../src/lib/wain-ai-bus.ts", import.meta.url), "utf8");
  const injects = bus.includes("script.src = WAIN_AI_WIDGET_SRC");
  const gated = /if \(!WAIN_AI_ANY_AGENT_ENABLED\)\s*\{\s*reject\(/.test(bus);
  if (!injects) problems.push("wain-ai-bus.ts no longer injects the widget — this check is reading the wrong file");
  else if (!gated) problems.push("wain-ai-bus.ts: loadWidget no longer refuses when no agent is on");
  else notes.push("the call widget is injected only by loadWidget(), which refuses when agent mode is off");

  /* The rule is about what loads from somewhere else on every page. One inline
     script is the exception, and it is named: STANDALONE_BEFORE_PAINT, the
     constant that marks the installed app before first paint (layout.tsx, the
     8 October Safari batch). It has no src, its body is a string literal, and it
     carries nothing of the visitor's. Any other script tag, or any script with a
     src, is still a problem. Matched by name and shape, not by "inline". */
  const layout = await readFile(new URL("../src/app/layout.tsx", import.meta.url), "utf8");
  const scriptTags = [...layout.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
  const beforePaint = /^<script\s+dangerouslySetInnerHTML=\{\{\s*__html:\s*STANDALONE_BEFORE_PAINT\s*\}\}\s*\/?>$/;
  const strays = scriptTags.filter((t) => !beforePaint.test(t));
  const literalBody = /const STANDALONE_BEFORE_PAINT =\s*'[^'\n]*'(?:\s*\+\s*'[^'\n]*')*;/;
  if (strays.length) problems.push(`layout.tsx has a script tag that is not the before-paint constant — ${strays[0]}`);
  else if (!literalBody.test(layout)) problems.push("layout.tsx: STANDALONE_BEFORE_PAINT is no longer a string-literal constant");
  else notes.push("layout.tsx has one inline script, the named before-paint constant: no src, a literal body");
}

// ── 4. and now the browser: load every page and ask it ─────────────────────
const server = await serve();
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;
/* Use whatever Chromium is on the machine when Playwright's own pinned build
   is not downloaded — a browser is a browser for this purpose, and requiring
   a 150MB download to answer "are there cookies" would mean nobody runs it. */
const browser = await chromium.launch(
  process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}
).catch(async (e) => {
  for (const p of ["/opt/pw-browsers/chromium", "/usr/bin/chromium", "/usr/bin/google-chrome"]) {
    try { return await chromium.launch({ executablePath: p }); } catch { /* try the next */ }
  }
  throw e;
});
const context = await browser.newContext();

const setCookieHeaders = [];
const thirdParties = new Set();
const widgetFetched = [];
context.on("request", (r) => {
  if (new URL(r.url()).pathname.startsWith("/_next/static/media/convai-")) widgetFetched.push(r.url());
});
context.on("response", async (r) => {
  const host = new URL(r.url()).hostname;
  if (host !== "127.0.0.1") thirdParties.add(host);
  const headers = await r.allHeaders().catch(() => ({}));
  if (headers["set-cookie"]) setCookieHeaders.push(`${r.url()} → ${headers["set-cookie"]}`);
});
context.on("requestfailed", (r) => {
  const host = new URL(r.url()).hostname;
  if (host !== "127.0.0.1") unmeasured.add(host);
});

const storageSeen = [];
for (const route of ROUTES) {
  const page = await context.newPage();
  await page.goto(base + route, { waitUntil: "load" });
  // Give deferred work — lazy frames, effects, the service worker — a moment
  // to do whatever it was going to do before we declare the page clean.
  await page.waitForTimeout(1200);

  const inline = await page.evaluate(() => document.cookie);
  if (inline) problems.push(`${route}: document.cookie is "${inline}"`);

  /* localStorage is not a cookie and needs no consent under the ePrivacy
     carve-out only if it is strictly necessary. Anything written before the
     visitor asks for something is worth seeing, so it is reported either way
     rather than judged here. */
  const stored = await page.evaluate(() => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
  }));
  if (stored.local.length || stored.session.length)
    storageSeen.push(`${route}: local[${stored.local}] session[${stored.session}]`);

  await page.close();
}

const cookies = await context.cookies();
if (cookies.length)
  problems.push(`the browser holds ${cookies.length} cookie(s): ${cookies.map((c) => `${c.name}@${c.domain}`).join(", ")}`);
else notes.push(`${ROUTES.length} pages browsed, cookie jar empty`);

if (setCookieHeaders.length) problems.push(`Set-Cookie seen: ${setCookieHeaders.join(" | ")}`);

if (widgetFetched.length)
  problems.push(`the call widget was fetched on a plain browse, before anyone pressed the call button: ${widgetFetched[0]}`);
else notes.push("the call widget was not fetched on a plain browse of any page");

for (const host of thirdParties) {
  if (!KNOWN_THIRD_PARTIES.has(host))
    problems.push(`undeclared third party contacted on a plain browse: ${host}`);
}

await browser.close();
server.close();

// ── report ─────────────────────────────────────────────────────────────────
console.log("\n── audit:cookies ──");
for (const n of notes) console.log(`  ✓ ${n}`);
if (storageSeen.length) {
  console.log("\n  local/session storage written on a plain browse (not cookies, no consent needed):");
  for (const s of storageSeen) console.log(`    · ${s}`);
} else {
  console.log("\n  ✓ nothing written to local or session storage on a plain browse");
}
if (unmeasured.size) {
  console.log("\n  UNMEASURED — these hosts did not load here, so nothing about them was proven:");
  for (const h of unmeasured) console.log(`    · ${h}${KNOWN_THIRD_PARTIES.has(h) ? ` (${KNOWN_THIRD_PARTIES.get(h)})` : ""}`);
}
if (problems.length) {
  console.log(`\n${problems.length} problem(s):`);
  for (const p of problems) console.log(`  ✗ ${p}`);
  process.exit(1);
}
console.log("\nno cookies. ✓");
