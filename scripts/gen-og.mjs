/**
 * The pictures a shared link shows: one card per place in public/og/, and the
 * site's own, public/og.jpg. With them public/brand/kuwait-mix.png, the one
 * picture of the landmarks together, which is there to be sent by itself.
 *
 * Every place page pointed at one shared og.jpg, so sharing any of the
 * seventeen on WhatsApp showed the same picture. This composites each place's
 * own drawing, name and area into its own 1200×630 card: the header of its
 * page, at the size of a preview, in the page's own colours — the drawing in
 * front of the sun, on the line, with the sea under it (23 December; it was
 * white line art on navy until then).
 *
 * Until 22 December the drawing was whatever stood at the top of the page,
 * which for thirty-nine places was their category's: برج التحرير went out on
 * WhatsApp under two cropped spheres of أبراج الكويت.
 *
 * The site's card is the owner's own picture (22 December): his logo in white on
 * his red, beside a round piece of the home page's picture. It came with its two
 * lines set in the font the site had then, so it is drawn here now, the same
 * picture to the pixel in everything but the letters.
 *
 * Chromium lays a card out in the site's own Rubik (lib/site-page.mjs); sharp
 * cuts the round picture and does the encode. There is no grain any more: it
 * was there to stop a gradient banding, and nothing here is one.
 *
 * Run: npm run build && npm run og
 *
 * It reads the built site, and serves out/ itself to do so. Set OG_BASE to
 * point it at a server you are already running instead.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { logoPin, logoWord } from "./lib/logo.mjs";
import { C, draw, FONT, openSite } from "./lib/site-page.mjs";

const OUT = "public/og";
const W = 1200;
const H = 630;

/** The words' lane, beside the drawing. A chat shows a card about 300px wide, a
 *  quarter of its size, so nothing on one is under 27px. */
const TEXT_W = 568;

/**
 * dir="ltr" on the card is deliberate. The page this is injected into is
 * dir="rtl", so logical insets flipped the whole layout — the first run put
 * the coral edge on the wrong side and ran the art straight through the name.
 * The card is a fixed canvas, so its lanes are physical; only the Arabic text
 * block is RTL.
 */
function card({ nameAr, name, areaAr, rating, closed, art, wide }) {
  // As large as one line holds, up to 94px: `wide` is the name's width at 100px.
  // Under 68 it goes on two lines instead, which only the longest need.
  const one = Math.floor((100 * TEXT_W) / wide);
  const nameSize = one >= 68 ? Math.min(94, one) : 66;
  // The drawing's ground is at 40 of its 48 units: the line across the card.
  const size = 456, top = 50, ground = top + (size * 40) / 48;
  return `
<div dir="ltr" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
            background:#fff;color:${C("ink-900")};font-family:${FONT};">

  <!-- PlaceDrawing, as the page draws it: its own sun, line and sea. The sea is
       part of it, so the card's whole lower half is the drawing's. -->
  <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.3"
       stroke-linecap="round" stroke-linejoin="round"
       style="--w2:1.15;--white:#fff;--sea:${C("coral-600")};--tube:6.2;--no:none;
              position:absolute;left:76px;top:${top}px;width:${size}px;height:${size}px;overflow:visible;">${art}</svg>

  <!-- Above the line: what and where. -->
  <div dir="rtl" style="position:absolute;right:64px;bottom:${H - ground + 36}px;width:${TEXT_W}px;">
    <div style="font-size:${nameSize}px;font-weight:700;line-height:1.16;${one >= 68 ? "white-space:nowrap" : "text-wrap:balance"};">${nameAr}</div>
    <div dir="ltr" style="margin-top:6px;font-size:${name.length > 32 ? 27 : 32}px;color:${C("ink-600")};text-align:right;">${name}</div>
    <div style="margin-top:18px;font-size:34px;font-weight:600;color:${C("ink-800")};display:flex;align-items:center;gap:12px;">
      ${logoPin(38, "light")}${areaAr}
    </div>
  </div>

  <!-- Under it: whose card this is. 224px here is the logo's smallest, 56px,
       in the 300px picture a chat shows. White on his red, the site's logo
       since 1 January; the water under it is the same red now, so the words
       beside it are white. From the bottom, so it clears the waves of the
       places that stand in water. -->
  <div dir="rtl" style="position:absolute;right:64px;bottom:14px;display:flex;align-items:center;gap:30px;color:#fff;">
    <span style="display:flex;background:${C("coral-600")};border-radius:28px;padding:26px;">${logoWord(224, "white")}</span>
    <span style="display:flex;flex-direction:column;align-items:flex-start;gap:12px;">
      ${closed ? `<span style="background:${C("ink-900")};color:#fff;padding:13px 28px;border-radius:999px;font-size:34px;font-weight:700;line-height:1.1;">مسكّر</span>` : rating ? `<span style="display:inline-flex;align-items:center;gap:10px;background:#fff;
                 color:${C("ink-900")};padding:11px 20px;border-radius:999px;font-size:32px;font-weight:700;line-height:1;">
        <svg viewBox="0 0 24 24" style="width:30px;height:30px;" fill="${C("coral-600")}"><path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5-5.8-3-5.8 3 1.1-6.5L2.6 9.4l6.5-.9z"/></svg>
        ${rating}
      </span>` : ""}
      ${closed ? "" : `<span style="font-size:32px;font-weight:600;line-height:1.3;">وين الطلعة اليوم؟</span>`}
    </span>
  </div>
</div>`;
}

