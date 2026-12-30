import { buildIndex, search, readWords } from "@/lib/search";
import { places } from "@/lib/places";
import { NON_STANDARD_ARABIC } from "@/lib/arabic";
import {
  answerParts,
  buildClipLines,
  isSummerMonth,
  isMorningPlace,
  placeTryLine,
  placeSuggestParts,
  forSpeech,
  GENERIC_LINES,
} from "@/lib/voice-lines";
import { answerOrder, defaultPicks, readQuestion } from "@/lib/answer-order";
import { formatShowPlaces } from "@/lib/salem-tools";

let pass = 0;
const fails = [];
const ok = (name, cond, detail = "") => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fails.push(name); console.log(`  ✗ ${name}${detail ? "\n      " + detail : ""}`); }
};

const index = buildIndex(places);
const bySlug = new Map(places.map((p) => [p.slug, p]));
/** January at two in the afternoon unless told otherwise: no season, daytime. */
const JAN = { month: 0, hour: 14 };
const AUG = { month: 7, hour: 14 };
const AUG_NIGHT = { month: 7, hour: 21 };
/**
 * A question, answered the way /search and /salem both answer it now: the
 * search, then `answerOrder` (season, price, reviews), then `answerParts`.
 */
const ask = (q, opts = {}) => {
  const clock = { month: opts.month ?? JAN.month, hour: opts.hour ?? JAN.hour };
  // As /search does it (8 October): the engine searches the question as
  // `readQuestion` reads it — a greeting in front taken off, a message that is
  // all greeting not searched — and `answerOrder` reads the rest.
  const read = readQuestion(q);
  const raw = read.social ? [] : search(read.query, index, { limit: 40 });
  const { hits, fallback, special, opener, missed } = answerOrder(q, raw, index, places, clock);
  const hitPlaces = hits
    .filter((h) => h.doc.kind === "place")
    .map((h) => bySlug.get(h.doc.id.replace(/^place:/, "")))
    .filter(Boolean);
  return {
    hits, hitPlaces, fallback, special, opener, missed,
    parts: answerParts(hits, hitPlaces, { ...opts, ...clock, special, opener, missed }),
    say: (p) => p.map((x) => x.text).join(" "),
  };
};
/** Seconds out loud, at the ~7.5 characters a second the clips are read at. */
const seconds = (parts) => forSpeech(parts.filter((p) => !p.optional).map((p) => p.text).join(" ")).length / 7.5;

console.log("\n── answer shape: the place, where, and when — nothing else ──");
{
  // «قهوة هادية» asked this until 23 December. The tea houses it led with are
  // packed in the evenings, so they are not tagged quiet any more, and the
  // answer is a row of cafés named after its street, whose line does not say
  // the street twice. The shape wants a place whose area is said.
  const r = ask("قهوة عربية", { asked: "قهوة عربية" });
  const said = r.say(r.parts);
  const top = r.hitPlaces[0];
  ok("echoes the question she heard", said.startsWith("قهوة عربية؟"));
  ok("opens «جرّب <the place> ب<its area>»", said.includes(`جرّب ${top.nameAr} ب${top.areaAr}.`), said);
  ok("says when to go, as «روح …»", said.includes(`روح ${top.bestTimeAr}.`), said);
  // 3 October, the owner's choice: the tagline is on the card under the
  // answer and the second choice is the next card — neither is said.
  ok("does not read the tagline out", !said.includes(top.taglineAr), said);
  ok("does not offer a second place", r.parts.filter((p) => p.key?.startsWith("try-")).length === 1 &&
    !said.includes(r.hitPlaces[1].nameAr), said);
  ok("never reads a result count", !/نتيجة|نتائج/.test(said));
  ok("no part reads like a form — no colon anywhere", !r.parts.some((p) => p.text.includes(":")), said);
  ok("every part ends with punctuation the synthesiser can pause on",
    r.parts.every((p) => /[.؟!]$/.test(p.text.trim())));
  const s = seconds(r.parts);
  ok(`about nine seconds out loud, not twenty (${s.toFixed(1)}s)`, s <= 11, said);
  // The read-aloud bridge caches a sentence for good: a key whose text moved
  // with the question would be a new paid render on every question.
  const clips = buildClipLines("shouq", places);
  ok("each keyed part is one fixed sentence", r.parts.every((p) => !p.key || clips[p.key] === p.text));
}

console.log("\n── the echo is only for spoken questions ──");
{
  const typed = ask("قهوة هادية");
  ok("typed search does not echo", !typed.say(typed.parts).includes("قهوة هادية؟"));
  ok("typed search still recommends", typed.say(typed.parts).startsWith("جرّب "));
  const r = ask("قهوة هادية", { asked: "قهوة هادية" });
  ok("the echo is skipped on the recorded-clip path", r.parts.find((p) => p.text.includes("؟") && !p.key)?.optional === true);
}

console.log("\n── empty and partial results ──");
{
  const none = ask("زقزقة", { asked: "زقزقة" });
  ok("the query really has no match", none.hits.length === 0);
  ok("no results still echoes what was heard", none.say(none.parts).includes("زقزقة؟"));
  ok("no results gives an actionable line", none.say(none.parts).includes(GENERIC_LINES["search-empty"]));
  ok("no results never invents a place", !none.parts.some((p) => (p.key || "").startsWith("try-")));
}

console.log("\n── a question with no topic gets a pick for the hour ──");
{
  /* «وين أروح الحين» — the commonest question there is — searched «اروح» and
     «حين», found nothing, and she said «ما لقيت شي». */
  for (const q of ["وين أروح الحين", "وين نطلع", "زهقان", "ملل"]) {
    for (const [label, clock] of [["August afternoon", AUG], ["a January evening", { month: 0, hour: 20 }]]) {
      const r = ask(q, clock);
      ok(`«${q}», ${label}: she names a place`, r.fallback && r.parts.some((p) => p.key?.startsWith("try-")),
        r.say(r.parts));
    }
  }
  const summerDay = ask("وين أروح الحين", AUG).hitPlaces[0];
  ok(`at two in an August afternoon it is indoors (${summerDay?.slug})`, summerDay?.setting === "indoor");
  ok("and its best time is the afternoon, not «روح الصبح»", /العصر/.test(summerDay?.bestTimeAr ?? ""), summerDay?.bestTimeAr);
  const evening = ask("وين نطلع", { month: 0, hour: 20 }).hitPlaces[0];
  ok(`a January evening is the sea and a «سهرة» (${evening?.slug})`,
    evening?.tagsAr.includes("بحر") && evening?.tagsAr.includes("سهرة"));
  const morning = ask("زهقان", { month: 0, hour: 8 }).hitPlaces[0];
  ok(`a January morning is a walk outdoors (${morning?.slug})`,
    morning?.setting !== "indoor" && morning?.tagsAr.includes("مشي"));
  ok("the pick is the same pick every time for the same hour",
    JSON.stringify(defaultPicks(places, AUG).map((p) => p.slug)) === JSON.stringify(defaultPicks(places, AUG).map((p) => p.slug)));
  // «وين» alone is the site's own name; it still finds the page about it.
  ok("«وين» alone is not topicless — it is the site's name", !ask("وين").fallback);
  ok("a going-out word beside a real one searches the real one",
    !ask("زهقان أبي بحر").fallback && ask("زهقان أبي بحر").hitPlaces[0]?.tagsAr.includes("بحر"));
}

