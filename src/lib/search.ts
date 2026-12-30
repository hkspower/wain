/**
 * Wain's search engine.
 *
 * Small corpus (places, categories, areas, pages), so the whole index is built
 * in the browser at startup and every query is answered locally — no network,
 * no service, works offline, and results appear as fast as you can type.
 *
 * The pieces that matter for Arabic:
 *   - normalisation folds alef/ya/ta-marbuta variants and strips diacritics
 *     and tatweel, so «المباركيه» and «المُباركية» reach the same token;
 *   - synonyms map how people actually ask («مقهى», «كوفي» → قهوة);
 *   - ranking is BM25 over weighted fields rather than substring matching, so
 *     a hit on a name outranks a passing mention in a description;
 *   - unmatched tokens fall back to prefix and edit-distance matching, so
 *     partial words and typos still find the place.
 */
import { toStandardArabic } from "@/lib/arabic";
import { fromArabicDigits } from "@/lib/place-kit";
import {
  categories,
  countAr,
  places as snapshot,
  PLACES_COUNT,
  type CategoryId,
  type Place,
} from "@/lib/places";

export type DocKind = "place" | "category" | "area" | "page";

export interface SearchDoc {
  id: string;
  kind: DocKind;
  title: string;
  subtitle: string;
  url: string;
  category?: CategoryId;
  /** A place's own area, as the catalogue spells it — see `search()`'s
   * own-area rule. Only place documents carry it. */
  area?: string;
  /** Extra terms that should match but are not shown. */
  keywords: string[];
  body: string;
}

export interface SearchHit {
  doc: SearchDoc;
  score: number;
  /** Which query tokens actually matched, for highlighting. */
  matched: string[];
  /**
   * Which of the question's WORDS this document answers with some confidence
   * — an exact, glued, synonym, prefix or one-letter-off reading, not a
   * two-letter guess. The answer reads it to say when the place it names did
   * not match a word the visitor typed («مطعم ياباني» → ميس الغانم, which has
   * nothing Japanese about it; 8 October). Not the coverage the score uses,
   * which counts every reading.
   */
  tokens: string[];
  /** Words this document answers only through a guess at what was typed
   * (see isGuess): searched and offered, never claimed as answered. */
  guessed?: string[];
}

/* ------------------------------------------------------------------ */
/* Text handling                                                       */
/* ------------------------------------------------------------------ */

/**
 * A word list folded the way the index folds a token, as a lookup set. The
 * modules that read word lists (answer-order, social, salem-followup) each
 * carried a copy of this one-liner; it lives beside the fold it applies.
 */
export function foldWords(words: string[]): Set<string> {
  return new Set(words.map(normalise));
}

/** Fold Arabic orthographic variants so equivalent spellings collide. */
export function normalise(value: string): string {
  // Kuwaiti spellings first: چ/ی/ک are not Arabic letters, and the last two are
  // the same GLYPH as ي and ك — a word spelled correctly on a Farsi keyboard
  // found nothing, with nothing on screen to explain why. See lib/arabic.
  // The Arabic-Indic digits fold first, as place-kit's inverse of toArabicDigits.
  // Nothing in the chain below alters a digit, so the place in it did not matter.
  return fromArabicDigits(toStandardArabic(value))
    .toLowerCase()
    .replace(/[ً-ْٰ]/g, "") // harakat
    .replace(/ـ/g, "") // tatweel
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/ة/g, "ه")
    /* And the Latin half, which had no folding at all.
     *
     * The catalogue calls one place «Gulf Road Cafés», so the index held
     * `cafés` and nothing else — and «cafe», which is how anybody types it,
     * matched nothing. Not a near miss either: with no `cafe` term to be near,
     * the fuzzy pass had nothing to reach, so the commonest English word for
     * the thing returned an empty page.
     *
     * Safe to apply to the whole string at this point rather than to the Latin
     * runs alone: every Arabic combining mark and precomposed form above has
     * already been folded by the replacements before it, so there is nothing
     * left here for NFD to take apart. It also catches the Arabic marks the
     * harakat range misses, which is a gain rather than a risk. */
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    /* A letter held for emphasis — «ابيييي بحرررر», «مطاعممم» — is one
     * letter. Three or more, because no Arabic word and no index term
     * carries a letter three times running, so nothing real is folded;
     * two is a real word as often as not («الله»). */
    .replace(/(\p{L})\1{2,}/gu, "$1")
    .trim();
}

/**
 * Leading particles carry no meaning for retrieval.
 *
 * Compared AFTER normalise(), so an entry only works if it is written in its
 * folded form — and two of these are not. «على» folds to «علي» and «الى» to
 * «الي», so neither has ever been dropped. Not corrected here, deliberately:
 * this set also tokenises the index, so editing it re-scores every document.
 * The query-side filler list in search() drops the folded forms instead.
 *
 * «ذا» is «The» as Arabic spells a brand — «ذا أفنيوز» — and appears in no
 * document, so it costs the index nothing; left in, it prefix-matched
 * «ذاكرة» and put the martyrs' park beside the Avenues.
 */
export const STOP = new Set(["ال", "في", "من", "على", "الى", "عن", "مع", "او", "و", "the", "a", "of", "in", "ذا"]);

export function tokenize(value: string): string[] {
  return normalise(value)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map((t) => (t.length > 3 && t.startsWith("ال") ? t.slice(2) : t));
}