/** The owner's site card, measured off the picture he sent. `round` is the
 *  piece of the home page's picture his circle shows. */
const siteCard = (round) => `
<div dir="ltr" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
            background:${C("coral-600")};color:#fff;font-family:${FONT};">
  <div style="position:absolute;left:80px;top:128px;display:flex;">${logoWord(500, "white")}</div>
  <div dir="rtl" style="position:absolute;right:620px;top:399px;font-size:52px;font-weight:700;line-height:1.4;white-space:nowrap;">وين الطلعة اليوم؟</div>
  <div style="position:absolute;right:620px;top:470px;font-size:31px;font-weight:600;line-height:1.3;">wainkw.com</div>
  <img alt="" src="data:image/png;base64,${round}" style="position:absolute;left:638px;top:51px;width:528px;height:528px;border-radius:50%;">
</div>`;

/**
 * Kuwait's landmarks on one line, with the flag. It had line art of its own
 * (scripts/og-compose.html, until 23 December) beside the site's drawings of
 * the same towers; these are the site's, each at its own size and all in one
 * weight of line. The logo and the flag have the sky to themselves, so what
 * stands under them is short.
 */
const GROUND_Y = 500;
const SKYLINE = [
  ["entertainment-city", 134, 280],
  ["grand-mosque", 362, 262],
  ["kuwait-towers", 606, 440],
  ["liberation-tower", 804, 330],
  ["al-hamra-tower", 936, 292],
  ["seif-palace", 1080, 280],
];
const mixCard = (bare) => `
<div dir="ltr" style="width:${W}px;height:${H}px;position:relative;overflow:hidden;
            background:#fff;color:${C("ink-900")};font-family:${FONT};">
  <svg viewBox="0 0 ${W} ${H}" style="position:absolute;inset:0;" fill="none" stroke="currentColor" stroke-width="9" stroke-linejoin="round" stroke-linecap="round">
    <circle cx="606" cy="292" r="236" stroke="none" fill="${C("coral-200")}"/>
    <path d="M241 ${GROUND_Y}V52"/>
    <path d="M241 66c-54-12-108 12-162 0v88c54 12 108-12 162 0Z" fill="#fff"/>
    <path d="M241 66c-54-12-108 12-162 0v29c54 12 108-12 162 0Z" stroke="none" fill="${C("palm-600")}"/>
    <path d="M241 125c-54-12-108 12-162 0v29c54 12 108-12 162 0Z" stroke="none" fill="${C("coral-600")}"/>
    <path d="M241 66 199 93v30l42 31Z" stroke="none" fill="currentColor"/>
    <path d="M241 66c-54-12-108 12-162 0v88c54 12 108-12 162 0Z"/>
    <rect x="-20" y="${GROUND_Y}" width="${W + 40}" height="200" fill="${C("coral-600")}"/>
  </svg>
  ${SKYLINE.map(([slug, x, size]) => `
  <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="${(9 * 48) / size}" stroke-linecap="round" stroke-linejoin="round"
       style="--w2:${(8 * 48) / size};--white:#fff;--sea:${C("coral-600")};--tube:6.2;--no:none;
              position:absolute;left:${x - size / 2}px;top:${GROUND_Y - (size * 40) / 48}px;width:${size}px;height:${size}px;overflow:visible;">${bare[slug]}</svg>`).join("")}
  <div dir="rtl" style="position:absolute;right:64px;top:54px;display:flex;flex-direction:column;align-items:flex-start;gap:14px;">
    <span style="display:flex;background:${C("coral-600")};border-radius:32px;padding:30px;">${logoWord(256, "white")}</span>
    <span style="font-size:35px;font-weight:700;line-height:1.3;">وين الطلعة اليوم؟</span>
  </div>
  <div style="position:absolute;left:0;right:0;top:${GROUND_Y + 34}px;color:#fff;text-align:center;font-size:48px;font-weight:700;line-height:1.3;">www.wainkw.com</div>
