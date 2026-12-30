#!/usr/bin/env node
/**
 * The home hero, at every width:  npm run audit:home-hero   (needs npm run build)
 *
 * The hero is one picture (brand-source/home-hero.png, shipped by
 * gen-home-hero.mjs) with two controls placed on it in its own coordinates:
 * the sun is the link to /find and carries «إلى وين؟ / ابدأ». Nothing else
 * goes on it: «دوّر باسم المكان» sat on the sea for a day and was moved to a
 * row under the picture on request. Placing things on a picture is a promise about
 * pixels the layout code never sees — that the label is on the yellow of the
 * disc and not across a tower — so
 * this keeps it by looking: it maps each control's rendered box back into the
 * master and reads the pixels under it.
 *
 * Until 2 October this audited a drawn skyline with a sun dial floating over
 * it, where the question was whether the dial covered the dome or the spheres
 * at a given width; it failed at 9 of these 14 widths on the layout before
 * that one. The picture is laid out in its own coordinates, so that question
 * is gone, and the one that replaced it is above.
 *
 * What is checked, at each width:
 *
 *   1. The generated half is current (gen-home-hero.mjs --check).
 *   2. The page does not slide sideways.
 *   3. Below `sm` the picture is full width; from `sm` it stands at the
 *      screen's height, centred. It has the master's ratio, sits inside the
 *      screen, and actually loaded. From `sm` it is whole; below `sm` the
 *      clip keeps its top 68.5% (the sea is cut on purpose, 2 November; the cut moved to the waterline on 25 November), and the
 *      sun, the labels and the search link must all sit in what remains.
 *   4. The sun link is a circle on the picture's sun: centre and diameter
 *      within SUN_TOL_PX of the disc's, measured in the master.
 *   5. The label («إلى وين؟» and «ابدأ») lies on the disc: at least
 *      ON_SUN_MIN of the master's pixels under each box are the disc's yellow.
 *   6. The way to /search is under the picture, not on it, and on screen.
 *   7. Nothing is too small to read or tap: «ابدأ» at the 11px floor, the sun
 *      no smaller than SUN_MIN_PX.
 *   8. Text drawn straight on the picture reads against the pixels under it
 *      (WCAG AA). audit:color cannot do this one: it reads backgrounds from
 *      CSS, and the picture is an <img>, so to it the label is on the page.
 *
 * It fails if it finds no picture, so a selector that drifts cannot pass
 * vacuously.
 */
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import sharp from "sharp";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "out");
const CHROMIUM = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium";
const PORT = 4239;

/** Phone, small tablet, tablet, laptops, desktop, wide, and a phone on its side. */
const VIEWPORTS = [
  [320, 640], [360, 780], [390, 844], [430, 932], [640, 900], [768, 1024], [1024, 768],
  [1100, 900], [1280, 800], [1366, 768], [1440, 900], [1680, 1050], [1920, 1080], [844, 390],
];
const SUN_TOL_PX = 2;
const ON_SUN_MIN = 0.97;
const SUN_MIN_PX = 120;
const FLOOR_PX = 11;

try {
  execFileSync("node", [join(ROOT, "scripts/gen-home-hero.mjs"), "--check"], { cwd: ROOT, stdio: "pipe" });
} catch (e) {
  console.error(`${e.stderr}`.trim() + "\n— run `npm run home-hero` and commit the result");
  process.exit(1);
}
// The pictures of «معالم الكويت» have their own generated half. A drawn
// stand-in left in any slot is a warning here, naming the slots it holds back,
// and a refusal in deploy:plan — see scripts/gen-landmarks.mjs.
try {
  execFileSync("node", [join(ROOT, "scripts/gen-landmarks.mjs"), "--check"], { cwd: ROOT, encoding: "utf8", stdio: "pipe" });
} catch (e) {
  console.error(`${e.stderr}`.trim() + "\n— run `npm run landmarks` and commit the result");
  process.exit(1);
}
const landmarksTs = readFileSync(join(ROOT, "src/lib/landmarks.g.ts"), "utf8");
const LANDMARKS = (landmarksTs.match(/\{[^{}]*\}/g) ?? [])
  .map((e) => ({
    slug: /slug: "([^"]+)"/.exec(e)?.[1],
    src: /src: "([^"]+)"/.exec(e)?.[1],
    focus: (/focus: \[([^\]]+)\]/.exec(e)?.[1] ?? "0.5, 0.5").split(",").map(Number),
    source: /source: "([a-z-]+)"/.exec(e)?.[1],
  }))
  .filter((l) => l.slug && l.src);
