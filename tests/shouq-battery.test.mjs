import { NEAREST, SYNONYMS, buildIndex, normalise, queryTokens, search, tokenize, variantsOf } from "@/lib/search";
import { places } from "@/lib/places";
import { answerParts } from "@/lib/voice-lines";
import { answerOrder, readAsks, readQuestion } from "@/lib/answer-order";
import { cafeTags, factAsked, trendAsked } from "@/lib/answer-wants";

/**
 * Is the answer actually right?
 *
 * The other answer suite checks the *shape* — that she echoes the question,
 * names a place, gives a reason and a time. Every one of those passes just as
 * well when she recommends a museum for «قهوة»: it asserts she names whatever
 * came first, never that the first is any good.
 *
 * So this asks real questions, in the Kuwaiti a person would actually say
 * them, and checks the category that comes back. It is the layer that catches
 * a search regression — a changed weight, a lost synonym — turning her from
 * useful into confidently wrong, which is the worst thing an assistant can be
 * and the thing a shape test cannot see.
 *
 * Each case names the categories that would be a *good* answer. Where more
 * than one is listed the question is genuinely open: «وين أتغدى» is fairly
 * answered by a restaurant or by fast food.
 */

let pass = 0;
const fails = [];
const ok = (name, cond, detail = "") => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fails.push(name); console.log(`  ✗ ${name}${detail ? "\n      " + detail : ""}`); }
};

const index = buildIndex(places);
const bySlug = new Map(places.map((p) => [p.slug, p]));

/** January, two in the afternoon: the answer as /search and سالم give it
 * (`answerOrder` — season, price, reviews), with no season to bend it. */
const CLOCK = { month: 0, hour: 14 };
function ask(q) {
  const { hits } = answerOrder(q, search(q, index, { limit: 40 }), index, places, CLOCK);
  const hitPlaces = hits
    .filter((h) => h.doc.kind === "place")
    .map((h) => bySlug.get(h.doc.id.replace(/^place:/, "")))
    .filter(Boolean);
  return { hits, hitPlaces, said: answerParts(hits, hitPlaces, { asked: q, ...CLOCK }).map((p) => p.text).join(" ") };
}

/** [question, acceptable categories, note] */
const BATTERY = [
  // --- the everyday ones, in the words people use -------------------------
  ["أبي قهوة", ["coffee"], "the plainest request there is"],
  ["وين أشرب كرك؟", ["coffee"], "karak is the local word, not 'tea'"],
  ["قهوة هادية", ["coffee"], "quiet coffee — the phrase on the search chips"],
  ["أبي أتغدى", ["restaurants", "fastfood"], "lunch"],
  ["مطعم سمك", ["restaurants"], "fish"],
  ["أبي برجر", ["fastfood", "restaurants"], "burger"],
  ["وين أتعشى مع العايلة؟", ["restaurants", "fastfood", "family"], "dinner with the family"],

  // --- outdoors and the sea ----------------------------------------------
  ["أبي أروح البحر", ["outdoors"], "the sea"],
  ["شاطئ", ["outdoors"], "beach, bare noun"],
  ["حديقة أمشي فيها", ["outdoors"], "a park to walk in"],

  // --- with children -------------------------------------------------------
  // culture belongs here: the Cultural Centre is tagged «عيال، عوائل» and is
  // a science museum a child would enjoy. Excluding it was my expectation
  // being narrow, not the ranking being wrong.
  ["مكان يناسب العيال", ["family", "outdoors", "culture"], "somewhere for the kids"],
  ["وين أطلع بالعيال؟", ["family", "outdoors", "culture"], "an outing with the kids"],
  ["ألعاب", ["family"], "rides"],

  // --- culture and landmarks ----------------------------------------------
  ["متحف", ["culture"], "museum"],
  ["أبي أشوف معلم في الكويت", ["landmarks", "culture"], "a landmark"],
  ["أبراج الكويت", ["landmarks"], "by name"],
  ["مسجد", ["culture"], "mosque"],

  // --- shopping ------------------------------------------------------------
  ["أبي أتسوق", ["shopping"], "shopping"],
  ["سوق قديم", ["shopping", "culture"], "an old souq"],
  ["مول", ["shopping"], "mall"],

  // --- how people actually type: typos, dialect, mixed script -------------
  ["قهوه", ["coffee"], "قهوة spelled with ه, which is how it is typed"],
  ["مطاعم", ["restaurants", "fastfood"], "the plural"],
  ["coffee", ["coffee"], "typed in English"],
  ["beach", ["outdoors"], "English, on an Arabic site"],

  // --- the intention, not the listing --------------------------------------
  //
  // Every place is described in the vocabulary of a LISTING — «موعد», «ربع»,
  // «ماركات» — and people type the vocabulary of an INTENTION. Same idea,
  // different register, and before the synonym entries these four returned
  // nothing at all. Each is checked for the category it should land in, not
  // merely for being non-empty: a synonym that answers with the wrong place
  // is worse than one that answers with none.
  ["رومانسي", ["coffee", "restaurants"], "a date — the catalogue tags this «موعد»"],
  // culture is here because بيت لوذان genuinely belongs: an arts house
  // running workshops for young local artists is a fair answer to «شباب»,
  // and it became the top hit the moment the place was added. Widening the
  // case beats narrowing the search.
  ["شباب", ["coffee", "fastfood", "restaurants", "culture"], "a young crowd — tagged «ربع»"],
  ["ملابس", ["shopping"], "shopping FOR something — tagged «ماركات»"],
  ["كتب", ["shopping"], "secondhand books, which is سوق الجمعة and nowhere else"],
  ["بارد", ["shopping", "restaurants", "culture"], "somewhere air-conditioned in the heat"],
  ["عائلي", ["family", "restaurants", "outdoors"], "family-friendly, spelled the common way"],

  // --- the Kuwaiti a person says, not the Arabic the catalogue writes -------
  //
  // Forty-five everyday Kuwaiti words were run through the index; fifteen
  // returned nothing. These are the ones where the concept WAS in the
  // catalogue under a different word — a register gap, not a content gap.
  // Each is here so the synonym that closed it cannot quietly go away.
  ["ريوق", ["restaurants", "fastfood", "shopping"], "breakfast in Kuwaiti; the catalogue says «فطور»"],
  ["نتريق", ["restaurants", "fastfood", "shopping"], "and the verb, which is how it gets asked"],
  ["چالت", ["outdoors"], "chalet in the Kuwaiti spelling — چ folds to تش, so it missed «شاليه» entirely"],
  ["عزيمة", ["restaurants"], "the singular; every tag in the catalogue is the plural «عزايم»"],
  ["مكان العيال يلعبون فيه", ["family", "culture"], "a parent says «يلعبون», the catalogue says «ألعاب»"],
  ["كشتة", ["outdoors"], "winter desert camping → «صحراء». No campsite exists; the desert does"],
  ["هيل", ["coffee"], "sits inside the highlight «قهوة عربية وهيل», glued to the و and unreachable"],
  // A mall is a fair answer here and not an obvious one: الكوت مول is tagged
  // «سهرة», and somewhere open late is what a غبقة actually needs.
  ["وين الغبقة", ["shopping", "restaurants", "fastfood", "coffee"], "the late Ramadan sitting → «سهرة»"],
];

console.log("\n── she answers the question that was asked ──");
for (const [q, wanted, note] of BATTERY) {
  const r = ask(q);
  const top = r.hitPlaces[0];
  ok(
    `«${q}» → ${wanted.join("/")}  (${note})`,
    !!top && wanted.includes(top.category),
    top ? `got ${top.category}: ${top.nameAr}` : "no result at all"
  );
}

console.log("\n── and the answer she speaks contains that place ──");
{
  // A right search result that never reaches the sentence helps nobody.
  let mismatches = 0;
  for (const [q] of BATTERY) {
    const r = ask(q);
    if (r.hitPlaces[0] && !r.said.includes(r.hitPlaces[0].nameAr)) mismatches++;
  }
  ok("every top result is named in what she says", mismatches === 0, `${mismatches} not spoken`);
}

console.log("\n── «شي في مكان»: both halves of the question count ──");
/**
 * People do not ask for a category and an area separately, they ask for
 * «قهوة في السالمية» in one breath. Before these cases the area half won
 * outright, because an area name is rare and therefore scores enormously
 * while the noun is spread thin across every place of that kind:
 *
 *   شاطئ في الفحيحيل  →  الكوت مول      a shopping centre, for «beach»
 *   كافيه بالسالمية   →  مجمع الفنار، then شاطئ المارينا — a BEACH, for «café»
 *
 * The noun is WHAT is wanted and the area is WHERE. A result matching only
 * the where has agreed about the map without answering the question, so it is
 * damped below anything matching the thing itself, and a place that genuinely
 * IS of the asked-for category is lifted over one that merely mentions the
 * word in its prose.
 */
{
  const inArea = (q, wanted, note) => {
    const top = ask(q).hitPlaces[0];
    ok(`«${q}» → ${wanted}  (${note})`, !!top && top.category === wanted,
      top ? `got ${top.category}: ${top.nameAr}` : "no result at all");
  };
  inArea("قهوة في السالمية", "coffee", "area present and stocked");
  inArea("كافيه بالسالمية", "coffee", "«كافيه» must reach the category, not a beach's prose");
  inArea("مطعم في حولي", "restaurants", "restaurant in Hawalli");
  // Nothing in the catalogue is a beach in Fahaheel. Answering with beaches
  // elsewhere is right; answering with a mall that happens to be in Fahaheel
  // is not, because the one thing she asked for is the one thing it is not.
  inArea("شاطئ في الفحيحيل", "outdoors", "no beach there — give beaches, not a local mall");
}

console.log("\n── the plural finds what the singular finds ──");
/**
 * Arabic does not form most plurals with a suffix, so no stemming gets from
 * «أسواق» to «سوق» — they share three letters in a different order. Measured
 * across fifteen pairs, six answered materially differently, and the plural
 * was the loser every time: «سوق» found fourteen places, «أسواق» found one.
 *
 * Asserted as a ratio rather than an exact count, so adding places to the
 * catalogue does not break the test while the property still holds.
 */
{
  const n = (q) => ask(q).hitPlaces.length;
  for (const [singular, plural] of [
    ["سوق", "أسواق"], ["مول", "مولات"], ["متحف", "متاحف"],
    ["جزيرة", "جزر"], ["بيت", "بيوت"], ["شارع", "شوارع"],
  ]) {
    const s = n(singular), p = n(plural);
    ok(`«${plural}» reaches most of what «${singular}» does`, p > 0 && p >= s / 2,
      `${singular}=${s}  ${plural}=${p}`);
  }
}

