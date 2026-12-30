#!/usr/bin/env node
/**
 * lib/salem-followup.ts against the real catalogue and the real search:
 *   node tests/salem-followup.test.mjs
 *
 * What a short reply to سالم means. The reading is checked on its own (which
 * kind of follow-up), and then end to end the way SalemChat runs it: search,
 * answerOrder, and the narrowed question asked again — so «أرخص» is proved to
 * change the answer, not merely to be recognised.
 */
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
import { makeCheck } from './harness/check.mjs';
const { ok, fails, counts } = makeCheck();

const tmp = mkdtempSync(join(tmpdir(), "wain-salem-followup-"));
const entry = join(tmp, "entry.ts");
const at = (f) => JSON.stringify(join(ROOT, "src/lib", f));
writeFileSync(
  entry,
  `export * from ${at("salem-followup.ts")};\n` +
    `export { places } from ${at("places.ts")};\n` +
    `export { buildIndex, search, isTopicless } from ${at("search.ts")};\n` +
    `export { answerOrder } from ${at("answer-order.ts")};\n`
);
const bundle = join(tmp, "entry.mjs");
execSync(
  `npx -y esbuild ${JSON.stringify(entry)} --bundle --format=esm ` +
    `--alias:@=${JSON.stringify(join(ROOT, "src"))} --outfile=${JSON.stringify(bundle)} --log-level=error`,
  { cwd: ROOT, stdio: "pipe" }
);
const {
  FACT_NOTE = () => "(no FACT_NOTE)", factParts, readFollowUp, nextPlaces, followUpChips, withinAnswer, areaIndex, places, buildIndex, search, answerOrder,
  elsewhereNamed, isTopicless, whereLine = () => "(no whereLine)",
  onScreenIndex = () => undefined, fitFirst = () => null,
  screenOf = (ctx, by) => (ctx ? onScreenIndex(ctx.shown.map(by)) : undefined),
} = await import(
  pathToFileURL(bundle).href
);
rmSync(tmp, { recursive: true, force: true });

const index = buildIndex(places);
const bySlug = new Map(places.map((p) => [p.slug, p]));
const AUGUST_NOON = { month: 7, hour: 13 };
const JANUARY_EVENING = { month: 0, hour: 20 };

/** What SalemChat does for a question: the ordered places, as slugs. */
function ask(q, clock = JANUARY_EVENING) {
  const { hits } = answerOrder(q, search(q, index, { limit: 40 }), index, places, clock);
  return hits.filter((h) => h.doc.kind === "place").map((h) => h.doc.id.replace(/^place:/, ""));
}
function context(q, clock) {
  const ranked = ask(q, clock);
  const shown = ranked.slice(0, 8);
  return { query: q, ranked, seen: shown, shown };
}

console.log("\n── nothing remembered: everything is a new question ──");
ok("«أرخص» with no last answer is asked as it is", readFollowUp("أرخص", null).kind === "new");
// 8 October: searched, a bare «غيره» answered with whatever the word matched —
// the closed amusement park. With nothing to follow it asks what about.
ok("«غيره» with no last answer asks what about", readFollowUp("غيره", null).kind === "ask");

const coffee = context("مطعم", JANUARY_EVENING);
ok("«مطعم» finds more than eight places, so «غيره» has something to show", coffee.ranked.length > 8, `${coffee.ranked.length}`);

console.log("\n── a short reply is read against the last answer ──");
const cases = [
  ["أرخص", "refine"],
  ["وأرخص", "refine"],
  ["بس داخلي", "refine"],
  ["للعيال", "refine"],
  ["مو غالي", "refine"],
  ["على البحر", "refine"],
  ["غيره", "more"],
  ["عطني غيرها", "more"],
  ["شي ثاني", "more"],
  ["الثاني", "pick"],
  ["رقم ٣", "pick"],
  ["الأخير", "pick"],
  ["وين بالضبط؟", "where"],
  ["وينه", "where"],
  ["الموقع", "where"],
  // A real question is a new question, even with a follow-up word in it.
  ["وين أتعشى", "new"],
  ["أبي مطعم بحري بالسالمية الليلة", "new"],
  ["سوق المباركية", "new"],
];
for (const [msg, kind] of cases) {
  const r = readFollowUp(msg, coffee);
  ok(`«${msg}» → ${kind}`, r.kind === kind, `got ${r.kind}`);
}

console.log("\n── what each one points at ──");
ok("«الثاني» is the second card on screen", readFollowUp("الثاني", coffee).slug === coffee.shown[1]);
ok("«رقم ٣» is the third", readFollowUp("رقم ٣", coffee).slug === coffee.shown[2]);
ok("«الأخير» is the last one on screen", readFollowUp("الأخير", coffee).slug === coffee.shown.at(-1));
ok("«وين بالضبط؟» is the first place when nothing is pointed at", readFollowUp("وين بالضبط؟", coffee).slug === coffee.shown[0]);
ok(
  "and the place being pointed at when one is",
  readFollowUp("وين بالضبط؟", coffee, coffee.shown[3]).slug === coffee.shown[3]
);
ok(
  "a pointer at a place no longer on screen is ignored",
  readFollowUp("وين بالضبط؟", coffee, "not-a-place").slug === coffee.shown[0]
);
const refined = readFollowUp("أرخص", coffee);
ok("«أرخص» narrows the last question rather than replacing it", refined.query === "مطعم أرخص", refined.query);
// «ابيه أرخص» is «أرخص»: the pronoun on «ابي» left a word to search (review, December).
ok("«ابيه ارخص» narrows like «أرخص»", readFollowUp("ابيه ارخص", coffee).kind === "refine", readFollowUp("ابيه ارخص", coffee).kind);

// «غالي علي» narrows to cheaper and takes «غالي» off the question it narrows
// (review of 9 December: this replacement had no test of its own).
{
  const dear = context("مطعم غالي", JANUARY_EVENING);
  const r = readFollowUp("غالي علي", dear);
  ok("«غالي علي» after «مطعم غالي» asks cheaper, without «غالي»", r.kind === "refine" && /أرخص/.test(r.query) && !/غالي/.test(r.query), `${r.kind} «${r.query}»`);
}

console.log("\n── «غيره» never repeats ──");
const more = nextPlaces(coffee);
ok("the next places are new ones", more.length > 0 && more.every((s) => !coffee.seen.includes(s)));
ok("in the answer's own order", more[0] === coffee.ranked[8]);
const all = { ...coffee, seen: coffee.ranked };
ok("and there are none once every place has been shown", nextPlaces(all).length === 0);

console.log("\n── narrowing changes the answer ──");
const cheaper = ask(refined.query);
const price = (s) => bySlug.get(s).priceLevel;
ok(
  "«مطعم» then «أرخص» leads with a place in the cheapest band",
  price(cheaper[0]) === Math.min(...cheaper.map(price)),
  `${cheaper[0]} at ${price(cheaper[0])}`
);
// «قهوة» alone finds four places, none of them indoor — so «داخلي» has to
// keep the open courtyard off the top, in any month.
for (const [label, clock] of [["a January evening", JANUARY_EVENING], ["noon in August", AUGUST_NOON]]) {
  const before = ask("قهوة", clock);
  const inside = ask("قهوة داخلي", clock);
  ok(
    `«قهوة» then «داخلي» on ${label} does not lead with an open-air place`,
    bySlug.get(inside[0]).setting !== "outdoor",
    `${inside[0]} is ${bySlug.get(inside[0]).setting} (before: ${before[0]})`
  );
}


console.log("\n── the chips under an answer ──");
const shown = coffee.shown.map((s) => bySlug.get(s));
const chips = followUpChips(coffee, shown, AUGUST_NOON);
ok("at most four", chips.length <= 4, chips.join(" | "));
ok("«وين بالضبط؟» is always offered", chips.includes("وين بالضبط؟"));
ok("«غيره» is offered while there are more", chips.includes("غيره"));
ok("«غيره» is not offered once there are none", !followUpChips(all, shown, AUGUST_NOON).includes("غيره"));
ok("«داخلي» is offered at noon in August", chips.includes("داخلي"));
ok("and not on a January evening", !followUpChips(coffee, shown, JANUARY_EVENING).includes("داخلي"));
const cheapCtx = context("مطعم رخيص");
ok(
  "«أرخص» is not offered for a question that already asked for cheap",
  !followUpChips(cheapCtx, cheapCtx.shown.map((s) => bySlug.get(s)), JANUARY_EVENING).includes("أرخص")
);
const allCheap = shown.map((p) => ({ ...p, priceLevel: 1 }));
ok("nor when every place on screen is already in the cheapest band", !followUpChips(coffee, allCheap, JANUARY_EVENING).includes("أرخص"));
ok(
  "every chip is read back as a follow-up, never as a new question",
  chips.every((c) => readFollowUp(c, coffee).kind !== "new"),
  chips.map((c) => `${c}:${readFollowUp(c, coffee).kind}`).join(" ")
);


