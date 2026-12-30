/**
 * The app preview deck: docs/wain-app-preview.pdf, five A4 landscape pages of
 * the app as it runs, and a PNG of each page in docs/preview-pages/.
 *
 *   npm run build && npm run preview
 *
 * The screens are taken from the real export, so the deck cannot drift from the
 * app the way a hand-made mock-up does. The pages round them are laid out on a
 * page of the site too (lib/site-page.mjs), in its own Rubik, colours and logo.
 * Until 23 December this file had a palette, a logo and a list of font files of
 * its own, and it stopped running the first time a build renamed one of them.
 *
 * Phones are taken at three pixels to one, and the pages are exported at 4K
 * (docs/preview.md). A guard refuses to write them if that would enlarge
 * anything past what was captured. The PDF's letters are not pictures: it is
 * printed through Chromium, so the Arabic stays live and selectable.
 *
 * What is counted here (places, categories, contrast) is read from the source
 * it describes. The cover once said «١٧» in three places over a catalogue that
 * had doubled.
 */
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { logoWord } from "./lib/logo.mjs";
import { arabicDigits, C, count, draw, FONT, openPlaces, openSite } from "./lib/site-page.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PDF = join(ROOT, "docs", "wain-app-preview.pdf");
const IMG = join(ROOT, "docs", "preview-pages");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

const PLACES_N = openPlaces();
const CATS_N = count("src/lib/place-kit.ts", "categories", "id");
if (PLACES_N < 5 || CATS_N < 3) {
  console.error(`gen-preview: read ${PLACES_N} places and ${CATS_N} categories — refusing to print that.`);
  process.exit(1);
}

/** A contrast, from the theme's own two colours. */
const theme = read("src/app/theme.css");
const lum = (name) => {
  const hex = name === "white" ? "#ffffff" : theme.match(new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6})`, "i"))?.[1];
  if (!hex) throw new Error(`gen-preview: theme.css has no --color-${name}`);
  return [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
};
const contrast = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return `${arabicDigits(((hi + 0.05) / (lo + 0.05)).toFixed(1))}:١`;
};

/* ── the size ── */
const PHONE_W = 58; // mm
const PHONE_H = +((PHONE_W * 844) / 390).toFixed(2);
const COVER = 1.28; // the cover's phone, against the others
const DESK_W = 257;

/**
 * Nothing is enlarged past what was captured: more pixels than the source holds
 * is a bigger file and not a better picture. So the page size is checked against
 * every picture on it, and a soft page is refused.
 */
const LONG_EDGE = 3840; // 4K UHD
const PAGE = { w: 1123, h: 794 }; // A4 across, at the 96 dots an inch it is laid out in
const SCALE = LONG_EDGE / PAGE.w;
const DPI = Math.round(SCALE * 96);
const OUT = { w: LONG_EDGE, h: Math.round(PAGE.h * SCALE) };
const PLACED = [
  { what: "cover phone", captured: 1170, mm: PHONE_W * COVER },
  { what: "phone", captured: 1170, mm: PHONE_W },
  { what: "computer", captured: 4320, mm: DESK_W },
].map((p) => ({ ...p, needs: Math.ceil((p.mm / 25.4) * DPI) }));
console.log(`gen-preview: pages at ${OUT.w}×${OUT.h} (${DPI}dpi)`);
for (const p of PLACED) console.log(`  ${p.what.padEnd(12)} needs ${p.needs}px, has ${p.captured}px`);
const soft = PLACED.filter((p) => p.needs > p.captured);
if (soft.length) {
  console.error(`gen-preview: ${DPI}dpi would enlarge ${soft.map((p) => p.what).join(", ")} past the capture. ` +
    "Raise that capture's scale, or lower LONG_EDGE.");
  process.exit(1);
}

/* ── the screens ── */
const SCREENS = {
  places: ["/", "الأماكن", "كل الأماكن والبحث بشاشة وحدة"],
  place: ["/places/kuwait-towers/", "صفحة المكان", "رسمته، وأحسن وقت، وأبرز ما فيه"],
  map: ["/map/", "الخريطة", "كل مكان بدبّوسه واسمه"],
  search: [`/search/?q=${encodeURIComponent("بحر")}`, "البحث", "اكتب اللي بخاطرك، ويطلع لك اللي يناسبه"],
  shouq: ["/callcenter/", "شوق", "كلّمها، وتدوّر لك وين تطلع"],
  salem: [`/salem/?q=${encodeURIComponent("قهوة")}`, "سالم", "اكتب له، ويرد عليك بأماكن"],
  add: ["/add/", "سجّل مكانك", "مجاناً، لأي مكان بالكويت"],
};
const site = await openSite({ name: "gen-preview", port: 4178 });
/** The streets under the pins are OpenStreetMap's, and the one thing here that
 *  is not in the export. */
const streets = (url) => /(^|\.)openstreetmap\.org$/.test(url.hostname);
const phone = await site.open(3, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-KW", reach: streets });
const desk = await site.open(3, { viewport: { width: 1440, height: 1010 }, locale: "ar-KW", reach: streets });

async function take(page, url) {
  const r = await page.goto(site.base + url, { waitUntil: "networkidle" });
  if (!r.ok()) return null;
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(900);
  // Where the street picture cannot be reached, its frame is an error page with
  // a broken picture on it. Its pins on the plain ground are the better half.
  await page.evaluate(() => {
    if (!window.__streets) for (const f of document.querySelectorAll("iframe")) f.style.visibility = "hidden";
  });
  return (await page.screenshot()).toString("base64");
}
for (const page of [phone, desk])
  page.on("response", (r) => {
    if (r.ok() && streets(new URL(r.url()))) page.evaluate(() => { window.__streets = true; }).catch(() => {});
  });

const shots = {};
for (const [id, [url]] of Object.entries(SCREENS)) {
  shots[id] = await take(phone, url);
  // A map with no streets is pins on an empty page: the search stands in.
  if (id === "map" && shots.map && !(await phone.evaluate(() => document.querySelector(".leaflet-tile-loaded")))) {
    console.log("gen-preview: the street picture did not load, so the search is shown in the map's place");
    shots.map = null;
  }
  if (!shots[id] && id !== "map") throw new Error(`gen-preview: ${url} is not in the export`);
}
const big = await take(desk, "/");

/* ── the pages ── */
const screen = (id) => {
  const [, title, sub] = SCREENS[id];
  return `<figure class="dev"><span class="bez"><img alt="" src="data:image/png;base64,${shots[id]}"></span>
    <figcaption><b>${title}</b><span>${sub}</span></figcaption></figure>`;
};
let n = 1;
const inner = (title, body) => `<section class="page">
  <header class="head"><h2>${title}</h2>${logoWord(92, "light")}</header>
  ${body}
  <footer class="foot"><span>معاينة التطبيق</span><span>${arabicDigits(++n)}</span></footer>