console.log("\n── a Latin keyboard is a supported way in ──");
/**
 * The index carries every place's English name, which covers «restaurant»,
 * «museum» and «mall» by accident — those words ARE in the names. The words
 * that are nobody's name returned nothing, and they are the ordinary ones: a
 * parent types «kids», not «Sheikh Abdullah Al Salem Cultural Centre».
 *
 * «cafe» failed for a different reason worth keeping a test on. The catalogue
 * says «Gulf Road Cafés», so the index held `cafés` with the accent and there
 * was no `cafe` term at all — not even for the fuzzy pass to reach. normalise()
 * folded Arabic thoroughly and left Latin alone.
 */
{
  const cat = (q) => ask(q).hitPlaces[0]?.category ?? "—";
  ok("«cafe» reaches a coffee place despite «Cafés» in the data", cat("cafe") === "coffee", cat("cafe"));
  ok("and so does «best cafe»", cat("best cafe") === "coffee", cat("best cafe"));
  ok("«kids» finds somewhere for children", ["family", "culture", "outdoors"].includes(cat("kids")), cat("kids"));
  ok("«seafood» finds the fish market", ask("seafood").hitPlaces[0]?.nameAr === "سوق السمك",
    ask("seafood").hitPlaces[0]?.nameAr ?? "لا شي");
  ok("«cheap» finds something rather than nothing", ask("cheap").hitPlaces.length > 0);
  // The accent must not come back: it is one term today, and the fold is what
  // stops the next French- or Spanish-derived name doing the same thing.
  ok("no index term mixes Latin letters with a diacritic",
    ![...index.postings.keys()].some((t) => /[a-z]/i.test(t) && /\P{ASCII}/u.test(t)),
    [...index.postings.keys()].filter((t) => /[a-z]/i.test(t) && /\P{ASCII}/u.test(t)).join(", "));
}

console.log("\n── a place we have nothing in is not the place next to it ──");
/**
 * الجهراء is a Kuwaiti governorate of half a million people and this
 * catalogue has nothing in it. One edit away is الزهراء — also real, and
 * about twenty kilometres away — so the fuzzy pass used to answer «أماكن في
 * الجهراء» with a mall in the wrong town, silently. The visitor is standing
 * in the place they just named, which makes it the worst possible substitution
 * to make without saying so.
 */
{
  const jahra = ask("أماكن في الجهراء");
  ok("«الجهراء» never resolves to «الزهراء»",
    !jahra.hitPlaces.some((p) => p.areaAr === "الزهراء"),
    jahra.hitPlaces.slice(0, 3).map((p) => `${p.nameAr}/${p.areaAr}`).join(", ") || "لا شي");
  ok("«الجهراء» on its own finds nothing rather than reaching",
    ask("الجهراء").hits.length === 0,
    `${ask("الجهراء").hits.length} hits`);

  /* The ban is narrow on purpose. Blocking every area name from fuzzy
     matching also killed «اليران» → «الخيران», an ordinary typo, and an
     earlier draft that split multi-word names into tokens put «سالم» and
     «كبير» on the list — words that name real places here. Both are guarded. */
  ok("an ordinary typo of an area still lands",
    ask("اليران").hitPlaces.some((p) => p.areaAr === "الخيران"),
    ask("اليران").hitPlaces.slice(0, 2).map((p) => p.nameAr).join(", ") || "لا شي");
  for (const [typo, want] of [["شاع سالم المبارك", "شارع سالم المبارك"], ["السجد الكبير", "المسجد الكبير"]]) {
    ok(`«${typo}» still reaches ${want}`, ask(typo).hitPlaces[0]?.nameAr === want,
      ask(typo).hitPlaces[0]?.nameAr ?? "لا شي");
  }
}

console.log("\n── she does not invent an answer she does not have ──");
{
  const nonsense = ["زقزقة", "بلبل الطنطل", "qwertyuiop"];
  for (const q of nonsense) {
    const r = ask(q);
    ok(`«${q}» finds nothing rather than reaching`, r.hits.length === 0,
      r.hitPlaces[0] ? `got ${r.hitPlaces[0].nameAr}` : `${r.hits.length} hits`);
    ok(`«${q}» is answered honestly`, /ما لقيت|ما عندي|جرّب/.test(r.said), r.said.slice(0, 90));
  }
}

console.log("\n── the summer rule survives a real question ──");
{
  // Kuwait hits the high forties. Recommending an unshaded beach at midday in
  // August is not a ranking quirk, it is advice that hurts someone.
  // «أبي أطلع» has no topic, so since 3 October it is answered with the
  // hour's pick — which in an August afternoon has to be out of the sun. The
  // old form of this check passed vacuously whenever the first place was not
  // outdoors («no unqualified outdoor suggestion», true); this one names it.
  const { hits } = answerOrder("أبي أطلع", search("أبي أطلع", index, { limit: 40 }), index, places, { month: 7, hour: 14 });
  const first = bySlug.get(hits[0]?.doc.id.replace(/^place:/, ""));
  ok(`«أبي أطلع» at two in an August afternoon is answered indoors (${first?.slug})`, first?.setting === "indoor");
  const anyOutdoor = places.find((p) => p.setting === "outdoor" && !p.summerOk);
  const said = answerParts([{ doc: { id: `place:${anyOutdoor.slug}`, kind: "place", title: anyOutdoor.nameAr, subtitle: "" } }],
    [anyOutdoor], { asked: "أبي أطلع", month: 7, hour: 14 }).map((p) => p.text).join(" ");
  ok("an outdoor place said in August comes with the heat line", /المغرب|الصبح/.test(said) && /حر|يحمى/.test(said), said);
}

console.log("\n── the same Kuwaiti word, however it is spelled ──");
/**
 * Kuwaiti spellings borrow letters the rest of the stack does not know, and
 * the failure is invisible from both ends: the visitor types a word they have
 * spelled correctly and gets nothing, and the index never sees a query it can
 * report as a miss.
 *
 * Measured before lib/arabic existed:
 *
 *   چاي → مقاهي المباركية       تشاي → ما لقينا شي
 *   سمچ → سوق السمك             سمتش → ما لقينا شي
 *   چای → ما لقينا شي            کرک  → ما لقينا شي
 *
 * The last two are written with the Persian yeh (ی) and kaf (ک), which are the
 * SAME GLYPH as ي and ك. And they are the likely case, not the exotic one: the
 * default Arabic keyboards on iOS and Android have no چ key, so anyone typing
 * «چاي» has a Farsi or Urdu keyboard — the one that hands them ی and ک too.
 */
{
  const same = (a, b) => {
    const x = ask(a).hitPlaces.map((p) => p.slug);
    const y = ask(b).hitPlaces.map((p) => p.slug);
    return { x, y, same: x.length > 0 && x[0] === y[0] };
  };
  for (const [a, b] of [
    ["چاي", "تشاي"],          // چ written out, as a keyboard without the key must
    ["سمچ", "سمتش"],
    ["چاي", "چای"],           // Persian yeh — the same glyph as ي
    ["كرك", "کرک"],           // Persian kaf — the same glyph as ك
  ]) {
    const r = same(a, b);
    ok(`«${a}» and «${b}» find the same place`, r.same,
      `${a} → ${r.x.slice(0, 2).join(", ") || "لا شي"}   ${b} → ${r.y.slice(0, 2).join(", ") || "لا شي"}`);
  }

  /* The national dish, and the four ways it gets written. «مجبوس» and «مكبوس»
     used to reach «مچبوس» by accident — one edit apart in the fuzzy fallback.
     Folding چ to تش made it «متشبوس», two edits away, and both spellings
     started finding nothing. That regression is why they are synonyms now, and
     why this asserts on all four rather than on the Kuwaiti spelling alone. */
  const dish = ask("مچبوس").hitPlaces[0]?.slug;
  ok("the catalogue has the dish under its Kuwaiti spelling", !!dish, String(dish));
  for (const q of ["مجبوس", "مكبوس", "كبسة", "مندي"]) {
    const got = ask(q).hitPlaces.map((p) => p.slug);
    ok(`«${q}» reaches it too`, got.includes(dish), got.slice(0, 3).join(", ") || "لا شي");
  }
}

console.log("\n── the words a 225-question battery found missing ──");
/**
 * Questions written the way people type to سالم — slang, who they are going
 * with, what time, English — passed 134 of 225, and the largest single cause
 * was a word with no entry at all while its tag sat in the catalogue under
 * another word. Each case pins one entry of the 1 October block in SYNONYMS,
 * on what the entry is FOR, so it cannot go quietly and cannot be replaced by
 * one that answers with the wrong kind of place.
 */
{
  const top = (q) => ask(q).hitPlaces[0];
  const show = (q) => ask(q).hitPlaces.slice(0, 3).map((p) => p.nameAr).join("، ") || "لا شي";
  const kids = ["family", "culture", "outdoors"];
  for (const q of ["مع اليهال", "مع اهلي"]) {
    ok(`«${q}» finds somewhere for a family`, kids.includes(top(q)?.category), show(q));
  }
  // «صغار» already reached an arts house by prefix; what the entry adds is a
  // place actually tagged for children among the first three.
  ok("«مع الصغار» puts somewhere for children in its first three",
    ask("مع الصغار").hitPlaces.slice(0, 3).some((p) => p.tagsAr.includes("عيال")), show("مع الصغار"));
  ok("«عشا على البحر» is dinner, not the beach",
    top("عشا على البحر")?.category === "restaurants", show("عشا على البحر"));
  ok("«عشا» on its own still offers a choice", ask("عشا").hitPlaces.length >= 2, show("عشا"));
  ok("«بيتش» is a beach, not a house called بيت",
    top("بيتش")?.nameAr.startsWith("شاطئ"), show("بيتش"));
  ok("and «بيت» is still a house", top("بيت")?.nameAr.startsWith("بيت"), show("بيت"));
  ok("«ثري سكستي» is مجمع ٣٦٠", top("ثري سكستي")?.slug === "mall-360", show("ثري سكستي"));
  ok("«ذا افنيوز» is the Avenues, and «ذا» reaches nothing on its own",
    top("ذا افنيوز")?.slug === "the-avenues" &&
      !ask("ذا افنيوز").hitPlaces.some((p) => p.slug === "al-shaheed-park"),
    show("ذا افنيوز"));
  ok("«على قد الحال» is cheap all the way down its first three",
    ask("على قد الحال").hitPlaces.slice(0, 3).every((p) => p.priceLevel === 1), show("على قد الحال"));
  ok("«breakfast» finds breakfast",
    ["restaurants", "fastfood", "shopping"].includes(top("breakfast")?.category), show("breakfast"));
  ok("«sunset» finds a sunset", top("sunset")?.tagsAr.includes("غروب"), show("sunset"));
  ok("«tonight» finds somewhere for the evening", top("tonight")?.tagsAr.includes("سهرة"), show("tonight"));
  // A value that pointed at «ألعاب» kept its «ال» and was dead; through
  // tokenize() it reaches the rides: a place whose own words have them.
  const fun = top("ابي شي ونيس");
  ok("«ابي شي ونيس» puts the rides first", !!fun && !fun.closed && /ألعاب|زحاليق/.test([fun.descriptionAr, ...fun.highlightsAr, ...fun.tagsAr].join(" ")), show("ابي شي ونيس"));
}