console.log("\n── a message that is not about places is not searched (8 October) ──");
{
  // Read off the live chat while the agent was out of credits: every one of
  // these went to the search and came back as a place or as «ما لقيت شي».
  const SOCIAL = [
    ["هلا", "greet"], ["هلا والله", "greet"], ["مرحبا", "greet"], ["hi", "greet"], ["يا سالم", "greet"],
    ["السلام عليكم", "salam"], ["صباح الخير", "morning"], ["مساء الخير", "evening"],
    ["شلونك", "how"], ["شكراً", "thanks"], ["مشكور", "thanks"], ["thanks", "thanks"], ["يعطيك العافية", "afia"],
    ["مين أنت؟", "who"], ["منو انت", "who"], ["شنو اسمك", "who"], ["انت شوق؟", "notShouq"],
    ["شنو تقدر تسوي؟", "help"], ["ساعدني", "help"], ["مع السلامة", "bye"], ["باي", "bye"],
    ["اوكي", "ok"], ["تمام", "ok"], ["طيب", "ok"], ["لا", "no"],
  ];
  for (const [msg, act] of SOCIAL) {
    const a = readFollowUp(msg, null);
    const b = readFollowUp(msg, coffee);
    ok(`«${msg}» is «${act}», with or without a last answer`, a.kind === "social" && a.act === act && b.kind === "social" && b.act === act,
      `${JSON.stringify(a)} / ${JSON.stringify(b)}`);
  }
  const how = readFollowUp("هلا شلونك", null);
  ok("«هلا شلونك» is «how», answered after the greeting", how.kind === "social" && how.act === "how" && how.opener === "greet", JSON.stringify(how));
}

console.log("\n── a greeting in front of a question is answered, then the question ──");
{
  const salam = readFollowUp("السلام عليكم، أبي قهوة", null);
  ok("«السلام عليكم، أبي قهوة» asks «أبي قهوة», opened with the salam",
    salam.kind === "new" && salam.query === "أبي قهوة" && salam.opener === "salam", JSON.stringify(salam));
  const hala = readFollowUp("هلا والله أبي قهوة", coffee);
  ok("«هلا والله أبي قهوة» asks «أبي قهوة»", hala.kind === "new" && hala.query === "أبي قهوة" && hala.opener === "greet", JSON.stringify(hala));
  const wallah = readFollowUp("والله زهقان", null);
  ok("«والله زهقان» asks «زهقان», with nothing to answer first", wallah.kind === "new" && wallah.query === "زهقان" && !wallah.opener, JSON.stringify(wallah));
  const thanksMore = readFollowUp("شكراً، غيره؟", coffee);
  ok("«شكراً، غيره؟» is «غيره»", thanksMore.kind === "more", JSON.stringify(thanksMore));
  const no = readFollowUp("لا أبي شي مو غالي", coffee);
  ok("«لا أبي شي مو غالي» is not a «no» — it is read whole", no.kind !== "social", JSON.stringify(no));
}

console.log("\n── follow-ups said the way people say them ──");
{
  const at = (msg, active) => readFollowUp(msg, coffee, active);
  const where2 = at("وين الثاني؟");
  ok("«وين الثاني؟» is where the second one is", where2.kind === "where" && where2.slug === coffee.shown[1], JSON.stringify(where2));
  const where2b = at("الثاني وينه؟");
  ok("and so is «الثاني وينه؟»", where2b.kind === "where" && where2b.slug === coffee.shown[1], JSON.stringify(where2b));
  const whereLast = at("وين الأخير");
  ok("«وين الأخير» is where the last one is", whereLast.kind === "where" && whereLast.slug === coffee.shown.at(-1), JSON.stringify(whereLast));
  const best = at("أحسن واحد");
  ok("«أحسن واحد» is the first place — the answer's own best guess", best.kind === "pick" && best.slug === coffee.shown[0], JSON.stringify(best));
  const price = at("كم سعر الأول؟");
  ok("«كم سعر الأول؟» is the first place", price.kind === "pick" && price.slug === coffee.shown[0], JSON.stringify(price));
  const priceActive = at("كم سعره؟", coffee.shown[2]);
  ok("«كم سعره؟» is the place being pointed at", priceActive.kind === "pick" && priceActive.slug === coffee.shown[2], JSON.stringify(priceActive));
  const moreCheaper = at("غيره أرخص");
  ok("«غيره أرخص» narrows, and does not search the word «غيره»",
    moreCheaper.kind === "refine" && !moreCheaper.query.includes("غيره"), JSON.stringify(moreCheaper));
  for (const msg of ["قريب مني", "وين أقرب واحد", "شي قريب"]) {
    const a = readFollowUp(msg, coffee);
    const b = readFollowUp(msg, null);
    ok(`«${msg}» asks for the area — the page does not know where anyone is`,
      a.kind === "ask" && a.what === "area" && b.kind === "ask" && b.what === "area", `${JSON.stringify(a)} / ${JSON.stringify(b)}`);
  }
}

console.log("\n── a follow-up with nothing to follow asks, rather than searching its words ──");
for (const msg of ["غيره", "وين بالضبط؟", "الثاني", "أحسن واحد", "رقم ٣"]) {
  const r = readFollowUp(msg, null);
  ok(`«${msg}» with nothing remembered asks what about`, r.kind === "ask" && r.what === "subject", JSON.stringify(r));
}
ok("«وين» alone is still a question — it finds the page about وين", readFollowUp("وين", null).kind === "new");
ok("and «وين نروح» is the commonest question there is", readFollowUp("يلا وين نروح", null).kind === "new");

console.log("\n── an area narrows the last answer to that area ──");
{
  const areas = areaIndex(places.map((p) => p.areaAr));
  for (const [msg, area] of [["السالمية", "السالمية"], ["بالسالمية", "السالمية"], ["في حولي", "حولي"], ["مدينة الكويت", "مدينة الكويت"]]) {
    const r = readFollowUp(msg, coffee, null, areas);
    ok(`«${msg}» after an answer is that answer in ${area}`, r.kind === "refine" && r.area === area, JSON.stringify(r));
  }
  const fresh = readFollowUp("السالمية", null, null, areas);
  ok("with nothing remembered it is a question about the area", fresh.kind === "new", JSON.stringify(fresh));
  ok("a part of Kuwait the catalogue does not have is no area of it", readFollowUp("الجهراء", coffee, null, areas).kind === "new");
}

console.log("\n── narrowing stays inside the answer it narrows ──");
{
  const cafes = context("قهوة", JANUARY_EVENING);
  const cheaper = withinAnswer(ask("قهوة أرخص"), cafes);
  ok("«قهوة» then «أرخص» is cafés only", cheaper.length > 0 && cheaper.every((s) => cafes.ranked.includes(s)), cheaper.join(" "));
  ok("which the search alone would not have kept to", ask("قهوة أرخص").some((s) => !cafes.ranked.includes(s)),
    "the unnarrowed search should have reached something else that is cheap, or this proves nothing");
  const dinner = context("عشا", JANUARY_EVENING);
  const kids = withinAnswer(ask("عشا للعيال"), dinner);
  ok("«عشا» then «للعيال» does not lead with the zoo «روح الصبح»", kids.length > 0 && kids[0] !== "kuwait-zoo" && kids.every((s) => dinner.ranked.includes(s)), kids.slice(0, 3).join(" "));
}

console.log("\n── the hour a question names (8 October) ──");
{
  const best = (s) => bySlug.get(s).bestTimeAr;
  for (const clock of [{ month: 0, hour: 9 }, { month: 0, hour: 21 }]) {
    const breakfast = ask("فطور", clock);
    ok(`«فطور» at ${clock.hour}:00 is not answered with a place for the night`, !/الليل|العشا|المغرب/.test(best(breakfast[0])) || /الصبح|بدري/.test(best(breakfast[0])),
      `${breakfast[0]}: ${best(breakfast[0])}`);
    const lunch = ask("وين أتغدى", clock);
    ok(`«وين أتغدى» at ${clock.hour}:00 leads with a place for lunch`, /الغدا|الظهر/.test(best(lunch[0])), `${lunch[0]}: ${best(lunch[0])}`);
    const dinner = ask("وين أتعشى", clock);
    ok(`«وين أتعشى» at ${clock.hour}:00 still leads with a place for dinner`, /العشا|الليل|المغرب/.test(best(dinner[0])), `${dinner[0]}: ${best(dinner[0])}`);
  }
  /* 2 December: the chat knows «باجر» narrows, and the search it narrows with
     read the word as «برجر» — «مطعم» then «باجر الصبح» led with the burger
     street, and «قهوة» then «باجر» reordered the cafés around a burger. */
  const meal = context("مطعم", JANUARY_EVENING);
  const tomorrow = readFollowUp("باجر الصبح", meal);
  const narrowed = tomorrow.kind === "refine" ? withinAnswer(ask(tomorrow.query), meal) : [];
  ok("«مطعم» then «باجر الصبح» narrows, and not to the burger street",
    narrowed.length > 0 && narrowed[0] !== "salem-al-mubarak-street", `${tomorrow.kind}: ${narrowed.slice(0, 3).join(" ")}`);
  const cafes = context("قهوة", JANUARY_EVENING);
  const later = readFollowUp("باجر", cafes);
  ok("«قهوة» then «باجر» is the cafés as they were",
    later.kind === "refine" && withinAnswer(ask(later.query), cafes).join() === cafes.ranked.join(),
    `${later.kind}: ${later.kind === "refine" ? withinAnswer(ask(later.query), cafes).join(" ") : ""} vs ${cafes.ranked.join(" ")}`);
}

