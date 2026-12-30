#!/usr/bin/env node
/**
 * Generates the Flutter app's search corpus and its parity fixtures.
 *   npm run flutter:search     (add --check to diff without writing)
 *
 * The native search is a hand port of `src/lib/search.ts`'s ALGORITHM —
 * tokenise, expand, score — but none of its DATA is typed twice. The documents
 * the index is built from (`buildDocs`), the synonym table, the stopwords and
 * the «elsewhere in Kuwait» list are all read out of the real module, so a
 * synonym added on the web tomorrow reaches the app on the next run instead of
 * the next time somebody remembers. Since 23 December the same is true of how a
 * question is READ — what is said to a person, what a question is for, what a
 * short reply to سالم means (social.ts, answer-order.ts, answer-wants.ts,
 * salem-followup.ts): some eighty word lists and patterns, each of which had
 * been copied into Dart by hand.
 *
 * What the port cannot inherit is behaviour, so this also records the web
 * engine's own answers for a few hundred queries to
 * `flutter_app/test/fixtures/search_parity.json`. The Dart test replays them
 * and demands the same slugs in the same order with the same scores; that is
 * the oracle, and it is the only thing that makes «a faithful port» a
 * measured claim rather than a hope.
 */
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHECK = process.argv.includes("--check");
const DATA = (name) => join(ROOT, "flutter_app/lib/data", name);
const DART = DATA("search_data.g.dart");
const FIXTURE = join(ROOT, "flutter_app/test/fixtures/search_parity.json");
/* The questions and chat messages the web's red-first assertions of 2 December
   ask with — harvested once from those suites — so every new reading (the
   typed spelling and its guess mark, the named place, the area rule, the
   chat's spellings, positions, facts and constraints) is replayed in Dart and
   not only the readings the lists above happened to cover. `asked` and
   `replies` are those of 23 December; the first at two clocks, because it is
   the reading that is new and the fixture is 5MB. */
const UNDERSTAND = JSON.parse(readFileSync(join(ROOT, "flutter_app/test/fixtures/understand_cases.json"), "utf8"));

const tmp = mkdtempSync(join(tmpdir(), "wain-flutter-search-"));
const entry = join(tmp, "entry.ts");
/* The reader's lists are private to their modules, and nothing on the site
   reads one from outside. So each module is read from a copy that hands them
   over, rather than exporting eighty names for this script. A name that is
   renamed there stops this run. */
const LISTS = {
  "search.ts": ["READ_AS", "ENDS", "KEYS", "ALONE", "COUNTED", "BORED"],
  "social.ts": ["SOCIAL_PHRASES", "VOCATIVE", "AROUND", "SILENT", "PRIORITY", "DISTRESS", "NOT_OURS", "PRAISE", "GIRLS", "ONE_THING"],
  "answer-order.ts": [
    "ASKS_OUTSIDE", "ASKS_INSIDE", "ASKS_PART", "PART_OF_BEST", "ASKS_CHEAP", "DEAR", "HOURS", "OUTING_AT", "NIGHT_OUT",
    "WEATHER", "COUNTRY", "EITHER", "OPEN_AIR", "HAS_IT", "NO_THING", "MALL",
  ],
  "answer-wants.ts": ["FACTS", "WITH_IT", "OPENING", "CAR_SPOT", "DAY", "ABOUT_A_PLACE", "CAFE_TAGS", "TRENDS"],
  "salem-followup.ts": [
    "FILLER", "MORE", "WHERE", "ORDINALS", "ORDINAL_FILLER", "NEXT", "PREV", "CARDINAL", "LAST", "BEST", "PRICE", "HOW",
    "NEAR", "NEAR_FILLER", "REFINERS", "ALIAS", "CLITICS", "COUNT_ASK", "COUNT_NOUN", "COUNT_WORDS", "NEGATORS_CHAT",
    "WANT", "NOT_THIS", "WRONG", "DEAR", "OPPOSITE", "THERE_IS", "FACT_FILLER", "THEN", "NEAR_IT", "CONSTRAIN", "UNSAY",
    "WITHOUT_THING", "COMPLAINT", "FAR", "AREA_LEAD", "GUIDE", "KINDS", "NOT_A_NAME", "DEAR_ASK", "ASKING", "SOFT",
    "FIT", "SEE", "HAS", "OUTSIDE_BAD", "GOING", "SEA", "DINNER", "CAFE", "IT", "ITS", "THEY", "DO_THEY", "CAN", "SEEN", "JUDGED", "CHOICE",
    "HAS_IT", "ABOUT_IT", "BEEN", "BEEN_VERB", "SAME", "IS_THERE_MORE", "WAY", "DEAR_SAID", "QUESTION", "BROKE",
    "AREA_ALIAS", "ASK_GROUPS", "PARTS", "MOOD", "GROUP", "SUPPOSE",
  ],
};
const lists = Object.entries(LISTS).map(([file, names], i) => {
  const copy = join(tmp, file);
  writeFileSync(copy, `${readFileSync(join(ROOT, "src/lib", file), "utf8")}\nexport const LISTS = { ${names.join(", ")} };\n`);
  return `export { LISTS as LISTS_${i} } from ${JSON.stringify(copy)};\n`;
});
writeFileSync(
  entry,
  lists.join("") +
    `export * from ${JSON.stringify(join(ROOT, "src/lib/search.ts"))};\n` +
    `export { places, categories } from ${JSON.stringify(join(ROOT, "src/lib/places.ts"))};\n` +
    // The answer's order and words ride on the search, so they are replayed
    // with it: same documents, same hits, then the same first place and the
    // same sentences.
    `export { answerOrder, readQuestion } from ${JSON.stringify(join(ROOT, "src/lib/answer-order.ts"))};\n` +
    `export { GOOGLE_FIGURES } from ${JSON.stringify(join(ROOT, "src/lib/place-reviews.ts"))};\n` +
    `export { answerParts } from ${JSON.stringify(join(ROOT, "src/lib/voice-lines.ts"))};\n` +
    // سالم's memory reads a short reply against the last answer, folding words
    // with this same search's `normalise` — so it is replayed with it too.
    `export { readFollowUp, nextPlaces, followUpChips, withinAnswer, areaIndex, screenOf, fitFirst, elsewhereNamed, factParts } from ${JSON.stringify(join(ROOT, "src/lib/salem-followup.ts"))};\n` +
    // سالم's typing help checks every offer by asking the chat's own answer
    // path what it would show, so it is replayed on the same search.
    `export * as Sug from ${JSON.stringify(join(ROOT, "src/lib/salem-suggest.ts"))};\n`
);
const bundle = join(tmp, "entry.mjs");
execSync(
  `npx -y esbuild ${JSON.stringify(entry)} --bundle --format=esm ` +
    `--alias:@=${JSON.stringify(join(ROOT, "src"))} --outfile=${JSON.stringify(bundle)} --log-level=error`,
  { cwd: ROOT, stdio: "pipe" }
);
const S = await import(pathToFileURL(bundle).href);
rmSync(tmp, { recursive: true, force: true });

