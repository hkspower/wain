/**
 * Social cards — one Kuwaiti sentence, drawn big.
 *
 * The same look as a share card (gen-og.mjs) and the same way of drawing it:
 * the site's own Rubik, the site's own colours, a place's own drawing in front
 * of the sun with the sea under it.
 *
 * THE SENTENCE COMES FIRST
 *
 * A feed is a place where the picture is seen before anything is read, and a
 * pin is the shape every other map app uses at that size. The sentence is the
 * thing nobody else has: «وين الطلعة اليوم؟» is Kuwaiti, it is the question the
 * site answers, and it survives being a thumbnail. So the words carry the card,
 * and the logo stands at the foot of it beside the address, for somebody who
 * wants to go. (These had no logo at all until 23 December. The logo is a word
 * now, and it is the same word the sentence starts with.)
 *
 * Every sentence is lifted from the site or from صوت وين's own lines rather
 * than written for a poster — see src/lib/voice-lines.ts and WAIN_AI_COPY.
 * «قول» not «قل», «شنو» not «ماذا», «الربع» not «الأصدقاء»: the dialect rules
 * in wain-ai.ts apply to a caption exactly as they apply to a spoken line, and
 * an ad that slips into MSA sounds like a different company.
 *
 * Every ground is one flat colour. The cards were gradients in the site's old
 * eight — navy, amber, red, brown, green — and needed grain and a vignette to
 * hold them together; a brown and a green are not this site's any more.
 *
 * These are NOT shipped with the site. They go to social/, which is gitignored:
 * deploy.php prunes anything in the artifact that is not in the manifest, and
 * marketing images have no reason to be in a docroot at all.
 *
 * Run: npm run build && npm run social
 */
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { logoWord } from "./lib/logo.mjs";
import { arabicDigits, C, draw, FONT, openPlaces, openSite } from "./lib/site-page.mjs";

const OUT = "social";

/** Square for the feed, 9:16 for a story. Both at the platforms' native width,
 *  with where the sea starts and how big a drawing stands on it. A story's app
 *  covers its first and last 250px, so nothing to read is there. */
const FORMATS = {
  square: { w: 1080, h: 1080, floor: 806, size: 440, top: 84, pad: 80 },
  story: { w: 1080, h: 1920, floor: 1300, size: 660, top: 270, pad: 90 },
};

/**
 * The set.
 *
 * `lead` is the sentence and carries the whole card. `kicker` is the quiet line
 * above it and `foot` the one below — both optional, and both are allowed to be
 * nothing: three of these are stronger with one line on the card than with
 * three.
 *
 * `place` is whose drawing stands on the line; a card without one is a flat
 * `ground` with nothing on it but the words.
 */
const CARDS = [
  {
    id: "talaa",
    lead: "وين الطلعة اليوم؟",
    foot: `${arabicDigits(openPlaces())} مكان بالكويت — معالم، مطاعم، قهوة، بحر وأسواق`,
    place: "kuwait-towers",
  },
  {
    id: "shnu",
    lead: "شنو تدوّر؟",
    kicker: "قول وش تبي",
    foot: "قهوة هادية · مطعم للعائلة · بحر",
    ground: "sun-300",
  },
  {
    id: "yalla",
    lead: "يالله نروح",
    foot: "رسّلها للربع بالوقت والموقع — ما بقى شي يتناقش فيه",
    ground: "ink-900",
  },
  {
    id: "gahwa",
    lead: "قهوة هادية ولا بحر؟",
    kicker: "اختر الجو",
    place: "gulf-road-cafes",
  },
  {
    // «دوّر حواليك» until 23 December: the home page's dial said it, and there
    // is no dial. This is what its sun says.
    id: "ila",
    lead: "إلى وين؟",
    foot: "اكتب أو كلّم شوق",
    ground: "sea-400",
  },
  {
    id: "waqtaha",
    lead: "كل وحدة ولها وقتها",
    kicker: "طلعة عيال ولا ليلة هادية",
    place: "marina-beach",
  },
];

/**
 * Type size from sentence length, not from a fixed value.
 *
 * «يالله نروح» is ten characters and «قهوة هادية ولا بحر؟» is nineteen; one
 * size cannot serve both without either wrapping the long one to three lines or
 * leaving the short one floating in the middle of a square.
 */
