/**
 * Which place شوق names first — one ordering, used by /search and by سالم.
 *
 * Until 3 October the two disagreed about the same question. /search named
 * whatever the search scored highest; /salem passed the same hits through
 * `reorderByReviews` first, so «وين أتعشى» could get one place on the page and
 * another in the chat. And neither knew what month it was: «قهوة» at two in
 * the afternoon in August led with a tea house in an open courtyard, and
 * «مطعم رخيص» led with the dearest grill in the catalogue, because «رخيص» is a
 * word in the query and not a constraint on the answer.
 *
 * So the answer is ordered here, once:
 *
 *  1. The search's own score, which says what MATCHES.
 *  2. The season: in the Kuwaiti summer, by day, a place the sun ruins is
 *     pushed down — an open-air one to 0.6 of its score, a half-covered one
 *     to 0.9 — unless the question asks for the outdoors or the evening
 *     («بحر», «برا», «بالليل», «عشا»…), in which case the visitor has
 *     already chosen the heat or the hour, and is answered as asked. At night
 *     nothing is pushed: the reason has gone down with the sun.
 *  3. The price: «رخيص», «ميزانية», «مو غالي» halve any place above the
 *     cheapest band.
 *  3b. Inside: «داخلي», «مكيّف» push an open-air place to 0.3 of its score and
 *     a half-covered one to 0.7, in any month — the visitor said where they
 *     want to be. Added 3 October for سالم's «داخلي» chip: «قهوة» then
 *     «داخلي» led with the tea houses in an open courtyard, because the word
 *     only nudged the search and the order did not know it was a constraint.
 *  3c. The hour asked for: «فطور», «وين أتغدى», «عشا», «الصبح» push a place
 *     whose best time names another part of the day to 0.6 (8 October —
 *     «فطور» was answered «روح بالليل»).
 *  4. Reviews, last and only within a band of near-equal matches
 *     (`reorderByReviews` — see place-reviews.ts for what those figures are
 *     and why they may order but never be quoted).
 *
 * Multipliers rather than filters, for the reason the search's own damping
 * gives: when nothing cheap or shaded fits, the best of the rest is still the
 * answer — it just must not come first.
 *
 *  3d. The hour it is: at night a place that only happens in the morning —
 *     the Friday market, the fish market, the zoo — goes to 0.6 (8 October:
 *     «العيال» at eight in the evening led with the zoo, «روح الصبح بدري»).
 *
 * And a question with no topic at all — «وين أروح الحين», «زهقان» — gets a
 * pick for the hour instead of «ما لقيت شي» (`defaultPicks`).
 *
 * Three more kinds of question are READ here rather than searched (8
 * October, off a battery of 52 questions against the live build, where each
 * was searched and answered «ما لقيت شي بهالكلمة» or with whatever its words
 * happened to touch): what is said to a person («السلام عليكم», «شكراً»,
 * «مين أنت» — `readQuestion`, the chat's own reading, from social.ts), «قريب
 * مني» (the page does not know where anyone is), and a part of Kuwait the
 * catalogue has nothing in («مطعم بالجهراء» — `elsewhereNamed`). Each comes
 * back as `special`, and voice-lines.ts has the sentence for it. And when the
 * place the answer names did not match a word the visitor typed («مطعم
 * ياباني» → a Kuwaiti grill), `missed` names the word, so the answer can say
 * it is the nearest thing and not the thing.
 *
 * Deterministic in (query, month, hour), so a test can name the month and the
 * hour; the callers pass Kuwait's (`kuwaitClock`), never the device's.
 *
 * Takes the live rows as an argument and imports only their TYPE — the
 * catalogue stays where `usePlaces()` already put it.
 */
import type { Place } from "@/lib/places";
import { reorderByReviews } from "@/lib/place-reviews";
import { isKuwaitNight, isSummerMonth, kuwaitHour, kuwaitMonth } from "@/lib/kuwait-time";
import {
  ELSEWHERE_IN_KUWAIT,
  NEAR_WORDS,
  NEGATORS,
  PHRASE_PAIRS,
  declitic,
  isNearOnly,
  isTopicless,
  foldWords,
  readWords,
  search,
  normalise,
  tokenize,
  variantsOf,
  type SearchHit,
  type SearchIndex,
} from "@/lib/search";
import { readSocial, type Opener, type SocialAct } from "@/lib/social";
import { isMorningPlace } from "@/lib/voice-lines";

