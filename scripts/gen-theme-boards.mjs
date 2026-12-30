#!/usr/bin/env node
/**
 * The theme, as canvas artboards:  npm run design:boards
 *
 * Writes design/Palette.dc.html, design/Type.dc.html and design/Surfaces.dc.html
 * — the theme, and the logo on the grounds it lands on — straight from
 * `src/app/theme.css` and `src/components/WainLogo.tsx`.
 *
 * GENERATED, for the reason gen-design-system.mjs already gives about the icon
 * set: a specification that is a hand-copy goes on looking authoritative after
 * it stops being true. This repository has now been bitten by that twice in one
 * day — `design/canvas.json` claimed the canvas mark was the component's when
 * its «؟» had been quietly redrawn, and `PlaceArt.tsx` carried a measured safe
 * box for a hero size that no longer existed. Ninety hex values retyped into an
 * artboard would be the third.
 *
 * So these three boards trace real values and nothing else. The four hand-drawn
 * boards beside them (Main, AppMark, Mono, Placements) are a study of the mark
 * the site had until 22 December; this script never touches them.
 *
 *   --check   compare only, write nothing, exit 1 if the boards are stale.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { logoPin, logoWord } from "./lib/logo.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
// theme.css holds the whole @theme block — colours through shadows — split
// out of globals.css. This script only ever wanted tokens, so it reads the
// file that is now only tokens.
const CSS = readFileSync(join(ROOT, "src/app/theme.css"), "utf8");
const CHECK = process.argv.includes("--check");

/* ── read the tokens ─────────────────────────────────────────────────────── */

const tokens = new Map();
for (const m of CSS.matchAll(/^\s*--([a-z0-9-]+):\s*([^;]+);/gim)) {
  tokens.set(m[1], m[2].trim());
}
const colour = (name) => {
  const v = tokens.get(`color-${name}`);
  if (!v) throw new Error(`gen-theme-boards: --color-${name} is gone from theme.css`);
  return v.replace(/\/\*.*$/, "").trim();
};

/** Ramps in the order the site thinks about them, not alphabetically. Each note
 *  is that colour's one job, as theme.css puts it. */
const RAMPS = [
  { id: "sand", note: "the page, panels and dividers; gold from 400", steps: [50, 100, 200, 300, 400, 500, 600, 700, 800, 900] },
  { id: "sea", note: "water, and the one big box on a page", steps: [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] },
  { id: "sun", note: "what is chosen or pointed at, and the ground behind a drawing", steps: [50, 100, 200, 300, 400, 500, 600, 700, 800, 900] },
  { id: "coral", note: "the logo, the map pins and what went wrong", steps: [50, 100, 200, 300, 400, 500, 600, 700, 800, 900] },
  { id: "palm", note: "placing a call, and a job done", steps: [400, 500, 600, 700, 800] },
  { id: "ink", note: "what is written, and what you press", steps: [400, 500, 600, 700, 800, 900] },
];

/** The type scale, px and leading, as the site declares it. */
const REM = 16;
const px = (v) => Math.round(parseFloat(v) * (v.includes("rem") ? REM : 1));
const STEPS = ["2xs", "xs", "sm", "base", "lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl"];
const DEFAULT_PX = { xs: 12, sm: 14, base: 16, lg: 18, xl: 20 };
const scale = STEPS.map((s) => ({
  name: s,
  size: tokens.has(`text-${s}`) ? px(tokens.get(`text-${s}`)) : DEFAULT_PX[s],
  leading: tokens.get(`text-${s}--line-height`) ?? "—",
}));

/* ── the logo, from the component rather than retyped ────────────────────── */

/** The word at its smallest, and the pin beside it at the size a tab bar has. */
const mark = (on) => `${logoWord(88, on)}
        ${logoWord(56, on)}
        ${logoPin(24, on)}`;

/* ── the boards ──────────────────────────────────────────────────────────── */

