#!/usr/bin/env node
/**
 * Two faults Next 15 ships with, put right in its own files:  runs in
 * `npm run build`.
 *
 * ## A script that arrives late (React)
 *
 * React #418 («the server's HTML didn't match») came up a handful of times in
 * the browser suites, on four different pages, and never twice in the same
 * place. It is not random (22 December). When React first looks at a page and
 * one of the page's script files has not arrived, it stops on the element whose
 * child is in that file, waits, and tries the element again — from the element's
 * FIRST CHILD, because it had already stepped inside. Nothing matches, so it
 * throws the page away and draws all of it again. One file trailing the rest by
 * 60ms is enough, which is any phone on a weak line.
 *
 * React fixed it: 19.3 steps back out before it tries again
 * (`replaySuspendedUnitOfWork`, host components). Next 15.5 carries a copy from
 * August 2025, in every release up to 15.5.31 (1 January 2027); Next 16 has the
 * fix and costs every page 29K more (CLAUDE.md). So these are React's own
 * lines, put where React put them. MIT, as the rest of that file.
 * `tests/late-scripts.test.mjs` is the proof in a browser.
 *
 * ## A page that does not arrive (the router)
 *
 * A static export's router fetches /places/x/index.txt, and when that request
 * drops it sends the browser to the address it fetched: one lost request on a
 * weak line, and the visitor was reading a page of raw code (23 December). The
 * same file already has the function that takes the file's name off, and uses it
 * for every other way a request can end. `tests/one-app.test.mjs` drops one.
 *
 * It refuses rather than guesses: a Next whose copy is neither the old code nor
 * the fixed one stops the build here.
 */
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), "..");
const NEXT = join(ROOT, "node_modules/next/dist");

/** React, the same place in each build of it: what the fiber is called, and its indent. */
const react = (file, fiber, pad) => ({
  file: `compiled/react-dom/cjs/${file}`,
  old: `${pad}case 5:\n${pad}  resetHooksOnUnwind(${fiber});\n${pad}default:\n`,
  fixed: `${pad}case 5:
${pad}  resetHooksOnUnwind(${fiber});
${pad}  var fiber = ${fiber};
${pad}  fiber === hydrationParentFiber &&
${pad}    (isHydrating
${pad}      ? (popToNextHostParent(fiber),
${pad}        5 === fiber.tag &&
${pad}          null != fiber.stateNode &&
${pad}          (nextHydratableInstance = fiber.stateNode))
${pad}      : (popToNextHostParent(fiber), (isHydrating = !0)));
${pad}default:
`,
  unknown: "If its React is 19.3 or later the fix is already there:\n  run tests/late-scripts.test.mjs on a build without this part, and if it passes, delete the part.",
});
const router = (file, name) => ({
  file: `${file}client/components/router-reducer/fetch-server-response.js`,
  old: "            flightData: url.toString(),\n",
  fixed: `            flightData: ${name}(url).toString(),\n`,
  unknown: "If a dropped request opens the page without this part (tests/one-app.test.mjs), delete the part.",
});
const FAULTS = [
  react("react-dom-client.production.js", "next", "    "),
  react("react-dom-client.development.js", "unitOfWork", "        "),
  router("", "(0, _routeparams.urlToUrlWithoutFlightMarker)"),
  router("esm/", "urlToUrlWithoutFlightMarker"),
];

let patched = 0;
for (const { file, old, fixed, unknown } of FAULTS) {
  const path = join(NEXT, file);
  const src = readFileSync(path, "utf8");
  if (src.includes(fixed)) continue;
  if (src.split(old).length !== 2) {
    console.error(`patch-next: ${file} is neither the code this was written for nor the code with the fix.\n  Next was probably updated. ${unknown}`);
    process.exit(1);
  }
  // A new file, not the old one rewritten: node_modules is hard-linked between
  // working copies, and writing in place would change the others under them.
  writeFileSync(`${path}.tmp`, src.replace(old, () => fixed));
  renameSync(`${path}.tmp`, path);
  patched++;
}

if (patched) {
  // webpack takes a package as unchanged while its version is, so a build kept
  // from before this ran would go on using the old file.
  rmSync(join(ROOT, ".next/cache"), { recursive: true, force: true });
  console.log(`patch-next: ${patched} file(s) put right`);
} else {
  console.log("patch-next: the fixes are in place");
}