/** How people actually phrase things → the vocabulary the data uses. */
export const SYNONYMS: Record<string, string[]> = {
  مقهى: ["قهوه", "كافيه"],
  // Three words the floor of 2 December dropped to «ما لقيت شي» that a person
  // says for something the guide has (review of 9 December): «جاليه» is
  // «شاليه» said with «ج», «فبراير» is the national holidays (هلا فبراير),
  // and «بياناتي» asks the privacy page. «ارسم» was tried and left out: as a
  // key it is one letter from «ارسل», and «ارسل الموقع» gained بيت لوذان.
  جاليه: ["شاليه"],
  فبراير: ["التحرير", "الوطني"],
  بياناتي: ["بيانات"],
  كوفي: ["قهوه", "كافيه"],
  كافي: ["قهوه", "كافيه"],
  شاي: ["قهوه", "چاي", "كرك"],
  كرك: ["قهوه", "چاي"],
  مطعم: ["مطاعم", "اكل", "غدا", "عشا"],
  اكل: ["مطاعم", "مطعم"],
  عشاء: ["مطاعم", "عشا"],
  غداء: ["مطاعم", "غدا"],
  // «فطار» was a value here. No place says it, so the fuzzy pass took it one
  // letter to «فنار» and every breakfast search lifted الفنار مول.
  فطور: ["مطاعم"],
  برجر: ["وجبات", "سريعه"],
  بحر: ["شواطئ", "شاطئ", "ساحل", "بحري"],
  سباحه: ["شواطئ", "شاطئ"],
  حديقه: ["حدائق", "خضره", "بارك"],
  بارك: ["حدائق", "حديقه"],
  متحف: ["ثقافه", "متاحف", "فن"],
  اثار: ["ثقافه", "تاريخ", "تراث"],
  تسوق: ["مول", "سوق", "اسواق"],
  مول: ["تسوق", "اسواق"],
  سوق: ["تسوق", "اسواق"],
  عيال: ["عائله", "عوائل"],
  اطفال: ["عائله", "عيال"],
  معلم: ["معالم", "برج", "ابراج"],
  برج: ["معالم", "ابراج"],
  رخيص: ["اقتصادي"],
  غالي: ["راقي"],
  طلعه: ["مكان", "زياره"],

  // «كافيه» reached one beach, because the word appears in its description
  // while every actual coffee place is tagged «كافيهات». Both forms now lead
  // to the same set.
  كافيه: ["قهوه", "كافيهات", "مقاهي"],
  كافيهات: ["قهوه", "مقاهي"],
  مقاهي: ["قهوه", "كافيهات"],

  // Kuwaitis ask with the verb, not the noun — «وين نتعشى» found nothing at
  // all, and «نتغدى» likewise. These are the forms people actually say.
  //
  // Both persons, because both get said. The «we» forms were here and the
  // «I» forms were not, so «أبي أتغدى» — as ordinary a sentence as exists —
  // returned nothing at all while «وين نتغدى» worked. The hamza folds to a
  // bare alif in normalise(), so one key covers أتغدى and اتغدى alike.
  نتعشى: ["عشا", "مطاعم", "مطعم"],
  أتعشى: ["عشا", "مطاعم", "مطعم"],
  تعشى: ["عشا", "مطاعم"],
  نتغدى: ["غدا", "مطاعم", "مطعم"],
  أتغدى: ["غدا", "مطاعم", "مطعم"],
  تغدى: ["غدا", "مطاعم"],
  نفطر: ["فطور", "مطاعم"],
  أفطر: ["فطور", "مطاعم"],
  // «أتقهوى» is the Kuwaiti verb for going out for coffee.
  نتقهوى: ["قهوه", "كافيهات", "مقاهي"],
  أتقهوى: ["قهوه", "كافيهات", "مقاهي"],
  نشرب: ["قهوه", "كافيهات"],
  نروح: ["مكان", "طلعه"],
  نطلع: ["مكان", "طلعه"],
  // Kuwaiti and Gulf words for places the catalogue already names: «شاطي» is
  // the beach, «مزرعه» the farm, «تمشي» the walk along the sea, «حلا» sweets.
  // Each value is a word the catalogue really uses (checked in places.ts).
  شاطي: ["شاطئ", "شواطئ"],
  مزرعه: ["مزارع"],
  تمشي: ["ممشى", "مشي", "كورنيش"],
  حلا: ["حلويات"],
  // «چاي» is in the index as the catalogue writes it, on one tea house;
  // «شاي» reaches four. The same drink, so the same places behind it.
  چاي: ["قهوه", "كرك"],
  // Real words that misspeltKey() read as another one letter away — «بلاج»
  // (the beach) as «بلاش», «شاهي» (tea) as «شاطي», «دافي» as «كافي»,
  // «نشوي» as «مشوي» (2 December). A word this table knows is not guessed at.
  بلاج: ["شاطئ", "بحر"],
  شاهي: ["قهوه", "كرك"],
  برقر: ["برجر"],
  برغر: ["برجر"],
  فطار: ["فطور"],
  أغلى: ["راقي"],
  دافي: ["داخلي", "مكيف"],
  دافئ: ["داخلي", "مكيف"],
  نشوي: ["شواء"],
  // «ألعب»: tokenize() takes a verb's «أل» for the article, so the word
  // arrives as «عب» — and prefix-matched «عبّارة», the ferry to فيلكا, for
  // «وين ألعب» (2 December). Keyed as it arrives; «نلعب» is below.
  عب: ["ألعاب", "عيال", "عائله"],
  /**
   * The national dish, and the four ways it gets written.
   *
   * The catalogue spells it «مچبوس», which is the Kuwaiti spelling and the
   * right one on the page. «مجبوس» and «مكبوس» used to reach it anyway — by
   * accident, through the edit-distance fallback, one letter apart. Folding چ
   * to تش for the index (see lib/arabic) makes it «متشبوس», two edits away,
   * and both spellings started finding nothing. Measured, and the reason these
   * are here rather than left to the fuzzy matcher: a fallback that happened to
   * work is not the same as knowing the word.
   *
   * «كبسة» is the Saudi name for the same plate, which the fuzzy matcher was
   * never going to reach from any spelling.
   */
  مجبوس: ["مچبوس", "اكل", "كويتي"],
  مكبوس: ["مچبوس", "اكل", "كويتي"],
  كبسه: ["مچبوس", "اكل", "كويتي"],
  // «أبي مندي» found شارع تونس at base and nothing after the vocabulary pass
  // (review of 9 December): a rice dish, asked for the way كبسة is.
  مندي: ["مچبوس", "اكل"],
  حلويات: ["حلا"],

  /* ── More of the Kuwaiti a person actually says ──────────────────────────
   *
   * Forty-five everyday Kuwaiti words were run through the index. Thirty
   * answered; these are the ones that came back with nothing while the
   * CONCEPT was sitting in the catalogue under a different word. Same rule as
   * the block below: every value here was grepped out of places.ts first, and
   * a word whose concept is genuinely absent is left empty rather than
   * pointed at something nearby.
   *
   * «زعفران» is the example of that. It is the obvious partner to «هيل» and
   * it is not in places.ts at all, so it gets no entry — an entry would move
   * the empty result rather than answer it. */

  // «ريوق» is the Kuwaiti word for breakfast and «فطور» is what the catalogue
  // says. Two words, one meal, and the Kuwaiti one found nothing.
  ريوق: ["فطور", "مطاعم"],
  نتريق: ["فطور", "مطاعم"],
  أتريق: ["فطور", "مطاعم"],

  // The same چ problem as «مچبوس», in the other direction: «شاليه» reaches
  // two places, and «چالت» — the spelling a Kuwaiti writes — reached none,
  // because چ folds to تش for the index and «تشالت» is nowhere near it.
  // Kept to «شاليه» alone: adding «بحر» as well pulled the answer to whatever
  // beach scored highest and buried الخيران and مدينة صباح الأحمد, which are
  // the two places that actually have chalets. Measured, then narrowed.
  چالت: ["شاليه"],
  چالية: ["شاليه"],

  // The catalogue tags «عزايم»; people say «عزيمة». A plural/singular miss,
  // invisible until somebody types the singular.
  عزيمة: ["عزايم", "مطاعم", "عوائل"],

  // A غبقة is the late Ramadan sitting after taraweeh. No venue is tagged for
  // it — what the asker wants is somewhere open late, which the catalogue
  // does carry as «سهرة».
  غبقة: ["سهرة", "مطاعم"],

  // «نلعب» is what a parent says; «ألعاب» is what the catalogue says.
  نلعب: ["ألعاب", "عيال", "عائله"],
  يلعبون: ["ألعاب", "عيال", "عائله"],

  // «هيل» IS in the catalogue — inside the highlight «قهوة عربية وهيل», where
  // it is glued to the leading و and so is unreachable by prefix. Stripping a
  // leading و in the tokeniser would be the general fix and is not safe:
  // «وايد» would become «ايد». So the word is mapped instead.
  هيل: ["قهوه", "كرك"],

  /**
   * A judgement call, written down because it is the kind the rule above
   * would otherwise forbid.
   *
   * «كشتة» is winter camping in the desert. There is no campsite in the
   * catalogue — but «صحراء» is there (مزارع الوفرة), and the desert is
   * genuinely the thing being asked about. This is not «merely nearby» in the
   * way that answering «صيدلية» with a mall would be; it is the same place,
   * under the word the catalogue happens to use. If a campsite is ever added,
   * this should point at it instead.
   *
   * «تخييم» and the words around it are the same ask in another register,
   * and without an entry they were TYPOS to the engine: «تخييم» fuzzed onto
   * a mall's prose and answered with the mall (8 October, read off the live
   * build). A word the table knows gets its meaning and no guess. The same
   * two values as «كشتة», not «كشتة» itself: a value has to reach a term in
   * the index (audit:search), and no document says «كشتة».
   */
  كشتة: ["صحراء", "طبيعه"],
  تخييم: ["صحراء", "طبيعه"],
  مخيم: ["صحراء", "طبيعه"],
  خيمه: ["صحراء", "طبيعه"],
  كمب: ["صحراء", "طبيعه"],
  camping: ["صحراء", "طبيعه"],
  camp: ["صحراء", "طبيعه"],

  /* ── Broken plurals ──────────────────────────────────────────────────────
   *
   * Arabic does not form most plurals by adding a suffix, so no amount of
   * stemming gets from «أسواق» to «سوق» — they share three letters in a
   * different order. The tokeniser strips a leading «ال» and stops there,
   * which is correct and not nearly enough.
   *
   * Measured across fifteen singular/plural pairs; these six were the ones
   * where the two forms answered materially differently, and the plural was
   * always the loser. «سوق» found fourteen places and «أسواق» found one. The
   * pairs that already agreed — مطعم/مطاعم, مركز/مراكز, مجمع/مجمعات — are
   * left alone rather than pinned for the sake of symmetry.
   *
   * One direction only. The singular already reaches everything, so mapping
   * it onto the plural would add nothing and dilute it. */
  أسواق: ["سوق"],
  مولات: ["مول"],
  متاحف: ["متحف"],
  جزر: ["جزيره"],
  بيوت: ["بيت"],
  شوارع: ["شارع"],

  /* ── The words people search with that the catalogue does not use ────────
   *
   * `npm run audit:search` tries 35 everyday queries. Twelve came back empty,
   * and the useful question was not "why is the search failing" — it is not —
   * but "is the CONCEPT in the catalogue at all". For half of them it is:
   * every place is described in the vocabulary of a listing («موعد», «ربع»,
   * «ماركات») while people type the vocabulary of an intention («رومانسي»,
   * «شباب», «ملابس»). Same idea, different register, no overlap.
   *
   * Each entry below maps to a word that is VERIFIABLY somewhere in
   * places.ts — checked, not assumed. Mapping a query to a tag no place
   * carries would move the empty result rather than fix it, and mapping it to
   * a tag that is merely nearby would make the search confidently wrong,
   * which is worse than empty.
   *
   * The other six — جيم، صيدلية، مستشفى، بنك، سوشي، صحراء — are still empty
   * and should stay that way. There is no gym, pharmacy or sushi in the
   * catalogue, and no synonym invents one. */

  // «وين أطلع رومانسي» — the tag for this is «موعد», which two places carry.
  رومانسي: ["موعد", "هدوء"],
  رومنسي: ["موعد", "هدوء"],
  موعد: ["هدوء"],
  // «ربع» is what a Kuwaiti calls the friend group; «شباب» is how the same
  // outing gets described to anyone else.
  شباب: ["ربع", "سهرة"],
  اصحاب: ["ربع", "سهرة"],
  ربيع: ["ربع"],
  // Shopping, by what you are shopping FOR rather than where.
  ملابس: ["ماركات", "تسوق", "مول"],
  هدوم: ["ماركات", "تسوق", "مول"],
  ماركات: ["تسوق", "مول"],
  // «وين أشتري تمر» — buying is the shopping the guide has, so the verb is a
  // topic and not filler: «ما عندي «أشتري» بالضبط» was said in front of the
  // right souq, twenty times in 4,793 measured turns (2 December).
  أشتري: ["تسوق"],
  // سوق الجمعة really is where secondhand books are sold, and «عتيق» is the
  // tag it already carries for exactly that stall row.
  كتب: ["عتيق", "مساومة"],
  // Both spellings of the family word people actually type.
  عائلي: ["عوائل", "عائله"],
  عايلي: ["عوائل", "عائله"],
  // Summer in Kuwait is a search term. «مكيّف» is the tag that answers it.
  مكيف: ["مكيّف", "داخلي"],
  حر: ["مكيّف", "داخلي"],
  بارد: ["مكيّف", "داخلي"],
  // Walking, which the catalogue tags as «ممشى» and «مشي داخلي». The second
  // tag is not a value here: values go through tokenize() now, which would
  // make it «مشي» + «داخلي» and tilt every walk indoors — measured, the
  // Avenues came second for «مشي». «مشي» reaches the tag by itself anyway.
  مشي: ["ممشى", "حدائق"],
  رياضه: ["ممشى"],
  /**
   * Shisha, under every name it is asked for.
   *
   * One thing with five words: «شيشة» is what most people type, «نرجيلة» and
   * «أرجيلة» are what the Levant says and half of Hawally with it, «معسل» is
   * the tobacco and stands in for the whole, and «حقة» is the Gulf word older
   * customers use. A place tagged under one of them and searched under
   * another is not found, and «ما فيه نتائج» reads as «there is nowhere»
   * rather than «you used the other word».
   */
  نرجيله: ["شيشة"],
  ارجيله: ["شيشة"],
  معسل: ["شيشة"],
  حقه: ["شيشة"],
  شيشه: ["شيشة"],
  // A Latin keyboard is a supported way in — the index already carries every
  // place's English name — and these have no Arabic stem to fold to, so each
  // spelling needs its own entry.
  shisha: ["شيشة"],
  sheesha: ["شيشة"],
  hookah: ["شيشة"],
  narghile: ["شيشة"],

  /* ── English that the catalogue never says ───────────────────────────────
   *
   * A Latin keyboard is a supported way in, and the index carries every
   * place's English name — which covers «restaurant», «museum», «mall»,
   * «beach» by accident, because those words are IN the names. The words that
   * are not anybody's name return nothing at all, and they are the ordinary
   * ones: a parent types «kids», not «Sheikh Abdullah Al Salem Cultural
   * Centre».
   *
   * Each was checked against the catalogue before being written down — the
   * Arabic on the right is a term that actually appears there, and a synonym
   * pointing at nothing is worse than no synonym, because it looks handled.
   * «cheap» is here and «budget» is not, for that reason: «رخيص» is in the
   * data and no word for a price bracket is. */
  kids: ["عيال", "عوائل"],
  kid: ["عيال", "عوائل"],
  children: ["عيال", "عوائل"],
  seafood: ["سمك", "بحري"],
  cheap: ["رخيص"],
  food: ["مطاعم", "اكل"],
  // Arabizi — Arabic typed on a Latin keyboard, digits for the letters it
  // lacks (٣ ع, ٧ ح, ٩ ص/ق). «kahwa», «ba7ar», «mat3am» each found nothing
  // (8 October); the words they spell are all in the catalogue.
  kahwa: ["قهوه"],
  gahwa: ["قهوه"],
  qahwa: ["قهوه"],
  "9ahwa": ["قهوه"],
  ba7ar: ["بحر", "شاطئ", "شواطئ", "ساحل"],
  ba7r: ["بحر", "شاطئ", "شواطئ", "ساحل"],
  bahar: ["بحر", "شاطئ", "شواطئ", "ساحل"],
  bahr: ["بحر", "شاطئ", "شواطئ", "ساحل"],
  mat3am: ["مطعم", "مطاعم"],
  mata3em: ["مطاعم"],
  // 2 December, off measured turns: the Arabizi and the English that were
  // strangers. «hungry» had «am» beside it prefix-matching «amricani»;
  // «aquarium» and «bridge» name a place whose English name says neither.
  "3yal": ["عيال"],
  samak: ["سمك"],
  karak: ["كرك"],
  hungry: ["مطاعم", "اكل"],
  eat: ["مطاعم", "اكل"],
  aquarium: ["أسماك"],
  bridge: ["جسر"],

  /* ── More words checked against the catalogue, not against a guess ───────
   *
   * A batch of everyday Kuwaiti and Arabizi terms was run through the built
   * index the same way `audit:search`'s coverage check is — each of these
   * came back empty while the underlying word was sitting in places.ts,
   * verbatim, under something else. Two candidates from the same batch —
   * «تخفيضات» (there is no discount data anywhere) and «فطاير» (savoury
   * pastries; «فطور» covers breakfast generally but no place is written up
   * for فطاير specifically) — are left out for the same reason «زعفران» is
   * above: the obvious partner is not the same as a word actually there. */

  // «فيو» is how the phrase gets typed on a phone; «إطلالة» is the tag every
  // scenic place already carries (برج التحرير, مطلّ الخليج, …).
  فيو: ["إطلالة"],

  // «شلة» is at least as common as «ربع» for a friend group and reached
  // nothing — «ربع» is the tag (فيلكا, دار السدو الفني, …).
  شلة: ["ربع"],

  // «أثري» is the adjective form of «آثار», which is already a synonym key
  // above (see «اثار») — but a query normalises to «أثري», not «اثار», so
  // the adjective needs its own entry to the same targets.
  أثري: ["ثقافه", "تاريخ", "تراث"],

  // «ونسة»/«ونيت» — hanging out, the word itself, not a description of an
  // activity. «قعدة» is literally in the catalogue's own prose («قعدة على
  // الماء» — مارينا كريسنت; «تقعد» — المباركية, شارع الخليج).
  ونسة: ["قعدة"],
  ونيت: ["قعدة"],

  // «ببلاش» is the Kuwaiti word for free. It pointed at «مجاني», which
  // reaches «مجانية» by prefix and never «مجاناً» — the tag three places
  // carry — so «ببلاش» found one place where «بلاش» found three (2 December).
  ببلاش: ["مجاناً", "مجانية"],

  // «انستقرام» alone found nothing; only paired with «تصوير» did, because
  // «تصوير» is the tag doing the work. Instagram-worthy and photogenic are
  // the same question here, so the bare word reaches it too now.
  انستقرام: ["تصوير"],

  /* ── What 225 typed questions found missing — 1 October ──────────────────
   *
   * A battery of questions written the way people actually type to سالم —
   * slang, chat spelling, English, who they are going with, what time — was
   * run through this engine and 134 of 225 passed. The largest single cause
   * was no entry at all: a word with an obvious meaning whose tag is in the
   * catalogue under another word. Every value below was checked against the
   * built index's postings before it was written, the rule of the blocks
   * above.
   *
   * Three candidates were measured and left out, which is the useful part:
   *  - «زوجتي/زوجي/مرتي» → «موعد، هدوء». «مع زوجتي والعيال» is the common
   *    sentence, and the spouse word diluted its kids half: the zoo and the
   *    cultural centre gave way to a street. «خطيبتي/خطيبي» stay — an engaged
   *    couple's outing is the date the tag describes.
   *  - «اطلع» → «مكان، طلعه». «مكان» is in nearly every description, so the
   *    entry reordered «وين أطلع» around a fairground and fixed nothing.
   *  - «حار». Its one posting is مدينة صباح الأحمد البحرية's own WARNING,
   *    «الصيف حار جداً», so the typed word pulls up the one outdoor place
   *    that says not to come in summer. A synonym cannot fix that, because
   *    the typed word is still searched beside it; REWRITE below replaces it.
   *
   * Read twice: «date» is also the fruit (so «dates» is left unmapped),
   * «يونس» is also a man's name, and «حال» means cheap only in «على قد
   * الحال» — which is how it is nearly always said. */

  // The evening, by the words for it. «سهرة» is the catalogue's tag.
  اسهر: ["سهرة"],
  نسهر: ["سهرة"],
  سهر: ["سهرة"],
  ليله: ["سهرة", "بالليل"],
  ليل: ["سهرة", "بالليل"],
  عصريه: ["عصر"],
  فجر: ["صبح"],
  ويكند: ["نهايه", "اسبوع"],

  // Price, the way it is said rather than written.
  ارخص: ["رخيص"],
  حال: ["رخيص", "اقتصادي"],
  // «ببلاش» above points at «مجاني», which reaches «مجانية» by prefix and
  // never «مجاناً» — the word three places use. These name both.
  بلاش: ["مجاناً", "مجانية"],

  // Who is coming. Kuwaiti has five words for the children and the
  // catalogue has one tag, «عيال»; «يهال» is «جهال» as it is said here.
  اهل: ["عوائل", "عائله"],
  اهلي: ["عوائل", "عائله"],
  يهال: ["عيال"],
  ياهل: ["عيال"],
  جهال: ["عيال"],
  بزارين: ["عيال"],
  صغار: ["عيال"],
  خطيبتي: ["موعد", "هدوء"],
  خطيبي: ["موعد", "هدوء"],
  بنات: ["ربع"],
  // «مع ربعي», «وين أروح مع خوياي» — the friend group with «my» on it, which
  // the bare words above never reached (8 October: «ما لقيت شي»).
  ربعي: ["ربع", "سهرة"],
  ربعنا: ["ربع", "سهرة"],
  اصحابي: ["ربع", "سهرة"],
  خوياي: ["ربع"],
  اخوياي: ["ربع"],
  بروحي: ["هدوء"],
  لحالي: ["هدوء"],
  // «يونّس» — it's fun.
  يونس: ["ألعاب", "ترفيهية"],
  ونيس: ["ألعاب", "ترفيهية"],
  وناسه: ["ألعاب", "ترفيهية"],

  /* 3 October, from a review of what she actually answered. Each of these
   * had nothing to land on and fell to the fuzzy pass, which found a real
   * word one letter away and answered that instead: «ملاهي» → «مقاهي» (a tea
   * house for «amusement park»), «مكان هادي» → a modern-art museum on the
   * word «هادي» in its prose, «سائح أول مرة» → the Amricani centre on
   * «بالكويت». */
  هادي: ["هدوء"],
  هاديه: ["هدوء"],
  هادئ: ["هدوء"],
  رايق: ["هدوء"],
  ملاهي: ["ترفيهية", "ألعاب"],
  سائح: ["سياحة", "معلم"],
  سياح: ["سياحة", "معلم"],
  سواح: ["سياحة", "معلم"],
  تمشيه: ["ممشى", "مشي"],
  اتمشى: ["ممشى", "مشي"],
  نتمشى: ["ممشى", "مشي"],

  // Food by the dish. «عشا»/«غدا» are the Kuwaiti spellings of the meals
  // the hamza forms above already reach — «عشاء» keeps its ء through
  // normalise(), so the two never met.
  عشا: ["مطاعم", "مطعم"],
  غدا: ["مطاعم", "مطعم"],
  ايسكريم: ["ايس", "كريم"],
  كباب: ["مشاوي"],
  مشوي: ["مشاوي"],
  مشويات: ["مشاوي"],
  هامور: ["سمك"],
  روبيان: ["سمك"],

  // «البر» is the desert, to a Kuwaiti; «صحراء» is the catalogue's word.
  بر: ["صحراء", "طبيعه"],

  // What speech-to-text writes for two English words in a Kuwaiti sentence:
  // «بيتش» found three houses called بيت, and «ثري سكستي» found nothing.
  بيتش: ["شاطئ", "شواطئ", "بحر"],
  سكستي: ["٣٦٠"],

  /* ── 2 December: the verb, the singular or the loanword of a tag ─────────
   *
   * The index does not stem, so a word whose THING is in the guide had
   * nothing to land on: 40 of 4,793 measured turns fell to one literal
   * posting in prose («اسبح», on a single beach), to the fuzzy pass, or to
   * «ما لقيت شي». Every value below is a term the index holds; a verb is
   * keyed once, as «I» (weOf). «سي» is «sea» in Arabic letters — «سي فود»,
   * «سي فيو» — and a two-letter word with a meaning gets no prefix guess.
   *
   * Left out, each measured: «مسبح» (it has its own posting, and an entry
   * put a beach above أكوا بارك for «أسبح بمسبح» — as «شواطئ» behind «أسبح»
   * did, so the verb is the tag «سباحة» and nothing wider) and «حلو» for
   * «حلا» («مطعم حلو» is a nice restaurant, not a dessert). «فود» is food,
   * not fish: it is also the second word of «فاست فود». */
  أسبح: ["سباحة"],
  أكشت: ["صحراء", "طبيعه"],
  أصور: ["تصوير"],
  أتسحر: ["سهرة", "مطاعم"],
  سحور: ["سهرة", "مطاعم"],
  قماش: ["أقمشة"],
  دلة: ["دلال"],
  مجاني: ["مجاناً", "مجانية"],
  قهاوي: ["قهوه", "مقاهي"],
  تاورز: ["ابراج"],
  اكواريوم: ["أسماك"],
  مأكولات: ["مطاعم", "اكل"],
  فود: ["مطاعم", "اكل"],
  سي: ["بحري", "سمك"],
  ضيوف: ["سياحة", "معلم"],
  أجانب: ["سياحة", "معلم"],

  // English, beyond the block above. «café» folds to «cafe» in normalise().
  cafe: ["قهوه", "كافيهات"],
  restaurant: ["مطاعم", "مطعم"],
  family: ["عوائل", "عائله"],
  breakfast: ["فطور"],
  dinner: ["عشا", "مطاعم"],
  lunch: ["غدا", "مطاعم"],
  desert: ["صحراء"],
  cinema: ["سينما"],
  movies: ["سينما"],
  sunset: ["غروب"],
  romantic: ["موعد", "هدوء"],
  date: ["موعد"],
  ice: ["ايس"],
  cream: ["كريم"],
  icecream: ["ايس", "كريم"],
  summer: ["صيف", "مكيّف"],
  conditioned: ["مكيّف"],
  tonight: ["سهرة", "بالليل"],
  night: ["سهرة", "بالليل"],
  pizza: ["بيتزا"],
  burger: ["برجر"],
  shawarma: ["شاورما"],
  quiet: ["هدوء"],
  free: ["مجاناً", "مجانية"],
};

