#!/usr/bin/env node
/**
 * lib/salem-tools.ts in isolation, no browser, no socket, no React:
 *   node tests/salem-tools.test.mjs
 *
 * The pure half of شوق's `show_places`/`open_place` for /salem — see the
 * file's own header for why this split exists. Fixture places stand in for
 * `usePlaces()`'s live rows and a minimal hit list stands in for `search()`'s
 * real return, the same narrow shape `SalemSearchHit` names.
 *
 * And the other pure part of an answer: which piece of Kuwait the map strip under
 * it shows (app/salem/strip-frame.ts), over the real guide. That a place is drawn
 * where that says is tests/salem.test.mjs's.
 */
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
import { makeCheck } from './harness/check.mjs';
const { ok, fails, counts } = makeCheck();

const tmp = mkdtempSync(join(tmpdir(), "wain-salem-tools-"));
const entry = join(tmp, "entry.ts");
writeFileSync(
  entry,
  `export * from ${JSON.stringify(join(ROOT, "src/lib/salem-tools.ts"))};\n` +
    `export { answerOrder } from ${JSON.stringify(join(ROOT, "src/lib/answer-order.ts"))};\n` +
    `export { buildIndex, search } from ${JSON.stringify(join(ROOT, "src/lib/search.ts"))};\n` +
    `export { places as GUIDE } from ${JSON.stringify(join(ROOT, "src/lib/places.ts"))};\n` +
    `export * as F from ${JSON.stringify(join(ROOT, "src/app/salem/strip-frame.ts"))};\n` +
    `export { project } from ${JSON.stringify(join(ROOT, "src/lib/map-frame.ts"))};\n`
);
const bundle = join(tmp, "entry.mjs");
execSync(
  `npx -y esbuild ${JSON.stringify(entry)} --bundle --format=esm ` +
    `--alias:@=${JSON.stringify(join(ROOT, "src"))} --outfile=${JSON.stringify(bundle)} --log-level=error`,
  { cwd: ROOT, stdio: "pipe" }
);
const { formatShowPlaces, formatOpenPlace, answerOrder, buildIndex, search, GUIDE, F, project } = await import(pathToFileURL(bundle).href);
rmSync(tmp, { recursive: true, force: true });

const places = [
  { slug: "kuwait-towers", nameAr: "أبراج الكويت", category: "landmarks", areaAr: "الخليج العربي", taglineAr: "رمز الكويت الشهير" },
  { slug: "souq-al-mubarakiya", nameAr: "سوق المباركية", category: "shopping", areaAr: "مدينة الكويت", taglineAr: "سوق تراثي بقلب العاصمة" },
];
const hit = (slug, title, score = 1) => ({ doc: { kind: "place", id: `place:${slug}`, title }, score });

console.log("\n── formatShowPlaces: no matches ──");
{
  const r = formatShowPlaces("شي ما موجود", [], places);
  ok("no slugs", r.slugs.length === 0);
  ok("still names the query", r.spoken.includes("شي ما موجود"));
  ok("tells him not to go quiet, in his grammar", r.spoken.includes("لا تسكت") && !r.spoken.includes("تسكتين"), r.spoken);
}

console.log("\n── formatShowPlaces: one match ──");
{
  const r = formatShowPlaces("أبراج", [hit("kuwait-towers", "أبراج الكويت")], places);
  ok("one slug, matching the place", r.slugs.length === 1 && r.slugs[0] === "kuwait-towers");
  // The count agrees with its noun, the way the call says it (countAr with
  // MATCHING_PLACES) — and is never a raw digit in front of a phrase that
  // already carries one, which doubled it once.
  ok("one match reads «مكان واحد مطابق»", r.spoken.includes("مكان واحد مطابق") && !r.spoken.includes("أماكن مطابقة"), r.spoken);
  ok("with no Latin digit anywhere", !/[0-9]/.test(r.spoken), r.spoken);
}

console.log("\n── formatShowPlaces: two matches ──");
{
  const hits = [hit("kuwait-towers", "أبراج الكويت"), hit("souq-al-mubarakiya", "سوق المباركية")];
  const r = formatShowPlaces("الكويت", hits, places);
  ok("both slugs present, in match order", r.slugs.length === 2 && r.slugs[0] === "kuwait-towers" && r.slugs[1] === "souq-al-mubarakiya");
  // This pinned «أماكن مطابقة» for two, which is the wrong form: Arabic has
  // a dual, and the call already said «مكانين».
  ok("two matches take the dual, «مكانين مطابقين»", r.spoken.includes("مكانين مطابقين") && !r.spoken.includes("أماكن"), r.spoken);
  ok("and say both are on screen", r.spoken.includes("الحين قدام الزائر") && !r.spoken.includes(" منها"), r.spoken);
}

