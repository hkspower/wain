#!/usr/bin/env node
/**
 * The map's arithmetic:  npm run test:map
 *
 * No browser. Everything here is a pure function of the catalogue and a frame
 * size, and the failures it guards against are silent — a pin lands somewhere
 * plausible-looking and nothing in the app ever says it is wrong.
 *
 * The bug this exists for: `spreadPins` nudges overlapping pins apart, and its
 * only limit was one pin width — a distance in SCREEN units. On a tight view
 * that is metres. On a wide one it is kilometres, and it was: a phone-width
 * search map showing every place drew a pin 10.9km from its place, and
 * Al-Khiran's page — whose nearest neighbours are tens of kilometres off, so
 * the frame spans 230km — drew one 24.5km out. Both looked completely normal.
 *
 * So the invariant under test is stated on the ground, not on the screen:
 * NO PIN IS EVER DRAWN MORE THAN `MAX_PIN_SHIFT_M` FROM THE PLACE IT NAMES.
 */
import { execSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Load the real modules rather than reimplementing them, so this can never
 *  quietly disagree with what the app ships. */
const tmp = mkdtempSync(join(tmpdir(), "wain-map-"));
const bundle = (rel, name) => {
  const out = join(tmp, name);
  execSync(
    `npx -y esbuild ${JSON.stringify(join(ROOT, rel))} --bundle --format=esm ` +
      `--jsx=automatic --alias:@=${JSON.stringify(join(ROOT, "src"))} --outfile=${JSON.stringify(out)} --log-level=error`,
    { cwd: ROOT, stdio: "pipe" }
  );
  return pathToFileURL(out).href;
};
const M = {
  ...(await import(bundle("src/lib/map-frame.ts", "map-frame.mjs"))),
  ...(await import(bundle("src/lib/map-frame-around.ts", "map-frame-around.mjs"))),
  ...(await import(bundle("src/lib/map-picker.ts", "map-picker.mjs"))),
  // The pin's own measurements, beside its shape. They were retyped here until
  // 23 December, when the pin became the logo's and the copy went on passing.
  ...(await import(bundle("src/lib/map-marks.ts", "map-marks.mjs"))),
};
const { places } = await import(bundle("src/lib/places.ts", "places.mjs"));
rmSync(tmp, { recursive: true, force: true });

const {
  fitFrame, fitFrameAround, project, unproject, spreadPins,
  zoomFrame, centreFrame, stepFrame, frameWidthMetres, pinShiftCap, MAX_PIN_SHIFT_M,
  pinTip, pinHeadroom, pinSide, PIN_EDGE_PX,
} = M;

/** What the two maps actually pass. */
const SEARCH_PIN_PX = 32;
const NEAR_PIN_PX = 26;
const SIDE = { search: pinSide(SEARCH_PIN_PX) + PIN_EDGE_PX, near: pinSide(NEAR_PIN_PX) + PIN_EDGE_PX };
const FOOT = { search: SEARCH_PIN_PX / 2 + PIN_EDGE_PX, near: NEAR_PIN_PX / 2 + PIN_EDGE_PX };

let pass = 0;
const fails = [];
const ok = (n, c, d = "") => {
  if (c) { pass++; console.log(`  ✓ ${n}`); }
  else { fails.push(n); console.log(`  ✗ ${n}${d ? `\n      ${d}` : ""}`); }
};

const R = 6_371_000;
const rd = (x) => (x * Math.PI) / 180;
const metres = (a, b) => {
  const dl = rd(b.lat - a.lat), dg = rd(b.lng - a.lng);
  const h =
    Math.sin(dl / 2) ** 2 +
    Math.cos(rd(a.lat)) * Math.cos(rd(b.lat)) * Math.sin(dg / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const CATS = [...new Set(places.map((p) => p.category))];
/** Real frame widths: smallest phone, common phones, tablet, desktop column. */
const WIDTHS = [320, 358, 390, 540, 720, 1100];

/**
 * The worst displacement, in metres, over one rendered map.
 * `capped: false` reproduces the old behaviour, which is what makes the
 * invariant test below meaningful rather than vacuous.
 */
function displacement(pts, frameW, pinPx, { capped = true, around = null } = {}) {
  const maxAspect = frameW < 420 ? 1.7 : 2.4;
  // The same headroom the components ask for, so this measures what ships.
  const headroom = pinHeadroom(around ? NEAR_PIN_PX : SEARCH_PIN_PX);
  const f = around
    ? fitFrameAround(around, pts.filter((p) => p !== around), { maxAspect, padding: 1.25, headroom, frameW })
    : fitFrame(pts, { maxAspect, headroom, frameW });
  const raw = pts.map((p) => project(f, p));
  const size = pinPx / frameW;
  const out = spreadPins(raw, size, f.aspect, capped ? pinShiftCap(f, size) : size);
  const width = frameWidthMetres(f);
  let worst = 0, who = null, moved = 0;
  out.forEach((o, i) => {
    const dx = o.x - raw[i].x;
    const dy = (o.y - raw[i].y) / f.aspect; // both in units of frame width
    const shift = Math.hypot(dx, dy) * width;
    if (shift > 1e-6) moved++;
    if (shift > worst) { worst = shift; who = pts[i].slug; }
  });
  return { worst, who, moved, width, frame: f, out, raw };
}

console.log("\n── the projection is exact ──");
{
  const f = fitFrame(places);
  let worst = 0, who = null;
  for (const p of places) {
    const q = project(f, p);
    const back = unproject(f, q.x, q.y);
    const e = metres(p, back);
    if (e > worst) { worst = e; who = p.slug; }
  }
  ok(`project → unproject round-trips to under a millimetre (worst ${worst.toExponential(2)}m, ${who})`,
    worst < 0.001, `${worst}m`);

  const inside = places.every((p) => {
    const q = project(f, p);
    return q.x >= 0 && q.x <= 1 && q.y >= 0 && q.y <= 1;
  });
  ok("every place lands inside its own frame", inside);

  const hav = metres(unproject(f, 0, 0.5), unproject(f, 1, 0.5));
  const err = Math.abs(frameWidthMetres(f) - hav) / hav;
  ok(`frameWidthMetres agrees with haversine to 0.1% (${(err * 100).toFixed(4)}%)`, err < 0.001);
}

console.log("\n── the frame keeps the shape it promises ──");
{
  const f = fitFrame(places);
  // The embed fits the bbox to the frame; if the two aspects disagree, every
  // overlaid pin is wrong. So the bbox must actually BE f.aspect.
  const [w, s, e, n] = f.bbox.split(",").map(Number);
  const bboxAspect =
    (rd(e) - rd(w)) /
    (Math.log(Math.tan(Math.PI / 4 + rd(n) / 2)) - Math.log(Math.tan(Math.PI / 4 + rd(s) / 2)));
  ok(`bbox aspect matches frame aspect (${bboxAspect.toFixed(6)} vs ${f.aspect.toFixed(6)})`,
    Math.abs(bboxAspect - f.aspect) < 1e-9);

  const z = zoomFrame(f, 2);
  ok("zoomFrame keeps the aspect", Math.abs(z.hx / z.hy - f.aspect) < 1e-9);
  const c = centreFrame(f, { lat: 29.37, lng: 47.98 });
  ok("centreFrame keeps the half-spans", c.hx === f.hx && c.hy === f.hy);
}

console.log("\n── no pin is drawn far from its place ──");
{
  // Search maps: every category, and the whole catalogue, at every width.
  let worst = 0, where = null, checks = 0;
  for (const set of [places, ...CATS.map((c) => places.filter((p) => p.category === c))]) {
    if (!set.length) continue;
    for (const w of WIDTHS) {
      const d = displacement(set, w, 32);
      checks++;
      if (d.worst > worst) { worst = d.worst; where = `${d.who} @${w}px`; }
    }
  }
  ok(`search maps: worst ${worst.toFixed(1)}m over ${checks} frames (cap ${MAX_PIN_SHIFT_M}m)`,
    worst <= MAX_PIN_SHIFT_M + 1e-6, `${worst}m at ${where}`);

  // Place pages: subject plus its four nearest, which is what the page shows.
  let pWorst = 0, pWhere = null;
  for (const p of places) {
    const near = places
      .filter((q) => q !== p)
      .map((q) => ({ q, d: metres(p, q) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 4)
      .map((x) => x.q);
    for (const w of WIDTHS) {
      const d = displacement([p, ...near], w, 40, { around: p });
      if (d.worst > pWorst) { pWorst = d.worst; pWhere = `${p.slug} @${w}px`; }
    }
  }
  ok(`place pages: worst ${pWorst.toFixed(1)}m over ${places.length * WIDTHS.length} frames`,
    pWorst <= MAX_PIN_SHIFT_M + 1e-6, `${pWorst}m at ${pWhere}`);
}

console.log("\n── the test can actually fail ──");
{
  // Without the cap the violation must reappear, or the two assertions above
  // prove nothing. These are the exact numbers the fix was written against.
  const uncapped = displacement(places, 358, 32, { capped: false });
  ok(`uncapped, a phone search map still misplaces a pin by kilometres (${(uncapped.worst / 1000).toFixed(2)}km)`,
    uncapped.worst > 1000, `only ${uncapped.worst.toFixed(0)}m — the guard may no longer be reachable`);

  const khiran = places.find((p) => p.slug === "khiran");
  if (khiran) {
    const near = places
      .filter((q) => q !== khiran)
      .map((q) => ({ q, d: metres(khiran, q) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 4)
      .map((x) => x.q);
    const u = displacement([khiran, ...near], 358, 40, { capped: false, around: khiran });
    ok(`uncapped, Al-Khiran's page misplaces a pin by kilometres (${(u.worst / 1000).toFixed(2)}km)`,
      u.worst > 1000, `only ${u.worst.toFixed(0)}m`);
  }
}

console.log("\n── the cap tightens the nudge without disabling it ──");
{
  // The point of spreading is that stacked pins can be tapped. A cap that
  // stopped separating anything would pass the invariant and break the map.
  const before = displacement(places, 358, 32, { capped: false });
  const after = displacement(places, 358, 32);
  ok(`the same pins still separate (${after.moved} moved, was ${before.moved})`,
    after.moved >= before.moved * 0.9 && after.moved > 0,
    `${after.moved} vs ${before.moved}`);

  // The tightest real pair — Grand Mosque and Liberation Tower, 68m apart —
  // is what MAX_PIN_SHIFT_M was sized for, so it must still come apart.
  const pair = ["grand-mosque", "liberation-tower"].map((s) => places.find((p) => p.slug === s));
  if (pair.every(Boolean)) {
    const d = displacement(pair, 358, 40, { around: pair[0] });
    const gap = Math.hypot(d.out[0].x - d.out[1].x, (d.out[0].y - d.out[1].y) / d.frame.aspect);
    ok(`the closest pair (68m apart) still separates by a full pin (${(gap * 358).toFixed(0)}px)`,
      gap >= 40 / 358 - 1e-9, `${(gap * 358).toFixed(1)}px`);
  }
}

console.log("\n── pins stay put and stay stable ──");
{
  // Nothing collides in a small spread set, so positions must be exact.
  const four = places.filter((p) => p.category === "landmarks").slice(0, 4);
  const d = displacement(four, 1100, 32);
  ok("a well-spread set is not moved at all", d.moved === 0, `${d.moved} moved`);

  // Same input, same output — the coincident-point tiebreak is index-based on
  // purpose, so a re-render must not shuffle the map.
  const a = displacement(places, 390, 32).out;
  const b = displacement(places, 390, 32).out;
  ok("spreading is deterministic", a.every((p, i) => p.x === b[i].x && p.y === b[i].y));

  // Every pin, moved or not, must still be inside the frame.
  const all = displacement(places, 390, 32);
  const inside = all.out.every((p) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1.0001);
  ok("no pin is pushed outside the frame", inside);
}

console.log("\n── the frame stays a real place on Earth ──");
{
  // The picker's − button doubles the half-span per press, and it had a floor
  // and no ceiling. Fifteen presses took the east edge to 273° — not a wide
  // map, an invalid one, handed to the OSM embed as fact.
  const start = fitFrame([{ lat: 29.3759, lng: 47.9774 }], { minAspect: 1.6, maxAspect: 1.6 });
  let z = start;
  for (let i = 0; i < 40; i++) z = zoomFrame(z, 2);
  const [w, s, e, n] = z.bbox.split(",").map(Number);
  ok("forty presses of «تصغير» still describe a real bbox",
    w >= -180 && e <= 180 && s >= -90 && n <= 90 && Number.isFinite(w + s + e + n),
    `W=${w.toFixed(1)} S=${s.toFixed(1)} E=${e.toFixed(1)} N=${n.toFixed(1)}`);

  // The ceiling clamps hx and DERIVES hy, because clamping the two separately
  // is exactly how a bbox stops matching its frame and every pin drifts.
  const bboxAspect = (M.rad(e) - M.rad(w)) / (M.mercY(n) - M.mercY(s));
  ok("and the aspect survives the clamp", Math.abs(bboxAspect - z.aspect) < 1e-9,
    `${bboxAspect.toFixed(6)} vs ${z.aspect.toFixed(6)}`);

  ok("zooming in still zooms in", zoomFrame(start, 0.5).hx < start.hx);
  ok("in then out is lossless", zoomFrame(zoomFrame(start, 0.5), 2).hx === start.hx);
}

console.log("\n── the map under the pins is at their scale ──");
{
  /**
   * The embed is a map that zooms in whole steps, and asked for an area between
   * two of them it draws the wider one under pins placed for the narrower.
   * `drawnAt` is Leaflet's own getBoundsZoom at its defaults, on the frame less
   * its 1px border; the frame's scale is what the pins are placed by.
   */
  const drawnAt = (f, w) => {
    const [W, S, E, N] = f.bbox.split(",").map(Number);
    const px = 256 / (2 * Math.PI);
    const scale = Math.min(
      (w - 2) / ((M.rad(E) - M.rad(W)) * px),
      (w / f.aspect - 2) / ((M.mercY(N) - M.mercY(S)) * px)
    );
    return Math.floor(Math.round(Math.log2(scale) * 100) / 100);
  };
  const placedAt = (f, w) => Math.log2((w * Math.PI) / 256 / f.hx);
  const SETS = [places, ...CATS.map((c) => places.filter((p) => p.category === c)), [places[0]]].filter((s) => s.length);
  const wrong = [];
  let frames = 0;
  const check = (what, f, w) => {
    frames++;
    if (Math.abs(placedAt(f, w) - drawnAt(f, w)) > 1e-6)
      wrong.push(`${what} @${w}px: placed at ${placedAt(f, w).toFixed(2)}, drawn at ${drawnAt(f, w)}`);
  };
  // Widths as phones and columns really are, not round numbers.
  for (const w of [...WIDTHS, 287.5, 357.33, 361, 412, 671.5, 863]) {
    for (const set of SETS) {
      for (const maxAspect of [1.0, 1.25, 1.7, 2.4]) {
        check(`search, ${set.length} places`, fitFrame(set, {
          minAspect: Math.min(maxAspect, 1.2), maxAspect, headroom: pinHeadroom(SEARCH_PIN_PX), side: SIDE.search, foot: FOOT.search, frameW: w,
        }), w);
      }
    }
    for (const p of places)
      check(p.slug, fitFrameAround(p, places.slice(0, 4), {
        maxAspect: 2, padding: 1.25, headroom: pinHeadroom(NEAR_PIN_PX), side: SIDE.near, foot: FOOT.near, frameW: w,
      }), w);
    let picker = stepFrame(fitFrame([places[0]], { minAspect: 1.6, maxAspect: 1.6 }), w);
    check("the picker", picker, w);
    for (const factor of [0.5, 0.5, 0.5, 0.5, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2]) {
      picker = zoomFrame(picker, factor);
      check(`the picker after ×${factor}`, picker, w);
    }
    check("the picker, moved", centreFrame(picker, places[5]), w);
  }
  ok(`every map is drawn at the scale its pins are placed by (${frames} frames)`, wrong.length === 0,
    `${wrong.length}: ${wrong.slice(0, 4).join("; ")}`);
  const loose = fitFrame(places, { maxAspect: 1.7 });
  ok("control: an area between two steps is not", Math.abs(placedAt(loose, 390) - drawnAt(loose, 390)) > 0.02);
}

console.log("\n── no points is a mistake, and it says so ──");
{
  // Math.min(...[]) is Infinity and Math.max(...[]) is -Infinity, so this used
  // to return a centre of NaN and reach the iframe as bbox=NaN,NaN,NaN,NaN — a
  // blank map with nothing anywhere saying why. Unreachable today: SearchMap
  // guards it twice and the other two callers always pass a point.
  let threw = false;
  try { fitFrame([]); } catch { threw = true; }
  ok("fitFrame([]) throws instead of returning NaN", threw);

  const live = [
    ["SearchMap", "src/components/SearchMap.tsx"],
    ["PlaceMapFrame", "src/components/PlaceMapFrame.tsx"],
    ["CoordinatePicker", "src/components/CoordinatePicker.tsx"],
  ];
  const src = (p) => readFileSync(join(ROOT, p), "utf8");
  ok("SearchMap still guards the empty case it can actually hit",
    /(?:places|framed)\.length && frameW > 0/.test(src(live[0][1])) && /places\.length === 0\) return null/.test(src(live[0][1])));
  ok("and no caller was left throwing at a visitor",
    !/fitFrame\(\s*\[\s*\]/.test(live.map(([, p]) => src(p)).join("\n")));
}

console.log("\n── there is room above the top pin for the pin ──");
{
  /**
   * A pin points at its place from above it, so the frame has to hold the pin
   * and not only the point. It did not, and the browser measurement said so:
   * 79 of 438 drawn pins were cut off by the top of their own frame, the worst
   * losing 23 of its 32 pixels — always the northernmost result, which is a
   * place the search had just decided was worth showing.
   *
   * Stated in pixels because that is what clips: the pin is a fixed size and
   * the frame is not.
   */
  const clearanceTop = (f, pts, frameW) => {
    const h = frameW / f.aspect;
    return Math.min(...pts.map((p) => project(f, p).y)) * h;
  };
  const clearanceBottom = (f, pts, frameW) => {
    const h = frameW / f.aspect;
    return (1 - Math.max(...pts.map((p) => project(f, p).y))) * h;
  };

  const SETS = [places, ...CATS.map((c) => places.filter((p) => p.category === c))].filter((s) => s.length);
  const want = pinHeadroom(SEARCH_PIN_PX);

  let worstShort = 0, shortWhere = null, escaped = 0;
  let bareShort = 0; // the same measurement with the fix removed
  for (const set of SETS) {
    for (const w of WIDTHS) {
      const maxAspect = w < 420 ? 1.7 : 2.4;
      const bare = fitFrame(set, { maxAspect });
      const f = fitFrame(set, { maxAspect, headroom: want, frameW: w });

      const short = want - clearanceTop(f, set, w);
      if (short > worstShort) { worstShort = short; shortWhere = `${set.length} places @${w}px`; }
      bareShort = Math.max(bareShort, want - clearanceTop(bare, set, w));

      // Making room must not push a place out of the picture, at either end.
      if (set.some((p) => { const q = project(f, p); return q.x < 0 || q.x > 1 || q.y < 0 || q.y > 1; })) escaped++;
      if (clearanceBottom(f, set, w) < -1e-6) escaped++;
    }
  }

  ok(`every search frame clears ${want.toFixed(0)}px above its top pin (worst short by ${worstShort.toFixed(1)}px)`,
    worstShort <= 0.5, `${worstShort.toFixed(1)}px at ${shortWhere}`);
  ok(`and without it the top pin is cut off (short by ${bareShort.toFixed(1)}px)`,
    bareShort > 5, `only ${bareShort.toFixed(1)}px — the guard may no longer be reachable`);
  ok("no place is pushed out of the frame to make the room", escaped === 0, `${escaped} frames`);
  // Place pages: the subject is centred BECAUSE the page asks where it is, so
  // this is the one frame that may not slide to find its headroom.
  let offCentre = 0, pShort = 0;
  const nearWant = pinHeadroom(NEAR_PIN_PX);
  for (const p of places) {
    const near = places
      .filter((q) => q !== p)
      .map((q) => ({ q, d: metres(p, q) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 4)
      .map((x) => x.q);
    for (const w of WIDTHS) {
      const f = fitFrameAround(p, near, { maxAspect: w < 420 ? 1.7 : 2.4, padding: 1.25, headroom: nearWant, frameW: w });
      const q = project(f, p);
      offCentre = Math.max(offCentre, Math.abs(q.x - 0.5), Math.abs(q.y - 0.5));
      pShort = Math.max(pShort, nearWant - clearanceTop(f, [p, ...near], w));
    }
  }
  ok(`the place page keeps its subject dead centre (worst ${offCentre.toExponential(1)} of the frame)`,
    offCentre < 1e-9, `${offCentre}`);
  ok(`and still clears ${nearWant.toFixed(0)}px above its top neighbour (worst short by ${pShort.toFixed(1)}px)`,
    pShort <= 0.5, `${pShort.toFixed(1)}px`);

  // The bbox is what the embed draws; if the room were added to one axis only,
  // the ground would stop matching the pins over it.
  const f = fitFrame(places, { maxAspect: 1.7, headroom: want, frameW: 390 });
  const [W, S, E, N] = f.bbox.split(",").map(Number);
  const bboxAspect =
    (rd(E) - rd(W)) /
    (Math.log(Math.tan(Math.PI / 4 + rd(N) / 2)) - Math.log(Math.tan(Math.PI / 4 + rd(S) / 2)));
  ok("the bbox still matches the frame it made room in",
    Math.abs(bboxAspect - f.aspect) < 1e-9, `${bboxAspect} vs ${f.aspect}`);

  // Asking for the impossible must degrade, not produce a map of the region.
  const silly = fitFrame(places, { maxAspect: 1.7, headroom: 100_000, frameW: 390 });
  ok("an absurd headroom is capped rather than obeyed",
    silly.hx / fitFrame(places, { maxAspect: 1.7 }).hx < 4,
    `×${(silly.hx / fitFrame(places, { maxAspect: 1.7 }).hx).toFixed(1)}`);

  // The pin is the logo's own since 23 December (it was a disc with a nose).
  // Compared with the logo itself, so neither can be redrawn alone; the tip
  // the room is measured to is then the end of that drawing's tail.
  const outline = readFileSync(join(ROOT, "src/components/LogoPin.tsx"), "utf8").match(/const SHAPE =\s*"([^"]+)"/)?.[1];
  const logo = readFileSync(join(ROOT, "src/components/WainLogo.tsx"), "utf8").match(/const PIN =\s*"([^"]+)"/)?.[1];
  ok("the pin on the map is the pin in the logo", !!outline && !!logo && logo.startsWith(outline), `${outline?.slice(0, 30)} / ${logo?.slice(0, 30)}`);
  // The outline's two lowest corners are 53.6,441.95 and 36.35,427.95, joined
  // by a 12-unit round: the tip is on it.
  const tip = pinTip(304);
  ok("and its tip is the end of the tail", Math.abs(tip.x - 45) < 9 && Math.abs(tip.y - 442) < 2, JSON.stringify(tip));
  ok("the room above it is the whole pin, a tenth larger for the hover",
    Math.abs(pinHeadroom(SEARCH_PIN_PX) - 1.1 * pinTip(SEARCH_PIN_PX).y) < 1e-9 && pinHeadroom(SEARCH_PIN_PX) > SEARCH_PIN_PX * 1.4,
    pinHeadroom(SEARCH_PIN_PX));
  ok("and both maps ask the frame for it",
    /headroom: pinHeadroom\(PIN_PX\)/.test(readFileSync(join(ROOT, "src/components/SearchMap.tsx"), "utf8")) &&
    /headroom: pinHeadroom\(NEAR_PIN_PX\)/.test(readFileSync(join(ROOT, "src/components/PlaceMapFrame.tsx"), "utf8")));
}

console.log("\n── no pin stands on the frame's edge ──");
{
  /**
   * The sides and the foot were fractions of the spread — 15% and 2% — which
   * on a phone came to ~10px beside a 32px pin and ~4px under the lowest tip.
   * Measured on the live build, 7 October: /search «قهوة» at 390 drew a pin
   * half over the left border, and /pick's lowest tip sat on the frame line.
   * Stated in pixels, at every real width, over every category and the whole
   * catalogue, for both maps as they call the fit.
   */
  // The head stands to the right of its tip, so the side needs all of it.
  const sideWant = SIDE.search;
  const footWant = FOOT.search;
  const SETS = [places, ...CATS.map((c) => places.filter((p) => p.category === c))].filter((s) => s.length > 1);
  const measure = (f, set, w) => {
    const h = w / f.aspect;
    const xs = set.map((p) => project(f, p).x * w);
    const ys = set.map((p) => project(f, p).y * h);
    return { side: Math.min(Math.min(...xs), w - Math.max(...xs)), foot: h - Math.max(...ys) };
  };
  // Whether the map one step closer would have held them all, with their room.
  const closerHolds = (f, set, w) => {
    const h = w / f.aspect;
    const xs = set.map((p) => project(f, p).x * w), ys = set.map((p) => project(f, p).y * h);
    const span = (v) => 2 * (Math.max(...v) - Math.min(...v));
    return f.hx / 2 > M.MIN_HALF_SPAN &&
      span(xs) < w - 2 * Math.min(sideWant, 0.3 * w) - 1 &&
      span(ys) < h - Math.min(pinHeadroom(SEARCH_PIN_PX), 0.35 * h) - Math.min(footWant, 0.15 * h) - 1;
  };
  let worstSide = Infinity, worstFoot = Infinity, where = "", bareSide = Infinity, bareFoot = Infinity;
  const tooFar = [];
  for (const set of SETS) {
    for (const w of WIDTHS) {
      for (const tall of [false, true]) {
        const maxAspect = tall ? 1.0 : w < 420 ? 1.7 : 2.4;
        const minAspect = tall ? 0.7 : 1.2;
        const base = { minAspect, maxAspect, headroom: pinHeadroom(SEARCH_PIN_PX), frameW: w };
        const bare = fitFrame(set, base);
        const f = fitFrame(set, { ...base, side: sideWant, foot: footWant });
        const m = measure(f, set, w), b = measure(bare, set, w);
        if (m.side < worstSide) { worstSide = m.side; where = `${set.length} places @${w}px${tall ? " tall" : ""}`; }
        worstFoot = Math.min(worstFoot, m.foot);
        bareSide = Math.min(bareSide, b.side);
        bareFoot = Math.min(bareFoot, b.foot);
        if (closerHolds(f, set, w)) tooFar.push(`${set.length} places @${w}px${tall ? " tall" : ""}`);
      }
    }
  }
  ok(`every search frame keeps ${sideWant.toFixed(1)}px beside its outermost places (worst ${worstSide.toFixed(1)}px)`,
    worstSide >= sideWant - 0.5, `${worstSide.toFixed(1)}px at ${where}`);
  ok(`and ${footWant}px under the lowest coordinate (worst ${worstFoot.toFixed(1)}px)`, worstFoot >= footWant - 0.5, `${worstFoot.toFixed(1)}px`);
  ok(`without it a pin hangs over the edge (side ${bareSide.toFixed(1)}px, foot ${bareFoot.toFixed(1)}px)`,
    bareSide < sideWant - 5 && bareFoot < SEARCH_PIN_PX / 2);
  ok("and no view is a step wider than its pins and their room need", tooFar.length === 0, tooFar.slice(0, 5).join(", "));

  // The place page: the subject stays dead centre while its neighbours get the room.
  let pSide = Infinity, off = 0;
  const nearSide = SIDE.near;
  for (const p of places) {
    const near = places.filter((q) => q !== p)
      .map((q) => ({ q, d: metres(p, q) })).sort((a, b) => a.d - b.d).slice(0, 4).map((x) => x.q);
    for (const w of WIDTHS) {
      const f = fitFrameAround(p, near, {
        maxAspect: w < 420 ? 1.25 : 2.0, padding: 1.25, headroom: pinHeadroom(NEAR_PIN_PX),
        side: nearSide, foot: FOOT.near, frameW: w,
      });
      pSide = Math.min(pSide, measure(f, [p, ...near], w).side);
      const q = project(f, p);
      off = Math.max(off, Math.abs(q.x - 0.5), Math.abs(q.y - 0.5));
    }
  }
  ok(`the place page keeps ${nearSide.toFixed(1)}px beside its neighbours (worst ${pSide.toFixed(1)}px)`, pSide >= nearSide - 0.5, `${pSide.toFixed(1)}px`);
  ok("and its subject is still dead centre", off < 1e-9, `${off}`);

  const src = (f) => readFileSync(join(ROOT, f), "utf8");
  ok("both maps ask the fit for the side and foot room",
    /side: pinSide\(PIN_PX\) \+ PIN_EDGE_PX/.test(src("src/components/SearchMap.tsx")) &&
    /foot: PIN_PX \/ 2 \+ PIN_EDGE_PX/.test(src("src/components/SearchMap.tsx")) &&
    /side: pinSide\(NEAR_PIN_PX\) \+ PIN_EDGE_PX/.test(src("src/components/PlaceMapFrame.tsx")) &&
    /foot: NEAR_PIN_PX \/ 2 \+ PIN_EDGE_PX/.test(src("src/components/PlaceMapFrame.tsx")) &&
    PIN_EDGE_PX === 12);
}

console.log("\n── clicking the picker means what it says ──");
{
  // Nothing covered this, and it is the only map that WRITES data: a wrong
  // unproject here puts a business's pin in the wrong place permanently.
  const P = { lat: 29.3759, lng: 47.9774 };
  const f = fitFrame([P], { minAspect: 1.6, maxAspect: 1.6 });
  ok("a click at dead centre returns the centre", metres(P, unproject(f, 0.5, 0.5)) < 0.01,
    `${metres(P, unproject(f, 0.5, 0.5)).toFixed(4)}m`);

  let worst = 0;
  for (const frame of [f, zoomFrame(f, 0.5), zoomFrame(f, 2), centreFrame(f, { lat: 29.1, lng: 48.1 })])
    for (const x of [0, 0.13, 0.5, 0.87, 1])
      for (const y of [0, 0.13, 0.5, 0.87, 1]) {
        const back = project(frame, unproject(frame, x, y));
        worst = Math.max(worst, Math.abs(back.x - x), Math.abs(back.y - y));
      }
  ok("click → coordinate → pin round-trips through zoom and re-centre",
    worst < 1e-9, `worst ${worst.toExponential(2)} of the frame`);
}

console.log("\n── many pins: grouped where they would cover each other ──");
{
  const { clusterPoints, calloutSide, bubbleSize, CLUSTER_MERGE } = M;
  const two = clusterPoints([{ x: 100, y: 100, item: "a" }, { x: 110, y: 104, item: "b" }]);
  ok("two pins ten pixels apart are one bubble of two", two.length === 1 && two[0].members.length === 2, JSON.stringify(two));
  const far = clusterPoints([{ x: 100, y: 100, item: "a" }, { x: 220, y: 100, item: "b" }]);
  ok("two a hundred pixels apart stay two pins", far.length === 2, JSON.stringify(far));
  // A grid alone splits a pair that straddles a cell edge; the merge pass is
  // what makes «closer than a pin» hold wherever the edge falls.
  const edge = clusterPoints([{ x: 39, y: 10, item: "a" }, { x: 41, y: 10, item: "b" }]);
  ok("two pins either side of a grid line still merge", edge.length === 1, JSON.stringify(edge));
  const kept = clusterPoints([{ x: 100, y: 100, item: "a" }, { x: 104, y: 100, item: "b" }], (i) => i === "a");
  ok("the pin being pointed at is never swallowed by a bubble",
    kept.length === 2 && kept.some((g) => g.members.length === 1 && g.members[0] === "a"), JSON.stringify(kept));
  // Keeping a pin apart must not move it in the answer: the order IS the DOM
  // order, and a node React moves between mousedown and mouseup loses the
  // click. Three spread-out pins, the middle one pointed at.
  const row = [{ x: 0, y: 0, item: "a" }, { x: 200, y: 0, item: "b" }, { x: 400, y: 0, item: "c" }];
  const order = (gs) => gs.map((g) => g.members[0]).join("");
  ok("pointing at a pin does not move it in the drawing order",
    order(clusterPoints(row)) === "abc" && order(clusterPoints(row, (i) => i === "b")) === "abc",
    `${order(clusterPoints(row))} / ${order(clusterPoints(row, (i) => i === "b"))}`);

  // A surveyed pin's head stands above its point and to the right of it, an
  // approximate one's sits on it. The Gulf Road cafés and سوق الصفافير at 320:
  // 36.9px apart at the point, 12.1 at the head, and the cafés covered the souq.
  const LIFT = { x: SEARCH_PIN_PX / 2 - pinTip(SEARCH_PIN_PX).x, y: pinTip(SEARCH_PIN_PX).y - SEARCH_PIN_PX / 2 };
  const lift = (i) => (i === "surveyed" ? LIFT : { x: 0, y: 0 });
  const heads = [{ x: 100, y: 100, item: "surveyed" }, { x: 123.3, y: 71.4, item: "approx" }];
  ok("(the pair is 36.9px apart at the point and 12.1 at the head)",
    Math.abs(Math.hypot(23.3, 28.6) - 36.9) < 0.05 && Math.abs(Math.hypot(23.3 - LIFT.x, 100 - LIFT.y - 71.4) - 12.1) < 0.05,
    Math.hypot(23.3 - LIFT.x, 100 - LIFT.y - 71.4).toFixed(2));
  const byHead = clusterPoints(heads, undefined, lift);
  ok("two pins whose heads cover each other are one bubble, however far apart their points",
    byHead.length === 1 && byHead[0].members.length === 2, JSON.stringify(byHead));
  ok("…drawn where the two places are, not where the heads are",
    byHead.length === 1 && Math.abs(byHead[0].y - (100 + 71.4) / 2) < 1e-9, JSON.stringify(byHead));
  // The heads are an extra reason to merge, never a reason to split: grouped
  // by heads alone, a pin left the bubble its point had always been in and
  // landed half under /search's top result («مطعم» at 390, 15 October).
  const close = clusterPoints([{ x: 100, y: 100, item: "surveyed" }, { x: 100, y: 110, item: "approx" }], undefined, lift);
  ok("two points ten pixels apart stay one bubble whatever their heads do",
    close.length === 1 && close[0].members.length === 2, JSON.stringify(close));

  // Every place in the catalogue, on a phone-width frame of the whole country
  // — the all-places map. Measured unclustered: 42 of 52 centres covered.
  const W = 370;
  const f = fitFrame(places, { maxAspect: 1.7, headroom: pinHeadroom(SEARCH_PIN_PX), frameW: W });
  const H = W / f.aspect;
  const pts = places.map((pl) => {
    const q = project(f, pl);
    return { x: q.x * W, y: q.y * H, item: pl.slug };
  });
  const groups = clusterPoints(pts);
  const drawn = groups.flatMap((g) => g.members);
  ok("every place is drawn exactly once, alone or in a bubble",
    drawn.length === places.length && new Set(drawn).size === places.length, `${drawn.length} drawn of ${places.length}`);
  let closest = Infinity;
  for (let i = 0; i < groups.length; i++)
    for (let j = i + 1; j < groups.length; j++)
      closest = Math.min(closest, Math.hypot(groups[i].x - groups[j].x, groups[i].y - groups[j].y));
  ok(`and no two markers stand closer than a pin (${CLUSTER_MERGE}px)`, closest >= CLUSTER_MERGE,
    `closest pair ${closest.toFixed(1)}px, ${groups.length} markers`);

  /**
   * A bubble under a pin steps aside (23 December). The first result is kept
   * out of every bubble, so it is usually standing among them, and its head
   * leans over the ground beside its point: on «سوق» and «متحف» at 390 it hid the
   * number of the bubble next to it and took its taps. A pin's point is its
   * place and cannot move; a bubble is an average, and can.
   */
  const clear = (b, pin, up) => {
    const long = up.x * up.x + up.y * up.y;
    const t = long ? Math.min(1, Math.max(0, ((b.x - pin.x) * up.x - (b.y - pin.y) * up.y) / long)) : 1;
    // From the bubble's edge to the pin's: 3px round its point, 18 round its head.
    return Math.hypot(b.x - pin.x - t * up.x, b.y - pin.y + t * up.y) - bubbleSize(b.members.length) / 2 - (3 + 15 * t);
  };
  const mean = (pts, members) => {
    const own = pts.filter((q) => members.includes(q.item));
    return { x: own.reduce((n, q) => n + q.x, 0) / own.length, y: own.reduce((n, q) => n + q.y, 0) / own.length };
  };
  const crowd = [
    { x: 200, y: 200, item: "surveyed" },
    { x: 206, y: 172, item: "p" }, { x: 214, y: 168, item: "q" }, { x: 210, y: 176, item: "r" },
  ];
  const parted = clusterPoints(crowd, (i) => i === "surveyed", lift);
  const pin = parted.find((g) => g.members.length === 1), bubble = parted.find((g) => g.members.length === 3);
  const before = { ...mean(crowd, ["p", "q", "r"]), members: ["p", "q", "r"] };
  ok("(three places stand under the first result's head)", clear(before, crowd[0], LIFT) < -20, clear(before, crowd[0], LIFT).toFixed(1));
  ok("their bubble steps out from under the pin", !!pin && !!bubble && clear(bubble, pin, LIFT) > -0.6, JSON.stringify(parted));
  ok("and the pin has not moved", pin?.x === 200 && pin?.y === 200, JSON.stringify(pin));
  const open = [...crowd, { x: 60, y: 60, item: "s" }, { x: 70, y: 64, item: "t" }];
  const free = clusterPoints(open, (i) => i === "surveyed", lift).find((g) => g.members.includes("s"));
  ok("a bubble with no pin over it stays where its places are", free?.x === 65 && free?.y === 62, JSON.stringify(free));
  const corner = clusterPoints([
    { x: 34, y: 300, item: "surveyed" }, { x: 30, y: 296, item: "u" }, { x: 26, y: 300, item: "v" },
  ], (i) => i === "surveyed", lift, { w: 300, h: 320 }).find((g) => g.members.length === 2);
  ok("and one beside the frame's edge stays inside it", !!corner && corner.x >= 18 && corner.y <= 302, JSON.stringify(corner));

  // Every category and the whole catalogue, at every width, as /search draws
  // them: the first result apart, the frame's own size given.
  {
    let covered = 0, worst = Infinity, longest = 0, moved = 0, bubbles = 0, where = "";
    for (const w of WIDTHS) for (const tall of [false, true]) for (const set of [places, ...CATS.map((c) => places.filter((p) => p.category === c))]) {
      if (set.length < 2) continue;
      const fr = fitFrame(set, {
        minAspect: tall ? 0.7 : 1.2, maxAspect: tall ? 1.0 : w < 520 ? 1.25 : 2.4,
        headroom: pinHeadroom(SEARCH_PIN_PX), side: SIDE.search, foot: FOOT.search, frameW: w,
      });
      const h = w / fr.aspect;
      const at = set.map((p) => ({ x: project(fr, p).x * w, y: project(fr, p).y * h, item: p }));
      const up = (p) => (p.coordsUnverified ? { x: 0, y: 0 } : LIFT);
      const drawnAt = clusterPoints(at, (p) => p === set[0], up, { w, h });
      const pins = drawnAt.filter((g) => g.members.length === 1);
      for (const b of drawnAt.filter((g) => g.members.length > 1)) {
        bubbles++;
        const m = mean(at, b.members);
        const step = Math.hypot(b.x - m.x, b.y - m.y);
        if (step > 0.5) moved++;
        if (step > longest) { longest = step; where = `${b.members.length} of ${set.length} @${w}${tall ? " tall" : ""}`; }
        for (const q of pins) {
          const c = clear(b, q, up(q.members[0]));
          if (c < worst) worst = c;
          // The number is what must show: ten pixels round the bubble's middle.
          if (c < -(bubbleSize(b.members.length) / 2 - 10)) covered++;
        }
      }
    }
    ok(`no bubble's number is under a pin on any of these maps (${bubbles} bubbles, tightest ${worst.toFixed(1)}px)`, covered === 0, `${covered}`);
    ok(`and none goes far: ${moved} step aside, the longest ${longest.toFixed(0)}px (${where})`, moved > 0 && longest < 60, `${longest.toFixed(1)}px`);
  }

  ok("a callout near the left edge opens rightwards", calloutSide(30, 300, W).align === "start");
  ok("near the right edge, leftwards", calloutSide(W - 30, 300, W).align === "end");
  ok("in the middle, centred", calloutSide(W / 2, 300, W).align === "center");
  ok("near the top it opens below the pin, whatever the frame's height", calloutSide(W / 2, 90, W).below &&
    !calloutSide(W / 2, 200, W).below);
}

console.log(
  `\n${fails.length ? "✗" : "✓"} map-frame: ${pass} passed` +
    (fails.length ? `, ${fails.length} failed\n  ${fails.join("\n  ")}` : "")
);
process.exit(fails.length ? 1 : 0);