console.log("\n── the picks a review measured as wrong ──");
{
  /* Each measured on 3 October against the live answer, which was wrong:
     «ملاهي» fuzzed onto «مقاهي» and recommended a tea house; «بر» (the
     desert) prefix-matched «برد/برجر» and gave the Avenues; «مكان للبنات»
     fuzzed «للناس» onto a farm; «مطعم رخيص» led with the dearest grill;
     «سائح» found a cultural centre on «بالكويت»; «اسهر» fuzzed onto «اسهل»;
     «مطعن» found the towers' restaurant in prose. */
  const top = (q, clock = JAN) => ask(q, clock).hitPlaces[0]?.slug;
  // Rides, wherever the guide has them: the two parks were gone by 23 December
  // (`closed` in places.ts), and others say «ألعاب» of themselves.
  const rides = places.filter((p) => !p.closed && /ألعاب|زحاليق/.test([p.descriptionAr, ...p.highlightsAr, ...p.tagsAr].join(" "))).map((p) => p.slug);
  const cases = [
    ["ملاهي", rides],
    ["ملاهي للعيال", rides],
    ["بر", ["wafra-farms", "sabah-al-ahmad-sea-city"]],
    ["مطعم رخيص", ["tunis-street"]],
    ["سائح أول مرة بالكويت", ["kuwait-towers"]],
  ];
  for (const [q, good] of cases) ok(`«${q}» → ${good.join(" or ")} (${top(q)})`, good.includes(top(q)));
  const girls = ask("مكان للبنات").hitPlaces[0];
  ok(`«مكان للبنات» is somewhere to sit with friends, not a farm (${girls?.slug})`,
    girls && girls.slug !== "wafra-farms" && girls.tagsAr.includes("ربع"));
  const nightOut = ask("وين اسهر").hitPlaces[0];
  ok(`«وين اسهر» is an evening out (${nightOut?.slug})`, nightOut?.tagsAr.includes("سهرة"));
  ok("and nothing it matched was «اسهل» or «اشهر»",
    !ask("وين اسهر").hits.some((h) => h.matched.some((m) => m === "اسهل" || m === "اشهر")));
  const typo = ask("مطعن").hitPlaces[0];
  ok(`«مطعن» is read as «مطعم» — a restaurant (${typo?.slug})`, typo?.category === "restaurants");
  ok("«جديد» no longer matches the rating word «جيد»", !search("مكان جديد", index, { limit: 40 }).some((h) => h.matched.includes("جيد")));
  // The summer: «قهوة» at two in an August afternoon led with a tea house in
  // an open courtyard, under a warning not to go before sunset.
  const coffee = ask("قهوة", AUG).hitPlaces[0];
  ok(`summer coffee is not outdoor-first (${coffee?.slug})`, coffee?.setting !== "outdoor");
  ok("the same coffee question in January may be the courtyard", ask("قهوة", JAN).hitPlaces[0]?.setting === "outdoor");
  ok("asking for the sea in August still gets the sea", ask("قهوة على البحر", AUG).hitPlaces[0]?.tagsAr.includes("بحر"));
  ok("at night in August nothing is pushed down for the heat",
    ask("قهوة", AUG_NIGHT).hitPlaces[0]?.slug === ask("قهوة", JAN).hitPlaces[0]?.slug);
  ok("«مو غالي» is a price, not the word «غالي»", (ask("مطعم مو غالي").hitPlaces[0]?.priceLevel ?? 9) <= 1);
  ok("«مطعم غالي فخم» is not turned cheap", (ask("مطعم غالي فخم").hitPlaces[0]?.priceLevel ?? 0) >= 2);
}

console.log("\n── Kuwait summer: one piece of advice, never two ──");
{
  ok("June–September are summer", [5, 6, 7, 8].every(isSummerMonth));
  ok("October–May are not", [9, 10, 11, 0, 1, 2, 3, 4].every((m) => !isSummerMonth(m)));

  const partsFor = (place, month, hour) =>
    answerParts([{ doc: { id: `place:${place.slug}`, kind: "place", title: place.nameAr, subtitle: "" } }], [place], { month, hour })
      .map((p) => p.text).join(" ");
  const out = GENERIC_LINES["summer-outdoor"];
  const mixedWarn = GENERIC_LINES["summer-mixed"];
  const early = GENERIC_LINES["summer-early"];
  // A place that has closed is told as closed, and no hour of it is.
  const hot = places.filter((p) => !p.closed && p.setting !== "indoor" && !p.summerOk);
  const outdoor = hot.filter((p) => p.setting === "outdoor" && !isMorningPlace(p));
  const mixed = hot.filter((p) => p.setting === "mixed" && !isMorningPlace(p));
  const morning = hot.filter(isMorningPlace);
  const indoor = places.find((p) => p.setting === "indoor");
  ok(`the catalogue has all three kinds to get wrong (${outdoor.length}/${mixed.length}/${morning.length})`,
    outdoor.length > 0 && mixed.length > 0 && morning.length > 0);

  /* The contradiction this replaced: «أحلى وقت: العصر المتأخر. بس هذي أيام
     حر — لا تروح إلا بعد المغرب.» A sentence that says «not before sunset»
     must not stand beside one that names a daytime hour. */
  const DAY_WORDS = /(العصر|الصبح|الظهر|بدري)/;
  const contradicts = hot.filter((p) => {
    const said = partsFor(p, AUG.month, AUG.hour);
    return said.includes(out) && DAY_WORDS.test(said.replace(out, ""));
  });
  ok("no summer answer says «go by day» and «only after sunset» together", contradicts.length === 0,
    contradicts.map((p) => `${p.slug}: ${partsFor(p, 7, 14)}`).join("\n      "));
  ok("an outdoor place in August gets the heat line INSTEAD of its best time",
    outdoor.every((p) => partsFor(p, 7, 14).includes(out) && !partsFor(p, 7, 14).includes(`روح ${p.bestTimeAr}`)),
    outdoor.filter((p) => !partsFor(p, 7, 14).includes(out)).map((p) => p.slug).join(", "));
  ok("and in January its best time, with no heat line",
    outdoor.every((p) => partsFor(p, 0, 14).includes(`روح ${p.bestTimeAr}.`) && !partsFor(p, 0, 14).includes(out)));
  ok("no month given means no guess", !partsFor(outdoor[0], undefined, 14).includes(out));
  ok("an indoor place in August gets none of the three",
    ![out, mixedWarn, early].some((l) => partsFor(indoor, 7, 14).includes(l)));

  // The morning places — a market packed up by noon was told «لا تروح إلا
  // عقب المغرب».
  ok(`the morning places are the ones the owner named (${morning.map((p) => p.slug).join(", ")})`,
    ["friday-market", "wafra-farms", "fish-market", "souq-al-watiya"].every((s) => morning.some((p) => p.slug === s)));
  ok("a morning place in August is told to go early, never after sunset",
    morning.every((p) => partsFor(p, 7, 14).includes(early) && !partsFor(p, 7, 14).includes(out) && !partsFor(p, 7, 14).includes(mixedWarn)),
    morning.filter((p) => !partsFor(p, 7, 14).includes(early)).map((p) => p.slug).join(", "));

  ok("a mixed place in August keeps its best time, with the mixed line unless that time is the evening",
    mixed.every((p) => {
      const said = partsFor(p, 7, 14);
      const evening = /(المغرب|وقت الغروب|الليل|ليالي|العشا)/.test(p.bestTimeAr);
      return said.includes(`روح ${p.bestTimeAr}.`) && said.includes(mixedWarn) === !evening && !said.includes(out);
    }),
    mixed.map((p) => `${p.slug}: ${partsFor(p, 7, 14)}`).join("\n      "));
  // A mall's indoor half is usable at noon, so the advice must not be «stay away».
  ok("the mixed line names the air-conditioned half rather than refusing",
    mixedWarn.includes("المكيّف") && !mixedWarn.includes("لا تروح"), mixedWarn);

  /* At nine at night «لا تروح إلا عقب المغرب» has come true. */
  ok("at night in August no outdoor place is told to wait for sunset",
    outdoor.every((p) => !partsFor(p, 7, 21).includes(out)));
  ok("and no mixed place is given the daytime advice",
    mixed.every((p) => !partsFor(p, 7, 21).includes(mixedWarn)));
  ok("and an outdoor place whose best time includes the afternoon says nothing about when, rather than «روح العصر»",
    outdoor.every((p) => !DAY_WORDS.test(partsFor(p, 7, 21).replace(/^جرّب[^.]*\./, ""))),
    outdoor.filter((p) => DAY_WORDS.test(partsFor(p, 7, 21).replace(/^جرّب[^.]*\./, ""))).map((p) => partsFor(p, 7, 21)).join("\n      "));
  ok("the morning places still say «the morning» at night", morning.every((p) => partsFor(p, 7, 21).includes(`روح ${p.bestTimeAr}.`)));
  ok("no hour given means the daytime rule", partsFor(outdoor[0], 7, undefined).includes(out));
}

console.log("\n── /search and سالم name the same place ──");
{
  /* They used to order the same hits two ways: /search by the search's score,
     the chat through `reorderByReviews` first — so «مطعم كويتي» was فريج
     صويلح on the page (the stronger match) and ميس الغانم in the chat (the
     better reviewed of two near-equal ones). Both go through `answerOrder`
     now, reviews included, and the chat keeps the order it is given
     (salem-tools.test.mjs; the browser check is in salem.test.mjs).
     Asked with «ذهب» since 23 December: ميس الغانم's kitchen is Lebanese and
     its text says so now, so it is no longer near فريج صويلح on «كويتي». The
     two gold souqs are near-equal by score, and the old one is the one people
     review. */
  const raw = search("ذهب", index, { limit: 40 }).filter((h) => h.doc.kind === "place");
  const r = ask("ذهب");
  ok(`the reviews now order /search too («ذهب»: ${raw[0]?.doc.id} by score, ${r.hitPlaces[0]?.slug} answered)`,
    raw[0]?.doc.id === "place:souq-al-watiya" && r.hitPlaces[0]?.slug === "souq-al-mubarakiya");
  ok("and the chat's first card is that place", formatShowPlaces("ذهب", r.hits, places).slugs[0] === r.hitPlaces[0]?.slug);
  ok("«مطعم كويتي» is the Kuwaiti kitchen", ask("مطعم كويتي").hitPlaces[0]?.slug === "freej-swaileh", ask("مطعم كويتي").hitPlaces[0]?.slug);
}

console.log("\n── the place page says the same two lines ──");
{
  const p = places.find((x) => x.slug === "souq-al-mubarakiya");
  const parts = placeSuggestParts(p);
  ok("try, then when", parts.map((x) => x.key).join(",") === `try-${p.slug},best-${p.slug}`, JSON.stringify(parts));
}

