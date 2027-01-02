#!/usr/bin/env node
/**
 * Does .htaccess deny anything the site actually ships?   npm run audit:htaccess
 *
 * The deny rules in public/.htaccess exist because the live docroot is full of
 * things that should never have been reachable — backups, scratch output, a
 * zipped copy of the whole site, an installer, and a shell script with the FTP
 * password in it. They are written as filename patterns, and a filename pattern
 * does not know the difference between the server's junk and the export's own
 * files.
 *
 * That is not hypothetical. The first draft of those rules denied `index.txt`,
 * to clear a 92KB dump left by the old app. Next's App Router writes an
 * `index.txt` beside every `index.html` — its prefetch payload — so the rule
 * would have blocked 45 shipped files and broken client-side navigation on
 * every route, in order to tidy one stale file the deploy overwrites anyway.
 *
 * So: every deny pattern is applied to the real build output, and any rule that
 * matches something in out/ fails the run. A rule may only deny what the site
 * does not ship.
 *
 * `<FilesMatch>` and `<Files>` test the BASENAME, not the path — that is what
 * makes a rule like `\.md$` reach into every directory at once, and it is why
 * this checks basenames too.
 */
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const HTACCESS = join(ROOT, "public/.htaccess");
const OUT = join(ROOT, "out");

const errors = [];
const notes = [];

/** Pull every pattern that sits inside a block ending in `Require all denied`. */
function denyPatterns(src) {
  const out = [];
  // <FilesMatch "…"> … </FilesMatch>  and  <Files "…"> … </Files>
  const re = /<Files(Match)?\s+(?:~\s*)?"([^"]+)"\s*>([\s\S]*?)<\/Files(?:Match)?>/g;
  let m;
  while ((m = re.exec(src))) {
    const [, isMatch, pattern, body] = m;
    if (!/Require\s+all\s+denied/i.test(body)) continue;
    out.push({ pattern, regex: !!isMatch || pattern.includes("\\") || pattern.includes("$") });
  }
  return out;
}

if (!existsSync(HTACCESS)) {
  console.error("audit-htaccess: public/.htaccess is missing");
  process.exit(1);
}
// A run with nothing to check against is not a pass: every rule below is held
// against out/, and exiting 0 without it reported «0 problems» for a file that
// had been read by nobody. audit:runtime, which runs before this in `scan`,
// already exits 1 without out/, so nothing that passed before stops passing.
if (!existsSync(OUT)) {
  console.error("audit-htaccess: no out/ — run `npm run build` first");
  process.exit(1);
}

const rules = denyPatterns(readFileSync(HTACCESS, "utf8"));