console.log("\n── formatShowPlaces: non-place hits do not become slugs ──");
{
  // search() can return "action" docs (e.g. "كلّم شوق") alongside places —
  // formatShowPlaces filters to `kind === "place"` first, so a result made
  // only of non-place hits reads exactly like no match at all, correctly:
  // there is nothing here for a card to link to.
  const r = formatShowPlaces("q", [{ doc: { kind: "action", id: "action:call", title: "كلّم شوق" }, score: 1 }], places);
  ok("an action hit does not become a slug", r.slugs.length === 0);
  ok("reads as no match, since nothing place-shaped was found", r.spoken.includes("ما لقيت ولا مكان"), r.spoken);
}

console.log("\n── formatShowPlaces: a hit not in the live rows is dropped ──");
{
  // A place approved since the last deploy is in `hits` (the index was built
  // from the live rows) but a stale one could not be — the defensive half of
  // the same "live rows, not the snapshot" rule WainAiCall.tsx documents.
  const r = formatShowPlaces("q", [hit("kuwait-towers", "أبراج الكويت"), hit("ghost-place", "شبح")], places);
  ok("only the real place's slug survives", r.slugs.length === 1 && r.slugs[0] === "kuwait-towers", JSON.stringify(r.slugs));
}

console.log("\n── formatShowPlaces: caps at 8 slugs ──");
{
  const many = Array.from({ length: 12 }, (_, i) => ({
    slug: `p${i}`, nameAr: `مكان ${i}`, category: "landmarks", areaAr: "", taglineAr: "",
  }));
  const hits = many.map((p) => hit(p.slug, p.nameAr));
  const r = formatShowPlaces("q", hits, many);
  ok("at most 8 slugs", r.slugs.length === 8, String(r.slugs.length));
  // She was told «12 أماكن مطابقة … الحين قدام الزائر» over eight cards.
  ok("twelve found reads «١٢ مكان مطابق», agreeing", r.spoken.includes("١٢ مكان مطابق"), r.spoken);
  ok("and says only the first eight are on screen", r.spoken.includes("أول ٨ أماكن منها"), r.spoken);
}