console.log("\n── the recorded clips and the spoken fallback agree ──");
{
  let drift = [];
  let missing = [];
  const clips = buildClipLines("shouq", places);
  for (const q of ["قهوة", "بحر", "متحف", "مطاعم", "عيال", "تسوّق", "برجر", "فطور"]) {
    for (const month of [0, 7]) {
      const r = ask(q, { month });
      for (const part of r.parts) {
        if (part.optional) continue;
        if (!part.key) { missing.push(`${q}: "${part.text}"`); continue; }
        if (!(part.key in clips)) { missing.push(`${q}: key ${part.key}`); continue; }
        if (clips[part.key] !== part.text) drift.push(`${part.key}\n        clip: ${clips[part.key]}\n        said: ${part.text}`);
      }
    }
  }
  ok("every spoken part has a recorded clip", missing.length === 0, missing.slice(0, 3).join("\n      "));
  ok("no clip says something different from the fallback", drift.length === 0, drift.slice(0, 2).join("\n      "));
  ok("both personas record the same set of keys",
    JSON.stringify(Object.keys(buildClipLines("shouq", places)).sort()) ===
    JSON.stringify(Object.keys(buildClipLines("salem", places)).sort()));
  // «جرّب» is never said of a place that has closed, so nothing is recorded for it.
  const going = places.filter((p) => !p.closed);
  ok(`clip library covers all ${going.length} places there is something to go to`,
    going.length > 40 && going.every((p) => `try-${p.slug}` in clips && `best-${p.slug}` in clips));
  ok("and records nothing the answer no longer says",
    !Object.keys(clips).some((k) => /^(place|name)-|^(suggest|related)-intro$/.test(k)));
}

console.log("\n── phrasing details ──");
{
  const selfNamed = places.find((p) => p.nameAr.includes(p.areaAr));
  ok(`a place named after its area does not stutter (${selfNamed?.nameAr})`,
    selfNamed ? placeTryLine(selfNamed) === `جرّب ${selfNamed.nameAr}.` : true);
  const other = places.find((p) => !p.nameAr.includes(p.areaAr));
  ok("other places still say where they are, «ب» joined to the area", placeTryLine(other).includes(` ب${other.areaAr}.`));
  // «روح الأشهر الباردة» and «روح مواعيد الجولات» read badly; the data was
  // reworded (places.ts and schema.sql), and «أحلى وقت: وقت الغروب» no longer
  // stutters because the line no longer starts «أحلى وقت».
  const best = places.map((p) => `روح ${p.bestTimeAr}.`);
  ok("no best time reads «روح الأشهر…», «روح الربيع…» or «روح مواعيد…»",
    !best.some((l) => /^روح (الأشهر|الربيع|مواعيد)/.test(l)), best.filter((l) => /^روح (الأشهر|الربيع|مواعيد)/.test(l)).join(" | "));
}

console.log("\n── no single sentence is too long to be spoken in one breath ──");
/**
 * The browser's voice gets one utterance per part (see speakFallback), which
 * is what keeps an answer under the ceiling Chrome puts on a single utterance —
 * around fifteen seconds, after which it simply stops. Whole answers used to
 * be handed over in one call: 170 characters on average across all 44 places
 * and 227 at the longest, which at the pace the recorded clips are spoken
 * (~7.5 characters a second) is 23 seconds, and the cut landed on «أحلى وقت»
 * or the summer warning — the half that answers the question.
 *
 * Splitting only holds while the parts themselves stay sentence-sized. The
 * longest today is 82 characters, about eleven seconds; a tagline or a
 * description edited to twice that would put the ceiling back with nothing to
 * notice it. 110 leaves real headroom and still fails long before the cut.
 */
{
  const CEILING = 110;
  const long = [];
  for (const p of places) {
    const other = places.find((x) => x.slug !== p.slug);
    for (const month of [0, 6]) {
      const parts = answerParts(
        [{ doc: { id: p.slug, kind: "place", title: p.nameAr, subtitle: "" } },
         { doc: { id: other.slug, kind: "place", title: other.nameAr, subtitle: "" } }],
        [p, other],
        { month, hour: 14 }
      );
      for (const part of parts) {
        const said = forSpeech(part.text);
        if (said.length > CEILING) long.push(`${said.length} chars — ${said}`);
      }
    }
  }
  ok(`every spoken sentence is under ${CEILING} characters`, long.length === 0,
    long.slice(0, 3).join("\n      "));
}

console.log("\n── she answers every suggestion chip on the search page ──");
{
  const chips = ["قهوة هادية", "طلعة مع العيال", "بحر", "أكل كويتي", "متحف", "السالمية"];
  const bad = chips.filter((c) => {
    const r = ask(c, { asked: c, month: 0 });
    const said = r.say(r.parts);
    return said.includes(GENERIC_LINES["search-empty"]) || said.length < 40;
  });
  ok("no suggestion chip leaves her with nothing to say", bad.length === 0, bad.join(", "));
}

console.log("\n── nothing reaches a voice in a letter it cannot read ──");
/**
 * The catalogue is written the way a Kuwaiti writes: «چاي», «مچبوس», «سمچ»,
 * with چ (U+0686), which is not an Arabic letter. That is right on the page and
 * wrong in a speech engine — an Arabic voice is trained on the standard
 * alphabet and will drop the letter, spell it out, or say something else, and
 * report success either way.
 *
 * forSpeech folds them (see lib/arabic), so this asserts the fold covers
 * everything the catalogue actually contains — and keeps covering it. The
 * clip generator hashes forSpeech's output, so a letter that slips through is
 * not a rendering bug on someone's phone: it is baked into an mp3 that was
 * paid for.
 */
{
  const raw = [];
  const cooked = [];
  /* The recorded lines stopped carrying the tagline on 3 October, and with it
     every «چ» they had — so the corpus is the lines AND the prose the
     catalogue holds. A name or a best time spelt «چ» tomorrow would land in a
     clip; the fold is asserted over every string that could. */
  const corpus = [
    ...["shouq", "salem"].flatMap((persona) =>
      Object.entries(buildClipLines(persona, places)).map(([key, line]) => [`${persona}/${key}`, line])),
    ...places.flatMap((p) => [[`${p.slug}.tagline`, p.taglineAr], [`${p.slug}.description`, p.descriptionAr]]),
  ];
  for (const [key, line] of corpus) {
    if (NON_STANDARD_ARABIC.test(line)) raw.push(key);
    if (NON_STANDARD_ARABIC.test(forSpeech(line))) cooked.push(`${key}: ${forSpeech(line)}`);
  }
  // Stated first: if the catalogue ever stops containing one of these, the
  // assertion below would pass without testing the fold at all.
  ok(`the catalogue really does use them (${raw.length} line(s))`, raw.length > 0, raw.slice(0, 3).join(", "));
  ok("and not one survives into what a voice is handed", cooked.length === 0, cooked.slice(0, 3).join("\n      "));
  ok("«چاي» becomes something an Arabic engine can say", forSpeech("چاي كرك") === "تشاي كرك", forSpeech("چاي كرك"));
  ok("and the page itself is left alone",
    places.some((p) => /چ/.test(p.taglineAr + p.descriptionAr)));
}


/* 8 October — read off a battery of 52 questions against the live build,
   where every one of these was searched: greetings answered «ما لقيت شي
   بهالكلمة», «قريب مني» answered with a Friday market, «الجهراء» with a
   generic miss, a Japanese restaurant with a Kuwaiti grill and no word about
   it, camping with a mall, and an outing with the fairground. */
console.log("\n── what is said to a person is answered as such, on /search too ──");
{
  const r = ask("السلام عليكم");
  ok("«السلام عليكم» is read as a greeting, not searched", r.special?.kind === "social" && r.special.act === "salam");
  ok("and answered «وعليكم السلام»", r.parts[0]?.key === "social-salam", r.say(r.parts));
  ok("then asked what they want", r.parts.some((p) => p.key === "ask-what" && p.note), r.say(r.parts));
  ok("never «ما لقيت شي»", !r.say(r.parts).includes("ما لقيت"), r.say(r.parts));
  ok("with the hour's picks under it, as a topicless question gets", r.fallback && r.hitPlaces.length > 0);
  const t = ask("شكراً");
  ok("«شكراً» is thanked back", t.parts[0]?.key === "social-thanks", t.say(t.parts));
  ok("and shows nothing — nothing was asked", t.hits.length === 0);
  const g = ask("هلا، أبي قهوة");
  ok("a greeting in front of a question is said back first", g.parts[0]?.key === "social-greet" && g.parts[0].note, g.say(g.parts));
  ok("and the question is answered after it", g.parts.some((p) => p.key?.startsWith("try-")), g.say(g.parts));
  ok("with a coffee place — the greeting was not searched", g.hitPlaces[0]?.category === "coffee", g.hitPlaces[0]?.slug);
  ok("and nothing is said to be missing", !g.missed, JSON.stringify(g.missed));
  const w = ask("مين أنت");
  ok("«مين أنت» names her", w.parts[0]?.key === "social-who" && w.parts[0].text.includes("شوق"), w.say(w.parts));
  const h = ask("يا شوق شلونك");
  ok("«يا شوق شلونك» is «how are you» to her", h.special?.act === "how", JSON.stringify(h.special));
  // Every keyed social line is a fixed sentence in the clip library, both voices.
  const clips = { shouq: buildClipLines("shouq", places), salem: buildClipLines("salem", places) };
  const keys = [...r.parts, ...t.parts, ...g.parts, ...w.parts].filter((p) => p.key).map((p) => p.key);
  ok("every keyed line is in شوق's clip library, as said", keys.every((k) => clips.shouq[k] === [...r.parts, ...t.parts, ...g.parts, ...w.parts].find((p) => p.key === k).text));
  ok("and سالم's library has the same keys, in his own name", keys.every((k) => k in clips.salem) && clips.salem["social-who"]?.includes("سالم"));
}