export interface AnswerClock {
  /** Kuwait's month, 0-based. */
  month: number;
  /** Kuwait's hour, 0–23. */
  hour: number;
}

/** Kuwait's month and hour, now — what every caller on a page passes. */
export function kuwaitClock(now: Date = new Date()): AnswerClock {
  return { month: kuwaitMonth(now), hour: kuwaitHour(now) };
}

/** How much the summer takes off a place the sun ruins, by day. */
export const SUMMER_OUTDOOR = 0.6;
export const SUMMER_MIXED = 0.9;
/** How much «رخيص» takes off a place above the cheapest band. */
export const NOT_CHEAP = 0.5;
/** How much «داخلي» takes off a place that is open-air, or half of it. */
export const INSIDE_OUTDOOR = 0.3;
export const INSIDE_MIXED = 0.7;

/**
 * Words that choose the outdoors or the evening. Folded the way a token
 * arrives; matched with a clitic off too, so «بالليل» and «عالبحر» count.
 */
const ASKS_OUTSIDE = foldWords([
  // the evening
  "ليل", "ليله", "سهره", "سهر", "اسهر", "نسهر", "مغرب", "غروب", "عشا", "عشاء", "اتعشى", "نتعشى", "تعشى",
  // the outdoors, by name
  "برا", "بره", "مكشوف", "بحر", "شاطئ", "شواطئ", "بيتش", "بر", "كشته", "صحراء", "حديقه", "حدائق",
]);
/** Words that ask to be inside. «مكيّف» folds to «مكيف». */
const ASKS_INSIDE = foldWords(["داخلي", "داخل", "مكيف", "مكيفه", "مسكر", "مغلق", "indoor"]);

/** The part of the day a question names, by a meal or by the hour. */
export type AskedPart = "morning" | "midday" | "evening";
/**
 * «فطور», «وين أتغدى», «عشا» — and «الصبح», «الظهر», «الليلة». The meal was
 * matched as a word and nothing more: «فطور» answered «جرّب شارع تونس… روح
 * بالليل» and «وين أتغدى» «جرّب ميس الغانم… روح العشا», at every hour of the
 * day, with فريج صويلح — «روح الغدا» — second on the list (8 October).
 * Folded the way a token arrives: «الصبح» is «صبح», «الليلة» is «ليله».
 */
const ASKS_PART: [AskedPart, Set<string>][] = [
  // «أتريق», «نتغدا», «اتغده»: the verbs as typed, before the engine's own
  // spelling repair — «وين أتريق» was a dinner place (2 December).
  ["morning", foldWords(["فطور", "فطار", "افطر", "نفطر", "ريوق", "اتريق", "نتريق", "تريق", "صبح", "صباحا", "بدري", "breakfast", "morning"])],
  ["midday", foldWords(["غدا", "غداء", "اتغدى", "نتغدى", "تغدى", "اتغدا", "نتغدا", "اتغده", "نتغده", "ظهر", "lunch", "noon"])],
  [
    "evening",
    foldWords(["عشا", "عشاء", "اتعشى", "نتعشى", "تعشى", "ليل", "ليله", "سهره", "سهر", "اسهر", "نسهر", "مغرب", "غروب",
      "dinner", "night", "evening", "tonight"]),
  ],
];
/** How a place's best time names each part — what the asked part is held to. */
const PART_OF_BEST: Record<AskedPart, RegExp> = {
  morning: /(الصبح|بدري|الفطور|الريوق)/,
  midday: /(الظهر|الغدا)/,
  evening: /(المغرب|الغروب|الليل|ليالي|العشا|السهر)/,
};
/** How much a place whose best time names ANOTHER part keeps of its score. */
export const OTHER_PART = 0.6;
/** And words that ask for the cheap end. «مو غالي» is read below. */
const ASKS_CHEAP = foldWords(["رخيص", "رخيصه", "ارخص", "ميزانيه", "ميزانيتي", "ميزانيتنا", "اقتصادي", "بلاش", "ببلاش", "دينار", "دنانير"]);
/** «ما يكلف» is «مو غالي» said another way: read with the negator below. */
const DEAR = foldWords(["غالي", "غاليه", "مكلف", "يكلف", "تكلف"]);
/** The hour said as an hour, not a meal: a souq whose line says «الصبح» does
 *  not answer «قهوة الصبح» better than a café (U15, 2 December). */
