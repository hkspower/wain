#!/usr/bin/env node
/**
 * Exports the site's drawings as static SVG for the Flutter app.
 *   npm run flutter:art     (add --check to render and diff without writing)
 *
 * PlaceIcon, the UI icons and WainLogo are hand-drawn React components. (The
 * home skyline was one too, until the home hero became a picture on 2 October —
 * gen-home-hero.mjs ships that one — and so were the scenes at the top of a
 * place's page, until it drew the place itself on 22 December.) Re-tracing
 * them for Flutter would be a second set of drawings that could only drift, so
 * they are bundled, rendered in a real browser, and taken out of the DOM — the
 * technique `export-figma-icons.mjs` already uses, for the same reason: the
 * DOM is the thing the site actually paints; the TSX only describes it.
 *
 * What a browser resolves and `flutter_svg` does not is resolved HERE, not at
 * runtime: every `var(--…)` becomes the value the browser would paint (a stroke
 * weight, or a token's colour — theme.css is put on this page's :root for that),
 * and `class` and ARIA go.
 *
 * One drawing, two ways, as on the site (PlaceIcon): `mark/` stands in front of
 * the sun, for cards and rows; `pin/` is the same lines and nothing filled, for
 * the head of a map pin. `drawing/` is the one at the top of the place's page.
 *
 * A place's drawing at the top of its page is exported with its ground line
 * whole: the site lets the line and the sea run past the 48-unit box and the
 * header clips them, and flutter_svg clips at the viewBox, so here the box is
 * as wide as the line and the app places it by its middle 48. The sea under
 * the box is the app's to paint.
 *
 * The map pin itself is taken out of the component too, with the numbers that
 * say where its tip is: the app draws its pins by hand, and a pin whose tip
 * was a copied number once stood 56px from its place. The site paints the
 * white edge under the red with `paint-order`, which flutter_svg does not
 * read, so here it is two shapes.
 *
 * `currentColor` is deliberately KEPT, so an icon takes the colour of the
 * widget around it via SvgTheme(currentColor: …).
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, existsSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "flutter_app/assets/art");
const INDEX = join(ROOT, "flutter_app/lib/theme/art_index.g.dart");
const CHROMIUM = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium";
const CHECK = process.argv.includes("--check");

const dir = mkdtempSync(join(tmpdir(), "wain-flutter-art-"));
const harness = join(ROOT, "tests/harness/_flutter-art.tsx");
mkdirSync(join(ROOT, "tests/harness"), { recursive: true });
writeFileSync(
  harness,
  `
import { createRoot } from "react-dom/client";
import * as Icons from "${join(ROOT, "src/components/icons-all")}";
import PlaceIcon from "${join(ROOT, "src/components/PlaceIcon")}";
import PlaceDrawing from "${join(ROOT, "src/components/PlaceDrawing")}";
import CategoryIcon from "${join(ROOT, "src/components/CategoryIcon")}";
import WainLogo from "${join(ROOT, "src/components/WainLogo")}";
import { PinShape } from "${join(ROOT, "src/components/MapPin")}";
import { PIN_HEAD, pinTip } from "${join(ROOT, "src/lib/map-marks")}";
import { places, categories } from "${join(ROOT, "src/lib/places")}";

const uiNames = Object.keys(Icons).filter((k) => /^Icon[A-Z]/.test(k)).sort();
// The logo's pin in its own units: any head size scales it.
(window as any).pin = { head: PIN_HEAD, ...pinTip(PIN_HEAD) };
createRoot(document.getElementById("r")!).render(
  <>
    <div id="drawing">{places.map((p) => <i key={p.slug} data-name={p.slug}><PlaceDrawing slug={p.slug} icon="all" /></i>)}</div>
    {/* size-9 is the card's, size-5 a pin's: a drawing's weight follows the size it is shown at. */}
    <div id="mark">{places.map((p) => <i key={p.slug} data-name={p.slug}><PlaceIcon colour slug={p.slug} className="size-9" /></i>)}</div>
    <div id="pin">{places.map((p) => <i key={p.slug} data-name={p.slug}><PlaceIcon slug={p.slug} className="size-5" /></i>)}</div>
    <div id="category-icon">{[...categories.map((c) => c.icon), "all"].map((n) => <i key={n} data-name={n}><CategoryIcon name={n} className="size-12" /></i>)}</div>
    <div id="icon">{uiNames.map((n) => { const C = (Icons as Record<string, any>)[n]; return <i key={n} data-name={n.replace(/^Icon/, "").toLowerCase()}><C /></i>; })}</div>
    <div id="single"><i data-name="logo"><WainLogo tone="light" /></i><i data-name="map-pin"><PinShape slug={places[0].slug} size={PIN_HEAD} /></i></div>
  </>
);
`
);
const bundle = join(dir, "harness.js");
try {
  execFileSync(
    "npx",
    ["-y", "esbuild", harness, "--bundle", "--format=iife", "--jsx=automatic", `--alias:@=${join(ROOT, "src")}`,
      '--define:process.env.NODE_ENV="production"', "--define:process.env.__NEXT_ROUTER_BASEPATH=\"\"", "--banner:js=var process={env:{}};",
      `--outfile=${bundle}`, "--log-level=error"],
    { cwd: ROOT }
  );
} finally {
  rmSync(harness, { force: true });
}
// The tokens the drawings are coloured with, as the site has them on :root.
const tokens = [...readFileSync(join(ROOT, "src/app/theme.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(--color-[a-z0-9-]+)\s*:\s*(#[0-9a-f]{6});/gi)];
if (!tokens.length) throw new Error("theme.css: no colours found");
writeFileSync(
  join(dir, "index.html"),
  `<!doctype html><meta charset="utf-8"><style>:root{${tokens.map((m) => `${m[1]}:${m[2]}`).join(";")}}</style><div id="r"></div><script src="harness.js"></script>`
);

const { chromium } = await import("playwright");
const browser = await chromium.launch({ executablePath: CHROMIUM });
const page = await browser.newPage();
await page.goto("file://" + join(dir, "index.html"));
await page.waitForSelector("#single svg");

const grabbed = await page.evaluate(() => {
  const serial = (svg) => {
    const el = svg.cloneNode(true);
    el.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    // What the browser would paint: the property if this element has it, the
    // fallback if not. With neither, the browser drops the whole declaration
    // and the value is inherited (aqua-park's tube, on a pin), so it goes here.
    // A fallback may be a var() itself (a drawing's `var(--art-sea, var(--color-sea-400))`),
    // so the innermost goes first and it runs until nothing changes.
    const resolve = (from, v) => {
      for (;;) {
        const next = v.replace(/var\((--[\w-]+)(?:\s*,\s*([^()]*))?\)/g, (all, name, or) => getComputedStyle(from).getPropertyValue(name).trim() || or || all);
        if (next === v) return v;
        v = next;
      }
    };
    const walk = (n, from) => {
      for (const a of [...n.attributes]) {
        if (["class", "aria-hidden", "focusable", "role"].includes(a.name) || a.name.startsWith("data-")) n.removeAttribute(a.name);
        else if (a.name !== "style" && a.value.includes("var(")) n.setAttribute(a.name, resolve(from, a.value));
      }
      if (n.hasAttribute("style")) {
        const s = resolve(from, n.getAttribute("style")).split(";").map((d) => d.trim()).filter((d) => d && !/^--|var\(/.test(d)).join(";");
        if (s) n.setAttribute("style", s); else n.removeAttribute("style");
      }
      [...n.children].forEach((c, i) => walk(c, from.children[i]));
    };
    walk(el, svg);
    for (const a of ["width", "height"]) el.removeAttribute(a);
    return el.outerHTML;
  };
  // The weights of a drawing are Tailwind classes, and there is no Tailwind in
  // this page: take the phone's, which are the ones with no breakpoint.
  for (const svg of document.querySelectorAll("#drawing svg")) {
    const phone = (p) => svg.getAttribute("class").split(" ").find((c) => c.startsWith(`[${p}:`))?.slice(p.length + 2, -1);
    if (!phone("stroke-width")) continue;
    svg.setAttribute("stroke-width", phone("stroke-width"));
    svg.style.setProperty("--w2", phone("--w2"));
    // As far each side of the drawing's 48, so its middle is the box's middle.
    const left = Math.floor(svg.querySelector("[data-ground-line]").getBBox().x / 16) * 16;
    svg.setAttribute("viewBox", `${left} 0 ${48 - 2 * left} 48`);
  }
  // The pin's two colours are Tailwind classes as well, and its white edge is
  // under the red by paint-order: a white shape, and the red one on top of it.
  const pin = document.querySelector("#single svg[data-pin]");
  const token = (p) => getComputedStyle(pin).getPropertyValue(`--color-${pin.querySelector("path").getAttribute("class").split(" ").find((c) => c.startsWith(`${p}-`)).slice(p.length + 1)}`).trim() || "#ffffff";
  pin.removeAttribute("style");
  const red = pin.querySelector("path");
  const edge = red.cloneNode();
  edge.setAttribute("fill", token("stroke"));
  edge.setAttribute("stroke", token("stroke"));
  red.setAttribute("fill", token("fill"));
  for (const p of [red, edge]) p.removeAttribute("style");
  for (const a of ["stroke-width", "stroke-linejoin"]) red.removeAttribute(a);
  red.before(edge);

  const out = { pinAt: window.pin };
  for (const sec of ["drawing", "mark", "pin", "category-icon", "icon", "single"]) {
    out[sec] = {};
    for (const i of document.querySelectorAll(`#${sec} i`)) {
      const svg = i.querySelector("svg");
      if (svg) out[sec][i.dataset.name] = serial(svg);
    }
  }
  return out;
});
await browser.close();
rmSync(dir, { recursive: true, force: true });

