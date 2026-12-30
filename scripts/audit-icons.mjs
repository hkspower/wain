#!/usr/bin/env node
/**
 * Measure the icon set:  npm run audit:icons
 *
 * Renders every icon in a browser and reports what cannot be seen by reading
 * the file — where each shape actually sits on the 24-unit grid, how big it is
 * optically, and what it is painted with. Writes a contact sheet to
 * docs/icons.png so the set can also just be looked at.
 *
 * The optical-size check is the point. Icons are used in rows and beside text,
 * and one glyph drawn noticeably larger or smaller than its neighbours makes
 * the whole set look unconsidered, however careful each one is on its own.
 *
 * Four families since 23 December, and each has its own rule, because one rule
 * for all of them could only be a loose one:
 *   - the outlines (icons.tsx, icons-rare.tsx): one size, one weight, no colour;
 *   - the kinds of place (icons-category.tsx): an outline that turns with the
 *     chip, and two fills that do not;
 *   - what is true of a place (the last seven of icons-rare.tsx): the same, and
 *     one fill is enough;
 *   - the tab you are on (icons-tabs.tsx): its outline twin's box, and much more
 *     black in it.
 *
 * Exits 1 on anything out of line. It only ever printed, so a scan with six
 * things to look at in it was a green scan.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { colourTokens, rootBlock } from "./lib/theme-tokens.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHROMIUM = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium";

const run = (cmd, args) =>
  new Promise((res) => {
    const c = spawn(cmd, args, { cwd: ROOT, stdio: "inherit" });
    c.on("close", (code) => res(code ?? 1));
  });

const dir = mkdtempSync(join(tmpdir(), "wain-icons-"));
const code = await run("npx", [
  "esbuild", "tests/harness/icons-harness.tsx",
  "--bundle", "--format=iife", "--jsx=automatic",
  `--alias:@=${join(ROOT, "src")}`,
  '--define:process.env.NODE_ENV="production"',
  `--outfile=${join(dir, "icons.js")}`, "--log-level=error",
]);
if (code !== 0) { console.error("could not bundle the icon harness"); process.exit(1); }

writeFileSync(join(dir, "index.html"), `<!doctype html><meta charset="utf-8">
<style>
  ${rootBlock(colourTokens(ROOT))}
  body { margin:0; padding:24px; background:#fff; color:var(--color-ink-900);
         font:14px/1.4 system-ui, sans-serif; }
  .row { display:grid; grid-template-columns:repeat(9, 1fr); gap:18px 8px; padding:14px 0; }
  .row.black { background:var(--color-ink-900); color:#fff; }
  .row.sun { background:var(--color-sun-300); }
  figure { margin:0; text-align:center; }
  /* A ruled box at exactly the nominal size: any glyph that overflows it or
     rattles around inside it is visible immediately. */
  .white figure :is(svg) { outline:1px solid #e8e4de; }
  figure :is(svg) { display:block; margin:0 auto 6px; }
  .ic { width:40px; height:40px; }
  .ic-sm { width:18px; height:18px; vertical-align:-3px; }
  figcaption { font-size:10px; opacity:.6; }
  .inline-run { margin-top:28px; border-top:1px solid #e8e4de; padding-top:18px; }
  .inline-run span { margin-inline-end:10px; }
</style><div id="root"></div><script src="./icons.js"></script>`);

const { chromium } = await import("playwright");
const browser = await chromium.launch({ executablePath: CHROMIUM });
const page = await browser.newPage({ viewport: { width: 900, height: 700 }, deviceScaleFactor: 3 });
await page.goto("file://" + join(dir, "index.html"), { waitUntil: "load" });
await page.waitForFunction(() => typeof window.measure === "function" && document.querySelectorAll("svg").length > 10);

const rows = await page.evaluate(() => window.measure());

mkdirSync(join(ROOT, "docs"), { recursive: true });
await page.locator("#root").screenshot({ path: join(ROOT, "docs", "icons.png") });
await browser.close();
rmSync(dir, { recursive: true, force: true });

/**
 * Marks that are meant to be short, and why.
 *
 * A horizontal arrow drawn to the full 17 units would tower over the label it
 * sits beside; a tick and a cross are read as gestures, not as objects, and
 * both are conventionally smaller than a pictorial glyph. Flagging these as
 * outliers taught the tool to cry wolf, which is how a real outlier gets
 * scrolled past.
 */
const LINEAR = {
  Go: "horizontal arrow — height is not its business",
  Back: "horizontal arrow — height is not its business",
  Fill: "an arrow on the diagonal, as long as the level ones",
  Check: "a gesture, conventionally smaller than a pictorial glyph",
  Close: "a gesture, conventionally smaller than a pictorial glyph",
  Chevron: "half an arrow — a direction, not an object",
  Plus: "a gesture, conventionally smaller than a pictorial glyph",
  Minus: "one stroke, with no height to measure",
  Menu: "three lines — spacing is what it is made of",
};
/** Where the middle of the box is not the middle of the shape. */
const LEANS = { Play: "a triangle balances a third of the way in, and that is on the centre line" };
/** Not the set's 2, and why. */
const WEIGHTS = { Keypad: "ten dots, and the set's own are dust" };
/** Blacker than the set, and why. */
const DARK = { Shouq: "a head of black hair" };

// ---- report ---------------------------------------------------------------
/**
 * Size is judged on area, not height.
 *
 * Height was the obvious measure and it was wrong: a car and a speaker are
 * wider than they are tall, and forcing either to the height of a clock face
 * turns the car into a van. What actually makes one icon look a different size
 * from its neighbours is how much ink it puts on the page, so that is what is
 * measured. It is a generous band — this is catching the glaring, not tuning —
 * and each family is held to its own middle: a chip's neighbours are chips.
 *
 * A filled one is a different matter. In the box of a clock a solid star is twice
 * as black as the clock, so it is drawn smaller, and the box says nothing: it is
 * held to how black the set is.
 */
const mid = (xs) => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const pad = (s, n) => String(s).padEnd(n);
const short = (r) => r.name.replace("Icon", "");
const token = (t) => t.replace("--color-", "");
let problems = 0;

/** The middle of the set, in how much of its box is line. */
const inks = mid(rows.filter((r) => r.kind === "outline" && !r.filled && !LINEAR[short(r)]).map((r) => r.ink));
/** No wider than this, line and all: in a row the wide ones are the ones seen. The
 *  towers and the palm stood on a strip of water 21.2 long, among neighbours of 19. */
const WIDEST = 20.6;

function family(kind, title, extra, columns = []) {
  const set = rows.filter((r) => r.kind === kind);
  const pictorial = set.filter((r) => !LINEAR[short(r)] && !r.filled);
  const medianArea = mid(pictorial.map((r) => r.area));
  console.log(`\n── ${title} ──\n${set.length} icons. Median drawn height ${mid(pictorial.map((r) => r.h))} of 24 units, median area ${medianArea}.\n`);
  console.log(pad("icon", 14) + pad("x", 7) + pad("y", 7) + pad("w", 7) + pad("h", 7) + pad("area", 8) + columns.map((c) => pad(c, 7)).join("") + "note");
  for (const r of set) {
    const notes = [], flag = (s) => { notes.push(s); problems++; };
    const linear = LINEAR[short(r)];
    if (linear) {
      notes.push(`by design: ${linear}`);
    } else {
      const off = r.filled ? (r.ink - inks) / inks : (r.area - medianArea) / medianArea;
      if (kind !== "solid" && Math.abs(off) > 0.3) flag(`${off > 0 ? "HEAVIER" : "LIGHTER"} than the set by ${Math.round(Math.abs(off) * 100)}%`);
      if (r.wide > WIDEST) flag(`${r.wide} units wide with its line, and the most is ${WIDEST}`);
      // Off-centre on the grid: the margins above and below should match.
      const vCentre = r.y + r.h / 2;
      if (Math.abs(vCentre - 12) > 0.9) flag(`off-centre vertically (${vCentre.toFixed(1)} vs 12)`);
    }
    // Horizontal centring applies to everything, arrows included.
    const hCentre = r.x + r.w / 2;
    if (LEANS[short(r)]) notes.push(`by design: ${LEANS[short(r)]}`);
    else if (Math.abs(hCentre - 12) > 0.9) flag(`off-centre horizontally (${hCentre.toFixed(1)} vs 12)`);
    if (WEIGHTS[short(r)]) notes.push(`by design: ${WEIGHTS[short(r)]}`);
    else if (r.weights.length) flag(`a line of ${r.weights.join(", ")} where the set's is 2`);
    extra(r, flag, (s) => notes.push(s));
    console.log(
      pad(short(r), 14) + pad(r.x, 7) + pad(r.y, 7) + pad(r.w, 7) + pad(r.h, 7) + pad(r.area, 8) +
      columns.map((c) => pad(r[c], 7)).join("") + notes.join("; ")
    );
  }
  return set;
}