/* ── the rewrites ──────────────────────────────────────────────────────────
   Two, and only two. The first is the apex redirect (restored 14 October): its
   two conditions are the whole risk, so both are asserted — the bare apex host,
   anchored, so staging and hub never match; and /api/ exempt, because a redirect
   answers a POST by dropping its body. The second (30 December) sends a directory
   asked for without its slash to the https www address; mod_dir's own redirect is
   built as http behind the proxy. It matches only an EXISTING directory, GET and
   HEAD, never /api and never a dot-path, so it is not a catch-all. A third
   RewriteRule anywhere is refused — the header forbids a catch-all, and this file
   is where one would go. */
{
  const src = readFileSync(HTACCESS, "utf8");
  const allRules = [...src.matchAll(/^[ \t]*RewriteRule\b.*$/gm)].length;
  const blocks = [...src.matchAll(/<IfModule mod_rewrite\.c>([\s\S]*?)<\/IfModule>/g)].map((m) => m[1]);
  if (allRules === 0) {
    errors.push("no apex redirect in public/.htaccess — the bare wainkw.com serves a second full copy of the site");
  } else if (allRules !== 2 || blocks.length !== 1) {
    errors.push(
      `public/.htaccess holds ${allRules} RewriteRule line(s) in ${blocks.length} mod_rewrite block(s) — the apex redirect and the directory redirect are the only rewrites allowed`
    );
  } else {
    const b = blocks[0];
    const missing = [];
    if (!/^[ \t]*RewriteEngine\s+On\b/m.test(b)) missing.push("RewriteEngine On");
    if (!/^[ \t]*RewriteCond\s+%\{HTTP_HOST\}\s+\^wainkw\\\.com\$\s+\[NC\]\s*$/m.test(b))
      missing.push("the bare-apex host condition ^wainkw\\.com$ [NC]");
    if (!/^[ \t]*RewriteCond\s+%\{REQUEST_URI\}\s+!\^\/api\/\s*$/m.test(b)) missing.push("the /api/ exemption");
    if (!/^[ \t]*RewriteRule\s+\^\(\.\*\)\$\s+https:\/\/www\.wainkw\.com\/\$1\s+\[L,R=308\]\s*$/m.test(b))
      missing.push("the 308 to https://www.wainkw.com/$1 (the status Traefik answers on the VPS)");
    // The directory redirect (30 December). Each condition closes one way the
    // rule could become the catch-all the header forbids, or a redirect that
    // answers a POST or a dot-path: the www host, GET and HEAD only, /api and
    // dot-paths excluded, and an existing directory only.
    if (!/^[ \t]*RewriteCond\s+%\{HTTP_HOST\}\s+\^www\\\.wainkw\\\.com\$\s+\[NC\]\s*$/m.test(b))
      missing.push("the www host condition ^www\\.wainkw\\.com$ [NC]");
    if (!/^[ \t]*RewriteCond\s+%\{REQUEST_METHOD\}\s+\^\(GET\|HEAD\)\$\s*$/m.test(b))
      missing.push("the GET/HEAD guard (a redirect answers a POST by dropping its body)");
    if (!/^[ \t]*RewriteCond\s+%\{REQUEST_URI\}\s+!\^\/api\$\s*$/m.test(b))
      missing.push("the /api exemption for the directory redirect");
    if (!/^[ \t]*RewriteCond\s+%\{REQUEST_URI\}\s+!\^\/\\\.\s*$/m.test(b)) missing.push("the dot-path exemption");
    if (!/^[ \t]*RewriteCond\s+%\{REQUEST_FILENAME\}\s+-d\s*$/m.test(b))
      missing.push("the existing-directory test -d (without it the rule is a catch-all)");
    if (!/^[ \t]*RewriteRule\s+\^\(\.\*\[\^\/\]\)\$\s+https:\/\/www\.wainkw\.com\/\$1\/\s+\[R=301,L\]\s*$/m.test(b))
      missing.push("the 301 to https://www.wainkw.com/$1/ for a path asked for without its slash");
    if (missing.length) errors.push(`the rewrites have lost ${missing.join("; ")}`);
    else
      notes.push(
        "allowed: two rewrites — the apex redirect (Host-keyed to wainkw.com, exempts /api/) and the www directory redirect to https (existing directories only, GET and HEAD, never /api or a dot-path)"
      );
  }
}

/* ── /shoug and /find ─────────────────────────────────────────────────────────
   The proxy answers /shoug and /find on the VPS, but these lines are what Apache
   answers wherever the proxy does not, and an Apache-built Location is http
   behind it. So every target is absolute https, and an edit that makes one
   relative again fails here.
   /find redirects its own page and nothing under it: the face pictures live at
   /find/…webp and every call screen draws them, so a rule for the directory would
   break them. The rule is run against those pictures, not only read as text. */
{
  const src = readFileSync(HTACCESS, "utf8");
  if (!/^RedirectMatch 301 \^\/shoug\(\/\.\*\)\?\$ https:\/\/www\.wainkw\.com\/callcenter\/\s*$/m.test(src))
    errors.push("the /shoug redirect is not an absolute https://www.wainkw.com/callcenter/ — Apache builds a relative Location as http behind the proxy");
  else notes.push("allowed: /shoug goes to https://www.wainkw.com/callcenter/ (absolute, so never http)");

  const FIND_LINE = /^RedirectMatch 301 \^\/find\(\/index\\\.html\)\?\/\?\$ https:\/\/www\.wainkw\.com\/callcenter\/\s*$/m;
  const FIND = /^\/find(\/index\.html)?\/?$/;
  if (!FIND_LINE.test(src))
    errors.push("the /find redirect is missing, or is not exactly the page-only rule with an absolute https://www.wainkw.com/callcenter/ target");
  else if (["/find", "/find/", "/find/index.html"].every((u) => FIND.test(u))
    && ["/find/shouq-384.webp", "/find/salem-160.webp", "/find/index.txt"].every((u) => !FIND.test(u)))
    notes.push("allowed: /find goes to /callcenter/ — the page only; the face pictures under /find/ are not redirected");
  else errors.push("the /find redirect matches a picture under /find/, or misses the page itself");
}