/* 2 December — off 4,793 replayed turns. The table held the masculine, so
   what is said to HER was searched: «شنو اسمج؟» named برج التحرير, «الله
   يعطيج العافية» a café (the search rewrote «العافية» to «كافيه»), «ألو» —
   the first word of every call the free call lands here — «ما لقيت شي
   بهالكلمة», and «عيدكم مبارك» شارع حمد المبارك. */
console.log("\n── the same said to her, and down a phone, is said to a person too ──");
{
  const name = ask("شنو اسمج؟");
  ok("«شنو اسمج؟» names her", name.parts[0]?.key === "social-who" && name.parts[0].text.includes("شوق"), name.say(name.parts));
  ok("and names no place", !name.parts.some((p) => p.key?.startsWith("try-")), name.say(name.parts));
  const alo = ask("الو");
  ok("«الو» is a hello", alo.special?.kind === "social" && alo.special.act === "greet", JSON.stringify(alo.special));
  ok("answered «هلا والله!», never «ما لقيت شي»", alo.parts[0]?.key === "social-greet" && !alo.say(alo.parts).includes("ما لقيت"), alo.say(alo.parts));
  const afia = ask("الله يعطيج العافية");
  ok("«الله يعطيج العافية» is answered «الله يعافيك»", afia.parts[0]?.key === "social-afia", afia.say(afia.parts));
  ok("and shows nothing — it was a café", afia.hits.length === 0, afia.hitPlaces[0]?.slug);
  const how = ask("مرحبا شوق شخبارج");
  ok("«مرحبا شوق شخبارج» is «how», after the hello", how.special?.act === "how" && how.special.opener === "greet", JSON.stringify(how.special));
  const eid = ask("عيدكم مبارك");
  ok("«عيدكم مبارك» is greeted back, not answered with a street", eid.special?.act === "greet" && !eid.parts.some((p) => p.key?.startsWith("try-")), eid.say(eid.parts));
  const call = ask("الو ابي قهوة");
  ok("«الو ابي قهوة» is greeted, then answered with a café", call.opener === "greet" && call.hitPlaces[0]?.category === "coffee", `${call.opener} ${call.hitPlaces[0]?.slug}`);
  ok("and «الو» is not said to be missing", !call.missed, JSON.stringify(call.missed));
  const night = ask("تصبحين على خير");
  ok("«تصبحين على خير» is a goodbye, not the science centre", night.parts[0]?.key === "social-bye" && night.hits.length === 0, night.say(night.parts));
  const helpHer = ask("إنت شنو تسوين؟");
  ok("«إنت شنو تسوين؟» is told what she does", helpHer.parts[0]?.key === "social-help", helpHer.say(helpHer.parts));
  // How she works is what she does; it was a mall, and «ما عندي «شلون» و«تشتغلين» بالضبط».
  const works = ask("شلون تشتغلين؟");
  ok("«شلون تشتغلين؟» is told what she does", works.special?.act === "help" && works.parts[0]?.key === "social-help", works.say(works.parts));
  ok("with nothing said to be missing", !works.missed, JSON.stringify(works.missed));
  // A Latin keyboard: «thanks a lot» searched «a lot» and named بيت لوذان.
  for (const q of ["thanks a lot", "thank you so much", "shukran", "mashkoor"]) {
    const r = ask(q);
    ok(`«${q}» is thanked back, and shows nothing`, r.parts[0]?.key === "social-thanks" && r.hits.length === 0, r.say(r.parts));
  }
  ok("«hala» is a hello", ask("hala").special?.act === "greet", JSON.stringify(ask("hala").special));
  ok("«shlonik» is «how are you»", ask("shlonik").special?.act === "how", JSON.stringify(ask("shlonik").special));
  ok("«what can you do» is told what she does", ask("what can you do").parts[0]?.key === "social-help", ask("what can you do").say(ask("what can you do").parts));
  // «چ» as it is typed: the fold writes it «تش».
  const che = ask("يعطيچ العافية");
  ok("«يعطيچ العافية» is answered «الله يعافيك», and shows nothing", che.parts[0]?.key === "social-afia" && che.hits.length === 0, che.say(che.parts));
  // The masculine reads as it did.
  const him = ask("شنو اسمك");
  ok("control: «شنو اسمك» still names her", him.parts[0]?.key === "social-who", him.say(him.parts));
}

/* 2 December, the same replay. A word said to a person was taken off BOTH ends
   of any message, so «سالم» came off «شارع سالم» and the street searched for
   was «شارع» (شارع حمد المبارك led; شارع سالم المبارك was fourth), «السلام»
   came off «متحف قصر السلام» (متحف الفن الحديث, with «ما عندي «قصر» بالضبط»),
   and «حلو» — a word the index writes on every well-rated place — came off
   «ابي شي حلو» (بيت لوذان, with «ما عندي «ابي» بالضبط»). */