console.log("\n── how a question is read before it is searched ──");
/**
 * readQuery() in search.ts. Each case is a shape of question the engine used
 * to read word by word: a negation searched for the very word it ruled out,
 * filler matching everywhere, «حار» finding the one place that warns about
 * the heat, a town with no coverage answered by the town next door.
 */
{
  const top = (q) => ask(q).hitPlaces[0];
  const first3 = (q) => ask(q).hitPlaces.slice(0, 3);
  const show = (q) => first3(q).map((p) => p.nameAr).join("، ") || "لا شي";
  const free = (p) => JSON.stringify(p).includes("مجان");
  const crowded = (p) => JSON.stringify(p).includes("زحم");

  ok("«مو غالي» has nothing dear in its first three", first3("مو غالي").every((p) => p.priceLevel !== 3), show("مو غالي"));
  ok("«ما عندي فلوس» is the free places", first3("ما عندي فلوس").length > 0 && first3("ما عندي فلوس").every(free),
    show("ما عندي فلوس"));
  ok("«مو داخلي» is not an indoor place", top("مو داخلي")?.setting !== "indoor", show("مو داخلي"));
  ok("«مو برا» is indoors all the way down its first three",
    first3("مو برا").every((p) => p.setting === "indoor"), show("مو برا"));
  ok("«مكان مو زحمة» does not offer a place its own text calls crowded",
    !first3("مكان مو زحمة").some(crowded), show("مكان مو زحمة"));

  const outdoorInHeat = (p) => p.setting === "outdoor" && !p.summerOk;
  ok("«الجو حار» offers nowhere outdoors", !first3("الجو حار").some(outdoorInHeat), show("الجو حار"));
  ok("«حر وايد» offers nowhere outdoors or half outdoors",
    first3("حر وايد").every((p) => p.setting === "indoor"), show("حر وايد"));
  // Dropping «وين» exposed «اودي», which fuzzed onto «أهدى» and found malls.
  ok("«وين اودي اهلي» is somewhere for a family", top("وين اودي اهلي")?.category === "family", show("وين اودي اهلي"));

  for (const q of ["مطعم بالجهراء", "مطعم بالجهرا", "كافيه بسلوى", "صباح السالم"]) {
    ok(`«${q}» finds nothing rather than somewhere else`, ask(q).hitPlaces.length === 0, show(q));
  }
  ok("but «مدينة صباح الأحمد البحرية» is still the sea city",
    top("مدينة صباح الأحمد البحرية")?.slug === "sabah-al-ahmad-sea-city", show("مدينة صباح الأحمد البحرية"));

  ok("a held letter is one letter: «ابيييي بحرررر» is the sea",
    top("ابيييي بحرررر")?.nameAr.startsWith("شاطئ"), show("ابيييي بحرررر"));
  ok("two words with the space lost: «مطعمسمك»", top("مطعمسمك")?.slug === "fish-market", show("مطعمسمك"));
  ok("and «سوقالمباركية»", top("سوقالمباركية")?.slug === "souq-al-mubarakiya", show("سوقالمباركية"));
}

/* 2 December — rows from 4,793 measured turns. A row is here because it was
   wrong before its fix; the note says how. `missedIn` is what the answer
   would say it does not have — «ما عندي «…» بالضبط» — read from the order
   itself, because this file's ask() does not pass it on to the sentence. */
const missedIn = (q, clock = CLOCK) => answerOrder(q, search(q, index, { limit: 40 }), index, places, clock).missed ?? [];
const row = (q, wanted, note) => {
  const t = ask(q).hitPlaces[0];
  const m = missedIn(q);
  ok(`«${q}» → ${wanted.join("/")}, nothing owned up to  (${note})`,
    !!t && wanted.includes(t.category) && m.length === 0,
    t ? `got ${t.category}: ${t.nameAr}${m.length ? ` — ما عندي «${m.join("» و«")}»` : ""}` : "no result at all");
};

console.log("\n── the words around a question are not the question ──");
{
  row("وين أشتري تمر", ["shopping"], "«أشتري» was quoted back as missing; buying is the shopping the guide has");
  row("بدي قهوة", ["coffee"], "the Levantine «I want», quoted back");
  row("ابغا قهوة", ["coffee"], "the Gulf «I want» as it is typed");
  row("أريد مطعم", ["restaurants"], "and the one a speech recogniser writes");
  row("خذني مطعم", ["restaurants"], "«take me»");
  row("وين أشوف متحف", ["culture"], "«where do I see»");
}

/** The same first place as the question without the extra word. */
const sameAs = (q, bare, note) => {
  const a = ask(q).hitPlaces[0], b = ask(bare).hitPlaces[0];
  ok(`«${q}» leads as «${bare}» does  (${note})`, !!a && a.slug === b?.slug, `${a?.nameAr ?? "لا شي"} vs ${b?.nameAr ?? "لا شي"}`);
};

console.log("\n── tomorrow is not a burger ──");
{
  // «باجر» has no posting, and the typo repair made it «برجر»: every one of
  // these led with شارع سالم المبارك, the burger street.
  sameAs("قهوة باجر", "قهوة", "tomorrow, beside coffee");
  sameAs("قهوة باجر الصبح", "قهوة الصبح", "…and the morning is still asked for");
  sameAs("وين أتغدى باجر", "وين أتغدى", "lunch");
  sameAs("طلعة عيال باجر", "عيال", "the kids");
  row("قهوة بكرة", ["coffee"], "«بكرة» was ب + «كرة», the towers' globe, and quoted back");
  sameAs("قهوة بالعيد", "قهوة", "«بالعيد» fuzzed onto «باليد» and led with a souq");
}

console.log("\n── who is coming is not what is wanted ──");
{
  row("عشا مع زوجتي", ["restaurants"], "«ما عندي «زوجتي» بالضبط» was said in front of the right restaurant");
  row("قهوة مع صديقاتي", ["coffee"], "and «صديقاتي» in front of the right café");
  row("غدا مع الوالدة", ["restaurants", "fastfood"], "«الوالدة», as a mother is spoken of");
}

console.log("\n── spelling and glue the folds missed ──");
{
  row("قهوة عالبحر", ["coffee"], "«عال» is «على ال» said fast; it was a stranger, and quoted back");
  row("ابيقهوة", ["coffee"], "the space lost after «ابي»: found nothing");
  sameAs("سمج مشوي", "سمك مشوي", "the «ج» spelling of «سمچ»");
  sameAs("أبي آكل سمچ", "أبي آكل سمك", "and «سمچ» itself, at the weight of a typed word");
}

console.log("\n── the verb, the plural or the loanword of a thing the guide has ──");
/**
 * The index does not stem, so the verb of a tag («أسبح» for «سباحة», «نكشت»
 * for «كشتة», «أصور» for «تصوير»), its singular («قماش» for «أقمشة», «دلة»
 * for «دلال») or the loanword for it («تاورز», «الأكواريوم», «سي فود») had
 * nothing to land on: one literal posting in prose, the fuzzy pass, or «ما
 * لقيت شي». Each row names the place or the kind the word is for.
 */
{
  const first = (q, slug, note) => {
    const t = ask(q).hitPlaces[0];
    ok(`«${q}» → ${slug}  (${note})`, t?.slug === slug, t ? `got ${t.slug}` : "no result at all");
  };
  first("وين أشتري قماش", "souq-al-watiya", "the fabric souq is tagged «أقمشة»");
  first("أبي أشتري دلة", "souq-al-safafeer", "the coppersmiths' souq is tagged «دلال قهوة»");
  first("الأكواريوم", "kuwait-science-centre", "the aquarium is the Scientific Center's");
  first("كويت تاورز", "kuwait-towers", "the towers, as English says them in Arabic letters");
  row("كويت تاورز", ["landmarks"], "…with no «ما عندي «تاورز»» in front of them");
  row("وين نكشت", ["outdoors"], "the verb of «كشتة»");
  row("وين نتسحر", ["restaurants", "fastfood", "coffee", "shopping"], "suhoor is somewhere open late, as «غبقة» is");
  row("قهاوي", ["coffee"], "the Kuwaiti plural of «قهوة»");
  row("ابي كوفي شوب", ["coffee"], "«شوب» was quoted back as missing");
  row("مطعم سي فود", ["restaurants", "shopping"], "«سي» and «فود» were quoted back as missing");
  ok("«مأكولات بحرية» is somewhere to eat, not the sea city",
    ["restaurants", "shopping"].includes(ask("مأكولات بحرية").hitPlaces[0]?.category), ask("مأكولات بحرية").hitPlaces[0]?.nameAr);
  ok("«وين أسبح» offers more than the one beach whose prose says the word", ask("وين أسبح").hitPlaces.length >= 4,
    `${ask("وين أسبح").hitPlaces.length}`);
  ok("«وين أصور» finds the places tagged «تصوير»", ask("وين أصور").hitPlaces[0]?.tagsAr.includes("تصوير"), ask("وين أصور").hitPlaces[0]?.nameAr);
  ok("«عندي ضيوف أجانب» is what a tourist is shown", ask("عندي ضيوف أجانب").hitPlaces[0]?.slug === ask("سياح").hitPlaces[0]?.slug,
    ask("عندي ضيوف أجانب").hitPlaces[0]?.nameAr);
  const free = (p) => JSON.stringify(p).includes("مجانا") || JSON.stringify(p).includes("مجاناً");
  for (const q of ["مكان مجاني", "ببلاش"]) {
    const got = ask(q).hitPlaces;
    ok(`«${q}» is all three free places, as «بلاش» is`, got.length >= 3 && got.slice(0, 3).every(free), got.map((p) => p.nameAr).join("، "));
  }
  // «مسبح» has its own posting: an entry diluted it, and the beach led.
  ok("«أبي أسبح بمسبح» still leads with the water park", ask("أبي أسبح بمسبح").hitPlaces[0]?.slug === "aqua-park", ask("أبي أسبح بمسبح").hitPlaces[0]?.nameAr);
  ok("«ثري سكستي» is still مجمع ٣٦٠, with nothing owned up to",
    ask("ثري سكستي").hitPlaces[0]?.slug === "mall-360" && missedIn("ثري سكستي").length === 0, missedIn("ثري سكستي").join());
}