/**
 * The synonym table, keyed the way lookups actually arrive.
 *
 * Query tokens are normalised before they get here — ى folds to ي, ة to ه —
 * so a key written «مقهى» could never be found, and that entry sat dead in the
 * table. Normalising the keys once at load closes the whole class rather than
 * the one instance, and merges any entries that collide once folded.
 *
 * The VALUES go through tokenize(), the same path a typed word takes, and
 * for the same reason one level down. A value was only normalised, which
 * kept its «ال»: «ألعاب» became «العاب», a term with no postings, while the
 * index holds «عاب» — so every entry pointing at the games was dead, and
 * looked handled. A two-word value could never equal one token either.
 */
const SYNONYM_LOOKUP: Map<string, string[]> = (() => {
  const m = new Map<string, string[]>();
  for (const [key, values] of Object.entries(SYNONYMS)) {
    const k = normalise(key);
    m.set(k, [...new Set([...(m.get(k) ?? []), ...values.flatMap((v) => tokenize(v))])]);
  }
  return m;
})();

/** A typed token plus its synonyms, kept grouped under the token they came
 * from so scoring can tell which *query word* a match satisfies. */
export function variantsOf(token: string): string[] {
  return [...new Set([token, ...synonymsOf(token)])];
}

/**
 * The synonyms of a token as typed, or — when it has none — of the word under
 * its clitic. «للبنات» has no entry and «بنات» does; looked up only as typed,
 * the glued form never reached it, fell to the fuzzy pass, and «مكان للبنات»
 * answered with مزارع الوفرة on «للناس».
 */
