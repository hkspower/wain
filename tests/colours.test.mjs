import { chromium } from "playwright";
import { makeCheck, makeSection } from "./harness/check.mjs";

/**
 * White first, red second — the owner, 1 January 2027 («make main color white
 * and second red»). The page and its boxes are white; what is pressed, what is
 * chosen and the drawings' accents are red; the big box and the ground behind a
 * drawing are blush. Calls stay green, and the home picture is his own.
 *
 * Read from what the browser paints, not from the class names: a rule that
 * loses the cascade looks fine in the source.
 */
const B = process.env.WAIN_URL || "http://127.0.0.1:4207";
const WHITE = "rgb(255, 255, 255)";
const RED = "rgb(208, 18, 39)"; // coral-600, the logo's
const DARK_RED = "rgb(167, 11, 29)"; // coral-700
const DEEPEST = "rgb(127, 10, 21)"; // coral-800
const PINK = "rgb(252, 196, 195)"; // coral-200, the drawings' sun
const BLUSH = "rgb(252, 223, 223)"; // coral-100
const GREEN = "rgb(31, 111, 61)"; // palm-600, a call
// The paint the site had before: the sea, the sun and the sun's tint.
const GONE = ["rgb(43, 169, 231)", "rgb(255, 201, 60)", "rgb(254, 240, 199)"];

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const { ok, fails, counts } = makeCheck();
const section = makeSection(ok);

const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "ar-KW", serviceWorkers: "block", reducedMotion: "reduce" });
await context.route(/openstreetmap|wa\.me/, (r) => r.abort());
const page = await context.newPage();
const go = async (path, ready) => {
  await page.goto(B + path, { waitUntil: "load" });
  await page.waitForSelector(ready, { timeout: 8000 });
  await page.addStyleTag({ content: ".card-defer{content-visibility:visible!important}" });
  await page.waitForTimeout(250);
};
const style = (selector, prop) => page.locator(selector).first().evaluate((el, p) => getComputedStyle(el)[p], prop, { timeout: 3000 }).catch((e) => `(${e.name})`);

/** Every old colour the page still paints, as «tag.class: property». */
const oldPaint = () =>
  page.evaluate((gone) => {
    const found = [];
    for (const el of document.querySelectorAll("body *")) {
      if (!el.getClientRects().length) continue;
      const cs = getComputedStyle(el);
      const svg = el instanceof SVGElement;
      const props = svg ? ["fill", "stroke"] : ["backgroundColor", "color"];
      if (!svg && parseFloat(cs.borderTopWidth) > 0) props.push("borderTopColor");
      for (const p of props) if (gone.includes(cs[p])) found.push(`${el.tagName.toLowerCase()}.${(el.getAttribute("class") ?? "").slice(0, 40)}: ${p}`);
    }
    return [...new Set(found)];
  }, GONE);

const PAGES = [
  ["/", "[data-list] a.card-defer"],
  ["/places/marina-beach/", "[data-place-header]"],
  ["/find/", "[data-shouq-launcher]"],
  ["/search/?q=" + encodeURIComponent("قهوة"), "[data-result-index]"],
  ["/salem/", "textarea, input"],
  ["/about/", "h1"],
];

console.log("\n1. white pages, and no sun or sea paint left on them");
await section("every page", async () => {
  const notWhite = [];
  const painted = [];
  for (const [path, ready] of PAGES) {
    await go(path, ready);
    const body = await style("body", "backgroundColor");
    if (body !== WHITE) notWhite.push(`${path} ${body}`);
    painted.push(...(await oldPaint()).map((p) => `${path} ${p}`));
  }
  ok("each page is white", !notWhite.length, notWhite.join(", "));
  ok("no sun-yellow or sea-blue is painted outside pictures", !painted.length, painted.slice(0, 6).join(" | "));
});

console.log("\n2. a place page: red water, and its two buttons read on it");
await section("the header", async () => {
  await go("/places/marina-crescent/", "[data-place-header]");
  ok("the drawing's water is red", (await style("[data-place-header] path[data-sea]", "fill")) === RED, await style("[data-place-header] path[data-sea]", "fill"));
  ok("the drawing's sun is pink", (await style("[data-place-header] circle[data-sun]", "fill")) === PINK, await style("[data-place-header] circle[data-sun]", "fill"));
  const way = [await style("[data-top-directions]", "backgroundColor"), await style("[data-top-directions]", "color")];
  ok("«الاتجاهات» is white with dark red words", way[0] === WHITE && way[1] === DARK_RED, way.join(" / "));
  const send = [await style("[data-top-share]", "backgroundColor"), await style("[data-top-share]", "color")];
  ok("«رسّلها للربع» is a darker red with white words", send[0] === DEEPEST && send[1] === WHITE, send.join(" / "));
  const tick = await page.locator("h2:has-text('شنو فيه') + ul svg, h2:has-text('شنو فيه') ~ ul svg").first().evaluate((el) => getComputedStyle(el).color, null, { timeout: 3000 }).catch((e) => e.name);
  ok("the ticks under «شنو فيه؟» are red", tick === RED, tick);
  // A landmark's picture has no red water under the words, so they are the usual pair.
  await go("/places/marina-beach/", "[data-place-header]");
  const pair = [await style("[data-top-directions]", "backgroundColor"), await style("[data-top-directions]", "color"), await style("[data-top-share]", "backgroundColor")];
  ok("under a picture «الاتجاهات» is red with white words, and the other is white", pair[0] === RED && pair[1] === WHITE && pair[2] === WHITE, pair.join(" / "));
});