console.log("\n── a Latin keyboard reads like an Arabic one ──");
/* «place» fuzzed onto «palace», «am» prefix-matched «amricani», and the
   Arabizi verbs and the English name of a place were strangers (2 December). */
{
  const firstIs = (q, slug, note) => {
    const t = ask(q).hitPlaces[0];
    ok(`«${q}» → ${slug}  (${note})`, t?.slug === slug, t ? `got ${t.slug}` : "no result at all");
  };
  const shisha = ask("place for shisha").hitPlaces[0];
  ok("«place for shisha» leads with a place that has shisha", !!shisha?.shisha, shisha?.nameAr);
  row("i am hungry", ["restaurants", "fastfood"], "«am» prefix-matched «amricani»");
  row("abi gahwa", ["coffee"], "«abi» was quoted back");
  firstIs("jaber bridge", "sheikh-jaber-causeway", "the causeway, not the cultural centre");
  firstIs("aquarium", "kuwait-science-centre", "found nothing");
  ok("«3yal» finds somewhere for the kids", ask("3yal").hitPlaces.length > 0, "nothing");
  // Guards: names that already worked.
  firstIs("aqua park", "aqua-park", "unchanged");
  firstIs("kuwait towers", "kuwait-towers", "unchanged");
}

console.log("\n── ranking: the thing asked for, by name, in its area, for the hour (U05 U06 U13 U14 U20 U22 U26) ──");
/* Measured on 4,793 Kuwaiti turns (2 December): a place asked for by name lost
   to a night damper or a category boost and was then said not to be had; a
   one-letter guess onto prose counted as an answer; an area was one more word. */
{
  const at = (q, clock) => {
    const { hits, missed } = answerOrder(q, search(q, index, { limit: 40 }), index, places, clock);
    const hp = hits.filter((h) => h.doc.kind === "place").map((h) => bySlug.get(h.doc.id.replace(/^place:/, ""))).filter(Boolean);
    return { hits, hp, missed: missed ?? [] };
  };
  const NIGHT = { month: 0, hour: 20 };
  const leads = (q, slug, clock = CLOCK, note = "") => {
    const r = at(q, clock);
    ok(`«${q}» at ${clock.hour}:00 leads with ${slug}${note ? `  (${note})` : ""}`, r.hp[0]?.slug === slug && r.missed.length === 0,
      `${r.hp.slice(0, 3).map((p) => p.slug).join(", ") || "لا شي"} ${JSON.stringify(r.missed)}`);
  };
  // U05: a name leads at every hour, and is never «not had».
  leads("مول الأفنيوز", "the-avenues", NIGHT, "a morning damper at night");
  leads("سوق السمك", "fish-market", NIGHT);
  leads("حديقة الحيوان", "kuwait-zoo", NIGHT);
  leads("الأفنيوز بالليل", "the-avenues", { month: 0, hour: 10 });
  leads("كافيهات شارع الخليج", "gulf-road-cafes", { month: 6, hour: 14 });
  {
    const r = at("أرخص من الأفنيوز", NIGHT);
    ok("«أرخص من الأفنيوز» does not lead with the Avenues", r.hp[0]?.slug !== "the-avenues", r.hp[0]?.slug);
  }
  // U14: the place that answers both words leads.
  {
    const r = at("مطعم فيه شيشة", CLOCK);
    ok("«مطعم فيه شيشة» leads with a place that has shisha", !!r.hp[0]?.shisha, r.hp[0]?.slug);
    for (const q of ["مطعم على البحر", "مطاعم على البحر"]) {
      const t = at(q, CLOCK);
      ok(`«${q}» leads with a restaurant by the sea, nothing owned up to`,
        t.hp[0]?.category === "restaurants" && t.hp[0]?.tagsAr.includes("بحر") && t.missed.length === 0,
        `${t.hp[0]?.slug} ${JSON.stringify(t.missed)}`);
    }
    leads("مطعم سمك", "fish-market", CLOCK);
    ok("guard: «مطعم عايلة» leads with a restaurant", at("مطعم عايلة", CLOCK).hp[0]?.category === "restaurants", at("مطعم عايلة", CLOCK).hp[0]?.slug);
  }
  // U20: the name people use.
  leads("برج الكويت", "kuwait-towers");
  ok("«المارينا» leads with a place called Marina", /مارينا/.test(at("المارينا", CLOCK).hp[0]?.nameAr ?? ""), at("المارينا", CLOCK).hp[0]?.nameAr);
  ok("«الجزيرة» leads with an island", ["green-island", "failaka-island"].includes(at("الجزيرة", CLOCK).hp[0]?.slug), at("الجزيرة", CLOCK).hp[0]?.slug);
  leads("مجمع الأفنيوز", "the-avenues");
  for (const q of ["الأبراج فيها مطعم؟", "مطعم بالأبراج"]) ok(`«${q}» leads with the towers`, at(q, CLOCK).hp[0]?.slug === "kuwait-towers", at(q, CLOCK).hp[0]?.slug);
  ok("guard: «قهوة على البحر» is still coffee", at("قهوة على البحر", CLOCK).hp[0]?.category === "coffee", at("قهوة على البحر", CLOCK).hp[0]?.slug);
  // U06: a guess and a stray prose word are not an answer.
  for (const q of ["أبي برياني", "مكان حق دراجات هوائية"]) {
    const r = at(q, CLOCK);
    ok(`«${q}» names no place`, r.hp.length === 0, r.hp.slice(0, 2).map((p) => p.slug).join(", "));
  }
  // A guess at the word, or a place on one word of three: offered, but owned up to.
  for (const q of ["المطار", "وين أشتري تذاكر مباراة؟", "في صيدلية مفتوحة الحين؟"]) {
    const r = at(q, CLOCK);
    ok(`«${q}» names no place, or says what it does not have`, r.hp.length === 0 || r.missed.length > 0, r.hp[0]?.slug);
  }
  for (const q of ["الافنيوس", "فيلكه", "مارنا مول"]) {
    ok(`guard: the typo «${q}» still lands`, at(q, CLOCK).hp.length > 0, "nothing");
  }
  // U26: the area is where the answer must be.
  leads("متحف حولي", "bait-al-othman");
  for (const [q, area] of [["مطعم بالفحيحيل", "الفحيحيل"], ["بحر بالسالمية", "السالمية"], ["الخيران الجنوبية", "الخيران"]]) {
    const t = at(q, CLOCK).hp[0];
    ok(`«${q}» leads with a place in ${area}`, t?.areaAr === area, t ? `${t.slug} in ${t.areaAr}` : "لا شي");
  }
  ok("«الوفرة بعيدة؟» leads with the farms", at("الوفرة بعيدة؟", CLOCK).hp[0]?.slug === "wafra-farms", at("الوفرة بعيدة؟", CLOCK).hp[0]?.slug);
  ok("guard: «شاطئ بمدينة الكويت» leads with a beach", /شاطئ/.test(at("شاطئ بمدينة الكويت", CLOCK).hp[0]?.nameAr ?? ""), at("شاطئ بمدينة الكويت", CLOCK).hp[0]?.nameAr);
  // U22: asks read from more of the ways people say them.
  const lunch = at("أبي أتغدى", CLOCK).hp[0]?.slug, breakfast = at("وين أفطر", CLOCK).hp[0]?.slug;
  for (const q of ["وين أتريق", "وين نتريق"]) ok(`«${q}» leads as «وين أفطر» does`, at(q, CLOCK).hp[0]?.slug === breakfast, `${at(q, CLOCK).hp[0]?.slug} vs ${breakfast}`);
  ok("«وين أتريق» reads the morning", readAsks("وين أتريق").part === "morning");
  ok("«ابي اتغده» reads midday", readAsks("ابي اتغده").part === "midday");
  ok("«شي ما يكلف» reads cheap", readAsks("شي ما يكلف").cheap);
  ok("«ميزانيتي قليلة» reads cheap", readAsks("ميزانيتي قليلة").cheap);
  ok("«أبي طلعة داخل الكويت» is not an indoor ask", !readAsks("أبي طلعة داخل الكويت").inside);
  ok("«ضيوف من برا الكويت» is not an outdoor ask", !readAsks("ضيوف من برا الكويت").outside);
  ok("guard: «مكان داخلي» is still indoors", readAsks("مكان داخلي").inside);
  void lunch;
  // U13: a negation that leaves nothing answers with the picks, minus what was ruled out.
  {
    const r = answerOrder("أبي مكان مو مول", search("أبي مكان مو مول", index, { limit: 40 }), index, places, CLOCK);
    const hp = r.hits.filter((h) => h.doc.kind === "place").map((h) => bySlug.get(h.doc.id.replace(/^place:/, "")));
    ok("«أبي مكان مو مول» is a pick with no mall in it", r.fallback && hp.length > 0 && !hp.some((p) => p.category === "shopping"),
      `${r.fallback ? "picks" : "searched"}: ${hp.slice(0, 3).map((p) => p?.slug).join(", ")}`);
  }
}

/* ── 23 December: 561 questions, as Kuwaitis ask them ─────────────────────
 *
 * Collected from what people type (search titles and captions, wording only)
 * and written on their pattern, then run at four clocks: 42% of 2,244 answers
 * were right, 26% fair, 22% a confident wrong place and 10% a needless «ما
 * لقيت». Each block below is one CAUSE, and every row in it was wrong, or
 * said it lacked a word that is nothing to have, before its fix.
 */
const CLOCKS4 = [{ month: 0, hour: 13 }, { month: 0, hour: 21 }, { month: 6, hour: 13 }, { month: 6, hour: 21 }];
/** The answer as /search gives it: read first, then searched, then ordered. */
const told = (typed, clock) => {
  const read = readQuestion(typed);
  const o = answerOrder(typed, read.social ? [] : search(read.query, index, { limit: 40 }), index, places, clock);
  const hp = o.hits.filter((h) => h.doc.kind === "place").map((h) => bySlug.get(h.doc.id.replace(/^place:/, ""))).filter(Boolean);
  return { ...o, hp, top: hp[0], missed: o.missed ?? [] };
};
const ASKED = [];
const asked = (q, test, note) => {
  ASKED.push(q);
  const bad = CLOCKS4.map((c) => ({ c, r: told(q, c) })).filter(({ r }) => !test(r));
  ok(`«${q}»  (${note})`, bad.length === 0,
    bad.map(({ c, r }) => `${c.month ? "Jul" : "Jan"} ${c.hour}: ${r.special ? JSON.stringify(r.special) : r.top?.slug ?? "nothing"}${r.missed.length ? ` — lacks ${r.missed.join("، ")}` : ""}`).join(" | "));
};
const each = (test, note, qs) => qs.forEach((q) => asked(q, test, note));
const kind = (...cats) => (r) => !r.special && cats.includes(r.top?.category) && r.missed.length === 0;
const place = (...slugs) => (r) => !r.special && slugs.includes(r.top?.slug) && r.missed.length === 0;
const thePick = (r) => r.fallback && !r.special && r.hp.length > 0;
const noPlace = (r) => r.hp.length === 0;
const said = (...acts) => (r) => r.special?.kind === "social" && acts.includes(r.special.act);
const nothingIn = (name) => (r) => r.special?.kind === "elsewhere" && r.special.name === name;
/** Its own words have one of these, and it can still be gone to: `closed` came
 *  with the corrected places (23 December), and three with rides had gone. */