const HOURS = foldWords(["صبح", "صباحا", "بدري", "ظهر", "ليل", "ليله", "مغرب", "غروب", "morning", "night", "tonight"]);
/** «داخل الكويت», «من برا الديرة»: the country, not a setting — «طلعة داخل
 *  الكويت» was answered indoors (2 December). */
const COUNTRY = foldWords(["كويت", "ديره", "بلد"]);
const NEGATOR_SET = foldWords(NEGATORS);

/** A token, and the word under one clitic: «بالليل» → «ليل». */
function readings(t: string): string[] {
  const out = [t];
  const bare = t.replace(/^(عال|بال|وال|لل|[وبلفع])/, "");
  if (bare !== t && bare.length > 1) out.push(bare.startsWith("ال") && bare.length > 3 ? bare.slice(2) : bare);
  return out;
}

/** What the question asks of the answer, beyond what it matches. */
export function readAsks(query: string): {
  outside: boolean;
  cheap: boolean;
  inside: boolean;
  part: AskedPart | null;
} {
  const raw = tokenize(query);
  const has = (set: Set<string>) =>
    raw.some((t, i) => readings(t).some((r) => set.has(r)) && !(/^(داخل|برا|بره)$/.test(t) && COUNTRY.has(raw[i + 1] ?? "")));
  // «مو غالي», «ما أبي شي غالي»: a negator anywhere before a word for dear.
  const notDear = raw.some((t, i) => DEAR.has(t) && raw.slice(0, i).some((w) => NEGATOR_SET.has(w)));
  // One part, or none: «فطور وعشا» names no single hour to hold places to.
  const parts = ASKS_PART.filter(([, set]) => has(set)).map(([part]) => part);
  return {
    outside: has(ASKS_OUTSIDE),
    cheap: has(ASKS_CHEAP) || notDear,
    inside: has(ASKS_INSIDE),
    part: parts.length === 1 ? parts[0] : null,
  };
}

type Rankable = Pick<Place, "slug" | "setting" | "summerOk" | "priceLevel"> & Partial<Pick<Place, "bestTimeAr">>;

/** The multiplier the season, the price and the hour asked for put on one
 *  place's score. */
export function answerFactor(
  p: Rankable,
  asks: { outside: boolean; cheap: boolean; inside?: boolean; part?: AskedPart | null },
  clock: AnswerClock
): number {
  let f = 1;
  // A place whose best time is another part of the day than the one asked
  // for; one that names no part, or names this one too, is left alone.
  if (asks.part && p.bestTimeAr) {
    const best = p.bestTimeAr;
    const fits = PART_OF_BEST[asks.part].test(best);
    const other = (Object.keys(PART_OF_BEST) as AskedPart[]).some((k) => k !== asks.part && PART_OF_BEST[k].test(best));
    if (!fits && other) f *= OTHER_PART;
  } else if (!asks.part && p.bestTimeAr && isKuwaitNight(clock.hour) && isMorningPlace({ bestTimeAr: p.bestTimeAr })) {
    // No hour asked for, so the hour it IS: a market that packs up by noon
    // is not an answer at eight in the evening. Only the morning-only
    // places, read off their own best time the way the voice lines read it;
    // a place that names the evening too, or no part, is left alone.
    f *= OTHER_PART;
  }
  if (asks.inside) {
    // Said, not inferred: no season and no `summerOk` changes it — the
    // causeway is fine in August from a car, and still not inside.
    if (p.setting === "outdoor") f *= INSIDE_OUTDOOR;
    else if (p.setting === "mixed") f *= INSIDE_MIXED;
  } else if (isSummerMonth(clock.month) && !isKuwaitNight(clock.hour) && !asks.outside && !p.summerOk) {
    if (p.setting === "outdoor") f *= SUMMER_OUTDOOR;
    else if (p.setting === "mixed") f *= SUMMER_MIXED;
  }
  if (asks.cheap && p.priceLevel > 1) f *= NOT_CHEAP;
  return f;
}