const dq = (s) => "'" + String(s).replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, "\\n").replace(/\$/g, "\\$") + "'";
const list = (a) => `[${a.map(dq).join(", ")}]`;
/** A web table as Dart writes it. \`pairs\`: rows of two are records. */
const lit = (v, pairs) =>
  v == null ? "null"
  : typeof v === "string" ? dq(v)
  : typeof v !== "object" ? String(v)
  : v instanceof RegExp
    ? `RegExp(${dq(v.source)}${v.flags.includes("i") ? ", caseSensitive: false" : ""}${v.flags.includes("u") ? ", unicode: true" : ""})`
  : v instanceof Set ? `{${[...v].map((x) => lit(x)).join(", ")}}`
  : Array.isArray(v) ? `[${v.map((x) => (pairs ? `(${x.map((y) => lit(y)).join(", ")})` : lit(x))).join(", ")}]`
  : `{${(v instanceof Map ? [...v] : Object.entries(v)).map(([k, x]) => `${lit(k)}: ${lit(x)}`).join(", ")}}`;
const camel = (s) => s.toLowerCase().replace(/_(\w)/g, (_, c) => c.toUpperCase());
/** One table, with its Dart type: a pattern cannot be a constant. */
const table = (name, type, v) => `${type.includes("RegExp") ? "final" : "const"} ${type} ${name} = ${lit(v, type.includes("("))};`;
const typeOf = (v) =>
  v instanceof RegExp ? "RegExp"
  : v instanceof Set ? "Set<String>"
  : v instanceof Map ? `Map<String, ${typeof [...v.values()][0] === "number" ? "int" : "String"}>`
  : v[0] instanceof RegExp ? "List<RegExp>"
  : v[0] instanceof Set ? "List<Set<String>>"
  : "List<String>";
const listsOf = (file) => S[`LISTS_${Object.keys(LISTS).indexOf(file)}`];

const docs = S.buildDocs(S.places);
const docRows = docs
  .map(
    (d) => `  SearchDoc(
    id: ${dq(d.id)},
    kind: ${dq(d.kind)},
    title: ${dq(d.title)},
    subtitle: ${dq(d.subtitle)},
    url: ${dq(d.url)},${d.category ? `\n    category: ${dq(d.category)},` : ""}${d.area ? `\n    area: ${dq(d.area)},` : ""}
    keywords: const ${list(d.keywords)},
    body: ${dq(d.body)},
  )`
  )
  .join(",\n");

const synRows = Object.entries(S.SYNONYMS)
  .map(([k, v]) => `  ${dq(k)}: ${list(v)},`)
  .join("\n");
const tableRows = (t) =>
  Object.entries(t)
    .map(([k, v]) => `  ${dq(k)}: ${list(v)},`)
    .join("\n");

