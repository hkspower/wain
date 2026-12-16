#!/usr/bin/env node
/**
 * Takes the Pages Router's framework chunk out of the export when nothing
 * loads it:   node scripts/prune-unused-framework.mjs
 *
 * `next build` writes `_next/static/chunks/framework-<hash>.js` (about 214K
 * gzipped, 219K raw) for the Pages Router shell. An App Router export never
 * references it: no page's HTML, payload or script names it, the service
 * worker already leaves it out of the precache, and `audit:js` has warned
 * «referenced by nothing» since the file was first noticed. It still went to
 * the server in every deploy, and into every archive.
 *
 * It is removed only when that is true of THIS build: the file's name and its
 * hash are looked for in every text file under `out/`, and a single mention
 * anywhere keeps it. A framework that starts to use the chunk, or a Next
 * version that renames it, therefore costs nothing but this saving.
 */
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.env.WAIN_OUT || join(ROOT, "out"); // WAIN_OUT: the test's own tree
const CHUNKS = join(OUT, "_next/static/chunks");
const TEXT = /\.(html|txt|js|json|css|map|webmanifest|xml)$/;

if (!existsSync(CHUNKS)) {
  console.log("prune-unused-framework: no export to look at");
  process.exit(0);
}

const frameworks = readdirSync(CHUNKS).filter((n) => /^framework-[0-9a-f]+\.js$/.test(n));
if (frameworks.length === 0) {
  console.log("prune-unused-framework: no framework chunk in this export");
  process.exit(0);
}

const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
const files = walk(OUT).filter((p) => TEXT.test(p));

for (const name of frameworks) {
  const hash = name.replace(/^framework-/, "").replace(/\.js$/, "");
  const own = join(CHUNKS, name);
  const mention = files.find((p) => p !== own && readFileSync(p, "utf8").includes(hash));
  if (mention) {
    console.log(`prune-unused-framework: ${name} is named in ${mention.slice(OUT.length + 1)}: kept`);
    continue;
  }
  const kb = (statSync(own).size / 1024).toFixed(0);
  rmSync(own);
  console.log(`prune-unused-framework: ${name} (${kb}K) is named nowhere: removed`);
}