console.log("\n── a word said to a person stays when it is a word of the question ──");
{
  const street = ask("شارع سالم");
  ok("«شارع سالم» is searched whole", readQuestion("شارع سالم").query === "شارع سالم", readQuestion("شارع سالم").query);
  ok("and leads with شارع سالم المبارك", street.hitPlaces[0]?.slug === "salem-al-mubarak-street", street.hitPlaces[0]?.slug);
  const name = ask("سالم المبارك");
  ok("«سالم المبارك» leads with it too", name.hitPlaces[0]?.slug === "salem-al-mubarak-street", name.hitPlaces[0]?.slug);
  const go = ask("أبي أروح شارع سالم");
  ok("and so does «أبي أروح شارع سالم»", go.hitPlaces[0]?.slug === "salem-al-mubarak-street", go.hitPlaces[0]?.slug);
  // At seven on a December evening, the hour it was measured at: searched as
  // «متحف قصر», the palace (a morning place) fell behind another museum.
  const palace = ask("متحف قصر السلام", { month: 11, hour: 19 });
  ok("«متحف قصر السلام» is searched whole", readQuestion("متحف قصر السلام").query === "متحف قصر السلام", readQuestion("متحف قصر السلام").query);
  ok("and leads with قصر السلام, in the evening too", palace.hitPlaces[0]?.slug === "al-salam-palace", palace.hitPlaces[0]?.slug);
  ok("with nothing said to be missing", !palace.missed, JSON.stringify(palace.missed));
  const both = ask("السلام عليكم قصر السلام");
  ok("«السلام عليكم قصر السلام»: the salam is answered, the palace keeps its name",
    both.opener === "salam" && readQuestion("السلام عليكم قصر السلام").query === "قصر السلام" && both.hitPlaces[0]?.slug === "al-salam-palace",
    `${both.opener} «${readQuestion("السلام عليكم قصر السلام").query}» ${both.hitPlaces[0]?.slug}`);
  const nice = ask("ابي شي حلو");
  ok("«ابي شي حلو» keeps «حلو»", readQuestion("ابي شي حلو").query === "ابي شي حلو", readQuestion("ابي شي حلو").query);
  ok("and «ابي» is not said to be missing", !nice.missed, JSON.stringify(nice.missed));
  // «شاورمه» is «شاورما» spelt the spoken way; the answers floor dropped the
  // shawarma streets to «ما لقيت شي» (review, December).
  ok("«ابي شاورمه» still answers with شارع تونس", ask("ابي شاورمه").hitPlaces[0]?.slug === "tunis-street", ask("ابي شاورمه").hitPlaces[0]?.slug);
  // A named mall holds cafés and restaurants (review, December).
  for (const q of ["قهوة بالأفنيوز", "كافيهات الأفنيوز", "مطعم بسوق شرق"]) ok(`«${q}» names nothing as missing`, !ask(q).missed, JSON.stringify(ask(q).missed));
  ok("control: «مطعم قريب من المسجد الكبير» still owns up to «مطعم»", JSON.stringify(ask("مطعم قريب من المسجد الكبير").missed) === '["مطعم"]', JSON.stringify(ask("مطعم قريب من المسجد الكبير").missed));
  for (const [q, w] of [["عندي ضيوف", "عندي"], ["مو لازم يكون رخيص", "يكون"]]) ok(`«${q}» does not quote «${w}» back`, !(ask(q).missed ?? []).includes(w), JSON.stringify(ask(q).missed));
  // Review of 9 December: only what was typed is quoted, and a kind of place
  // the guide has is never said to be missing.
  ok("«شي بين الديرة والسالمية» quotes no word of the rewrite", !(ask("شي بين الديرة والسالمية").missed ?? []).some((w) => /مدينه|كويت/.test(w)), JSON.stringify(ask("شي بين الديرة والسالمية").missed));
  for (const [q, w] of [["قهوة مفتوحة متأخر", "قهوة"], ["مطعم مو غالي على البحر", "مطعم"]]) ok(`«${q}» does not say «${w}» is missing`, !(ask(q).missed ?? []).includes(w), JSON.stringify(ask(q).missed));
  ok("control: «مطعم ياباني» still owns up to «ياباني»", JSON.stringify(ask("مطعم ياباني").missed) === '["ياباني"]', JSON.stringify(ask("مطعم ياباني").missed));
  // The floor of 2 December dropped three things a person says to «ما لقيت شي».
  for (const [q, slug] of [["جاليه", "khiran"], ["وين الاحتفالات بهلا فبراير", "liberation-tower"]]) ok(`«${q}» answers with ${slug}`, ask(q).hitPlaces[0]?.slug === slug, ask(q).hitPlaces[0]?.slug);
  ok("«شنو تسوون ببياناتي؟» leads with the privacy page", ask("شنو تسوون ببياناتي؟").hits[0]?.doc.url?.includes("privacy"), ask("شنو تسوون ببياناتي؟").hits[0]?.doc.url);
  // «إلا» rules out what follows (review of 9 December): it was read by the
  // search alone, so «أي مكان إلا المولات» had no word left and was a dead end.
  {
    const r = ask("أي مكان إلا المولات");
    ok("«أي مكان إلا المولات» answers, and with no mall", r.hitPlaces.length > 0 && !r.hitPlaces.some((p) => p.category === "shopping"), r.hitPlaces.map((p) => p.slug).join());
  }
  ok("«ابي مكان حلو» keeps it too", readQuestion("ابي مكان حلو").query === "ابي مكان حلو" && !ask("ابي مكان حلو").missed, readQuestion("ابي مكان حلو").query);
  // Kept after ANY word, «حلو» became a thing the place had to have: the wide
  // guard was tried and these three went wrong on the replay.
  const breakfast = ask("أبي ريوق حلو", { month: 11, hour: 8 });
  ok("control: «أبي ريوق حلو» is not told «ما عندي «حلو»»", !breakfast.missed, JSON.stringify(breakfast.missed));
  const named = ask("هل الأفنيوز حلو؟", { month: 11, hour: 13 });
  ok("control: «هل الأفنيوز حلو؟» still leads with الأفنيوز", named.hitPlaces[0]?.slug === "the-avenues", named.hitPlaces[0]?.slug);
  ok("control: «مطعم زين» is searched as «مطعم»", readQuestion("مطعم زين").query === "مطعم", readQuestion("مطعم زين").query);
  // She is asked for, or asked whether she is him: answered about them.
  for (const q of ["وين شوق؟", "أبي أكلم شوق", "أبي شوق"]) {
    const r = ask(q);
    ok(`«${q}» is answered «أنا شوق», with no place named`, r.parts[0]?.key === "social-not-shouq" && !r.parts.some((p) => p.key?.startsWith("try-")), r.say(r.parts));
  }
  for (const q of ["إنت سالم؟", "إنتي سالم؟", "وين سالم؟", "أبي أكلم سالم"]) {
    const r = ask(q);
    ok(`«${q}» is told who she is, with no place named`, r.parts[0]?.key === "social-who" && !r.parts.some((p) => p.key?.startsWith("try-")), r.say(r.parts));
  }
  // What was right stays: a name called out around a question still comes off.
  for (const [q, left] of [["يا سالم أبي قهوة", "أبي قهوة"], ["قهوة يا شوق", "قهوة"], ["السلام عليكم أبي بحر", "أبي بحر"],
    ["قهوة حلوة", "قهوة"], ["طيب أبي قهوة", "أبي قهوة"], ["مطعم يا سالم", "مطعم"], ["سالم أبي قهوة", "أبي قهوة"]]) {
    ok(`control: «${q}» is searched as «${left}»`, readQuestion(q).query === left, readQuestion(q).query);
  }
  for (const [q, act] of [["حلو", "ok"], ["زين", "ok"], ["تمام حلو", "ok"], ["لا", "no"], ["يا سالم", "greet"], ["السلام", "salam"]]) {
    ok(`control: «${q}» alone is still «${act}»`, ask(q).special?.act === act, JSON.stringify(ask(q).special));
  }
}

console.log("\n── «قريب مني» asks where you are, instead of guessing ──");
{
  for (const q of ["قريب مني", "وين أقرب مكان", "شي قريب"]) {
    const r = ask(q);
    ok(`«${q}» asks for the area`, r.special?.kind === "near" && r.parts.some((p) => p.key === "ask-area"), r.say(r.parts));
    ok(`  and still shows the hour's picks`, r.fallback && r.hitPlaces.length > 0);
  }
}

console.log("\n── a part of Kuwait with nothing in it is named back ──");
{
  const cases = [["مطعم بالجهراء", "بالجهراء"], ["الجهراء", "بالجهراء"], ["كافيه بسلوى", "بسلوى"], ["صباح السالم", "بصباح السالم"]];
  for (const [q, said] of cases) {
    const r = ask(q);
    ok(`«${q}» → «ما عندي أماكن ${said}»`, r.special?.kind === "elsewhere" && r.say(r.parts).includes(`ما عندي أماكن ${said}`), r.say(r.parts));
    ok("  with no places and no «ما لقيت شي»", r.hits.length === 0 && !r.say(r.parts).includes("ما لقيت"));
  }
  /* 2 December: an area that was not on the list was guessed. «الرميثية»
     was the zoo (two edits from «رمزية» in its text), «بنيدر» a palace in
     بنيد القار, «جزيرة بوبيان» was read as «روبيان», and «الراي» — where
     سوق الجمعة and الأفنيوز are, under the spelling «الري» — found nothing. */
  for (const [q, said] of [["الرميثية", "بالرميثية"], ["قهوة بالرميثية", "بالرميثية"], ["العديلية", "بالعديلية"], ["الدسمة", "بالدسمة"],
    ["بنيدر", "ببنيدر"], ["مطعم بالمهبولة", "بالمهبولة"], ["جزيرة بوبيان", "ببوبيان"]]) {
    const r = ask(q);
    ok(`«${q}» → «ما عندي أماكن ${said}»`, r.special?.kind === "elsewhere" && r.hits.length === 0 && r.say(r.parts).includes(`ما عندي أماكن ${said}`), r.say(r.parts));
  }
  ok("«الراي» is الري, where the guide has places", ask("الراي").hitPlaces[0]?.areaAr === "الري", ask("الراي").hitPlaces[0]?.slug ?? "nothing");
  for (const q of ["الديرة", "العاصمة"]) {
    ok(`«${q}» is مدينة الكويت`, ask(q).hitPlaces[0]?.areaAr === "مدينة الكويت", `${ask(q).hitPlaces[0]?.slug} in ${ask(q).hitPlaces[0]?.areaAr}`);
  }
  // Controls: a one-word area name must not swallow the ordinary word beside it.
  ok("«حديقة الشهداء» is still حديقة الشهيد", ask("حديقة الشهداء").hitPlaces[0]?.slug === "al-shaheed-park", ask("حديقة الشهداء").hitPlaces[0]?.slug);
  for (const q of ["هدية", "الظهر", "نزهة", "مطعم شامي"]) ok(`«${q}» is no part of Kuwait`, ask(q).special?.kind !== "elsewhere", JSON.stringify(ask(q).special));
  // The palace is in الشويخ: the guide had it 4.7 km from where it stands until
  // 23 December. What it has at بنيد القار is the row of cafés on the water.
  ok("«بنيد القار» finds the cafés there", ask("بنيد القار").hitPlaces[0]?.slug === "gulf-road-cafes", ask("بنيد القار").hitPlaces[0]?.slug);
  ok("«اليران» is still a slip for الخيران", ask("اليران").hitPlaces[0]?.slug === "khiran", ask("اليران").hitPlaces[0]?.slug);
}

console.log("\n── a word the place did not answer is owned up to ──");
{
  const r = ask("مطعم ياباني");
  ok("«مطعم ياباني» still names a restaurant", r.hitPlaces[0]?.category === "restaurants", r.hitPlaces[0]?.slug);
  ok("and says «ياباني» is not what it has", r.parts.some((p) => p.note && p.text.includes("«ياباني»")), r.say(r.parts));
  ok("said before the place, not after", r.parts.findIndex((p) => p.note) < r.parts.findIndex((p) => p.key?.startsWith("try-")));
  const c = ask("قهوة هادية");
  ok("«قهوة هادية» has nothing to own up to", !c.missed && !c.parts.some((p) => p.note), JSON.stringify(c.missed));
  const f = ask("شاطئ في الفحيحيل");
  ok("«شاطئ في الفحيحيل» owns up to the area, as typed", f.missed?.includes("الفحيحيل"), JSON.stringify(f.missed));
}