function synonymsOf(token: string): string[] {
  return (
    SYNONYM_LOOKUP.get(token) ??
    SYNONYM_LOOKUP.get(weOf(token)) ??
    declitic(token).flatMap((t) => SYNONYM_LOOKUP.get(t) ?? [])
  );
}

/**
 * «نشوف» is «أشوف» said by two people. The tables hold a verb once, in the
 * «I» form a token folds to («اشوف»), and the «we» form is read off it here —
 * the first tables listed both by hand («أروح، نروح», «أتغدى، نتغدى») and
 * every verb added since was missing one of the two (2 December: «نبغى
 * نتعشى» said «ما عندي «نبغى» بالضبط»). Only a lookup: a «ن» word that is no
 * verb of the tables' («نباتي», «نخيل») gives a key nothing holds.
 */
function weOf(token: string): string {
  return token[0] === "ن" ? "ا" + token.slice(1) : token;
}

/**
 * Arabic glues short function words onto the next word: و (and), ب (in/with),
 * ل (for), ك (like), ف (so), and those again in front of ال — بال، وال، لل…
 * «بالسالمية» is one token to a tokeniser but "in Salmiya" to a reader, and
 * before this it matched nothing at all.
 *
 * Returns progressively shorter readings, longest prefix first. Only consulted
 * when the token itself is not in the index, so a real word that merely starts
 * with one of these letters — بحر, ليلة, كرك — is never mangled.
 *
 * «عال» is «على ال» as it is said and typed («مطعم عالبحر»), and «هال» is
 * «this» («بهالحر»). Neither was here, so «عالبحر» was a stranger the answer
 * owned up to, and «وين أروح بهالحر؟» found nothing in August (2 December).
 * A one-letter remainder is refused below, so «عالم» stays a word.
 */
export function declitic(token: string): string[] {
  const out: string[] = [];
  const add = (t: string) => {
    if (t.length > 1 && !out.includes(t) && t !== token) out.push(t);
  };
  for (const p of ["بهال", "عهال", "بال", "وال", "فال", "كال", "لل", "عال", "هال"]) {
    if (token.startsWith(p) && token.length > p.length + 1) add(token.slice(p.length));
  }
  for (const p of ["و", "ب", "ل", "ك", "ف"]) {
    if (token.startsWith(p) && token.length > 3) {
      const rest = token.slice(1);
      add(rest);
      if (rest.startsWith("ال") && rest.length > 3) add(rest.slice(2));
    }
  }
  return out;
}

/** Bounded Levenshtein — returns maxDist+1 as soon as it is exceeded. */
function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
      cur.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

/* ------------------------------------------------------------------ */
/* Index                                                               */
/* ------------------------------------------------------------------ */

/** Field weights: a name hit should beat a description hit. */
const FIELD_WEIGHT = { title: 4, subtitle: 2, keywords: 3, body: 1 } as const;

interface Posting {
  docIndex: number;
  weighted: number;
}

export interface SearchIndex {
  docs: SearchDoc[];
  postings: Map<string, Posting[]>;
  docLen: number[];
  avgLen: number;
  terms: string[];
  /**
   * The tokens that name an area, e.g. «السالمية», «حولي», «الزهراء».
   *
   * Held apart from the rest of the vocabulary because a place name is the
   * one kind of word where "nearly right" is not a typo — it is a different
   * place, twenty kilometres away. Two things depend on knowing which terms
   * these are: fuzzy matching refuses to reach them, and a result that
   * matched nothing but the area is not allowed to outrank one that matched
   * what was actually being looked for. See `candidates` and `search`.
   */
  areaTerms: Set<string>;
  /**
   * Tokens that name a category, mapped to it: «قهوه» → coffee.
   *
   * Lets the scorer tell "this place IS a coffee place" from "this place's
   * description happens to contain the word". Without it a beach whose blurb
   * mentions a café outranked every actual café, because the typed word beat
   * the synonym that resolved to the category.
   */
  categoryTerms: Map<string, CategoryId>;
}

/**
 * Price and rating live as numbers, so "رخيص" or "أحسن تقييم" — both ordinary
 * ways to ask — used to return nothing at all. These turn them into the words
 * people actually type.
 */
/**
 * The words people reach for when the weather is the real question.
 *
 * Derived from `setting` rather than written per place, so a place can never
 * be tagged "مكيّف" while being an open-air zoo. This is what makes «طلعة
 * بالصيف» stop returning the hottest places on the list: indoor places carry
 * the summer words, outdoor ones carry the winter words, and the ranking
 * follows without any special-casing in the scorer.
 */
const SETTING_WORDS: Record<"indoor" | "outdoor" | "mixed", string[]> = {
  indoor: ["مكيّف", "مكيف", "داخلي", "صيف", "بارد", "برد", "حر", "مغلق"],
  outdoor: ["برا", "خارجي", "شتاء", "هوا", "طبيعة", "مكشوف"],
  // Deliberately thinner than either pure set. A mall with a waterfront is a
  // fair answer to both "صيف" and "برا", but it should not outrank a park for
  // "برا بالشتاء" merely by claiming every word on both sides.
  mixed: ["مكيّف", "برا"],
};

/**
 * One word, and the synonym table carries the other nine.
 *
 * This started as eleven — every Arabic spelling and every Latin one — and
 * that broke something a long way from shisha: a search for «مارينا كريسنت»
 * started returning شاطئ المارينا first, because the beach's highlights
 * mention «ممشى المارينا كريسنت» and the crescent's own keyword field had
 * just been diluted by ten extra terms. The scorer normalises by field
 * length, so every keyword added to a place makes each of its existing
 * keywords count for less. Eleven words about shisha cost a place its own
 * name — and شوق reads the top hit aloud, so second place is the wrong
 * answer, not a near miss.
 *
 * Two fixes, and both were needed — trimming to one word alone was not
 * enough, because on this pair even a single extra keyword tipped it.
 *
 * The first is that the query side was already doing the spelling work:
 * tokens are normalised (ة folds to ه) and then run through SYNONYMS, so
 * «نرجيلة», «معسل», «hookah» and the rest all arrive as «شيشة» before the
 * lookup. The document needs the one canonical term they arrive as.
 *
 * The second is where that term goes. It rides in `body` with the price and
 * rating words, for the reason written there: body lets a place be FOUND by
 * a word without letting that word outrank a name match. That is exactly the
 * trade shisha wants — «وين فيه شيشة» must return all three, and «مارينا
 * كريسنت» must still return مارينا كريسنت.
 */
const SHISHA_WORDS = ["شيشة"];

const PRICE_WORDS: Record<number, string> = {
  1: "رخيص اقتصادي بسيط",
  2: "متوسط معقول",
  3: "غالي راقي فخم",
};

function ratingWords(rating: number | undefined): string {
  // An unrated place gets no rating words at all. Defaulting it to "جيد"
  // would let a place we know nothing about answer «تقييم جيد» — inventing a
  // judgement and ranking on it.
  if (rating === undefined) return "";
  if (rating >= 4.7) return "الأعلى تقييماً ممتاز أحسن أفضل تقييم";
  if (rating >= 4.4) return "تقييم عالي حلو زين";
  return "تقييم جيد";
}

export function buildDocs(list: Place[] = snapshot): SearchDoc[] {
  const byCategory = new Map<CategoryId, number>();
  const areas = new Map<string, { ar: string; en: string; n: number }>();

  const docs: SearchDoc[] = list.map((p) => {
    byCategory.set(p.category, (byCategory.get(p.category) ?? 0) + 1);
    const a = areas.get(p.areaAr) ?? { ar: p.areaAr, en: p.area, n: 0 };
    a.n += 1;
    areas.set(p.areaAr, a);
    const cat = categories.find((c) => c.id === p.category);
    return {
      id: `place:${p.slug}`,
      kind: "place",
      title: p.nameAr,
      subtitle: `${cat?.ar ?? ""}، ${p.areaAr}`,
      url: `/places/${p.slug}/`,
      category: p.category,
      area: p.areaAr,
      keywords: [
        p.name,
        p.area,
        cat?.ar ?? "",
        cat?.en ?? "",
        ...p.highlightsAr,
        ...p.tagsAr,
        ...SETTING_WORDS[p.setting],
      ],
      // Price and rating sit in the body rather than keywords: they should
      // let a place be *found* by "رخيص", not outrank a name match for it.
      body: `${p.taglineAr} ${p.descriptionAr} ${p.bestTimeAr} ${p.seasonAr} ${
        PRICE_WORDS[p.priceLevel] ?? ""
      } ${ratingWords(p.rating)}${p.shisha ? ` ${SHISHA_WORDS.join(" ")}` : ""}`,
    };
  });

  for (const c of categories) {
    docs.push({
      id: `category:${c.id}`,
      kind: "category",
      title: c.ar,
      subtitle: `تصنيف، ${countAr(byCategory.get(c.id) ?? 0, PLACES_COUNT)}`,
      url: `/explore/?category=${c.id}`,
      category: c.id,
      keywords: [c.en, c.blurbAr],
      body: c.blurbAr,
    });
  }

  for (const [ar, a] of areas) {
    docs.push({
      id: `area:${ar}`,
      kind: "area",
      title: ar,
      subtitle: `منطقة، ${countAr(a.n, PLACES_COUNT)}`,
      url: `/explore/?q=${encodeURIComponent(ar)}`,
      keywords: [a.en, "منطقة", "area"],
      body: `${ar} ${a.en}`,
    });
  }

  docs.push(
    {
      id: "page:explore",
      kind: "page",
      title: "استكشف الكويت",
      subtitle: "صفحة",
      url: "/explore/",
      keywords: ["explore", "كل الأماكن", "تصفح"],
      body: "استكشف كل الأماكن في الكويت مع البحث والتصنيفات",
    },
    {
      id: "page:about",
      kind: "page",
      title: "عن وين",
      subtitle: "صفحة",
      url: "/about/",
      keywords: ["about", "من نحن"],
      body: "ليش صار فيه وين وكيف يجاوب على سؤال الطلعة",
    },
    {
      id: "page:privacy",
      kind: "page",
      title: "الخصوصية والكوكيز",
      subtitle: "صفحة",
      url: "/privacy/",
      keywords: ["privacy", "cookies", "كوكيز", "بيانات"],
      body: "وين ما يستخدم كوكيز ولا يجمع بيانات",
    }
  );

  return docs;
}

export function buildIndex(list: Place[] = snapshot): SearchIndex {
  const docs = buildDocs(list);
  const postings = new Map<string, Posting[]>();
  const docLen: number[] = [];

  docs.forEach((doc, i) => {
    const counts = new Map<string, number>();
    let len = 0;
    const add = (text: string, weight: number) => {
      for (const t of tokenize(text)) {
        counts.set(t, (counts.get(t) ?? 0) + weight);
        len += weight;
      }
    };
    add(doc.title, FIELD_WEIGHT.title);
    add(doc.subtitle, FIELD_WEIGHT.subtitle);
    add(doc.keywords.join(" "), FIELD_WEIGHT.keywords);
    add(doc.body, FIELD_WEIGHT.body);

    docLen.push(len || 1);
    for (const [term, weighted] of counts) {
      const list_ = postings.get(term) ?? [];
      list_.push({ docIndex: i, weighted });
      postings.set(term, list_);
    }
  });

  const avgLen = docLen.reduce((a, b) => a + b, 0) / (docLen.length || 1);
  // Taken from the area docs' own titles rather than a hand-written list, so
  // adding a place in a new area protects that area's name automatically.
  const areaTerms = new Set<string>();
  for (const doc of docs) {
    if (doc.kind === "area") for (const t of tokenize(doc.title)) areaTerms.add(t);
  }
  const categoryTerms = new Map<string, CategoryId>();
  for (const c of categories) {
    for (const t of [...tokenize(c.ar), ...tokenize(c.en)]) categoryTerms.set(t, c.id);
  }
  return {
    docs,
    postings,
    docLen,
    avgLen,
    terms: [...postings.keys()],
    areaTerms,
    categoryTerms,
  };
}