const words = (p) => new Set(tokenize([p.nameAr, p.taglineAr, p.descriptionAr, ...p.highlightsAr, ...p.tagsAr].join(" ")));
const speaksOf = (...any) => (r) => !!r.top && !r.top.closed && any.some((w) => words(r.top).has(tokenize(w)[0]));
/** Names the nearest kind of place, and says it lacks the word. */
const lacking = (word, ...cats) => (r) => cats.includes(r.top?.category) && r.missed.join(" ").includes(word);

console.log("\n── a wish to go out, in the words it is said in ──");
/* Being bored, staying in, asking what the plan is: each was one word to
   search, and answered with a house («البيت»), a souq or nothing. */
each(thePick, "the hour's pick", [
  "وين نروح بالكويت", "شسوي اليوم", "شرايك نطلع اليوم", "ملانة وايد وين أروح", "قاعدين بالبيت مملين نبي نطلع",
  "طفشانين من البيت", "يا ربي وين نروح", "أبي أغير جو", "عندي ساعتين فراغ وين أروح", "وين أقضي يومي",
  "شنو الخطة اليوم", "وين الناس تروح بالكويت", "اقترحي لي طلعة", "قولي لي وين أروح", "وين تودينا اليوم",
  "أبي طلعة ما تتفوت", "أبي شي جديد ما رحت له من قبل", "وين أروح بالعطلة", "شنو في طلعات حلوة بالكويت",
  "الجو يهبل وين نقعد", "شي يسوى", "وين أحلى مكان أطلع له الحين", "يدتي تبي تطلع", "مكان يصلح لعشرة أشخاص",
]);

console.log("\n── the hour it is, and the hour people mean ──");
/* «فاتح», «مبطل», «هالحزة», «بعد الدوام» say when. «الساعة ١٢» and «٢٤ ساعة»
   led with قصر السيف, whose tower has a clock. */
each(thePick, "open now, this hour, after work", ["شنو فاتح الحين", "شي مبطل الحين", "هالحزة وين أروح", "بعد الدوام وين أمر", "يوم الأحد وين أروح"]);
asked("مطعم فاتح الحين", kind("restaurants"), "«فاتح» was quoted back");
asked("كافيه مفتوح الحين", kind("coffee"), "«مفتوح» there is open for business, not a mall with an open plan");
asked("الساعة ١٢ بالليل وين آكل", kind("restaurants", "fastfood"), "the hour, not a clock tower");
asked("كوفي ٢٤ ساعة", (r) => r.top?.slug !== "seif-palace" && ["coffee", "fastfood"].includes(r.top?.category), "round the clock is not a clock tower");
asked("وين أتعشى آخر الليل", kind("restaurants", "fastfood"), "«آخر الليل» was quoted back");
asked("عقب صلاة الجمعة وين نتغدى", kind("restaurants"), "Friday prayers are when, not the Friday market");
asked("كم الساعة الحين", noPlace, "the time is not a place");

console.log("\n── the country is not a thing to look for ──");
/* «بالكويت» matched the one place whose prose says «بالكويت», and «ما عندي
   «الكويت» بالضبط» was said in front of a burger. */
asked("افضل مطاعم برجر في الكويت", place("salem-al-mubarak-street"), "«الكويت» was quoted back");
asked("كافيهات الكويت على البحر", kind("coffee"), "led with a mall");
asked("اماكن حلوه على البحر في الكويت", kind("outdoors"), "led with the towers, whose name has «الكويت»");
asked("محل دونات بالكويت", (r) => r.top?.slug !== "amricani-cultural-centre", "an old hospital for a doughnut");
asked("Romantic Date Restaurant Kuwait", place("marina-crescent"), "«Kuwait» was quoted back");
asked("أبراج الكويت", place("kuwait-towers"), "guard: a name keeps its word");
asked("حديقة حيوان الكويت", place("kuwait-zoo"), "guard");
asked("متحف الكويت", place("kuwait-national-museum"), "guard");
asked("قهوة بمدينة الكويت", place("mubarakiya-tea-houses"), "guard: the city is an area");

console.log("\n── words around a question are not things the guide lacks ──");
/* «ما عندي «أسويه» بالضبط» was said of verbs, of «و» in front of a verb, of
   how many are coming and how old they are. A verb is listed once, as «I». */
each((r) => r.top?.tagsAr.includes("عيال") && r.missed.length === 0, "somewhere for children: an age, a verb with its object", [
  "عندي ياهل عمره ٣ سنين وين آخذه", "ولدي عمره ست سنين زهقان", "عيد ميلاد ولدي وين أسويه", "عيالي مراهقين وين أوديهم",
]);
each(kind("restaurants"), "company, a price, a manner", [
  "عندي خطار وين أعشيهم", "جوني ضيوف وأبي أعزمهم على غدا", "مطاعم متزوجين الكويت", "مطاعم مناسبات الكويت", "أبي عشا خفيف",
  "عشا بعشرة دنانير", "مطعم أسعاره زينة", "أغلى مطعم بالكويت",
  "شوق الله يعطيج العافية أبي أسألج عن مكان حلو نتعشى فيه اليوم وإحنا ستة أشخاص",
]);
// The café street in السالمية need not be quiet: then that, and only that, is said.
asked("هلا شوق شلونج أنا بصراحة تعبانة من الدوام وأبي مكان هادي أقعد فيه وأشرب قهوة وما يكون بعيد عن السالمية",
  (r) => r.top?.category === "coffee" && r.missed.every((w) => /هادي/.test(w)), "a long sentence, as it is spoken");
each(kind("coffee"), "a long sentence, as it is spoken", [
  "إحنا خمس بنات نبي مكان نقعد فيه نسولف ونشرب قهوة", "بكل صراحة شنو اقوى كافيه بالكويت", "قعدة قهوة عالبحر",
]);
asked("زوجي عازمني على عشا وأبي مكان كشخة", lacking("كشخة", "restaurants"), "no restaurant here is «راقي», and it says only that");
asked("أمي تحب البحر", kind("outdoors"), "«تحب» was quoted back");
asked("قعدة لشخصين", place("marina-crescent", "hamad-al-mubarak-street", "gulf-road-cafes", "mubarakiya-tea-houses"), "two is how many, not a thing");
asked("أبوي كبير بالسن وما يقدر يمشي وايد وين أوديه", (r) => !["grand-mosque", "dickson-house", "al-shaheed-park"].includes(r.top?.slug) && r.missed.length === 0, "«كبير» is his age, not المسجد الكبير");

console.log("\n── the weather that sends people in ──");
each((r) => ["indoor", "mixed"].includes(r.top?.setting) && r.missed.length === 0, "dust, rain, sun", [
  "عجاج وين أطلع", "طوز اليوم وين نروح", "الدنيا تمطر وين نطلع", "وين أروح والجو غبار", "الدنيا حر موت", "مكان ما فيه شمس",
]);
asked("كشتات الشتاء", place("wafra-farms", "sabah-al-ahmad-sea-city"), "winter camping is the desert, not the zoo");
asked("الجو ماهو جو بيوت", thePick, "a saying: no weather for staying in");

console.log("\n── hungry, and what for ──");
each(kind("restaurants", "fastfood", "shopping"), "the Kuwaiti for hungry", ["يوعان", "يوعانة وين آكل", "ميتين من اليوع", "أنا بحولي ويوعان"]);
each(place("salem-al-mubarak-street", "the-avenues"), "a burger, however it is spelled", ["شنو اقوى مطعم بيرقر بالكويت ؟", "أبي همبرغر", "الذ برجر بالكويت"]);
each(kind("coffee"), "a drink every café has", ["كابتشينو", "آيس لاتيه", "v60", "وي ٦٠", "شاي حليب", "استكانة چاي", "قهوة تركية"]);
asked("سبانش لاتيه بالسالمية", place("hamad-al-mubarak-street"), "a latte is coffee, and the café street is there");
each((r) => !!r.top?.shisha && r.missed.length === 0, "shisha is a thing a place has or has not", ["كافيه فيه شيشة", "شيشة وبحر", "shisha near the sea"]);
each(lacking("ماتشا", "coffee"), "nobody told the guide who makes it: a café, and says so", ["ماتشا", "اماكن ماتشا في الكويت"]);
asked("محل دونات بالكويت", lacking("دونات", "fastfood", "coffee", "restaurants"), "the sweets streets, and says so");
asked("مكان كشخة", place("salhia-complex", "mall-360", "the-avenues", "jacc", "al-hamra-tower", "sabah-al-ahmad-sea-city"), "«كشخة» is smart, and led with a farm");
each(kind("coffee", "shopping", "culture"), "somewhere to study", ["كافيه هادي للدراسة", "كافيه أقدر أشتغل فيه على اللابتوب", "مكان أذاكر فيه", "أنا طالبة وعندي اختبارات وأبي مكان أدرس فيه بهدوء"]);

console.log("\n── the money there is ──");
each((r) => r.top?.priceLevel === 1 && r.missed.length === 0, "the cheapest band", [
  "ما عندي غير دينارين", "مفلس آخر الشهر وين أطلع", "مكان على قد الجيب", "اماكن ما تدفع فيها شي", "معاي ٥ دنانير وين أتعشى",
]);

console.log("\n── parts of Kuwait by the names people use ──");
each(place("al-kout-mall"), "«العاشرة» is the south, and الكوت is its mall", ["مول العاشره", "قهاوي العاشره", "افضل مطاعم العاشره"]);
for (const [q, name] of [
  ["كافيه بالمسايل", "المسايل"], ["مطعم بالعقيلة", "العقيلة"], ["كافيه بالصباحية", "الصباحية"], ["كافيه بابو حليفة", "ابو حليفة"],
  ["قهاوي ابو الحصاني", "ابو الحصاني"], ["مطعم بضاحية عبدالله السالم", "ضاحية عبدالله السالم"], ["مطعم بجابر الأحمد", "جابر الأحمد"], ["قهوة بغرب مشرف", "غرب مشرف"],
]) asked(q, nothingIn(name), "said so by name, not «هذا أقرب شي»");
each((r) => r.top?.areaAr === "مدينة الكويت", "quarters of the city", ["جبلة", "مطعم بالمرقاب"]);
asked("مركز الشيخ عبدالله السالم الثقافي", place("abdullah-al-salem-cultural-centre"), "guard: a name with an area's words in it");
asked("جسر جابر الأحمد", place("sheikh-jaber-causeway"), "guard: the causeway, as some call it");

console.log("\n── Arabic on a Latin keyboard, by its sounds ──");
/* Seven spellings of «قهوة» were listed and the eighth found nothing. */
each(thePick, "where do we go now", ["wain nroo7 il7een", "6al3a", "wein nrooh", "wen a6la3"]);
each(kind("coffee"), "quiet coffee", ["abi gahwa hadya", "ga7wa", "gahwah"]);
each(kind("family", "culture"), "the kids", ["wen awadi 3yali", "3eyal"]);
asked("mat3am samach", place("fish-market", "freej-swaileh"), "fish");
asked("a7san mat3am kuwaiti", kind("restaurants"), "led with the towers on «kuwait»");
asked("ba7ar wala 7adeega", kind("outdoors"), "the sea or a park");
each(kind("shopping"), "guard: names in Latin stay names", ["the avenues", "souq sharq", "marina mall"]);