console.log("\n── camping is the desert, not a mall ──");
{
  const r = ask("تخييم");
  const k = ask("كشتة");
  ok("«تخييم» finds something", r.hitPlaces.length > 0);
  ok("and it is what «كشتة» finds, not a mall", r.hitPlaces[0]?.slug === k.hitPlaces[0]?.slug && r.hitPlaces[0]?.category !== "shopping", r.hitPlaces[0]?.slug);
}

console.log("\n── the outing is the outing ──");
{
  const r = ask("طلعة مع العيال");
  const k = ask("العيال");
  ok("«طلعة مع العيال» leads with what «العيال» leads with", r.hitPlaces[0]?.slug === k.hitPlaces[0]?.slug, `${r.hitPlaces[0]?.slug} vs ${k.hitPlaces[0]?.slug}`);
  ok("and the first place is a kids' place", r.hitPlaces[0]?.tagsAr.includes("عيال"), r.hitPlaces[0]?.slug);
  ok("«طلعة» alone is a wish to go out", ask("طلعة").fallback && ask("أبي طلعة").fallback);
}

console.log("\n── an area alone leads with its own places ──");
{
  for (const [q, area] of [["السالمية", "السالمية"], ["حولي", "حولي"], ["بالسالمية", "السالمية"]]) {
    for (const clock of [JAN, AUG_NIGHT, { month: 0, hour: 21 }]) {
      const r = ask(q, clock);
      ok(`«${q}» at ${clock.hour}:00 (month ${clock.month}) leads with a place in ${area}`, r.hitPlaces[0]?.areaAr === area, r.hitPlaces[0]?.slug);
    }
  }
}

console.log("\n── a morning market is not an evening answer ──");
{
  for (const q of ["العيال", "شي رخيص", "سوق"]) {
    const r = ask(q, { month: 0, hour: 20 });
    ok(`«${q}» at eight in the evening does not lead with a morning-only place`, r.hitPlaces[0] && !isMorningPlace(r.hitPlaces[0]), r.hitPlaces[0]?.slug);
  }
  const m = ask("سوق الجمعة", { month: 0, hour: 20 });
  ok("but a morning place asked for by name is still the answer", m.hitPlaces[0]?.slug === "friday-market", m.hitPlaces[0]?.slug);
  const d = ask("سوق", { month: 0, hour: 9 });
  ok("and in the morning the morning places are not pushed", d.hitPlaces.slice(0, 3).some((p) => isMorningPlace(p)), d.hitPlaces.slice(0, 3).map((p) => p.slug).join(","));
}

/* 2 December — read off 4,793 measured turns, grouped by what the reading got
   wrong. Each block below is one group; each case was run against the code
   before its fix and failed for the reason its comment gives. */
const top = (q, clock = JAN) => ask(q, clock).hitPlaces[0];
const firstNames = (q, clock = JAN) => ask(q, clock).hitPlaces.slice(0, 3).map((p) => p.nameAr).join("، ") || "لا شي";

console.log("\n── a function word is not a thing the guide lacks ──");
{
  /* «صوب», «عند», «أشتري», «عايز», «ودني», «أريد» were searched as topics and
     then quoted back — «ما عندي «صوب» بالضبط» — and the extra word cost an
     area question its own places: «صوب السالمية» led with a beach in
     المسيلة, «منطقة السالمية» with a mall in الفحيحيل. */
  for (const q of ["صوب السالمية", "عند الفحيحيل", "وين أشتري ذهب", "عايز مطعم كويس", "ودني سوق المباركية",
    "أريد مطعم", "ابغا قهوة", "وين أشتري تمر", "أبحث عن مطعم", "وش فيه بالسالمية"]) {
    const r = ask(q);
    ok(`«${q}» names a place and owns up to nothing`, r.hitPlaces.length > 0 && !r.missed, JSON.stringify(r.missed));
  }
  for (const q of ["صوب السالمية", "منطقة السالمية", "ماذا يوجد في السالمية", "جهة السالمية"]) {
    ok(`«${q}» leads with a place in السالمية`, top(q)?.areaAr === "السالمية", firstNames(q));
  }
  ok("«قهوة عند البحر» is «قهوة بحر»", top("قهوة عند البحر")?.slug === top("قهوة بحر")?.slug, firstNames("قهوة عند البحر"));
  // «بدي» prefix-matched «بديكور» and reordered the restaurants around it.
  ok("«بدي مطعم» is «مطعم»", top("بدي مطعم")?.slug === top("مطعم")?.slug, firstNames("بدي مطعم"));
  // The «we» of a verb the list holds as «I» — «نشوف», «نريد» — by rule, not by a second entry.
  for (const q of ["وين نشوف متحف", "نريد مطعم", "نبغى قهوة"]) {
    ok(`«${q}» owns up to nothing`, top(q) && !ask(q).missed, JSON.stringify(ask(q).missed));
  }
  // …and the rule is the verb's «ن», not any word that starts with one.
  ok("«نباتي» is still a word to search, and to miss", ask("مطعم نباتي").missed?.includes("نباتي") ?? false, JSON.stringify(ask("مطعم نباتي").missed));
}

console.log("\n── when is not what ──");
{
  /* «باجر» is no index term, so the typo repair read it as «برجر» and every
     question that said tomorrow was answered with a burger street, at every
     hour; «بكرة» was read as ب + «كرة» (the towers' globe), «باچر» folded to
     «باتشر», «اليوم» matched the tag «يوم كامل» (the fairground), «بالعيد»
     fuzzed onto «باليد», and «عقب/بعد» were searched and quoted back. */
  const now = ask("وين نروح");
  for (const q of ["وين نروح باجر", "وين نروح اليوم", "وين نروح بكرة", "وين نروح باچر", "وين نروح بالعيد",
    "وين نروح السبت", "وبعدين وين نروح؟", "وين نروح هاليوم"]) {
    const r = ask(q);
    ok(`«${q}» is «وين نروح»: the hour's pick`, r.fallback && !r.special && r.hitPlaces[0]?.slug === now.hitPlaces[0]?.slug,
      `${r.fallback ? "picks" : "searched"}: ${firstNames(q)}`);
  }
  const c = ask("قهوة باجر الصبح");
  /* No café has a morning line, so «الصبح» is owned up to (U15, 2 December);
     «باجر» never is. */
  ok("«قهوة باجر الصبح» is «قهوة الصبح», and «باجر» is not owned up to",
    c.hitPlaces[0] && c.hitPlaces[0].slug === top("قهوة الصبح")?.slug && !(c.missed ?? []).some((w) => /باجر/.test(w)),
    `${firstNames("قهوة باجر الصبح")} ${JSON.stringify(c.missed)}`);
  ok("«حديقة الحيوان باجر», in the morning, is the zoo",
    top("حديقة الحيوان باجر", { month: 0, hour: 10 })?.slug === "kuwait-zoo", firstNames("حديقة الحيوان باجر", { month: 0, hour: 10 }));
  ok("«باجر» alone is nothing to search — and not burgers", ask("باجر").hits.length === 0, firstNames("باجر"));
  for (const [q, word] of [["عقب المغرب وين نروح", "عقب"], ["مطعم بعد المغرب", "بعد"], ["وين نفطر برمضان", "برمضان"]]) {
    ok(`«${q}» does not own up to «${word}»`, !(ask(q).missed ?? []).includes(word), JSON.stringify(ask(q).missed));
  }
  // What the table leaves alone, each for a measured reason.
  ok("«سوق الجمعة» is still the Friday market", top("سوق الجمعة")?.slug === "friday-market", firstNames("سوق الجمعة"));
  ok("«مكان بعيد» is still «far», not «at Eid»", readWords("مكان بعيد", index).join() === "بعيد", readWords("مكان بعيد", index).join());
  ok("«طلعة يوم كامل» still leads with the «يوم كامل» places",
    ask("طلعة يوم كامل").hitPlaces.slice(0, 3).every((p) => p.tagsAr.includes("يوم كامل")), firstNames("طلعة يوم كامل"));
  // «الأحد» is «احد» to the tokeniser, and behind «و» that is «واحد»: a draft
  // read the whole question as Sunday. Since 23 December «واحد» is a count,
  // like «لعشرة» — said around the question — so what is left to hold is that
  // «أفخم واحد» still asks for the smart ones.
  ok("«أفخم واحد» asks for «أفخم», and is not Sunday", readWords("أفخم واحد", index).join() === "افخم" && top("أفخم واحد")?.priceLevel === 3,
    `${readWords("أفخم واحد", index).join()} → ${top("أفخم واحد")?.slug}`);
  ok("«برج الساعة» is still the clock tower's palace", top("برج الساعة")?.slug === "seif-palace", firstNames("برج الساعة"));
}

