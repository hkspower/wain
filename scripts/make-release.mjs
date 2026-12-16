#!/usr/bin/env node
/**
 * Build a full, versioned export.   npm run release
 *
 * The site is a static export dropped into a document root, and for months
 * nobody could answer the simplest question about it: what is actually up
 * there? The live `index.html` referenced fourteen `/_next/` assets and the
 * `_next` directory did not exist, and there was no way to see that from here
 * or from the server — the file was just an old copy of something.
 *
 * So a release is not only a zip. It writes `build.json` into the export, at a
 * fixed URL, carrying the version, the commit and the build time. Once a
 * release is deployed, `https://www.wainkw.com/build.json` answers the
 * question in one request, from anywhere, with no credentials.
 *
 *   npm run release           build, stamp, archive
 *   npm run release -- --dry  everything except writing the archive
 *
 * The archive is named for the version, so two of them cannot be confused for
 * each other on a desktop full of downloads.
 */
import { execSync, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync,
  copyFileSync,
} from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "out");
const DRY = process.argv.includes("--dry");
const SKIP_BUILD = process.argv.includes("--no-build");

const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const { version } = pkg;

const git = (args, fallback = "unknown") => {
  try {
    return execFileSync("git", args, { cwd: ROOT, encoding: "utf8" }).trim();
  } catch {
    return fallback;
  }
};

const commit = git(["rev-parse", "HEAD"]);
const shortCommit = commit.slice(0, 8);
const branch = git(["rev-parse", "--abbrev-ref", "HEAD"]);
/** Uncommitted work makes a release unreproducible — say so rather than hide it. */
const dirty = git(["status", "--porcelain"], "") !== "";

console.log(`\nwain ${version} — full export`);
console.log(`  commit  ${shortCommit}${dirty ? "  (working tree is dirty)" : ""}`);
console.log(`  branch  ${branch}\n`);

/* ── build ──────────────────────────────────────────────────────────────── */
if (!SKIP_BUILD) {
  // From a clean cache, always. On 7 October a build that reused `.next/cache`
  // after several switches between the free and agent modes compiled /pick
  // with two imports swapped — the calendar button rendered PlaceCard and the
  // cards rendered the calendar — with the build green and the source
  // correct. A clean rebuild of the same tree was right. A release is what
  // goes live, so it pays the few minutes rather than trust the cache.
  rmSync(join(ROOT, ".next"), { recursive: true, force: true });
  console.log("▸ building…");
  execSync("npm run build", { cwd: ROOT, stdio: "inherit" });
} else if (!existsSync(OUT)) {
  console.error("--no-build was passed but out/ does not exist.");
  process.exit(1);
}

/* ── stamp ──────────────────────────────────────────────────────────────── */
const files = [];
(function walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else files.push(p);
  }
})(OUT);

const totalBytes = files.reduce((a, f) => a + statSync(f).size, 0);
const pages = files.filter((f) => f.endsWith("index.html")).length;

/**
 * A fingerprint of the export's contents — path and bytes of every file.
 * Two builds of the same commit produce the same digest, so this is what
 * says "the thing on the server is the thing I built" rather than "the
 * version string in it claims to be".
 *
 * build.json is excluded, and that exclusion is the whole reason the digest
 * means anything. It carries `builtAt`, and it is written into the export
 * itself — so on any run where out/ already held one, the digest hashed a
 * timestamp and came out different for byte-identical builds. The first
 * release printed 72648c7b; a re-run over the same tree printed f94ea0a8, and
 * nothing had changed but the clock. A fingerprint that never repeats cannot
 * verify anything.
 */
const tree = files
  .map((f) => relative(OUT, f).split("\\").join("/"))
  .filter((rel) => rel !== "build.json")
  .sort();
const hash = createHash("sha256");
for (const rel of tree) {
  hash.update(rel);
  hash.update(readFileSync(join(OUT, rel)));
}
const digest = hash.digest("hex").slice(0, 16);

/**
 * Which back end this build carries.
 *
 * The back end's address is read at BUILD time — this is a static export, so
 * it is baked into the bundle and nothing can supply it afterwards. The
 * default is wain's own `/api/wain.php` on the same origin (src/lib/backend.ts);
 * `NEXT_PUBLIC_WAIN_BACKEND=none` ships ordering, the queue and the submission
 * form inert, every page still rendering from the snapshot in places.ts, and
 * says so only on /admin. That is a quiet way to deploy a shop that cannot take
 * an order, so the release records it where build.json can be read from
 * anywhere.
 */
const backendRaw = process.env.NEXT_PUBLIC_WAIN_BACKEND || "/api/wain.php";
const backend = backendRaw === "none"
  ? { api: false, url: null }
  : { api: true, url: backendRaw };

const build = {
  name: "wain",
  version,
  commit,
  branch,
  dirty,
  builtAt: new Date().toISOString(),
  files: files.length,
  pages,
  bytes: totalBytes,
  digest,
  backend,
};
writeFileSync(join(OUT, "build.json"), JSON.stringify(build, null, 2) + "\n");
console.log(`\n▸ stamped out/build.json`);
for (const [k, v] of Object.entries(build)) {
  const shown =
    k === "backend" ? (v.api ? `wain api · ${v.url}` : "none — ordering and the queue are inert") : v;
  console.log(`    ${k.padEnd(9)} ${shown}`);
}