const list = (name) => [...(new RegExp(`${name}: readonly string\\[\\] = \\[([^\\]]*)\\]`).exec(landmarksTs)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const SHOW = list("SHOW");
const PLACE_SLOTS = list("PLACE_SLOTS");
{
  const drawn = new Set(LANDMARKS.filter((l) => l.source !== "ai").map((l) => l.slug));
  const held = [
    SHOW.some((s) => drawn.has(s)) && `the slideshow (${SHOW.filter((s) => drawn.has(s)).length} of ${SHOW.length} drawn)`,
    PLACE_SLOTS.some((s) => drawn.has(s)) && `${PLACE_SLOTS.filter((s) => drawn.has(s)).length} card(s) and page top(s)`,
  ].filter(Boolean);
  if (held.length)
    console.log(`  ! landmarks: ${drawn.size} drawn stand-in(s) hold back ${held.join(" and ")} — they wait for the real pictures and may not be deployed`);
}
if (!existsSync(join(OUT, "index.html"))) {
  console.error("out/ is missing — run npm run build first.");
  process.exit(1);
}

// The master, as pixels, and what counts as disc and as water in it. The disc
// is one flat yellow (#ffc93c); the sea is five flat blues, every one with
// blue well above red, where a sail is cream, a hull black and a flag red.
const { data: px, info } = await sharp(join(ROOT, "brand-source/home-hero.png"))
  .removeAlpha().raw().toBuffer({ resolveWithObject: true });
const at = (x, y) => {
  const i = (Math.min(info.height - 1, Math.max(0, y)) * info.width + Math.min(info.width - 1, Math.max(0, x))) * 3;
  return [px[i], px[i + 1], px[i + 2]];
};
const isSun = ([r, g, b]) => Math.abs(r - 0xff) < 8 && Math.abs(g - 0xc9) < 10 && Math.abs(b - 0x3c) < 14;
const lum = (c) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
};
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** Share of the master's pixels in [x0,x1)×[y0,y1) (master px) that pass `test`. */
function share(box, test) {
  let hit = 0, n = 0;
  for (let y = Math.round(box.y0); y < box.y1; y += 2)
    for (let x = Math.round(box.x0); x < box.x1; x += 2) { n++; if (test(at(x, y))) hit++; }
  return n ? hit / n : 0;
}

// The disc, re-measured off the master rather than trusted from the generator,
// so a wrong number there (or a replaced picture) is caught here.
const G = JSON.parse(readFileSync(join(ROOT, "src/lib/home-hero.g.ts"), "utf8").match(/HOME_HERO_PX = (\{.*\}) as const/)[1]);
{
  // The first rim-coloured pixel from the left along the disc's row, and from
  // the top along its column. Rim and fill are both strongly yellow; the
  // halo, the sky and the Liberation Tower's cream all carry far more blue.
  const rim = ([r, g, b]) => r > 0xd0 && g > 0x90 && b < 0x40;
  let left = -1, top = -1;
  for (let x = 0; x < G.sun.cx && left < 0; x++) if (rim(at(x, G.sun.cy))) left = x;
  for (let y = 0; y < G.sun.cy && top < 0; y++) if (rim(at(G.sun.cx, y))) top = y;
  if (Math.abs(G.sun.cx - left - G.sun.r) > 2 || Math.abs(G.sun.cy - top - G.sun.r) > 2) {
    console.error(`the sun in home-hero.png is not where gen-home-hero.mjs says: rim at x ${left} (row ${G.sun.cy}) and y ${top} (column ${G.sun.cx}), expected ${G.sun.cx - G.sun.r} and ${G.sun.cy - G.sun.r}. Re-measure SUN.`);
    process.exit(1);
  }
}

const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".avif": "image/avif", ".webp": "image/webp",
  ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon", ".txt": "text/plain" };
const server = createServer((req, res) => {
  let p = decodeURIComponent(req.url.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  let f = join(OUT, p);
  if (!existsSync(f) && existsSync(f + ".html")) f += ".html";
  if (!existsSync(f) || !f.startsWith(OUT)) { res.writeHead(404); return res.end("nope"); }
  res.writeHead(200, { "content-type": MIME[extname(f)] || "application/octet-stream" });
  res.end(readFileSync(f));
});
await new Promise((r) => server.listen(PORT, r));

const { chromium } = await import("playwright");
const browser = await chromium.launch({ executablePath: CHROMIUM });

let problems = 0;
const say = (msg) => { console.log("  ✗ " + msg); problems++; };

console.log("\n── the home hero: the picture, its sun, and the search link under it ──");

for (const [width, height] of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width, height }, locale: "ar-KW" });
  const page = await ctx.newPage();
  await page.goto(`http://localhost:${PORT}/`, { waitUntil: "networkidle" });
  await page.waitForTimeout(150);

  const m = await page.evaluate(() => {
    const img = document.querySelector("main section img");
    if (!img) return null;
    const sec = img.closest("section");
    const box = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; };
    const sun = sec.querySelector('a[href^="/find"]');
    const spans = sun ? [...sun.querySelectorAll("span")].filter((s) => s.children.length === 0 && s.textContent.trim()) : [];
    // The visible one: AppTabBar's tab is in the DOM and painted by nothing.
    const pill = [...document.querySelectorAll('main a[href^="/search"]')]
      .find((a) => a.getClientRects().length && getComputedStyle(a).visibility !== "hidden");
    // The box that clips the picture: on a phone it cuts the sea away
    // (HomeHero.tsx), from `sm` it is the picture's own height.
    const clip = box(img.closest("div.home-hero").parentElement);
    return {
      img: box(img), clip, sec: box(sec), loaded: img.complete && img.naturalWidth > 0,
      sun: sun && box(sun),
      labels: spans.map((s) => {
        const cs = getComputedStyle(s);
        return { text: s.textContent.trim(), box: box(s), font: parseFloat(cs.fontSize), weight: parseInt(cs.fontWeight, 10),
          color: cs.color, ownBg: cs.backgroundColor !== "rgba(0, 0, 0, 0)" };
      }),
      pill: pill && box(pill),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      vw: document.documentElement.clientWidth,
      vh: window.innerHeight,
    };
  });

  const where = `${width}×${height}`;
  if (!m) { say(`${where}: no picture in the hero — the audit would pass vacuously`); await ctx.close(); continue; }
  const before = problems;
  const { img } = m;
  const k = info.width / img.w; // master px per css px
  const toMaster = (b) => ({ x0: (b.l - img.l) * k, y0: (b.t - img.t) * k, x1: (b.l + b.w - img.l) * k, y1: (b.t + b.h - img.t) * k });

  if (m.overflow > 1) say(`${where}: the page is ${m.overflow}px wider than the screen`);
  if (!m.loaded) say(`${where}: the picture did not load`);
  if (Math.abs(img.h / img.w - info.height / info.width) > 0.01) say(`${where}: the picture is ${Math.round(img.w)}×${Math.round(img.h)}, not the master's ratio — it is being stretched or cropped`);
  if (img.l < -0.5 || img.l + img.w > m.vw + 0.5) say(`${where}: the picture runs off the screen`);
  // Below `sm` the picture is the full width. From `sm` it stands at the
  // screen's height, centred, with its edge colours carried to the sides, so
  // the places come up on the second screen (owner, 9 December). On a computer
  // it had been the full width since 2 October, about 2.5 screens tall, and the
  // places started 2,347px down at 1280×800. Never cropped either way — the
  // ratio check above holds that.
  else if (width < 640) { if (img.w < m.vw - 0.5) say(`${where}: the picture is ${Math.round(img.w)}px wide on a ${m.vw}px phone — below sm it spans the full width`); }
  else {
    const wantH = Math.min(Math.max(448, m.vh - 48), 992);
    if (Math.abs(img.h - wantH) > 1.5) say(`${where}: the picture is ${Math.round(img.h)}px tall — from sm it stands at the screen's height (${wantH}px)`);
    if (Math.abs(img.l - (m.vw - img.l - img.w)) > 1.5) say(`${where}: the picture is not centred (${Math.round(img.l)}px left, ${Math.round(m.vw - img.l - img.w)}px right)`);
  }
  // The visible picture. From `sm` it is the whole picture. Below `sm` the
  // clip keeps the top 68.5% (1315 of the master's 1920 px, the rule written in
  // HomeHero.tsx) and nothing else: the sea below it is cut on purpose.
  const phone = width < 640;
  const visibleH = m.clip.h;
  const want = phone ? (1315 / 1920) * img.h : img.h;
  if (Math.abs(visibleH - want) > 1) say(`${where}: the visible picture is ${Math.round(visibleH)}px, expected ${Math.round(want)}px${phone ? " (the top 68.5% on a phone)" : " (the whole picture)"}`);
  if (Math.abs(m.clip.t - img.t) > 0.5) say(`${where}: the picture does not start at the top of its clip`);
  const visibleEnd = m.clip.t + m.clip.h;
  if (img.t < m.sec.t - 0.5) say(`${where}: the picture starts above its section`);
  if (!phone && img.t + img.h > m.sec.t + m.sec.h + 0.5) say(`${where}: the section cuts the picture`);
  if (phone && Math.abs(m.sec.t + m.sec.h - visibleEnd) > 0.5) say(`${where}: the section does not end where the phone's cut is`);
  if (m.sun && m.sun.t + m.sun.h > visibleEnd + 0.5) say(`${where}: the sun reaches below the visible picture`);

  if (!m.sun) say(`${where}: no sun link to /find`);
  else {
    const cx = (m.sun.l + m.sun.w / 2 - img.l) * k, cy = (m.sun.t + m.sun.h / 2 - img.t) * k, d = m.sun.w * k;
    const tol = SUN_TOL_PX * k;
    if (Math.abs(cx - G.sun.cx) > tol || Math.abs(cy - G.sun.cy) > tol || Math.abs(d - 2 * G.sun.r) > 2 * tol || Math.abs(m.sun.w - m.sun.h) > 1)
      say(`${where}: the sun link is not on the sun — centre (${cx.toFixed(0)}, ${cy.toFixed(0)}) ⌀${d.toFixed(0)} in the master, the disc is (${G.sun.cx}, ${G.sun.cy}) ⌀${2 * G.sun.r}`);
    if (m.sun.w < SUN_MIN_PX) say(`${where}: the sun is ${Math.round(m.sun.w)}px — under ${SUN_MIN_PX}px it stops being the page's main control`);
  }
  if (m.labels.length < 2) say(`${where}: the sun carries ${m.labels.length} label(s), expected «إلى وين؟» and «ابدأ»`);
  for (const l of m.labels) {
    const on = share(toMaster(l.box), isSun);
    if (on < ON_SUN_MIN) say(`${where}: «${l.text}» is ${(on * 100).toFixed(0)}% on the sun's yellow — it reaches past the disc or over a tower`);
    if (l.font < FLOOR_PX - 0.05) say(`${where}: «${l.text}» is ${l.font.toFixed(1)}px — under the ${FLOOR_PX}px floor`);
    if (!l.ownBg) {
      // Against the darkest and the lightest pixel under it: the worst case.
      const fg = l.color.match(/\d+/g).slice(0, 3).map(Number);
      const b = toMaster(l.box);
      let worst = Infinity;
      for (let y = Math.round(b.y0); y < b.y1; y += 2)
        for (let x = Math.round(b.x0); x < b.x1; x += 2) worst = Math.min(worst, contrast(fg, at(x, y)));
      const need = l.font >= 24 || (l.font >= 18.66 && l.weight >= 700) ? 3 : 4.5;
      if (worst < need) say(`${where}: «${l.text}» is ${worst.toFixed(2)}:1 against the picture under it — needs ${need}`);
    }
  }
  if (!m.pill) say(`${where}: no visible link to /search on the home page — it is the web's only one`);
  else if (m.pill.t < visibleEnd - 0.5) say(`${where}: «دوّر باسم المكان» is on the picture (top ${Math.round(m.pill.t)}px, picture ends ${Math.round(visibleEnd)}px) — it belongs in the row under it`);

  if (problems === before) {
    const lab = m.labels.map((l) => `${l.font.toFixed(0)}px`).join("/");
    console.log(`  ✓ ${where.padEnd(10)} picture ${Math.round(img.w)}×${Math.round(img.h)} · sun ⌀${Math.round(m.sun.w)} · labels ${lab}`);
  }
  await ctx.close();
}