const READ = listsOf("search.ts");
const dartOut = `// GENERATED by scripts/gen-flutter-search.mjs from src/lib/search.ts.
// Do not edit: run \`npm run flutter:search\`.
library;

import 'search_doc.dart';

/// Exactly what \`buildDocs(places)\` returns on the web, in the same order.
final List<SearchDoc> kSearchDocs = [
${docRows},
];

/// \`SYNONYMS\` as written (un-normalised); search.dart folds the keys at load,
/// the way the web does.
const Map<String, List<String>> kSynonyms = {
${synRows}
};

const Set<String> kStopwords = {${[...S.STOP].map(dq).join(", ")}};

/// Already tokenised — the web builds this set through \`tokenize\`.
const Set<String> kElsewhereInKuwait = {${[...S.ELSEWHERE_IN_KUWAIT].map(dq).join(", ")}};

// How a query is read before it is scored — \`readQuery\` on the web. All as
// written; search.dart folds them at load the way the web does.
const List<String> kFiller = ${list(S.FILLER)};
const List<String> kNegators = ${list(S.NEGATORS)};
const List<String> kWantWords = ${list(S.WANT_WORDS)};
const Map<String, List<String>> kAntonyms = {
${tableRows(S.ANTONYMS)}
};
const Map<String, List<String>> kRewrite = {
${tableRows(S.REWRITE)}
};
const List<List<String>> kElsewherePhrases = [${S.ELSEWHERE_PHRASES.map(list).join(", ")}];

/// \`GOING_OUT\` — a question made of these and filler has no topic, and is
/// answered with the hour's default pick (answer_order.dart).
const List<String> kGoingOut = ${list(S.GOING_OUT)};
const List<String> kNearWords = ${list(S.NEAR_WORDS)};
/// \`WHEN_WORDS\` and \`COMPANY_WORDS\`: dropped from a query (search.ts says why).
const List<String> kWhenWords = ${list(S.WHEN_WORDS)};
const List<String> kCompanyWords = ${list(S.COMPANY_WORDS)};

/// \`NEAREST\` and \`NOT_HERE\`: what the guide lacks, with its nearest kind or
/// with nothing like it. \`SOUNDS\`: Arabic on a Latin keyboard.
${table("kNearest", "Map<String, String>", S.NEAREST)}
${table("kNotHere", "List<String>", S.NOT_HERE)}
${table("kSounds", "Map<String, String>", S.SOUNDS)}

/// The sentence before its words (\`READ_AS\`), each with what it is read as;
/// \`$1\` in that is the pattern's own group.
${table("kReadAs", "List<(RegExp, String)>", READ.READ_AS)}
${table("kEnds", "List<String>", READ.ENDS)}
${table("kKeys", "List<String>", READ.KEYS)}
${table("kAlone", "Map<String, List<String>>", READ.ALONE)}
${table("kCounted", "RegExp", READ.COUNTED)}
${table("kBored", "RegExp", READ.BORED)}

/// \`GOOGLE_FIGURES\` from place-reviews.ts: secondhand ratings that may ORDER
/// near-equal matches and may never be shown. (rating, count or null,
/// corroborated).
const Map<String, (double, int?, bool)> kGoogleFigures = {
${Object.entries(S.GOOGLE_FIGURES)
  .map(([k, f]) => `  ${dq(k)}: (${Number.isInteger(f.rating) ? f.rating.toFixed(1) : f.rating}, ${f.count ?? "null"}, ${f.corroborated}),`)
  .join("\n")}
};
`;

const readerFile = (from, about, body) => `// GENERATED by scripts/gen-flutter-search.mjs from ${from}.
// Do not edit: run \`npm run flutter:search\`.

/// ${about}
/// Folded, and named as the web names them.
library;

${body.join("\n")}
`;
const plainTables = (file, types = {}) =>
  Object.entries(listsOf(file)).map(([name, v]) => table(camel(name), types[name] ?? typeOf(v), v));