console.log("\n── the words said around a question ──");
{
  ok("«والله زهقان» is a wish to go out", isTopicless("والله زهقان"));
  ok("so is «يلا وين نروح»", isTopicless("يلا وين نروح"));
  // 2 December: «اقترح علي» was searched, and سالم said «ما لقيت شي».
  ok("and «اقترح علي», asked with nothing remembered",
    readFollowUp("اقترح علي", null).kind === "new" && isTopicless("اقترح علي"), JSON.stringify(readFollowUp("اقترح علي", null)));
  ok("«أبي قهوة لو سمحت» brings no بيت لوذان in with the cafés", !ask("أبي قهوة لو سمحت").includes("bait-lothan"),
    ask("أبي قهوة لو سمحت").slice(0, 6).join(" "));
  ok("«مع ربعي» finds the places for a group of friends", ask("مع ربعي").length > 0);
  ok("«kahwa» finds the cafés", ask("kahwa")[0] === ask("قهوة")[0], `${ask("kahwa")[0]} vs ${ask("قهوة")[0]}`);
  ok("«ba7ar» finds the sea", ask("ba7ar")[0] === ask("بحر")[0], `${ask("ba7ar")[0]} vs ${ask("بحر")[0]}`);
}

console.log("\n── a part of Kuwait with nothing in it is named back ──");
{
  const idx = index;
  for (const [q, named] of [["الجهراء", "الجهراء"], ["مطعم بالجهراء", "الجهراء"], ["كافيه بسلوى", "سلوى"], ["صباح السالم", "صباح السالم"]]) {
    ok(`«${q}» names «${named}»`, elsewhereNamed(q, idx) === named, String(elsewhereNamed(q, idx)));
  }
  for (const q of ["قهوة", "السالمية", "مطعم بالسالمية", "صباح الأحمد"]) {
    ok(`«${q}» names nowhere`, elsewhereNamed(q, idx) === null, String(elsewhereNamed(q, idx)));
  }
}

/*
 * The 14 October scan: each message below was replayed against the free chat
 * and answered as a search — a thanks with a house, «ابشر» with «ما لقيت شي»
 * and the memory wiped, «مو هذي» with the same eight beaches again, «ما أبي
 * بحر» with an answer narrowed TOWARDS the sea, «كم مكان فيه؟» with one place
 * opened, «الخامس» under four cafés with a souq.
 */
console.log("\n── thanks, blessings and welcomes are said to a person, never searched (14 October) ──");
{
  const SAID = [
    ["يعطيك الصحة", "afia"], ["الله يعطيك الصحة", "afia"], ["يعطيك ألف عافية", "afia"], ["يعطيكم العافية", "afia"],
    ["مشكورين", "thanks"], ["الله يحفظك", "thanks"], ["الله يسعدك", "thanks"], ["الله يوفقك", "thanks"],
    // A wish for strength, answered as «يعطيك العافية» is: «العفو» was not a reply to it (23 December).
    ["ما تقصر", "thanks"], ["عساك على القوة", "afia"], ["ممنون", "thanks"], ["يسلمو", "thanks"],
    ["تسلم يا الغالي", "thanks"], ["حياك الله", "greet"], ["حياك", "greet"], ["الله يحييك", "greet"],
    ["ابشر", "ok"], ["أبشر", "ok"], ["خلاص", "ok"], ["تم", "ok"], ["بس", "ok"], ["يلا", "ok"],
  ];
  for (const [msg, act] of SAID) {
    const a = readFollowUp(msg, null);
    const b = readFollowUp(msg, coffee);
    ok(`«${msg}» is «${act}», with or without a last answer`, a.kind === "social" && a.act === act && b.kind === "social" && b.act === act,
      `${JSON.stringify(a)} / ${JSON.stringify(b)}`);
  }
  // A thumbs-up is a nod, not a hello — it was «هلا والله!» with nothing on screen.
  ok("«👍» is a nod with nothing on screen too", readFollowUp("👍", null).act === "ok", JSON.stringify(readFollowUp("👍", null)));
  const doneCoffee = readFollowUp("خلاص أبي قهوة", null);
  ok("«خلاص أبي قهوة» asks «أبي قهوة»", doneCoffee.kind === "new" && doneCoffee.query === "أبي قهوة", JSON.stringify(doneCoffee));
  const sureSecond = readFollowUp("ابشر، وين الثاني؟", coffee);
  ok("«ابشر، وين الثاني؟» is where the second one is", sureSecond.kind === "where" && sureSecond.slug === coffee.shown[1], JSON.stringify(sureSecond));
}

/*
 * 2 December, off 4,793 replayed turns: the table held the masculine, so the
 * same things said to شوق — «شلونج», «يعطيج العافية», «شنو اسمج؟» — were
 * searched, and so were «ألو» (the first word of every call, which the free
 * call lands on /search), an Eid wish, and a phrase with «إنت» after it.
 * «شنو اسمج؟» was answered with برج التحرير, «عيدكم مبارك» with شارع حمد
 * المبارك, and «يعطيج العافية» after «قهوة» put eleven places where the four
 * cafés were.
 */
console.log("\n── said to her, to several, or down a phone: the same act (2 December) ──");
{
  const SAID = [
    ["شلونج", "how"], ["شلونچ", "how"], ["شلونج اليوم شوق؟", "how"], ["شخبارج", "how"], ["شخباركم", "how"],
    ["اشلونك", "how"], ["عساج بخير", "how"], ["شخبارك شوق عساج بخير", "how"],
    ["يعطيج العافية", "afia"], ["الله يعطيج العافية", "afia"], ["يعطيچ العافية", "afia"], ["يعطيج العافية ما قصرتي", "afia"],
    ["منو إنتي؟", "who"], ["شنو اسمج؟", "who"], ["شسمج؟", "who"], ["إنتي روبوت؟", "who"], ["إنتي بوت؟", "who"],
    ["إنت روبوت ولا إنسان؟", "who"], ["إنت حقيقي؟", "who"], ["منو معاي؟", "who"], ["أكلم منو؟", "who"], ["أكلم منو أنا؟", "who"],
    ["شنو تسوين؟", "help"], ["وش تقدرين تسوين لي؟", "help"], ["ساعديني", "help"], ["ممكن تساعديني؟", "help"],
    ["شنو تسوي إنت؟", "help"], ["إنت شنو تسوين؟", "help"], ["شنو تسوي بالضبط؟", "help"], ["شنو عندج؟", "help"], ["شنو عندك عيل؟", "help"], ["وش عندكم", "help"],
    ["تصبحين على خير", "bye"], ["الله وياج", "bye"],
    ["ألو", "greet"], ["هااي", "greet"], ["الو", "greet"], ["alo", "greet"], ["ألو سالم", "greet"], ["ألو تسمعيني؟", "greet"],
    ["إنت موجود؟", "greet"], ["إنت موجودة؟", "greet"], ["سالم إنتي موجودة؟", "greet"],
    ["عيدكم مبارك", "greet"], ["عيدك مبارك", "greet"], ["عيدج مبارك", "greet"], ["كل عام وانتم بخير", "greet"],
    ["كل عام وانت بخير", "greet"], ["كل عام وإنتي بخير", "greet"], ["حياج الله", "greet"],
    ["سلامو عليكم", "salam"], ["ألو السلام عليكم", "salam"],
    ["شكرن", "thanks"], ["thankyou", "thanks"], ["تسلم ايدج", "thanks"], ["جزاج الله خير", "thanks"], ["الله يحفظج", "thanks"],
  ];
  for (const [msg, act] of SAID) {
    const a = readFollowUp(msg, null);
    const b = readFollowUp(msg, coffee);
    ok(`«${msg}» is «${act}», with or without a last answer`, a.kind === "social" && a.act === act && b.kind === "social" && b.act === act,
      `${JSON.stringify(a)} / ${JSON.stringify(b)}`);
  }
  const mix = readFollowUp("السلام عليكم، منو إنتي؟", null);
  ok("«السلام عليكم، منو إنتي؟» is «who», answered after the salam", mix.kind === "social" && mix.act === "who" && mix.opener === "salam", JSON.stringify(mix));
  const hello = readFollowUp("ألو أبي قهوة", null);
  ok("«ألو أبي قهوة» asks «أبي قهوة», opened with the hello",
    hello.kind === "new" && hello.query === "أبي قهوة" && hello.opener === "greet", JSON.stringify(hello));
  const salamo = readFollowUp("سلامو عليكم ابي مطعم", null);
  ok("«سلامو عليكم ابي مطعم» asks «ابي مطعم», opened with the salam",
    salamo.kind === "new" && salamo.query === "ابي مطعم" && salamo.opener === "salam", JSON.stringify(salamo));
  const eid = readFollowUp("عيدكم مبارك، وين نروح بالعيد؟", null);
  ok("an Eid wish in front of a question is taken off it", eid.kind === "new" && eid.query === "وين نروح بالعيد؟" && eid.opener === "greet", JSON.stringify(eid));
  // The forms are derived from the «ك» of the second person. A «ك» that is not
  // one is left alone: «اوك» is the nod, and its «ج» is no word of the table.
  for (const msg of ["اوج", "مبارج", "تبارج الله"]) {
    ok(`control: «${msg}» is not a derived form — it is asked as it is`, readFollowUp(msg, null).kind === "new", JSON.stringify(readFollowUp(msg, null)));
  }
  // «إنت», «أنا», «لي» and «عيل» are said to a person only around a phrase. On
  // a question they stay: «عيل» is one letter from «عيال», and the search reads it.
  for (const msg of ["مكان حق عيل", "انت تعرف مطعم سمك", "عيل وين اروح", "انا ابي قهوة", "ابي قهوة لي"]) {
    const r = readFollowUp(msg, null);
    ok(`control: «${msg}» is asked whole`, r.kind === "new" && r.query === msg, JSON.stringify(r));
  }
  // The masculine and what was already there read as before.
  for (const [msg, act] of [["شلونكم", "how"], ["يعطيكم العافية", "afia"], ["الله يحفظكم", "thanks"], ["حياكم الله", "greet"], ["تسلمين", "thanks"], ["مشكورة", "thanks"], ["اوك", "ok"], ["تبارك الله", "ok"]]) {
    const r = readFollowUp(msg, coffee);
    ok(`control: «${msg}» is still «${act}»`, r.kind === "social" && r.act === act, JSON.stringify(r));
  }
}