/**
 * A pick for a question with no topic, by the hour and the season, from the
 * catalogue's own tags and best times. The hour decides what kind of outing;
 * the tags find the places; a best time that names this part of the day comes
 * before one that does not — «وين أروح الحين» at two in the afternoon was
 * answered «جرّب الأفنيوز… روح الصبح» until it did; then the rating, then
 * catalogue order.
 *
 *  - Summer, by day: indoors and cooled, with somewhere to eat — the heat is
 *    the whole of the question.
 *  - Evening and night (from five): «سهرة» by the sea — the cafés on the
 *    water are where Kuwait goes after dark.
 *  - Morning: a walk, outdoors, before the day warms up.
 *  - The rest of a mild day: the sea and a promenade.
 */
const SLOTS: { when: (c: AnswerClock) => boolean; tags: string[]; indoorOnly?: boolean; outdoorOnly?: boolean }[] = [
  { when: (c) => isSummerMonth(c.month) && !isKuwaitNight(c.hour), tags: ["مكيّف", "مطاعم"], indoorOnly: true },
  { when: (c) => c.hour >= 17 || c.hour < 5, tags: ["سهرة", "بحر"] },
  { when: (c) => c.hour < 11, tags: ["مشي"], outdoorOnly: true },
  { when: () => true, tags: ["بحر", "ممشى"] },
];

/** The words a best time uses for each part of the day. */
const PART_WORDS: { from: number; to: number; words: RegExp }[] = [
  { from: 5, to: 12, words: /(الصبح|بدري)/ },
  { from: 12, to: 17, words: /(العصر|الظهر|الغدا)/ },
  { from: 17, to: 29, words: /(المغرب|الغروب|الليل|ليالي|العشا)/ },
];
function fitsHour(bestTimeAr: string, hour: number): boolean {
  const h = hour < 5 ? hour + 24 : hour;
  const part = PART_WORDS.find((x) => h >= x.from && h < x.to);
  return part ? part.words.test(bestTimeAr) : false;
}

export function defaultPicks<P extends Rankable & Pick<Place, "tagsAr" | "rating" | "bestTimeAr">>(
  places: P[],
  clock: AnswerClock,
  limit = 8
): P[] {
  const slot = SLOTS.find((s) => s.when(clock))!;
  const scored = places
    .map((p, i) => ({
      p,
      i,
      n: slot.tags.filter((t) => p.tagsAr.includes(t)).length,
      fits: fitsHour(p.bestTimeAr, clock.hour) ? 1 : 0,
    }))
    .filter(
      ({ p, n }) =>
        n > 0 &&
        (!slot.indoorOnly || p.setting === "indoor") &&
        (!slot.outdoorOnly || p.setting !== "indoor")
    );
  scored.sort((a, b) => b.n - a.n || b.fits - a.fits || (b.p.rating ?? 0) - (a.p.rating ?? 0) || a.i - b.i);
  return scored.slice(0, limit).map((x) => x.p);
}

const slugOf = (h: SearchHit) => h.doc.id.replace(/^place:/, "");

/**
 * The part of Kuwait a question names that this catalogue has nothing in —
 * «الجهراء», «بسلوى», «صباح السالم» — as the visitor wrote it, without the
 * particle glued to its front; or null. search() answers such a question with
 * nothing, which is honest; this is what lets the answer say WHY. سالم used to
 * reply «ما لقيت شي… جرّب اسم منطقة» to the name of a governorate, and /search
 * «ما لقيت شي بهالكلمة» (8 October).
 *
 * Here and not in search.ts, though it is the search's own rule read back,
 * for the chunk it rides in: this module is loaded where an answer is made —
 * /search, the chat, the call — and nowhere else.
 */