const said = listsOf("social.ts");
const readerFiles = {
  "social_data.g.dart": readerFile("src/lib/social.ts", "What is said to a person and not to a search box, as social_reader.dart reads it.", [
    "import 'social_act.dart';\n",
    "/// Every phrase, and the ones derived from it: said to a woman, to several.",
    `const Map<String, SocialAct> socialPhrases = {${[...said.SOCIAL_PHRASES].map(([k, act]) => `${dq(k)}: SocialAct.${act}`).join(", ")}};`,
    `const int longestPhrase = ${Math.max(...[...said.SOCIAL_PHRASES.keys()].map((k) => k.split(" ").length))};`,
    `const Set<SocialAct> silent = {${[...said.SILENT].map((a) => `SocialAct.${a}`).join(", ")}};`,
    `const List<SocialAct> priority = [${said.PRIORITY.map((a) => `SocialAct.${a}`).join(", ")}];`,
    ...["VOCATIVE", "AROUND", "NOT_OURS", "DISTRESS", "PRAISE", "GIRLS", "ONE_THING"].map((n) => table(camel(n), typeOf(said[n]), said[n])),
  ]),
  "answer_data.g.dart": readerFile("src/lib/answer-order.ts and answer-wants.ts", "What a question asks of its answer (answer_order.dart, answer_wants.dart).", [
    ...plainTables("answer-order.ts", {
      OUTING_AT: "List<(int, Set<String>)>",
      ASKS_PART: "List<(String, Set<String>)>",
      PART_OF_BEST: "Map<String, RegExp>",
    }),
    ...plainTables("answer-wants.ts", {
      FACTS: "List<(String, RegExp)>",
      ABOUT_A_PLACE: "List<(String, RegExp)>",
      CAFE_TAGS: "List<(String, RegExp)>",
      TRENDS: "List<(String?, RegExp)>",
      WITH_IT: "Map<String, RegExp>",
    }),
  ]),
  "followup_data.g.dart": readerFile("src/lib/salem-followup.ts", "The words of a short reply to سالم (salem_followup.dart).", plainTables("salem-followup.ts", {
    ASK_GROUPS: "List<(Set<String>, Set<String>)>",
  })),
};

// ── fixtures ───────────────────────────────────────────────────────────────
const names = S.places.map((p) => p.nameAr);
const plausible = ["شاورما","بيتزا","سينما","مقهى","جيم","صيدلية","مستشفى","بنك","حلويات","ايس كريم","سوشي","برجر","دجاج","عصير","فطور","سهرة","رومانسي","هدوء","واي فاي","مواقف","عوائل","شباب","رخيص","فخم","بحر","صحراء","تخييم","مشي","رياضة","أطفال","كتب","ملابس","عطور","ذهب","موبايل"];
const shisha = ["شيشة","شيشه","نرجيلة","أرجيلة","معسل","حقة","shisha","sheesha","hookah"];
const phrases = [
  "قهوة","كافيه","كافيه بالسالمية","شاطئ في الفحيحيل","أماكن في الجهراء","وين نتعشى","أبي أتغدى","أتقهوى",
  "طلعة بالصيف","مكان بارد","برا بالشتاء","مارينا كريسنت","chai","cafe","cafes","kids","seafood","cheap",
  "مچبوس","مجبوس","كبسة","چاي","چا\u06cc","\u06a9ر\u06a9","سمچ","أسواق","مولات","متاحف","مطعم عايلة","وين أطلع","متحف قديم",
  "السالمية","حولي","الخيران","اليران","المباركيه","المُباركية","أبراج","برج","ريوق","غبقة","كشتة","هيل","ونسة",
  "ببلاش","انستقرام","فيو","شلة","أثري","ربع","مع الربع","عيال","الجو حار","الجو حار والعيال بالسالمية",
  "بالسالمية","وبحر","للعيال","بالمول","مطعم سمك","أكل كويتي","مطاعم","تسوق","مول","سوق","حديقة","حدائق",
  "كافي","كوفي","شاي","كرك","سباحه","غروب","تصوير","إطلالة","رخيص وقريب","أحسن تقييم","الأعلى تقييماً",
  "قق","ق","","   ","the","في","أبراج الكويت","kuwait towers","Gulf Road Cafés","gulf road cafes","café",
  "Café","١٢٣","فندق","صيدلية بالسالمية","سوق شرق","شرق","مسجد","المسجد الكبير","شارع سالم المبارك",
  "الروضة","بيان","خيطان","سلوى","مشي داخلي","ممشى","تمشية","ألعاب","نلعب","الجزيرة الخضراء","فيلكا",
  // The 1 October synonym batch: one of each kind it added, so the Dart port
  // replays the new table rather than only the old one.
  "مكان يونس","وين اسهر الليلة","وين اودي اهلي","ابي شي ونيس","ارخص مكان","على البلاش","شي على قد الحال",
  "بروحي","مع خطيبتي","مع البنات","مع اليهال","مع الصغار","مع زوجتي","الفجر","الويكند","عصرية","اخر الليل",
  "ايسكريم","كباب","هامور مشوي","ودي اطلع البر","عشا على البحر","بيتش","بيت","ثري سكستي","سكستي","ذا افنيوز",
  "family restaurant","breakfast","dinner","desert","cinema","sunset","romantic dinner","ice cream","summer",
  "air conditioned","tonight","pizza","burger","for a date",
  // How a question is read (readQuery): none of the cases above has a
  // negator, a glued pair or a held letter, so without these the Dart port of
  // that half would replay green and prove nothing.
  "مو غالي","شي مو غالي","مطعم مو غالي","بدون شيشة","بلا شيشة","مو برا","مو داخلي","مكان مو زحمة",
  "شي ما فيه زحمة","ما ابي مول","مطعم بدون حجز","مكان غير البحر","مو مكلف","بدون فلوس","ما عندي فلوس",
  "قهوة مو بالمول","مكان مو طبيعي","not expensive","no shisha","ما","مو",
  "مطعم بالجهراء","مطعم بالجهرا","كافيه بسلوى","ماكو شي بالجهراء","صباح السالم","سعد العبدالله",
  "شاطئ في مبارك الكبير","مول بالأحمدي","مدينة صباح الأحمد البحرية","صباح",
  "ابيييي بحرررر","مارينا مووول","شاورمااا","مطاعممم","مطعمسمك","سوقالمباركية","سالمهي",
  "حر وايد","على","وين","ابي","أبي أطلع","وين نطلع","وين اودي اهلي","أكل حار","مشي","رياضة",
];
const before = [...new Set([...names, ...plausible, ...shisha, ...phrases, ...UNDERSTAND.questions])];
const queries = [...new Set([...before, ...UNDERSTAND.asked])];
const index = S.buildIndex(S.places);
/* The answer, at four Kuwait clocks: a winter afternoon, a summer afternoon,
   a summer night, a winter morning. The hits are the place hits /search asks
   for (limit 40), so the order and the words the app gives can be checked
   against the web's rather than against a reading of it. */