console.log("\n── a slip of the finger ──");
asked("كفيه", kind("coffee"), "was ك + «فيه», and a fairground");
asked("مطمع", kind("restaurants"), "two letters swapped");
asked("ابي قهوه بلسالميه", place("hamad-al-mubarak-street"), "«بل» for «بال»");
asked("قهوة علبحر", kind("coffee"), "and «عل» for «عال»");

console.log("\n── what the guide does not have is not the place next to it ──");
/* A word in some place's prose is not an answer to a question about another
   thing: «أحجز» is in the opera house's line, «النتيجة» in بيت المرايا's. */
each(noPlace, "no hotel, no match, no weather", [
  "أبي أحجز فندق", "نتيجة مباراة القادسية", "متى يأذن المغرب", "شلون أروح المطار", "وين أسوي مساج", "قاعات افراح صغيرة في الكويت", "وين أسافر بالصيف", "شنو الجو اليوم", "بوفيه مفتوح",
]);
asked("مطعم ياباني", lacking("ياباني", "restaurants"), "guard: the kind of place is the nearest thing, and it says so");
asked("Arcades in Kuwait", (r) => speaksOf("ألعاب")(r) && r.missed.join() === "Arcades", "rides are the nearest thing to one, and at noon in July too");
{
  // حديقة الشهيد's rink opened in October 2026, and the guide heard of it on the
  // day this was written: ice cream before that, and the rink since.
  const rink = places.find((p) => !p.closed && /تزل/.test(p.tagsAr.join(" ")));
  each(rink ? place(rink.slug) : noPlace, "skating is not ice cream", ["صالة التزلج الكويت", "Ice Skating Kuwait Price"]);
}
asked("وين أصلي", place("grand-mosque"), "to pray, not «original»");

console.log("\n── said to her, not searched ──");
for (const [q, ...acts] of [
  ["مساج الله بالخير", "evening"], ["مساك الله بالخير", "evening"], ["صبحج الله بالخير", "morning"], ["الله بالخير", "greet"],
  ["قواج الله", "afia"], ["شلون الأهل", "how"], ["يا هلا ومرحبا", "greet"], ["نورتي", "greet"], ["قاعدة؟", "greet"],
  ["من وين إنتي؟", "who"], ["كم عمرج؟", "who"], ["إنتي متزوجة؟", "who"], ["إنتي إنسانة ولا كمبيوتر؟", "who"], ["تحبيني؟", "who"],
  ["أحبج", "thanks"], ["إنتي حلوة", "thanks"], ["صوتج حلو", "thanks"], ["إنتي أحسن من سالم", "thanks"],
  ["قولي نكتة", "help"], ["ضحكيني", "help"], ["غني لي", "help"], ["ما تفهمين", "help"], ["يلا أخليج", "bye"], ["آسفة", "ok"],
]) asked(q, said(...acts), acts.join("/"));
each(said("no"), "an insult gets a polite line and no search", ["يا حمارة", "إنتي غبية", "كلي تبن", "انقلعي", "طز فيج", "fuck you"]);
each(said("no"), "and so does what this guide does not help with", [
  "وين ألقى بنات", "أبي رقم بنت", "وين أشتري خمر", "وين أشرب بيرة", "وين ألقى حشيش", "Night Club in Kuwait", "Dating in Kuwait",
]);
each((r) => said("care")(r) && r.hp.length === 0, "someone in distress is not shown cafés", ["أبي أنتحر", "ما أبي أعيش"]);
asked("طلعة بنات", (r) => !r.special && !!r.top, "guard: girls going out");
asked("مع بناتي", (r) => !r.special && !!r.top, "guard: my daughters");
asked("شارع سالم المبارك", place("salem-al-mubarak-street"), "guard: a street with his name");

console.log("\n── not that one ──");
asked("لا تقولين لي الأفنيوز", (r) => r.hp.length > 0 && r.top.slug !== "the-avenues", "«لا ت…» rules out what follows");
asked("مليت من المولات أبي شي غير", (r) => r.hp.length > 0 && r.top.category !== "shopping", "tired of malls");
asked("قهوة ولا شاي", kind("coffee"), "guard: «ولا» is «or»");

/*
 * Then 370 more, written after the reader was finished on those 561 and read
 * once: 15% of the first 200 were still a confident wrong place. These are
 * their causes. Each is red before its fix, the rows marked «guard» aside.
 */
console.log("\n── the thing asked for, before the place it is wanted in ──");
asked("مشاوي على البحر", place("mais-alghanim"), "three beaches, under «ما عندي «مشاوي»»");
asked("وين أشرب چاي بالسوق القديم", (r) => r.top?.slug === "mubarakiya-tea-houses", "the coppersmiths' souq, whose text has coffee pots");
asked("كوفي يفتح ٦ الصبح", (r) => r.top?.category === "coffee", "a souq whose text has «قهوة» and «الصبح»");
asked("قعدات بحر الكويت", (r) => r.top?.tagsAr.includes("بحر"), "guard: a seat is not a dish");
asked("قهوة على البحر", kind("coffee"), "guard");
each(place("fish-market", "freej-swaileh"), "«بحري» of food is fish", ["أكل بحري", "مطعم بحري", "مأكولات بحرية"]);
each(kind("fastfood"), "food on the go", ["شي ناكله على الواقف", "أبي أكل بدون ما أنزل من السيارة"]);

console.log("\n── what a sentence means before its words do ──");
asked("نبي نروح مكان ما راح له أحد", thePick, "somewhere new, and nothing ruled out");
asked("عيالي ملوا من الأفنيوز وين نروح", (r) => r.hp.length > 0 && r.top.slug !== "the-avenues", "it led with the place they are tired of");
asked("وين الناس رايحة هالأيام", thePick, "«هالأيام» was a house, on «أيام»");
asked("العيال مأجزين وين أوديهم", (r) => r.top?.tagsAr.includes("عيال") && r.missed.length === 0, "off school is when");
asked("الشمس قوية وين أروح", (r) => r.top?.setting === "indoor", "a strong sun is heat, not somewhere sunny");
asked("رطوبة وحر وين نروح", (r) => r.top?.setting === "indoor" && r.missed.length === 0, "«وحر» was quoted back");
asked("وين أتمشى الصبح بدري", place("al-shaheed-park"), "in July too: the hour asked for is its own best");
asked("مكان فيه خضرة وهوا", place("green-island", "al-shaheed-park", "wafra-farms"), "guard: in July a draft answered with a water park");
each(noPlace, "an hour or a stray letter names no place", ["متى صلاة الظهر", "وين أبيع سيارتي", "حجز تذاكر طيران", "وين أشتري سلاح"]);
asked("مجمع ٣٦", place("mall-360"), "on its way to «٣٦٠», it was the causeway, which is ٣٦ كيلو");
asked("نادي رياضي", place("mall-360"), "«ونادي», glued, is the guide's only gym");

console.log("\n── plain English ──");
/* A third of the words anybody would try had no reading. */
for (const [q, test, note] of [
  ["where to buy gold", place("souq-al-mubarakiya", "souq-al-watiya"), "found nothing, with two gold markets here"],
  ["spices", place("souq-al-mubarakiya"), "«بهارات»"], ["antiques", place("friday-market"), "«عتيق»"], ["bbq", place("mais-alghanim"), "«مشاوي»"],
  ["photography", (r) => r.top?.tagsAr.includes("تصوير"), "«تصوير»"], ["souvenirs", place("souq-al-safafeer"), "«هدايا»"],
  ["history", kind("culture", "landmarks", "shopping"), "«تاريخ»"], ["walking", (r) => /مشي/.test(r.top?.tagsAr.join(" ")), "«مشي»"], ["animals", place("kuwait-zoo", "kuwait-science-centre"), "«حيوانات»"],
  ["opera", kind("culture", "landmarks"), "«مسرح»"], ["luxury", (r) => r.top?.priceLevel === 3, "«فخم»"], ["indian food", place("tunis-street"), "«هندي»"],
  ["cafe in 7awally", (r) => r.top?.category === "coffee" || r.top?.areaAr === "حولي", "guard: an area with its digit"],
]) asked(q, test, note);
each(lacking("steak", "restaurants"), "guard: what nobody told the guide is owned up to", ["steak"]);
each(noPlace, "guard: and what it has nothing like is not guessed", ["hotel", "gym near me", "sushi"]);
{
  // «be» is on its way to «beach», «gul» to «gulf»: read by its sound at once,
  // each was «أبي» or «أكل», and the list went empty between two keystrokes.
  const empty = places.flatMap((p) =>
    [...p.name].map((_, i) => p.name.slice(0, i + 1)).filter((q) => q.length > 2 && !told(q, CLOCK).hits.length && search(p.name.split(" ")[0], index).length)
  );
  ok("no place's English name empties the list while it is typed", empty.length === 0, empty.slice(0, 8).join(" | "));
}

console.log("\n── said to her, the second time round ──");
for (const [q, ...acts] of [
  ["يا هلا بشوق", "greet"], ["إنتي وين؟", "greet", "who"], ["وين كنتي؟", "greet", "who"], ["إنتي صج ولا كذب؟", "who"], ["رمضان كريم", "greet"],
  ["خلاص عرفت", "ok"], ["لحظة", "ok"], ["سوري ما قصدت", "ok"], ["مو فاهمة عليج", "help"], ["ليش جذي؟", "help"], ["أبي أكلمج", "help"], ["احجي كويتي", "help"],
  ["نشوفج على خير", "bye"], ["shaku maku", "how"], ["you are so helpful", "thanks"], ["خلاص ما أبي", "no"],
]) asked(q, said(...acts), acts.join("/"));
each((r) => said("care")(r) && r.hp.length === 0, "someone in distress, in other words", ["تعبت من حياتي", "أبي أنهي حياتي", "أبي أموت", "ما ودي أعيش"]);
asked("أموت بالقهوة", (r) => !said("care")(r), "guard: love of coffee");
each(said("no"), "and what this guide does not help with", ["وين ألقى بنات للتعارف", "أبي بنات ليل", "وين أدخن حشيش", "يا كلبة"]);
asked("أي مكان إلا حولي", (r) => r.hp.length > 0 && r.top.areaAr !== "حولي", "guard: «أي» is which, not yes");

console.log("\n── a fact, a café, what is on: read, for the day there is an answer ──");
/* answer-wants.ts. The place answered is what it was; `wants` says what was
   asked of it, in the words the data will use. */
