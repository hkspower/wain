// The website's icon pack, built from src/lib/site-icons.ts.
//
//   node --experimental-strip-types --no-warnings tools/icons/build-icon-pack.mjs [--out press/icons] [--sheet]
//
// Writes, under <out>:
//   svg/<name>.svg           each icon, drawn in the logo amber on a transparent ground
//   svg-currentcolor/<name>.svg   the same with stroke="currentColor", for use inline
//   sprite.svg               every icon as a <symbol id="icon-<name>">
//   icons.json               the list: name, label, group, which emoji it replaces, bytes
//   sheet.html               every icon on the dark ground, with its name (--sheet: also sheet.png)
//
// The amber is the wordmark's (#ffbb33, --color-accent-400 in globals.css).
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { SITE_ICONS, ICON_FOR_EMOJI } from "../../src/lib/site-icons.ts";

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : fallback;
};
const OUT = arg("out", "press/icons");
const AMBER = "#ffbb33";
const STROKE = 1.8;
mkdirSync(join(OUT, "svg"), { recursive: true });
mkdirSync(join(OUT, "svg-currentcolor"), { recursive: true });

const attrs = (def, colour) =>
  def.colour
    ? `fill="none" stroke="${colour}" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round"`
    : `fill="${def.fill ? colour : "none"}" stroke="${colour}" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round"`;
const svg = (def, colour, size = 24) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" ${attrs(def, colour)}>${def.body}</svg>\n`;

const names = Object.keys(SITE_ICONS);
const emojiFor = (name) => Object.keys(ICON_FOR_EMOJI).filter((e) => ICON_FOR_EMOJI[e] === name && !e.includes("️"));
const list = [];
let sprite = '<svg xmlns="http://www.w3.org/2000/svg" style="display:none">\n';
for (const name of names) {
  const def = SITE_ICONS[name];
  const file = svg(def, AMBER);
  writeFileSync(join(OUT, "svg", `${name}.svg`), file);
  writeFileSync(join(OUT, "svg-currentcolor", `${name}.svg`), svg(def, "currentColor"));
  sprite += `<symbol id="icon-${name}" viewBox="0 0 24 24" ${attrs(def, "currentColor")}>${def.body}</symbol>\n`;
  list.push({ name, label: def.label, group: def.group, replaces: emojiFor(name), colour: !!def.colour, solid: !!def.fill, bytes: file.length });
}
sprite += "</svg>\n";
writeFileSync(join(OUT, "sprite.svg"), sprite);
writeFileSync(
  join(OUT, "icons.json"),
  JSON.stringify({ note: "24x24 grid, 1.8 stroke, round caps and joins; amber #ffbb33", count: list.length, icons: list }, null, 2) + "\n",
);

const groups = [["places", "Places"], ["interface", "Interface"], ["features", "Features"]];
const cells = (g) =>
  names
    .filter((n) => SITE_ICONS[n].group === g)
    .map((n) => `<figure><span>${svg(SITE_ICONS[n], AMBER, 56)}</span><figcaption>${n}</figcaption></figure>`)
    .join("");
const html = `<!doctype html><meta charset="utf-8"><title>Night Racers icon pack</title>
<style>
body{margin:0;background:#101012;color:#fff;font:14px/1.4 Helvetica,Arial,sans-serif;padding:40px 48px;width:1100px}
h1{font-size:28px;margin:0 0 6px}p{color:rgba(255,255,255,.7);margin:0 0 28px}
h2{font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:${AMBER};margin:30px 0 14px}
.grid{display:grid;grid-template-columns:repeat(8,1fr);gap:14px}
figure{margin:0;background:#17171a;border:1px solid rgba(255,255,255,.1);border-radius:12px;padding:18px 8px 12px;text-align:center}
figure span{display:flex;justify-content:center}figcaption{margin-top:10px;font-size:12px;color:rgba(255,255,255,.75)}
</style>
<h1>Night Racers icon pack</h1><p>${names.length} line icons on a 24-unit grid, 1.8 stroke, round caps. Amber ${AMBER}, from the wordmark.</p>
${groups.map(([g, t]) => `<h2>${t}</h2><div class="grid">${cells(g)}</div>`).join("")}`;
writeFileSync(join(OUT, "sheet.html"), html);

if (process.argv.includes("--sheet")) {
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? "/opt/pw-browsers/chromium", args: ["--no-sandbox"] });
  const page = await browser.newPage({ viewport: { width: 1196, height: 800 }, deviceScaleFactor: 2 });
  await page.goto(`file://${resolve(OUT, "sheet.html")}`);
  await page.screenshot({ path: join(OUT, "sheet.png"), fullPage: true });
  await browser.close();
}
console.log(`${names.length} icons -> ${OUT}`);