const answerQueries = [
  ...before.filter((_, i) => i % 3 === 0),
  "قهوة", "قهوة هادية", "مطعم رخيص", "مطعم مو غالي", "مطعم غالي فخم", "مطعم كويتي", "وين أتعشى", "عيال",
  "بحر", "عشا على البحر", "قهوة على البحر", "سهرة", "وين اسهر", "ملاهي", "بر", "مكان للبنات", "مطعن",
  "سائح أول مرة بالكويت", "جمعة الصبح", "سوق السمك", "وين أروح الحين", "وين نطلع", "زهقان", "ملل", "وين",
  // «داخلي» is a constraint in any month (3 October, سالم's chip).
  "قهوة داخلي", "مطعم داخلي", "مكان مكيف", "بحر داخلي", "قهوة مكيّفة رخيصة",
  // The hour asked for (8 October): «فطور» was answered «روح بالليل».
  "فطور", "وين أفطر", "ريوق", "وين أتغدى", "غدا", "عشا", "وين نتعشى", "الصبح", "سهرة الليلة", "فطور وعشا",
  // What is said around a question, and friends with «my» on them.
  "والله زهقان", "يلا وين نروح", "أبي قهوة لو سمحت", "قريب مني", "مع ربعي", "وين أروح مع خوياي",
  "kahwa", "ba7ar", "mat3am",
  // Read off a battery against the live build (8 October): what is said to a
  // person, «قريب مني», a part of Kuwait with nothing in it, a word the place
  // did not answer, camping, the outing, an area alone, the morning places.
  "السلام عليكم", "هلا", "شكراً", "مشكور", "مين أنت", "يا شوق شلونك", "مع السلامة", "لا", "تمام",
  "هلا، أبي قهوة", "صباح الخير وين أفطر", "السلام عليكم أبي بحر", "شكراً وين أتعشى",
  "قريب مني", "وين أقرب مكان", "شي قريب", "مطعم بالجهراء", "الجهراء", "كافيه بسلوى", "صباح السالم",
  "مطعم ياباني", "شاطئ في الفحيحيل", "تخييم", "كشتة", "طلعة مع العيال", "طلعة", "أبي طلعة",
  "السالمية", "حولي", "بالسالمية", "شي رخيص", "سوق الجمعة", "مكان هادي", "العيال",
  // 14 October: a thanks, a welcome or a nod is said to a person on /search too.
  "يعطيك الصحة", "مشكورين", "الله يحفظك", "حياك الله", "ابشر", "خلاص", "يلا", "ما شاء الله", "ما فهمت",
  ...UNDERSTAND.questions,
];
const clocks = [{ month: 0, hour: 14 }, { month: 7, hour: 14 }, { month: 7, hour: 21 }, { month: 0, hour: 8 }];
const bySlug = new Map(S.places.map((p) => [p.slug, p]));
const answers = [];
const everyClock = new Set(answerQueries);
for (const q of new Set([...everyClock, ...UNDERSTAND.asked])) {
  for (const clock of everyClock.has(q) ? clocks : [clocks[1], clocks[3]]) {
    // As /search asks (8 October): the engine is given the question as
    // `readQuestion` reads it, and what `answerOrder` reads beside the order
    // — a social act, «قريب مني», a part of Kuwait with nothing in it, a
    // word the place named did not answer — rides through to the answer.
    const read = S.readQuestion(q);
    const hits = read.social ? [] : S.search(read.query, index, { limit: 40, kinds: ["place"] });
    const ordered = S.answerOrder(q, hits, index, S.places, clock);
    const found = ordered.hits.map((h) => bySlug.get(h.doc.id.slice(6))).filter(Boolean);
    const parts = S.answerParts(ordered.hits, found, {
      ...clock, special: ordered.special, opener: ordered.opener, missed: ordered.missed, wants: ordered.wants,
    });
    answers.push({
      q,
      month: clock.month,
      hour: clock.hour,
      query: read.query,
      fallback: ordered.fallback,
      special: ordered.special ?? null,
      opener: ordered.opener ?? null,
      missed: ordered.missed ?? null,
      ...(ordered.wants ? { wants: ordered.wants } : {}),
      slugs: found.map((p) => p.slug),
      parts: parts.map((p) => [p.key ?? null, p.text, !!p.note]),
    });
  }
}
/* سالم's memory: for a few first questions at two clocks, what the chat
   remembers (the place hits /salem's free answer orders — search limit 40,
   every kind, then answerOrder), the chips under that answer, «غيره», and how
   every short reply is read against it — including the narrowed question's
   own answer, so «أرخص» is replayed as a change to the list, not only as a
   word that was recognised. */
