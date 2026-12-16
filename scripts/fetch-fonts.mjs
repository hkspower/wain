#!/usr/bin/env node
// The site's fonts, as files in the repository.
//
//   node scripts/fetch-fonts.mjs          download and regenerate
//   node scripts/fetch-fonts.mjs --check  fail if a file or the CSS is missing
//
// WHY THIS EXISTS. The fonts used to come through next/font/google, which
// downloads them from fonts.googleapis.com and fonts.gstatic.com at BUILD
// time. On Hostinger's build server that request fails, and the whole
// deployment with it ("Cannot read properties of null (reading '1')" while
// next/font parsed an error page; the 15 December build). A build that
// depends on a third party's server being reachable from the build
// machine is a build that can fail for reasons nobody in this repository
// can fix, so the files are now committed and the build needs no network
// for type.
//
// WHAT IT WRITES
//   src/app/fonts/files/*.woff2   one file per face and subset
//   src/app/fonts/fonts.css       @font-face rules (with the unicode-range
//                                 Google publishes, so the latin and arabic
//                                 files of one family are chosen by
//                                 character) and the --ff-* variables
//
// next/font/local was not used because it cannot express unicode-range,
// and Alexandria is two files (latin and arabic) of one family.
//
// The variable names are the ones next/font/google set on <html>
// (--ff-sans, --ff-display, ...), so globals.css, which composes the real
// stacks from them, is unchanged. Each variable is now the family's plain
// name; globals.css already lists the same names after it.
//
// Licences: every family here is under the SIL Open Font License 1.1.
// See src/app/fonts/README.md.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DIR = "src/app/fonts";
const FILES = join(DIR, "files");
const CHECK = process.argv.includes("--check");

// family: Google Fonts family name. query: the css2 axis spec. subsets: the
// comment labels in Google's CSS to keep, which are the subsets the site
// asked next/font for, plus the `latin` slice of each Arabic family: next/font
// declared every slice Google lists (only the requested ones were preloaded),
// and an Arabic family's latin slice is what sets the spaces, digits and
// punctuation inside Arabic text. Without it those characters fell through to
// the next family in the stack and the Arabic pages re-wrapped.
// variable: the CSS custom property. fallback: the
// metric-matched stand-in face next/font used to build for each family: a
// local system font scaled and re-spaced to the web font's metrics, so
// characters the web font does not cover (spaces, digits and punctuation
// next to Arabic glyphs, whose unicode-range excludes them) and the moment
// before the file arrives are set at the right width and height instead of
// in whichever family comes next. Copied from the CSS the previous build
// emitted, so the pages lay out exactly as they did.
const FAMILIES = [
  { family: "Plus Jakarta Sans", fallback: { local: "Arial", ascent: "98.88%", descent: "21.15%", adjust: "104.98%" }, query: "Plus+Jakarta+Sans:wght@200..800", subsets: ["latin"], variable: "--ff-sans" },
  {
    family: "Barlow Condensed",
    fallback: { local: "Arial", ascent: "130.73%", descent: "26.15%", adjust: "76.49%" },
    query: "Barlow+Condensed:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500;1,600;1,700",
    subsets: ["latin"],
    variable: "--ff-display",
  },
  { family: "IBM Plex Sans Arabic", fallback: { local: "Arial", ascent: "107.25%", descent: "41.02%", adjust: "101.17%" }, query: "IBM+Plex+Sans+Arabic:wght@400;500;600;700", subsets: ["arabic", "latin"], variable: "--ff-arabic" },
  { family: "Cairo", fallback: { local: "Arial", ascent: "137.65%", descent: "60.32%", adjust: "94.66%" }, query: "Cairo:wght@700;900", subsets: ["arabic", "latin"], variable: "--ff-arabic-display" },
  { family: "Dela Gothic One", fallback: { local: "Arial", ascent: "88.25%", descent: "21.91%", adjust: "131.45%" }, query: "Dela+Gothic+One", subsets: ["latin"], variable: "--ff-poster" },
  { family: "Reem Kufi", fallback: { local: "Arial", ascent: "113.51%", descent: "41.28%", adjust: "96.90%" }, query: "Reem+Kufi:wght@700", subsets: ["arabic", "latin"], variable: "--ff-arabic-poster" },
  { family: "Noto Naskh Arabic", fallback: { local: "Times New Roman", ascent: "91.43%", descent: "54.22%", adjust: "116.92%" }, query: "Noto+Naskh+Arabic:wght@400;700", subsets: ["arabic", "latin"], variable: "--ff-arabic-sign" },
  { family: "Big Shoulders", query: "Big+Shoulders:wght@600;700;800", subsets: ["latin"], variable: "--ff-site-display" },
  { family: "Geist Mono", fallback: { local: "Arial", ascent: "74.67%", descent: "21.92%", adjust: "134.59%" }, query: "Geist+Mono:wght@100..900", subsets: ["latin"], variable: "--ff-site-mono" },
  { family: "Alexandria", fallback: { local: "Arial", ascent: "86.13%", descent: "22.33%", adjust: "112.38%" }, query: "Alexandria:wght@100..900", subsets: ["latin", "arabic"], variable: "--ff-alexandria" },
];