/* ------------------------------------------------------------------ */
/* Query                                                               */
/* ------------------------------------------------------------------ */

const K1 = 1.2;
const B = 0.75;

/** Resolve one query token to index terms: exact, then prefix, then fuzzy. */
/**
 * Real places in Kuwait that this catalogue has nothing in — yet.
 *
 * These are named, not inferred, because the failure they cause cannot be
 * detected from the string. «الجهراء» is a governorate of half a million
 * people; one edit away sits «الزهراء», which is also real and about twenty
 * kilometres from it. So «أماكن في الجهراء» answered with a mall in the wrong
 * town, and said nothing about having substituted anything — the same class
 * of fault as the pharmacy that used to return الصالحية, and worse, because
 * the visitor is standing in the place they just named.
 *
 * Banning fuzzy matching on every area name would fix it and cost too much:
 * it also lost «اليران» → «الخيران», an ordinary typo the engine should
 * absolutely still catch. The distinction is not spelling, it is knowledge —
 * whether a near-miss is a slip of the thumb or a different town — and only a
 * list can carry that. A token here matches nothing at all: no exact, no
 * prefix, no fuzzy. Empty is the honest answer, and it is the one that lets
 * the caller hear «ما عندي شي بالجهراء» instead of being sent somewhere else.
 *
 * Delete an entry the moment a place there is added to the catalogue; the
 * audit checks that none of these is also a real area, so a stale entry
 * cannot silently hide new content.
 */
export const ELSEWHERE_IN_KUWAIT = new Set(
  [
    // governorates. «الجهرا» too: the final hamza is usually left off when
    // typed, and without it «مطعم بالجهرا» answered with restaurants in other
    // towns and nothing to say they were somewhere else.
    "الجهراء", "الجهرا", "الفروانية", "الأحمدي",
    // large residential areas people would reasonably name
    "خيطان", "سلوى", "بيان", "الرقة", "المنقف", "الفنطاس", "الفنيطيس",
    "الأندلس", "العارضية", "الرابية", "كيفان", "الشامية", "الروضة", "السرة",
    "الفيحاء", "اليرموك", "القرين", "العدان", "الصليبية",
    /* 2 December: the areas the list did not have were guessed like any
     * other unknown word — «الرميثية» was the zoo (two edits from «رمزية» in
     * its text), «بنيدر» a palace in بنيد القار, «بوبيان» was «روبيان».
     * Not «الشهداء», «هدية», «النزهة» or «كبد»: each is also an ordinary
     * word, and «حديقة الشهداء» stopped finding حديقة الشهيد when the first
     * was tried. «العاصمة» left this list for REWRITE: it is the City. */
    "الرميثية", "العديلية", "الدسمة", "الدعية", "بنيدر", "الخالدية", "قرطبة", "حطين", "المهبولة",
    "العبدلي", "الزور", "النويصيب", "الرقعي", "الفردوس", "اشبيلية", "غرناطة", "الصليبخات", "صبحان",
    "المطلاع", "المنصورية", "بوبيان",
  ]
    /* One word each, deliberately.
     *
     * The first draft listed «مبارك الكبير» and «صباح السالم» too and split
     * every entry into tokens, which put «كبير» and «سالم» on the list —
     * words that are the actual names of places in the catalogue. «المسجد
     * الكبير» and «شارع سالم المبارك» both stopped being findable, and the
     * ranking floor caught it. A multi-word area cannot be blocked a token at
     * a time without taking real words with it, so it is not attempted. */
    .filter((name) => tokenize(name).length === 1)
    .map((name) => tokenize(name)[0])
);

function candidates(term: string, index: SearchIndex): { term: string; boost: number }[] {
  /* A place we know we have nothing in resolves to nothing, rather than to
   * whatever it happens to be nearest to. See ELSEWHERE_IN_KUWAIT.
   *
   * Guarded on the term being absent from the corpus, which is the whole
   * point: if the word is real content somewhere — a place called الروضة, a
   * description mentioning بيان — then it is not a gap and must be searched
   * normally. The ban only bites where the alternative was a guess. */
  if (ELSEWHERE_IN_KUWAIT.has(term) && !index.postings.has(term)) return [];

  // The glued and unglued readings are both wanted, and taking the glued one
  // alone is not a shortcut — it is a bug. «بالشتاء» appears verbatim in two
  // places' season text, which put it in the index and so ended the search
  // there: every place that legitimately matched «شتاء» was dropped, and
  // «برا بالشتاء» returned two waterfront malls and no park at all. Whether a
  // prose field happens to spell a word glued must not decide what the query
  // means, so both readings are searched whenever both exist.
  const found: { term: string; boost: number }[] = [];
  if (index.postings.has(term)) found.push({ term, boost: 1 });
  for (const stripped of declitic(term)) {
    if (index.postings.has(stripped)) found.push({ term: stripped, boost: 0.95 });
  }
  if (found.length) return found;

  /* A word the synonym table knows is not a typo, and must not be read as
   * one. Measured 3 October: «اسهر» has «سهرة» and still fuzzed onto «اسهل»
   * and «اشهر»; «ملاهي», given its entry, still fuzzed onto «مقاهي» at the
   * full weight of a typed word, and beat its own meaning. Its synonyms are
   * searched beside it (variantsOf), so nothing is lost but the guess.
   *
   * Under three letters the prefix pass is a guess too: «بر» (the desert)
   * reached «برد», «برجر» and «برستيج» and answered with the Avenues, and
   * «حر» reached «حرف». A short word with a meaning of its own gets that
   * meaning and no prefixes. */
  const known = synonymsOf(term).length > 0;
  if (term.length < 3 && known) return [];

  const prefix = index.terms.filter((t) => t.startsWith(term));
  if (prefix.length) return prefix.slice(0, 12).map((t) => ({ term: t, boost: 0.82 }));

  // Below four letters a single edit reaches too much of the vocabulary —
  // «قق» would "correct" to any two-letter term — so short tokens get exact,
  // prefix and synonym matching only.
  if (term.length < 4 || known) return [];

  const max = term.length >= 6 ? 2 : 1;
  const fuzzy: { term: string; boost: number }[] = [];
  for (const t of index.terms) {
    // And not ONTO a short word either, for the reason above from the other
    // side: one letter dropped from «جديد» is «جيد», the rating word, and
    // «مكان جديد» answered with whichever places are rated «جيد».
    if (t.length < 4) continue;
    const d = editDistance(term, t, max);
    if (d <= max) fuzzy.push({ term: t, boost: d === 1 ? 0.62 : 0.42 });
  }
  return fuzzy.sort((a, b) => b.boost - a.boost).slice(0, 8);
}

/* ------------------------------------------------------------------ */
/* Reading a query                                                     */
/* ------------------------------------------------------------------ */

/* Every table here is written the way people type it and folded at load,
 * and `audit:search` checks each entry survives tokenize() as itself — STOP
 * above is what a list written in the wrong form looks like: two of its
 * entries have never matched anything. All of them are generated into the
 * app's search, so the two engines read a question the same way. */

/**
 * Words that say nothing about WHERE, dropped from the query alone.
 *
 * «وين», «ابي», «شي», «فيه»… are in nearly every question and in a good
 * share of the descriptions, so they matched everywhere: «جو» prefix-matched
 * «جولة» and brought the mosque and the mirror house into «الجو حار». Not
 * STOP, which also tokenises the index and would re-score every document.
 * When the filler is ALL there is, readQuery() says what is still searched.
 *
 * «أودي/نودي» (take someone) and «أطلع/نطلع» (go out) were not on the first
 * list, and dropping «وين» is what exposed them. «وين اودي اهلي» lost the
 * word that had carried it by luck, and «اودي» fuzzed onto «أهدى» and
 * answered with two malls; «وين أطلع» shrank to the one place whose prose
 * says «اطلع». As filler, a question made only of them reads as it always
 * did, and a question with a real word in it is about that word.
 */
