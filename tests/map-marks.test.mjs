/**
 * Pins, dots and names: npm run test:map-marks
 *
 * The rule in src/lib/map-marks.ts, asked with no browser. It replaced the
 * number bubbles on 23 December («improve map»), and it has to keep what they
 * were for: every place on the map, none under another, and a finger that
 * always means something.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { makeCheck } from "./harness/check.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const tmp = mkdtempSync(join(tmpdir(), "marks-"));
const load = async (rel) => {
  const out = join(tmp, rel.replace(/\W+/g, "-") + ".mjs");
  execFileSync(join(ROOT, "node_modules/.bin/esbuild"), [join(ROOT, rel), "--bundle", "--format=esm", `--alias:@=${join(ROOT, "src")}`, `--outfile=${out}`, "--log-level=error"]);
  return import(pathToFileURL(out).href);
};
const M = await load("src/lib/map-marks.ts");
const { places } = await load("src/lib/places.ts");
const { fitFrame, project } = await load("src/lib/map-frame.ts");
const { distanceAr } = await load("src/lib/place-kit.ts");
rmSync(tmp, { recursive: true, force: true });
const { layMarks, markAt, headOf, nameBox, PIN_PX, PIN_GROWN, DOT_PX } = M;
const { ok, fails, counts } = makeCheck();

const NAME = { w: 60, h: 13 };
const far = [{ x: 60, y: 100, name: NAME }, { x: 200, y: 100, name: NAME }, { x: 340, y: 100, name: NAME }];

console.log("\n── who gets a pin ──");
{
  const m = layMarks(far);
  ok("three places with room are three pins, all named", m.every((x) => x.pin && x.name), JSON.stringify(m));
  const two = layMarks([{ x: 100, y: 100 }, { x: 112, y: 104 }]);
  ok("of two that would cover each other the first in the list is the pin, the second a dot", two[0].pin && !two[1].pin, JSON.stringify(two));
  const on = layMarks([{ x: 100, y: 100 }, { x: 112, y: 104 }], 1);
  ok("the one being pointed at goes before the first", !on[0].pin && on[1].pin, JSON.stringify(on));
  ok("and pointing at one that had room changes nobody else", JSON.stringify(layMarks(far, 1)) === JSON.stringify(m));
  // A surveyed pin's head stands up and to the right of its tip. A place there
  // is far enough from the tip and still under the head.
  const h = headOf({ x: 100, y: 100 });
  ok("(a head stands about 30px above its tip)", Math.abs(100 - h.y - 30.5) < 0.6 && h.x > 108, JSON.stringify(h));
  const under = layMarks([{ x: 100, y: 100 }, { x: h.x, y: h.y + 60 - 0.5 }]);
  ok("a pin whose head would stand on another's tip is a dot", under[0].pin && !under[1].pin, JSON.stringify(under));
  const round = layMarks([{ x: 100, y: 100, approx: true }, { x: 100, y: 128, approx: true }]);
  ok("round heads are measured from where they are drawn", round[0].pin && !round[1].pin, JSON.stringify(round));
  // The first in the list gives way too: its head would lie on the other's dot.
  const over = [{ x: 100, y: 100 }, { x: h.x + 6, y: h.y - 5 }];
  ok("a pin that would hide another place's dot is a dot itself", !layMarks(over)[0].pin && layMarks(over)[1].pin, JSON.stringify(layMarks(over)));
  const tail = [{ x: 100, y: 100 }, { x: 104, y: 89 }];
  ok("and its tail hides one as well as its head does", !layMarks(tail)[0].pin && layMarks(tail)[1].pin, JSON.stringify(layMarks(tail)));
  ok("only the one being pointed at stands where it is, whatever is under it", layMarks(over, 0)[0].pin);
  // Three where only one rule keeps the second a dot: the cases above also break
  // a plainer one, and passed with these taken out.
  const pair = layMarks([{ x: 100, y: 100, approx: true }, { x: 98, y: 100, approx: true }]);
  ok("two areas on one spot are two dots, not one head over the other's dot", !pair[0].pin && !pair[1].pin, JSON.stringify(pair));
  const foot = layMarks([{ x: 100, y: 100 }, { x: 118, y: 42 }], 0, PIN_GROWN);
  ok("a pin whose tip is under the head being pointed at is a dot", foot[0].pin && !foot[1].pin, JSON.stringify(foot));
  const said = layMarks([{ x: 100, y: 100, name: { w: 110, h: 13 } }, { x: 46, y: 140 }], 0, PIN_GROWN);
  ok("no head stands in the name being pointed at", said[0].name && !said[1].pin, JSON.stringify(said));
}

console.log("\n── who is named ──");
{
  const wide = { w: 100, h: 13 };
  const close = [{ x: 100, y: 100, name: wide }, { x: 170, y: 100, name: wide }];
  const m = layMarks(close);
  ok("two pins side by side with long names: the first is named, the second waits", m[0].name && m[1].pin && !m[1].name, JSON.stringify(m));
  const lone = layMarks([{ x: 100, y: 100, name: wide }, { x: 130, y: 112 }, { x: 128, y: 114 }]);
  ok("a name is not written over a dot: the dot is a place", lone[0].pin && !lone[0].name, JSON.stringify(lone));
  const edge = [{ x: 30, y: 100, name: wide }];
  ok("in a map that cannot be moved a name stays inside it", !layMarks(edge, -1, 1, { w: 300, h: 300 })[0].name);
  ok("in one that can, the edge is not one", layMarks(edge)[0].name);
  const on = layMarks([{ x: 100, y: 100, name: wide }, { x: 118, y: 124, name: NAME }], 0, PIN_GROWN);
  ok("nothing stands in the name being pointed at", on[0].name && !on[1].pin, JSON.stringify(on));
}

console.log("\n── what a finger means ──");
{
  const spots = [{ x: 100, y: 100, name: NAME }, { x: 200, y: 200 }, { x: 206, y: 206 }, { x: 212, y: 198 }, { x: 300, y: 100 }, { x: 304, y: 104 }];
  const marks = [{ pin: true, name: true }, ...Array(5).fill({ pin: false, name: false })];
  const at = (x, y) => markAt(spots, marks, x, y);
  const h = headOf(spots[0]);
  ok("on the head: that place", at(h.x, h.y)?.i === 0);
  ok("just past its edge: still that place", at(h.x + h.r + 5, h.y)?.i === 0);
  ok("on its tail", at((h.x + 100) / 2, (h.y + 100) / 2)?.i === 0);
  const b = nameBox(spots[0]);
  ok("on its name", at(b.x + 4, b.y + 6)?.i === 0);
  const one = at(303, 118);
  ok("near two dots: the nearer one, and it says there were two", one?.i === 5 && one.crowd.length === 2, JSON.stringify(one));
  ok("on three: a crowd", at(206, 201)?.crowd.length === 3, JSON.stringify(at(206, 201)));
  ok("on empty ground: nothing", at(400, 400) === null);
  // The third dot of a crowd, picked: its pin's head stands 30px over the finger.
  const picked = marks.map((m, i) => ({ ...m, pin: m.pin || i === 3 }));
  const again = markAt(spots, picked, 212, 199, 3);
  ok("on the place already picked: that place, and no crowd", again?.i === 3 && again.crowd.length === 0, JSON.stringify(again));
}

console.log("\n── a finger that stays where it is ──");
{
  // A dot turns into a pin once it is picked. The same finger on the same spot,
  // or a mouse resting there, has to go on meaning it. It meant a neighbour or
  // nothing at 250 of 473 second taps, and two places in turn under a mouse.
  const NEAR = [[0, 0], [7, 0], [-7, 0], [0, 7], [0, -7]];
  const named = (p, i, on) => ({ approx: !!p.coordsUnverified, name: i === on ? undefined : { w: Math.min(104, p.nameAr.length * 6), h: p.nameAr.length > 17 ? 26 : 13 } });
  const R = Math.PI / 180;
  let taps = 0;
  const lost = [];
  for (const z of [11, 12, 13]) {
    // The big map, in the pixels of its own zoom step.
    const at = places.map((p) => ({ x: ((p.lng + 180) / 360) * 256 * 2 ** z, y: ((1 - Math.log(Math.tan(p.lat * R) + 1 / Math.cos(p.lat * R)) / Math.PI) / 2) * 256 * 2 ** z }));
    const spots = places.map((p, i) => ({ ...at[i], ...named(p, i, -1) }));
    const first = layMarks(spots, 0, PIN_GROWN);
    for (let i = 1; i < spots.length; i++)
      for (const [dx, dy] of NEAR) {
        const [x, y] = [spots[i].x + dx, spots[i].y + dy];
        const hit = markAt(spots, first, x, y, 0, PIN_GROWN);
        if (hit?.i !== i || hit.crowd.length > 2) continue;
        taps++;
        const more = markAt(spots, layMarks(spots, i, PIN_GROWN), x, y, i, PIN_GROWN);
        if (more?.i !== i || more.crowd.length) lost.push(`${places[i].slug} z${z}`);
      }
  }
  ok(`a second tap means the place the first one picked (${taps} pairs)`, taps > 200 && lost.length === 0, `${lost.length}: ${[...new Set(lost)].slice(0, 6).join(", ")}`);

  // The map beside the list: what the mouse lights is laid out again at once.
  const w = 430;
  const f = fitFrame(places, { minAspect: 0.7, maxAspect: 1, frameW: w });
  const h = w / f.aspect;
  const lay = (on) => {
    const spots = places.map((p, i) => ({ x: project(f, p).x * w, y: project(f, p).y * h, ...named(p, i, on) }));
    return { spots, marks: layMarks(spots, on, 1, { w, h }) };
  };
  const lights = (x, y, on) => { const l = lay(on); return markAt(l.spots, l.marks, x, y, on); };
  let rests = 0;
  const hops = [];
  lay(-1).spots.forEach((s, i) => {
    for (const [dx, dy] of NEAR) {
      const one = lights(s.x + dx, s.y + dy, -1);
      if (!one) continue;
      rests++;
      const two = lights(s.x + dx, s.y + dy, one.i);
      if (two?.i !== one.i || two.crowd.length) hops.push(places[i].slug);
    }
  });
  ok(`and a mouse that rests lights one place and keeps it (${rests} spots)`, rests > 200 && hops.length === 0, `${hops.length}: ${[...new Set(hops)].slice(0, 6).join(", ")}`);
}

console.log("\n── the whole catalogue, on a phone ──");
for (const [w, step] of [[370, 1], [370, 4], [1000, 2]]) {
  // The country, and the same frame brought closer: a pan or a zoom changes
  // the points, never the rule.
  const f = fitFrame(places, { maxAspect: 1.2, frameW: w });
  const spots = places.map((p) => {
    const q = project(f, p);
    return { x: q.x * w * step, y: (q.y * w * step) / f.aspect, approx: !!p.coordsUnverified, name: { w: Math.min(104, p.nameAr.length * 6), h: p.nameAr.length > 17 ? 26 : 13 } };
  });
  const marks = layMarks(spots);
  const at = `${w}px ×${step}`;
  const heads = spots.map((s, i) => ({ i, ...headOf(s) })).filter((h) => marks[h.i].pin);
  let least = Infinity;
  heads.forEach((a, i) => heads.slice(i + 1).forEach((b) => (least = Math.min(least, Math.hypot(a.x - b.x, a.y - b.y)))));
  ok(`${at}: no two heads touch (${heads.length} pins, ${spots.length - heads.length} dots)`, least >= PIN_PX, `${least.toFixed(1)}px`);
  const under = spots.map((s, i) => i).filter((i) => !marks[i].pin && heads.some((h) => Math.hypot(h.x - spots[i].x, h.y - spots[i].y) < h.r + DOT_PX / 2));
  ok(`${at}: no dot is under a pin`, under.length === 0, under.map((i) => places[i].slug).join(" "));
  const tips = heads.filter((a) => heads.some((b) => b.i !== a.i && Math.hypot(b.x - spots[a.i].x, b.y - spots[a.i].y) < b.r));
  ok(`${at}: no pin's tip is under another's head`, tips.length === 0, tips.map((t) => places[t.i].slug).join(" "));
  const names = spots.map((s, i) => ({ i, ...nameBox(s) })).filter((b) => marks[b.i].name);
  const bad = names.filter((n) => names.some((o) => o.i > n.i && n.x < o.x + o.w && o.x < n.x + n.w && n.y < o.y + o.h && o.y < n.y + n.h));
  ok(`${at}: no two names meet (${names.length} named)`, names.length > 2 && bad.length === 0, bad.map((b) => places[b.i].slug).join(" "));
  const mute = spots.map((s, i) => i).filter((i) => !marks[i].pin && markAt(spots, marks, spots[i].x, spots[i].y) === null);
  ok(`${at}: a finger on any dot means some place`, mute.length === 0, mute.join(" "));
  const moved = layMarks(spots.map((s) => ({ ...s, x: s.x + 137.5, y: s.y - 61 })));
  ok(`${at}: moving the map changes nothing`, JSON.stringify(moved) === JSON.stringify(marks));
}
ok("a dot is small enough to be a dot and big enough to see", DOT_PX >= 8 && DOT_PX <= 14);

console.log("\n── how far, on a card, from where the visitor stands ──");
{
  // Until «موقعي» it only measured one place from another, and no two are that
  // close: at the door of one it said «٠ متر», and «١٠٠٠ متر» just under a
  // kilometre.
  const says = (km, rough) => distanceAr(km, rough);
  ok("at the door: a hundred metres, not none", says(0) === "١٠٠ متر" && says(0.04) === "١٠٠ متر", `${says(0)}, ${says(0.04)}`);
  ok("in hundreds, up to nine", says(0.26) === "٣٠٠ متر" && says(0.949) === "٩٠٠ متر", `${says(0.26)}, ${says(0.949)}`);
  ok("and then a kilometre", says(0.95) === "١ كم" && says(1.24) === "١٫٢ كم", `${says(0.95)}, ${says(1.24)}`);
  ok("about an area: «قريب جداً», then halves, and no «٫٠»", says(0.97, true) === "قريب جداً" && says(2.05, true) === "٢ كم تقريباً" && says(2.4, true) === "٢٫٥ كم تقريباً", `${says(0.97, true)}, ${says(2.05, true)}, ${says(2.4, true)}`);
}

console.log(`\n${counts.pass} passed, ${fails.length} failed`);
if (fails.length) { console.log("FAILED: " + fails.join(" | ")); process.exit(1); }
