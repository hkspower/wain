#!/usr/bin/env node
/**
 * lib/salem-suggest.ts against the real catalogue and search:
 *   node tests/salem-suggest.test.mjs
 *
 * Every suggestion سالم offers is checked by `finds`, so `finds` is held to an
 * independent copy of the chat's own answer path (harness/answer-path.mjs).
 * Then the named bad cases from the 9 December prototype, the buttons that
 * must change the list, and the starters for each hour.
 */
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { makeCheck } from "./harness/check.mjs";
import { answerPath } from "./harness/answer-path.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const { ok, fails, counts } = makeCheck();

const tmp = mkdtempSync(join(tmpdir(), "wain-salem-suggest-"));
const entry = join(tmp, "entry.ts");
const at = (f) => JSON.stringify(join(ROOT, "src/lib", f));
writeFileSync(
  entry,
  `export * from ${at("salem-suggest.ts")};\n` +
    `export { readFollowUp, areaIndex, nextPlaces, withinAnswer, onScreenIndex, fitFirst } from ${at("salem-followup.ts")};\n` +
    `export { places } from ${at("places.ts")};\n` +
    `export { buildIndex, search } from ${at("search.ts")};\n` +
    `export { answerOrder, answerFactor, readAsks } from ${at("answer-order.ts")};\n` +
    `export { formatShowPlaces } from ${at("salem-tools.ts")};\n`
);
const bundle = join(tmp, "entry.mjs");
execSync(
  `npx -y esbuild ${JSON.stringify(entry)} --bundle --format=esm ` +
    `--alias:@=${JSON.stringify(join(ROOT, "src"))} --outfile=${JSON.stringify(bundle)} --log-level=error`,
  { cwd: ROOT, stdio: "pipe" }
);
const m = await import(pathToFileURL(bundle).href);
rmSync(tmp, { recursive: true, force: true });

const g = m.guide(m.places);
const index = g.index;
const WINTER_EVENING = { month: 0, hour: 19 };
const JULY_EVENING = { month: 6, hour: 19 };
const SUMMER_NOON = { month: 6, hour: 13 };
const CLOCKS = [WINTER_EVENING, JULY_EVENING, SUMMER_NOON];
const ctxOf = (q, clock) => {
  const shown = answerPath(m, index, q, null, clock);
  const { hits } = m.answerOrder(q, m.search(q, index, { limit: 40 }), index, m.places, clock);
  const ranked = hits.filter((h) => h.doc.kind === "place").map((h) => h.doc.id.replace(/^place:/, ""));
  return { query: q, ranked, seen: shown, shown };
};

/* ---------- finds mirrors the chat ---------- */
const MESSAGES = [
  "قهوة", "قهوة هادية", "بحر", "مطعم", "عشا على البحر", "مول", "متحف", "حديقة", "سوق", "طلعة مع العيال", "شي رخيص",
  "سمك", "برجر", "شاي", "كرك", "هلا، أبي مطعم على البحر", "الأفنيوز", "سوق المباركية", "kahwa", "ba7ar", "بوظة", "سمج",
  "أرخص", "غيره", "داخلي", "برا", "للعيال", "على البحر", "بالسالمية", "الثاني", "وين بالضبط؟", "شكراً", "هلا", "مو هذي",
  "كم مكان فيه؟", "عشا", "غدا", "ريوق", "سهرة", "مول مكيّف", "مشي على البحر", "بحر عقب المغرب", "ثقافة", "تراث",
];
let mismatches = 0;
let compared = 0;
for (const clock of CLOCKS)
  for (const prior of [null, "قهوة", "بحر"]) {
    const ctx = prior ? ctxOf(prior, clock) : null;
    for (const q of MESSAGES) {
      compared++;
      const a = m.finds(q, ctx, g, clock).join();
      const b = answerPath(m, index, q, ctx, clock).join();
      if (a !== b) {
        mismatches++;
        if (mismatches <= 5) console.log(`   mismatch «${q}» after ${prior ?? "nothing"}: ${a} ≠ ${b}`);
      }
    }
  }
ok(`finds() shows what the chat shows (${compared} message × context × clock)`, mismatches === 0, `${mismatches} differ`);

