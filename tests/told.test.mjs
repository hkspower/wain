/**
 * Answers that are not «where»: npm run test:told
 *
 * A fact about a place, which café, and what is on in Kuwait (src/lib/told.ts,
 * 23 December), and that a place which has closed is named only when it is
 * asked for. Asked the way the site asks, with no browser: the question through
 * the reader and the order, then `tell`. The day is held at 23 December 2026, so
 * a list whose events come and go is still a list a test can name.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { makeCheck } from "./harness/check.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const tmp = mkdtempSync(join(tmpdir(), "told-"));
writeFileSync(join(tmp, "all.ts"), ["told", "search", "answer-order", "places", "place-facts", "voice-lines", "trends", "cafes"].map((m) => (m === "cafes" ? `export { CAFES } from "@/lib/cafes";` : `export * from "@/lib/${m}";`)).join("\n"));
execFileSync(join(ROOT, "node_modules/.bin/esbuild"), [join(tmp, "all.ts"), "--bundle", "--format=esm", `--alias:@=${join(ROOT, "src")}`, `--outfile=${join(tmp, "all.mjs")}`, "--log-level=error"]);
const M = await import(pathToFileURL(join(tmp, "all.mjs")).href);
rmSync(tmp, { recursive: true, force: true });
const { places, buildIndex, search, answerOrder, readQuestion, answerParts, tell, placeFacts, CAFES } = M;
const { ok, fails, counts } = makeCheck();

const index = buildIndex(places);
const bySlug = new Map(places.map((p) => [p.slug, p]));
const DAY = new Date("2026-12-23T16:00:00Z");
const ask = (q, now = DAY, first) => {
  const read = readQuestion(q);
  const order = answerOrder(q, read.social ? [] : search(read.query, index, { limit: 40 }), index, places, { month: 11, hour: 19 });
  const found = order.hits.flatMap((h) => (h.doc.kind === "place" ? [bySlug.get(h.doc.id.slice(6))] : []));
  const told = tell(order.wants, places, { asked: q, elsewhere: order.special?.kind === "elsewhere", first, now });
  const parts = told?.parts.length ? told.parts : answerParts(order.hits, found, { month: 11, hour: 19, ...order });
  return { told, parts, found, said: parts.map((p) => p.text).join(" ").replace(/\u00a0/g, " ") };
};

console.log("\na fact is answered with the fact");
for (const [q, has] of [
  ["متى يفتح المركز العلمي", "٩ ص – ١٠ م"],
  ["كم الدخول أبراج الكويت", "٣ دنانير"],
  ["رقم حديقة الشهيد", "٢٢٢٢٢٢٣٣"],
  ["متى يسكر سوق المباركية", "وكل محل بوقته"],
  ["مواقف جابر الثقافي", "المواقف ببلاش"],
]) ok(`«${q}»`, ask(q).said.includes(has), ask(q).said);
{
  const { parts, told } = ask("رقم حديقة الشهيد");
  ok("a number is read out a digit at a time", parts[0].say?.includes("٢ ٢ ٢ ٢ ٢ ٢ ٣ ٣"), parts[0].say);
  ok("and its phone is there to press", told.fact?.facts?.phone === "22222233");
  const hours = ask("متى يفتح المركز العلمي").parts[0];
  ok("a timetable is said as a person says it", hours.say?.includes("من ٩ الصبح لين ١٠ بالليل"), hours.say);
  // The one that nobody could prove: said plainly, with who to ask.
  const none = places.find((p) => !p.closed && !placeFacts(p.slug)?.hoursAr && (placeFacts(p.slug)?.phone ?? placeFacts(p.slug)?.hotline));
  const said = ask(`متى يفتح ${none.nameAr}`).said;
  ok(`«متى يفتح ${none.nameAr}»: no hours, so it says so and gives the number`, said.startsWith("ما عندي أوقات") && /[٠-٩]{7,8}/.test(said), said);
  ok("asked of no place, it asks which", ask("كم الدخول؟").said.startsWith("أي مكان تقصد"), ask("كم الدخول؟").said);
  ok("asked of a place the guide lacks, it says that", /ما عندي «بيت القرين»/.test(ask("متى يفتح بيت القرين").said), ask("متى يفتح بيت القرين").said);
}

console.log("\nwhich café");
{
  const t = (q) => ask(q).told;
  const there = t("قهوة مختصة بالسالمية").cafes.list;
  ok("«قهوة مختصة بالسالمية»: only cafés in السالمية that do it", there.length > 2 && there.every((c) => c.areaAr === "السالمية" && c.tags.includes("specialty")), there.map((c) => c.name).join(", "));
  ok("…and she names one", ask("قهوة مختصة بالسالمية").said.startsWith("جرّب "), ask("قهوة مختصة بالسالمية").said);
  ok("«كافيه هادي للدراسة»: the first has both", ["quiet", "work"].every((x) => t("كافيه هادي للدراسة").cafes.list[0].tags.includes(x)));
  ok("«ماتشا بحولي»: none there, and she says which part is missing", /^ما عندي ماتشا بحولي، بس/.test(ask("ماتشا بحولي").said), ask("ماتشا بحولي").said);
  ok("«كافيه بالجهراء», where the guide has no place, is a café there", t("كافيه بالجهراء").cafes.list.every((c) => c.areaAr === "الجهراء") && ask("كافيه بالجهراء").said.startsWith("جرّب "), ask("كافيه بالجهراء").said);
  ok("«قهوة بالسالمية» keeps the guide's answer, with the cafés beside it", t("قهوة بالسالمية").parts.length === 0 && t("قهوة بالسالمية").cafes.list.length > 5 && ask("قهوة بالسالمية").parts[0].key?.startsWith("try-"));
  ok("«قهوة» offers every café", t("قهوة").cafes.list.length === CAFES.length);
}

console.log("\nwhat is on");
{
  const first = (q, now, tapped) => ask(q, now, tapped).told.trends.list[0];
  const list = ask("شنو صاير بالكويت").told.trends.list;
  ok("«شنو صاير بالكويت»: this week first", list.slice(0, 3).every((t) => !t.from || t.from <= "2026-12-29"), list.slice(0, 3).map((t) => t.titleAr).join(", "));
  ok("«وين نخيّم» is the camps", first("وين نخيّم").id === "camping-season", first("وين نخيّم").titleAr);
  ok("«شنو الترند» is a new place, not a concert", first("شنو الترند").kind === "place" && !first("شنو الترند").until, first("شنو الترند").titleAr);
  ok("«معرض» is an exhibition", /معرض/.test(first("معرض").whatAr), first("معرض").titleAr);
  ok("«فعاليات للعيال» starts with the children's", /عيال|ألعاب/.test(first("فعاليات للعيال").titleAr + first("فعاليات للعيال").whatAr) && first("فعاليات للعيال").kind !== "event", first("فعاليات للعيال").titleAr);
  ok("«مباراة اليوم» owns up to having no fixtures", /ما عندي جدول المباريات/.test(ask("مباراة اليوم").said), ask("مباراة اليوم").said);
  ok("the card that was tapped comes first", first("شنو صاير بالكويت", DAY, "einaudi-26-jan").id === "einaudi-26-jan");
  const later = new Date("2027-04-10T16:00:00Z");
  ok("in April nothing of this winter is offered", !(ask("شنو صاير بالكويت", later).told?.trends?.list ?? []).length, (ask("شنو صاير بالكويت", later).told?.trends?.list ?? []).map((t) => t.id).join(", "));
}

console.log("\na place that has closed");
{
  const closed = places.filter((p) => p.closed);
  ok("there are some to ask about", closed.length > 3, String(closed.length));
  const offered = [];
  for (const q of ["مول", "سوق", "تسوق", "بحر", "عيال", "ألعاب", "حديقة", "متحف", "بيت", "تراث", "وين أروح", "السالمية", "شرق", "مدينة الكويت", "حولي", "طلعة مع العيال", "مكان مكيّف", "ببلاش", "للعيال بالليل", "الدوحة"]) {
    for (const p of ask(q).found) if (p.closed) offered.push(`${q}: ${p.nameAr}`);
  }
  ok("none is offered to a question that does not name it", offered.length === 0, offered.join(", "));
  const wrong = closed.filter((p) => {
    const a = ask(p.nameAr);
    return a.found[0]?.slug !== p.slug || !a.said.startsWith(`${p.nameAr}: ${p.closed}`) || /^جرّب/.test(a.said);
  });
  ok("each is found by its name, and she says it has closed first", wrong.length === 0, wrong.map((p) => `${p.nameAr}: ${ask(p.nameAr).said.slice(0, 80)}`).join(" | "));
  ok("asked when it opens, she says it has closed", closed.every((p) => ask(`متى يفتح ${p.nameAr}`).said.includes(p.closed)), closed.map((p) => ask(`متى يفتح ${p.nameAr}`).said.slice(0, 60)).join(" | "));
}

console.log("\nher sentences");
{
  // Every fact, café and event, as she would say it.
  const all = [
    ...places.flatMap((p) => ["hours", "entry", "phone", "instagram", "website", "booking", "parking"].flatMap((w) => M.factParts(p, w))),
    ...Object.values({ a: ask("شنو صاير بالكويت").parts, b: ask("قهوة مختصة").parts }).flat(),
  ];
  const bad = all.filter((p) => /undefined|null|\.\.|،،| {2}|[0-9]/.test(p.text) || !/[.؟!]$/.test(p.text));
  ok(`${all.length} sentences: none broken, each ends`, bad.length === 0, bad.slice(0, 5).map((p) => p.text).join(" | "));
  const said = all.filter((p) => p.say && /[–]|(?:^|\s)[صم](?:\s|[،.]|$)/.test(p.say));
  ok("none is said with a dash or a bare «ص»", said.length === 0, said.slice(0, 5).map((p) => p.say).join(" | "));
}

console.log(`\n${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