/*
 * 2 December, the same replay: a word said to a person came off both ends of
 * any message. «شارع سالم» was searched as «شارع» and answered with another
 * street; after an answer, «وين شوق؟» was read as «وين؟» and said where the
 * first place is.
 */
console.log("\n── a name inside a place's name, and «حلو» in a question, stay (2 December) ──");
{
  for (const msg of ["شارع سالم", "سالم المبارك", "وين شارع سالم", "متحف قصر السلام", "قصر السلام", "ابي شي حلو", "مكان زين"]) {
    const r = readFollowUp(msg, null);
    ok(`«${msg}» is asked whole`, r.kind === "new" && r.query === msg, JSON.stringify(r));
  }
  for (const [msg, act] of [["وين شوق؟", "notShouq"], ["أبي أكلم شوق", "notShouq"], ["أبي شوق", "notShouq"], ["شلون أكلم شوق؟", "notShouq"],
    ["إنت سالم؟", "who"], ["وين سالم؟", "who"], ["أبي أكلم سالم", "who"], ["ايه هذا", "ok"]]) {
    const a = readFollowUp(msg, null);
    const b = readFollowUp(msg, coffee);
    ok(`«${msg}» is «${act}», with or without a last answer`, a.kind === "social" && a.act === act && b.kind === "social" && b.act === act,
      `${JSON.stringify(a)} / ${JSON.stringify(b)}`);
  }
  // What was right stays right: called out around a follow-up, a name comes off.
  const cheaper = readFollowUp("أرخص يا سالم", coffee);
  ok("control: «أرخص يا سالم» still narrows", cheaper.kind === "refine", JSON.stringify(cheaper));
  const thanks = readFollowUp("مشكور سالم", coffee);
  ok("control: «مشكور سالم» is still thanks", thanks.kind === "social" && thanks.act === "thanks", JSON.stringify(thanks));
  const nice = readFollowUp("حلو", coffee);
  ok("control: «حلو» alone is still the nod", nice.kind === "social" && nice.act === "ok", JSON.stringify(nice));
  const second = readFollowUp("الثاني حلو", coffee);
  ok("control: «الثاني حلو» is still the second place", second.kind === "pick" && second.slug === coffee.shown[1], JSON.stringify(second));
  const called = readFollowUp("يا سالم أبي قهوة", coffee);
  ok("control: «يا سالم أبي قهوة» asks «أبي قهوة»", called.kind === "new" && called.query === "أبي قهوة", JSON.stringify(called));
  const where = readFollowUp("وين بالضبط يا سالم؟", coffee);
  ok("control: «وين بالضبط يا سالم؟» is still where", where.kind === "where", JSON.stringify(where));
}

/*
 * 2 December, the same replay. «شلون تشتغلين؟» was answered with الكوت مول and
 * «ما عندي «شلون» و«تشتغلين» بالضبط» (the mall's prose says «تشتغل»), and a
 * Latin keyboard had hi, hello and thanks and nothing else: «shukran», «hala»
 * and «shlonik» were «ما لقيت شي», «thanks a lot» searched «a lot» and named
 * بيت لوذان.
 */
console.log("\n── how it works, and thanks typed in Latin letters (2 December) ──");
{
  const SAID = [
    ["شلون تشتغل؟", "help"], ["شلون تشتغلين؟", "help"], ["شلون يشتغل", "help"], ["what can you do", "help"],
    ["hala", "greet"], ["hello sir", "greet"], ["shlonik", "how"], ["shukran", "thanks"], ["mashkoor", "thanks"],
    ["thanks a lot", "thanks"], ["thank you so much", "thanks"], ["thank you very much", "thanks"], ["thanks man", "thanks"],
  ];
  for (const [msg, act] of SAID) {
    const a = readFollowUp(msg, null);
    const b = readFollowUp(msg, coffee);
    ok(`«${msg}» is «${act}», with or without a last answer`, a.kind === "social" && a.act === act && b.kind === "social" && b.act === act,
      `${JSON.stringify(a)} / ${JSON.stringify(b)}`);
  }
  const sir = readFollowUp("sir any good place for family", null);
  ok("«sir» in front of a question comes off it", sir.kind === "new" && sir.query === "any good place for family", JSON.stringify(sir));
  // «man» is said to a person after a thanks; in a question it is a word.
  const man = readFollowUp("old man restaurant", null);
  ok("control: «man» stays on a question", man.kind === "new" && man.query === "old man restaurant", JSON.stringify(man));
  // How to get somewhere is a question, not «how do you work».
  const how = readFollowUp("شلون أروح الأفنيوز", null);
  ok("control: «شلون أروح الأفنيوز» is asked whole", how.kind === "new" && how.query === "شلون أروح الأفنيوز", JSON.stringify(how));
}

console.log("\n── «not these» keeps the answer and asks what instead (14 October) ──");
{
  const beach = context("بحر", JANUARY_EVENING);
  for (const msg of ["مو هذي", "ما أبي", "ما عجبني", "ما يعجبني", "لا مو هذا", "مو هذا اللي أبيه", "مو حلو", "مو قهوة", "غلط", "ما ابي بحر"]) {
    const r = readFollowUp(msg, beach);
    ok(`«${msg}» after an answer is a «no» to it, not a search`, r.kind === "reject", JSON.stringify(r));
    const fresh = readFollowUp(msg, null);
    ok(`«${msg}» with nothing on screen asks what about`, fresh.kind === "ask" && fresh.what === "subject", JSON.stringify(fresh));
  }
  // The pair the order reads is still a narrowing, and so is a wish with one
  // in it — «لا» in front of a wish is not a «no» to the answer.
  for (const msg of ["مو غالي", "ما ابي شي غالي", "للعيال وما يكون غالي", "لا أبي شي مو غالي"]) {
    const r = readFollowUp(msg, beach);
    ok(`«${msg}» still narrows`, r.kind === "refine" && r.query.startsWith("بحر "), JSON.stringify(r));
  }
  // «مو برا» is «داخلي»: narrowed by the word, it was narrowed TO the outdoors.
  for (const [msg, to] of [["مو برا", "داخلي"], ["مو داخلي", "برا"], ["مو زحمة", "هادي"], ["ما ابي مكان زحمة", "هادي"]]) {
    const r = readFollowUp(msg, beach);
    ok(`«${msg}» narrows to «${to}»`, r.kind === "refine" && r.query === `بحر ${to}`, JSON.stringify(r));
  }
  // End to end: by day the narrowed answer leads with a place that is not
  // open-air. At eight in the evening the science centre is a morning place
  // (answer-order's night rule) and a beach at «داخلي»'s 0.3 ties a half-
  // covered souq — the shared ordering's strength, not this reading — so what
  // is held there is the direction: more of the first four are not open-air
  // than in the beach answer. Read as «برا», it went the other way.
  const noonBeach = context("بحر", { month: 0, hour: 12 });
  const noonInside = withinAnswer(ask(readFollowUp("مو برا", noonBeach).query, { month: 0, hour: 12 }), noonBeach);
  ok("«مو برا» by day leads with a place that is not open-air", bySlug.get(noonInside[0]).setting !== "outdoor", noonInside.slice(0, 3).join(" "));
  const notOpen = (list) => list.slice(0, 4).filter((s) => bySlug.get(s).setting !== "outdoor").length;
  const eveningInside = withinAnswer(ask(readFollowUp("مو برا", beach).query), beach);
  ok("«مو برا» in the evening moves the answer indoors", notOpen(eveningInside) > notOpen(beach.shown),
    `${notOpen(beach.shown)} → ${notOpen(eveningInside)}: ${eveningInside.slice(0, 4).join(" ")}`);
  const asTyped = withinAnswer(ask("بحر مو برا"), beach);
  ok("further than «بحر مو برا» searched as typed, which the order reads as «برا»", notOpen(eveningInside) > notOpen(asTyped),
    `${notOpen(asTyped)}: ${asTyped.slice(0, 4).join(" ")}`);
  // «ما فيه…؟» is a question about what there is, not a «no».
  const areas = areaIndex(places.map((p) => p.areaAr));
  const salmiya = readFollowUp("ما فيه شي بالسالمية؟", context("مطعم", JANUARY_EVENING), null, areas);
  ok("«ما فيه شي بالسالمية؟» is the last answer in السالمية", salmiya.kind === "refine" && salmiya.area === "السالمية", JSON.stringify(salmiya));
  const quiet = readFollowUp("ما في مكان هادي؟", beach);
  ok("«ما في مكان هادي؟» narrows to quiet", quiet.kind === "refine" && quiet.query.includes("هادي"), JSON.stringify(quiet));
  const cheapQ = readFollowUp("ما عندك شي رخيص؟", beach);
  ok("«ما عندك شي رخيص؟» narrows to cheap", cheapQ.kind === "refine" && cheapQ.query.includes("رخيص"), JSON.stringify(cheapQ));
}