/* ---------- T3 ---------- */
ok("askedFor drops greeting and filler", m.askedFor("هلا، أبي مطعم على البحر") === "مطعم على البحر", m.askedFor("هلا، أبي مطعم على البحر"));
ok("a narrowing reads as the question plus the word", m.workingLine(m.readFollowUp("أرخص", ctxOf("قهوة", WINTER_EVENING), null, g.areas)) === "يدوّر عن «قهوة أرخص»…");
ok("«غيره» reads «يدوّر عن غيرها…»", m.workingLine({ kind: "more" }) === "يدوّر عن غيرها…");
ok("a pick has no working line", m.workingLine({ kind: "pick", slug: "x" }) === "");

/* ---------- S1 ---------- */
const labels = (d, ctx = null, clock = WINTER_EVENING) => m.suggest(d, ctx, g, clock).map((s) => s.label);
ok("«قه» offers «قهوة»", labels("قه").includes("قهوة"), labels("قه").join("، "));
ok("«kahwa» offers «قهوة»", labels("kahwa").includes("قهوة"), labels("kahwa").join("، "));
ok("«ave» offers the Avenues", labels("ave").some((l) => /أفنيوز/.test(l)), labels("ave").join("، "));
ok("«ma» offers nothing", labels("ma").length === 0, labels("ma").join("، "));
for (const lone of ["أبي", "وين", "شي"]) ok(`«${lone}» alone offers nothing`, labels(lone).length === 0, labels(lone).join("، "));
for (const clock of [WINTER_EVENING, JULY_EVENING]) {
  const tag = clock.month ? "July" : "January";
  const s = labels("سوق السم", null, clock);
  ok(`«سوق السم» never offers «سوق سمك» (${tag})`, !s.includes("سوق سمك") && s.every((l) => l === "سوق السمك"), s.join("، "));
  ok(`«بح» does not offer مدينة صباح الأحمد البحرية (${tag})`, !labels("بح", null, clock).some((l) => /صباح الأحمد/.test(l)), labels("بح", null, clock).join("، "));
  ok(`«متحف وط» does not offer سوق الوطية (${tag})`, !labels("متحف وط", null, clock).some((l) => /الوطية/.test(l)), labels("متحف وط", null, clock).join("، "));
}
ok("after «قهوة», «ار» offers «أرخص»", labels("ار", ctxOf("قهوة", WINTER_EVENING)).includes("أرخص"), labels("ار", ctxOf("قهوة", WINTER_EVENING)).join("، "));
// A chip never drops the visitor's other words: «مطعم السمك» offered «سمك»
// and tapping it sent «سمك» alone, losing «مطعم» (review, 9 December).
for (const d of ["مطعم السمك", "مطعم السم", "ابي اكل السمك"]) {
  const lost = m.suggest(d, null, g, WINTER_EVENING).filter((s) => d.split(/\s+/).some((w) => w.length > 2 && !["ابي", "اكل"].includes(w) && !s.send.includes(w.replace(/^ال/, "")) ));
  ok(`«${d}»: every chip keeps the draft's other words`, lost.length === 0, lost.map((s) => s.send).join("، "));
}
// Every chip answers, and a place chip leads with its place.
let unrelated = 0, drafts = 0, hit = 0;
for (const p of m.places)
  for (let k = 2; k <= Math.min(6, p.nameAr.length); k++) {
    const d = p.nameAr.slice(0, k);
    if (d.trim().length < 2) continue;
    drafts++;
    const out = m.suggest(d, null, g, WINTER_EVENING);
    if (out.some((s) => s.label === p.nameAr)) hit++;
    for (const s of out) if (!m.finds(s.send, null, g, WINTER_EVENING).length) unrelated++;
  }
ok(`every chip offered for ${drafts} name prefixes answers`, unrelated === 0, `${unrelated} answer nothing`);
ok(`name prefixes offer their place among three at least a third of the time (${hit}/${drafts})`, hit / drafts >= 1 / 3);

// A name is offered only when it holds every earlier word of the draft:
// «متحف أب» offered «أبراج الكويت», a tower for a museum (code review,
// 9 December: this rule could be deleted with the suite green).
const NAMES = new Set(m.places.flatMap((p) => [p.nameAr, p.areaAr]));
let strangers = 0, twoWord = 0;
const strangerAt = [];
for (const head of ["متحف", "سوق", "مطعم", "مول"])
  for (const p of m.places) {
    const first = p.nameAr.split(/\s+/)[0];
    if (first === head) continue;
    for (const k of [2, 3]) {
      const d = `${head} ${first.slice(0, k)}`;
      twoWord++;
      for (const s of m.suggest(d, null, g, WINTER_EVENING))
        if (NAMES.has(s.label) && !s.label.includes(head)) {
          strangers++;
          if (strangerAt.length < 4) strangerAt.push(`${d} → ${s.label}`);
        }
    }
  }