const HEAD = `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Rubik:wght@400;600;700&display=swap">
  <style>
    body { margin: 0; font-family: "Rubik", system-ui, sans-serif; }
    .lbl { font-size: 12px; font-weight: 600; letter-spacing: 0.12em; text-transform: uppercase; color: ${colour("ink-400")}; }
    .cap { font-size: 13px; color: ${colour("ink-500")}; line-height: 1.6; }
    .hex { font-size: 9px; color: ${colour("ink-400")}; font-variant-numeric: tabular-nums; }
  </style>
</helmet>
`;
const FOOT = `</x-dc>
<script data-dc-script data-props='{}'>
class Component extends DCLogic {
  renderVals() { return {}; }
}
</script>
</body>
</html>
`;
const sheet = (w, h, inner) =>
  `${HEAD}
<div style="width:${w}px; height:${h}px; background:${colour("sand-50")}; box-sizing:border-box; padding:48px 56px; display:flex; flex-direction:column; gap:26px;">
${inner}
</div>
${FOOT}`;

const heading = (label, line) =>
  `  <div style="display:flex; flex-direction:column; gap:8px;">
    <span class="lbl">${label}</span>
    <span class="cap" style="max-width:62ch;">${line}</span>
  </div>`;

/* Palette ------------------------------------------------------------------ */
const palette = sheet(1180, 870,
  [heading("Palette · مسمّيات الألوان",
    "Every value below is read from <code>theme.css</code> at generation time — these are the site's tokens, not an approximation of them. The logo's own five colours are not among them: they are on its sheet, <code>brand-source/logo/wain-brand-sheet.png</code>."),
   `  <div style="display:flex; flex-direction:column; gap:18px;">`,
   ...RAMPS.map((r) => `    <div style="display:flex; align-items:center; gap:18px;">
      <div style="width:150px; flex:none;">
        <div style="font-size:14px; font-weight:700; color:${colour("ink-800")};">${r.id}</div>
        <div class="cap" style="font-size:11px;">${r.note}</div>
      </div>
      <div style="display:flex; gap:6px;">
${r.steps.map((s) => `        <div style="display:flex; flex-direction:column; gap:5px; align-items:center;">
          <span style="width:62px; height:44px; border-radius:10px; background:${colour(`${r.id}-${s}`)}; border:1px solid ${colour("line")};"></span>
          <span class="hex">${s}</span>
          <span class="hex">${colour(`${r.id}-${s}`)}</span>
        </div>`).join("\n")}
      </div>
    </div>`),
   `  </div>`,
   `  <div style="display:flex; gap:18px; align-items:center; border-top:1px solid ${colour("line")}; padding-top:18px;">
    <span class="lbl" style="width:150px; flex:none;">hairlines</span>
${["line", "line-strong", "line-control"].map((n) => `    <div style="display:flex; align-items:center; gap:8px;">
      <span style="width:44px; height:24px; border-radius:7px; background:${colour(n)};"></span>
      <span class="hex">${n} ${colour(n)}</span>
    </div>`).join("\n")}
  </div>`,
  ].join("\n"));

/* Type --------------------------------------------------------------------- */
const type = sheet(940, 800,
  [heading("Type · Rubik",
    "One family in three weights, 400, 600 and 700: the ones the site loads. Three floors are enforced by audit: text never below 11px, tap targets never below 40px under a finger (24px under a mouse), fields never below 16px."),
   `  <div style="display:flex; flex-direction:column; gap:12px;">`,
   ...scale.slice().reverse().map((s) => `    <div style="display:flex; align-items:baseline; gap:20px; border-bottom:1px solid ${colour("line")}; padding-bottom:10px;">
      <span class="hex" style="width:112px; flex:none;">text-${s.name} · ${s.size}px · ${s.leading}</span>
      <span dir="rtl" style="font-size:${s.size}px; line-height:${s.leading === "—" ? 1.5 : s.leading}; font-weight:${s.size >= 22 ? 700 : 400}; color:${colour("ink-900")};">وين الطلعة اليوم؟</span>
    </div>`),
   `  </div>`,
  ].join("\n"));

