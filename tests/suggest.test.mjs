/**
 * Half a word, where an answer ends, and what cuts it: npm run test:suggest
 *
 * src/lib/{suggest,narrow,recent,search-ideas}.ts, asked with no browser
 * (23 December, «improve search»). Each line of the first table is something
 * the old search did wrong: «الاف» was answered with a museum for its «آلاف
 * القطع», and one letter with «ما لقيت شي بهالكلمة».
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { makeCheck } from "./harness/check.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const tmp = mkdtempSync(join(tmpdir(), "suggest-"));
writeFileSync(
  join(tmp, "all.ts"),
  ["suggest", "narrow", "recent", "search-ideas", "search", "answer-order", "places"].map((m) => `export * from "@/lib/${m}";`).join("\n")
);
execFileSync(join(ROOT, "node_modules/.bin/esbuild"), [join(tmp, "all.ts"), "--bundle", "--format=esm", `--alias:@=${join(ROOT, "src")}`, `--outfile=${join(tmp, "all.mjs")}`, "--log-level=error"]);
const M = await import(pathToFileURL(join(tmp, "all.mjs")).href);
rmSync(tmp, { recursive: true, force: true });
const { places, buildIndex, buildWords, readTyping, readQuestion, search, answerOrder, closeHits, narrowings, searchIdeas, normalise } = M;
const { ok, fails, counts } = makeCheck();

const index = buildIndex(places);
const words = buildWords(places);
const bySlug = new Map(places.map((p) => [p.slug, p]));
const clock = { month: 12, hour: 19 };
const answer = (q, at = clock) => {
  const read = readQuestion(q);
  return answerOrder(q, read.social ? [] : search(read.query, index, { limit: 40 }), index, places, at);
};
const placesOf = (hits) => hits.flatMap((h) => (h.doc.kind === "place" ? [bySlug.get(h.doc.id.replace(/^place:/, ""))] : []));
const find = (q, at) => placesOf(closeHits(answer(q, at).hits).close);
const lacks = (q) => { const a = answer(q); return !!a.missed || a.special?.kind === "elsewhere"; };
const type = (t) => readTyping(t, words, index, (q) => (lacks(q) ? [] : find(q)));
const texts = (t) => type(t).ideas.map((i) => i.text);

console.log("\nhalf a word is read for what it is heading for");
for (const [typed, query, offered] of [
  ["الاف", "الأفنيوز", ["الأفنيوز"]],
  ["قه", "قهوة", ["قهوة"]],
  ["مط", "مطعم", ["مطعم"]],
  ["جسر الش", "جسر الشيخ جابر", ["جسر الشيخ جابر"]],
  ["جسر الشيخ جا", "جسر الشيخ جابر", ["جسر الشيخ جابر"]],
  ["شارع سالم الم", "شارع سالم المبارك", ["شارع سالم المبارك"]],
  ["كافيهات شارع الخ", "كافيهات شارع الخليج", ["كافيهات شارع الخليج"]],
  ["حدي", "حديقة", ["حديقة", "حديقة الشهيد"]],
  ["سوق المب", "سوق المباركية", ["سوق المباركية"]],
  ["المب", "سوق المباركية", ["سوق المباركية", "مقاهي المباركية"]],
  ["٣٦", "مجمع ٣٦٠", ["مجمع ٣٦٠"]],
  ["قهوة بالس", "قهوة بالسالمية", ["قهوة بالسالمية"]],
  ["مطعم رخ", "مطعم رخيص", ["مطعم رخيص"]],
  ["قهوة هاد", "قهوة هادية", ["قهوة هادية"]],
  // Its last letter does not say whether a word is a «she» («كافيه هادية» was offered), and a plural always is.
  ["قهوه هاد", "قهوه هادية", ["قهوه هادية"]],
  ["كافيه هاد", "كافيه هادي", ["كافيه هادي"]],
  ["سينما رخ", "سينما رخيصة", ["سينما رخيصة"]],
  ["مطاعم رخ", "مطاعم رخيصة", ["مطاعم رخيصة"]],
  ["كافيهات هاد", "كافيهات هادية", ["كافيهات هادية"]],
  ["ألعاب داخ", "ألعاب داخلية", ["ألعاب داخلية"]],
  ["مكان هاد", "مكان هادي", ["مكان هادي"]],
  ["عشا على الب", "عشا على البحر", ["عشا على البحر"]],
  ["وين اودي عيا", "وين اودي عيال", ["وين اودي عيال"]],
  ["aven", "الأفنيوز", ["الأفنيوز"]],
  ["coff", "قهوة", ["قهوة"]],
  ["salm", "السالمية", ["السالمية"]],
]) {
  const got = type(typed);
  ok(`«${typed}» asks for «${query}»`, got.query === query, got.query);
  ok(`  and offers ${offered.map((o) => `«${o}»`).join(", ")}`, offered.every((o) => texts(typed).includes(o)), texts(typed).join(" · "));
}

console.log("\none letter, or only what goes in front of a word, is not a question yet");
for (const typed of ["ق", "ا", "ال", "بال", "لل", "و"]) ok(`«${typed}» asks for nothing`, type(typed).query === "", type(typed).query);
for (const typed of ["ق", "م", "س", "ب", "ش"]) ok(`«${typed}» offers what begins with it`, type(typed).ideas.length > 2, texts(typed).join(" · "));
ok("«قهوة ه» still asks for coffee", type("قهوة ه").query === "قهوة", type("قهوة ه").query);

console.log("\nwhat is offered answers");
const starts = new Set();
for (const w of [...words.words.map((w) => w.text), ...places.map((p) => p.nameAr)])
  for (let n = 1; n < Math.min(6, w.length); n++) starts.add(w.slice(0, n));
const empty = [], strangers = [], twice = [];
for (const s of starts) {
  const { ideas } = type(s);
  const typed = normalise(s).split(" ").pop().replace(/^ال(?=.)/, "");
  for (const i of ideas) {
    if (i.kind === "word" && find(i.text).length === 0) empty.push(`${s}: ${i.text}`);
    if (i.kind === "place" && !normalise(i.text).split(/\s+/).some((w) => w.startsWith(typed) || w.replace(/^ال/, "").startsWith(typed))) strangers.push(`${s}: ${i.text}`);
  }
  if (new Set(ideas.map((i) => i.text)).size !== ideas.length) twice.push(s);
}
ok(`every word offered for ${starts.size} beginnings finds a place`, empty.length === 0, empty.slice(0, 5).join(" | "));
ok("every place offered has the beginning in its name", strangers.length === 0, strangers.slice(0, 5).join(" | "));
ok("nothing is offered twice", twice.length === 0, twice.join(" "));
ok("«سوق الج» does not offer a souq in الجابرية", !texts("سوق الج").some((t) => t.includes("الجابرية")), texts("سوق الج").join(" · "));
ok("a finished word offers nothing after a space", type("قهوة ").ideas.length === 0);
ok("«قهوة وق» is not on its way to «قهوة وقهوة»", !texts("قهوة وق").some((t) => t.includes("وقهوة")) && !texts("سوق وس").some((t) => t.includes("وسوق")), [...texts("قهوة وق"), ...texts("سوق وس")].join(" · "));
// Two letters after «ال» can be all of a word, and one that is whole is asked as it stands: «البر» was burgers.
for (const q of ["أبي أروح البر", "وين ألعب", "البر", "عشا"]) ok(`«${q}» is left as it is`, type(q).query === q, type(q).query);
ok("«عشا» is not on its way to «عشارع الخليج»", !texts("عشا").some((t) => t.startsWith("عشارع")), texts("عشا").join(" · "));
// Offered, and then answered «ما عندي «حديقة» بالضبط».
for (const q of ["حديقة حو", "كافيه بالج", "قهوة بحو"]) ok(`«${q}»: nothing is offered that the guide lacks`, texts(q).length === 0, texts(q).join(" · "));
ok("«مطعم» and «مطاعم» are one offer", texts("مط").filter((t) => /مطا?عم/.test(t)).length === 1, texts("مط").join(" · "));
ok("a figure is a whole word", type("رقم ٣").query === "رقم ٣", type("رقم ٣").query);

console.log("\na question whose words are whole is left as it is");
const battery = readFileSync(join(ROOT, "tests/shouq-battery.test.mjs"), "utf8");
const asked = new Set([...battery.matchAll(/"([^"\n]*[\u0600-\u06ff][^"\n]*)"|"([a-z][a-z0-9' ]{3,60})"/g)].map((m) => (m[1] ?? m[2]).trim()).filter((q) => q.length > 1 && !/«/.test(q)));
// The start of a name, and read as it: «الحمرا» is الحمراء with its last letter left off, «مجمع ٣٦» is ٣٦٠ without its last figure.
const changed = [...asked].filter((q) => type(q).query !== q.replace(/\s+/g, " ") && q !== "الحمرا" && q !== "مجمع ٣٦");
ok(`none of the battery's ${asked.size} questions is changed`, asked.size > 200 && changed.length === 0, changed.map((q) => `${q} → ${type(q).query}`).slice(0, 5).join(" | "));

console.log("\nthe answer ends where it stops being the answer");
for (const [q, most, inside, outside] of [
  ["مطعم رخيص بالسالمية", 10, ["فريج صويلح", "مارينا كريسنت"], ["المسجد الكبير", "شاطئ الشعب"]],
  ["قهوة هادية", 8, ["مقاهي المباركية", "كافيهات شارع الخليج"], ["سوق شرق", "الصالحية"]],
  // أكوا بارك was pulled down (`closed` in places.ts), so it is no answer now.
  ["عيال", 10, ["المركز العلمي", "الجزيرة الخضراء"], ["مارينا مول", "أكوا بارك"]],
  ["بحر", 8, ["شاطئ المسيلة", "شاطئ المارينا"], ["مجمع الفنار"]],
]) {
  const { close, rest } = closeHits(answer(q).hits);
  const names = placesOf(close).map((p) => p.nameAr);
  ok(`«${q}»: ${names.length} places, not ${names.length + placesOf(rest).length}`, names.length <= most && rest.length > 0, names.join(" · "));
  ok("  with what was asked in it, and nothing that only shares a word", inside.every((n) => names.includes(n)) && !outside.some((n) => names.includes(n)), names.join(" · "));
}
const all = answer("السالمية").hits;
ok("an area keeps every place in it", placesOf(closeHits(all).close).filter((p) => p.areaAr === "السالمية").length === places.filter((p) => p.areaAr === "السالمية" && !p.closed).length);
const kinds = (hits) => hits.map((h) => h.doc.kind);
ok("its own row, which leads back here, is left out, and nothing else", kinds(all).includes("area") && !kinds([...closeHits(all).close, ...closeHits(all).rest]).includes("area") && closeHits(all).close.length + closeHits(all).rest.length === all.length - 1);
ok("an area said with a «ب» keeps them too", placesOf(closeHits(answer("بالسالمية").hits).close).filter((p) => p.areaAr === "السالمية").length === places.filter((p) => p.areaAr === "السالمية" && !p.closed).length);
{
  const h = answer("قهوة بالسالمية").hits;
  ok("with more than the area asked, its row is a way on", kinds([...closeHits(h).close, ...closeHits(h).rest]).includes("area"));
}
ok("«مطعم» is every restaurant in the guide", places.filter((p) => p.category === "restaurants" && !p.closed).every((p) => find("مطعم").includes(p)), find("مطعم").map((p) => p.nameAr).join(" · "));
ok("no answer, no halves", closeHits([]).close.length === 0);

console.log("\nthe cuts are ones a person would ask for");
for (const q of ["عيال", "السالمية", "مكان مكيف", "مطعم", "سوق", "بحر"]) {
  const found = find(q);
  const cuts = narrowings(found);
  ok(`«${q}» (${found.length}): ${cuts.map((c) => `${c.label} ${c.n}`).join(" · ") || "none"}`, cuts.every((c) => c.n > 1 && c.n < found.length && found.filter(c.test).length === c.n) && cuts.length < 8);
}
ok("one place offers no cut", narrowings(places.slice(0, 1)).length === 0);

console.log("\nwhat an empty box suggests suits the hour, and answers");
for (const month of [1, 7])
  for (const hour of [8, 13, 18, 23]) {
    const at = { month, hour };
    const ideas = searchIdeas(hour, month);
    const poor = ideas.filter((i) => find(i, at).length < 2);
    ok(`${hour}:00 in ${month === 7 ? "July" : "January"}: ${ideas.join("، ")}`, ideas.length === 6 && poor.length === 0, `finds too little: ${poor.join("، ")}`);
    if (month === 7 && hour < 18) {
      const sun = ideas.filter((i) => find(i, at)[0]?.setting === "outdoor");
      ok("  and nothing under the July sun", sun.length === 0, sun.join("، "));
    }
  }

console.log("\nthe last questions are kept, newest first, and forgotten when told");
const box = new Map();
globalThis.localStorage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) };
for (const q of ["قهوة", "بحر", " قهوة ", "ق", "سوق", "عشا", "متحف", "مول", "حديقة"]) M.rememberQuestion(q);
ok("six of them, each once, no single letter", M.recentQuestions().join("،") === "حديقة،مول،متحف،عشا،سوق،قهوة", M.recentQuestions().join("،"));
M.forgetQuestions();
ok("«امسحها» leaves none", M.recentQuestions().length === 0 && box.size === 0);
box.set("wain:recent", '{"not":"a list"}');
ok("a broken note is no questions, not a crash", M.recentQuestions().length === 0);
globalThis.localStorage = { getItem() { throw new Error("private"); }, setItem() { throw new Error("private"); }, removeItem() { throw new Error("private"); } };
M.rememberQuestion("قهوة");
ok("and a browser that keeps nothing still searches", M.recentQuestions().length === 0);

console.log(`\n${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
