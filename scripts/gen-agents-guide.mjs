#!/usr/bin/env node
/**
 * Publish what شوق and سالم know: out/data/agents-guide.txt
 *   node scripts/gen-agents-guide.mjs [--out <file>]
 *
 * The two agents know the places from one document ElevenLabs keeps. Until
 * 2 January 2027 it was pinned to a commit, so it moved only when somebody
 * pointed it at a newer one by hand. Nobody did: it was still October's on the
 * day the calls were switched back on, six places had shut since, and in a real
 * call in October she had already sent somebody to one of them.
 *
 * So the site carries the guide itself, made here from the places this build
 * was made from, and ElevenLabs reads it again every day from
 * https://www.wainkw.com/data/agents-guide.txt (the document's auto-sync). A
 * deploy is the whole job now.
 *
 * It is made, not copied from docs/wain-ai-kb.md: a copy is as old as the last
 * time somebody ran `npm run ai:brief`. And `.txt`, not `.md`, because
 * .htaccess denies every .md on the server.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const at = args.indexOf("--out");
const OUT = at >= 0 ? resolve(args[at + 1]) : join(ROOT, "out", "data", "agents-guide.txt");

// Written by the build into an export that is there; on its own it has nothing
// to add to, and making an out/ of one file would look like a build.
if (at < 0 && !existsSync(join(ROOT, "out"))) {
  console.error("gen-agents-guide: no out/ — run `npm run build` first");
  process.exit(1);
}

const tmp = mkdtempSync(join(tmpdir(), "wain-guide-"));
try {
  const made = join(tmp, "guide.txt");
  execFileSync("node", [join(ROOT, "scripts/wain-ai-brief.mjs")], {
    cwd: ROOT,
    env: { ...process.env, WAIN_BRIEF_OUT: join(tmp, "brief.md"), WAIN_KB_OUT: made },
    stdio: ["ignore", "ignore", "inherit"],
  });
  const guide = readFileSync(made, "utf8");

  // A guide that lost its places would be read by both agents within a day,
  // and they would say they know nothing. So it is counted before it ships.
  const slugs = [...readFileSync(join(ROOT, "src/lib/places.ts"), "utf8").matchAll(/^ {4}slug: "([a-z0-9-]+)"/gm)].map((m) => m[1]);
  const lost = slugs.filter((s) => !guide.includes(`\`${s}\``));
  if (!slugs.length || lost.length) throw new Error(`the guide is missing ${lost.length || "every"} place(s): ${lost.join(", ")}`);

  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, guide);
  console.log(`▸ wrote the agents' guide, ${slugs.length} places, ${Math.round(Buffer.byteLength(guide) / 1024)}K, to ${OUT}`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
