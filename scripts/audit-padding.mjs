#!/usr/bin/env node
/**
 * Measure the spacing across the built site:  npm run audit:padding
 *
 * Two questions the source cannot answer.
 *
 * ## Does every page sit the same distance from the edge?
 *
 * Gutters are the most visible spacing decision on a phone and the easiest to
 * get quietly wrong: one page written with `px-4` and its neighbour with
 * `px-6` reads as sloppiness long before anyone can say why. Reading classes
 * does not settle it — the value that lands is the one on the outermost
 * container that actually rendered, which depends on the breakpoint and on
 * which wrapper the route happened to use. So this measures the rendered
 * padding of every max-width container, per route, per viewport.
 *
 * ## Does anything fixed to an edge ignore the safe area?
 *
 * This is the one that shipped. `body` reserved
 * `calc(5.5rem + env(safe-area-inset-bottom))` — scroll room for شوق's
 * launcher, inset included — while the launcher itself sat at a flat
 * `bottom-5`. Twenty pixels, inside the ~34px home-indicator strip on every
 * recent iPhone, which is most of Kuwait's traffic. Not merely an overlap:
 * that strip is iOS's swipe-up gesture area, so the tap that opens شوق was
 * competing with the gesture that leaves the site.
 *
 * env() resolves to 0 in a desktop Chromium, so no amount of measuring the
 * rendered value can see this — 20px and calc(20px + 0px) are the same number.
 * The check therefore reads the shipped stylesheet: anything pinned to the
 * bottom or top edge must mention env(safe-area-inset-*) or be named here as
 * deliberately exempt.
 */
import { createServer } from "node:http";
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "out");
const CHROMIUM = process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium";
const PORT = 4199;

if (!existsSync(join(OUT, "index.html"))) {
  console.error("out/ is missing — run npm run build first.");
  process.exit(1);
}

let problems = 0;

/* ── the edges ─────────────────────────────────────────────────────────────
   Selectors that pin something to a screen edge and legitimately need no
   inset of their own, with the reason. Everything else must carry one.

   Empty on purpose. `.wain-ai-panel` sat here, exempt because it was anchored
   above شوق's floating launcher and the launcher carried the inset for both.
   The launcher moved into the /search query box and the panel now carries its
   own, so the exemption was granting something already earned — and stating a
   reason that had stopped being true, which is worse than granting it. */
const NO_INSET_NEEDED = {};

/**
 * Tailwind's positional utilities are named after their value — `.bottom-0`,
 * `.bottom-full` — and are applied in dozens of unrelated places: a map
 * callout, a badge, the tab bar. Asking whether `.bottom-0` carries a
 * safe-area inset is not a question with an answer.
 *
 * The chrome this is about is named for what it IS, and each such class is one
 * element in one place. `.app-chrome` (the navbar and the tab bar) is also
 * skipped for a different reason: it clears the hardware with its own PADDING
 * — `pt-[env(safe-area-inset-top)]`, `pb-[env(safe-area-inset-bottom)]` — so
 * its `bottom` has nothing to answer for.
 */
const isUtility = (sel) => /^\.(bottom|top|left|right|inset|start|end)-/.test(sel);

/**
 * Leaflet's own stylesheet, which arrived with the live map.
 *
 * This check asks whether the SITE's chrome clears the home-indicator strip,
 * and a vendored library's rules cannot answer it. `.leaflet-bottom`,
 * `.leaflet-control`, `.leaflet-control-scale` and `.leaflet-popup` position
 * things relative to `.leaflet-container`, which on this site is a bounded
 * frame inside an article — never the viewport's bottom edge — and the
 * controls they style are switched off outright in `LiveMap` (`zoomControl`
 * and `attributionControl` are `false`, there is no scale control and no
 * popup). Ours are ordinary utilities on elements inside that same frame, and
 * `isUtility` above already speaks to those.
 *
 * Listed as a prefix rather than four named selectors on purpose: naming them
 * would mean this audit fails for a new reason the day Leaflet is upgraded,
 * and a rule that fires on a dependency bump is measuring the dependency.
 */
const isVendorMap = (sel) => sel.startsWith(".leaflet-");
const SELF_PADDED = new Set([".app-chrome"]);