/* ── the agents' guide ────────────────────────────────────────────────────────
   ElevenLabs reads what شوق and سالم know from /data/agents-guide.txt every day
   (scripts/gen-agents-guide.mjs), and nobody is watching when it does. A build
   that stopped writing the file would leave them on the last one they read; the
   server's bare «text/plain» would leave a reader free to take the Arabic for
   Latin-1, and both agents would know nothing. Neither shows on the site. */
{
  const src = readFileSync(HTACCESS, "utf8");
  const block = (src.match(/<Files "agents-guide\.txt">([\s\S]*?)<\/Files>/) || [])[1] ?? "";
  const missing = [];
  if (!existsSync(join(OUT, "data/agents-guide.txt"))) missing.push("the file itself is not in out/data/");
  if (!/^[ \t]*ForceType "text\/plain; charset=utf-8"\s*$/m.test(block)) missing.push("it is not served as UTF-8 text");
  if (!/^[ \t]*Header set X-Robots-Tag "noindex"\s*$/m.test(block)) missing.push("search engines are not asked to leave it out");
  if (missing.length) errors.push(`/data/agents-guide.txt, which the two agents read every day: ${missing.join("; ")}`);
  else notes.push("allowed: /data/agents-guide.txt ships, as UTF-8 text and out of search engines");
}

/** Every file the export ships, as repo-relative paths. */
async function walk(dir, acc = []) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) await walk(p, acc);
    else acc.push(p.slice(OUT.length + 1));
  }
  return acc;
}
const shipped = await walk(OUT);

/** .htaccess is denied on purpose — Apache never serves it anyway. */
const EXPECTED = new Set([".htaccess"]);

for (const { pattern } of rules) {
  let re;
  try {
    re = new RegExp(pattern);
  } catch {
    errors.push(`pattern is not valid regex: ${pattern}`);
    continue;
  }
  const hits = shipped.filter((f) => re.test(basename(f)) && !EXPECTED.has(f));
  if (hits.length) {
    const shown = hits.slice(0, 5).join(", ");
    errors.push(
      `deny rule /${pattern}/ blocks ${hits.length} shipped file${hits.length === 1 ? "" : "s"}: ` +
        `${shown}${hits.length > 5 ? `, +${hits.length - 5} more` : ""}`
    );
  }
}

/* Every kind of file the export ships has to reach the browser as itself.
   The host's own type table is not this repository's to see, and it is
   older than the web it serves: on 2 October the home hero's .avif came back
   «text/plain» — gzipped as text, cached for an hour — while the .webp beside
   it was «image/webp». Nothing failed; the AVIF is simply the file a modern
   browser picks first, arriving labelled as something else under nosniff.
   So an extension is either one every Apache has typed for decades, or the
   .htaccess types it itself. A new kind of file fails here until one is true. */
{
  const STOCK = new Set(["html", "txt", "js", "css", "json", "xml", "jpg", "jpeg", "png", "gif", "ico", "mp3"]);
  const typed = new Set(
    [...readFileSync(HTACCESS, "utf8").matchAll(/^\s*AddType\s+\S+\s+(.+)$/gm)]
      .flatMap((m) => m[1].trim().split(/\s+/).map((e) => e.replace(/^\./, "").toLowerCase()))
  );
  const exts = new Set(shipped.map((f) => basename(f)).filter((b) => b.includes(".") && !b.startsWith(".")).map((b) => b.split(".").pop().toLowerCase()));
  const untyped = [...exts].filter((e) => !STOCK.has(e) && !typed.has(e)).sort();
  if (untyped.length)
    errors.push(
      `the export ships .${untyped.join(", .")} and public/.htaccess has no AddType for ` +
        `${untyped.length === 1 ? "it" : "them"}. The host serves a type it does not know as ` +
        `text/plain (measured for .avif) — add an AddType line in the mod_mime block.`
    );
  else notes.push(`allowed: every file type the export ships is typed (${[...exts].sort().join(", ")})`);
}