const leadSize = (text) => (text.length > 17 ? 124 : text.length > 12 ? 146 : 184);

/** Whose card this is, and where to go. On black the logo is his dark one. */
const foot = (on, line) => `
    ${line ? `<div style="font-size:34px;font-weight:600;line-height:1.5;text-wrap:balance;">${line}</div>` : ""}
    <div style="display:flex;align-items:center;gap:28px;">
      ${on === "dark"
        ? logoWord(190, "dark")
        : `<span style="display:flex;background:#fff;border-radius:28px;padding:16px 26px;">${logoWord(190, "light")}</span>`}
      <span dir="ltr" style="font-size:34px;font-weight:600;">wainkw.com</span>
    </div>`;

// dir="ltr" on the canvas and dir="rtl" only on the text block — the same
// split gen-og.mjs settled on. A fixed canvas has physical lanes; logical
// insets flip the whole composition when the host page is RTL.
function card(c, { w, h, floor, size, top, pad }, art) {
  const dark = c.ground === "ink-900";
  const words = `
    ${c.kicker ? `<div style="font-size:42px;font-weight:600;line-height:1.4;">${c.kicker}</div>` : ""}
    <!-- 1.2, not the leading the site gives a heading. Arabic descenders and
         the dots under ب ت ث ي need room, and at this size two lines that
         clear each other on the metrics can still touch once one of them
         carries ق or ج. Checked by rendering, which is the only way. -->
    <div style="font-size:${leadSize(c.lead)}px;font-weight:700;line-height:1.2;text-wrap:balance;">${c.lead}</div>`;
  const box = `position:relative;overflow:hidden;width:${w}px;height:${h}px;font-family:${FONT};color:${dark ? "#fff" : C("ink-900")}`;
  const column = "position:absolute;display:flex;flex-direction:column;align-items:flex-start";
  if (!art) {
    return `
<div dir="ltr" style="${box};background:${C(c.ground)};">
  <div dir="rtl" style="${column};inset:${top}px ${pad}px;justify-content:center;gap:18px;padding-bottom:200px;">${words}</div>
  <div dir="rtl" style="${column};left:${pad}px;right:${pad}px;bottom:${top}px;gap:34px;">${foot(dark ? "dark" : "light", c.foot)}</div>
</div>`;
  }
  return `
<div dir="ltr" style="${box};background:${C("sun-100")};">
  <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"
       style="--w2:1.15;--white:#fff;--sea:${C("sea-400")};--tube:6.2;--no:none;
              position:absolute;left:${pad - 20}px;top:${floor - (size * 40) / 48}px;width:${size}px;height:${size}px;overflow:visible;">${art}</svg>
  <div dir="rtl" style="${column};left:${pad}px;right:${pad}px;top:${top}px;gap:6px;">${words}</div>
  <div dir="rtl" style="${column};left:${pad}px;right:${pad}px;top:${floor + size / 8}px;gap:22px;">${foot("light", c.foot)}</div>
</div>`;
}

const site = await openSite({ name: "gen-social", port: 4174, base: process.env.SOCIAL_BASE });
mkdirSync(OUT, { recursive: true });
const page = await site.open();

let made = 0;
for (const c of CARDS) {
  // A place's own page first: it has the drawing. Any page has the letters.
  await page.goto(`${site.base}/${c.place ? `places/${c.place}/` : ""}`, { waitUntil: "networkidle" });
  const art = c.place && (await page.evaluate(() => document.querySelector("[data-place-hero] svg[data-drawing]")?.innerHTML ?? ""));
  if (c.place && !art) throw new Error(`gen-social: no drawing on the page of ${c.place}`);
  for (const [name, fmt] of Object.entries(FORMATS)) {
    // 4:4:4: these are flat colours with type on them, and chroma subsampling
    // frays the edge between the two.
    const png = await draw(page, card(c, fmt, art), fmt.w, fmt.h);
    writeFileSync(`${OUT}/wain-${c.id}-${name}.jpg`, await sharp(png).jpeg({ quality: 92, chromaSubsampling: "4:4:4", mozjpeg: true }).toBuffer());
    made++;
  }
}

await site.close();
console.log(`gen-social: ${made} cards written to ${OUT}/ ✓`);