ok(`a name chip holds the draft's earlier word (${twoWord} two-word drafts)`, strangers === 0, `${strangers}: ${strangerAt.join("، ")}`);
// A place chip must lead with its own place. Today's catalogue never breaks
// this (a full name finds its place first), so the rule is shown on a guide
// whose entry for one name points at another place.
{
  const own = m.places.find((p) => labels(p.nameAr.slice(0, 4)).includes(p.nameAr));
  const other = m.places.find((p) => p.slug !== own.slug);
  const crossed = { ...g, lex: { ...g.lex, entries: g.lex.entries.map((e) => (e.slug === own.slug ? { ...e, slug: other.slug } : e)) } };
  const out = m.suggest(own.nameAr.slice(0, 4), null, crossed, WINTER_EVENING).map((s) => s.label);
  ok("a place chip whose name does not lead with its own place is not offered", !!own && !out.includes(own.nameAr), out.join("، "));
}

/* ---------- S2 ---------- */
const mm = m.meant("سمج", null, g, WINTER_EVENING);
ok("«سمج» means «سمك»", mm?.word === "سمك", JSON.stringify(mm));
// A word the chat itself finds nothing for (the reader answers «سمج» since
// the understanding fixes, so the chat never asks about it).
const real = m.meant("ترات", null, g, WINTER_EVENING);
ok("«ترات» finds nothing and means «تراث»", m.finds("ترات", null, g, WINTER_EVENING).length === 0 && real?.fixed === "تراث", JSON.stringify(real));
const glued = m.meant("وينالمباركية", null, g, WINTER_EVENING);
ok("a glued «وينالمباركية» is split, with the catalogue's ة", !!glued && glued.word.endsWith("ة"), JSON.stringify(glued));
ok("«بوظة» has no near word", m.meant("بوظة", null, g, WINTER_EVENING) === null);
ok("«اللي» is never corrected", m.meant("اللي", null, g, WINTER_EVENING) === null);

// A correction is offered only if the corrected message answers, in the
// conversation it is said in: after «قهوة», «شرج» → «شرق» narrows to nothing.
let deadEnds = 0, corrected = 0;
const deadAt = [];
for (const prior of [null, "قهوة", "بحر"]) {
  const ctx = prior ? ctxOf(prior, WINTER_EVENING) : null;
  for (const w of ["شرج", "وينالمباركية", "ترات", "سوج", "جهوة", "كرج", "جرك", "سمج", "حديجة", "برقر", "سوك", "يسر", "جديم", "عتيج", "فريج", "تاور"]) {
    const r = m.meant(w, ctx, g, WINTER_EVENING);
    if (!r) continue;
    corrected++;
    if (!answerPath(m, index, r.fixed, ctx, WINTER_EVENING).length) {
      deadEnds++;
      deadAt.push(`${w} → ${r.fixed} after ${prior ?? "nothing"}`);
    }
  }
}
ok(`every «قصدك:» answers when tapped (${corrected} corrections)`, corrected > 5 && deadEnds === 0, `${deadEnds}: ${deadAt.join("، ")}`);
// «باجر» (tomorrow), «شلون», «عند»… are words, not misspellings. No name in
// today's catalogue is one sound away from them, so the list is shown on a
// catalogue with a place called «باكر»: «باجر» must still not become it.
{
  const base = m.places.find((p) => p.category === "restaurants") ?? m.places[0];
  const withBaker = m.guide([...m.places, { ...base, slug: "baker-test", nameAr: "مطعم باكر", name: "Baker" }]);
  ok("(control) «باكر» answers on that catalogue", m.finds("باكر", null, withBaker, WINTER_EVENING).length > 0);
  ok("(control) a word off the list is corrected to it: «باكرر»", m.meant("باكرر", null, withBaker, WINTER_EVENING)?.fixed === "باكر", JSON.stringify(m.meant("باكرر", null, withBaker, WINTER_EVENING)));
  ok("«باجر» is never corrected to a place name", m.meant("باجر", null, withBaker, WINTER_EVENING) === null, JSON.stringify(m.meant("باجر", null, withBaker, WINTER_EVENING)));
}