</div>`;

const homePicture = () =>
  sharp("brand-source/home-hero.png").extract({ left: 356, top: 658, width: 622, height: 622 }).resize(1056, 1056).png().toBuffer();

/** The encode. Every colour on a card is flat, so there is nothing to dither
 *  and the same card is the same file: a diff means a real change. */
const encode = (png, quality) => sharp(png).jpeg({ quality, chromaSubsampling: "4:4:4", mozjpeg: true }).toBuffer();

// Same shape of read as gen-schema: the source of truth is places.ts, and the
// \s* after the colon matters because long values wrap onto their own line.
const src = readFileSync("src/lib/places.ts", "utf8");
const str = (b, k) => (b.match(new RegExp(`${k}:\\s*"((?:[^"\\\\]|\\\\.)*)"`)) || [])[1];
const num = (b, k) => (b.match(new RegExp(`${k}:\\s*([-\\d.]+)`)) || [])[1];
const places = src
  .slice(src.indexOf("export const places"))
  .split(/\n {2}\{\n/)
  .slice(1)
  .map((b) => ({
    slug: str(b, "slug"),
    nameAr: str(b, "nameAr"),
    name: str(b, "name"),
    areaAr: str(b, "areaAr"),
    rating: num(b, "rating"),
    // Nobody's outing: its card says so, and not how it was rated.
    closed: /^ {4}closed:/m.test(b),
  }));

const site = await openSite({ name: "gen-og", port: 4173, base: process.env.OG_BASE });
const { base: BASE } = site;
mkdirSync(OUT, { recursive: true });
const page = await site.open();

let made = 0;
/** Each place's drawing without its sun and its sea, for the picture of them all. */
const bare = {};
for (const p of places) {
  // Load the real page first: it carries the font and the hero art we lift.
  await page.goto(`${BASE}/places/${p.slug}/`, { waitUntil: "networkidle" });
  await page.waitForTimeout(120);

  /* By the attribute that says what it is, not by a class: the first selector
     this had was `div.rounded-3xl.shadow-lg svg`, and it matched nothing from
     the day the corner changed. */
  const [art, own] = await page.evaluate(() => {
    const svg = document.querySelector("[data-place-hero] svg[data-drawing]");
    return [svg?.innerHTML ?? "", svg?.querySelector(":scope > g")?.innerHTML ?? ""];
  });
  bare[p.slug] = own;
  if (!art) {
    console.warn(`og: no drawing found for ${p.slug} — skipped`);
    continue;
  }

  const arabicDigits = p.rating && String(p.rating).replace(".", "٫").replace(/[0-9]/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
  const wide = await page.evaluate(async (t) => {
    const name = getComputedStyle(document.documentElement).getPropertyValue("--font-arabic").split(",")[0];
    await document.fonts.load(`700 100px ${name}`, t);
    const c = document.createElement("canvas").getContext("2d");
    c.font = `700 100px ${name}`;
    return c.measureText(t).width;
  }, p.nameAr);
  const html = card({ ...p, rating: arabicDigits, art, wide });
  // Sixteen places have no rating, and until 22 December their cards said
  // «undefined» beside a star, in every WhatsApp chat they were sent to.
  if (/undefined|null|NaN/.test(html)) throw new Error(`og: ${p.slug}'s card says ${html.match(/undefined|null|NaN/)[0]}`);
  writeFileSync(`${OUT}/${p.slug}.jpg`, await encode(await draw(page, html, W, H), 70));
  made++;
}

await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
writeFileSync("public/og.jpg", await encode(await draw(page, siteCard((await homePicture()).toString("base64")), W, H), 88));

// Twice the size: it is sent as a picture, not as the small one beside a link.
const missing = SKYLINE.filter(([slug]) => !bare[slug]).map(([slug]) => slug);
if (missing.length) throw new Error(`og: no drawing on the page of ${missing.join(", ")}, for kuwait-mix.png`);
const wide = await site.open(2);
await wide.goto(`${BASE}/`, { waitUntil: "networkidle" });
writeFileSync("public/brand/kuwait-mix.png", await sharp(await draw(wide, mixCard(bare), W, H)).png({ palette: true, colours: 128, effort: 10 }).toBuffer());

await site.close();
console.log(`gen-og: ${made} place cards written to ${OUT}/, with public/og.jpg and public/brand/kuwait-mix.png ✓`);
if (made !== places.length) {
  console.warn(`gen-og: expected ${places.length} — check the warnings above`);
  process.exitCode = 1;
}