console.log("\n── the order is the answer's, and the chat keeps it ──");
{
  /* The figures are secondhand Google ratings (lib/place-reviews.ts): the zoo
     3.9 from 5,876 reviews, the science centre 4.4 from 5,186. They may decide
     between matches the search found equally good, and nothing else — so each
     case below is one of the things they must NOT do, beside the one they do.

     They are applied by `answerOrder` since 3 October, for /search and this
     chat alike; formatShowPlaces used to apply them itself, which /search did
     not, so the same question named different places. These cases moved with
     the rule: the hits go through answerOrder, then formatShowPlaces. */
  const base = { setting: "indoor", priceLevel: 1, tagsAr: [], bestTimeAr: "" };
  const fam = [
    { ...base, slug: "kuwait-zoo", nameAr: "حديقة حيوان الكويت", category: "family", areaAr: "العمرية", taglineAr: "" },
    { ...base, slug: "kuwait-science-centre", nameAr: "المركز العلمي", category: "family", areaAr: "السالمية", taglineAr: "" },
    { ...base, slug: "the-avenues", nameAr: "الأفنيوز", category: "shopping", areaAr: "الري", taglineAr: "" },
    { ...base, slug: "jacc", nameAr: "مركز جابر الأحمد الثقافي", category: "culture", areaAr: "", taglineAr: "" },
    { ...base, slug: "kuwait-towers", nameAr: "أبراج الكويت", category: "landmarks", areaAr: "", taglineAr: "" },
    { ...base, slug: "souq-al-mubarakiya", nameAr: "سوق المباركية", category: "shopping", areaAr: "", taglineAr: "" },
  ];
  const JAN = { month: 0, hour: 14 };
  // answerOrder reads the index for the words it could not place (missedWords),
  // so it needs a whole index, not a stub with only `docs`: that stub crashed
  // here with «reading 'has'» once missedWords started reading postings. An
  // empty index built the way search builds one — these places are the test's
  // own, and none of them is in the catalogue the index would hold.
  const noDocs = buildIndex([]);
  const show = (q, hits) => formatShowPlaces(q, answerOrder(q, hits, noDocs, fam, JAN).hits, fam);

  const given = formatShowPlaces("عيال", [hit("kuwait-zoo", "حديقة حيوان الكويت", 1), hit("kuwait-science-centre", "المركز العلمي", 0.95)], fam);
  ok("formatShowPlaces keeps the order it is handed — it no longer re-orders on its own",
    given.slugs[0] === "kuwait-zoo", JSON.stringify(given.slugs));

  const near = show("عيال", [hit("kuwait-zoo", "حديقة حيوان الكويت", 1), hit("kuwait-science-centre", "المركز العلمي", 0.95)]);
  ok("between two near-equal matches, the clearly better reviewed comes first",
    near.slugs[0] === "kuwait-science-centre", JSON.stringify(near.slugs));
  ok("and it is the first she is told to name",
    near.spoken.indexOf("المركز العلمي") > -1 && near.spoken.indexOf("المركز العلمي") < near.spoken.indexOf("حديقة حيوان الكويت"), near.spoken);
  ok("no rating, no count and no «Google» in what she is told",
    !/[0-9٠-٩][.٫][0-9٠-٩]|قوقل|جوجل|google|تقييم|مراجع/i.test(near.spoken), near.spoken);

  const far = show("عيال", [hit("kuwait-zoo", "حديقة حيوان الكويت", 1), hit("kuwait-science-centre", "المركز العلمي", 0.6)]);
  ok("a clearly stronger match is never passed, however it is reviewed", far.slugs[0] === "kuwait-zoo", JSON.stringify(far.slugs));

  // The Avenues has no figure: it was not found, which says nothing about it.
  // The JACC is 4.7 from 4,550 — far enough above average that, were «no
  // figure» scored as average, it would pass; so this case can tell the two
  // rules apart, where the science centre (4.4, exactly average) could not.
  const unknown = show("مكيف", [hit("the-avenues", "الأفنيوز", 1), hit("jacc", "مركز جابر الأحمد الثقافي", 0.99)]);
  ok("a place with no figure is not passed on a guess", unknown.slugs[0] === "the-avenues", JSON.stringify(unknown.slugs));

  // 4.5 from 18,656 against 4.4 from 26,500: under a tenth of a star apart.
  const noise = show("الكويت", [hit("souq-al-mubarakiya", "سوق المباركية", 1), hit("kuwait-towers", "أبراج الكويت", 0.99)]);
  ok("a difference under a tenth of a star changes nothing", noise.slugs[0] === "souq-al-mubarakiya", JSON.stringify(noise.slugs));
}

console.log("\n── formatOpenPlace: bad slug shape ──");
{
  const r = formatOpenPlace("../etc/passwd", places);
  ok("refused, not looked up", r.slug === null);
  ok("says nothing changed", r.spoken.includes("ما تغيّر شي"));
}

console.log("\n── formatOpenPlace: unknown slug ──");
{
  const r = formatOpenPlace("not-a-real-place", places);
  ok("no slug returned", r.slug === null);
  ok("names the slug that failed", r.spoken.includes("not-a-real-place"));
}

console.log("\n── formatOpenPlace: real slug ──");
{
  const r = formatOpenPlace("kuwait-towers", places);
  ok("slug returned as-is", r.slug === "kuwait-towers");
  ok("names the place in the spoken result", r.spoken.includes("أبراج الكويت"));
  ok("tells him not to go quiet, in his grammar", r.spoken.includes("لا تسكت") && !r.spoken.includes("تسكتين"), r.spoken);
}

