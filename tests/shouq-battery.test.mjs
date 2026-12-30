import { buildIndex, search } from "@/lib/search";
import { places } from "@/lib/places";
import { answerParts } from "@/lib/voice-lines";
import { answerOrder, readAsks } from "@/lib/answer-order";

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
  // The two rides under «family» are gone (المدينة الترفيهية in 2016, أكوا
  // بارك's site in October 2026). The rides the guide has are at المسيلة, in
  // the Avenues and in حديقة الشهيد's third phase.
  ["ألعاب", ["family", "outdoors", "shopping"], "rides"],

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
  // tokenize() it reaches the rides.
  ok("«ابي شي ونيس» puts the rides first", top("ابي شي ونيس")?.category === "family", show("ابي شي ونيس"));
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
  // The restaurant that cooks fish, since 23 December: nothing at the market
  // does (see shouq-answers).
  ok("two words with the space lost: «مطعمسمك»", top("مطعمسمك")?.slug === "freej-swaileh" && top("مطعمسمك")?.slug === top("مطعم سمك")?.slug, show("مطعمسمك"));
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
  // سوق الوطية until 23 December: it sells gold, watches and clothes, and the
  // fabric shops are a section of the old souq.
  first("وين أشتري قماش", "souq-al-mubarakiya", "the souq with the fabric section is tagged «أقمشة»");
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
  // Four until 23 December, and two of them were not places to swim: no source
  // lets anyone into the lake at الجزيرة الخضراء, and شاطئ المارينا has boats
  // close in and no lifeguard. الخيران and المسيلة are what is left.
  ok("«وين أسبح» is the places with somewhere to swim, and only those",
    ask("وين أسبح").hitPlaces.length >= 2 && ask("وين أسبح").hitPlaces.every((p) => p.tagsAr.includes("سباحة")),
    ask("وين أسبح").hitPlaces.map((p) => p.nameAr).join("، "));
  ok("«وين أصور» finds the places tagged «تصوير»", ask("وين أصور").hitPlaces[0]?.tagsAr.includes("تصوير"), ask("وين أصور").hitPlaces[0]?.nameAr);
  ok("«عندي ضيوف أجانب» is what a tourist is shown", ask("عندي ضيوف أجانب").hitPlaces[0]?.slug === ask("سياح").hitPlaces[0]?.slug,
    ask("عندي ضيوف أجانب").hitPlaces[0]?.nameAr);
  const free = (p) => JSON.stringify(p).includes("مجانا") || JSON.stringify(p).includes("مجاناً");
  for (const q of ["مكان مجاني", "ببلاش"]) {
    const got = ask(q).hitPlaces;
    ok(`«${q}» is all three free places, as «بلاش» is`, got.length >= 3 && got.slice(0, 3).every(free), got.map((p) => p.nameAr).join("، "));
  }
  // «مسبح» has its own posting: an entry diluted it, and the beach led.
  // The water park is gone (its site closed for good in October 2026); the
  // pools the guide has are at شاطئ المسيلة.
  ok("«أبي أسبح بمسبح» leads with the beach that has pools", ask("أبي أسبح بمسبح").hitPlaces[0]?.slug === "messilah-beach", ask("أبي أسبح بمسبح").hitPlaces[0]?.nameAr);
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
    leads("مطعم سمك", "freej-swaileh", CLOCK);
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

console.log(`\n${pass} passed, ${fails.length} failed`);
if (fails.length) { console.log("FAILED: " + fails.join(" | ")); process.exit(1); }