const chatRanked = (q, clock) =>
  S.answerOrder(q, S.search(q, index, { limit: 40 }), index, S.places, clock)
    .hits.filter((h) => h.doc.kind === "place")
    .map((h) => h.doc.id.slice(6))
    .filter((s) => bySlug.has(s));
const followMessages = [
  "أرخص", "وأرخص", "بس داخلي", "داخلي", "للعيال", "مو غالي", "على البحر", "بالليل", "عيال وأرخص",
  "غيره", "عطني غيرها", "شي ثاني", "ثاني", "زود",
  "الثاني", "رقم ٣", "رقم 2", "الأول", "الأخير", "خلنا ناخذ الثالث", "رقم ٩",
  "وين بالضبط؟", "وينه", "الموقع", "وين", "طيب",
  "وين أتعشى", "أبي مطعم بحري بالسالمية الليلة", "سوق المباركية", "قهوة", "شكراً", "",
  // What is said to a person (8 October): answered, never searched.
  "السلام عليكم", "هلا", "هلا والله", "مرحبا", "صباح الخير", "مساء الخير", "شلونك", "شلونك اليوم؟",
  "شكرا", "مشكور", "يعطيك العافية", "مين أنت؟", "شنو اسمك", "انت شوق؟", "شنو تقدر تسوي؟", "مع السلامة",
  "باي", "تمام", "اوكي", "لا", "لا شكرا", "👍", "؟", "يا سالم", "والله",
  // …and in front of a question, or behind one.
  "السلام عليكم أبي قهوة", "هلا، وين أتعشى؟", "صباح الخير وين أفطر", "شكراً، وين الثاني؟",
  "قهوة لو سمحت", "أرخص يا سالم", "مين أنت؟ أبي بحر", "لا أبي شي مو غالي", "يلا وين نروح", "وين نروح",
  "والله زهقان",
  // Where you are is not known; a position, a price, the best; two at once.
  "قريب مني", "وين أقرب واحد", "الأقرب", "وين الثاني؟", "وين الأخير", "أحسن واحد", "كم سعره؟",
  "كم سعر الأول؟", "غيره أرخص", "عطني غيرها للعيال",
  // An area, after an answer.
  "السالمية", "بالسالمية", "في حولي", "سالمية", "مدينة الكويت", "بالجهراء",
  // 14 October, off a replay of the free chat: thanks, welcomes and nods; a
  // «no» to the answer, and the negations that still narrow or swap; a count;
  // a position past the end; «ما فيه…؟» as a question.
  "يعطيك الصحة", "الله يعطيك الصحة", "مشكورين", "الله يحفظك", "حياك الله", "ابشر", "خلاص", "تم", "بس", "يلا",
  "خلاص أبي قهوة", "ابشر، وين الثاني؟", "ما شاء الله", "ما فهمت", "تسلم يا الغالي",
  "مو هذي", "ما أبي", "ما عجبني", "لا مو هذا", "مو هذا اللي أبيه", "مو حلو", "مو قهوة", "غلط", "ما ابي بحر",
  "ما ابي شي غالي", "للعيال وما يكون غالي", "مو برا", "مو داخلي", "مو زحمة", "ما ابي مكان زحمة", "لا، أبي مطعم",
  "ما فيه شي بالسالمية؟", "ما في مكان هادي؟", "ما عندك شي رخيص؟",
  "كم مكان فيه؟", "كم عدد الأماكن؟", "عددهم كم؟", "كم واحد؟", "كم مكان عندك؟",
  "الخامس", "السادس", "العاشر", "رقم 12", "وين السادس؟",
  ...UNDERSTAND.messages,
  ...UNDERSTAND.replies,
];
// «السالمية» (an area said first), «وين نروح» (the hour's picks) and «مول»
// (a place named by a word of its name, «مارينا») joined on 2 December.
const followBases = ["مطعم", "قهوة", "بحر", "عيال", "وين أتعشى", "مطعم رخيص", "سوق", "السالمية", "وين نروح", "مول"];
const followClocks = [{ month: 0, hour: 20 }, { month: 7, hour: 13 }];
// The catalogue's areas, as the chat reads «السالمية» after an answer.
// Rows, as SalemChat passes them: a row carries its English area too.
const areas = S.areaIndex(S.places);
const followups = {
  // What he says to a question about a place that nothing here answers.
  factLines: [undefined, "فيه شيشة", ""].map((asked) => ({ asked, line: S.factParts({ about: "facts", asked }, S.places[0])[0].text })),
  noContext: [...new Set(followMessages)].map((m) => ({ m, out: S.readFollowUp(m, null, null, areas) })),
  contexts: [],
};
for (const q of followBases) {
  for (const clock of followClocks) {
    const ranked = chatRanked(q, clock);
    const shown = ranked.slice(0, 8);
    const ctx = { query: q, ranked, seen: shown, shown };
    const shownPlaces = shown.map((s) => bySlug.get(s));
    const screen = S.screenOf(ctx, (s) => bySlug.get(s));
    // What the chat shows for a narrowing: the last answer in that area, or
    // the narrowed question's places that the last answer had found — and,
    // for the second, what fits the narrowing first (fitFirst, as
    // SalemChat's glue calls it, with each place's own matched words).
    const read = (m, active) => {
      const out = S.readFollowUp(m, ctx, active, areas, screen);
      let refined = null;
      let fit = null;
      if (out.kind === "refine" && out.area) {
        refined = ranked.filter((s) => bySlug.get(s).areaAr === out.area);
      } else if (out.kind === "refine") {
        const hits = S.answerOrder(out.query, S.search(out.query, index, { limit: 40 }), index, S.places, clock).hits
          .filter((h) => h.doc.kind === "place" && bySlug.has(h.doc.id.slice(6)));
        refined = S.withinAnswer(hits.map((h) => h.doc.id.slice(6)), ctx);
        const tokensOf = new Map(hits.map((h) => [h.doc.id.slice(6), h.tokens]));
        fit = S.fitFirst(refined.slice(0, 8), out.added, (s) => ({ ...bySlug.get(s), tokens: tokensOf.get(s) ?? [] }), out.query);
      }
      return { m, active: active ?? null, out, refined, ...(fit ? { fit } : {}) };
    };
    followups.contexts.push({
      q,
      month: clock.month,
      hour: clock.hour,
      ranked,
      chips: S.followUpChips(ctx, shownPlaces, clock),
      chipsWhenAllSeen: S.followUpChips({ ...ctx, seen: ranked }, shownPlaces, clock),
      next: S.nextPlaces(ctx),
      reads: [
        ...[...new Set(followMessages)].map((m) => read(m)),
        // Pointed at the third: «اللي بعده», «قريب منه», «متى يفتح؟», and
        // «فيه شيشة؟» of the one place, not of the list.
        ...["اللي بعده", "اللي قبله", "قريب منه", "مطعم قريب منه", "متى يفتح؟", "كم سعره؟", "فيه شيشة؟", "بنفس المنطقة"].map((m) => read(m, shown[2] ?? null)),
        read("وين بالضبط؟", shown[3] ?? null),
        read("وين بالضبط؟", "not-a-place"),
      ],
    });
  }
}
/* سالم's typing help (S1–S4, T3): the web's own suggestions, corrections,
   buttons and starters, so the app offers exactly what the site offers. Every
   offer there is checked against the chat's answer path, so a drift in either
   port shows here as a different list. */