console.log("\n── who is coming never empties the question ──");
{
  /* «زوجتي», «أمي», «جدتي», «رفيجاتي» have no tag and no entry, and «طلعة»
     and «وين» are filler — so the one unknown word was all there was to
     search: «ما لقيت شي بهالكلمة». «ريلي» fuzzed onto «رملي» and answered
     with a beach; «خالي» was rewritten to «غالي» and answered with a mall. */
  const pick = ask("وين نروح").hitPlaces[0]?.slug;
  for (const q of ["طلعة مع زوجتي", "وين آخذ أمي وأبوي", "وين أودي جدتي", "وين أطلع مع رفيجاتي", "وين أطلع مع ريلي",
    "طلعة مع خالي", "مع زوجي"]) {
    const r = ask(q);
    ok(`«${q}» gets the hour's pick`, r.fallback && !r.special && r.hitPlaces[0]?.slug === pick,
      `${r.fallback ? "picks" : "searched"}: ${firstNames(q)}`);
  }
  for (const q of ["مطعم مع زوجتي", "مع زوجتي والعيال", "أنا وحبيبتي وين نتعشى", "قهوة مع أمي"]) {
    ok(`«${q}» names a place and owns up to nothing`, top(q) && !ask(q).missed, JSON.stringify(ask(q).missed));
  }
  ok("«مع زوجتي والعيال» is still about the kids", top("مع زوجتي والعيال")?.tagsAr.includes("عيال"), firstNames("مع زوجتي والعيال"));
  // The words that DO have a tag are searched as they were: a kids' word in
  // the dropped table emptied «عيالي زهقانين» when it was tried.
  ok("«عيالي مراهقين وين أوديهم» still leads with a kids' place", top("عيالي مراهقين وين أوديهم")?.tagsAr.includes("عيال"),
    firstNames("عيالي مراهقين وين أوديهم"));
  ok("«مع أهلي» is still a family place, searched", !ask("مع أهلي").fallback && top("مع أهلي")?.tagsAr.includes("عوائل"), firstNames("مع أهلي"));
  ok("«مع ربعي» is still the friends' places, searched", !ask("مع ربعي").fallback && top("مع ربعي")?.tagsAr.includes("ربع"), firstNames("مع ربعي"));
  // A son or a daughter is «عيال», the tag — read as that word, not dropped.
  ok("«ولدي عمره عشر سنين ويحب العلوم» leads with a science place for children",
    ["kuwait-science-centre", "abdullah-al-salem-cultural-centre"].includes(top("ولدي عمره عشر سنين ويحب العلوم")?.slug),
    firstNames("ولدي عمره عشر سنين ويحب العلوم"));
  ok("«عيد ميلاد بنتي» finds the children's places", top("عيد ميلاد بنتي")?.tagsAr.includes("عيال"), firstNames("عيد ميلاد بنتي"));
}

console.log("\n── «I don't know where to go», «suggest something», «what is there» ──");
{
  /* A wish to go out was known from twelve words. «مادري», «محتار»,
     «اقترحي علي», «تنصحيني», «متضايق» were in none of the lists, so each was
     searched: «ما لقيت شي بهالكلمة», or whatever the word fuzzed onto. «ما
     أدري» lost its «أدري» to the negation reading and was left with nothing.
     And a question that is ALL filler is searched as typed, so «شنو فيه» was
     the fairground and «شنو أكو» was أكوا بارك, on the prefix «اكو». */
  const pick = ask("وين أروح الحين").hitPlaces[0]?.slug;
  for (const q of ["مادري وين أروح", "ما أدري وين أروح", "اقترحي علي", "وين تنصحيني أروح؟", "محتار وين أروح", "شنو فيه",
    "شنو أكو", "زهقانين وين نروح", "وش تنصحني", "متضايق أبي أغير جو", "أين أذهب اليوم", "عطني اقتراح"]) {
    const r = ask(q);
    ok(`«${q}» gets the pick «وين أروح الحين» gets`, r.fallback && !r.special && r.hitPlaces[0]?.slug === pick,
      `${r.fallback ? "picks" : "searched"}: ${firstNames(q)}`);
  }
  for (const [q, cat] of [["اقترح علي مطعم", "restaurants"], ["مادري شنو آكل", "restaurants"], ["اقترحي علي قهوة هادية", "coffee"]]) {
    const r = ask(q);
    ok(`«${q}» keeps its topic, and owns up to nothing`, !r.fallback && r.hitPlaces[0]?.category === cat && !r.missed,
      `${firstNames(q)} ${JSON.stringify(r.missed)}`);
  }
  /* «مكان» and «شي» ask for somewhere, anywhere: «أبي مكان حلو» was a souq on
     the word «مكان» in its prose, under «ما عندي «ابي» بالضبط». */
  for (const q of ["أبي مكان حلو", "أي مكان", "أي شي"]) {
    const r = ask(q);
    ok(`«${q}» gets that pick too`, r.fallback && !r.special && r.hitPlaces[0]?.slug === pick, `${r.fallback ? "picks" : "searched"}: ${firstNames(q)}`);
  }
  /* And filler that is no wish at all is nothing to search. It was searched
     as typed when it was all there was, so each word added to the list made
     more questions answer with whatever «فيه» or «على» touches. */
  for (const q of ["تنصحني فيه؟", "منطقة", "على", "ماذا يوجد", "وين ألاقي"]) {
    ok(`«${q}» has nothing to search, and names no place`, ask(q).hits.length === 0 && !ask(q).fallback, firstNames(q));
  }
  ok("«وين» alone still finds the page about وين", ask("وين").hits.some((h) => h.doc.id === "page:about"));
  // What must not become a pick.
  ok("«وين أقرب مكان» still asks where you are", ask("وين أقرب مكان").special?.kind === "near");
  ok("and so do «شي قريب» and «شنو قريب مني»", ask("شي قريب").special?.kind === "near" && ask("شنو قريب مني").special?.kind === "near");
  ok("«ما أبي أطلع» is not a wish to go out", !ask("ما أبي أطلع").fallback, firstNames("ما أبي أطلع"));
  ok("«وين» alone is still the site's name", !ask("وين").fallback);
  ok("«شنو فيه بالسالمية» is still a question about السالمية", top("شنو فيه بالسالمية")?.areaAr === "السالمية", firstNames("شنو فيه بالسالمية"));
}

console.log("\n── the same word, however it was typed ──");
{
  /* Six folds the reading did not have. A letter held three times was one
     letter and a letter typed twice was a stranger («سووق», «بحرر»); «عال»
     and «بهال» were no particles («عالبحر», «بهالحر»); two words with the
     space lost were split only when both halves had a posting, and only
     after the filler had been dropped («ابيقهوة» found nothing, «وينمطعم»
     said «ما عندي «وين»»); «سمچ» was a synonym, at a synonym's weight, and
     the «ج» spelling had no entry; and a verb's «أ» was taken for the
     article, so «ألعب» was «عب» and led with a ferry («عبّارة»). */
  ok("«سووق المباركيه» is سوق المباركية", top("سووق المباركيه")?.slug === "souq-al-mubarakiya", firstNames("سووق المباركيه"));
  ok("«بيت السدوو» is بيت السدو", top("بيت السدوو")?.slug === "sadu-house", firstNames("بيت السدوو"));
  ok("«بحرر» is the sea", top("بحرر")?.slug === top("بحر")?.slug, firstNames("بحرر"));
  for (const [q, bare] of [["ابيقهوة", "قهوة"], ["ابيمطعم", "مطعم"], ["وينمطعم", "مطعم"], ["مكانللعيال", "للعيال"]]) {
    const r = ask(q);
    ok(`«${q}» is «${bare}», with nothing owned up to`, r.hitPlaces[0] && r.hitPlaces[0].slug === top(bare)?.slug && !r.missed,
      `${firstNames(q)} ${JSON.stringify(r.missed)}`);
  }
  ok("«مطعم عالبحر» is «مطعم على البحر», down its first three", firstNames("مطعم عالبحر") === firstNames("مطعم على البحر"),
    `${firstNames("مطعم عالبحر")} vs ${firstNames("مطعم على البحر")}`);
  ok("«قهوة عالبحر» is «قهوة على البحر»", top("قهوة عالبحر")?.slug === top("قهوة على البحر")?.slug, firstNames("قهوة عالبحر"));
  ok("«وين أروح بهالحر؟» in August is «وين أروح بالحر»: indoors",
    top("وين أروح بهالحر؟", AUG)?.setting === "indoor" && top("وين أروح بهالحر؟", AUG)?.slug === top("وين أروح بالحر", AUG)?.slug, firstNames("وين أروح بهالحر؟", AUG));
  for (const q of ["سوق السمچ", "سوق السمج"]) {
    ok(`«${q}», in the morning, is the fish market`, top(q, { month: 0, hour: 10 })?.slug === "fish-market", firstNames(q, { month: 0, hour: 10 }));
  }
  // Nobody grills it there: the restaurants beside the market closed with
  // سوق شرق in January 2026, so «مطعم سمك» is a kitchen that cooks fish.
  ok("«مطعم سمج» reads as «مطعم سمك», and is a restaurant that has it",
    top("مطعم سمج", { month: 0, hour: 10 })?.slug === top("مطعم سمك", { month: 0, hour: 10 })?.slug && top("مطعم سمج", { month: 0, hour: 10 })?.slug === "freej-swaileh",
    firstNames("مطعم سمج", { month: 0, hour: 10 }));
  ok("«سوق شرج» is سوق شرق, as it is said", top("سوق شرج", { month: 0, hour: 15 })?.slug === "souq-sharq", firstNames("سوق شرج", { month: 0, hour: 15 }));
  ok("«وين ألعب» is the rides, not a ferry", top("وين ألعب")?.category === "family", firstNames("وين ألعب"));
  ok("«وين ألقى مطعم» is «مطعم», with nothing owned up to", top("وين ألقى مطعم")?.slug === top("مطعم")?.slug && !ask("وين ألقى مطعم").missed,
    JSON.stringify(ask("وين ألقى مطعم").missed));
  // What the folds must leave alone.
  ok("«سالمهي» is still not split into «سالم» + «هي»", readWords("سالمهي", index).length === 1, readWords("سالمهي", index).join(" + "));
  ok("«للعيال» is still «عيال»", top("للعيال")?.slug === top("عيال")?.slug);
  ok("«مطاعممم» is still «مطاعم»", readWords("مطاعممم", index).join() === "مطاعم");
  // A doubled letter that IS the word: «حمّام» typed without its shadda, «ممشى», «مكان».
  ok("a word that is spelt with a doubled letter keeps it", readWords("ممشى", index).join() === "ممشي" && top("شارع الخليج")?.slug === ask("شارع الخليج").hitPlaces[0]?.slug);
  ok("«عالم» is not «عال» + «م»", readWords("عالم", index).join() === "عالم", readWords("عالم", index).join());
}