export const FILLER = [
  "على", "إلى", "أبي", "أبغي", "أبا", "نبي", "ودي", "أودي", "نودي", "أطلع", "نطلع", "وين", "شي", "أكو", "ماكو", "حق",
  "فيه", "وايد", "جو", "ممكن", "عطني", "دلني", "شنو",
  // «أروح/نروح» and «حين» — «الحين» as tokenize() leaves it — and the words
  // for being bored. «وين أروح الحين» searched «اروح» and «حين», found
  // nothing, and she said «ما لقيت شي» to the commonest question there is.
  // As filler they are dropped beside a real word («زهقان أبي بحر» is «بحر»),
  // and a question made only of them is TOPICLESS — see isTopicless().
  "أروح", "نروح", "حين", "زهقان", "زهقانة", "طفشان", "طفشانة", "ملل", "مليت",
  "to", "do", "for", "and", "with", "at", "on", "is", "some", "where", "want",
  "things", "near", "me",
  // 2 December: «place» fuzzed onto «palace» and outranked «shisha»; «am»
  // prefix-matched «amricani»; «abi» and «wen» are «أبي» and «وين» typed on
  // a Latin keyboard. Not «it/is» for the chat (its WHERE reads them) nor
  // «kuwait», which emptied «abraj el kuwait».
  "am", "im", "an", "best", "good", "nice", "place", "places", "spot", "can", "any", "find", "what",
  "show", "need", "you", "my", "we", "abi", "wen", "wain", "ween",
  /* What is said around a question rather than in it (8 October, read off
   * سالم's answers while the agent was out of credits). «والله زهقان» was
   * not topicless — «والله» was a word to search — and answered with the
   * Friday market; «يلا وين نروح» found nothing at all; «لو» prefix-matched
   * «لوذان», so «أبي قهوة لو سمحت» brought بيت لوذان in with the cafés. And
   * «قريب مني»: the page does not know where anybody is, so «قريب» can only
   * match the one description that says it — dropped beside a real word, and
   * سالم answers a question made of nothing else by asking for the area. */
  "والله", "بالله", "يلا", "يالله", "لو", "سمحت", "بليز", "please", "قريب", "قريبة", "أقرب", "مني", "جنبي",
  /* «طلعة» is the outing itself, not where to go on it. With a synonym
   * entry («مكان», «زيارة») it was a word to search, and «طلعة مع العيال»
   * led with the fairground — the one place whose prose says «زيارة» beside
   * «عيال» — and not with a single kids' place (8 October). Beside a real
   * word it is dropped; alone it is a wish to go out, like «أروح». And
   * «مكان»: «وين أقرب مكان» is «قريب مني» with the place said, and «مكان
   * هادي» is «هادي» — the word is in nearly every description. */
  "طلعة", "طلعات", "مكان", "أماكن",
  /* 2 December, off 4,793 measured turns: the words that stand AROUND a
   * topic. Each was searched as one and then quoted back — «ما عندي «صوب»
   * بالضبط» for «صوب السالمية» — and the extra word cost an area question
   * its own places (search(): `asksForMore`), so «صوب السالمية» led with a
   * beach in المسيلة and «منطقة السالمية» with a mall in الفحيحيل. Where:
   * «عند، صوب، جهة، يم، منطقة». Asking: «وش، ايش، شو، فين، أين، ماذا، هل».
   * Wanting and going, in Kuwaiti, in the Levant's and Egypt's words, and in
   * the MSA a speech recogniser writes («بدي» prefix-matched «بديكور»,
   * «كويس» fuzzed onto «كويت»). A verb is here once, as «I»: see weOf().
   * None has a posting except «منطقة», which every area document carries as
   * a keyword — that is what made it outweigh the area's own name.
   * Not «بعد» (a when-word; to سالم it is also «more») nor «اللي/هذا» (his
   * pointing words), and «أشتري» is a topic the guide has: SYNONYMS. */
  "عند", "صوب", "جهة", "يم", "منطقة", "وش", "ايش", "شو", "فين", "أين", "ماذا", "هل", "بالضبط", "يقع", "يوجد",
  "أشوف", "أزور", "أسوي", "آخذ", "ودني", "ودنا", "خذني", "أنا", "احنا", "يعني", "شسمه",
  "عايز", "عاوز", "بدي", "ابغا", "أريد", "أرغب", "أبحث", "يمكنني", "كويس", "مكانا",
  // Not knowing where to go, said in front of a wish to go out: «مادري وين
  // أروح», «محتار», «زهقانين وين نروح», «أبي أغير جو», «وش تنصحني». «ما
  // أدري» is two tokens, and queryTokens() takes the «ما» off it. «تنصحني»
  // is filler and no wish by itself: to سالم «تنصحني فيه؟» is about the
  // place on screen, and as a wish it replaced his list with the hour's pick.
  "مادري", "أدري", "أعرف", "محتار", "زهقانين", "أغير", "تنصح", "تنصحني", "تنصحيني",
  // «وين ألقى…», «وين ألاقي…» — «where do I find». tokenize() takes the
  // verb's «أل» for the article, so these are what is left of the two.
  "قي", "اقي",
  // The half of a loanword that only means something beside the other:
  // «كوفي شوب», «ثري سكستي». Each was quoted back as missing.
  "شوب", "ثري",
  // A question ABOUT a place is the place: «متى يفتح الأفنيوز» said «ما
  // عندي «متى»…» and «كم» prefix-matched «كم» in the causeway's length. Not
  // «حجز», «مواقف», «مفتوح», «دوام», «وقت»: each has postings.
  "متى", "يفتح", "يسكر", "كم", "بكم", "سعر", "تذكرة", "تذاكر", "شلون", "كيف",
  // «شوي هادي», «بس قهوة», «قهوة ولا شاي» («or»: a negation is read before
  // the filler goes, see readQuery()), «كل شي»; and «أحسن مطعم», which
  // quoted «أحسن» back in front of the best restaurant there is.
  "شوي", "شويه", "بس", "كل", "ولا", "أحسن", "أفضل", "أحلى",
  // Quoted back as missing (review, December): «عندي ضيوف», «مو لازم يكون رخيص».
  "عندي", "يكون",
];

/**
 * «مو غالي» is read as «غالي» without these — the one word the visitor said
 * they did not want, searched for — and two of the catalogue's dearest malls
 * were in its first four. So the word after a negator is taken out of the
 * query; the places that carry it (or a synonym of it, exactly) are pushed to
 * the bottom rather than removed, in case they are all there is; and when the
 * word has a known opposite, the opposite is searched as if typed.
 *
 * «ما عندي فلوس» is the example from her own prompt, and it answered with a
 * beach first because «فلوس» fuzzed onto «جلوس». Now it answers with the
 * three places that are free. A question that is ONLY a negation — «بدون
 * شيشة» — finds nothing, which is honest: there is no word left to search,
 * and the empty-result line asks for one.
 *
 * Not idiom-proof: «مو طبيعي» is praise in Kuwaiti and now reads as «not
 * nature». Measured as noise either way.
 */
export const NEGATORS = ["مو", "ما", "مب", "مش", "بدون", "بلا", "غير", "no", "not", "without"];
/** Skipped between a negator and the word it negates: «ما ابي مول». */
export const WANT_WORDS = [
  "أبي", "أبغي", "أبا", "نبي", "ودي", "أحب", "فيه", "يبي", "أريد", "عندي", "عندنا", "want", "need",
  // «ما فيها شيشة», «ما تقدر تمشي», «لا تكون زحمة» (2 December).
  "فيها", "تقدر", "يقدر", "أقدر", "نقدر", "تكون", "يكون",
];
export const ANTONYMS: Record<string, string[]> = {
  غالي: ["رخيص"],
  مكلف: ["رخيص"],
  فخم: ["رخيص"],
  راقي: ["رخيص"],
  فلوس: ["مجاناً", "مجانية"],
  يكلف: ["رخيص"],
  تكلف: ["رخيص"],
  برا: ["داخلي", "مكيف"],
  خارجي: ["داخلي", "مكيف"],
  داخلي: ["برا"],
  مكيف: ["برا"],
  زحمة: ["هدوء"],
  زحام: ["هدوء"],
  expensive: ["رخيص"],
  crowded: ["هدوء"],
};

/**
 * A typed word replaced by what it means, rather than searched as itself.
 *
 * «حار» has exactly one posting: مدينة صباح الأحمد البحرية's own WARNING,
 * «الصيف حار جداً». Searched literally, «الجو حار» answered with the one
 * outdoor place that tells you not to come in summer. What the visitor wants
 * is out of the heat, and that is what the replacement searches, at the weight
 * of a typed word. «حارة» (an alley) folds differently and is not touched.
 */
export const REWRITE: Record<string, string[]> = {
  حار: ["مكيف", "داخلي"],
  // The other weather that sends people in (2 December): rain, dust, damp.
  حران: ["مكيف", "داخلي"],
  مطر: ["مكيف", "داخلي"],
  رطوبة: ["مكيف", "داخلي"],
  غبار: ["مكيف", "داخلي"],
  مغبر: ["مكيف", "داخلي"],
  // «ولدي عمره عشر سنين ويحب العلوم» — a son or a daughter is «عيال», the
  // tag, at the weight of the typed word; a synonym's 0.55 left the science
  // centre behind an arts centre on «العلوم» alone (2 December).
  ولدي: ["عيال"],
  بنتي: ["عيال"],
  // The Kuwaiti spellings of fish. «سمچ» was a synonym, and a synonym's 0.55
  // lost to a typed title word: «سوق السمچ» led with سوق المباركية. The «ج»
  // spelling had no entry at all. «سوق شرج» is سوق شرق as it is said.
  سمچ: ["سمك"],
  سمج: ["سمك"],
  شرج: ["شرق"],
  // An area by the name people say. «الراي» is «الري» on the map and found
  // nothing; «الديرة» matched «أهل الديرة» in a fairground's description.
  راي: ["الري"],
  ديرة: ["مدينة الكويت"],
  عاصمة: ["مدينة الكويت"],
};

/**
 * Areas of two words, which ELSEWHERE_IN_KUWAIT cannot hold — its own comment
 * records the first draft that tried, and lost «المسجد الكبير». As an adjacent
 * PAIR they are safe: «صباح السالم» is a town and «صباح» alone, or «صباح
 * الأحمد», is not touched. Deliberately not «صباح الأحمد» or «جابر الأحمد»,
 * which are names in the catalogue.
 */
export const ELSEWHERE_PHRASES = [
  ["صباح", "السالم"],
  ["مبارك", "الكبير"],
  ["سعد", "العبدالله"],
  ["صباح", "الناصر"],
  ["عبدالله", "المبارك"],
];

/**
 * The words that ask to GO somewhere without saying where. A question made of
 * these and other filler — «وين أروح الحين», «وين نطلع», «زهقان», «ملل» — has
 * no topic to search, and is answered with a default pick for the hour
 * (answer-order.ts) instead of «ما لقيت شي». «وين» alone is not one of them:
 * it is also the site's name, and still finds the page about it.
 */
export const GOING_OUT = [
  "أروح", "نروح", "أطلع", "نطلع", "زهقان", "زهقانة", "طفشان", "طفشانة", "ملل", "مليت", "طلعة", "طلعات",
  /* 2 December: the other ways of saying it, each of which was searched —
   * «اقترحي علي» and «وش تنصحني» were «ما لقيت شي بهالكلمة», «متضايق أبي
   * أغير جو» an arts house. And «what is there», «somewhere», «anything»:
   * «شنو فيه» was the fairground, «شنو أكو» was أكوا بارك on the prefix
   * «اكو», and «أبي مكان حلو» a souq on the word «مكان» in its prose.
   * «وين أقرب مكان» is not one of these: a word for «near» is asked where
   * (isTopicless). A word here is filler too (FILLER_SET), and need not be
   * listed twice. */
  "شنو", "وش", "شو", "ايش", "أكو", "مكان", "أماكن", "شي", "اقترح", "اقترحي", "اقتراح", "متضايق", "أذهب", "اتفسح",
  "go", "going", "visit", "aro7", "aroo7", "nrou7", "a6la3", "n6la3",
];
/**
 * «قريب مني», «وين أقرب مكان» — near WHERE? The page never asks for a
 * position, so the only honest answer is a question back (answer-order.ts
 * says it); searched, «قريب» matched the one description that says it.
 */
export const NEAR_WORDS = ["قريب", "قريبة", "أقرب", "جنبي", "near", "nearby", "closest", "nearest"];

/**
 * WHEN, which is not WHAT. A day or an occasion names no place, and searched
 * it named the wrong one in every question that said it (2 December, 78 of
 * 4,793 measured turns): «باجر» has no posting, so the typo repair read it as
 * «برجر» and «وين نروح باجر» was a burger street at every hour; «بكرة» was
 * read as ب + «كرة», the towers' globe; «باچر» folds to «باتشر»; «اليوم» is
 * «يوم», which the tag «يوم كامل» carries; «بالعيد» fuzzed onto «باليد»; and
 * «عقب، قبل، بعد» were quoted back as things the guide lacks. So these are
 * dropped from the query — even when nothing else is left: «باجر» alone is
 * nothing to search, not burgers — and count as filler for a wish to go out.
 * The part of the day a question names («الصبح», «المغرب») is not here: it
 * is searched, and answer-order.ts holds the answer to it.
 *
 * Written as tokenize() leaves them («اليوم» is «يوم»), and read behind the
 * particle glued on (`under`). Left out, each measured: «الجمعة» (its one
 * posting is سوق الجمعة's title), «الأحد» (the token «احد» is «أحد», and
 * behind «و» it is «واحد» — a first draft swallowed «أفخم واحد»), and «الساعة
 * ٩» (it would hide قصر السيف's clock tower).
 */
export const WHEN_WORDS = [
  "باجر", "باچر", "بكرة", "بكرا", "يوم", "سبت", "اثنين", "ثلاثاء", "اربعاء", "خميس",
  "عيد", "رمضان", "صايم", "صايمين", "عقب", "قبل", "بعد", "بعدين", "صلاة", "بعدها", "عقبها",
];