</section>`;

const COLOURS = [
  ["ink-900", "أسود", "المكتوب، واللي تضغطه", "white", "أبيض"],
  ["sun-300", "شمس", "اللي اخترته، والأرضية ورا الرسمة", "ink-900", "أسود"],
  ["sea-400", "بحر", "الماي، والصندوق الكبير الواحد بالصفحة", "ink-900", "أسود"],
  ["coral-600", "أحمر", "الشعار، ودبابيس الخريطة، والغلط", "white", "أبيض"],
  ["palm-600", "أخضر", "الاتصال، وعلامة إن الشي تم", "white", "أبيض"],
  ["sand-50", "كريمي", "أرضية الصفحة", "ink-900", "أسود"],
];

const STYLE = `<style>
@page{size:297mm 210mm;margin:0}
body{padding:0!important;min-height:0!important;background:#fff}
.page{position:relative;width:297mm;height:210mm;overflow:hidden;break-after:page;background:${C("sand-50")};color:${C("ink-900")};font-family:${FONT}}
.page:last-of-type{break-after:auto}
.page :is(h1,h2,p,b,figure){margin:0}
.head{position:absolute;inset:15mm 20mm auto;display:flex;justify-content:space-between;align-items:center;border-bottom:.4mm solid ${C("line")};padding-bottom:4mm}
.head h2{font-weight:700;font-size:16pt;line-height:1.3}
.foot{position:absolute;inset:auto 20mm 10mm;display:flex;justify-content:space-between;font-size:8pt;font-weight:600;color:${C("ink-500")}}
.row{position:absolute;inset:37mm 28mm auto;display:flex;justify-content:space-between;align-items:flex-start}
.dev{width:${PHONE_W}mm}
.bez{display:block;width:${PHONE_W}mm;height:${PHONE_H}mm;border-radius:5mm;overflow:hidden;background:${C("ink-900")};border:.8mm solid ${C("ink-900")}}
.bez img{display:block;width:100%;height:100%;object-fit:cover}
figcaption{margin-top:3.6mm;display:flex;flex-direction:column;gap:.8mm}
figcaption b{font-weight:600;font-size:11pt}
figcaption span{font-size:8.5pt;line-height:1.5;color:${C("ink-600")}}
.wide{position:absolute;top:37mm;left:20mm;width:${DESK_W}mm;height:152mm;border-radius:3.5mm;overflow:hidden;border:.8mm solid ${C("ink-900")}}
.wide img{display:block;width:100%;height:100%;object-fit:cover;object-position:top center}
.cover{background:${C("sun-100")}}
.cover svg.sky{position:absolute;inset:0;width:100%;height:100%}
.cover .bez{position:absolute;top:20mm;left:42mm;width:${PHONE_W * COVER}mm;height:${PHONE_H * COVER}mm;border-radius:6.4mm}
.cover .words{position:absolute;top:27mm;right:24mm;width:120mm}
.cover h1{margin-top:9mm;font-weight:700;font-size:25pt;line-height:1.35}
.cover p{margin-top:4mm;font-size:12pt;line-height:1.7;color:${C("ink-800")}}
.cover .n{margin-top:8mm;display:flex;gap:12mm}
.cover .n b{display:block;font-weight:700;font-size:22pt;line-height:1.2}
.cover .n span{font-size:10pt;color:${C("ink-800")}}
.cover .url{position:absolute;bottom:13mm;right:24mm;left:140mm;display:flex;justify-content:space-between;align-items:baseline;font-weight:700;font-size:17pt}
.cover .url small{font-weight:600;font-size:10pt}
.grid{position:absolute;inset:37mm 20mm auto;display:grid;grid-template-columns:repeat(3,1fr);gap:7mm}
.sw{border-radius:5mm;overflow:hidden;border:.3mm solid ${C("line")};background:#fff}
.sw .fill{height:51mm;padding:4mm 5mm;display:flex;flex-direction:column;justify-content:flex-end;gap:.5mm}
.sw .fill b{font-weight:700;font-size:16pt;line-height:1.3}
.sw .fill span{font-size:8.5pt;font-weight:600}
.sw p{padding:3.6mm 5mm 4mm;font-size:10pt;line-height:1.5;color:${C("ink-700")}}
</style>`;

const cover = `<section class="page cover">
  <svg class="sky" viewBox="0 0 1123 794" preserveAspectRatio="none" aria-hidden="true">
    <circle cx="299" cy="346" r="272" fill="${C("sun-300")}"/>
    <rect y="640" width="1123" height="160" fill="${C("sea-400")}"/>
    <path d="M0 640H1123" stroke="${C("ink-900")}" stroke-width="7"/>
  </svg>
  <span class="bez"><img alt="" src="data:image/png;base64,${shots.places}"></span>
  <div class="words">
    ${logoWord(300, "light")}
    <h1>دليل الأماكن بالكويت، وبالكويتي</h1>
    <p>يشتغل على جوالك، وبدون إنترنت بعد أول زيارة. تدوّر بنفسك، تكلّم شوق، أو تكتب لسالم.</p>
    <div class="n">
      <div><b>${arabicDigits(PLACES_N)}</b><span>مكان</span></div>
      <div><b>${arabicDigits(CATS_N)}</b><span>تصنيفات</span></div>
      <div><b>١٠٠٪</b><span>عربي</span></div>
    </div>
  </div>
  <div class="url"><span dir="ltr">www.wainkw.com</span><small>معاينة التطبيق، ${arabicDigits(new Date().getFullYear())}</small></div>
</section>`;

const pages = [
  cover,
  inner("شوف المكان قبل ما تروح", `<div class="row">${screen("places")}${screen("place")}${screen(shots.map ? "map" : "search")}</div>`),
  inner("اسأل، أو سجّل مكانك", `<div class="row">${screen("shouq")}${screen("salem")}${screen("add")}</div>`),
  inner("على الكمبيوتر", `<div class="wide"><img alt="" src="data:image/png;base64,${big}"></div>`),
  inner("كل لون وشغله", `<div class="grid">${COLOURS.map(([token, name, does, on, onName]) => `<div class="sw">
    <div class="fill" style="background:${C(token)};color:${on === "white" ? "#fff" : C(on)}"><b>${name}</b><span>${onName} عليه ${contrast(token, on)}</span></div>
    <p>${does}</p></div>`).join("")}</div>`),
];

/* ── out ── */
mkdirSync(IMG, { recursive: true });
const sheet = await site.open(SCALE);
await sheet.goto(`${site.base}/about/`, { waitUntil: "networkidle" });
for (const [i, page] of pages.entries()) {
  const file = join(IMG, `wain-preview-${i + 1}.png`);
  // A screenshot rounds, so each is cut to one size; and it carries no density,
  // so a print tool would place a 3840px page at 1.35 metres without this.
  await sharp(await draw(sheet, STYLE + page, PAGE.w, PAGE.h))
    .resize(OUT.w, OUT.h, { fit: "cover" })
    .withMetadata({ density: DPI })
    .png({ compressionLevel: 9, palette: true, quality: 92 })
    .toFile(file);
}
await draw(sheet, STYLE + pages.join(""), PAGE.w, PAGE.h);
await sheet.pdf({ path: PDF, printBackground: true, preferCSSPageSize: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } });
await site.close();

const mb = (f) => (statSync(f).size / 1e6).toFixed(2);
console.log(`gen-preview: docs/wain-app-preview.pdf ${mb(PDF)} MB, and ${pages.length} pages in docs/preview-pages/ ` +
  `(${pages.map((_, i) => mb(join(IMG, `wain-preview-${i + 1}.png`))).join(", ")} MB) ✓`);
