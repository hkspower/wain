import { chromium } from "playwright";
import { makeCheck, makeSection } from "./harness/check.mjs";

/**
 * No picture is drawn bigger than it is («improve images», 1 January 2027).
 *
 * A phone draws three pixels for every CSS one and a laptop two, so a file that
 * looks large enough in the code can be a third of what the screen asks for.
 * سالم's call screen drew a 144-pixel picture at 336, and the home picture was
 * enlarged by up to a third on a tablet and a laptop: both soft, and nothing
 * here looked. Each picture is read for the pixels it really has and measured
 * where it is drawn.
 */
const B = process.env.WAIN_URL || "http://127.0.0.1:4207";
/** A tenth over is not seen; the browser itself picks a file that close. */
const MOST = 1.1;
const SCREENS = [
  ["a phone", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }],
  ["a large phone", { viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }],
  ["a tablet", { viewport: { width: 768, height: 1024 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
  ["a laptop", { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 }],
];

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const { ok, fails, counts } = makeCheck();
const section = makeSection(ok);

/** A recogniser that starts and hears nothing, so a call stays on its first screen. */
const listening = () => {
  window.SpeechRecognition = class {
    start() { setTimeout(() => this.onstart?.(new Event("start")), 30); }
    stop() {}
    abort() {}
  };
};
async function open(screen, path) {
  const context = await browser.newContext({ ...screen, locale: "ar-KW", serviceWorkers: "block", reducedMotion: "reduce" });
  await context.route(/openstreetmap/, (r) => r.abort());
  await context.addInitScript(listening);
  const page = await context.newPage();
  const files = [];
  page.on("response", async (r) => { if (/\/(home|find)\//.test(r.url()) && /\.(avif|webp|jpg)$/.test(r.url())) files.push({ file: r.url().split("/").pop(), size: (await r.body().catch(() => "")).length }); });
  await page.goto(B + path, { waitUntil: "networkidle" });
  return { context, page, files };
}
/** Every picture of ours under `root` that is drawn: how many times its own size. */
const drawn = (page, root = "body") =>
  page.evaluate(async (root) => {
    const out = [];
    for (const img of document.querySelector(root)?.querySelectorAll("img") ?? []) {
      const r = img.getBoundingClientRect();
      if (!r.width || !r.height || !img.currentSrc.startsWith(location.origin)) continue;
      // Read from the file: naturalWidth is already divided by the density the browser chose.
      const has = await createImageBitmap(await (await fetch(img.currentSrc)).blob());
      const times = Math.max(r.width / has.width, r.height / has.height) * devicePixelRatio;
      out.push({ file: img.currentSrc.split("/").pop(), has: has.width, at: Math.round(r.width * devicePixelRatio), times: +times.toFixed(2) });
    }
    return out;
  }, root);
const sharp = (name, pictures) => {
  const soft = pictures.filter((p) => p.times > MOST);
  ok(`${name}: ${pictures.length} picture(s), none drawn bigger than it is`, pictures.length > 0 && !soft.length,
    pictures.length ? soft.map((p) => `${p.file} has ${p.has} pixels and is drawn at ${p.at} (${p.times}×)`).join("\n      ") : "no picture found");
};

await section("1. the pages", async () => {
  await Promise.all(SCREENS.map(async ([screen, options]) => {
    for (const path of ["/", "/callcenter/", "/salem/"]) {
      const { context, page } = await open(options, path);
      sharp(`${path} on ${screen}`, await drawn(page));
      await context.close();
    }
  }));
});

await section("2. the call screens", async () => {
  for (const [who, path, button] of [["شوق", "/callcenter/", "[data-shouq-launcher]"], ["سالم", "/salem/", "header [data-shouq-launcher], [data-shouq-launcher]"]]) {
    for (const [screen, options] of [SCREENS[0], SCREENS[3]]) {
      const { context, page } = await open(options, path);
      await page.locator(button).first().click({ timeout: 5000 });
      await page.waitForSelector("#wain-ai-panel img", { timeout: 8000 });
      await page.waitForFunction(() => document.querySelector("#wain-ai-panel img").naturalWidth > 0, null, { timeout: 5000 }).catch(() => {});
      sharp(`${who}'s call on ${screen}`, await drawn(page, "#wain-ai-panel"));
      if (who === "سالم") {
        const behind = await page.locator("#wain-ai-panel img").first().evaluate((e) => getComputedStyle(e).backgroundImage);
        ok("his small picture stands in until the big one is here", /salem-160/.test(behind), behind);
      }
      await context.close();
    }
  }
});

await section("3. the landmarks", async () => {
  await Promise.all(SCREENS.map(async ([screen, options]) => {
    const { context, page } = await open(options, "/");
    // A picture below the screen has not been asked for yet.
    const met = async (root) => {
      await page.locator(root).first().scrollIntoViewIfNeeded({ timeout: 5000 });
      await page.waitForFunction((root) => { const i = document.querySelector(`${root} img`); return i?.complete && i.naturalWidth > 0; }, root, { timeout: 5000 }).catch(() => {});
      return drawn(page, root);
    };
    sharp(`the slideshow on ${screen}`, await met('[data-landmark="kuwait-towers"]'));
    sharp(`a card on ${screen}`, await met('[data-list] a.card-defer[href="/places/grand-mosque/"]'));
    // Opened over the list, which is wider than the page on some screens.
    await page.locator('[data-list] a.card-defer[href="/places/grand-mosque/"]').click({ timeout: 5000 });
    await page.waitForSelector("[data-sheet-body] [data-place-hero] img", { timeout: 8000 });
    sharp(`its page over the list on ${screen}`, await met("[data-sheet-body] [data-place-hero]"));
    await page.goto(`${B}/places/seif-palace/`, { waitUntil: "networkidle" });
    sharp(`a page by itself on ${screen}`, await met("[data-place-hero]"));
    await context.close();
  }));
  // Two cards to a row are their widest on a small tablet.
  const { context, page } = await open({ viewport: { width: 760, height: 1000 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, "/explore/");
  await page.locator('a[href="/places/seif-palace/"] img').scrollIntoViewIfNeeded({ timeout: 5000 });
  await page.waitForTimeout(400);
  sharp("the widest card", await drawn(page, 'a[href="/places/seif-palace/"]'));
  await context.close();
});

await section("4. what it costs", async () => {
  const { context, files } = await open(SCREENS[0][1], "/");
  const home = files.filter((f) => f.file.startsWith("hero-"));
  ok("the home picture is asked for once", home.length === 1, home.map((f) => f.file).join(", "));
  // 31K was the whole picture at 1080, three fifths of it never seen.
  ok(`and is no heavier than it was: ${((home[0]?.size ?? 0) / 1024).toFixed(1)}K`, home[0]?.size > 0 && home[0].size <= 31214);
  await context.close();
  const chat = await open(SCREENS[0][1], "/salem/");
  const face = chat.files.reduce((sum, f) => sum + f.size, 0);
  ok(`his chat waits for one small picture: ${(face / 1024).toFixed(1)}K`, face > 0 && face <= 6 * 1024 && new Set(chat.files.map((f) => f.file)).size === 1, chat.files.map((f) => f.file).join(", "));
  await chat.context.close();
});

await browser.close();
console.log(`\n${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