/**
 * WHO is coming, when it is someone the guide has no tag for. «عيال», «أهل»,
 * «ربع», «خطيبتي» lead to tags and stay in SYNONYMS; a wife, a mother, a
 * grandmother, a friend do not — and «طلعة» and «وين» being filler, the one
 * unknown word was all there was left to search: «طلعة مع زوجتي», «وين أودي
 * جدتي» were «ما لقيت شي بهالكلمة», «ريلي» fuzzed onto «رملي» (a beach) and
 * «خالي» was rewritten to «غالي» (a mall) — 2 December, 20 measured turns.
 * Dropped like filler, behind «و» too («أمي وأبوي»), and a question made of
 * these and filler is a wish to go out: it gets the hour's pick.
 *
 * No lean is put on the answer. «زوجتي → موعد» was measured on 1 October and
 * left out (SYNONYMS says why), and nothing is tagged for parents. The
 * children's words are NOT here: «عيالي» is read as «عيال», and in this
 * table «عيالي زهقانين» went empty.
 */
export const COMPANY_WORDS = [
  "زوجتي", "زوجي", "مرتي", "ريلي", "حبيبتي", "أمي", "أبوي", "والدة", "والد", "جدتي", "جدي", "يدتي",
  "أختي", "خواتي", "أخوي", "خالي", "خالتي", "عمي", "عمتي",
  "صديقي", "صديقتي", "صديقاتي", "رفيجي", "رفيجتي", "رفيجاتي",
];

const FILLER_SET = new Set([...FILLER, ...GOING_OUT].map(normalise));
const GOING_OUT_SET = new Set(GOING_OUT.map(normalise));
const NEAR_SET = new Set(NEAR_WORDS.map(normalise));
const WHEN_SET = new Set(WHEN_WORDS.map(normalise));
const COMPANY_SET = new Set(COMPANY_WORDS.map(normalise));
const NEGATOR_SET = new Set(NEGATORS.map(normalise));

/**
 * A question's tokens, as every reading below takes them. «ما أدري» is «I
 * don't know», not a thing ruled out: the negation reading took «أدري» for
 * the unwanted word and left «ما أدري وين أروح» with nothing to search
 * (2 December). The negator in front of «أدري/أعرف» is taken off here.
 */
function queryTokens(query: string): string[] {
  const raw = tokenize(query);
  return raw.filter((t, i) => !(NEGATOR_SET.has(t) && /^ا(دري|عرف)$/.test(raw[i + 1] ?? "")));
}

/**
 * The word under one glued particle, for the tables of words the query drops:
 * «بالعيد», «للعيد», «هاليوم», «وعقب», «برمضان». «ب» only in front of four
 * letters or more, or «بعيد» (far) would be «at Eid».
 */
const under = (t: string) => t.replace(/^(?:[بوف]ال|لل|[عه]ال|و(?=.{3})|ب(?=.{4}))/, "");

const isWhen = (t: string) => WHEN_SET.has(t) || WHEN_SET.has(under(t));
const isCompany = (t: string) => COMPANY_SET.has(t) || COMPANY_SET.has(under(t));
/** A token the query drops beside a real word. */
const isFiller = (t: string) => FILLER_SET.has(t) || FILLER_SET.has(weOf(t)) || isCompany(t);

/** «وين أروح الحين?» — a wish to go out, with nothing to search for. */
const NICE = new Set(["حلو", "زين"].map(normalise));
export function isTopicless(query: string): boolean {
  const raw = queryTokens(query);
  return (
    raw.length > 0 &&
    // «أبي مكان حلو»: social.ts keeps «حلو» beside «مكان» so it is not
    // dropped as a nod, and there it praises the somewhere, not a thing the
    // place must have. Searched, it led with a souq on the rated tag.
    raw.every((t, i) => isFiller(t) || isWhen(t) || (NICE.has(t) && GOING_OUT_SET.has(raw[i - 1]))) &&
    raw.some((t) => GOING_OUT_SET.has(t) || isCompany(t)) &&
    // «شنو قريب مني» is asked where it is (isNearOnly), not given a pick.
    !raw.some((t) => NEAR_SET.has(t))
  );
}

/** «قريب مني» — a question about where the visitor is, which nothing here
 *  knows. Filler and a word for «near», and nothing else. */
export function isNearOnly(query: string): boolean {
  const raw = queryTokens(query);
  return raw.length > 0 && raw.every(isFiller) && raw.some((t) => NEAR_SET.has(t));
}

const WANT_SET = new Set(WANT_WORDS.map(normalise));
const foldTable = (t: Record<string, string[]>) =>
  new Map(Object.entries(t).map(([k, v]) => [normalise(k), v.flatMap((x) => tokenize(x))]));
const ANTONYM_LOOKUP = foldTable(ANTONYMS);
const REWRITE_LOOKUP = foldTable(REWRITE);
export const PHRASE_PAIRS = ELSEWHERE_PHRASES.map((pair) => pair.map((w) => tokenize(w)[0]));

/** A word the reading can place as it stands: an index term, or in a table. */
function known(t: string, index: SearchIndex): boolean {
  return t.length > 1 && (index.postings.has(t) || SYNONYM_LOOKUP.has(t) || REWRITE_LOOKUP.has(t) || isFiller(t) || isWhen(t));
}
/** …or under the particle glued to it. */
function placeable(t: string, index: SearchIndex): boolean {
  return known(t, index) || declitic(t).some((d) => known(d, index));
}

/**
 * «سووق», «بحرر» — a letter typed twice. normalise() makes three or more
 * one, never two, because two is a real spelling as often as not («ممشى»);
 * so only a token nothing can place is read with each pair as one letter,
 * and only when THAT is a word: «سووق المباركيه» led with the tea houses
 * and owned up to «سووق» (2 December).
 */
function undouble(token: string, index: SearchIndex): string {
  if (placeable(token, index)) return token;
  const once = token.replace(/(\p{L})\1/gu, "$1");
  return placeable(once, index) ? once : token;
}

/**
 * «مطعمسمك», «سوقالمباركية» — two words with the space lost, which a phone
 * keyboard does often. Only for a token the index cannot place at all (no
 * exact, glued, synonym or prefix reading), and only into two words it does
 * know, at least three letters each: two-letter halves split ordinary typos
 * instead — «سالمهي» became «سالم» + «هي» and found a street for a Salmiya
 * typo.
 *
 * A half may be filler, and the second may carry a particle: «ابيقهوة» and
 * «مكانللعيال» found nothing, because «ابي» has no posting and «للعيال» is
 * no term (2 December). readQuery() splits BEFORE it drops the filler, or the
 * «وين» of «وينمطعم» is searched, and quoted back as missing.
 */
function splitGlued(token: string, index: SearchIndex): string[] {
  if (token.length < 5 || placeable(token, index)) return [token];
  if (index.terms.some((t) => t.startsWith(token))) return [token];
  for (let i = token.length - 3; i >= 3; i--) {
    const left = token.slice(0, i);
    let right = token.slice(i);
    if (right.length > 3 && right.startsWith("ال")) right = right.slice(2);
    if (right.length >= 3 && known(left, index) && placeable(right, index)) return [left, right];
  }
  return [token];
}

/**
 * «مطعن» is «مطعم» with a slipped finger, and was searched as a stranger: the
 * fuzzy pass reached the word «مطعم» in prose — أبراج الكويت mentions its
 * restaurant — but none of what «مطعم» MEANS (مطاعم، اكل، غدا، عشا), so the
 * towers came first for «restaurant». A token the index cannot place at all
 * (no exact, glued, synonym or prefix reading), one letter from a word the
 * synonym table knows, is read as that word. Four letters at least on both
 * sides, the fuzzy pass's own floor; the first key in the table at distance
 * one wins, so the reading does not depend on the index.
 */
/**
 * Whether a misspeltKey() reading is a GUESS at another word rather than the
 * typed word read another way. One letter added or lost is a typo or an
 * inflection («رخيصة», «نتعشا»), and so is a swapped final vowel letter or a
 * swapped verb prefix («يسهر» for «اسهر»). One letter swapped anywhere else
 * is usually a different word: «بلاج» read as «بلاش» (free) sent the beach
 * question to a mosque, «شاهي» was «شاطي», «كبار» was «كباب» (2 December,
 * 19 of 24 mid-word swaps in 4,793 measured turns were wrong). A guess is
 * still searched, but not claimed: the answer says it does not have the
 * word that was typed.
 */
function isGuess(typed: string, key: string): boolean {
  if (typed.length !== key.length || typed === key) return false;
  const i = [...typed].findIndex((c, k) => c !== key[k]);
  if (i === typed.length - 1 && /[اهيوةى]/.test(typed[i]) && /[اهيوةى]/.test(key[i])) return false;
  if (i === 0 && /[انيت]/.test(typed[0]) && /[انيت]/.test(key[0])) return false;
  return true;
}

function misspeltKey(token: string, index: SearchIndex): string {
  if (token.length < 4 || index.postings.has(token) || synonymsOf(token).length) return token;
  if (declitic(token).some((t) => index.postings.has(t))) return token;
  if (index.terms.some((t) => t.startsWith(token))) return token;
  for (const key of SYNONYM_LOOKUP.keys()) {
    if (key.length >= 4 && editDistance(token, key, 1) <= 1) return key;
  }
  return token;
}

/**
 * The query as the engine should read it: filler out, «حار» rewritten,
 * negations turned into an opposite and a list of places to push down, glued
 * words split. Null when the question names a place this catalogue has
 * nothing in — glued («بالجهراء») or two words («صباح السالم») — because the
 * honest answer is none: «كافيه بسلوى» used to answer with coffee in other
 * areas and say nothing about it. One case costs something: «مول بالأحمدي»
 * finds nothing although الكوت مول is in Fahaheel, which is in Ahmadi
 * governorate. People mean the town, and there is no governorate data to do
 * better with.
 */