const G = S.Sug.guide(S.places, index);
const sugClocks = [{ month: 0, hour: 19 }, { month: 6, hour: 13 }];
const ctxFor = (q, clock) => {
  const ranked = chatRanked(q, clock);
  const shown = ranked.slice(0, 8);
  return { query: q, ranked, seen: shown, shown };
};
const heads = (w, max = 5) => Array.from({ length: Math.min(w.length, max) - 1 }, (_, i) => w.slice(0, i + 2));
const drafts = [...new Set([
  ...["مطعم", "قهوة", "سوق", "مول", "متحف", "حديقة", "بحر", "شاطئ", "عشا", "كافيه", "برجر", "سمك"].flatMap((w) => heads(w)),
  ...S.places.filter((_, i) => i % 3 === 0).map((p) => p.nameAr.slice(0, 4)),
  ...S.places.filter((_, i) => i % 4 === 1).map((p) => p.areaAr.slice(0, 3)),
  "ار", "أرخ", "دا", "داخ", "بر", "برا", "عل", "على ال", "غي", "غير", "أه", "لل", "للع", "بال", "بس", "بح", "بسا", "بمد",
  "سوق السم", "سوق المب", "متحف وط", "متحف ال", "أبي قه", "وين أت", "مطعم بح", "قهوة هاد", "kah", "kahw", "ba7", "cof", "mall", "muse", "avenu",
  "هلا", "يلا نطلع", "ق", "", "  ", "أبي", "وين", "مكان", "شي حلو", "مطعم سمك على البحر بالسالمية",
  // A name must hold the draft's earlier word, and a chip keeps the other words (review, 9 December).
  "متحف أب", "متحف سو", "مطعم السمك", "مطعم السم", "ابي اكل السمك",
])];
const missMessages = [
  "سمج", "وينالمباركية", "بوظة", "اللي", "مطعن", "قهوه", "kahwa", "gahwa", "ابيمطعم", "سوك", "متحق", "بحرر", "مووول", "شلون", "الافنيوز",
  "كافي", "حديقه", "شاطيء", "ريستورانت", "cofee", "sooq", "ابي ساحل", "قهوة بالسالميه", "تراثث",
  // Words the chat itself still finds nothing for (the only ones that reach «قصدك:»).
  "ترات", "سوج", "جهوة", "كرج",
];
const askedForMessages = [
  "قهوة", "هلا، أبي قهوة", "مرحبا أبي مطعم لو سمحت", "السلام عليكم وين أتعشى؟", "يعني بحر", "طيب مول", "أبي شي حلو!", "وين أطلع اليوم؟",
  "قهوة هادية.", "لو سمحت", "هلا", "متحف\u002c تراث" /* a typed Latin comma, escaped so audit:arabic reads it as input */, "بحر يعني", "أرخص", "داخلي", "kahwa", "عشا على البحر", "مطعم رخيص بالسالمية",
];
const buttonBases = ["مطعم", "قهوة", "بحر", "عيال", "وين أتعشى", "مطعم رخيص", "سوق", "مول", "متحف", "حديقة", "عشا", "شاطئ", "تراث", "برجر", "كافيه بالسالمية"];
const buttonClocks = [{ month: 0, hour: 19 }, { month: 6, hour: 13 }, { month: 6, hour: 21 }, { month: 0, hour: 9 }];
const suggestFixture = {
  askedFor: askedForMessages.map((m) => ({ m, out: S.Sug.askedFor(m) })),
  drafts: sugClocks.flatMap((clock) =>
    [null, "قهوة", "مطعم"].flatMap((base) => {
      const ctx = base ? ctxFor(base, clock) : null;
      return drafts.map((d) => ({ d, base, month: clock.month, hour: clock.hour, out: S.Sug.suggest(d, ctx, G, clock) }));
    })
  ),
  meant: sugClocks.flatMap((clock) =>
    missMessages.map((m) => ({ m, month: clock.month, hour: clock.hour, out: S.Sug.meant(m, null, G, clock) }))
  ),
  buttons: buttonClocks.flatMap((clock) =>
    buttonBases.map((q) => {
      const ctx = ctxFor(q, clock);
      return { q, month: clock.month, hour: clock.hour, out: ctx.shown.length ? S.Sug.buttonsFor(ctx, G, clock) : null };
    })
  ),
  starters: Array.from({ length: 12 * 24 }, (_, i) => {
    const clock = { month: Math.floor(i / 24), hour: i % 24 };
    return { ...clock, out: S.Sug.startersFor(G, clock) };
  }),
};