export function elsewhereNamed(query: string, index: SearchIndex): string | null {
  const elsewhere = (t: string) => ELSEWHERE_IN_KUWAIT.has(t) && !index.postings.has(t);
  const units = query
    .split(/\s+/)
    .map((u) => u.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter(Boolean);
  for (const unit of units) {
    const t = tokenize(unit)[0];
    if (!t) continue;
    if (elsewhere(t)) return unit;
    if (declitic(t).some(elsewhere)) {
      // «بالجهراء» → «الجهراء», «للجهراء» → «الجهراء», «بسلوى» → «سلوى».
      if (/^[بوفك]ال/.test(unit)) return unit.slice(1);
      if (unit.startsWith("لل")) return "ال" + unit.slice(2);
      return unit.slice(1);
    }
  }
  for (let i = 0; i + 1 < units.length; i++) {
    const a = tokenize(units[i]).at(-1);
    const b = tokenize(units[i + 1])[0];
    // Adjacent, and only as the search reads them: «صباح السالم», not
    // «بصباح السالم» — which the search does not stop either.
    if (PHRASE_PAIRS.some(([x, y]) => x === a && y === b)) return `${units[i]} ${units[i + 1]}`;
  }
  return null;
}

/** A question read for what is not a search: see the header. */
export type Special =
  | { kind: "social"; act: SocialAct; opener?: Opener }
  | { kind: "near" }
  | { kind: "elsewhere"; name: string };

/**
 * The question as the search should be given it: a greeting in front of it
 * taken off («هلا، أبي قهوة» is «أبي قهوة», with `opener` to answer first),
 * and a message that is all greeting, thanks or «مين أنت» marked `social`,
 * with nothing left to search. The caller searches `query`, not what was
 * typed, or «هلا» would be a word to match — and the word the answer then
 * says it could not find.
 */
export function readQuestion(typed: string): {
  query: string;
  social: Extract<Special, { kind: "social" }> | null;
  opener?: Opener;
} {
  const read = readSocial(typed);
  if (read.social) return { query: "", social: { kind: "social", ...read.social } };
  return { query: read.rest, social: null, ...(read.opener ? { opener: read.opener } : {}) };
}

/** Counts, ages and how many are coming: «عشر أشخاص», «عمرهم سنتين», «٦». As
 *  a token arrives: folded, «ال» off; the cardinals with or without «ه».
 *  `{0,1}` and not `?` after an Arabic letter: audit:arabic reads a Latin «?»
 *  after Arabic as a mistyped question mark. */
const COUNT = /^(\p{N}+|اشخاص|شخص|شخصين|نفر|انفار|عمره[ما]{0,1}|سن(ه|تين|ين|وات)|واحد|اثنين|(ثلاث|اربع|خمس|ست|سبع|ثمان|تسع|عشر)ه{0,1}|ثمانيه)$/u;
/** «X ولا Y», «X أو Y», «X وبعدين Y»: two things, and the list answers both. */
const EITHER = foldWords(["ولا", "او", "وبعدين", "or"]);

/** The kind of place a word names, through its synonyms; «كويت» names none. */
function kindOf(w: string, index: SearchIndex): string | null {
  for (const r of [w, ...declitic(w)]) {
    for (const v of variantsOf(r)) {
      const c = v === "كويت" ? undefined : index.categoryTerms.get(v);
      if (c) return c;
    }
  }
  return null;
}

/**
 * The words of the question the place named did not answer, as the visitor
 * typed them where that can be told (the engine's reading of «الفحيحيل» is
 * «فحيحيل»; the typed unit is what she says back).
 *
 * The note is for a THING the answer lacks («ياباني» in «مطعم ياباني»). It
 * was said of every word: who is coming («عشا مع زوجتي»), a count («عشر
 * أشخاص»), an ask the order had already applied («مطعم مسكر»), the leftover
 * word of a name it found («جسر جابر الاحمد»), and the other half of
 * «الأفنيوز ولا ٣٦٠؟» — 59 of 4,793 measured turns (2 December).
 */
function missedWords(query: string, index: SearchIndex, ordered: SearchHit[], named: boolean): string[] {
  const top = ordered[0];
  if (!top) return [];
  const words = readWords(query, index);
  const sure = new Set(top.tokens ?? []);
  // As typed: tokenize() drops «مع» and «أو» as stop words.
  const raw = query.split(/\s+/).map((u) => normalise(u).replace(/[^\p{L}\p{N}]/gu, ""));
  const company = new Set(raw.filter((_, i) => /^(مع|ويا)$/.test(raw[i - 1] ?? "")).flatMap((t) => [t, ...tokenize(t)]));
  const either = raw.some((t) => EITHER.has(t));
  const asked = (w: string) => [w, ...declitic(w)].some((r) => ASKS_INSIDE.has(r) || ASKS_CHEAP.has(r) || DEAR.has(r));
  const units = query.split(/\s+/).map((u) => u.replace(/[^\p{L}\p{N}]/gu, "")).filter(Boolean);
  return words
    .filter((w) => !sure.has(w) && !asked(w) && !COUNT.test(w) && !company.has(w))
    // Asked for by name: only a word that names another kind of place is
    // still not had («مطعم قريب من المسجد الكبير»).
    // A mall named holds cafés and restaurants: «قهوة بالأفنيوز» and «مطعم
    // بسوق شرق» were told «ما عندي «قهوة»» of the place asked for.
    .filter((w) => !named || ![null, top.doc.category as string | undefined].includes(kindOf(w, index)) &&
      !(top.doc.category === "shopping" && /^(coffee|restaurants|fastfood)$/.test(kindOf(w, index) ?? "")))
    .filter((w) => !either || !ordered.some((h) => (h.tokens ?? []).includes(w)))
    // A word that names a kind of place the guide has is not something it
    // lacks: «قهوة مفتوحة متأخر» led with a late street and was told «ما عندي
    // «قهوة»» (review of 9 December). That is the order's miss, not a fact.
    .filter((w) => named || !kindOf(w, index))
    .map((w) => units.find((u) => [tokenize(u)[0], ...declitic(tokenize(u)[0] ?? "")].includes(w)))
    // Only what was typed is said back. A rewrite («الديرة» → «مدينة
    // الكويت») reads words the visitor never wrote, and the note quoted them
    // folded: «ما عندي «مدينه» و«كويت»» (review of 9 December).
    .filter((u): u is string => !!u);
}

/**
 * The search's hits in the order the answer gives them.
 *
 * Only the PLACE hits move, and only among the slots places already hold, so a
 * category or a page stays where the search put it and the list, the map and
 * her answer all read the same first place. A topicless question is answered
 * with `defaultPicks`, drawn from the index's own documents so the list can
 * show them exactly as it shows any other result; `fallback` says so. So is a
 * greeting, or «قريب مني» — the picks are what the page shows under the word
 * back; after thanks or a goodbye it shows nothing, because nothing was asked.
 *
 * `query` may be the typed message: a greeting in front of a question is read
 * off here too, so a caller that did not go through `readQuestion` still gets
 * the right `special`. The hits must have been searched for the question
 * WITHOUT the greeting, which is what `readQuestion` is for.
 */
const NEAR = foldWords(NEAR_WORDS);

export function answerOrder(
  query: string,
  hits: SearchHit[],
  index: SearchIndex,
  places: (Rankable & Pick<Place, "tagsAr" | "rating" | "bestTimeAr">)[],
  clock: AnswerClock = kuwaitClock()
): { hits: SearchHit[]; fallback: boolean; special?: Special; opener?: Opener; missed?: string[] } {
  const docs = new Map(index.docs.map((d) => [d.id, d]));
  const picks = (from = places) =>
    defaultPicks(from, clock).flatMap((p, i) => {
      const doc = docs.get(`place:${p.slug}`);
      return doc ? [{ doc, score: 1 - i / 100, matched: [], tokens: [] }] : [];
    });
  const read = readQuestion(query);
  if (read.social) {
    const { act } = read.social;
    // Thanks, a goodbye, a «no»: nothing asked, nothing shown. A hello, «how
    // are you», «who are you»: the picks, under the word back.
    const quiet = act === "thanks" || act === "afia" || act === "bye" || act === "no";
    return { hits: quiet ? [] : picks(), fallback: true, special: read.social };
  }
  const q = read.query;
  const opener = read.opener ? { opener: read.opener } : {};
  if (isTopicless(q)) return { hits: picks(), fallback: true, ...opener };
  if (isNearOnly(q)) return { hits: picks(), fallback: true, special: { kind: "near" }, ...opener };
  const name = elsewhereNamed(q, index);
  if (name) return { hits: [], fallback: false, special: { kind: "elsewhere", name }, ...opener };

  const asks = readAsks(q);
  const bySlug = new Map(places.map((p) => [p.slug, p]));
  const words = readWords(q, index);
  const said = new Set(words.flatMap((w) => [w, ...declitic(w)]));
  const saidOrSyn = new Set([...said].flatMap(variantsOf));
  // A price or indoor ask is covered only by a place that answers the topic
  // too: «قهوة» then «ارخص» put the free causeway, which answers «ارخص»
  // alone, over every café. A rewrite's indoor words are the topic itself
  // («غبار» is read «مكيف داخلي»), so only a typed one is an ask. The hour
  // is not covered at all: answerFactor holds a place to it.
  const typed = new Set(tokenize(q));
  const is = (w: string, test: (r: string) => boolean) => [w, ...declitic(w)].some(test);
  const counted = words.filter((w) => !is(w, (r) => HOURS.has(r)));
  const topic = counted.filter((w) => !is(w, (r) => ASKS_CHEAP.has(r) || DEAR.has(r) || (typed.has(w) && ASKS_INSIDE.has(r))));

  // «أرخص من الأفنيوز» asks for somewhere else: a name after a comparison goes last.
  const compared = /(^|\s)(ارخص|اغلي|احسن|افضل|اكبر|اصغر|ابعد|اقرب|احلي|غير)\s+(من|عن)\s/.test(normalise(q) + " ");
  /**
   * How many words of the question a place's own name takes: all of its
   * title (a title word may be read through one synonym: «برج الكويت» is
   * «أبراج الكويت»), all of its Latin name, or a question of two words or more
   * that is all title. A place asked for by name lost to a night damper or a
   * category boost, and was then said not to be had: «سوق السمك» at eight in
   * the evening was سوق المباركية under «ما عندي «السمك» بالضبط» (2 December,
   * 70 measured turns).
   */
  const namedBy = (h: SearchHit): number => {
    const title = tokenize(h.doc.title);
    const latin = tokenize(h.doc.keywords?.[0] ?? "");
    if (title.length && title.every((t) => saidOrSyn.has(t)) && title.some((t) => said.has(t))) return title.length;
    if (latin.length && latin.every((t) => said.has(t))) return latin.length;
    if (words.length > 1 && words.every((w) => [w, ...declitic(w)].some((r) => title.includes(r)))) return words.length;
    return 0;
  };
  /* When no place of the kind asked for fits the hour asked for («قهوة
   * الصبح»: no café has a morning line), the hour cannot choose among them,
   * and must not push the whole kind under a souq whose line says «الصبح». */
  const head = words.map((w) => kindOf(w, index)).find(Boolean);
  const ofKind = places.filter((p) => head && docs.get(`place:${p.slug}`)?.category === head);
  const spare = asks.part && ofKind.length && !ofKind.some((p) => PART_OF_BEST[asks.part!].test(p.bestTimeAr ?? "")) ? head : null;

  const scored = hits
    .filter((h) => h.doc.kind === "place")
    .map((h) => {
      const p = bySlug.get(slugOf(h));
      const named = compared ? -Math.sign(namedBy(h)) : namedBy(h);
      const loose = !!spare && h.doc.category === spare;
      const factor = p && named <= 0 ? answerFactor(p, loose ? { ...asks, part: null } : asks, loose ? { ...clock, hour: 12 } : clock) : 1;
      /* A place that answers every word above one that answers the commonest:
       * the search's own coverage moves a score only 0.65–1.0 against a
       * category's ×1.5, and «مطعم فيه شيشة» led with a restaurant with no
       * shisha (28 turns). A strict tier was tried and rejected: it answered
       * «مطعم عايلة» with a water park. */
      const hit = (h.tokens ?? []).filter((t) => counted.includes(t));
      const onTopic = !topic.length || hit.some((t) => topic.includes(t));
      const cover = counted.length ? 0.4 + 0.6 * (onTopic ? hit.length / counted.length : 0) : 1;
      // Typed title words only: a synonym counting too made «قهوة على البحر» a
      // beach. «الكويت» is half of a dozen titles and names none of them.
      const title = tokenize(h.doc.title);
      const share = title.length ? title.filter((t) => t !== "كويت" && said.has(t)).length / title.length : 0;
      return { h, named, s: h.score * factor * cover * (1 + 0.5 * share) };
    })
    // Array#sort is stable, so equal scores keep the search's order.
    .sort((a, b) => b.named - a.named || b.s - a.s);

  /* An area and a topic: the topic's places IN the area first, read off the
   * place's own area and not a mention in its prose — «متحف حولي» led with a
   * museum in the city under «ما عندي «حولي»» (35 turns). With nothing of the
   * topic there and no kind asked for, the area's own places lead («الخيران
   * الجنوبية»); with a kind asked for, the order stays and the note says so. */
  const areaSaid = new Set([...said].filter((t) => index.areaTerms.has(t)));
  const isArea = (w: string) => [w, ...declitic(w)].some((r) => areaSaid.has(r));
  const besides = words.filter((w) => !isArea(w));
  if (areaSaid.size && besides.length) {
    const inArea = (h: SearchHit) => !!h.doc.area && tokenize(h.doc.area).every((t) => areaSaid.has(t));
    // Not through the category's subtitle alone: every park is «شواطئ وحدائق»,
    // and «شاطئ بمدينة الكويت» led with حديقة الشهيد.
    const onTopic = (h: SearchHit) => {
      // keywords[2] and [3] are the category's own names (buildDocs).
      const own = [h.doc.title, h.doc.body ?? "", ...(h.doc.keywords ?? []).filter((_, i) => i !== 2 && i !== 3)];
      const rest = new Set(tokenize(own.join(" ")));
      return (h.tokens ?? []).some((t) => !isArea(t)) && h.matched.some((m) => rest.has(m) && !areaSaid.has(m));
    };
    const kind = besides.some((w) => kindOf(w, index));
    const any = scored.some((x) => inArea(x.h) && onTopic(x.h));
    const rank = (h: SearchHit) => (inArea(h) && onTopic(h) ? 2 : inArea(h) && !kind && !any ? 1 : 0);
    scored.sort((a, b) => b.named - a.named || rank(b.h) - rank(a.h));
  }

  const lead = scored.filter((x) => x.named > 0);
  const rest = reorderByReviews(scored.filter((x) => x.named <= 0), (x) => x.s, (x) => slugOf(x.h));
  // A review lifts a place within its band, never over one that answers more
  // of the question: «مطعم على البحر» had سوق السمك on both words and
  // ميس الغانم on one, and the reviews put ميس الغانم first.
  const was = new Map(scored.map((x, i) => [x, i]));
  for (let i = 1; i < rest.length; i++) {
    for (let j = i; j > 0 && (rest[j].h.tokens ?? []).length > (rest[j - 1].h.tokens ?? []).length && was.get(rest[j])! < was.get(rest[j - 1])!; j--) {
      [rest[j], rest[j - 1]] = [rest[j - 1], rest[j]];
    }
  }
  /* A hit that answers none of the question's words is not an answer: a
   * one-letter guess onto prose named a confident place for «المطار» and
   * «أبي برياني» (67 turns). Pages the same way. A hit built by hand, with
   * no reading on it (the chat tool suite's), is left to the caller. */
  const answers = (h: SearchHit) => !words.length || !h.tokens || h.tokens.length > 0 || !!h.guessed?.length;
  const ordered = [...lead, ...rest].map((x) => x.h).filter(answers);

  /* «أبي مكان مو مول»: a negation that leaves no word to search is still a
   * wish to go out — the picks for the hour, without what was ruled out. */
  const raw = tokenize(q);
  // «إلا» rules out what follows, as the search reads it: «أي مكان إلا
  // المولات» left no word to search and fell through to «ما لقيت شي».
  const rulesOut = (t: string) => NEGATOR_SET.has(t) || t === "الا";
  if (!words.length && raw.some(rulesOut)) {
    const out = new Set<string>();
    raw.forEach((t, i) => {
      if (rulesOut(t) && raw[i + 1]) {
        for (const h of search(raw.slice(i + 1).join(" "), index, { limit: 40 })) if (h.tokens.length) out.add(h.doc.id);
      }
    });
    const left = picks(places.filter((p) => !out.has(`place:${p.slug}`)));
    if (out.size && left.length) return { hits: left, fallback: true, ...opener };
  }

  let k = 0;
  const kept = hits
    .filter((h) => (h.doc.kind === "place" ? k++ < ordered.length : answers(h)));
  k = 0;
  const out = kept.map((h) => (h.doc.kind === "place" ? ordered[k++] : h));
  /* «<topic> قريب», «قهوة جنبي», with no area and no place named: near WHERE
   * is the question, asked with the topic's places under it — it was
   * answered as the bare topic, as if near (52 turns). */
  // A place is named when a word that is no kind of place is half its title
  // or more: «قريب من الأبراج», «كافيه قريب من ٣٦٠» — near THERE, not here.
  const mentioned = ordered.some((h) => {
    const title = tokenize(h.doc.title);
    const said1 = title.filter((t) => said.has(t) && !kindOf(t, index));
    return said1.length > 0 && said1.length * 2 >= title.length;
  });
  if (raw.some((t) => NEAR.has(t)) && !areaSaid.size && !lead.length && !mentioned && ordered.length) {
    return { hits: out, fallback: false, special: { kind: "near" }, ...opener };
  }
  const missed = missedWords(q, index, ordered, lead.length > 0);
  return {
    hits: out,
    fallback: false,
    ...opener,
    ...(missed.length ? { missed } : {}),
  };
}