function readQuery(
  query: string,
  index: SearchIndex
): { raw: string[]; typed: string[]; guess: Set<number>; pushedDown: Set<number> } | null {
  /* A when-word goes whatever else is said. Filler goes beside a real word;
   * when filler is ALL there is, one thing stays: the single word that
   * NAMES something — «وين», alone, is the title of the page about the
   * site. The whole question used to stay, searched as typed, and every
   * word added to the list made more questions answer with whatever «فيه»
   * or «على» touches in prose: to سالم, «تنصحني فيه؟» swapped the list on
   * screen for a fairground, and «وين ألاقي…» is not about the site
   * (2 December). Nothing left is «ما لقيت شي», which asks what they are
   * after. */
  let raw = queryTokens(query)
    .flatMap((t) => splitGlued(undouble(t, index), index))
    .filter((t) => !isWhen(t))
    // «ومو غالي», «فما فيه» — a negator with «و/ف» glued on was a word to
    // search and quote back (2 December); «إلا» rules out what follows.
    .map((t) => (/^[وف]./.test(t) && NEGATOR_SET.has(t.slice(1))) || t === "الا" ? "مو" : t);
  // A negator and the want words after it stay for the loop below, which
  // reads them; filler beside them goes.
  const meaningful = raw.filter((t, i) => !isFiller(t) || (WANT_SET.has(t) && NEGATOR_SET.has(raw[i - 1] ?? "")));
  if (meaningful.length) raw = meaningful;
  // A place's whole tag names it too: «طلعة» is جسر الشيخ جابر's, and
  // audit:search measured it unreachable once titles alone were kept.
  else if (raw.length !== 1 || !index.docs.some((d) => tokenize(d.title).includes(raw[0]) || (d.kind === "place" && d.keywords.some((k) => tokenize(k).join() === raw[0])))) raw = [];
  // Behind its particle too: «بالراي», «والغبار».
  raw = raw.flatMap((t) => REWRITE_LOOKUP.get(t) ?? REWRITE_LOOKUP.get(under(t)) ?? [t]);

  const pushedDown = new Set<number>();
  const kept: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (!NEGATOR_SET.has(raw[i])) {
      kept.push(raw[i]);
      continue;
    }
    let j = i + 1;
    while (j < raw.length && WANT_SET.has(raw[j])) j++;
    if (j >= raw.length) break;
    const unwanted = raw[j];
    for (const v of variantsOf(unwanted)) {
      for (const { term, boost } of candidates(v, index)) {
        if (boost < 0.95) continue; // exact or glued; a guess must not exclude anything
        for (const { docIndex } of index.postings.get(term) ?? []) pushedDown.add(docIndex);
      }
    }
    kept.push(...(ANTONYM_LOOKUP.get(unwanted) ?? []));
    i = j;
  }
  // The word as typed is kept beside its reading: it is what the answer
  // quotes and what a hit's `tokens` name (see isGuess()).
  const typed = kept;
  raw = kept.map((t) => misspeltKey(t, index));
  const guess = new Set(raw.flatMap((t, i) => (isGuess(typed[i], t) ? [i] : [])));

  const elsewhere = (t: string) => ELSEWHERE_IN_KUWAIT.has(t) && !index.postings.has(t);
  if (raw.some((t) => [t, ...declitic(t)].some(elsewhere))) return null;
  if (PHRASE_PAIRS.some(([a, b]) => raw.some((t, i) => t === a && raw[i + 1] === b))) return null;
  return { raw, typed, guess, pushedDown };
}

/** The words the engine searched for, as it read them — what a hit's
 *  `tokens` are a subset of. Empty for a question it answers with nothing. */
export function readWords(query: string, index: SearchIndex): string[] {
  return readQuery(query, index)?.typed ?? [];
}

/** A reading confident enough to say the document answers that word. */
const CONFIDENT = 0.62;

export function search(
  query: string,
  index: SearchIndex,
  { limit = 20, kinds }: { limit?: number; kinds?: DocKind[] } = {}
): SearchHit[] {
  const read = readQuery(query, index);
  if (!read || read.raw.length === 0) return [];
  const { raw, typed, guess, pushedDown } = read;
  const N = index.docs.length;
  const scores = new Map<number, number>();
  /** Index terms that matched — drives highlighting. */
  const hitTerms = new Map<number, Set<string>>();
  /** Which *query words* a doc satisfied — drives coverage. Kept separate
   * because one token can expand (prefix, fuzzy, synonym) to many index
   * terms; counting those as coverage let a doc matching half the query
   * claim full credit. */
  const hitTokens = new Map<number, Set<string>>();
  /** The query words a doc answered with a confident reading — SearchHit.tokens. */
  const hitSure = new Map<number, Set<string>>();
  /** …and the ones it answered only through a guess at the typed word. */
  const hitGuess = new Map<number, Set<string>>();
  /** One letter added or dropped, and it is a vowel letter, a clitic in front
   *  or a Latin «s» at the end. */
  const softEdit = (a: string, b: string) => {
    const [long, short] = a.length > b.length ? [a, b] : [b, a];
    // Latin is names and keywords only, never prose: «cofee», «beech», «souk».
    if (/^[a-z]+$/.test(b)) return true;
    // «شاورمه» for «شاورما»: the last letter a different vowel ending is the
    // same word spelt the spoken way; the floor dropped it to «ما لقيت شي».
    if (a.length === b.length) return a.slice(0, -1) === b.slice(0, -1) && /[اهةى]/.test(a.at(-1)!) && /[اهةى]/.test(b.at(-1)!);
    if (long.length !== short.length + 1) return false;
    const i = [...short].findIndex((c, k) => c !== long[k]);
    const at = i < 0 ? short.length : i;
    if (long.slice(0, at) + long.slice(at + 1) !== short) return false;
    return /[اويىهة]/.test(long[at]) || (at === 0 && /[وبلف]/.test(long[0])) || (at === short.length && long[at] === "s");
  };
  const ownName = (docIndex: number, term: string) => {
    const d = index.docs[docIndex];
    return tokenize(d.title).includes(term) || (!!d.area && tokenize(d.area).includes(term));
  };

  for (const [at, rawToken] of raw.entries()) {
    for (const token of variantsOf(rawToken)) {
      // Synonyms should help, not outrank what the visitor actually typed.
      const isTyped = token === rawToken;
      for (const { term, boost } of candidates(token, index)) {
        const postings = index.postings.get(term);
        if (!postings) continue;
        const idf = Math.log(1 + (N - postings.length + 0.5) / (postings.length + 0.5));
        for (const { docIndex, weighted } of postings) {
          const dl = index.docLen[docIndex] ?? index.avgLen;
          const tf = (weighted * (K1 + 1)) / (weighted + K1 * (1 - B + B * (dl / index.avgLen)));
          const add = idf * tf * boost * (isTyped ? 1 : 0.55);
          scores.set(docIndex, (scores.get(docIndex) ?? 0) + add);
          if (!hitTerms.has(docIndex)) hitTerms.set(docIndex, new Set());
          hitTerms.get(docIndex)!.add(term);
          if (!hitTokens.has(docIndex)) hitTokens.set(docIndex, new Set());
          hitTokens.get(docIndex)!.add(rawToken);
          // A one-letter-off reading onto prose counts only when the letter
          // is a vowel letter, a glued «و/ب/ل/ف» or a Latin plural «s»: a
          // consonant there was «برياني» → «بريطاني» and «المطار» → «مسار»,
          // each a confident wrong place, where «حداق» → «حدايق», «سنما» →
          // «سينما» and «سجاد» → «وسجاد» are the word itself (2 December).
          // Onto the place's own name or area any letter counts: «الافنيوس».
          const own = boost > CONFIDENT || softEdit(token, term) || ownName(docIndex, term);
          if (boost >= CONFIDENT && own && !guess.has(at)) {
            if (!hitSure.has(docIndex)) hitSure.set(docIndex, new Set());
            hitSure.get(docIndex)!.add(typed[at]);
          } else if ((boost >= CONFIDENT && guess.has(at)) || /^[a-z]/.test(token) || ownName(docIndex, term)) {
            // A Latin word read loosely («musuem», «aveneus», «fahahil»), or
            // a name two letters off («فيلچا»), is a guess too: offered and
            // owned up to, as it was before answerOrder's floor.
            if (!hitGuess.has(docIndex)) hitGuess.set(docIndex, new Set());
            hitGuess.get(docIndex)!.add(typed[at]);
          }
        }
      }
    }
  }

  /* «شاطئ في الفحيحيل» — a beach in Fahaheel — used to answer with الكوت مول,
   * a shopping centre, because the area name is rare and therefore scores
   * enormously, while «شاطئ» is spread over several beaches and none of them
   * is in Fahaheel. Same for «كافيه بالسالمية», which returned a mall.
   *
   * The two halves of such a query are not equal. The noun is WHAT is wanted
   * and the area is WHERE; a result that satisfies only the where has not
   * answered the question, it has only agreed about the map. So when the
   * query names an area *and* asks for something else, a document that
   * matched nothing but the area name is pushed below everything that matched
   * the thing itself. It is damped rather than dropped, because when nothing
   * in the area fits, the right neighbours are still the best fallback there
   * is — they just must not come first.
   *
   * A query that is only an area («السالمية») has no other half to lose to,
   * and nothing here applies to it. */
  const areaTokens = new Set(raw.filter((t) => index.areaTerms.has(t)));
  const asksForMore = areaTokens.size > 0 && areaTokens.size < raw.length;
  /* And the other way round: a question that is ONLY an area — «السالمية» —
   * is answered first by the places that are IN it. A place elsewhere whose
   * prose says the name («قريب من السالمية») scored on that mention at the
   * weight of a short body, and at night «السالمية» led with a beach in
   * المسيلة (8 October). The area is read off the document, not guessed from
   * its words: a place's own area counts, a mention does not. */
  const onlyAreaQuery = areaTokens.size > 0 && areaTokens.size === raw.length;
  const inArea = (doc: SearchDoc) => !!doc.area && tokenize(doc.area).every((t) => areaTokens.has(t));

  /* Which categories the query is actually asking for.
   *
   * Read through the synonyms, so «كافيه» and «كوفي» and «نتقهوى» all arrive
   * at coffee, and a place that IS a coffee place is then ranked above one
   * whose description merely says the word. That ordering was upside down:
   * «كافيه بالسالمية» answered with a mall and then a BEACH, because the
   * typed word scored full weight against the beach's prose while the
   * synonym that resolved to the category was discounted to 0.55.
   *
   * Only a modest boost. It settles ties between things that all matched;
   * it is not a filter, and a strong match on the name or the tags can still
   * beat it — which is right, because someone typing a place's actual name
   * wants that place whatever category it sits in. */
  const wantedCategories = new Set<CategoryId>();
  for (const rawToken of raw) {
    for (const token of variantsOf(rawToken)) {
      const id = index.categoryTerms.get(token);
      if (id) wantedCategories.add(id);
    }
  }

  const hits: SearchHit[] = [];
  for (const [docIndex, score] of scores) {
    const doc = index.docs[docIndex];
    if (kinds && !kinds.includes(doc.kind)) continue;
    // Reward covering more of the query — two matching words beats one twice.
    const coverage = (hitTokens.get(docIndex)?.size ?? 0) / raw.length;
    const matchedTokens = hitTokens.get(docIndex) ?? new Set<string>();
    const onlyArea =
      asksForMore && [...matchedTokens].every((t) => areaTokens.has(t));
    // Places are what people are looking for; pages are navigation.
    const kindBoost = doc.kind === "place" ? 1.15 : doc.kind === "page" ? 0.7 : 1;
    hits.push({
      doc,
      score:
        score *
        (0.65 + 0.35 * Math.min(1, coverage)) *
        kindBoost *
        (onlyArea ? 0.2 : 1) *
        (onlyAreaQuery && inArea(doc) ? 1.5 : 1) *
        (doc.category && wantedCategories.has(doc.category) ? 1.5 : 1) *
        (pushedDown.has(docIndex) ? 0.1 : 1),
      matched: [...(hitTerms.get(docIndex) ?? [])],
      tokens: [...(hitSure.get(docIndex) ?? [])],
      ...(hitGuess.has(docIndex) ? { guessed: [...hitGuess.get(docIndex)!] } : {}),
    });
  }

  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Split text so matched terms can be wrapped without dangerous HTML. */
export function highlight(text: string, matched: string[]): { text: string; hit: boolean }[] {
  if (!matched.length) return [{ text, hit: false }];
  const parts: { text: string; hit: boolean }[] = [];
  const words = text.split(/(\s+)/);
  for (const w of words) {
    const n = normalise(w.replace(/[^\p{L}\p{N}]/gu, ""));
    const hit = n.length > 1 && matched.some((m) => n === m || n.startsWith(m) || m.startsWith(n));
    parts.push({ text: w, hit });
  }
  return parts;
}
