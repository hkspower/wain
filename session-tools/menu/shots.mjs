// Main menu capture and checks, one server at a time.
//   node shots.mjs <baseUrl> <tag: before|after> <outDir>
// Runs three viewports at device pixel ratio 1 (checks) and 2 (pictures),
// for a new driver and a returning one, and writes metrics as JSON. Then
// one keyboard and gamepad pass on desktop. Nothing here starts a race.
import { chromium } from "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/menu/repo/node_modules/playwright-core/index.mjs";
import { mkdirSync, writeFileSync } from "node:fs";

const [, , base = "http://localhost:3071", tag = "after", outDir] = process.argv;
if (!outDir) { console.error("usage: shots.mjs <baseUrl> <tag> <outDir>"); process.exit(2); }
mkdirSync(outDir, { recursive: true });
const EXE = "/opt/pw-browsers/chromium-1243/real/chrome-linux64/chrome";

const VIEWPORTS = [
  { name: "phone-portrait", width: 390, height: 844, touch: true },
  { name: "phone-landscape", width: 844, height: 390, touch: true },
  { name: "desktop", width: 1280, height: 720, touch: false },
];
const STATES = {
  // A first visit: START ENGINE, no career yet.
  new: {},
  // A returning driver: CONTINUE, a career with runs and a level.
  career: {
    "gulf-road-nights-progress": "2",
    "gulf-road-nights-career": JSON.stringify({
      xp: 1300, races: 12, wins: 5, losses: 7, topSpeed: 212, bestLapMs: 81234,
      cleanWins: 3, streak: 2, bestStreak: 3,
    }),
  },
};

const browser = await chromium.launch({
  executablePath: EXE,
  args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"],
  headless: true,
});

// Read the layout the way a player meets it. Numbers only, no judgement.
const measure = () => {
  const vw = innerWidth, vh = innerHeight;
  const rect = (el) => {
    const b = el.getBoundingClientRect();
    return { t: Math.round(b.top), b: Math.round(b.bottom), l: Math.round(b.left), r: Math.round(b.right), h: Math.round(b.height), w: Math.round(b.width) };
  };
  const nav = document.querySelector("nav[aria-label='Main menu']");
  const items = nav ? [...nav.querySelectorAll("button")].map((b) => {
    const bb = b.getBoundingClientRect();
    const hint = b.querySelector(".menu-item-hint");
    const hcs = hint ? getComputedStyle(hint) : null;
    const hb = hint ? hint.getBoundingClientRect() : null;
    return {
      label: b.querySelector(".menu-item-label")?.textContent?.trim(),
      hint: hint?.textContent ?? null,
      hintShown: !!hint && hcs.display !== "none" && hcs.visibility !== "hidden" && hb.height > 0,
      hintPx: hint ? parseFloat(hcs.fontSize) : 0,
      h: Math.round(bb.height),
      w: Math.round(bb.width),
      top: Math.round(bb.top),
      inFold: bb.top >= 0 && bb.bottom <= vh,
      minor: b.classList.contains("is-minor"),
    };
  }) : [];
  const wm = document.querySelector(".menu-wordmark");
  const sub = wm ? wm.parentElement.querySelector(".grn-ar") : null;
  const hub = [...document.querySelectorAll("a[href='/hub']")].map((a) => rect(a));
  let overflow = [];
  for (const el of document.querySelectorAll(".menu-shell *")) {
    const b = el.getBoundingClientRect();
    if (b.width && (b.right > vw + 1 || b.left < -1)) {
      overflow.push((el.className && el.className.toString().slice(0, 50)) || el.tagName);
      if (overflow.length > 5) break;
    }
  }
  const scroller = document.querySelector(".menu-shell")?.parentElement;
  const fontCheck = document.fonts ? [...document.fonts].filter((f) => f.status === "loaded").length : -1;
  const hintLine = [...document.querySelectorAll(".grn-label")].find((e) => /to choose/.test(e.textContent || ""));
  return {
    vw, vh,
    docOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    overflow,
    items,
    wordmark: wm ? rect(wm) : null,
    wordmarkSub: sub ? rect(sub) : null,
    navTop: nav ? rect(nav).t : null,
    navBottom: nav ? rect(nav).b : null,
    hub,
    scrollH: scroller ? scroller.scrollHeight : null,
    clientH: scroller ? scroller.clientHeight : null,
    footerHint: hintLine ? hintLine.textContent.trim() : null,
    loadedFonts: fontCheck,
  };
};

const results = [];
for (const dpr of [1, 2]) {
  for (const vp of VIEWPORTS) {
    for (const [stateName, seed] of Object.entries(STATES)) {
      const ctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: dpr,
        hasTouch: vp.touch,
        isMobile: vp.touch,
        reducedMotion: "reduce",
      });
      const page = await ctx.newPage();
      page.setDefaultTimeout(120000);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`${base}/race`, { waitUntil: "networkidle" });
      await page.evaluate((s) => {
        localStorage.clear();
        localStorage.setItem("gulf-road-nights-onboarded", "2");
        localStorage.setItem("gulf-road-nights-attract", "rolling");
        localStorage.setItem("gulf-road-nights-coach", "3");
        for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
      }, seed);
      await page.reload({ waitUntil: "networkidle" });
      await page.waitForSelector("nav[aria-label='Main menu']");
      // The startup splash sits over the menu for 2.6 s; wait it out.
      await page.waitForSelector("[role=dialog][aria-label=Startup]", { state: "detached" }).catch(() => {});
      await page.waitForTimeout(800);
      const m = await page.evaluate(measure);
      const base_name = `${outDir}/${tag}-${vp.name}-${stateName}-dpr${dpr}`;
      await page.screenshot({ path: `${base_name}.png` });
      if (dpr === 2) {
        // The whole menu, not just the part the viewport shows.
        const extra = m.scrollH - m.clientH;
        if (extra > 0) {
          await page.setViewportSize({ width: vp.width, height: vp.height + extra });
          await page.waitForTimeout(400);
          await page.screenshot({ path: `${base_name}-whole.png` });
          await page.setViewportSize({ width: vp.width, height: vp.height });
        }
      }
      const row = { viewport: vp.name, dpr, state: stateName, errors, ...m };
      results.push(row);
      console.log(`${vp.name} dpr${dpr} ${stateName}: docOverflowX=${m.docOverflowX} scroll=${m.scrollH}/${m.clientH} rows=${m.items.length} minTouch=${Math.min(...m.items.map((i) => i.h))} hints=${m.items.filter((i) => i.hintShown).length}/${m.items.length} errors=${errors.length}`);
      await ctx.close();
    }
  }
}
writeFileSync(`${outDir}/${tag}-metrics.json`, JSON.stringify(results, null, 1));
await browser.close();
console.log(`wrote ${outDir}/${tag}-metrics.json`);