console.log("\n── how many, and how much (14 October) ──");
{
  for (const msg of ["كم مكان فيه؟", "كم عدد الأماكن؟", "عددهم كم؟", "كم واحد؟", "كم مكان عندك؟"]) {
    const a = readFollowUp(msg, coffee);
    const b = readFollowUp(msg, null);
    ok(`«${msg}» is a count, with or without a last answer`, a.kind === "count" && b.kind === "count", `${JSON.stringify(a)} / ${JSON.stringify(b)}`);
  }
  const price = readFollowUp("كم سعره؟", coffee, coffee.shown[2]);
  ok("«كم سعره؟» is still the place pointed at — and marked a price question", price.kind === "pick" && price.slug === coffee.shown[2] && price.price === true, JSON.stringify(price));
  const firstPrice = readFollowUp("كم سعر الأول؟", coffee);
  ok("«كم سعر الأول؟» is the first place, a price question", firstPrice.kind === "pick" && firstPrice.slug === coffee.shown[0] && firstPrice.price === true, JSON.stringify(firstPrice));
  const plain = readFollowUp("الثاني", coffee);
  ok("«الثاني» is not a price question", plain.kind === "pick" && !plain.price, JSON.stringify(plain));
}

console.log("\n── a position past the end says so, and keeps the answer (14 October) ──");
{
  // «قهوة» alone finds four places (see above): a list shorter than five.
  const cafes = context("قهوة", JANUARY_EVENING);
  const coffee4 = () => cafes;
  ok("«قهوة» puts four places on screen, or this proves nothing", coffee4().shown.length === 4, String(coffee4().shown.length));
  const fifth = readFollowUp("الخامس", coffee4());
  ok("«الخامس» under four cafés is past the end", fifth.kind === "beyond" && fifth.at === 5, JSON.stringify(fifth));
  const third = readFollowUp("الثالث", coffee4());
  ok("«الثالث» under four is the third", third.kind === "pick" && third.slug === coffee4().shown[2], JSON.stringify(third));
  const ninth = readFollowUp("رقم ٩", coffee);
  ok("«رقم ٩» under eight is past the end", ninth.kind === "beyond" && ninth.at === 9, JSON.stringify(ninth));
  const tenth = readFollowUp("العاشر", coffee);
  ok("«العاشر» under eight is past the end", tenth.kind === "beyond" && tenth.at === 10, JSON.stringify(tenth));
  const whereSixth = readFollowUp("وين السادس؟", coffee4());
  ok("«وين السادس؟» under four is past the end too", whereSixth.kind === "beyond" && whereSixth.at === 6, JSON.stringify(whereSixth));
  const ninthFresh = readFollowUp("رقم ٩", null);
  ok("«رقم ٩» with nothing on screen asks what about", ninthFresh.kind === "ask" && ninthFresh.what === "subject", JSON.stringify(ninthFresh));
}

console.log("\n── where a place is, said once (14 October) ──");
{
  const shaab = bySlug.get("al-shaab-beach");
  ok("«شاطئ الشعب» is said without «— الشعب» after it", whereLine(shaab) === `${shaab.nameAr}.`, whereLine(shaab));
  const towers = bySlug.get("kuwait-towers");
  ok("a place whose name does not carry its area says the area", whereLine(towers) === `${towers.nameAr} — ${towers.areaAr}.`, whereLine(towers));
}