console.log("\n── the small words around a question (2 December) ──");
{
  const quiet = (q, slug, note) => {
    const r = ask(q);
    ok(`«${q}» → ${slug}, nothing owned up to  (${note})`, r.hitPlaces[0]?.slug === slug && !r.missed,
      `${firstNames(q)} ${JSON.stringify(r.missed)}`);
  };
  // U01: a question about a named place is the place.
  quiet("متى يفتح الأفنيوز", "the-avenues", "«متى» and «يفتح» were quoted back");
  quiet("كم سعر تذكرة أكوا بارك", "aqua-park", "«كم» pulled the causeway");
  // U22: the weather that sends people indoors.
  ok("«وين أروح والجو غبار» is indoors", top("وين أروح والجو غبار")?.setting === "indoor", firstNames("وين أروح والجو غبار"));
  ok("«أحسن مطعم» owns up to nothing", top("أحسن مطعم")?.category === "restaurants" && !ask("أحسن مطعم").missed, JSON.stringify(ask("أحسن مطعم").missed));
  // U08, U21: a softener, «or», «only».
  ok("«قهوة شوي هادية» owns up to nothing", !ask("قهوة شوي هادية").missed, JSON.stringify(ask("قهوة شوي هادية").missed));
  ok("«بس قهوة» is «قهوة»", top("بس قهوة")?.slug === top("قهوة")?.slug && !ask("بس قهوة").missed, JSON.stringify(ask("بس قهوة").missed));
  ok("«قهوة ولا شاي» owns up to nothing", !ask("قهوة ولا شاي").missed, JSON.stringify(ask("قهوة ولا شاي").missed));
  // U13: a negator with «و» glued on is still one.
  ok("«قهوة هادية ومو غالية» does not lack «غالية»", !!top("قهوة هادية ومو غالية") && !ask("قهوة هادية ومو غالية").missed?.some((w) => /غالي/.test(w)), JSON.stringify(ask("قهوة هادية ومو غالية").missed));
  ok("«قهوة ما فيها شيشة» does not lead with shisha", top("قهوة ما فيها شيشة") && !top("قهوة ما فيها شيشة").shisha, firstNames("قهوة ما فيها شيشة"));
  // U10: «after that» is a when, and a wish to go out.
  for (const q of ["وين نروح بعدها", "عقبها وين نروح"]) {
    ok(`«${q}» is the hour's picks`, readWords(q, index).length === 0 && top(q)?.slug === top("وين نروح")?.slug, firstNames(q));
  }
  // Control: a plain negation reads as before.
  ok("«قهوة مو غالية» still owns up to nothing", !ask("قهوة مو غالية").missed);
}

console.log("\n── a guess at another word is not claimed ──");
/* misspeltKey() read a real word as the synonym key one letter from it and
   answered that silently: «البلاج» was «بلاش» (free) and led with a mosque,
   «شاهي» was «شاطي», «كبار» «كباب» (2 December). */
{
  ok("«أبي أروح البلاج» leads with a beach", top("أبي أروح البلاج")?.category === "outdoors", firstNames("أبي أروح البلاج"));
  ok("«شاهي» leads with tea", top("شاهي")?.category === "coffee", firstNames("شاهي"));
  // It owned up to «كبار» until 23 December. The elderly are who is coming,
  // as «جدتي» is, so the question is a wish to go out and nothing is lacked.
  ok("«مكان حق كبار السن» is a wish to go out, and lacks nothing", ask("مكان حق كبار السن").fallback === true && !ask("مكان حق كبار السن").missed,
    JSON.stringify(ask("مكان حق كبار السن").missed));
  ok("…and is never kebab, which nobody typed", top("مكان حق كبار السن")?.slug !== "mais-alghanim", firstNames("مكان حق كبار السن"));
  // «نادي» was one letter from «هادي», and led with a quiet place it did not
  // claim. The guide has one — «ونادي رياضي», glued, in ٣٦٠'s own text — and
  // since 23 December a word is looked for behind the «و» it is written with.
  ok("«نادي» is the mall with a gym in it, not a quiet place", top("نادي")?.slug === "mall-360" && !ask("نادي").missed, firstNames("نادي"));
  // «حذاء» is two letters from half the index: named, or nothing at all.
  ok("«حذاء» finds nothing rather than a guess", !top("حذاء") || (ask("حذاء").missed ?? []).includes("حذاء"), firstNames("حذاء"));
  // Controls: a typo and an inflection are read and claimed.
  ok("«مطعن» is still a restaurant", top("مطعن")?.category === "restaurants");
  ok("«قهوة رخيصة» owns up to nothing", !ask("قهوة رخيصة").missed, JSON.stringify(ask("قهوة رخيصة").missed));
  ok("«نتعشا» owns up to nothing", !ask("نتعشا").missed, JSON.stringify(ask("نتعشا").missed));
}

console.log("\n── the note is for a thing, and near is asked (U21 U23 U02 U15) ──");
/* Measured on 4,793 turns (2 December): «ما عندي «X» بالضبط» was said of who
   is coming, of counts, of an ask already applied, of the leftover word of a
   name, and of the other half of «X ولا Y»; «<topic> قريب» was answered as
   the bare topic; a page the search put first was passed over for a place. */
{
  for (const q of ["عشا مع زوجتي", "قهوة مع صديقتي", "عزيمة عشا حق عشر أشخاص", "مطعم مسكر",
    "قهوة أو مطعم", "الأفنيوز ولا ٣٦٠؟", "مطعم وبعدين قهوة", "Avenues Kuwait"]) {
    const r = ask(q);
    ok(`«${q}» owns up to nothing`, !r.missed && !r.parts.some((p) => p.note), JSON.stringify(r.missed));
  }
  for (const [q, w] of [["مطعم ياباني", "ياباني"], ["مطعم بالشويخ", "بالشويخ"], ["مطعم ياباني ولا صيني", "ياباني"]]) {
    ok(`keeper: «${q}» still owns up to «${w}»`, (ask(q).missed ?? []).includes(w), JSON.stringify(ask(q).missed));
  }
  for (const q of ["مطعم قريب مني", "أقرب مول لي", "قهوة جنبي"]) {
    const r = ask(q);
    ok(`«${q}» asks where, with the topic's places under it`, r.special?.kind === "near" && r.hitPlaces.length > 0,
      `${JSON.stringify(r.special)} ${firstNames(q)}`);
  }
  for (const q of ["قهوة قريبة من السالمية", "قريب مني"]) {
    const r = ask(q);
    ok(`guard: «${q}» is as before`, q === "قريب مني" ? r.special?.kind === "near" : r.special?.kind !== "near", JSON.stringify(r.special));
  }
  const priv = ask("سياسة الخصوصية");
  ok("«سياسة الخصوصية» says the page and names no place", /أقرب شي لطلبك/.test(priv.say(priv.parts)) && !priv.parts.some((p) => p.note || p.key?.startsWith("try-")),
    priv.say(priv.parts));
  const cafe = ask("قهوة الصبح", { month: 11, hour: 19 });
  ok("«قهوة الصبح» in the evening leads with a café", cafe.hitPlaces[0]?.category === "coffee", firstNames("قهوة الصبح", { month: 11, hour: 19 }));
  ok("«عشا بميزانية» owns up to nothing", !ask("عشا بميزانية").missed, JSON.stringify(ask("عشا بميزانية").missed));
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) { console.log("FAILED:", fails.join(" | ")); process.exit(1); }
