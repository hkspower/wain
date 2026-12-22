#!/usr/bin/env node
/**
 * One line of React's own that Next 15 ships without:  runs in `npm run build`.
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
 * August 2025, and so does 15.5.28, the last 15 there is; Next 16 has the fix
 * and costs every page 29K more (CLAUDE.md). So these are React's own lines, put
 * where React put them. MIT, as the rest of that file.
 *
 * It refuses rather than guesses: a Next whose copy is neither the old code nor
 * the fixed one stops the build here. `tests/late-scripts.test.mjs` is the proof
 * in a browser.
 */
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = join(ROOT, "node_modules/next/dist/compiled/react-dom/cjs");

/** The same place in each build of React: what the fiber is called, and its indent. */
const FILES = [
  { file: "react-dom-client.production.js", fiber: "next", pad: "    " },
  { file: "react-dom-client.development.js", fiber: "unitOfWork", pad: "        " },
];

let patched = 0;
for (const { file, fiber, pad } of FILES) {
  const path = join(DIR, file);
  const src = readFileSync(path, "utf8");
  const old = `${pad}case 5:\n${pad}  resetHooksOnUnwind(${fiber});\n${pad}default:\n`;
  const fixed = `${pad}case 5:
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
`;
  if (src.includes(fixed)) continue;
  if (src.split(old).length !== 2) {
    console.error(
      `patch-react: ${file} is neither the React this was written for nor one with the fix.\n` +
        `  Next was probably updated. If its React is 19.3 or later the fix is already there:\n` +
        `  run tests/late-scripts.test.mjs on a build without this step, and if it passes, delete the step.`
    );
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
  console.log(`patch-react: ${patched} file(s) given React's own fix for a script that arrives late`);
} else {
  console.log("patch-react: the fix is in place");
}