/** Half as much black again as the set, or half as much less: a blot, or a hairline. */
const outlines = family("outline", "outlines", (r, flag, note) => {
  if (r.colours.length) flag(`has a colour of its own (${r.colours.map(token).join(", ")})`);
  if (DARK[short(r)]) note(`by design: ${DARK[short(r)]}`);
  else if (!LINEAR[short(r)] && !WEIGHTS[short(r)] && Math.abs(r.ink - inks) / inks > 0.5) flag(`${r.ink}% of its box is line, and the set's middle is ${inks}%`);
}, ["ink"]);

/**
 * The outline is currentColor and has to be: it is black on a chip and white on
 * the chosen one. The two fills stay as they are, and nothing else is allowed in
 * — no third colour, and no red, which is the logo's and the pins'. A black mark
 * is allowed on a fill and nowhere else; and the colours have to be there to be
 * seen, not only in the code: a dot of blue in a black ring is a black ring. A kind
 * of place has both, and a fact beside it one or both.
 */
const FILLS = ["--color-sun-300", "--color-sea-400", "#fff", "--color-ink-900"];
const SEEN = 3;
const coloured = (least) => (r, flag) => {
  const other = r.colours.filter((c) => !FILLS.includes(c));
  if (other.length) flag(`painted with ${other.map(token).join(", ")}`);
  if (r.stray.length) flag(`a black mark off its fill, or across its line, at ${r.stray.join(" and ")} — gone on the black chip, or cuts it`);
  const dim = ["sun", "sea"].filter((c) => r[c] < SEEN);
  if (2 - dim.length < least) for (const c of dim) flag(`${c} on ${r[c]}% of the box, and ${SEEN}% is the least that shows`);
};
family("category", "the kinds of place, in two colours", coloured(2), ["ink", "sun", "sea"]);
family("fact", "what is true of a place, in one of them or both", coloured(1), ["ink", "sun", "sea"]);

