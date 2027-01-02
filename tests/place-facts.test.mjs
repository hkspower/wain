#!/usr/bin/env node
/**
 * What the guide says is true today — hours, entry, phones, cafés, what is on:
 *   node tests/place-facts.test.mjs
 *
 * A wrong fact costs somebody a drive. Nothing here can tell whether a museum
 * really opens at nine; that is what the sources in data/ are for. What it holds
 * is what goes wrong by itself afterwards: a fact with no source, a place shut in
 * one file and open in the other, a phone one digit short, a concert still
 * offered the morning after it, a tent from last winter.
 */
import { execFileSync, execSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { makeCheck } from "./harness/check.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const { ok, fails, counts } = makeCheck();
const json = (f) => JSON.parse(readFileSync(join(ROOT, "data", f), "utf8"));

const tmp = mkdtempSync(join(tmpdir(), "wain-facts-"));
const bundle = async (name, lines) => {
  const entry = join(tmp, `${name}.ts`), out = join(tmp, `${name}.mjs`);
  writeFileSync(entry, lines.map((l) => `export * from ${JSON.stringify(join(ROOT, "src/lib", l))};\n`).join(""));
  execSync(
    `npx -y esbuild ${JSON.stringify(entry)} --bundle --format=esm --platform=node ` +
      `--alias:@=${JSON.stringify(join(ROOT, "src"))} --outfile=${JSON.stringify(out)} --log-level=error`,
    { cwd: ROOT, stdio: "pipe" }
  );
  return { module: await import(pathToFileURL(out).href), text: readFileSync(out, "utf8") };
};
const facts = await bundle("facts", ["place-facts.ts", "place-facts.g.ts", "cafes.ts", "trends.ts", "spoken-times.ts", "on-when.ts"]);
const { PLACE_FACTS, STATUS_AR, placeFacts, telUrl, CAFES, CAFE_TAG_AR, cafesIn, cafesFor, cafeMapsUrl, TRENDS, liveTrends, trendsWithin, sayTimes, soon, firstDay, restOfWhen } = facts.module;
const { places } = (await bundle("places", ["places.ts"])).module;
rmSync(tmp, { recursive: true, force: true });

const bySlug = new Map(places.map((p) => [p.slug, p]));
/** Every id a check failed for, so one line names all of them. */
const all = (name, list, good) => {
  const bad = list.filter((x) => !good(x));
  ok(name, !bad.length, bad.map((x) => x.id ?? x[0] ?? x).join(", "));
};
/** A year in the date the page itself carried. «Read on 23 December» is not one. */
const dated = (list) => list.some((s) => /\b20[12]\d\b/.test(s.date ?? ""));
const ARABIC_ONLY = (text) => !/[0-9]/.test(text);

console.log("\n── the files ──");
{
  let said = "";
  try { execFileSync("node", ["scripts/gen-place-facts.mjs", "--check"], { cwd: ROOT, stdio: "pipe" }); } catch (e) { said = String(e.stderr || e.message); }
  ok("what the site loads is what data/ says", !said, said.trim());
  ok("and none of it carries the catalogue", !/descriptionAr|highlightsAr/.test(facts.text), "a facts module imports places.ts");
}

console.log("\n── places ──");
{
  const rows = Object.entries(PLACE_FACTS);
  const data = json("place-facts.json").places;
  all("every place has its facts", places.map((p) => [p.slug]), ([slug]) => !!placeFacts(slug));
  all("and nothing has facts and no place", rows, ([slug]) => bySlug.has(slug));
  /* `closed` is what a list reads and `status` what an answer says. Apart, one of
     them sends somebody to a locked door. */
  all("shut in the facts is shut in the guide, and the other way", rows, ([slug, f]) => (f.status === "closed") === !!bySlug.get(slug)?.closed);
  all("every state is one the site has a word for", rows, ([, f]) => f.status in STATUS_AR);
  all("a place that is not simply open says why", rows, ([, f]) => ["open", "closed"].includes(f.status) || !!f.noteAr);
  all("a shut place has no hours and no ticket", rows, ([, f]) => f.status !== "closed" || (!f.hoursAr && !f.entryAr));
  all("phones are 8 digits", rows, ([, f]) => f.phone === undefined || /^[2569]\d{7}$/.test(f.phone));
  all("service lines are 7, and only where there is no phone", rows, ([, f]) => f.hotline === undefined || (/^1\d{6}$/.test(f.hotline) && !f.phone));
  all("handles carry no @ and no address", rows, ([, f]) => f.instagram === undefined || /^[a-z0-9._]+$/.test(f.instagram));
  all("websites are whole addresses", rows, ([, f]) => f.website === undefined || /^https?:\/\/[^\s]+$/.test(f.website));
  all("no Latin digit in what is read", rows, ([, f]) => ARABIC_ONLY([f.noteAr, f.hoursAr, f.entryAr].join(" ")));
  all("each has a dated source", Object.entries(data), ([, p]) => dated(Object.values(p.sources).flat()));
  const PROOF = { hoursAr: "hours", entryAr: "entry", phone: "phone", hotline: "phone", instagram: "instagram", website: "website", noteAr: "note", status: "status" };
  all("every field stands on a source of its own", Object.entries(data), ([, p]) => Object.entries(PROOF).every(([k, from]) => !p[k] || p.sources[from]?.length));
  ok("a service line is dialled without the country", telUrl("1800360") === "tel:1800360" && telUrl("24965500") === "tel:+96524965500");
}

/* The areas a Kuwaiti would name. The guide's own are added to these: a café in
   an area nobody calls that is one «كافيه بالسالمية» never finds. */
const AREAS = new Set([...places.map((p) => p.areaAr), ...(
  "المرقاب، المباركية، القبلة، الصوابر، الدسمة، الدعية، بنيد القار، المنصورية، ضاحية عبدالله السالم، النزهة، الفيحاء، الشامية، الروضة، العديلية، الخالدية، كيفان، قرطبة، السرة، اليرموك، " +
  "الشويخ الصناعية، غرناطة، الصليبيخات، النهضة، جابر الأحمد، الشعب البحري، الرميثية، سلوى، بيان، البدع، النقرة، ميدان حولي، حطين، السلام، الصديق، الشهداء، مبارك العبدالله، " +
  "الفروانية، خيطان، جليب الشيوخ، الضجيج، العارضية، الأندلس، الرابية، الرقعي، إشبيلية، الفردوس، العمرية، صباح الناصر، " +
  "صباح السالم، العدان، القصور، القرين، مبارك الكبير، أبو الحصانية، أبو فطيرة، الفنيطيس، المسايل، العقيلة، الفنطاس، المهبولة، أبو حليفة، المنقف، الفحيحيل، الأحمدي، الصباحية، الرقة، هدية، الظهر، جابر العلي، فهد الأحمد، علي صباح السالم، صباح الأحمد، " +
  "الجهراء، القصر، النسيم، النعيم، الواحة، العيون، تيماء، سعد العبدالله، الصليبية، كبد، العبدلي"
).split("، ")]);

console.log("\n── cafés ──");
{
  const data = json("cafes.json").cafes;
  ok("every id once", new Set(CAFES.map((c) => c.id)).size === CAFES.length);
  ok("every café once in its area", new Set(CAFES.map((c) => `${c.name.toLowerCase()}|${c.areaAr}`)).size === CAFES.length);
  all("in an area people call that", CAFES, (c) => AREAS.has(c.areaAr));
  all("one short line of what it is known for", CAFES, (c) => c.knownForAr.length <= 80 && /[.؟!]$/.test(c.knownForAr));
  all("tags the site has a word for, none twice", CAFES, (c) => c.tags.every((t) => t in CAFE_TAG_AR) && new Set(c.tags).size === c.tags.length);
  all("phones are 8 digits", CAFES, (c) => c.phone === undefined || /^[2569]\d{7}$/.test(c.phone));
  all("handles carry no @", CAFES, (c) => c.instagram === undefined || /^[a-z0-9._]+$/.test(c.instagram));
  all("no Latin digit in what is read", CAFES, (c) => ARABIC_ONLY([c.nameAr, c.areaAr, c.atAr, c.knownForAr, c.hoursAr].join(" ")));
  all("each has a source dated 2026", data, (c) => c.sources.some((s) => /2026/.test(s.date ?? "")));
  const runs = CAFES.map((c) => c.areaAr).filter((a, i, l) => a !== l[i - 1]);
  ok("areas are kept together", new Set(runs).size === runs.length, runs.join("، "));
  const rank = ["strong", "fair", "thin"];
  ok("the best supported first in each area", data.every((c, i) => !i || data[i - 1].areaAr !== c.areaAr || rank.indexOf(data[i - 1].support) <= rank.indexOf(c.support)));

  const salmiya = cafesIn("السالمية");
  ok("an area answers with its own", salmiya.length > 3 && salmiya.every((c) => c.areaAr === "السالمية"));
  ok("however it is spelt", cafesIn("السالميه").length === salmiya.length && cafesIn("ابو حليفه").length === cafesIn("أبو حليفة").length && cafesIn("أبو حليفة").length > 0 && cafesIn("الجهرا").length > 0);
  ok("«الشويخ» has its industrial half too", cafesIn("الشويخ").some((c) => c.areaAr === "الشويخ الصناعية") && cafesIn("الشويخ")[0].areaAr === "الشويخ");
  ok("an area with none has none", cafesIn("الوفرة").length === 0);
  ok("«ماتشا» answers with matcha", cafesFor("matcha").length > 3 && cafesFor("matcha").every((c) => c.tags.includes("matcha")));
  const clay = decodeURIComponent(cafeMapsUrl(CAFES.find((c) => c.id === "clay")).split("query=")[1]);
  ok("a map link looks for the café by name, in its area", clay === "clay cafe بنيد القار Kuwait", clay);
  ok("and one that says «Coffee» is not called a cafe twice", !/ cafe /.test(decodeURIComponent(cafeMapsUrl(CAFES.find((c) => c.id === "opt-coffee")))));
}

console.log("\n── what is on ──");
{
  const data = json("trends.json").trends;
  const DAY = /^\d{4}-\d\d-\d\d$/;
  /** A moment on a Kuwaiti day, by Kuwait's own clock. */
  const at = (day, clock) => new Date(`${day}T${clock}:00+03:00`);
  const shift = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
  const offers = (t, now) => liveTrends(now).some((x) => x.id === t.id);
  const today = at("2026-12-23", "12:00");

  ok("every id once", new Set(TRENDS.map((t) => t.id)).size === TRENDS.length);
  all("days are days, and the first is not after the last", TRENDS, (t) => [t.from, t.until, t.checked].every((d) => d === undefined || DAY.test(d)) && (!t.from || !t.until || t.from <= t.until));
  all("at a place the guide has, and not a shut one", TRENDS, (t) => !t.placeSlug || (bySlug.has(t.placeSlug) && !bySlug.get(t.placeSlug).closed));
  all("handles carry no @", TRENDS, (t) => t.instagram === undefined || /^[a-z0-9._]+$/.test(t.instagram));
  all("no Latin digit in what is read", TRENDS, (t) => ARABIC_ONLY([t.titleAr, t.whatAr, t.whereAr, t.whenAr].join(" ")));
  /* «هالسنة» is true for eight days and offered for three months. */
  all("nothing that is only true this week", TRENDS, (t) => !/(?:^|\s)(?:هالسنة|هالشهر|هالأسبوع|باجر|أمس|الشهر الياي)(?=[\s،.]|$)/.test([t.whatAr, t.whenAr].join(" ")));
  all("each has a dated source", data, (t) => dated(t.sources));
  /* Somebody counts days to Ramadan on this. */
  all("Ramadan, Gergean and Eid are never a date without «متوقّع»", TRENDS, (t) =>
    [t.titleAr, t.whatAr, t.whenAr].filter(Boolean).every((s) => s.split(/[.،](?=\s)/).every((part) => !/رمضان|القرقيعان|(?:^|\s)و?العيد(?! الوطني)/.test(part) || !/[٠-٩]/.test(part) || /متوقّع/.test(part))) &&
    (t.id !== "ramadan-2027" || /متوقّع/.test(t.whenAr)));

  all("nothing over is offered on 23 December 2026", liveTrends(today), (t) => !t.until || t.until >= "2026-12-23");
  all("offered until the last minute of its last day, and not a minute after", TRENDS.filter((t) => t.until), (t) =>
    offers(t, at(t.until, "23:59")) && !offers(t, at(shift(t.until, 1), "00:00")));
  all("with no end, quiet three months after it was looked at", TRENDS.filter((t) => !t.until && t.checked === "2026-12-23"), (t) =>
    offers(t, at("2027-03-22", "23:59")) && !offers(t, at("2027-03-23", "00:00")));
  const ends = liveTrends(today).map((t) => t.until ?? "~");
  ok("the soonest to end first, then what has no end", ends.every((e, i) => !i || ends[i - 1] <= e), ends.join(" "));
  const week = trendsWithin(today, 7).map((t) => t.id);
  ok("this week is what a person can go to this week", week.includes("villa-uno-2026") && week.includes("ali-abdullah-25-dec") && !week.includes("harry-potter-29-jan"), week.join(" "));
  ok("and now is not Friday's concert", !trendsWithin(today, 1).some((t) => t.id === "ali-abdullah-25-dec") && trendsWithin(at("2026-12-25", "18:00"), 1).some((t) => t.id === "ali-abdullah-25-dec"));
  ok("a year from now there is nothing left to be wrong about", liveTrends(at("2027-12-23", "12:00")).length === 0);

  // The word its card opens with, and what is left of its «when» beside it.
  const say = (t, day) => [soon(t, day) ?? Object.values(firstDay(t)).join(" "), restOfWhen(t.whenAr, t.from, soon(t, day))].filter(Boolean).join(" | ");
  const concert = { from: "2027-01-08", until: "2027-01-08", whenAr: "الجمعة ٨ يناير، ٨:٣٠ بالليل" };
  const race = { from: "2027-01-14", until: "2027-01-16", whenAr: "١٤ – ١٦ يناير" };
  const camp = { from: "2026-11-26", until: "2027-01-02", whenAr: "لين السبت ٢ يناير، والخيام ١١ الصبح – ١٠ بالليل" };
  for (const [t, day, is] of [
    [concert, "2027-01-02", "٨ يناير | الجمعة، ٨:٣٠ بالليل"],
    [concert, "2027-01-07", "باچر | الجمعة، ٨:٣٠ بالليل"],
    [concert, "2027-01-08", "اليوم | الجمعة، ٨:٣٠ بالليل"],
    [race, "2027-01-02", "١٤ يناير | لين ١٦ يناير"],
    [race, "2027-01-15", "الحين | لين ١٦ يناير"],
    [race, "2027-01-16", "آخر يوم"],
    [camp, "2026-12-30", "الحين | لين السبت ٢ يناير، والخيام ١١ الصبح – ١٠ بالليل"],
    [camp, "2027-01-02", "آخر يوم | الخيام ١١ الصبح – ١٠ بالليل"],
    [{ from: "2027-01-31", until: "2027-02-04", whenAr: "٣١ يناير – ٤ فبراير" }, "2027-01-30", "باچر | لين ٤ فبراير"],
    [{ whenAr: "كل سبت" }, "2027-01-02", "الحين | كل سبت"],
    // Two days named together said their dates again beside the word.
    [{ from: "2027-01-29", until: "2027-01-30", whenAr: "الجمعة والسبت ٢٩ و٣٠ يناير، ٣ العصر و٧:٣٠ بالليل" }, "2027-01-17", "٢٩ يناير | الجمعة والسبت، ٣ العصر و٧:٣٠ بالليل"],
  ]) ok(`on ${day}: «${is}»`, say(t, day) === is, say(t, day));
  all("no hour is lost beside the word, on any day it is on", TRENDS.filter((t) => t.from && t.whenAr), (t) =>
    [shift(t.from, -3), shift(t.from, -1), t.from, t.until ?? shift(t.from, 9)].every((day) => (t.whenAr.match(/[٠-٩]+(?::[٠-٩]+)? (?:الصبح|الظهر|العصر|بالليل)/g) ?? []).every((h) => say(t, day).includes(h))));
  all("and a day that is all there is to say is said once", TRENDS.filter((t) => t.from && t.from === t.until), (t) => {
    const d = Object.values(firstDay(t)).join(" ");
    return say(t, shift(t.from, -3)).split(d).length === 2;
  });
}

console.log("\n── said aloud ──");
{
  const SAID = {
    "كل يوم ٨ ص – ١١ م": "كل يوم من ٨ الصبح لين ١١ بالليل",
    "السبت–الخميس ٩ ص – ١ م و٤:٣٠ – ٨:٣٠ م، الجمعة مسكّر": "من السبت لين الخميس من ٩ الصبح لين ١ الظهر ومن ٤ ونص العصر لين ٨ ونص بالليل، الجمعة مسكّر",
    "الأحد–الأربعاء ٦ – ١١ م، والخميس–السبت ١ – ٤ م": "من الأحد لين الأربعاء من ٦ المغرب لين ١١ بالليل، ومن الخميس لين السبت من ١ الظهر لين ٤ العصر",
    "كل يوم ٥ ص – ١٢ بالليل": "كل يوم من ٥ الفجر لين ١٢ بالليل",
    "١٤ – ١٦ يناير": "من ١٤ لين ١٦ يناير",
    "الجمعة ١ – الأحد ٣ يناير": "الجمعة ١ لين الأحد ٣ يناير",
    "كل محل بوقته": "كل محل بوقته",
  };
  for (const [written, said] of Object.entries(SAID)) ok(`«${written}»`, sayTimes(written) === said, sayTimes(written));
  const written = [...Object.values(PLACE_FACTS).flatMap((f) => [f.hoursAr, f.noteAr]), ...CAFES.map((c) => c.hoursAr), ...TRENDS.map((t) => t.whenAr)].filter(Boolean);
  const left = written.map(sayTimes).filter((s) => /–|[٠-٩] [صم](?=[\s،.]|$)|:[٠-٩]/.test(s));
  ok("no letter, dash or colon is left for a voice to spell", !left.length, left.join(" | "));
}

console.log(`\n${counts.pass} passed, ${fails.length} failed`);
process.exit(fails.length ? 1 : 0);