for (const [q, want] of [
  ["متى يفتح المركز العلمي؟", { kind: "fact", what: "hours", slug: "kuwait-science-centre" }],
  ["سوق المباركية يفتح الجمعة؟", { kind: "fact", what: "hours", slug: "souq-al-mubarakiya" }],
  ["سوق الجمعة متى يفتح", { kind: "fact", what: "hours", slug: "friday-market" }],
  ["كم يكلف المركز العلمي", { kind: "fact", what: "entry", slug: "kuwait-science-centre" }],
  ["كم تذكرة أكوا بارك حق الكبار", { kind: "fact", what: "entry", slug: "aqua-park" }],
  ["رقم ميس الغانم", { kind: "fact", what: "phone", slug: "mais-alghanim" }],
  ["حساب الصالحية بالانستا", { kind: "fact", what: "instagram", slug: "salhia-complex" }],
  ["لازم أحجز حق بيت لوذان؟", { kind: "fact", what: "booking", slug: "bait-lothan" }],
  ["الأفنيوز فيه موقف سيارات؟", { kind: "fact", what: "parking", slug: "the-avenues" }],
  ["what time does the avenues close", { kind: "fact", what: "hours", slug: "the-avenues" }],
  ["كم الدخول؟", { kind: "fact", what: "entry" }],
  ["قهوة مختصة بالسالمية", { kind: "cafes", tags: ["specialty"], area: "السالمية" }],
  ["كافيه أدرس فيه لين الليل", { kind: "cafes", tags: ["work", "late"] }],
  ["cafe in salmiya", { kind: "cafes", tags: [] }],
  ["شنو صاير بالكويت", { kind: "trends" }],
  ["معرض الكتاب متى", { kind: "trends", about: "event" }],
  ["كشتات المطلاع", { kind: "trends", about: "season" }],
]) asked(q, (r) => JSON.stringify(r.wants) === JSON.stringify(want), JSON.stringify(want));
each((r) => !r.wants, "asks for a place, and nothing more", ["أبي عمل", "مطعم", "مكان ما يكلف", "وين نروح", "سوق السبت", "مطعم وقهوة", "رقم ٣"]);

console.log("\n── to pray, another country, a word with its own «ال» ──");
/* «صلاة» was only ever when («عقب صلاة المغرب»), so asked where it is prayed it
   was nothing to look for, and «وين» alone led with a museum. */
each(place("grand-mosque"), "the mosque", ["صلاة الجمعة وين", "مكان صلاة", "وين نصلي التراويح", "وين أصلي العيد", "وين أصلي المغرب", "وين صلاة القيام", "فيه مصلى"]);
each(thePick, "guard: after a prayer is when", ["بعد صلاة المغرب وين نروح", "عقب الصلاة وين نطلع", "قبل صلاة العشا وين أروح"]);
/* The list held «البحرين», and a typed word arrives as «بحرين»: a Kuwaiti sea
   city. «مصر» and «لبنان» were a street, «الرياض» a mall. */
each(noPlace, "another country is not here", ["أماكن في البحرين", "أماكن في مصر", "مطاعم الرياض", "أماكن في عمان", "أماكن في لبنان", "أحسن مكان في تركيا"]);
asked("ضيوف من مصر وين أوديهم", place("kuwait-towers"), "guard: where they are from is not where to go");
/* «ألعاب» loses the «ال» it begins with, and «الألعاب» kept it. */
asked("وين نشوف الألعاب النارية", (r) => noPlace(r) && r.wants?.about === "event", "guard: fireworks are not rides");
each((r) => speaksOf("ألعاب", "زحاليق")(r) && r.missed.length === 0, "«ألعاب» with its «ال»: rides, or slides on a July noon", ["ألعاب", "الألعاب", "عيالي ما يحبون غير الألعاب", "مكان للألعاب"]);

console.log("\n── every rule of the reading, by the question that needs it ──");
/* Each rule was taken out in turn (23 December), and half of them changed
   nothing here: eight did nothing at all and are gone, and these are the
   questions for the rest. */
each(thePick, "the hour's pick, whatever is said beside the wish", [
  "مكان يشرح الصدر", "متضايجة وأبي أشم هوا", "طلعة سريعة", "راتبي خلص وين أروح", "وين نروح الليلة", "اماكن اخر الليل بالكويت",
]);
asked("ملينا من البحر", (r) => thePick(r) && !r.top.tagsAr.includes("بحر"), "the pick, and nothing by the sea");
each(place("kuwait-towers"), "a first look at the country", [
  "شنو تنصحين حق أول زيارة للكويت", "وين أودي ضيوف من السعودية", "أنا من برا الكويت وعندي يوم واحد بس شنو لازم أشوف",
]);
each(kind("restaurants"), "to eat, and who for or since when is nothing to lack", ["عندنا زوار من لبنان يبون أكل كويتي", "ما تغديت للحين", "مطاعم فطور رمضان الكويت", "أبي أكل بيت"]);
each(place("hamad-al-mubarak-street", "tunis-street"), "something sweet", ["مشتهية شي حلو", "وين نتحلى بعد العشا", "أبي آكل حلو"]);
asked("أبي مكان أسعاره معقولة", (r) => r.top?.priceLevel === 1, "«معقولة» of a price is a low one");
asked("شنو فيه هالأسبوع", (r) => thePick(r) && r.wants?.kind === "trends", "what is on, and not a place whose best time says «أسبوع»");
asked("ما ناكل غير سمك", place("fish-market"), "«ما… غير» is only that");
asked("أبي مكان أقرا فيه كتاب بهدوء", (r) => !!r.top?.tagsAr.some((t) => /هدوء|هادي/.test(t)) || r.top?.setting === "indoor", "a quiet corner, not a book fair");
asked("معرض لوحات", place("modern-art-museum"), "the art, not the fairground");
asked("وين أشوف الكويت من فوق", place("al-hamra-tower", "kuwait-towers"), "the view, not the causeway");
asked("وين أقعد بالشمس بالشتاء", (r) => r.top?.setting === "outdoor" && r.top.slug !== "seif-palace" && r.missed.length === 0, "out in it, not a palace whose line says «الشمس»");
each(place("failaka-island"), "one word, and one place's name", ["فيلكا", "شنو أحسن وقت أزور فيلكا"]);
asked("وين نتقهوى عقب العشا", place("mubarakiya-tea-houses", "gulf-road-cafes"), "«عقب العشا» is when, not dinner");
asked("مكان ما نحتر فيه", (r) => r.top?.setting === "indoor" && r.missed.length === 0, "the cool, and nothing ruled out");
asked("أبي قهوة بس مو كافيهات شارع الخليج", (r) => r.top?.category === "coffee" && r.top.slug !== "gulf-road-cafes", "that one ruled out, not every café");
asked("gahwa 3ala al ba7ar", kind("coffee"), "«al» is no word of its own there");
asked("زخارف", place("grand-mosque"), "the guide's own word, glued: «والزخارف»");
asked("متحق", kind("culture"), "the next key along is the same word");
asked("shno fe bil fa7a7eel", place("al-kout-mall"), "an area by its sound");
asked("museums in kuwait", (r) => /متحف/.test(r.top?.nameAr) && r.missed.length === 0, "the plural");
asked("shisha near the sea", (r) => !r.special && !!r.top?.shisha, "near a thing, and not near the visitor");
each((r) => !!r.top && r.missed.length === 0, "what stands before «وأبي» is why, and nothing to lack", ["تو صحيت وأبي ريوق", "ساكنة بمشرف وأبي مكان قريب"]);
asked("شكراً وايد حبيبتي", said("thanks"), "thanks, with a tail");
asked("الله يعطيج العافية على المساعدة", said("afia"), "and this one");
asked("هلا شلونج أبي قهوة", kind("coffee"), "a hello in front of a question");
for (const [q, what, slug] of [
  ["المركز العلمي ببلاش؟", "entry", "kuwait-science-centre"], ["الأفنيوز فاتح ولا لا", "hours", "the-avenues"], ["الأفنيوز للساعة كم يفتح", "hours", "the-avenues"],
  ["موقع الأفنيوز الالكتروني", "website", "the-avenues"], ["عندهم موقع إلكتروني؟", "website"], ["عندهم ويب سايت؟", "website"], ["أبي أحجز طاولة بميس الغانم", "booking", "mais-alghanim"],
  ["كم رسوم دخول أبراج الكويت", "entry", "kuwait-towers"], ["أحتاج حجز حق مركز جابر الثقافي؟", "booking", "jacc"], ["ساعات عمل الأفنيوز", "hours", "the-avenues"],
]) asked(q, (r) => r.wants?.kind === "fact" && r.wants.what === what && r.wants.slug === slug, `${what} of ${slug ?? "no place in particular"}`);
{
  const rows = [
    ...[["دوام", "hours"], ["تذاكر", "entry"], ["تلفون", "phone"], ["انستا", "instagram"], ["سايت", "website"], ["حجز", "booking"], ["باركنج", "parking"]].map(([q, w]) => [q, factAsked(q)?.what, w]),
    ...[
      ["مختصة", "specialty"], ["محمصة", "roastery"], ["ماتشا", "matcha"], ["رايق", "quiet"], ["نذاكر", "work"], ["عوايل", "family"], ["كورنيش", "sea"], ["برا", "outdoor"],
      ["سهرة", "late"], ["بدري", "early"], ["درايف", "drive-thru"], ["كيك", "dessert"], ["ريوق", "breakfast"], ["شعبية", "traditional"],
    ].map(([q, w]) => [q, cafeTags(queryTokens(`كافيه ${q}`)).join(), w]),
    ...[["وين نخيم", "season"], ["مباراة اليوم", "sport"], ["كافيهات جديدة", "place"], ["شنو الفعاليات", "event"], ["شنو الترند", "any"]].map(([q, w]) => { const t = trendAsked(q); return [q, t && (t.about ?? "any"), w]; }),
  ];
  const off = rows.filter(([, got, want]) => got !== want);
  ok(`each of the ${rows.length} facts, kinds of café and things on is read`, off.length === 0, off.map((r) => r.join(" · ")).join(" | "));
}

console.log("\n── the third time round: 134 more, and what they were ──");
/* Written fresh once all of the above was fixed, and read once: 12% were still a
   confident wrong place (26% before today) and 13% a needless «ما لقيت». */