/* ── the things whose absence broke the last deploy ──────────────────────── */
const REQUIRED = [
  ["_next", "the directory the live site is missing — without it every page is unstyled"],
  ["index.html", "the front door"],
  [".htaccess", "carries the deny rules for wain.db and admin.token"],
  ["404.html", "the custom not-found page"],
  ["sw.js", "the service worker"],
  ["manifest.webmanifest", "the installable app manifest"],
  ["robots.txt", "crawl rules"],
  ["sitemap.xml", "the sitemap"],
];
console.log(`\n▸ checking what a deploy needs`);
let missing = 0;
for (const [rel, why] of REQUIRED) {
  const ok = existsSync(join(OUT, rel));
  if (!ok) missing++;
  console.log(`    ${ok ? "✓" : "✗"} ${rel.padEnd(22)} ${ok ? "" : `MISSING — ${why}`}`);
}
if (missing) {
  console.error(`\n${missing} required item(s) missing from the export. Not archiving.`);
  process.exit(1);
}

/* ── archive ────────────────────────────────────────────────────────────── */
const archive = join(ROOT, `wain-${version}.zip`);
if (DRY) {
  console.log(`\n▸ --dry: would write ${relative(ROOT, archive)}`);
} else {
  rmSync(archive, { force: true });
  // -r from inside out/ so paths are relative to the document root, and the
  // dotfiles come along: .htaccess is the whole reason the last deploy was
  // dangerous, and a zip built from the parent directory silently drops it.
  execSync(`cd ${JSON.stringify(OUT)} && zip -qr ${JSON.stringify(archive)} .`, {
    stdio: "inherit",
    shell: "/bin/bash",
  });
  const zipBytes = statSync(archive).size;
  const zipSha = createHash("sha256").update(readFileSync(archive)).digest("hex");
  const sums = join(ROOT, `wain-${version}.zip.sha256`);
  writeFileSync(sums, `${zipSha}  wain-${version}.zip\n`);

  // The archive must contain .htaccess — verified, not assumed, because the
  // failure is silent and puts a live database on the public web.
  const listed = execSync(`unzip -l ${JSON.stringify(archive)}`, { encoding: "utf8" });
  if (!/\s\.htaccess$/m.test(listed)) {
    console.error("\n.htaccess is not in the archive — refusing to hand over a deploy without it.");
    process.exit(1);
  }

  console.log(`\n▸ wrote ${relative(ROOT, archive)}`);
  console.log(`    ${(zipBytes / 1048576).toFixed(2)} MB, ${files.length} files`);
  console.log(`    sha256 ${zipSha.slice(0, 32)}…`);
  console.log(`    checksum written to ${relative(ROOT, sums)}`);
  // The VPS's own deployer takes a file named for the site (wain.zip) from its
  // inbox, so the same bytes are written under that name too. It is
  // git-ignored: nothing needs to go through a repository to reach the server.
  copyFileSync(archive, join(ROOT, "wain.zip"));
  console.log(`    the same archive as wain.zip, the name the VPS deployer reads`);
}

if (!backend.api) {
  console.log(`\n⚠  This build has NO back end (NEXT_PUBLIC_WAIN_BACKEND=none).`);
  console.log(`   A static export bakes that in — nothing can supply it later.`);
  console.log(`   Every page still renders from the catalogue, but ordering, the queue`);
  console.log(`   and the submission form are inert and /admin says so.`);
}

/**
 * This first said «do NOT use hPanel's deploy-static-archive button — it
 * empties the folder first, and wain.db is still live in there». Then wain.db
 * went, a check on 2026-09-03 found 180 files in the docroot and every one of
 * them output of this export, and the line was relaxed to «fine — it currently
 * does hold nothing else».
 *
 * That "currently" was the mistake. It froze one morning's reading into a
 * fact, and a docroot is not a fact: on 2026-09-09 the same check found eight
 * directories that are NOT this export — api, pay, knet, assets, cats, hero,
 * images, fonts — with /api/ alone holding 54 files of a live PHP application
 * (store.php, admin.php, assistant.php, wallet.php and ~25 .sql dumps). Six
 * days turned reassurance into an instruction to delete somebody's back end.
 *
 * So it no longer claims to know. The condition is the whole of the advice,
 * the reader is told to go and look, and the safe option is named first —
 * File Manager's Extract merges, which is what you want in a shared docroot.
 */
console.log(`\nDeploy (the VPS, since 31 October): put wain.zip in the deployer's inbox,`);
console.log(`/srv/deploy/inbox (the FTP server or the panel reaches it). The deployer`);
console.log(`snapshots the live site, copies the files over WITHOUT deleting anything`);
console.log(`(so api/ and storage/ survive), regenerates the CSP and rebuilds only the`);
console.log(`wain container. /srv/deploy/deploy.log says "wain rebuilt" when it is done;`);
console.log(`an empty file named rollback-wain in the inbox restores the last snapshot.`);
console.log(`Nothing goes through GitHub: do not commit the archive.`);
console.log(`\nThe old shared-hosting routes (File Manager Extract, deploy:plan, hPanel's`);
console.log(`"deploy static archive") target a docroot that is no longer on the account.`);
/**
 * This used to end by naming `curl -s .../build.json` as the confirmation.
 * That is a root file, and on 2026-09-09 the root landed while all 232 files
 * in subdirectories did not — the digest read ${digest.slice(0, 4)}… correct while the site
 * had no CSS and every route but / was a 404. So the digest is still printed,
 * because it is worth knowing, but it is no longer offered as the check.
 */
console.log(`\nAfterwards: npm run deploy:verify`);
console.log(`It checks ${digest} at the root AND the proof files below it, which deploy:verify lists,`);
console.log(`because a correct root proves only that the root arrived.\n`);
if (dirty) {
  console.log(`Note: built from a dirty working tree, so ${shortCommit} does not`);
  console.log(`fully describe it. Commit first for a reproducible release.\n`);
}