/*
 * The understanding pass (December): 4,793 real-style turns were answered and
 * the misreadings grouped. Each block below is one group, and each case failed
 * on the reader before it (U-numbers are the measurement's).
 */
{
  const areas = areaIndex(places);
  const rest = (ctx) => onScreenIndex(ctx.shown.map((s) => bySlug.get(s)));
  const read = (msg, ctx, active = null) => readFollowUp(msg, ctx, active, areas, ctx ? rest(ctx) : undefined);
  const show = (r) => JSON.stringify(r);
  const dinner = context("مطعم", JANUARY_EVENING);
  const startsWith = (r, q) => r.kind === "refine" && r.query.startsWith(q + " ");

  console.log("\n── U03: the article, a clitic, a comparative, a number word or a misspelling ──");
  for (const msg of ["الأرخص", "العيال", "ببلاش", "لشخصين", "أهدى", "الأغلى", "كويتي", "باچر"]) {
    ok(`«${msg}» after «مطعم» narrows it`, startsWith(read(msg, dinner), "مطعم"), show(read(msg, dinner)));
  }
  ok("«الأغلى» narrows by «غالي», the word the order reads", /غالي/.test(read("الأغلى", dinner).query ?? ""), show(read("الأغلى", dinner)));
  for (const [msg, at] of [["رقم اثنين", 1], ["ثاني واحد", 1], ["رقم واحد", 0]]) {
    const r = read(msg, dinner);
    ok(`«${msg}» is place ${at + 1} on screen`, r.kind === "pick" && r.slug === dinner.shown[at], show(r));
  }
  ok("«واحد ثاني» is still «another»", read("واحد ثاني", dinner).kind === "more", show(read("واحد ثاني", dinner)));
  ok("«وين بالظبط» is where", read("وين بالظبط", dinner).kind === "where", show(read("وين بالظبط", dinner)));
  for (const msg of ["بچم؟", "بجم؟", "سعرهم؟"]) {
    const r = read(msg, dinner);
    ok(`«${msg}» is the price of the first place`, r.kind === "pick" && r.price === true, show(r));
  }
  ok("«وحولي؟» is the answer in حولي", read("وحولي؟", dinner).area === "حولي", show(read("وحولي؟", dinner)));
  ok("«ولا» is never read as «لا»", read("ولا", dinner).kind !== "reject", show(read("ولا", dinner)));
  ok("«الأرخص» with nothing on screen is a question", read("الأرخص", null).kind === "new", show(read("الأرخص", null)));
  ok("«بچم؟» with nothing on screen asks what about", read("بچم؟", null).kind === "ask", show(read("بچم؟", null)));

  console.log("\n── U08: one small word beside a follow-up ──");
  for (const msg of ["مع العيال", "أرخص شوي", "أرخص من هذا", "نفس الشي بس للعيال", "مع الربع", "هادي شوي"]) {
    ok(`«${msg}» narrows`, startsWith(read(msg, dinner), "مطعم"), show(read(msg, dinner)));
  }
  for (const [msg, area] of [["صوب السالمية", "السالمية"], ["جهة السالمية", "السالمية"], ["منطقة حولي", "حولي"]]) {
    ok(`«${msg}» is the answer in ${area}`, read(msg, dinner).area === area, show(read(msg, dinner)));
  }
  for (const [msg, at] of [["خلاص اخترت الأول", 0], ["قصدي الثاني", 1], ["غلطت أبي الثاني", 1]]) {
    const r = read(msg, dinner);
    ok(`«${msg}» is place ${at + 1}`, r.kind === "pick" && r.slug === dinner.shown[at], show(r));
  }
  for (const msg of ["بعد؟", "عطني بعد"]) ok(`«${msg}» is «غيره»`, read(msg, dinner).kind === "more", show(read(msg, dinner)));
  for (const msg of ["هذا", "ايه هذا"]) {
    const r = read(msg, dinner);
    ok(`«${msg}» with an answer on screen is a nod, not a search`, r.kind === "social" && r.act === "ok", show(r));
  }
  ok("«بعد؟» with nothing on screen asks what about", read("بعد؟", null).kind === "ask", show(read("بعد؟", null)));
  ok("«مع العيال» with nothing on screen is a question", read("مع العيال", null).kind === "new", show(read("مع العيال", null)));
  ok("«بعد المغرب» is not «غيره»", read("بعد المغرب", dinner).kind !== "more", show(read("بعد المغرب", dinner)));

  console.log("\n── U10: next, previous, «this or that», «choose for me» ──");
  const nextOf = (msg, active) => read(msg, dinner, active);
  ok("«اللي بعده» moves on from the place pointed at", nextOf("اللي بعده", dinner.shown[2]).slug === dinner.shown[3], show(nextOf("اللي بعده", dinner.shown[2])));
  ok("«اللي قبله» moves back", nextOf("اللي قبله", dinner.shown[2]).slug === dinner.shown[1], show(nextOf("اللي قبله", dinner.shown[2])));
  ok("«اللي بعده» with nothing pointed at is the second", nextOf("اللي بعده").slug === dinner.shown[1], show(nextOf("اللي بعده")));
  ok("«اللي بعده» from the last is past the end", nextOf("اللي بعده", dinner.shown.at(-1)).kind === "beyond", show(nextOf("اللي بعده", dinner.shown.at(-1))));
  ok("«التالي» is a pick, not a search", nextOf("التالي").kind === "pick", show(nextOf("التالي")));
  for (const msg of ["الأول ولا الثاني؟", "الأول أو الثاني؟", "اختار لي", "شنو تنصح؟", "وش رايك؟", "أحسنهم؟", "انت اختار"]) {
    const r = read(msg, dinner);
    ok(`«${msg}» is one pick, the first`, r.kind === "pick" && r.slug === dinner.shown[0], show(r));
    ok(`«${msg}» with nothing on screen asks what about`, read(msg, null).kind === "ask", show(read(msg, null)));
  }
  ok("«وبعدين؟» with an answer on screen is a new wish to go out", read("وبعدين؟", dinner).kind === "new" && isTopicless(read("وبعدين؟", dinner).query), show(read("وبعدين؟", dinner)));

  console.log("\n── U12: the memory as slots ──");
  const inSalmiya = { ...dinner, query: "مطعم السالمية", wide: dinner.ranked };
  const hawalli = read("حولي", inSalmiya);
  ok("a second area replaces the first", hawalli.area === "حولي" && !hawalli.query.includes("السالمية"), show(hawalli));
  const cheapMalls = context("مول أرخص");
  const posh = read("فخم", cheapMalls);
  ok("an opposite ask replaces the earlier one", posh.kind === "refine" && !/ارخص|أرخص/.test(posh.query) && posh.query.includes("فخم"), show(posh));
  const picks = context("وين أروح");
  const kids = read("للعيال", picks);
  ok("a narrowing of «وين أروح» searches the whole guide", kids.kind === "new" && kids.query.includes("للعيال"), show(kids));
  for (const first of ["السالمية", "وين أروح بالسالمية؟"]) {
    const r = read("مطعم", context(first));
    ok(`an area said first («${first}») is kept for the topic that follows`, r.kind === "new" && r.query.includes("مطعم") && r.query.includes("السالمية"), show(r));
  }
  const sea = read("بحر", context("قهوة بالسالمية"));
  ok("«قهوة بالسالمية» then «بحر» is not turned into «بحر السالمية»", !(sea.kind === "new" && sea.query.includes("السالمية")), show(sea));

  console.log("\n── U16: who is coming ──");
  for (const msg of ["مع زوجتي", "مع أمي"]) ok(`«${msg}» narrows «مطعم»`, startsWith(read(msg, dinner), "مطعم"), show(read(msg, dinner)));
  ok("«طلعة مع زوجتي» with nothing on screen is a question", read("طلعة مع زوجتي", null).kind === "new");

  console.log("\n── U19: follow-ups in Latin letters ──");
  ok("«the second one» is the second", read("the second one", dinner).slug === dinner.shown[1], show(read("the second one", dinner)));
  for (const msg of ["another one", "more"]) ok(`«${msg}» is «غيره»`, read(msg, dinner).kind === "more", show(read(msg, dinner)));
  ok("«where is it?» is where", read("where is it?", dinner).kind === "where", show(read("where is it?", dinner)));
  ok("«cheaper» narrows by a word the order reads", startsWith(read("cheaper", dinner), "مطعم") && /رخص/.test(read("cheaper", dinner).query), show(read("cheaper", dinner)));
  ok("«salmiya» is the answer in السالمية", read("salmiya", dinner).area === "السالمية", show(read("salmiya", dinner)));
  ok("«more» with nothing on screen asks", read("more", null).kind === "ask", show(read("more", null)));

  console.log("\n── U27: a constraint said with «مو/بدون/غير», and a complaint ──");
  for (const msg of ["بدون شيشة", "بلا شيشة", "مو بالسالمية"]) ok(`«${msg}» narrows «مطعم»`, startsWith(read(msg, dinner), "مطعم"), show(read(msg, dinner)));
  const notSalmiya = withinAnswer(ask(read("مو بالسالمية", dinner).query ?? ""), dinner).slice(0, 4);
  ok("and the first four are not in السالمية", notSalmiya.length > 0 && notSalmiya.every((s) => bySlug.get(s).areaAr !== "السالمية"), notSalmiya.join(" "));
  const beach = context("بحر");
  ok("«غير المارينا» narrows the beaches", startsWith(read("غير المارينا", beach), "بحر"), show(read("غير المارينا", beach)));
  const cafes = context("قهوة", AUGUST_NOON);
  ok("«مو حر» is «داخلي»", read("مو حر", cafes).kind === "refine" && read("مو حر", cafes).query.includes("داخلي"), show(read("مو حر", cafes)));
  for (const msg of ["مو بعيد", "بعيد", "كم يبعد؟"]) {
    const r = read(msg, dinner);
    ok(`«${msg}» asks for the area`, r.kind === "ask" && r.what === "area", show(r));
  }
  for (const msg of ["غالي علي", "وايد غالي", "كلهم غاليين"]) {
    const r = read(msg, dinner);
    ok(`«${msg}» is «أرخص»`, r.kind === "refine" && /ارخص|أرخص/.test(r.query) && !/غالي/.test(r.added), show(r));
  }
  ok("«شي ثاني غير القهوة» after «قهوة» is a «no»", read("شي ثاني غير القهوة", cafes).kind === "reject", show(read("شي ثاني غير القهوة", cafes)));
  ok("«بدون شيشة» with nothing on screen is a question", read("بدون شيشة", null).kind === "new");

  console.log("\n── U30: a place named from the list on screen ──");
  // سوق شرق is put there: a mall whose name is an area's, which is what this is
  // about, and it has been shut since January 2026.
  const found = context("سوق");
  const souqs = { ...found, shown: [...new Set(["souq-sharq", ...found.shown])], ranked: [...new Set(["souq-sharq", ...found.ranked])] };
  const malls = context("مول");
  const onIt = (ctx, slug) => ctx.shown.includes(slug);
  ok("(سوق شرق and سوق المباركية are on screen after «سوق»)", onIt(souqs, "souq-sharq") && onIt(found, "souq-al-mubarakiya"), found.shown.join(" "));
  ok("«شرق» picks سوق شرق, not the area", read("شرق", souqs).kind === "pick" && read("شرق", souqs).slug === "souq-sharq", show(read("شرق", souqs)));
  const mub = read("المباركية", souqs);
  ok("«المباركية» picks سوق المباركية", mub.kind === "pick" && mub.slug === "souq-al-mubarakiya", show(mub));
  if (onIt(malls, "marina-mall")) {
    ok("«مارينا» after «مول» picks مارينا مول", read("مارينا", malls).slug === "marina-mall", show(read("مارينا", malls)));
    ok("«وين مارينا؟» is where it is", read("وين مارينا؟", malls).kind === "where" && read("وين مارينا؟", malls).slug === "marina-mall", show(read("وين مارينا؟", malls)));
  }
  ok("«السالمية» after «مول» is still the area", read("السالمية", malls).area === "السالمية", show(read("السالمية", malls)));
  ok("«شرق» with nothing on screen is a question", read("شرق", null).kind === "new");

  console.log("\n── U02 (c), U01: how many in the guide; a fact the guide does not hold ──");
  ok("«كم مكان عندكم بالكل؟» counts the guide", read("كم مكان عندكم بالكل؟", dinner).all === true, show(read("كم مكان عندكم بالكل؟", dinner)));
  ok("«كم مكان فيه؟» counts the answer", read("كم مكان فيه؟", dinner).kind === "count" && !read("كم مكان فيه؟", dinner).all, show(read("كم مكان فيه؟", dinner)));
  for (const msg of ["متى يفتح؟", "يبيله حجز؟", "فيه مواقف؟", "تحجز لي؟", "رقمهم؟"]) {
    const r = read(msg, dinner, dinner.shown[1]);
    ok(`«${msg}» is about the place pointed at`, r.kind === "pick" && r.slug === dinner.shown[1] && r.about === "facts", show(r));
    ok(`«${msg}» with nothing on screen asks what about`, read(msg, null).kind === "ask", show(read(msg, null)));
  }
  ok("«متى يفتح الثالث؟» is the third", read("متى يفتح الثالث؟", dinner).slug === dinner.shown[2], show(read("متى يفتح الثالث؟", dinner)));
  ok("«كم سعره؟» is still the price", read("كم سعره؟", dinner).price === true && !read("كم سعره؟", dinner).about);
  ok("«مكان مفتوح» is not a question about hours", read("مكان مفتوح", dinner).about === undefined, show(read("مكان مفتوح", dinner)));

  console.log("\n── U23: near the place on screen ──");
  const hamad = cafes.shown.find((s) => bySlug.get(s).areaAr === "السالمية");
  if (hamad) {
    for (const msg of ["وش قريب منه؟", "حواليه شنو؟"]) {
      const r = read(msg, cafes, hamad);
      ok(`«${msg}» asks about السالمية`, r.kind === "new" && r.query.includes("السالمية"), show(r));
    }
    const r = read("مطعم قريب منه", cafes, hamad);
    ok("«مطعم قريب منه» is restaurants in السالمية", r.kind === "new" && r.query.includes("مطعم") && r.query.includes("السالمية"), show(r));
  } else ok("(a café in السالمية is on screen)", false, cafes.shown.join(" "));
  ok("«قريب مني» still asks the area", read("قريب مني", cafes).what === "area");

  console.log("\n── U29: an area said another way ──");
  ok("«الراي» is the answer in الري", read("الراي", dinner).area === "الري", show(read("الراي", dinner)));

  console.log("\n── U28: what fits a narrowing goes first, and only a fit is called one ──");
  const fit = (slugs, added, tokensOf = () => []) =>
    fitFirst(slugs, added, (s) => ({ ...bySlug.get(s), tokens: tokensOf(s) }));
  const supper = context("عشا");
  const cheapFirst = fit(supper.shown, "أرخص");
  const minPrice = Math.min(...supper.shown.map((s) => bySlug.get(s).priceLevel));
  ok("«أرخص»: the cheapest band leads", cheapFirst && bySlug.get(cheapFirst.slugs[0]).priceLevel === minPrice, show(cheapFirst));
  ok("and it is said to fit", cheapFirst?.fits === true);
  const allDear = supper.shown.filter((s) => bySlug.get(s).priceLevel > minPrice);
  const none = fit(allDear, "للعيال");
  ok("a narrowing no place carries keeps the order and says no lead", none && none.fits === false && none.slugs.join() === allDear.join(), show(none));
  const kidsFirst = fit(["a-place", "b-place"].map(() => supper.shown[0]).slice(0, 1).concat(supper.shown.slice(1, 3)), "للعيال", (s) => (s === supper.shown[2] ? ["للعيال"] : []));
  ok("a thing-word goes to the place whose matched words hold it", kidsFirst?.slugs[0] === supper.shown[2] && kidsFirst.fits, show(kidsFirst));
  // Review of 9 December: «أرخص» moves the cheapest of what the answer was
  // about. A cheap place that does not hold the topic stays where it was.
  {
    const rows = { romantic: { priceLevel: 2, setting: "indoor", tokens: ["رومانسي"] }, cheap: { priceLevel: 1, setting: "indoor", tokens: [] } };
    const r = fitFirst(["romantic", "cheap"], "مو غالي", (s) => rows[s], "عشا رومانسي مو غالي");
    ok("«مو غالي» after «عشا رومانسي» keeps the romantic place first", r.slugs[0] === "romantic", show(r));
  }
  {
    const r = read("شيل السالمية", context("مطعم السالمية", JANUARY_EVENING));
    ok("«شيل السالمية» asks the question again without the area", r.kind === "new" && r.query === "مطعم", show(r));
  }
}