/* Compression has to name the type the HOST gives each file, and hosts disagree.
   Apache 2.4.58 changed its mime.types so .js and .mjs are text/javascript;
   2.4.57 and older, and LiteSpeed, say application/javascript. A filter list
   naming only one stops compressing JavaScript — 62 files, about 3MB raw and
   the biggest compressible class after HTML — the day the host upgrades, and
   nothing fails. .xml is application/xml everywhere, not text/xml. So both
   JavaScript spellings must be in BOTH lists, and application/xml whenever the
   export ships an .xml file. Comments are stripped first: this reads the
   directive, not the prose around it. */
{
  const code = readFileSync(HTACCESS, "utf8").replace(/^[ \t]*#.*$/gm, "");
  const lists = [...code.matchAll(/AddOutputFilterByType[ \t]+(\w+)((?:[^\n]*\\\n)*[^\n]*)/g)].map((m) => ({
    filter: m[1],
    types: new Set(m[2].replace(/\\\n/g, " ").split(/\s+/).filter(Boolean)),
  }));
  const exts = new Set(shipped.map((f) => basename(f)).filter((b) => b.includes(".") && !b.startsWith(".")).map((b) => b.split(".").pop().toLowerCase()));
  const need = [];
  if (exts.has("js") || exts.has("mjs")) need.push("text/javascript", "application/javascript");
  if (exts.has("xml")) need.push("application/xml");
  if (!lists.length) errors.push("public/.htaccess has no AddOutputFilterByType — nothing is compressed");
  for (const { filter, types } of lists) {
    const gone = need.filter((t) => !types.has(t));
    if (gone.length)
      errors.push(
        `${filter} does not list ${gone.join(", ")} in public/.htaccess. Apache 2.4.58+ types .js as ` +
          `text/javascript and older Apache and LiteSpeed as application/javascript, so a list naming ` +
          `one stops compressing JavaScript when the host upgrades — name both. .xml is application/xml.`
      );
  }
  if (lists.length && !errors.some((e) => /does not list/.test(e)))
    notes.push(`allowed: ${lists.map((l) => l.filter).join(" and ")} name both JavaScript types${exts.has("xml") ? " and application/xml" : ""}`);
}

/* expose_php makes PHP add X-Powered-By with its version to every answer
   (on in the php:8.3-apache image, which has no php.ini). The endpoints remove
   it themselves; this is the second layer, and a careless edit that deletes
   the unset must fail here rather than on the live site. Comments are stripped
   first, as above. */
{
  const code = readFileSync(HTACCESS, "utf8").replace(/^[ \t]*#.*$/gm, "");
  const unsets = [...code.matchAll(/^\s*Header\s+(?:always\s+)?unset\s+X-Powered-By\b/gim)].length;
  if (unsets < 2) errors.push(`public/.htaccess unsets X-Powered-By in ${unsets} form(s); it needs both 'always' and plain, or PHP names its version on the normal answers`);
  else notes.push("allowed: X-Powered-By is unset on normal and error answers");
}

/* The rules that matter most are the ones protecting live data. Losing one of
   these to a careless edit is silent and expensive, so they are named.

   wain.db is the OLD app's database (it is not the live one), and wain.sqlite
   is the one /api/wain.php writes today, in WAL mode — so its -wal and -shm
   files sit beside it holding the newest orders. They were not covered until
   31 October: the rule written for SQLite ended at `.sqlite$`. The secrets
   below are what wain.php keeps in storage/; that directory is meant to sit
   OUTSIDE the docroot, but storageDir() tries <docroot>/storage first. */
const MUST_DENY = [
  ["wain.db", "the old app's SQLite database"],
  ["wain.db-wal", "the old database's write-ahead log"],
  ["wain.sqlite", "the back end's database"],
  ["wain.sqlite-wal", "the back end's write-ahead log — recent orders live here"],
  ["wain-staging.sqlite-shm", "the staging database's shared-memory file"],
  ["admin.secret", "the board's password, if storage/ ever sits inside the docroot"],
  ["deploy.secret", "the key that signs a publish, if storage/ ever sits inside the docroot"],
  ["elevenlabs.key", "the voice account's key, if storage/ ever sits inside the docroot"],
  ["db.json", "the MySQL connection settings, if storage/ ever sits inside the docroot"],
  ["admin.token", "the admin panel's bcrypt token hash"],
  ["upload-ftp.sh", "a shell script holding the FTP password in plaintext"],
  ["files.wain.zip", "a zipped copy of the whole site"],
  ["index.bak-300.html", "one of 33 backups of the site at guessable names"],
  ["keys-out.txt", "a saved a=list response — the database's whole key index"],
  ["wain-inst.php", "the old installer"],
  ["package.json", "build configuration that leaked into the web root"],
];
for (const [name, why] of MUST_DENY) {
  const covered = rules.some(({ pattern }) => {
    try { return new RegExp(pattern).test(name); } catch { return false; }
  });
  if (!covered) errors.push(`nothing denies ${name} — ${why}`);
  else notes.push(`denied: ${name} — ${why}`);
}

/* ── the CSP has to know about every host the bundle talks to ───────────────
   connect-src is where a feature goes to die quietly. The n8n speech bridge
   shipped with its host missing from the policy: every call the browser made
   was refused, the site fell back to the robot voice, the deploy log still
   reported «live bridge», and nothing anywhere said why. Nobody edits a CSP
   because they set an environment variable.

   So: every external origin that reaches a shipped chunk must be named in the
   policy, or named here with a reason it needs no directive. The exceptions
   are all things a CSP does not govern — a link the visitor follows, or a
   string in a framework error message that is never fetched. */
const NO_DIRECTIVE_NEEDED = [
  ["https://wa.me", "window.open target — a navigation, not a fetch"],
  // The maps' credit, and «افتحها»: nothing of theirs is framed (31 December).
  ["https://www.openstreetmap.org", "the maps' credit and full-map links, followed as navigations"],
  ["https://www.google.com", "maps directions link, opened as a navigation"],
  // «قوقل كالندر» beside «أضفها للتقويم» (3 October): Google's add-an-event
  // page, an <a target=_blank>; the .ics itself is a blob: made on the page.
  ["https://calendar.google.com", "add-to-calendar link, opened as a navigation"],
  // Appeared in the bundle when the place page became live-editable: the
  // business contact block moved from the server to the client, and its
  // profile link's href moved with it. It is an <a href>, followed as a
  // navigation — connect-src governs fetches and would be the wrong widening.
  ["https://www.instagram.com", "business profile link, followed as a navigation"],
  ["https://developer.mozilla.org", "text inside a Next.js error message"],
  ["https://github.com", "text inside a Next.js error message"],
  ["https://nextjs.org", "text inside a Next.js error message"],
  ["https://react.dev", "text inside a Next.js error message"],
  ["https://www.wainkw.com", "this site — canonical URLs and share links"],
  ["https://schema.org", "JSON-LD vocabulary, never fetched"],
  // Leaflet's own attribution string. The library builds a credit line with a
  // link back to its home page and this site never renders that control — see
  // LiveMap, which draws the data credit itself in Arabic. The URL is a
  // literal in the bundle and nothing ever fetches it.
  ["https://leafletjs.com", "string in Leaflet's unused attribution control"],
];
/* The places' own pages, and what is on: links a visitor follows. Read off the
   data, so a new one needs no line here — and only the two fields that are drawn
   as links, so the address of a source reaching the bundle is still a fault. */
for (const [list, field] of [["place-facts", "website"], ["trends", "url"]]) {
  const data = JSON.parse(readFileSync(join(ROOT, "data", `${list}.json`), "utf8"));
  for (const row of Object.values(data.places ?? data.trends))
    if (row[field]) NO_DIRECTIVE_NEEDED.push([new URL(row[field]).origin, "a place's own page, followed as a navigation"]);
}

/* WHICH directive, not merely somewhere in the policy.
   The first version of this check asked whether the origin appeared anywhere
   in the CSP string, and that is not the question. unpkg was named in both
   script-src and connect-src (it served شوق's widget until 2 October), so
   deleting it from connect-src — precisely the omission that killed the
   speech bridge — left the check green. A policy is
   per-directive and so is the failure. */
const DIRECTIVE = {
  // Both maps' tiles are ordinary <img> (StillMap, and Leaflet's), so img-src:
  // connect-src governs neither, which is why the default below would have been
  // wrong here.
  "https://tile.openstreetmap.org": ["img-src"],
};
// Anything not named above is assumed to be fetched, because that is both the
// common case and the one that fails silently. An origin that turns out to
// need a different directive gets an entry here rather than an exemption.
const DEFAULT_DIRECTIVE = ["connect-src"];

/** `default-src 'self'; connect-src 'self' https://x` → { "connect-src": Set }. */
function parseCsp(policy) {
  const out = {};
  for (const part of policy.split(";")) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name) out[name] = new Set(sources);
  }
  return out;
}
const csp = (readFileSync(join(ROOT, "public/.htaccess"), "utf8")
  .match(/Content-Security-Policy "([^"]+)"/) || [])[1] ?? "";