/**
 * The change has to be seen at arm's length, where an icon is no longer a shape
 * but a smudge of some darkness. So it is measured as one, in the bar's own
 * colours. The bar used to draw the same outline in black on the sun, which is
 * 1.2 times as dark as in grey on the bar, and four tabs looked alike.
 */
const DARKER = 1.5;
family("solid", "the tab you are on, solid", (r, flag) => {
  const twin = outlines.find((o) => `${o.name}Solid` === r.name);
  if (!twin) return flag("has no outline to turn into");
  const moved = Math.max(...["x", "y", "w", "h"].map((k) => Math.abs(r[k] - twin[k])));
  if (moved > 0.8) flag(`${moved.toFixed(1)} units off its outline: it jumps when the tab changes`);
  if (r.colours.some((c) => c !== "--color-sun-300")) flag(`painted with ${r.colours.map(token).join(", ")}`);
  if (r.spill > 0.1) flag(`its yellow runs past the shape, over ${r.spill}% of the box: it hangs out until the pill has turned`);
  r.darker = +(r.dark / twin.dark).toFixed(2);
  if (r.darker < DARKER) flag(`only ${r.darker} times as dark as its outline`);
}, ["ink", "darker"]);

console.log(`\n${rows.reduce((n, r) => n + r.nodes, 0)} SVG nodes across the set.`);
console.log(problems ? `\n${problems} thing(s) to look at. Contact sheet: docs/icons.png` : "\nNothing out of line. Contact sheet: docs/icons.png");
process.exit(problems ? 1 : 0);