// The User-Agent next/font/google itself sends (fetch-resource.js in the
// compiled @next/font), so these are the same files the site was served
// before they were committed. Google chooses the font build from the
// User-Agent: a newer Chrome gets a different, larger IBM Plex Sans Arabic
// whose widths differ by a few percent, which re-wrapped the Arabic pages.
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/104.0.0.0 Safari/537.36";
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

if (CHECK) {
  const problems = [];
  if (!existsSync(join(DIR, "fonts.css"))) problems.push("src/app/fonts/fonts.css is missing");
  else {
    const css = readFileSync(join(DIR, "fonts.css"), "utf8");
    for (const m of css.matchAll(/url\("\.\/files\/([^"]+)"\)/g)) {
      if (!existsSync(join(FILES, m[1]))) problems.push(`fonts.css names a file that is not there: files/${m[1]}`);
    }
    for (const f of FAMILIES) if (!css.includes(`font-family: "${f.family}"`)) problems.push(`fonts.css has no face for ${f.family}`);
  }
  if (problems.length) {
    console.log(problems.map((p) => "  " + p).join("\n"));
    process.exit(1);
  }
  console.log(`${FAMILIES.length} families, every file present.`);
  process.exit(0);
}

rmSync(FILES, { recursive: true, force: true });
mkdirSync(FILES, { recursive: true });
const byUrl = new Map(); // gstatic url -> local file name
const faces = [];

for (const f of FAMILIES) {
  const res = await fetch(`https://fonts.googleapis.com/css2?family=${f.query}&display=swap`, { headers: { "user-agent": UA } });
  if (!res.ok) {
    console.error(`${f.family}: Google Fonts answered ${res.status}`);
    process.exit(2);
  }
  const css = await res.text();
  // Google's CSS is `/* subset */ @font-face { ... }` repeated.
  const blocks = [...css.matchAll(/\/\*\s*([a-z0-9-]+)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g)];
  let kept = 0;
  for (const [, subset, body] of blocks) {
    if (!f.subsets.includes(subset)) continue;
    const get = (p) => body.match(new RegExp(`${p}:\\s*([^;]+);`))?.[1].trim();
    const url = body.match(/url\((https:[^)]+\.woff2)\)/)?.[1];
    const style = get("font-style") ?? "normal";
    const weight = get("font-weight") ?? "400";
    const range = get("unicode-range");
    if (!url) continue;
    if (!byUrl.has(url)) {
      const name = `${slug(f.family)}-${subset}-${createHash("sha1").update(url).digest("hex").slice(0, 8)}.woff2`;
      const file = await fetch(url);
      if (!file.ok) {
        console.error(`${f.family}: ${url} answered ${file.status}`);
        process.exit(2);
      }
      writeFileSync(join(FILES, name), Buffer.from(await file.arrayBuffer()));
      byUrl.set(url, name);
    }
    faces.push({ family: f.family, subset, style, weight, range, file: byUrl.get(url) });
    kept++;
  }
  console.log(`${f.family.padEnd(22)} ${kept} faces`);
  if (!kept) {
    console.error(`${f.family}: none of ${f.subsets.join(", ")} found in Google's CSS`);
    process.exit(2);
  }
}

const out = [
  "/* Generated by scripts/fetch-fonts.mjs. Do not edit: run the script. */",
  "/* Every family is SIL Open Font License 1.1; see README.md. */",
  "",
];
for (const f of faces) {
  out.push(
    `/* ${f.family} ${f.subset} */`,
    "@font-face {",
    `  font-family: "${f.family}";`,
    `  font-style: ${f.style};`,
    `  font-weight: ${f.weight};`,
    "  font-display: swap;",
    `  src: url("./files/${f.file}") format("woff2");`,
    ...(f.range ? [`  unicode-range: ${f.range};`] : []),
    "}",
    "",
  );
}
for (const f of FAMILIES) {
  if (!f.fallback) continue;
  out.push(
    `/* ${f.family} fallback */`,
    "@font-face {",
    `  font-family: "${f.family} Fallback";`,
    `  src: local("${f.fallback.local}");`,
    `  ascent-override: ${f.fallback.ascent};`,
    `  descent-override: ${f.fallback.descent};`,
    "  line-gap-override: 0.00%;",
    `  size-adjust: ${f.fallback.adjust};`,
    "}",
    "",
  );
}
out.push(
  ":root {",
  ...FAMILIES.map((f) => `  ${f.variable}: "${f.family}"${f.fallback ? `, "${f.family} Fallback"` : ""};`),
  "}",
  "",
);
writeFileSync(join(DIR, "fonts.css"), out.join("\n"));
const total = [...byUrl.values()].length;
console.log(`\n${faces.length} faces from ${total} files -> ${DIR}/fonts.css`);