/* Surfaces ----------------------------------------------------------------- */
/** The logo in a white box: its red sinks into the sea. */
const boxed = (w) =>
  `<span style="display:flex; background:#ffffff; border-radius:15px; padding:9px 14px;">${logoWord(w, "light")}</span>`;
const ground = (name, use, inner) => `    <div style="border-radius:20px; overflow:hidden; border:1px solid ${colour("line")}; background:#ffffff;">
      <div style="height:150px; position:relative; overflow:hidden; display:flex; align-items:center; justify-content:center; gap:18px; ${inner.style}">
        ${inner.html}
      </div>
      <div style="padding:9px 13px; display:flex; justify-content:space-between; align-items:center;">
        <span class="hex">${name}</span>
        <span dir="rtl" style="font-size:12px; font-weight:600; color:${colour("ink-900")};">${use}</span>
      </div>
    </div>`;
const surfaces = sheet(1180, 510,
  [heading("Surfaces · where the mark has to survive",
    "The grounds the site has, since 23 December: every place on the same sun, one big box in the sea's blue, black for what you press. The logo is judged here rather than on white: at 88px, at its smallest (56px), and as the pin alone."),
   `  <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:14px;">`,
   ground("sun-100 · ink-900 · sea-400", "راس صفحة المكان", {
     style: `background:${colour("sun-100")};`,
     html: `<span style="position:absolute; left:-10px; right:-10px; top:104px; height:80px; background:${colour("sea-400")}; border-top:5px solid ${colour("ink-900")};"></span>
        <span style="position:relative; display:flex; align-items:center; gap:18px; margin-bottom:46px;">${mark("light")}</span>`,
   }),
   ground("sea-400", "الصندوق الكبير", {
     style: `background:${colour("sea-400")};`,
     html: `${boxed(88)}
        ${boxed(56)}`,
   }),
   ground("ink-900", "الأزرار", {
     style: `background:${colour("ink-900")};`,
     html: mark("dark"),
   }),
   ground("coral-600", "صورة الرابط", {
     style: `background:${colour("coral-600")};`,
     html: mark("white"),
   }),
   `  </div>`,
   `  <div style="display:flex; gap:26px; align-items:center; border-top:1px solid ${colour("line")}; padding-top:22px;">
    <div style="display:flex; align-items:center; gap:14px; background:${colour("sand-50")}; border:1px solid ${colour("line")}; border-radius:20px; padding:12px 16px;">
      ${mark("light")}
      <span class="hex">sand-50, the page</span>
    </div>
    <span class="cap" style="max-width:56ch;">The owner's own, since 22 December. The red is lighter on black, because #d01227 sinks into it, and on red the whole of it is white. Keep the width of the pin's eye clear on every side; under 56px wide it is the pin alone.</span>
  </div>`,
  ].join("\n"));

/* ── write, or check ─────────────────────────────────────────────────────── */

const BOARDS = [
  ["design/Palette.dc.html", palette],
  ["design/Type.dc.html", type],
  ["design/Surfaces.dc.html", surfaces],
];

let stale = 0;
for (const [rel, body] of BOARDS) {
  const path = join(ROOT, rel);
  const current = existsSync(path) ? readFileSync(path, "utf8") : null;
  if (current === body) continue;
  if (CHECK) { console.error(`✗ ${rel} is out of date with theme.css / WainLogo.tsx`); stale++; continue; }
  writeFileSync(path, body);
  console.log(`  wrote ${rel}`);
}

if (CHECK) {
  if (stale) {
    console.error(`\n${stale} board(s) stale — run \`npm run design:boards\` and re-seed the canvas.`);
    process.exit(1);
  }
  console.log("design:boards — the theme boards match the theme ✓");
} else {
  console.log(
    `gen-theme-boards: ${RAMPS.reduce((n, r) => n + r.steps.length, 0)} swatches, ` +
    `${scale.length} type steps, five grounds ✓`,
  );
}