console.log("\n── the map strip under an answer ──");
{
  // A name's size is the browser's to say. These are no smaller than any it says:
  // 101px the widest, 65 in the middle, two lines on five of the 52.
  const spot = (p, named) => ({
    x: 0, y: 0, approx: !!p.coordsUnverified,
    name: named ? { w: Math.min(106, 7 * p.nameAr.length), h: p.nameAr.length > 15 ? 26 : 13 } : undefined,
  });
  const strip = (w, h) => ({ w, h, reach: (p, named) => F.reachOf(spot(p, named)), corner: { w: 124, h: 52 } });
  // A phone, a small one, a computer's column, and a phone on its side.
  const STRIPS = [[356, 134], [286, 134], [670, 134], [810, 110]];
  const at = (f, p, s) => { const q = project(f, p); return { x: q.x * s.w, y: q.y * s.h }; };
  const stands = (f, p, s, named) => { const { x, y } = at(f, p, s); return F.stands(p, x, y, s, named); };

  // What the chat answers to everyday questions, morning and evening, winter and summer.
  const index = buildIndex(GUIDE);
  const answers = new Map();
  for (const month of [1, 7]) for (const hour of [11, 20])
    for (const q of "قهوة|مطعم|بحر|عشا|غدا|مول|سوق|متحف|حديقة|طلعة مع العيال|شي رخيص|سهرة|قهوة هادية|عشا على البحر|ريوق|تراث|السالمية|مدينة الكويت|مكيف|مشي على البحر|معالم|شاطئ|جزيرة|هادي".split("|")) {
      const { hits } = answerOrder(q, search(q, index, { limit: 40 }), index, GUIDE, { month, hour });
      const { slugs } = formatShowPlaces(q, hits, GUIDE);
      if (slugs.length) answers.set(slugs.join(), { q, of: slugs.map((x) => GUIDE.find((p) => p.slug === x)) });
    }
  ok("control: a good many different answers", answers.size >= 40, String(answers.size));

  for (const [w, h] of STRIPS) {
    const s = strip(w, h);
    const lost = [], off = [], wide = [];
    const blind = new Map(); // by question: the same answer at four hours is one of them
    let on = 0, all = 0;
    for (const { q, of } of answers.values()) {
      const f = F.stripFrame(of, s);
      if (!stands(f, of[0], s, true)) lost.push(q);
      const seen = of.filter((p) => stands(f, p, s, false)).length;
      on += seen; all += of.length;
      if (seen * 2 <= of.length && of.length > 1) blind.set(q, `${q} ${seen}/${of.length}`);
      // Below step 8 it is the whole Gulf, with Kuwait the size of a pin.
      if (f.zoom < 8) wide.push(`${q} ${f.zoom}`);
      // The embed draws whole steps only: a view between two is a pin off its place.
      if (Math.abs(w / 2 / f.hx - (256 * 2 ** f.zoom) / (2 * Math.PI)) > 0.01 || !Number.isInteger(f.zoom)) off.push(q);
    }
    ok(`${w}×${h}: the place he names stands on it in every answer, its name whole, clear of the button`, lost.length === 0, lost.join("، "));
    // Nine in ten on a strip of 134, and what 110 has room for on a phone's side:
    // there a first place far south of the rest («مول» in الفحيحيل) has it alone.
    ok(`${w}×${h}: …with most of the answer's other places`, on / all > (h > 120 ? 0.85 : 0.8) && blind.size <= 2, `${on} of ${all}; ${[...blind.values()].join("، ")}`);
    ok(`${w}×${h}: no answer is a view of the whole Gulf`, wide.length === 0, wide.join("، "));
    ok(`${w}×${h}: every view is one of the map's own zoom steps`, off.length === 0, off.join("، "));
    const lone = GUIDE.filter((p) => { const f = F.stripFrame([p], s); return f.zoom !== F.STREETS || !stands(f, p, s, true); });
    ok(`${w}×${h}: each of the ${GUIDE.length} places alone, on its own streets`, lone.length === 0, lone.map((p) => p.slug).join(" "));
  }

  // Three dots under a finger (22px, map-marks) bring the strip closer to them,
  // round the one it was nearest. Fitted to all of them, a crowd spread from north
  // to south had no room to come closer, and the press only slid the map.
  const s = strip(356, 134);
  const same = [], gone = [];
  let crowds = 0;
  for (const { q, of } of answers.values()) {
    const f = F.stripFrame(of, s);
    const xy = of.map((p) => at(f, p, s));
    of.forEach((p, i) => {
      const crowd = [p, ...of.filter((x, j) => x !== p && Math.hypot(xy[i].x - xy[j].x, xy[i].y - xy[j].y) <= 22)];
      if (crowd.length < 3) return;
      crowds++;
      const closer = F.stripFrame(crowd, s, F.DOORS, [f.zoom + 2, f.zoom + 1]);
      const name = `${q}: ${crowd.map((x) => x.slug).join(" ")}`;
      if (closer.zoom <= f.zoom) same.push(name);
      if (!stands(closer, p, s, true) || crowd.filter((x) => stands(closer, x, s, false)).length * 2 <= crowd.length) gone.push(name);
    });
  }
  ok("dots pressed together: the strip is always a step closer", crowds > 20 && same.length === 0, `${crowds} crowds; ${same.slice(0, 3).join(" | ")}`);
  ok("…on the one under the finger, with most of the others", crowds > 20 && gone.length === 0, `${gone.length} of ${crowds}; ${gone.slice(0, 3).join(" | ")}`);
}

console.log(fails.length ? `\n${fails.length} failed` : "\nكل شي تمام");
console.log(`${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