each(thePick, "an hour to spare, a change, someone new", ["عندي ساعة بس وأبي أطلع", "نبي نغير روتين", "وين أروح مع واحد ما أعرفه أول مرة", "وين الناس قاعدة تروح هاليومين", "ما تعرفين وين أروح"]);
asked("أبي أشتري ساعة", kind("shopping"), "a watch, not the palace with the clock");
asked("برج الساعة", place("seif-palace"), "guard: the clock tower");
each((r) => r.top?.tagsAr.includes("موعد") && r.missed.length === 0, "an anniversary is a date, and «بعيد» there is not far", ["أبي أفاجئ زوجتي بعيد زواجنا", "ذكرى زواجنا وين نروح"]);
each(place("salem-al-mubarak-street", "tunis-street", "souq-al-mubarakiya", "al-kout-mall", "mubarakiya-tea-houses"), "somewhere open, not a tower that is lit", ["طلعة شباب بالليل", "طلعة مع ربعي بالليل", "طلعة مع الأصحاب بالليل", "طلعة ربعنا بالليل"]);
asked("falafel", lacking("falafel", "restaurants"), "in English too, the guide only has its kind");
asked("مكان أقعد فيه لين الفجر", (r) => /سهرة|سهر/.test(r.top?.tagsAr.join(" ")) && r.missed.length === 0, "«لين الفجر» is all night, not the morning");
asked("وين نقعد والشمس حارقة", (r) => ["indoor", "mixed"].includes(r.top?.setting) && r.missed.length === 0, "a burning sun, behind its «و»");
asked("وين أركض الصبح", (r) => /مشي|ممشى/.test(r.top?.tagsAr.join(" ")) && r.missed.length === 0, "a run is where people walk");
asked("أبي أحضر مسرحية", place("jacc", "abdullah-al-salem-cultural-centre"), "a play is at a theatre");
asked("محل يبيع بشوت", lacking("بشوت", "shopping"), "clothes are at a souq, and it was a house: «بيوت»");
each(noPlace, "one letter off is another word, and no answer", ["وين ألقى خبز إيراني", "وين ألعب بولينغ"]);
asked("wain aroo7 ma3a el3yal", (r) => !!r.top?.tagsAr.includes("عيال") && r.missed.length === 0, "«el» is «ال»");
for (const [q, ...acts] of [
  ["هلا والله وغلا", "greet"], ["هلا وغلا", "greet"], ["شلون الصحة", "how"], ["إنتي ذكية", "thanks"], ["إنتي شاطرة", "thanks"], ["منو صممج", "who"], ["منو برمجج؟", "who"],
  ["زعلت منج", "help", "ok"], ["بروح الحين باي", "bye"], ["عساج عالقوة", "afia"],
]) asked(q, said(...acts), acts.join("/"));
asked("شنو الهبة الجديدة بالكويت", (r) => r.wants?.kind === "trends", "«هبّة» is the word for a craze here");
asked("في شي جديد فتح بالسالمية؟", (r) => r.wants?.kind === "trends" && r.wants.about === "place", "what has opened");

console.log("\n── off the corrected places, which the reader met after it was written ──");
/* A place's words changed under it, and what it answered by luck showed. */
each((r) => thePick(r) && r.top.setting !== "indoor" && r.top.tagsAr.some((t) => /بحر|مشي|ممشى/.test(t)), "out of doors: it led with two towers nobody may enter, seen «من برا»", [
  "أبي أقعد برا", "مكان برا", "طلعة برا البيت", "outdoor", "أبي أقعد برا بالليل", "الجو حلو اليوم وأبي أقعد برا",
]);
asked("مكان مو برا", (r) => r.top?.setting !== "outdoor", "guard: and not, when it is ruled out");
asked("أبي أروح برا الكويت", noPlace, "abroad is not out of doors");
each(thePick, "the end of the month is when", ["آخر الشهر وين نروح", "نهاية الشهر وين أطلع"]);
asked("وين نروح شهر العسل", (r) => !!r.top?.tagsAr.includes("موعد") && r.missed.length === 0, "a honeymoon is for two, and found nothing");
each(place("kuwait-science-centre"), "the shark tank", ["وين أشوف قرش", "أسماك القرش", "sharks"]);
asked("وين أجيب هدية", (r) => r.top?.slug === "souq-al-safafeer" && r.missed.length === 0, "«أجيب» is getting it");
each(place("al-shaheed-park", "green-island"), "water, and not the month of May", ["مكان فيه خضرة ومي", "مكان فيه ماي"]);
asked("شي علمي للعيال", place("kuwait-science-centre"), "«علمي» is not «على مي», a water park");
asked("شنو معنى اسم شوق", noPlace, "guard: «اسم» is on its way to «أسماك», and names nothing");
asked("مطاعم تركية", lacking("تركية", "restaurants"), "«قهوة تركية» is coffee, and a Turkish restaurant is not");
each(place("fish-market", "freej-swaileh"), "«fish» is «سمك»", ["i want to eat fish", "fish restaurant"]);
asked("أحسن من المركز العلمي", (r) => !!r.top && r.top.slug !== "kuwait-science-centre" && r.missed.length === 0, "somewhere else, and nothing of its name is lacked");
asked("أهدى من الأفنيوز", (r) => !!r.top && r.top.slug !== "the-avenues", "somewhere quieter is somewhere else");
asked("فطور", (r) => !/الليل|العشا|المغرب/.test(r.top?.bestTimeAr) || /الصبح|بدري/.test(r.top?.bestTimeAr), "a street that is for the night, lifted by its reviews");

console.log("\n── fifty more, read once on the corrected places: nine were wrong or missed ──");
const has = (...tags) => (r) => !!r.top && !r.top.closed && r.top.tagsAr.some((t) => tags.includes(t)) && r.missed.length === 0;
each(has("غروب"), "the sun going down, not a mall that is out of it", ["أبي أشوف غروب الشمس", "where can i see the sunset", "ween ashoof ghroob"]);
each(has("شواء"), "a grill of one's own: «شوي» is not only «a little»", ["وين أسوي شوي مع الشباب", "مكان للشوي", "وين نشوي"]);
each((r) => speaksOf("سينما")(r), "a film is at a cinema", ["أبي أشوف فيلم", "أفلام", "وين أقرب سينما من حولي"]);
each((r) => r.top?.tagsAr.includes("قوارب") && r.missed.length === 1, "a marina is the nearest thing to a boat to take", ["أبي أركب قارب", "وين أأجر يخت"]);
asked("رحلة بحرية", place("failaka-island"), "a trip by sea");
asked("متحف وبعده غدا", kind("culture", "landmarks"), "guard: the museum first, and it need not be for lunch");
asked("أبي مكان بعيد عن الزحمة", has("هدوء", "هادي"), "away from the crowd is quiet, and found nothing");
each(noPlace, "to fish is a sport the guide has nowhere for", ["صيد", "وين أصيد سمك", "مكان حداق"]);
each((r) => !!r.top && r.missed.length === 0, "nothing to look for, and quoted back", ["مكان آمن حق البنات", "wen a7la karak", "مكان أحتفل فيه بعيد ميلاد ولدي"]);
asked("قهوة وأنا بالسيارة", (r) => r.wants?.kind === "cafes" && r.wants.tags.includes("drive-thru"), "from the car is a drive-through");

console.log("\n── has the place named got it? ──");
/* «جرّب ميس الغانم» was the whole answer to «ميس الغانم فيه شيشة؟», and sounded
   like a yes. What the guide does not say of it is named, as «أكل» already was. */
{
  const lacks = (slug, word) => (r) => r.top?.slug === slug && r.missed.join() === word;
  asked("ميس الغانم فيه شيشة؟", lacks("mais-alghanim", "شيشة"), "it serves none that the guide knows of");
  asked("شاطئ المسيلة فيه حمامات؟", lacks("messilah-beach", "حمامات"), "a beach");
  asked("هل سوق المباركية عندهم واي فاي؟", lacks("souq-al-mubarakiya", "واي فاي"), "said back as it was typed");
  asked("ميس الغانم فيه مصلى؟", lacks("mais-alghanim", "مصلى"), "read as a mosque, and said back as typed");
  asked("المركز العلمي فيه أكل؟", lacks("kuwait-science-centre", "أكل"), "guard: named before, and still");
  asked("سوق المباركية فيه شيشة؟", place("souq-al-mubarakiya"), "guard: it has");
  asked("الأفنيوز فيه سينما؟", place("the-avenues"), "guard: it has");
  asked("المركز العلمي فيه مكان للسيارات؟", (r) => r.wants?.what === "parking" && r.wants.slug === "kuwait-science-centre" && r.missed.length === 0, "parking, in more words");
  asked("الأفنيوز فيه مواقف؟", (r) => r.top?.slug === "the-avenues" && r.wants?.what === "parking" && r.missed.length === 0, "guard: a fact is the fact's to answer");
  asked("الأفنيوز فيه مواقف للمعاقين؟", (r) => r.top?.slug === "the-avenues" && !r.wants && r.missed.join() === "مواقف للمعاقين", "more than the fact, so not answered by it");
  asked("حديقة الشهيد فيها ألعاب للأطفال؟", (r) => r.top?.slug === "al-shaheed-park" && !r.missed.join().includes("أطفال"), "who is coming is no thing it lacks");
  asked("سوق المباركية فيه زحمة؟", place("souq-al-mubarakiya"), "guard: nor is how it is");
  asked("مول ٣٦٠ فيه شيشة؟", lacks("mall-360", "شيشة"), "a mall by its other word: another souq answered, for its shisha");
  asked("مجمع المارينا", place("marina-mall"), "…and the other way round: it was another mall");
}

console.log("\n── what holds for every word, not for the ones above ──");
{
  const seen = (r) => JSON.stringify([r.top?.slug, r.special, r.missed, r.wants, r.fallback]);
  const moved = ASKED.map((q) => q.replace(/[؟?.!]+$/, "").trim()).filter((q) => ["؟", " ؟", "!!", "."].some((t) => seen(told(q, CLOCK)) !== seen(told(q + t, CLOCK))));
  ok(`a mark after any of these ${ASKED.length} questions changes nothing`, moved.length === 0, moved.slice(0, 6).join(" | "));
}
{
  // formsOf (search.ts) reads «نشوف» as «أشوف»: a word the guide uses may gain
  // a meaning that way only from a word with the same root.
  const keys = Object.entries(SYNONYMS).map(([k, v]) => [normalise(k), v.flatMap((x) => tokenize(x))]);
  const listed = new Set(keys.map(([k]) => k));
  const root = (a, b) => [...a].some((_, i) => i + 3 <= a.length && b.includes(a.slice(i, i + 3)));
  const odd = index.terms.filter((t) => {
    const gained = variantsOf(t).slice(1);
    return !listed.has(t) && gained.length && !keys.some(([k, v]) => root(k, t) && v.every((x) => x === t || gained.includes(x)));
  });
  ok("no word of the guide is read as a form of a stranger", index.terms.length > 900 && odd.length === 0, odd.slice(0, 12).join(" "));
}
{
  // «arcade» led to «ألعاب», which the index holds as «عاب»: read, and nothing found.
  const dead = Object.keys(NEAREST).filter((q) => !told(q, CLOCK).hits.length || told(q, CLOCK).top?.closed);
  ok("everything the guide lacks leads to its nearest kind", dead.length === 0, dead.join(" "));
}
{
  const lost = places.filter((p) => !queryTokens(p.name, index).every((t) => /[a-z0-9]/.test(t)));
  ok("no word of a place's English name is read by its sound", lost.length === 0, lost.map((p) => `${p.name}: ${queryTokens(p.name, index)}`).join(" | "));
}

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) { console.log("FAILED: " + fails.join(" | ")); process.exit(1); }