/*
 * 23 December: 190 replies as people type them under an answer. Two in three
 * were read as a new question, and the list was gone: «نظيف؟» fetched a beach,
 * «فيه نت؟» a house of mirrors, «والثاني شنو يقدم؟» an old hospital. A short
 * reply that asks for nothing new and points at the place is about it. Every
 * case here failed before, the rows marked «guard» aside.
 */
{
  const areas = areaIndex(places);
  const read = (msg, ctx, active = null) => readFollowUp(msg, ctx, active, areas, screenOf(ctx, (s) => bySlug.get(s)));
  const show = (r) => JSON.stringify(r);
  const dinner = context("مطعم", JANUARY_EVENING), cafes = context("قهوة", JANUARY_EVENING), sea = context("بحر"), museums = context("متحف"), malls = context("مول");
  const under = (name, ctx, rows) => {
    for (const [msg, test, active] of rows) {
      const r = read(msg, ctx, active);
      ok(`«${name}» → «${msg}»`, test(r), show(r));
    }
  };
  const itself = (at = 0) => (r, ctx = dinner) => r.kind === "pick" && r.slug === ctx.shown[at] && !r.about && !r.price;
  const first = (ctx) => (r) => itself()(r, ctx);
  const price = (at = 0) => (r) => r.kind === "pick" && r.price === true && r.slug === dinner.shown[at];
  const fact = (what, ctx = dinner, at = 0) => (r) => r.kind === "pick" && r.about === "facts" && r.what === what && r.slug === ctx.shown[at];
  const cheaper = (r) => r.kind === "refine" && r.query.startsWith("مطعم ") && /أرخص|ارخص/.test(r.query);
  const isNew = (r) => r.kind === "new";
  const is = (kind) => (r) => r.kind === kind;

  console.log("\n── about the place on screen: what is asked of it, of whom, whether it can be done there ──");
  under("مطعم", dinner, [
    ["يستاهل؟", first(dinner)], ["الأكل زين عندهم؟", first(dinner)], ["كم نجمة عليه؟", first(dinner)],
    // Nothing here says whether: it was the place's own line, and read as a yes.
    ["يوصلون للبيت؟", (r) => r.slug === dinner.shown[0] && r.asked === "يوصلون للبيت"],
    ["أي واحد أكبر؟", first(dinner)], ["حلو؟", first(dinner)],
  ]);
  under("قهوة", cafes, [["أقدر أدرس فيه؟", (r) => r.kind === "pick" && r.slug === cafes.shown[0]], ["القهوة زينة عندهم؟", first(cafes)], ["الجلسة برا ولا داخل؟", first(cafes)]]);
  under("بحر", sea, [["نظيف؟", fact(undefined, sea)], ["الماي بارد؟", fact(undefined, sea)], ["أقدر أسبح فيه؟", (r) => r.slug === sea.shown[0]], ["مسموح التصوير؟", (r) => r.slug === sea.shown[0]]]);
  under("متحف", museums, [["شنو تاريخه؟", first(museums)], ["عطيني تفاصيل أكثر", first(museums)], ["قولي لي عنه أكثر", first(museums)], ["يناسب الكبار بعد؟", fact(undefined, museums)]]);
  under("مطعم", dinner, [["حلو", (r) => r.kind === "social"]]);

  console.log("\n── the one it numbers, whatever else it says ──");
  under("مطعم", dinner, [
    ["والثاني شنو يقدم؟", itself(1)], ["خذيني على الثالث", itself(2)], ["خل نروح الثاني", itself(1)], ["الثالث والا الرابع؟", itself(2)],
    ["what about the third one", itself(2)], ["الثاني غالي؟", price(1)], ["والعاشر شنو يقدم؟", (r) => r.kind === "beyond" && r.at === 10],
  ]);

  console.log("\n── the one it names, or a question of its own ──");
  const named = dinner.shown.find((s) => s === "freej-swaileh");
  under("مطعم", dinner, [
    ["فريج صويلح نظيف؟", (r) => r.kind === "pick" && r.slug === named], ["فريج صويلح متى يفتح؟", (r) => r.about === "facts" && r.slug === named],
    // Guards: none of these is about the first restaurant on screen.
    ["المركز العلمي فيه أكل؟", isNew], ["الأفنيوز فيه سينما؟", isNew], ["فيه سينما بالأفنيوز؟", isNew], ["كم سعر الدخول للمركز العلمي؟", isNew],
    ["مطعم فيه شيشة", isNew], ["مكان فيه ألعاب", isNew], ["وين يبيعون ورد؟", isNew],
  ]);
  under("بحر", sea, [["الأفنيوز نظيف؟", isNew], ["أبي أتغدى", isNew]]);

  console.log("\n── a fact, said more ways ──");
  under("مطعم", dinner, [
    ["فيه موقف سيارات؟", fact("parking")], ["وين أوقف سيارتي؟", fact("parking")], ["يفتحون الجمعة؟", fact("hours")], ["الجمعة فاتح؟", fact("hours")],
    ["فاتح ٢٤ ساعة؟", fact("hours")], ["لأي ساعة فاتحين؟", fact("hours")], ["تعرفين رقمه؟", fact("phone")], ["حجزي لي طاولة", fact("booking")],
    ["is it open now", fact("hours")], ["do they have parking", fact("parking")], ["الثاني متى يسكر؟", fact("hours", dinner, 1)],
  ]);
  under("مطعم", dinner, [["كم تذكرته؟", (r) => r.price === true && r.what === "entry"], ["أسعارهم شلون؟", price()], ["كم أدفع تقريباً؟", price()]]);

  console.log("\n── «فيه…؟»: which of them has it, or that the guide does not say ──");
  under("مطعم", dinner, [["فيه شيشة؟", (r) => r.kind === "refine" && /شيشة/.test(r.added)], ["3ndhom shisha", is("refine")]]);
  under("قهوة", cafes, [["فيه نت؟", fact(undefined, cafes)], ["في نت؟", fact(undefined, cafes)], ["عندهم واي فاي؟", fact(undefined, cafes)]]);
  under("متحف", museums, [["فيه شيشة؟", fact(undefined, museums)], ["فيه مرشد؟", fact(undefined, museums)]]);
  {
    const dry = dinner.shown.findIndex((s) => !bySlug.get(s).shisha), wet = dinner.shown.findIndex((s) => bySlug.get(s).shisha);
    ok("(a restaurant with shisha and one without are on screen)", dry >= 0 && wet >= 0, dinner.shown.join(" "));
    ok("«فيه شيشة؟» of the one pointed at that has none: the guide does not say", fact(undefined, dinner, dry)(read("فيه شيشة؟", dinner, dinner.shown[dry])), show(read("فيه شيشة؟", dinner, dinner.shown[dry])));
    ok("…and of one that has it: that one, not a narrower list", itself(wet)(read("فيه شيشة؟", dinner, dinner.shown[wet])), show(read("فيه شيشة؟", dinner, dinner.shown[wet])));
  }

  console.log("\n── more of the same, cheaper, or narrower ──");
  under("مطعم", dinner, [
    ["بس هذول؟", is("more")], ["تعرفين شي أحسن؟", is("more")], ["شي مثله", is("more")], ["مطعم ثاني", is("more")], ["أماكن ثانية", is("more")],
    ["غيري الأماكن", is("more")], ["الأول جربته", is("more")], ["طيب غير الأول؟", is("more")], ["any other options", is("more")],
    ["ما عندي فلوس وايد", cheaper], ["غالي", cheaper], ["نبي واحد أرخص منه", cheaper], ["نفسه بس أرخص", cheaper],
    ["غالي؟", price()], ["هالمكان غالي؟", price()], ["is it expensive", price()],
  ]);
  under("قهوة", cafes, [["مثل الأول بس هادي", (r) => r.kind === "refine" && r.added === "هادي"], ["طيب والعشا؟", isNew]]);
  under("عيال", context("عيال"), [["داخلي أحسن", (r) => r.kind === "refine" && r.added === "داخلي"]]);

  /* Each reply rule was taken out in turn, and these are the replies for the
     twenty nothing here would have missed. */
  console.log("\n── the rest of the rules, by the reply that needs each ──");
  under("مطعم", dinner, [
    ["ليش هذا؟", first(dinner)], ["ليش اخترتيه؟", first(dinner)], ["شنو أحسن شي عندهم آكله؟", first(dinner)], ["زحمة هناك؟", first(dinner)],
    ["أبي أرسله لربعي", first(dinner)], ["شنو قلت؟", first(dinner)], ["عيد ما سمعت", first(dinner)], ["شنو الفرق بينهم", first(dinner)],
    ["فاتح ولا لا؟", fact("hours")], ["بكم الأكل فيه؟", price()], ["شوق شرايج؟", first(dinner)], ["شرايك بالثاني؟", itself(1)],
    ["كل مرة نفس الأماكن", is("more")], ["عندج شي ثاني؟", is("more")], ["عطني غير هالأماكن", is("more")], ["كم مكان عندج؟", is("count")],
    ["لا هذا ولا هذا", is("reject")], ["لا أبي بحر", (r) => isNew(r) && r.query === "أبي بحر"], ["وبعدها وين نروح؟", (r) => isNew(r) && r.query === "وين نروح"],
  ]);
  under("متحف", museums, [["كم ياخذ وقت؟", first(museums)]]);
  under("مول", malls, [["متى أخف زحمة؟", first(malls)], ["أي واحد فيه سينما؟", (r) => r.kind === "refine" && r.added === "سينما"]]);
  under("قهوة", cafes, [["أقصد مطعم مو كافيه", isNew], ["والجو حر؟", (r) => r.kind === "refine" && r.added === "داخلي"], ["طيب إذا مطر؟", (r) => r.kind === "refine" && r.added === "داخلي"]]);

  console.log("\n── five more, off 22 fresh replies read once ──");
  under("مطعم", dinner, [
    ["أبي أقرب واحد لبيتي", (r) => r.kind === "ask" && r.what === "area"], ["لا أبي بنفس المنطقة", (r) => r.kind === "refine" && r.area === bySlug.get(dinner.shown[0]).areaAr],
    ["أي شي غير المطاعم", is("reject")], ["ما أعرف أي واحد أختار", first(dinner)], ["محتار أيهم أختار", first(dinner)],
    // How many are coming: asked of the place, and not looked for.
    ["وإذا كنا عشرين؟", first(dinner)], ["لعشرة أشخاص؟", first(dinner)], ["احنا ١٢ شخص", first(dinner)],
  ]);
  ok("«احنا عشرة» with nothing on screen is a question", read("احنا عشرة", null).kind === "new", show(read("احنا عشرة", null)));
  under("عيال", context("عيال"), [["خلنا نشوف شي داخلي", (r) => r.kind === "refine" && r.added === "داخلي"]]);

  console.log("\n── a thing it is asked to be or to have, that the guide does not say ──");
  // Seen in a picture of the chat: «فيه شيشة؟», asked of the one place on screen,
  // was answered «ما عندي ساعات دوامه ولا رقمه», and «نظيف؟» «جرّب» the place again.
  for (const [msg, asked] of [
    ["فيه نت؟", "فيه نت"], ["عندهم بلياردو؟", "عندهم بلياردو"], ["هل فيه بلياردو؟", "فيه بلياردو"], ["نظيف؟", "نظيف"], ["أكلهم لذيذ؟", "أكلهم لذيذ"], ["is it clean?", ""],
    ["يناسب الكبار؟", "يناسب الكبار"], ["أقدر ألعب بلياردو فيه؟", ""],
  ]) {
    const r = read(msg, dinner);
    const place = bySlug.get(dinner.shown[0]);
    const line = factParts(r, place)?.[0].text ?? "";
    ok(`«${msg}» is answered with what was asked`, r.slug === place.slug && line === `${place.nameAr}: ما أدري${asked ? ` إذا ${asked}` : ""} — اللي عندي عنه بصفحته.`, `${show(r)} ${line}`);
  }
  /* …asked of the one it numbers or names, with a «و» in front, or of the people
     who run it. None was seen to ask, and «جرّب ميس الغانم» sounded like a yes. */
  {
    const nth = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس"];
    const without = dinner.shown.findIndex((s) => !bySlug.get(s).shisha);
    const having = dinner.shown.findIndex((s) => bySlug.get(s).shisha);
    const said = (msg, i) => factParts(read(msg, dinner), bySlug.get(dinner.shown[i]))?.[0].text ?? null;
    const unsaid = (i, asked) => `${bySlug.get(dinner.shown[i]).nameAr}: ما أدري إذا ${asked} — اللي عندي عنه بصفحته.`;
    ok("fixture: one of the first five has shisha, and one has not", without >= 0 && without < 5 && having >= 0 && having < 5, `${without} ${having}`);
    for (const [msg, i, asked] of [
      [`${nth[without]} فيه شيشة؟`, without, "فيه شيشة"], [`و${nth[without]} عندهم بلياردو؟`, without, "عندهم بلياردو"],
      [`${bySlug.get(dinner.shown[without]).nameAr} فيه شيشة؟`, without, "فيه شيشة"], [`${bySlug.get(dinner.shown[without]).nameAr} أكلهم لذيذ؟`, without, "أكلهم لذيذ"],
      [`${bySlug.get(dinner.shown[without]).nameAr} فيه مواقف للمعاقين؟`, without, "فيه مواقف للمعاقين"],
      ["وعندهم نت؟", 0, "عندهم نت"], ["يوصلون للبيت؟", 0, "يوصلون للبيت"], ["يقبلون كي نت؟", 0, "يقبلون كي نت"], ["ويوصلون؟", 0, "يوصلون"],
    ]) ok(`«${msg}» is answered with what was asked of it`, read(msg, dinner).slug === dinner.shown[i] && said(msg, i) === unsaid(i, asked), `${show(read(msg, dinner))} ${said(msg, i)}`);
    // The gold is what is asked about, not the selling.
    const souqs = context("سوق");
    const gold = souqs.shown.slice(0, 5).findIndex((s) => [...bySlug.get(s).tagsAr, ...bySlug.get(s).highlightsAr, bySlug.get(s).descriptionAr].join(" ").includes("ذهب"));
    const sold = gold < 0 ? null : read(`${nth[gold]} يبيعون ذهب؟`, souqs);
    ok("guard: a souq with gold in its words is said to sell it", sold?.kind === "pick" && sold.slug === souqs.shown[gold] && !sold.about, show(sold ?? {}));
    for (const [msg, i] of [[`${nth[having]} فيه شيشة؟`, having], [`${bySlug.get(dinner.shown[having]).nameAr} فيه شيشة؟`, having], ["شنو يقدمون؟", 0], ["كم نجمة؟", 0]])
      ok(`«${msg}» is answered with the place`, read(msg, dinner).kind === "pick" && read(msg, dinner).slug === dinner.shown[i] && said(msg, i) === null, `${show(read(msg, dinner))} ${said(msg, i)}`);
  }
  under("مول", malls, [["فيه مكان حق السيارات؟", fact("parking", malls)], ["عندهم مكان للسيارة؟", fact("parking", malls)], ["فيه سينما بالأفنيوز؟", (r) => r.kind === "pick" && r.slug === "the-avenues" && !r.about]]);
  for (const msg of ["متى يفتح؟", "رقمهم؟"]) ok(`guard: «${msg}» keeps the line for hours and phones`, factParts(read(msg, dinner), bySlug.get(dinner.shown[0]))?.[0].text === FACT_NOTE(bySlug.get(dinner.shown[0]).nameAr), show(read(msg, dinner)));
  for (const msg of ["حلو؟", "يستاهل؟"]) ok(`guard: «${msg}» is his to say`, factParts(read(msg, dinner), bySlug.get(dinner.shown[0])) === null, show(read(msg, dinner)));

  console.log("\n── where it is, and how far ──");
  const where = (r) => r.kind === "where" && r.slug === dinner.shown[0];
  under("مطعم", dinner, [["وين صايرين؟", where], ["ودني له", where], ["how do i get there", where], ["wen makana", where]]);
  under("مول", malls, [["كم يبعد عن السالمية؟", (r) => r.kind === "where"]]);
}

console.log(`\n${counts.pass} passed, ${fails.length} failed`);
if (fails.length) process.exit(1);