console.log("\n── anything fixed to an edge clears the notch and the home bar ──");
{
  // Find the stylesheet wherever the framework put it, rather than naming the
  // directory. Next 15 emitted `_next/static/css/<hash>.css`; Next 16 emits
  // `_next/static/chunks/<name>.css`, and a hard-coded path turned that move
  // into "no stylesheet exists", which reads as a broken build rather than a
  // renamed directory. The whole of _next/static is small and the search costs
  // nothing.
  const cssFiles = [];
  (function walk(dir) {
    if (!existsSync(dir)) return;
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (name.endsWith(".css")) cssFiles.push(full);
    }
  })(join(OUT, "_next/static"));
  const css = cssFiles.map((f) => readFileSync(f, "utf8")).join("\n");
  if (!css) {
    console.log("  ✗ no stylesheet anywhere under out/_next/static");
    problems++;
  } else {
    // Rules that place something against the bottom or top edge by name.
    const edge = [...css.matchAll(/([.#][\w-]+(?:\[[^\]]*\])?)\{([^}]*\b(?:bottom|top):[^;}]*)\}/g)]
      .map(([, sel, body]) => ({ sel, body }))
      .filter(({ body }) => /\b(bottom|top):\s*(calc\()?[\d.]/.test(body));

    const bottoms = edge.filter(
      ({ sel, body }) =>
        /\bbottom:/.test(body) && !isUtility(sel) && !isVendorMap(sel) && !SELF_PADDED.has(sel)
    );
    const missing = bottoms.filter(
      ({ sel, body }) => !/env\(safe-area-inset/.test(body) && !NO_INSET_NEEDED[sel]
    );
    const covered = bottoms.filter(({ body }) => /env\(safe-area-inset/.test(body));

    for (const { sel, body } of missing)
      console.log(`  ✗ ${sel} is pinned to the bottom without env(safe-area-inset-bottom): ${body.trim()}`);
    if (missing.length) {
      console.log("      On a notched phone this lands inside the home-indicator strip,");
      console.log("      which is also iOS's swipe-up gesture area. Add the inset, or add");
      console.log("      the selector to NO_INSET_NEEDED here with the reason.");
      problems += missing.length;
    } else {
      console.log(`  ${covered.length} bottom-pinned rule(s), every one inset-aware:`);
      for (const { sel, body } of covered) console.log(`      ${sel}  ${body.trim()}`);
      for (const [sel, why] of Object.entries(NO_INSET_NEEDED))
        if (css.includes(sel)) console.log(`      ${sel}  — exempt: ${why}`);
    }
  }
}

/* ── the gutters ──────────────────────────────────────────────────────────── */
const MIME = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg",
  ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json", ".txt": "text/plain", ".xml": "application/xml" };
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

const PAGES = ["/", "/explore/", "/search/", "/places/kuwait-towers/", "/orders/",
  // /404/ was missing, and it was the route with the bug: px-4 and no sm:px-6,
  // so its desktop gutter was 16px where every other route is 24. The page
  // nobody plans to visit is exactly the one no one checks.
  "/queue/", "/add/", "/about/", "/privacy/", "/admin/", "/404/"];

/**
 * Routes whose page box legitimately does not carry the site rhythm.
 *
 * Named, with the reason, rather than silently tolerated — an exception list
 * that does not say why is how a real defect gets added to it later.
 */
const APP = "the one-page app: a bar that stays, and what it finds 12px under it";
const RHYTHM_EXEMPT = new Map([
  ["/", APP],
  ["/explore/", APP],
  ["/search/", APP],
  ["/404/", "a centred, near-empty page — it wants the extra air"],
]);

for (const vp of [{ name: "phone", width: 390 }, { name: "desktop", width: 1280 }]) {
  const page = await browser.newPage({ viewport: { width: vp.width, height: 844 } });
  const seen = new Map();
  for (const url of PAGES) {
    await page.goto(`http://localhost:${PORT}${url}`, { waitUntil: "networkidle" });
    for (const v of await page.evaluate(() => {
      const main = document.querySelector("main") || document.body;
      const out = [];
      const capped = (el) => {
        const mw = parseFloat(getComputedStyle(el).maxWidth);
        return mw > 0 && mw < 9999;
      };
      for (const el of main.querySelectorAll("div,section")) {
        const cs = getComputedStyle(el);
        if (!capped(el)) continue;
        if (cs.display === "none" || !el.offsetParent) continue;
        // The row over the page (PageTop) is not the page. From lg its start
        // side is 80px, where the back button floats, and it stands outside the
        // page's own box since 23 December.
        if (el.closest("[data-back-spacer]")) continue;
        // Only the OUTERMOST capped box on a route is that route's page
        // shell. This used to take every capped box, which made the check
        // mean "no element anywhere may have a max-width and a different
        // padding" — a much stronger claim than «the page's own gutter», and
        // one the site does not make. It went red the day a hero was capped
        // at max-w-xl to stop its artwork being cropped (PlaceView.tsx): a
        // content box with no padding of its own, correctly sitting inside a
        // shell that already carries the gutter, reported as a second gutter
        // of 0/0. The heuristic was the thing that was wrong.
        let ancestor = el.parentElement;
        let nested = false;
        while (ancestor && ancestor !== main && !nested) {
          if (capped(ancestor)) nested = true;
          ancestor = ancestor.parentElement;
        }
        if (nested) continue;
        out.push(`${Math.round(parseFloat(cs.paddingLeft))}/${Math.round(parseFloat(cs.paddingRight))}`);
      }
      return out;
    })) {
      if (!seen.has(v)) seen.set(v, new Set());
      seen.get(v).add(url);
    }
  }
  await page.close();

  const rows = [...seen.entries()].sort((a, b) => b[1].size - a[1].size);
  console.log(`\n── the page's own gutter, ${vp.name} ${vp.width}px ──`);
  for (const [pad, urls] of rows)
    console.log(`  ${pad.padEnd(9)} on ${String(urls.size).padStart(2)} route(s)${urls.size <= 2 ? "  ← " + [...urls].join(", ") : ""}`);
  if (rows.length > 1) {
    console.log(`  ✗ ${rows.length} different gutters at one width. A route that steps out of`);
    console.log("      line reads as sloppiness long before anyone can say why.");
    problems++;
  } else {
    console.log("  One gutter, every route.");
  }
}

/* ── the vertical rhythm ───────────────────────────────────────────────────
   The gutter check above has always covered left and right. Nothing covered
   up and down, and the site had drifted into FIVE different vertical rhythms
   for what is one set of pages: 32/56 on explore, search, add and the place
   page; 40/56 on orders and queue; 40/64 on about and privacy — which also
   had no `standalone:` variant at all, so the installed app showed them at
   40/64 while every other screen compacted to 16.

   Nobody can name the difference between 32 and 40 on a page they are
   reading. Everybody feels a site where the answer changes per route. */
const MIN_AIR = 24;
for (const vp of [{ name: "phone", width: 390 }, { name: "desktop", width: 1280 }]) {
  const page = await browser.newPage({ viewport: { width: vp.width, height: 844 } });
  const seen = new Map();
  const exempt = [];
  /* What the bottom padding is for: air between the last thing on the page and
     the footer's line. Measured from what is painted, because the padding is
     only part of it. The padding agreed on every route while /explore's last
     card stood 8px over the line (23 December). */
  const tight = [];
  for (const url of PAGES) {
    await page.goto(`http://localhost:${PORT}${url}`, { waitUntil: "networkidle" });
    const v = await page.evaluate(() => {
      // The page's own outermost box — the thing that sets the rhythm. Inner
      // cards have padding of their own and are none of this check's business.
      // The back button's spacer (BackButton.tsx) comes first on the routes
      // that render it above their shell; it is empty air, not the page box.
      const box = [...(document.querySelector("main") || document.body).children].find(
        (el) => !el.hasAttribute("data-back-spacer") && !el.matches("[data-back-button]")
      );
      if (!box) return null;
      const cs = getComputedStyle(box);
      return `${Math.round(parseFloat(cs.paddingTop))}/${Math.round(parseFloat(cs.paddingBottom))}`;
    });
    const air = await page.evaluate(() => {
      const foot = document.querySelector("footer");
      if (!foot || !foot.offsetParent) return null;
      let last = -Infinity;
      for (const el of document.querySelectorAll("main *")) {
        const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
        if (!r.width || !r.height || cs.position === "fixed" || cs.visibility === "hidden") continue;
        const painted = cs.backgroundColor !== "rgba(0, 0, 0, 0)" || parseFloat(cs.borderBottomWidth) > 0 ||
          [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if (!painted) continue;
        // What shows of it: a decoration cut off by its own box ends there.
        let bottom = r.bottom;
        for (let up = el.parentElement; up && up.tagName !== "MAIN"; up = up.parentElement)
          if (getComputedStyle(up).overflowY !== "visible") bottom = Math.min(bottom, up.getBoundingClientRect().bottom);
        last = Math.max(last, bottom);
      }
      return Math.round(foot.getBoundingClientRect().top - last);
    });
    if (air !== null && air < MIN_AIR) tight.push(`${url} ${air}px`);
    if (v === null) continue;
    if (RHYTHM_EXEMPT.has(url)) { exempt.push(`${url} ${v} — ${RHYTHM_EXEMPT.get(url)}`); continue; }
    if (!seen.has(v)) seen.set(v, new Set());
    seen.get(v).add(url);
  }
  await page.close();

  const rows = [...seen.entries()].sort((a, b) => b[1].size - a[1].size);
  console.log(`\n── the page's own vertical rhythm, ${vp.name} ${vp.width}px ──`);
  for (const [pad, urls] of rows)
    console.log(`  ${pad.padEnd(9)} on ${String(urls.size).padStart(2)} route(s)${urls.size <= 2 ? "  ← " + [...urls].join(", ") : ""}`);
  for (const e of exempt) console.log(`  · ${e}`);
  if (rows.length > 1) {
    console.log(`  ✗ ${rows.length} different vertical rhythms at one width. Same argument as`);
    console.log("      the gutter: nobody can name it, everybody feels it.");
    problems++;
  } else {
    console.log("  One rhythm, every route.");
  }
  if (tight.length) {
    console.log(`  ✗ under ${MIN_AIR}px between the page's last thing and the footer: ${tight.join(", ")}`);
    problems++;
  } else {
    console.log(`  Every route leaves at least ${MIN_AIR}px over the footer.`);
  }
}

/* ── landscape on a notched iPhone ──────────────────────────────────────────
   `viewport-fit=cover` hands the page the whole screen, the notch and the
   rounded corners included, so turned sideways nothing keeps text out of them
   but the page itself — and every gutter here was a flat 10 or 16px against an
   iPhone's 47 (8 October: /explore's heading 16px from an edge the notch
   covers). The header of this file says env() is 0 in a desktop Chromium and
   cannot be measured; it can now — DevTools' Emulation.setSafeAreaInsetsOverride
   makes env(safe-area-inset-*) resolve to the numbers below, and where the text
   lands is a measurement. Text inside a sideways scroller is skipped: it
   scrolls past the edge by design, as it scrolls past the screen. */
const NOTCH = { top: 0, left: 47, right: 47, bottom: 21 };
const LANDSCAPE = [...PAGES.filter((u) => u !== "/admin/"), "/find/", "/salem/", "/pick/?p=kuwait-towers,marina-beach&when=tonight-8"];
{
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, locale: "ar-KW" });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  let emulated = true;
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: NOTCH }).catch(() => { emulated = false; });
  console.log(`\n── landscape on a notched phone (844×390, insets ${NOTCH.left}/${NOTCH.right}) ──`);
  if (!emulated) {
    console.log("  ✗ this Chromium cannot emulate the safe area, so nothing here was measured");
    problems++;
  } else {
    const bad = [];
    for (const url of LANDSCAPE) {
      await page.goto(`http://localhost:${PORT}${url}`, { waitUntil: "networkidle" });
      const found = await page.evaluate((inset) => {
        // The emulation reaching the page is the check's own control.
        const probe = document.createElement("div");
        probe.style.cssText = "position:fixed;left:env(safe-area-inset-left,0px)";
        document.body.append(probe);
        const live = parseFloat(getComputedStyle(probe).left);
        probe.remove();
        if (live !== inset.left) return { live, hits: [] };
        const hits = [];
        const range = document.createRange();
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if (!n.textContent.trim()) continue;
          const el = n.parentElement;
          if (!el || el.closest(".sr-only, script, style, noscript, template")) continue;
          const cs = getComputedStyle(el);
          if (cs.visibility === "hidden" || Number(cs.opacity) === 0) continue;
          let a = el, sideways = false, gone = false;
          for (; a && a !== document.body; a = a.parentElement) {
            const s = getComputedStyle(a);
            if (/(auto|scroll)/.test(s.overflowX) && a.scrollWidth > a.clientWidth + 1) sideways = true;
            if (s.display === "none" || Number(s.opacity) === 0 || a.inert) gone = true;
          }
          if (sideways || gone) continue;
          range.selectNodeContents(n);
          for (const r of range.getClientRects()) {
            if (r.width < 1 || r.height < 1) continue;
            const l = Math.round(r.left), rr = Math.round(innerWidth - r.right);
            if (l < inset.left - 1 || rr < inset.right - 1) {
              hits.push(`«${n.textContent.trim().slice(0, 24)}» ${l}px | ${rr}px`);
              break;
            }
          }
        }
        return { live, hits };
      }, NOTCH);
      if (found.live !== NOTCH.left) {
        bad.push(`${url}: the inset did not reach the page (env read ${found.live})`);
        continue;
      }
      if (found.hits.length) bad.push(`${url}: ${found.hits.length} — ${found.hits.slice(0, 3).join(" · ")}`);
    }
    if (bad.length) {
      for (const b of bad) console.log(`  ✗ ${b}`);
      console.log("      Text under the notch or a rounded corner. Pad with max(<gutter>,");
      console.log("      env(safe-area-inset-left/right)) — the `gutter` utility does it for a page.");
      problems += bad.length;
    } else {
      console.log(`  ${LANDSCAPE.length} routes: every line of text clears the notch on both sides.`);
    }
  }
  await ctx.close();
}

await browser.close();
server.close();

console.log(problems ? `\n${problems} thing(s) to look at.` : "\nSpacing is consistent, and every edge clears the hardware.");
process.exit(problems ? 1 : 0);