if (!csp) {
  errors.push("no Content-Security-Policy in public/.htaccess — nothing to check the bundle against");
} else {
  const chunkText = [];
  (function read(dir) {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) read(p);
      else if (e.name.endsWith(".js")) chunkText.push(readFileSync(p, "utf8"));
    }
  })(join(OUT, "_next/static/chunks"));
  // wss:// too: the typed chat opens wss://api.elevenlabs.io from a chunk, and
  // an https-only scan never asked whether connect-src names it — deleting that
  // one source left this audit green while every typed chat was refused.
  const origins = [...new Set(
    chunkText.join("\n").match(/(?:https|wss):\/\/[a-zA-Z0-9.*-]+\.[a-z]{2,}/g) ?? []
  )];
  const excused = new Set(NO_DIRECTIVE_NEEDED.map(([o]) => o));
  // Counted, not subtracted: the exception list names more hosts than any one
  // build happens to contain, so `origins.length - excused.size` reported zero
  // covered origins while quietly covering one.
  const governed = origins.filter((o) => !excused.has(o));
  const parsed = parseCsp(csp);
  // Not an origin, so nothing above can see it: شوق's widget loads its audio
  // processor as a blob: script, which Chromium checks against script-src.
  // Without it the microphone is granted, the socket opens and NO audio is
  // ever sent — and nothing is reported to the page. Measured, not assumed:
  // tests/shouq-widget-csp.test.mjs drives the real widget under this policy.
  if (!parsed["script-src"]?.has("blob:"))
    errors.push(
      "script-src has no blob: in public/.htaccess. شوق's widget loads its AudioWorklet from a " +
        "blob: URL and Chromium checks that against script-src, not worker-src — without it a " +
        "granted microphone streams nothing and the page is told nothing."
    );
  else notes.push("allowed: script-src carries blob: — the widget's AudioWorklet loads from a blob: URL");
  /** Is `origin` named in every directive it needs? Returns the missing ones. */
  const missing = (origin) =>
    (DIRECTIVE[origin] ?? DEFAULT_DIRECTIVE).filter((d) => !parsed[d]?.has(origin));
  for (const origin of governed) {
    const gaps = missing(origin);
    if (!gaps.length) continue;
    errors.push(
      `${origin} is in the shipped JavaScript but missing from ${gaps.join(" and ")} ` +
        `in public/.htaccess. The browser will refuse the request and say nothing the ` +
        `site can see — add the origin to that directive. If it is only a link or a ` +
        `string, add it to NO_DIRECTIVE_NEEDED in this file with the reason; if it ` +
        `belongs in a different directive, say which one in DIRECTIVE.`
    );
  }
  /* And the other direction: a host the policy allows that nothing shipped
     ever reaches. Supabase sat in img-src and connect-src (https and wss) for
     days after the back end moved to /api/wain.php and the package was
     uninstalled, and n8n's host after the speech bridge left it. A dead
     allowance costs nothing until the day that host serves something hostile —
     then it is a door the site holds open for no feature at all. The widget is
     a file in _next/static/media, not a chunk, so it is read too; a free build
     ships no widget, which is why its hosts are named below rather than
     assumed. */
  const mediaDir = join(OUT, "_next/static/media");
  const shippedText = chunkText.join("\n") + "\n" + (existsSync(mediaDir)
    ? readdirSync(mediaDir).filter((n) => n.endsWith(".js"))
        .map((n) => readFileSync(join(mediaDir, n), "utf8")).join("\n")
    : "");
  const WIDGET_ONLY = [
    // The call widget's orb texture; the widget ships only in an agent build.
    "https://storage.googleapis.com/eleven-public-cdn/images/",
    // The resampler the widget loads where the audio rates differ (.htaccess).
    "https://cdn.jsdelivr.net/npm/@alexanderolsen/libsamplerate-js@2.1.2/dist/libsamplerate.worklet.js",
    // The widget's US endpoints; the site's own typed chat uses api.elevenlabs.io.
    "https://api.us.elevenlabs.io",
    "wss://api.us.elevenlabs.io",
    // The widget's `global` entry: its file names it and no session dials it,
    // because the element sets no server-location. The warm-up moved to the US
    // host in commit b3795c82, so a free build reaches this host nowhere. Kept in
    // the policy until the owner decides whether to drop it from connect-src
    // and media-src (CLAUDE.md, 31 October item 6 and the round-two record).
    "https://api.elevenlabs.io",
  ];
  const used = (source) => {
    const m = source.match(/^(https|wss):\/\/(\*\.)?([^/]+)/);
    if (!m) return true;
    const [, scheme, wild, host] = m;
    if (!wild) return shippedText.includes(`${scheme}://${host}`) || WIDGET_ONLY.includes(source);
    return new RegExp(`${scheme}://([a-z0-9-]+\\.)+${host.replace(/\./g, "\\.")}`).test(shippedText);
  };
  for (const [directive, sources] of Object.entries(parsed)) {
    for (const source of sources) {
      if (!/^(https|wss):\/\//.test(source) || used(source)) continue;
      errors.push(
        `${source} is allowed in ${directive} but nothing shipped reaches it. Remove it from ` +
          `public/.htaccess, or, if a feature outside the chunks needs it, name it here with the reason.`
      );
    }
  }
  // Only claim coverage when it is true. Printing «covers all» beside an
  // uncovered origin is the checker contradicting itself in the same output.
  if (governed.every((o) => !missing(o).length))
    notes.push(
      `allowed: CSP names all ${governed.length} bundled origin(s) in the directives they need: ` +
        governed.map((o) => `${o} (${(DIRECTIVE[o] ?? DEFAULT_DIRECTIVE).join(", ")})`).join("; ")
    );
}

console.log(`audit-htaccess: ${rules.length} deny rules, ${shipped.length} files in out/\n`);
// Each note says what it is — this list mixes «denied» rules with the «allowed»
// CSP origins, and one shared prefix labelled the second kind as the first.
for (const n of notes) console.log(`  ✓ ${n}`);
if (errors.length) {
  console.log("");
  for (const e of errors) console.log(`  ✗ ${e}`);
}
console.log(
  `\n${errors.length ? "✗" : "✓"} ${errors.length} problem${errors.length === 1 ? "" : "s"}` +
    (errors.length ? "" : " — every deny rule misses the export, and every name in MUST_DENY is still denied")
);
process.exit(errors.length ? 1 : 0);