/* ---------- S3 ---------- */
let asNew = 0, rows = 0, winterInside = 0;
for (const clock of [...CLOCKS, { month: 3, hour: 10 }])
  for (const q of MESSAGES.slice(0, 20)) {
    const ctx = ctxOf(q, clock);
    if (!ctx.shown.length) continue;
    rows++;
    for (const b of m.buttonsFor(ctx, g, clock)) {
      if (b === "غيره" || b === "وين بالضبط؟") continue;
      if (b === "داخلي" && !(clock.month === 6 && clock.hour === 13)) winterInside++;
      if (m.readFollowUp(b, ctx, null, g.areas).kind === "new") asNew++;
    }
  }
ok(`buttons over ${rows} answers: none read as a new question`, asNew === 0, `${asNew}`);
ok("«داخلي» only on a summer day", winterInside === 0, `${winterInside}`);
const kids = m.buttonsFor(ctxOf("طلعة مع العيال", SUMMER_NOON), g, SUMMER_NOON);
ok("«طلعة مع العيال» offers no «للعيال»", !kids.includes("للعيال"), kids.join("، "));
ok("a summer noon puts «داخلي» first when offered", !kids.includes("داخلي") || kids[0] === "داخلي", kids.join("، "));

// The area button is for an area holding some of the answer, never all of
// it: on the second page of twelve places in one area, «ب<area>» would show
// the first eight again and call that a narrowing.
{
  const area = "مدينة الكويت";
  const all = m.places.filter((p) => p.areaAr === area).map((p) => p.slug).slice(0, 12);
  const page2 = { query: "قهوة", ranked: all, seen: all, shown: all.slice(8) };
  const b = m.buttonsFor(page2, g, WINTER_EVENING);
  ok("(control) twelve places in one area", all.length === 12, String(all.length));
  ok("no area button when every place found is in that area", !b.some((x) => x.includes(area)), b.join("، "));
}

/* ---------- S4 ---------- */
let short = 0, few = 0;
const shortAt = [];
for (let month = 0; month < 12; month++)
  for (let hour = 0; hour < 24; hour++) {
    const clock = { month, hour };
    const s = m.startersFor(g, clock);
    if (s.length < 3) { short++; shortAt.push(`${month}/${hour}:${s.join("،")}`); }
    for (const q of s) if (m.finds(q, null, g, clock).length < 1) few++;
  }
// Each starter finds at least three places and does not lead with one the
// hour marks down (the spec's «0 penalised leads»), counted here by the
// chat's own ranking and factor rather than by startersFor's.
let thin = 0, penalised = 0;
const penalisedAt = [];
for (let month = 0; month < 12; month++)
  for (let hour = 0; hour < 24; hour += 1) {
    const clock = { month, hour };
    for (const q of m.startersFor(g, clock)) {
      const c = ctxOf(q, clock);
      if (c.ranked.length < 3) thin++;
      const top = m.places.find((p) => p.slug === c.shown[0]);
      if (!top || m.answerFactor(top, m.readAsks(q), clock) < 1) {
        penalised++;
        if (penalisedAt.length < 4) penalisedAt.push(`${month}/${hour} ${q}`);
      }
    }
  }
ok("no starter leads with a place the hour marks down", penalised === 0, `${penalised}: ${penalisedAt.join("، ")}`);
ok("every starter finds at least three places", thin === 0, String(thin));
// Today's catalogue never has a starter with one or two places, so the rule
// is shown on a catalogue cut down to two of its quiet cafés.
{
  const q = "قهوة هادية";
  const found = ctxOf(q, WINTER_EVENING).ranked;
  const cut = m.guide(m.places.filter((p) => !found.includes(p.slug) || found.slice(0, 2).includes(p.slug)));
  const left = m.finds(q, null, cut, WINTER_EVENING).length;
  ok("(control) the cut catalogue still answers «قهوة هادية», with one or two places", left >= 1 && left <= 2, String(left));
  ok("a starter with fewer than three places is not offered", !m.startersFor(cut, WINTER_EVENING).includes(q), m.startersFor(cut, WINTER_EVENING).join("، "));
}
ok("288 moments each have at least three starters (four but for summer 16:00–18:00, where the coffee and mall leads are outdoor in the heat)", short === 0, `${short} short: ${shortAt.join(" ")}`);
ok("every starter answers", few === 0, `${few}`);
ok("a winter evening gives today's four", m.startersFor(g, WINTER_EVENING).join() === "قهوة هادية,عشا على البحر,طلعة مع العيال,شي رخيص", m.startersFor(g, WINTER_EVENING).join("، "));
const noon = m.startersFor(g, SUMMER_NOON);
ok("a summer noon offers «غدا» and not «عشا على البحر»", noon.includes("غدا") && !noon.includes("عشا على البحر"), noon.join("، "));

console.log(`\n${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