console.log("\n3. the home page: what is chosen is red");
await section("tab, chip and card", async () => {
  await go("/", "[data-list] a.card-defer");
  const pill = await style("nav a[aria-current=page] > span:first-child", "backgroundColor");
  const icon = await style("nav a[aria-current=page] > span:first-child", "color");
  ok("the tab you are on stands on red, its icon white", pill === RED && icon === WHITE, `${pill} / ${icon}`);
  ok("the chosen filter chip is red", (await style("button[aria-pressed=true]", "backgroundColor")) === RED, await style("button[aria-pressed=true]", "backgroundColor"));
  ok("a card's rating star is red", (await style("[data-list] a.card-defer [role=img] svg", "color")) === RED, await style("[data-list] a.card-defer [role=img] svg", "color"));
  ok("a card's drawing has a pink sun", (await style("[data-list] a.card-defer circle[data-sun]", "fill")) === PINK, await style("[data-list] a.card-defer circle[data-sun]", "fill"));
  // A red chip's own fills turn blush: red on red would not be seen.
  await page.locator("button[aria-pressed]", { hasText: "مطاعم" }).first().click({ timeout: 3000 });
  await page.waitForTimeout(300);
  const chip = await page.locator("button[aria-pressed=true]", { hasText: "مطاعم" }).first().evaluate((el, red) => ({
    bg: getComputedStyle(el).backgroundColor,
    lost: [...el.querySelectorAll("svg *")].filter((n) => getComputedStyle(n).fill === red).length,
    blush: [...el.querySelectorAll("svg *")].some((n) => getComputedStyle(n).fill === "rgb(252, 223, 223)"),
  }), RED, { timeout: 3000 });
  ok("a chosen chip is red, and its icon's water is blush on it", chip.bg === RED && chip.lost === 0 && chip.blush, JSON.stringify({ ...chip, want: BLUSH }));
});

console.log("\n4. calling stays green; writing is a red button");
await section("/find", async () => {
  await go("/find/", "[data-shouq-launcher]");
  const write = page.locator("a", { hasText: "اكتب له" }).first();
  ok("«اكتب له» is red", (await write.evaluate((el) => getComputedStyle(el).backgroundColor)) === RED);
  ok("the call button is still green", (await style("[data-shouq-launcher]", "backgroundColor")) === GREEN, await style("[data-shouq-launcher]", "backgroundColor"));
});

console.log("\n5. a group vote: the one you picked looks different from the rest");
await section("/pick", async () => {
  await go("/pick/?p=marina-beach,kuwait-towers,avenues&when=tonight-8", "button[aria-label^='أنا مع']");
  const votes = page.locator("button[aria-label^='أنا مع']");
  const before = await votes.nth(0).evaluate((el) => getComputedStyle(el).backgroundColor);
  await votes.nth(0).tap({ timeout: 3000 });
  await page.waitForTimeout(500);
  const picked = await votes.nth(0).evaluate((el) => getComputedStyle(el).backgroundColor);
  const other = await votes.nth(1).evaluate((el) => getComputedStyle(el).backgroundColor);
  ok("unpicked votes are red; the picked one is blush", before === RED && picked === BLUSH && other === RED, `before ${before}, picked ${picked}, other ${other}`);
});

// Red on the line's black is 3.4:1: at 20px the tower, the masks and the dallah were dark blobs,
// and the air conditioner was red, which reads as heat (1 January 2027).
const lineColour = () => page.evaluate(() => {
  const probe = document.body.appendChild(document.createElement("i"));
  probe.style.color = "var(--color-ink-900)";
  const ink = getComputedStyle(probe).color;
  probe.remove();
  return ink;
});
/** Every filled part of the icons drawn with a black line inside `where`, with its contrast against that line. */
const filled = (where, ink) =>
  page.evaluate(([where, ink]) => {
    const lum = (rgb) => {
      const [r, g, b] = rgb.match(/[\d.]+/g).map(Number).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    return [...document.querySelectorAll(where)].flatMap((svg) => {
      if (getComputedStyle(svg).stroke !== ink) return [];
      return [...svg.querySelectorAll("*")].map((n) => getComputedStyle(n).fill)
        .filter((f) => f.startsWith("rgb") && f !== ink && f !== "rgb(255, 255, 255)")
        .map((f) => ({ f, ratio: +((lum(f) + 0.05) / (lum(ink) + 0.05)).toFixed(1), icon: svg.closest("li, button, a")?.textContent.trim().slice(0, 14) }));
    });
  }, [where, ink]);

console.log("\n6. the small icons: a filled part stands off the black line around it");
await section("chips, keys and facts", async () => {
  const seen = [];
  for (const [path, ready, where] of [
    ["/", "[data-rail] button", "[data-rail] button[aria-pressed=false] svg"],
    ["/find/", "[data-shouq-launcher]", "button svg"],
    ["/places/mais-alghanim/", "[data-place-header]", "header[data-place-header] li svg"],
  ]) {
    await go(path, ready);
    seen.push(...(await filled(where, await lineColour())));
  }
  const dark = seen.filter((x) => x.ratio < 4.5);
  ok("every filled part is 4.5:1 or more against the line", seen.length > 10 && !dark.length, `${seen.length} parts, dark: ${dark.slice(0, 5).map((d) => `${d.icon} ${d.f} ${d.ratio}`).join(" | ")}`);
  const unit = await page.locator("header[data-place-header] li", { hasText: "مكيّف" }).locator("svg path").first().evaluate((el) => getComputedStyle(el).fill, null, { timeout: 3000 }).catch((e) => e.name);
  ok("the air conditioner is not painted red", unit === BLUSH, `${unit}, want ${BLUSH}`);
});

await browser.close();
console.log(`\n${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