await browser.close();
server.close();

/*
 * ── «معالم الكويت»: the words on the slideshow's pictures ──
 *
 * Direction A (the owner's pick, 3 October) writes the name and the area in
 * white on the picture, over a fade. audit:color cannot see that background —
 * it is an <img> — so this does what it would, for every slide, whether its
 * picture is real or a stand-in, at the two shapes the box takes:
 *
 *   phone  6:5 (and the 640–1023 band, which keeps the phone's type)   2:1 from 640
 *   desk   2:1 inside max-w-6xl, with the larger type
 *
 * The picture is cut as CSS cuts it (object-cover, object-position = focus),
 * the fade is laid over it as LandmarksShow.tsx draws it — ink-900 at 90% at
 * the foot, 80% at 45% of the caption's height, nothing at its top — and white
 * text is measured against the brightest result under each line: 4.5:1 for the
 * area, 3:1 for the name (20px bold and up is large text). The lines' heights
 * are the classes' own numbers, written out below.
 *
 * It is not run through a browser because nothing about it depends on one: the
 * picture, the fade and the type are all known here.
 */
{
  const INK = [0x14, 0x12, 0x0f];
  // The fade's stops are read out of the component, not retyped here: a fade
  // made lighter there must fail here.
  const stops = /from-ink-900\/(\d+) via-ink-900\/(\d+) via-(\d+)% to-ink-900\/(\d+)/.exec(
    readFileSync(join(ROOT, "src/components/LandmarksShow.tsx"), "utf8"),
  );
  if (!stops) {
    console.log("  ✗ could not read the caption's fade (from-ink-900/… via-ink-900/… via-…% to-ink-900/…) out of LandmarksShow.tsx");
    process.exit(1);
  }
  const [foot, mid, at, top] = [stops[1] / 100, stops[2] / 100, stops[3] / 100, stops[4] / 100];
  const fade = (t) => (t <= at ? foot + (mid - foot) * (t / at) : mid + (top - mid) * ((t - at) / (1 - at)));
  // Caption boxes, in CSS px from the box's foot: [from, to] for each line.
  const LAYOUTS = [
    { name: "phone", ratio: 6 / 5, boxW: 390, caption: 128.5, area: [14, 35], title: [37, 64.5] },
    { name: "tablet", ratio: 2, boxW: 768, caption: 128.5, area: [14, 35], title: [37, 64.5] },
    { name: "desk", ratio: 2, boxW: 1120, caption: 199.75, area: [24, 48], title: [52, 87.75] },
  ];
  console.log("\n── «معالم الكويت»: white words on each picture, over the fade ──");
  for (const slug of SHOW) {
    const l = LANDMARKS.find((x) => x.slug === slug);
    if (!l) { console.log(`  ✗ ${slug}: in SHOW but not in landmarks.g.ts`); problems++; continue; }
    const file = join(ROOT, "public", l.src);
    if (!existsSync(file)) { console.log(`  ✗ ${slug}: ${l.src} is missing`); problems++; continue; }
    const { data, info: im } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const results = [];
    for (const L of LAYOUTS) {
      const boxH = L.boxW / L.ratio;
      // object-cover: scale the picture to cover the box; object-position: the
      // focus point of the picture lands on the same fraction of the box.
      const scale = Math.max(L.boxW / im.width, boxH / im.height);
      const offX = (im.width * scale - L.boxW) * l.focus[0];
      const offY = (im.height * scale - boxH) * l.focus[1];
      const worstOf = ([from, to], startShare) => {
        let worst = Infinity;
        for (let y = boxH - to; y <= boxH - from; y += 1) {
          const t = (boxH - y) / L.caption;
          const a = fade(t);
          // The words stand at the start of the row — the right in RTL.
          for (let x = L.boxW * (1 - startShare); x < L.boxW; x += 2) {
            const sx = Math.min(im.width - 1, Math.floor((x + offX) / scale));
            const sy = Math.min(im.height - 1, Math.floor((y + offY) / scale));
            const i = (sy * im.width + sx) * 3;
            const under = [0, 1, 2].map((c) => a * INK[c] + (1 - a) * data[i + c]);
            worst = Math.min(worst, contrast([255, 255, 255], under));
          }
        }
        return worst;
      };
      const area = worstOf(L.area, 0.7);
      const title = worstOf(L.title, 0.7);
      const ok = area >= 4.5 && title >= 3;
      if (!ok) problems++;
      results.push(`${ok ? "" : "✗ "}${L.name} ${title.toFixed(1)}/${area.toFixed(1)}`);
    }
    console.log(`  ${results.some((r) => r.startsWith("✗")) ? "✗" : "✓"} ${slug.padEnd(20)} ${l.source === "ai" ? "picture " : "stand-in"}  name/area ${results.join(" · ")}`);
  }
}

if (problems) {
  console.log(`\n${problems} problem(s) — see the header of scripts/audit-home-hero.mjs, src/components/HomeHero.tsx and LandmarksShow.tsx\n`);
  process.exit(1);
}
console.log(`\n0 errors — the picture is whole and the sun is where it says and the search link is under it, at ${VIEWPORTS.length} sizes.\n`);
