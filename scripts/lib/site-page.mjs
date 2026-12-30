/**
 * The built site, open in Chromium, for the scripts that draw pictures in its
 * own letters and colours: the share cards (gen-og), the social ones and the
 * preview deck.
 *
 * Chromium lays the picture out because it has the site's own Rubik and shapes
 * Arabic correctly: rasterising an SVG directly would need the font installed
 * on the machine, and would still risk letters that do not join.
 *
 * Playwright is not a dependency of this project. What these scripts draw is
 * drawn rarely and by hand, so a build and a deploy never need it, and without
 * it they stop with a sentence instead of a module-not-found stack.
 */
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";

const SITE = join(process.cwd(), "out");
const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg",
  ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json", ".txt": "text/plain", ".xml": "application/xml" };

/** The site's font, by the variable its layout puts on <html>. */
export const FONT = "var(--font-arabic),system-ui,sans-serif";
/** theme.css's colours, by name: the page a picture is laid out in carries them. */
export const C = (name) => `var(--color-${name})`;

/** How many records the list `name` holds, in the file it is written in. */
export const count = (file, name, key) => {
  const src = readFileSync(join(process.cwd(), file), "utf8");
  const list = src.slice(src.indexOf(`export const ${name}`));
  return (list.slice(0, list.indexOf("\n];")).match(new RegExp(`^ {4}${key}: "`, "gm")) || []).length;
};
/** The places there are to go to. One that has closed is on no list, and /about
 *  does not count it either. */
export const openPlaces = () => count("src/lib/places.ts", "places", "slug") - count("src/lib/places.ts", "places", "closed");
export const arabicDigits = (n) => String(n).replace(".", "٫").replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[+d]);

/**
 * `base` is a server that is already running; without one, out/ is served here.
 * The first of these scripts read the built site over HTTP and started nothing
 * to serve it, so following its own instructions gave ERR_CONNECTION_REFUSED.
 */
export async function openSite({ name, port, base }) {
  let chromium;
  try {
    ({ chromium } = await import("playwright"));
  } catch {
    console.error(`${name} needs Playwright, which this project does not depend on.\n` +
      "  npm i -D playwright && npx playwright install chromium");
    process.exit(1);
  }
  let server;
  if (!base) {
    if (!existsSync(join(SITE, "index.html"))) {
      console.error(`${name}: out/ is missing — run npm run build first.`);
      process.exit(1);
    }
    server = createServer((req, res) => {
      let p = decodeURIComponent(req.url.split("?")[0]);
      if (p.endsWith("/")) p += "index.html";
      let f = join(SITE, p);
      if (!existsSync(f) && existsSync(f + ".html")) f += ".html";
      if (!existsSync(f) || !f.startsWith(SITE)) { res.writeHead(404); return res.end("not found"); }
      res.writeHead(200, { "content-type": MIME[extname(f)] ?? "application/octet-stream" });
      res.end(readFileSync(f));
    });
    await new Promise((r) => server.listen(port, "127.0.0.1", r));
    base = `http://127.0.0.1:${port}`;
  }
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || process.env.PLAYWRIGHT_CHROMIUM || "/opt/pw-browsers/chromium",
  });
  return {
    base,
    /** A page on the site, `scale` device pixels to a CSS one. A picture is a
     *  still, so nothing under it animates, and what the pages embed from other
     *  sites (a map, on a place's) is not asked for unless `reach` says so. The
     *  rest are the browser's own options, for a phone. */
    async open(scale = 1, { reach = () => false, ...more } = {}) {
      const ctx = await browser.newContext({ deviceScaleFactor: scale, reducedMotion: "reduce", ...more });
      await ctx.route((url) => url.protocol.startsWith("http") && !url.href.startsWith(base) && !reach(url), (r) => r.abort());
      return ctx.newPage();
    },
    async close() {
      await browser.close();
      server?.close();
    },
  };
}

/**
 * Puts `html` on the page and pictures it, once its letters and its colours are
 * really the site's: a font that has not arrived is drawn in another without a
 * word, and a colour the stylesheet does not carry paints nothing.
 */
export async function draw(page, html, w, h) {
  await page.setViewportSize({ width: w, height: h });
  const bare = await page.evaluate(async (html) => {
    document.body.innerHTML = html;
    document.body.style.margin = "0";
    const root = getComputedStyle(document.documentElement);
    return [...new Set(html.match(/--color-[a-z0-9-]+/g) ?? [])].filter((n) => !root.getPropertyValue(n).trim());
  }, html);
  if (bare.length) throw new Error(`the site's stylesheet has no ${bare.join(", ")}`);
  const font = await page.evaluate(async () => {
    const name = getComputedStyle(document.documentElement).getPropertyValue("--font-arabic").split(",")[0].trim();
    await Promise.all([400, 600, 700].flatMap((w) => ["وين", "wain"].map((t) => document.fonts.load(`${w} 40px ${name}`, t))));
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => i.decode()));
    return [...document.fonts].some((f) => f.status === "loaded" && name.includes(f.family.replace(/"/g, ""))) ? name : "";
  });
  if (!/rubik/i.test(font)) throw new Error(`these are set in the site's Rubik, and the page has ${font || "no font loaded"}`);
  await page.waitForTimeout(60);
  return page.screenshot({ clip: { x: 0, y: 0, width: w, height: h } });
}