// A place with no drawing of its own falls through to its category icon (a 24
// grid); the bespoke marks are drawn on 48. Only the bespoke ones are marks.
const marks = Object.fromEntries(Object.entries(grabbed.mark).filter(([, svg]) => /viewBox="0 0 48 48"/.test(svg)));

const files = new Map();
const put = (rel, svg) => files.set(rel, svg + "\n");
for (const k of Object.keys(marks)) put(`drawing/${k}.svg`, grabbed.drawing[k]);
for (const [k, v] of Object.entries(marks)) put(`mark/${k}.svg`, v);
for (const k of Object.keys(marks)) put(`pin/${k}.svg`, grabbed.pin[k]);
for (const [k, v] of Object.entries(grabbed["category-icon"])) put(`cat-icon/${k}.svg`, v);
for (const [k, v] of Object.entries(grabbed.icon)) put(`icon/${k}.svg`, v);
put("logo.svg", grabbed.single.logo);
put("map-pin.svg", grabbed.single["map-pin"]);

// What flutter_svg cannot draw must not have leaked through, and what is meant
// to be coloured must be: a variable nobody set falls back to a bare outline.
const problems = [];
const [sun, sea] = ["sun-300", "sea-400"].map((c) => tokens.find((m) => m[1] === `--color-${c}`)[2]);
for (const k of Object.keys(marks)) {
  for (const where of ["mark", "drawing"]) if (!files.get(`${where}/${k}.svg`).includes(sun)) problems.push(`${where}/${k}.svg: not in colour`);
  if (!files.get(`drawing/${k}.svg`).includes(sea)) problems.push(`drawing/${k}.svg: no sea`);
  if (/#[0-9a-f]{3}/i.test(files.get(`pin/${k}.svg`))) problems.push(`pin/${k}.svg: a colour of its own`);
}
for (const [rel, svg] of files) {
  if (/var\(--/.test(svg)) problems.push(`${rel}: unresolved CSS variable`);
  if (/\bclass=/.test(svg)) problems.push(`${rel}: class attribute`);
  if (/<(filter|foreignObject|style|text|image)\b/.test(svg)) problems.push(`${rel}: element flutter_svg does not draw (${svg.match(/<(filter|foreignObject|style|text|image)\b/)[1]})`);
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}

const names = (o) => Object.keys(o).sort();
const num = (n) => (Number.isInteger(n) ? `${n}.0` : String(n));
const pinBox = /viewBox="([^"]+)"/.exec(grabbed.single["map-pin"])[1].split(" ").map(Number);
const dartList = (a) => "{" + a.map((s) => `'${s}'`).join(", ") + "}";
const index = `// GENERATED by scripts/export-flutter-art.mjs — run \`npm run flutter:art\`.
// Which drawings exist, so the app asks before it tries to load one.
library;

/// Slugs with a drawing of their own: mark/ on a tile, pin/ in the head of a
/// map pin, drawing/ at the top of the place's page. The rest use their
/// category's icon.
const Set<String> kPlaceMarkSlugs = ${dartList(names(marks))};

/// The map pin (map-pin.svg), in its own units: the head's width, where the
/// tip is from the head's top left corner, and the box the drawing is in.
const double kPinHead = ${num(grabbed.pinAt.head)};
const double kPinTipX = ${num(grabbed.pinAt.x)}, kPinTipY = ${num(grabbed.pinAt.y)};
const double kPinBoxX = ${num(pinBox[0])}, kPinBoxY = ${num(pinBox[1])};
const double kPinBoxW = ${num(pinBox[2])}, kPinBoxH = ${num(pinBox[3])};

const Set<String> kCategoryIconKeys = ${dartList(names(grabbed["category-icon"]))};

const Set<String> kUiIconNames = ${dartList(names(grabbed.icon))};
`;

if (CHECK) {
  let stale = !existsSync(INDEX) || readFileSync(INDEX, "utf8") !== index;
  for (const [rel, svg] of files) {
    const p = join(OUT, rel);
    if (!existsSync(p) || readFileSync(p, "utf8") !== svg) stale = true;
  }
  if (stale) {
    console.error("flutter art is stale — run `npm run flutter:art`");
    process.exit(1);
  }
  console.log(`flutter art current (${files.size} svgs)`);
} else {
  for (const sub of ["category", "place", "drawing", "mark", "pin", "cat-icon", "icon"]) {
    rmSync(join(OUT, sub), { recursive: true, force: true });
    if ([...files.keys()].some((f) => f.startsWith(`${sub}/`))) mkdirSync(join(OUT, sub), { recursive: true });
  }
  for (const [rel, svg] of files) writeFileSync(join(OUT, rel), svg);
  writeFileSync(INDEX, index);
  console.log(`wrote ${files.size} svgs → flutter_app/assets/art (${Object.keys(marks).length} places drawn)`);
}
