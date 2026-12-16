#!/usr/bin/env node
/**
 * scripts/prune-unused-framework.mjs:   node tests/prune-framework.test.mjs
 *
 * It may delete the Pages Router's framework chunk only when nothing in the
 * export names it. Three trees: an unreferenced chunk goes, one that a page
 * names stays, and an export with no such chunk is left alone.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { makeCheck } from "./harness/check.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = join(ROOT, "scripts/prune-unused-framework.mjs");
const { ok, fails, counts } = makeCheck();

function tree(setup) {
  const out = mkdtempSync(join(tmpdir(), "wain-prune-"));
  mkdirSync(join(out, "_next/static/chunks"), { recursive: true });
  setup(out, join(out, "_next/static/chunks"));
  return out;
}
const run = (out) => execFileSync("node", [SCRIPT], { env: { ...process.env, WAIN_OUT: out }, encoding: "utf8" });

const NAME = "framework-0123456789abcdef.js";

const a = tree((out, chunks) => {
  writeFileSync(join(chunks, NAME), "x".repeat(2000));
  writeFileSync(join(out, "index.html"), "<html><script src=\"/_next/static/chunks/main-app-1.js\"></script></html>");
});
const said = run(a);
ok("an unreferenced framework chunk is removed", !existsSync(join(a, "_next/static/chunks", NAME)), said);
ok("and it says so", /removed/.test(said), said);
ok("a second run is a no-op", /no framework chunk/.test(run(a)));
rmSync(a, { recursive: true, force: true });

for (const [label, where] of [["a page", "index.html"], ["another chunk", "_next/static/chunks/app.js"], ["the service worker", "sw.js"]]) {
  const b = tree((out, chunks) => {
    writeFileSync(join(chunks, NAME), "x".repeat(2000));
    writeFileSync(join(out, where), `load("/_next/static/chunks/${NAME}")`);
  });
  const kept = run(b);
  ok(`a chunk named by ${label} is kept`, existsSync(join(b, "_next/static/chunks", NAME)) && /kept/.test(kept), kept);
  rmSync(b, { recursive: true, force: true });
}

const c = tree(() => {});
ok("an export with no framework chunk is left alone", /no framework chunk/.test(run(c)));
rmSync(c, { recursive: true, force: true });

console.log(`\n${counts.pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