const fixture = {
  docs: docs.length,
  cases: queries.map((q) => ({
    q,
    hits: S.search(q, index, { limit: 20 }).map((h) => ({
      id: h.doc.id, score: h.score, matched: h.matched, tokens: h.tokens, ...(h.guessed ? { guessed: h.guessed } : {}),
    })),
    // The words as typed after filler, rewrite and negation (readWords): what
    // the answer quotes back.
    read: S.readWords(q, index),
  })),
  answers,
  followups,
  suggest: suggestFixture,
  // A part of Kuwait the catalogue has nothing in, named back as it was typed.
  elsewhere: [
    ...queries, "الجهراء", "بالجهراء", "للجهراء", "بسلوى", "كافيه في الفروانية", "صباح السالم", "بصباح السالم",
    "مطعم بمبارك الكبير", "الأحمدي", "قهوة بالسالمية",
  ].map((q) => ({ q, area: S.elsewhereNamed(q, index) })),
};
const fixtureOut = JSON.stringify(fixture, null, 1) + "\n";

if (CHECK) {
  const same = (p, s) => existsSync(p) && readFileSync(p, "utf8") === s;
  if (!same(DART, dartOut) || !same(FIXTURE, fixtureOut) || Object.entries(readerFiles).some(([name, s]) => !same(DATA(name), s))) {
    console.error("flutter search data is stale — run `npm run flutter:search`");
    process.exit(1);
  }
  console.log(`flutter search data current (${docs.length} docs, ${fixture.cases.length} parity cases, ${answers.length} answers)`);
} else {
  mkdirSync(dirname(FIXTURE), { recursive: true });
  writeFileSync(DART, dartOut);
  for (const [name, s] of Object.entries(readerFiles)) writeFileSync(DATA(name), s);
  writeFileSync(FIXTURE, fixtureOut);
  console.log(`wrote ${docs.length} docs, ${Object.keys(S.SYNONYMS).length} synonyms, ${fixture.cases.length} parity cases, ${answers.length} answers`);
}
