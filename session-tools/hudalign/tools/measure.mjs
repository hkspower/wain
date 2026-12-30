// Measures the race HUD's boxes in fixed states, at fixed sizes, against a LOCAL dev server only.
// usage: node measure.mjs <tag> [base=http://localhost:3081] [sizeFilter]
import { createRequire } from "node:module";
import { writeFileSync, mkdirSync } from "node:fs";
const REPO = "/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hudalign/repo";
const { chromium } = createRequire(REPO + "/package.json")("playwright-core");
const [, , TAG = "run", BASE = "http://localhost:3081", ONLY = ""] = process.argv;
const OUT = `/tmp/claude-0/-home-user-wain/493a9b01-a6b4-55a1-a160-46d1c90a07e9/scratchpad/hudalign/measure`;
mkdirSync(OUT, { recursive: true });
const SIZES = [
  { n: "1920x1080", v: { width: 1920, height: 1080 } },
  { n: "1280x720", v: { width: 1280, height: 720 } },
  { n: "1180x720", v: { width: 1180, height: 720 } },
  { n: "1181x720", v: { width: 1181, height: 720 } },
  { n: "844x390", v: { width: 844, height: 390 }, touch: true },
  { n: "390x844", v: { width: 390, height: 844 }, touch: true },
  { n: "844x390-ps5", v: { width: 844, height: 390 }, touch: true, ps5: true },
  { n: "390x844-ps5", v: { width: 390, height: 844 }, touch: true, ps5: true },
  { n: "3440x1440", v: { width: 3440, height: 1440 } },
].filter((s) => !ONLY || s.n === ONLY);
const B = (a) => ({ rivalName: "Abu Shanab", rivalArabic: "أبو شنب", playerSp: 78, rivalSp: 41, raceKm: 5, leftKm: 3.2, ...a });
const NOS = { charge: 0.64, firing: false, ready: true };
const STATES = {
  free: { battle: null, duel: null, rivalDist: null, canFlash: false, tow: 0, boost: null, drift: null, nos: { charge: 1, firing: false, ready: true } },
  "free-rival": { battle: null, duel: null, rivalDist: 40, canFlash: true, tow: 0, boost: null, drift: null, nos: NOS },
  lead: { battle: B({}), duel: null, rivalDist: -37, tow: 0, boost: null, drift: null, nos: NOS },
  "lead-drift": { battle: B({}), duel: null, rivalDist: -37, tow: 0, boost: null, drift: { active: true, deg: 31, score: 90, chain: 2, spinning: false, kd: 0 }, nos: NOS },
  behind: { battle: B({ playerSp: 19, rivalSp: 66, leftKm: 0.32 }), duel: null, rivalDist: 8, tow: 0, boost: null, drift: null, nos: { charge: 0.52, firing: true, ready: true } },
  duel: { battle: null, duel: { opponent: "Bader", you: 62, them: 80, gap: 24 }, rivalDist: null, tow: 0, boost: null, drift: null, nos: null },
  meters: { battle: null, duel: null, rivalDist: null, canFlash: false, tow: 0.6, boost: 0.4, drift: null, nos: { charge: 1, firing: false, ready: true } },
};
// Everything the HUD is made of, as page-space boxes. Pure reads.
const MEASURE = () => {
  const q = (s) => document.querySelector(s);
  const R = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { l: +r.left.toFixed(2), t: +r.top.toFixed(2), r: +r.right.toFixed(2), b: +r.bottom.toFixed(2), w: +r.width.toFixed(2), h: +r.height.toFixed(2), cx: +((r.left + r.right) / 2).toFixed(2), cy: +((r.top + r.bottom) / 2).toFixed(2) };
  };
  const hudArea = q(".hud-area");
  const hud = hudArea.parentElement;
  const btn = (re) => [...document.querySelectorAll("button")].find((b) => re.test(b.textContent || ""));
  const o = { vw: innerWidth, vh: innerHeight, zoom: +parseFloat(hud.style.zoom || "1").toFixed(4), hudInsetX: getComputedStyle(hud).getPropertyValue("--hud-inset-x") };
  o.picture = R(q(".fixed.inset-0.z-\\[60\\] canvas"));
  o.plate = R(q(".hud-area .grn-plate"));
  o.area = R(hudArea);
  o.online = R([...hudArea.querySelectorAll(".grn-panel")].find((e) => /online/.test(e.textContent)));
  o.run = R(q(".hud-area .w-56"));
  o.clock = R(q('[data-testid="kuwait-clock"]'));
  o.clockWrap = R(q(".hud-clock"));
  o.mini = R(q(".mini-map"));
  o.hint = R(q(".grn-info"));
  o.fs = R(btn(/fullscreen|exit/));
  o.tach = R(q(".tach-cluster"));
  o.dialBox = R(q('[data-tach="cluster"]'));
  const bez = q('[data-tach="dial"] circle[r="45.2"]');
  if (bez) {
    const bb = bez.getBoundingClientRect();
    const s = bb.width / 90.4; // 1 unit in px
    o.bezel = { l: +(bb.left - 1.7 * s).toFixed(2), r: +(bb.right + 1.7 * s).toFixed(2), t: +(bb.top - 1.7 * s).toFixed(2), b: +(bb.bottom + 1.7 * s).toFixed(2) };
  }
  o.bottle = R(q(".nos-bottle"));
  o.bottleShell = R(q('.nos-bottle svg path[d^="M24 27H40"]'));
  o.chip = R(q('.nos-bottle svg rect[y="156"]'));
  o.nosTag = R(q(".nos-tag"));
  o.meters = R(q(".tach-cluster > .grn-panel"));
  o.strip = R(q(".race-strip"));
  o.stripOn = q(".race-strip")?.dataset.on;
  o.stripBars = R(q(".race-strip__bars"));
  o.stripPlace = R(q(".race-strip__place"));
  o.stripRoad = R(q(".race-strip__road"));
  o.stripYou = R(q(".race-strip__bar--you"));
  o.stripThem = R(q(".race-strip__bar--them"));
  o.stripWho = R(q(".race-strip__who"));
  o.stripGap = R(q(".race-strip__gap"));
  o.stripLeft = R(q(".race-strip__left"));
  o.near = R(q(".hud-near"));
  o.nearVisible = q(".hud-near") ? getComputedStyle(q(".hud-near")).opacity : null;
  o.flash = R(q(".hud-near")?.nextElementSibling);
  o.flashVis = q(".hud-near")?.nextElementSibling?.style.visibility;
  o.drift = R(q(".drift-meter")?.parentElement);
  o.driftOpacity = q(".drift-meter")?.parentElement?.style.opacity;
  o.brake = R(q(".drift-meter")?.parentElement?.nextElementSibling);
  const pads = q(".z-\\[5\\]");
  o.pads = R(pads);
  o.padBtns = pads ? [...pads.querySelectorAll("button")].map((b) => ({ k: (b.getAttribute("aria-label") || b.textContent || "").trim().slice(0, 18), ...R(b) })) : null;
  o.nosBtn = R(q(".nos-button"));
  o.feedFlashOk = true;
  return o;
};
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args: ["--use-gl=angle", "--enable-webgl", "--no-sandbox", "--disable-dev-shm-usage"] });
const all = {};
for (const S of SIZES) {
  const ctx = await browser.newContext({ ...S.v, ...(S.touch ? { hasTouch: true, isMobile: true } : {}) });
  const p = await ctx.newPage();
  p.setDefaultTimeout(120000);
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message.slice(0, 160)));
  // Local only: the dev server answers, anything else is refused.
  await ctx.route("**/*", (r) => (r.request().url().startsWith(BASE) ? r.continue() : r.abort()));
  await p.goto(BASE + "/race", { waitUntil: "load" });
  await p.evaluate(() => { try { localStorage.setItem("gulf-road-nights-onboarded", "2"); localStorage.setItem("gulf-road-nights-coach", "3"); } catch {} });
  if (S.ps5) await p.evaluate(() => { try { const k = "gulf-road-nights-settings"; const s = JSON.parse(localStorage.getItem(k) || "{}"); s.ps5Pads = true; localStorage.setItem(k, JSON.stringify(s)); } catch {} });
  await p.reload({ waitUntil: "load" });
  await p.waitForTimeout(3000);
  for (let i = 0; i < 12; i++) {
    await p.locator("text=START ENGINE").first().click({ timeout: 15000 }).catch(() => {});
    if (await p.waitForFunction(() => !!window.__grnDebug, null, { timeout: 20000 }).then(() => 1, () => 0)) break;
  }
  await p.waitForTimeout(6000);
  await p.evaluate(() => {
    const e = window.__grnEngine, real = e.events.onHud.bind(e.events);
    window.__last = null;
    e.events.onHud = (d) => { window.__last = d; real(d); };
    window.__real = real;
  });
  await p.waitForFunction(() => window.__last);
  await p.evaluate(() => window.__grnEngine.setPaused(true));
  await p.waitForTimeout(500);
  const res = {};
  for (const [name, st] of Object.entries(STATES)) {
    await p.evaluate((st) => window.__real({ ...window.__last, ...st }), st);
    await p.waitForTimeout(400);
    res[name] = await p.evaluate(({ M }) => new Function(`return (${M})()`)(), { M: MEASURE.toString() });
  }
  res._errors = errs.slice(0, 5);
  all[S.n] = res;
  console.log(S.n, "states", Object.keys(STATES).length, "errors", errs.length);
  await ctx.close();
}
await browser.close();
const file = `${OUT}/${TAG}.json`;
writeFileSync(file, JSON.stringify(all, null, 1));
console.log("wrote", file);
