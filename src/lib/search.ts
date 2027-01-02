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
  /** Words this document answers only as the nearest thing to what was typed —
   * its NEAREST kind, a Latin word read loosely, a name two letters off:
   * offered, never claimed as answered. */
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
    .map((t) => dropAl(dropAl(t)));
}
/** Without its «ال». Twice, because «ألعاب» loses the one it begins with, so
 *  «الألعاب» has to as well: one found the theme park and the other nothing
 *  (23 December). */
const dropAl = (t: string) => (t.length > 3 && t.startsWith("ال") ? t.slice(2) : t);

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
  غبقات: ["سهرة", "مطاعم"],

  // «فاتح متأخر» is the same wish. The word was only ever in the marina's
  // «العصر المتأخر», so it found a late afternoon and nothing else.
  متأخر: ["سهرة"],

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
  // None of these is «سهرة»: «طلعة مع ربعي بالليل» was a tower that is lit at
  // night, and shut (23 December).
  شباب: ["ربع"],
  اصحاب: ["ربع"],
  ربيع: ["ربع"],
  // Shopping, by what you are shopping FOR rather than where.
  ملابس: ["ماركات", "تسوق", "مول"],
  هدوم: ["ماركات", "تسوق", "مول"],
  ماركات: ["تسوق", "مول"],
  // «وين أشتري تمر» — buying is the shopping the guide has, so the verb is a
  // topic and not filler: «ما عندي «أشتري» بالضبط» was said in front of the
  // right souq, twenty times in 4,793 measured turns (2 December).
  أشتري: ["تسوق"],
  أركض: ["مشي", "رياضة"],
  ركض: ["مشي", "رياضة"],
  جري: ["مشي", "رياضة"],
  مسرحية: ["مسرح"],
  مسرحيات: ["مسرح"],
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
  // place's English name. «shisha» and «sheesha» are read by their sounds.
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
  // Arabic typed on a Latin keyboard («kahwa», «ba7ar», «mat3am») is read by
  // its sounds: SOUNDS below.
  // 2 December, off measured turns: English words that were strangers.
  // «hungry» had «am» beside it prefix-matching «amricani»;
  // «aquarium» and «bridge» name a place whose English name says neither.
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
  // «عوائل» beside it since 23 December: a restaurant for families was said
  // not to be for «يهال».
  يهال: ["عيال", "عوائل"],
  ياهل: ["عيال", "عوائل"],
  جهال: ["عيال", "عوائل"],
  بزارين: ["عيال", "عوائل"],
  صغار: ["عيال", "عوائل"],
  خطيبتي: ["موعد", "هدوء"],
  خطيبي: ["موعد", "هدوء"],
  بنات: ["ربع"],
  // «مع ربعي», «وين أروح مع خوياي» — the friend group with «my» on it, which
  // the bare words above never reached (8 October: «ما لقيت شي»).
  ربعي: ["ربع"],
  ربعنا: ["ربع"],
  اصحابي: ["ربع"],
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
  // The rink and the track that opened in حديقة الشهيد in October 2026.
  سكيتنج: ["تزلج"],
  سكيتينج: ["تزلج"],
  كارتنج: ["كارتينج"],
  كارتنق: ["كارتينج"],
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
   * keyed once, as «I» (formsOf). «سي» is «sea» in Arabic letters — «سي فود»,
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
  قهاوي: ["قهوه", "مقاهي", "كافيهات"],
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
  ice: ["ايس", "جليد"],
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

  /* ── 23 December: 561 questions, as Kuwaitis ask them ────────────────────
   *
   * Collected from what people type (search titles and captions) and run at
   * four clocks. Same rule: the THING is in the guide under another word,
   * and every value is a term the index holds. A drink any café makes is a
   * café; what only some make («ماتشا») is in NEAREST, which owns up to it. */

  // Hungry («يوعان» is «جوعان» as it is said here), and feeding a guest.
  يوعان: ["مطاعم", "اكل"],
  جوعان: ["مطاعم", "اكل"],
  يوع: ["مطاعم", "اكل"],
  أعشي: ["عشا", "مطاعم"],
  أعزم: ["عزايم", "مطاعم"],
  عازمني: ["عزايم", "مطاعم"],
  خطار: ["سياحة", "معلم"],
  // Who it is for: a couple, a gathering, a birthday, somebody elderly.
  متزوجين: ["موعد", "هدوء"],
  زوارة: ["عزايم", "عوائل"],
  يمعة: ["ربع"],
  مناسبات: ["عزايم", "عوائل"],
  مناسبة: ["عزايم", "عوائل"],
  ميلاد: ["عوائل", "عزايم"],
  مراهقين: ["ألعاب", "عيال"],
  شيبان: ["هدوء"],
  عجوز: ["هدوء"],
  ستر: ["هدوء"],
  friends: ["ربع"],
  couples: ["موعد", "هدوء"],
  teenagers: ["ألعاب", "عيال"],
  // Dishes by their own names: what is in them is not a thing to lack.
  لحم: ["مطاعم", "اكل"],
  دياي: ["مطاعم", "اكل"],
  دجاج: ["مطاعم", "اكل"],
  مموش: ["اكل", "كويتي"],
  مطبق: ["اكل", "كويتي"],
  تكة: ["مشاوي"],
  لبناني: ["شامي"],
  بيرقر: ["برجر"],
  همبرغر: ["برجر"],
  همبرقر: ["برجر"],
  // Coffee, by what is ordered.
  لاتيه: ["قهوه"],
  كابتشينو: ["قهوه"],
  اسبريسو: ["قهوه"],
  سبانش: ["قهوه"],
  v60: ["قهوه", "مختصة"],
  حليب: ["كرك"],
  استكانة: ["چاي"],
  جيلاتو: ["كريم"],
  سريع: ["سريعة", "وجبات"],
  صور: ["تصوير"],
  // Somewhere to sit and work: quiet, with coffee.
  أدرس: ["هدوء", "كافيهات"],
  دراسة: ["هدوء", "كافيهات"],
  مذاكرة: ["هدوء", "كافيهات"],
  أذاكر: ["هدوء", "كافيهات"],
  اختبارات: ["هدوء", "كافيهات"],
  لابتوب: ["هدوء", "كافيهات"],
  أشتغل: ["هدوء", "كافيهات"],
  study: ["هدوء", "كافيهات"],
  جلسة: ["جلسات"],
  قعدة: ["جلسات"],
  قعدات: ["جلسات"],
  أشرب: ["قهوه", "كافيهات"],
  // The outing itself.
  أمشي: ["ممشى", "مشي"],
  أفرفر: ["سواقة"],
  كشخة: ["راقي"],
  أفخم: ["فخم", "راقي"],
  كشتات: ["صحراء", "طبيعه"],
  أخيم: ["صحراء", "طبيعه"],
  مخيمات: ["صحراء", "طبيعه"],
  شتوية: ["شتاء"],
  شروق: ["شاطئ", "شواطئ"],
  أقرا: ["هدوء"],
  نفسيتي: ["هدوء"],
  // «طبيعه» is every open-air place (SETTING_WORDS), so on its own it sent
  // «خضرة وهوا» to a fairground.
  شجر: ["حدائق", "طبيعه"],
  خضرة: ["حدائق", "طبيعه"],
  زرع: ["حدائق", "طبيعه"],
  قرش: ["قروش"],
  للشوي: ["شواء"],
  فيلم: ["سينما"],
  أفلام: ["سينما"],
  film: ["سينما"],
  بحرية: ["بحر"],
  قديم: ["تراث"],
  تراثي: ["تراث"],
  تراثيه: ["تراث"],
  هديه: ["هدايا"],
  لوحات: ["فن"],
  رسم: ["فن"],
  لبس: ["ملابس", "تسوق"],
  أدفى: ["داخلي", "مكيف"],
  cafes: ["قهوه", "كافيهات"],
  weekend: ["نهايه", "اسبوع"],
  indoor: ["داخلي", "مكيف"],
  outdoor: ["برا", "خارجي"],
  play: ["ألعاب"],
  بلاجات: ["شاطئ", "بحر"],
  // Round the clock is somewhere that stays up; and the money there is.
  24: ["سهرة"],
  مفلس: ["رخيص"],
  جيب: ["رخيص"],
  دينار: ["رخيص"],
  دينارين: ["رخيص"],
  دنانير: ["رخيص"],
  sea: ["بحر", "شاطئ"],
  winter: ["شتاء"],
  tourist: ["سياحة", "معلم"],
  pictures: ["تصوير"],
  aesthetic: ["تصوير"],
  kuwaiti: ["كويتي"],
};

/**
 * Plain English, for the half of the country that types it: each word is read
 * as the Arabic it stands for, with that word's own synonyms. «where to buy
 * gold» was «ما لقيت شي», with two gold markets in the guide (23 December).
 * Two are glued as the guide writes them («وعطور»), or they reach no term.
 */
const ENGLISH: Record<string, string> = {
  ذهب: "gold", بهارات: "spices spice", عتيق: "antiques antique vintage books bookstore", وسجاد: "carpets carpet rugs", مشاوي: "grill grilled bbq barbecue kebab kebabs",
  شامي: "lebanese", هندي: "indian", مصري: "egyptian", حلويات: "desserts sweets", قهوة: "latte espresso cappuccino",
  حديقة: "garden gardens picnic", حيوانات: "animals animal", علوم: "science", فن: "gallery painting paintings", مسرح: "theatre theater opera music concert concerts",
  ألعاب: "games game rides", سباحة: "swimming swim pool", شاطئ: "beaches sand", قوارب: "boats boat yacht", إطلالة: "views view skyline",
  تصوير: "photography photos photo instagrammable", غروب: "sunrise", عيال: "child baby toddler", عوائل: "families", ربع: "group", هادي: "calm peaceful relax relaxing",
  رخيص: "budget affordable", فخم: "luxury fancy", برا: "outside", داخلي: "inside", سهرة: "late", صبح: "morning", فطور: "brunch", ملابس: "clothes shoes",
  وعطور: "perfume perfumes", هدايا: "souvenir souvenirs gift gifts", تراث: "heritage old traditional", تاريخ: "history historical historic", سياحة: "tourism sightseeing attractions",
  مشي: "walk walking run running jogging", رياضة: "sports", طبيعة: "nature trees", حرف: "handicrafts crafts", سدو: "weaving",
  تزلج: "skating skate rink", كارتينج: "karting karts kart gokart gokarts", ثلج: "snow",
  معرض: "exhibition exhibitions", مكيف: "hot rain dusty airconditioned ac",
  قروش: "shark sharks", سمك: "fish shrimp prawns",
};
for (const [ar, en] of Object.entries(ENGLISH)) for (const w of en.split(" ")) SYNONYMS[w] ??= [ar, ...(SYNONYMS[ar] ?? [])];

/**
 * What the guide does not have and its nearest kind, which is offered with
 * «ما عندي «ماتشا» بالضبط» in front of it. As a synonym the word would be
 * claimed: nobody told the guide who makes matcha. Left alone it was a miss,
 * or a stray word of prose — «محل دونات» was answered with an old hospital.
 */
export const NEAREST: Record<string, string> = {
  ماتشا: "قهوه",
  matcha: "قهوه",
  دونات: "حلا",
  كيك: "حلا",
  كنافة: "حلويات",
  فلافل: "شامي",
  falafel: "شامي",
  كشري: "مصري",
  سندويش: "سناك",
  بخور: "بهارات",
  cake: "حلا",
  chocolate: "حلا",
  steak: "مشاوي",
  arcade: "ملاهي",
  arcades: "ملاهي",
  bakery: "حلا",
  قارب: "قوارب",
  يخت: "قوارب",
  طراد: "قوارب",
  بشت: "أقمشة",
  بشوت: "أقمشة",
  دشداشة: "أقمشة",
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
  const of = (t: string) => [t, ...formsOf(t)].map((f) => SYNONYM_LOOKUP.get(f)).find(Boolean);
  return of(token) ?? declitic(token).flatMap((t) => of(t) ?? []);
}

/**
 * «نشوف», «تشوفون», «يشوفها» are «أشوف», said by somebody else and done to
 * something. The tables hold a verb once, in the «I» form a token folds to
 * («اشوف»), and every other person is read off it here, with what it is done
 * to on its end. Until 23 December only «ن» was, and «أوديهم», «آخذه», «تبي»
 * and «تحب» were things the guide owned up to not having: «ما عندي «أسويه»
 * بالضبط» (73 of 485 questions quoted a verb back). A noun loses «his/our/
 * your» the same way: «عياله», «ربعنا». Only a lookup, so a word that merely
 * starts with one of these letters («تمر», «نخيل») gives a key nothing holds —
 * tests/shouq-battery.test.mjs checks that of every word the guide uses.
 */
const ENDS = ["", "ه", "ها", "هم", "نا", "ك", "ج", "كم", "ني", "ن", "ون", "ين", "وا", "ونه", "ونها", "ونهم"];
function formsOf(token: string): string[] {
  const out: string[] = [];
  const ending = (t: string, ends: string[]) =>
    ends.flatMap((e) => (t.endsWith(e) && t.length - e.length > 1 ? [t.slice(0, t.length - e.length)] : []));
  // Two letters are half a word: «أب», on its way to «أبراج», was «أبي».
  if (token.length > 2 && /^[انتي]/.test(token)) {
    // «ناكل» is «آكل»: the alif of the «I» form is already there.
    for (const v of ending("ا" + token.slice(token[1] === "ا" ? 2 : 1), ENDS)) out.push(v, v + "ي");
  }
  // «تغديت», «تعشينا»: the past of a verb the tables hold.
  if (token.length > 4) out.push(...ending(token, ["ت", "نا"]));
  return [...out, ...ending(token, ENDS.slice(1, 8)).filter((t) => t.length > 2)];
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
  const add = (t: string): void => {
    if (t.length > 1 && !out.includes(t) && t !== token) out.push(t);
    if (dropAl(t) !== t) add(dropAl(t));
  };
  // «بلسالميه», «علبحر»: the alif is what a thumb leaves out (23 December). Not
  // before two letters: «علمي» is science, and was a water park, on «مي».
  for (const p of ["بهال", "عهال", "بال", "وال", "فال", "كال", "لل", "عال", "هال", "بل", "عل"]) {
    if (token.startsWith(p) && token.length > p.length + (/^[بع]ل$/.test(p) ? 2 : 1)) add(token.slice(p.length));
  }
  for (const p of ["و", "ب", "ل", "ك", "ف"]) {
    if (token.startsWith(p) && token.length > 3) add(token.slice(1));
  }
  return out;
}

/** Bounded edit distance — returns maxDist+1 as soon as it is exceeded. Two
 *  letters swapped are one slip: «مطمع» was two from «مطعم» and one from
 *  «مجمع», and asked for a restaurant it was given a mall (23 December). */
function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
        a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? before[j - 2] + 1 : Infinity
      );
      cur.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    before = prev;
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
    // A place that has closed is still found by its name, and counts for nothing:
    // الدوحة, whose one park was pulled down, is an area we have no place in.
    if (!p.closed) {
      byCategory.set(p.category, (byCategory.get(p.category) ?? 0) + 1);
      const a = areas.get(p.areaAr) ?? { ar: p.areaAr, en: p.area, n: 0 };
      a.n += 1;
      areas.set(p.areaAr, a);
    }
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
      title: "كل الأماكن",
      subtitle: "صفحة",
      url: "/explore/",
      keywords: ["explore", "استكشف", "تصفح"],
      body: "كل الأماكن في الكويت مع البحث والتصنيفات",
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
  // Taken from the places' own areas rather than a hand-written list, so
  // adding a place in a new area protects that area's name automatically. A
  // place that has closed is in one all the same.
  const areaTerms = new Set<string>();
  for (const doc of docs) if (doc.area) for (const t of tokenize(doc.area)) areaTerms.add(t);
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
    // 23 December: each was «ما عندي «بالمسايل» بالضبط، بس هذا أقرب شي»
    // and a café in another town.
    // Not «الظهر», which is also noon.
    "المسايل", "العقيلة", "الرحاب",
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
  // …and the guide's own words glued: «ونادي رياضي» is the only «نادي» it has,
  // and «نادي» was answered with a quiet place, «هادي» (23 December).
  if (!found.length && term.length > 3) for (const p of ["و", "ب", "ال", "بال", "وال", "لل"]) if (index.postings.has(p + term)) found.push({ term: p + term, boost: 0.95 });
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
  "am", "im", "an", "time", "does", "best", "good", "nice", "place", "places", "spot", "can", "any", "find", "what",
  "show", "need", "you", "my", "we", "yalla", "yala", "ma3a",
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
   * «كويس» fuzzed onto «كويت»). A verb is here once, as «I»: see formsOf().
   * None has a posting except «منطقة», which every area document carries as
   * a keyword — that is what made it outweigh the area's own name.
   * Not «بعد» (a when-word; to سالم it is also «more») nor «اللي/هذا» (his
   * pointing words), and «أشتري» is a topic the guide has: SYNONYMS. */
  "عند", "صوب", "جهة", "يم", "منطقة", "أي", "وش", "ايش", "شو", "فين", "أين", "ماذا", "هل", "بالضبط", "يقع", "يوجد",
  "أشوف", "أزور", "أسوي", "آخذ", "ودني", "ودنا", "خذني", "أنا", "احنا", "يعني", "شسمه",
  "عايز", "عاوز", "بدي", "ابغا", "أريد", "أرغب", "أبحث", "يمكنني", "كويس", "مكانا",
  // Not knowing where to go, said in front of a wish to go out: «مادري وين
  // أروح», «محتار», «زهقانين وين نروح», «أبي أغير جو», «وش تنصحني». «ما
  // أدري» is two tokens, and queryTokens() takes the «ما» off it. «تنصحني»
  // is filler and no wish by itself: to سالم «تنصحني فيه؟» is about the
  // place on screen, and as a wish it replaced his list with the hour's pick.
  "مادري", "أدري", "أعرف", "أحتاج", "أحضر", "أجيب", "أحتفل", "أفاجئ", "محتار", "زهقانين", "أغير", "تنصح", "تنصحني", "تنصحيني",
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
  /* 23 December, off 561 questions as Kuwaitis ask them: each of these was
   * searched, or said back as a thing the guide does not have. Verbs once,
   * as «I» (formsOf reads «نقعد», «يحبون», «تقولين» off them). */
  "أحب", "أقدر", "أقول", "أعطي", "أسأل", "أسولف", "أفكر", "أشم", "أجي", "أوصل", "بغيت",
  "قول", "قولي", "اسمع", "اسمعي", "شوف", "شوفي", "دليني", "عطيني", "خل", "خلنا", "شرايك", "شرايج", "شرايكم",
  "يبيله", "يصلح", "ينفع", "يناسب", "رحت", "له", "لي", "لنا", "يا", "ربي", "ناس", "دنيا", "احد",
  "ثاني", "ثانية", "بصراحة", "صراحة", "بكل", "لازم", "إذا", "عشان", "علشان", "نفس", "هذا", "هذي", "أول", "آخر", "مرة", "فيها", "فيهم",
  "قاعد", "قاعدين", "جوني", "جايين", "تعبان", "تعبانة", "ميت", "ميتين", "طالب", "طالبة", "طالع", "طالعين",
  "لين", "نص", "صوت", "كوب", "أفتح", "أسكر", "أبطل", "تو", "توني", "أقصد", "قصدي", "بطني", "يعورني",
  "انت", "انتي", "انتو", "أنصح", "مثل", "كان", "كانت", "هناك", "هني", "قسم", "خيار", "شغل", "during", "this", "today", "now", "something", "spots",
  // «wen fi mat3am», «bil salmiya»; and «smoke» is no «سمك» (SOUNDS).
  "el", "il", "bil", "bel", "fil", "fi", "fe", "smoke", "smoking",
  // How much, and how good: «حر موت», «مرة هادي», «اقوى كافيه», «خوش مطعم».
  // («حلو» as dessert is READ_AS's.)
  "حيل", "كلش", "جداً", "موت", "خوش", "أقوى", "ألذ", "أطيب", "أجمل", "يهبل", "يجنن", "حلو", "حلوة", "زين", "زينة", "خفيف", "خفيفة",
  "تتفوت", "يسوى", "يستاهل", "فراغ", "محل",
  // Open now, and what it costs: the guide has neither for certain, and each
  // was searched — «دخول» and «فاتح» have no posting, so they were quoted.
  "شغال", "دخول", "دخولية", "أسعاره", "اسعار", "معاي",
  "or", "by", "sit", "hours", "hour", "price", "open", "hidden", "underrated", "take", "there", "are", "have",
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
export const NEGATORS = ["مو", "ما", "مب", "مش", "ماهو", "موب", "بدون", "بلا", "غير", "no", "not", "without"];
/** Skipped between a negator and the word it negates: «ما ابي مول». */
export const WANT_WORDS = [
  "أبي", "أبغي", "أبا", "نبي", "ودي", "أحب", "فيه", "يبي", "أريد", "عندي", "عندنا", "want", "need",
  // «ما فيها شيشة», «ما تقدر تمشي», «لا تكون زحمة» (2 December).
  "فيها", "تقدر", "يقدر", "أقدر", "نقدر", "تكون", "يكون", "جو", "ما", "احد", "عندي", "تبي",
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
  // «ما تدفع فيها شي», «بدون ما أحد يزعجنا» (23 December).
  أدفع: ["مجاناً", "مجانية"],
  أزعج: ["هدوء"],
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
  // …in the words it is said in here (23 December): «عجاج» and «طوز» are
  // dust, and each found nothing.
  عجاج: ["مكيف", "داخلي"],
  طوز: ["مكيف", "داخلي"],
  تراب: ["مكيف", "داخلي"],
  تمطر: ["مكيف", "داخلي"],
  برد: ["مكيف", "داخلي"],
  بردان: ["مكيف", "داخلي"],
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
  // Two quarters of the city, and the south by the name people call it:
  // «العاشرة» is the towns around الفحيحيل (23 December).
  جبلة: ["مدينة الكويت"],
  مرقاب: ["مدينة الكويت"],
  عاشرة: ["الفحيحيل"],
  مبجر: ["صبح"],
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
  // 23 December. «ضاحية عبدالله السالم» is three words, and the last two are
  // a museum's name; «بجابر الأحمد» is the town only with its «ب», because
  // the causeway is «جسر جابر الأحمد» to some.
  ["ضاحية", "عبدالله", "السالم"],
  ["ابو", "حليفة"],
  ["ابو", "الحصاني"],
  ["ابو", "الحصانية"],
  ["ابو", "فطيرة"],
  ["جابر", "العلي"],
  ["فهد", "الأحمد"],
  ["غرب", "مشرف"],
  ["بجابر", "الأحمد"],
  // …and these two only with it: tours are «الصباحية», and food «شامية».
  ["بالصباحية"],
  ["بالشامية"],
  // An amusement park of its own name, and not a park in حولي.
  ["حولي", "بارك"],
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
  "go", "going", "visit", "see", "watch", "gems", "a7la", "ahla", "آمن", "أمان",
  // 23 December: «وين نقعد», «وين أقضي يومي», «وين تودينا», «شسوي اليوم»,
  // «شنو الخطة» are the same wish.
  "أقعد", "أقضي", "أودي", "أسوي", "أغير", "روتين", "أمر", "شسوي", "شنسوي", "خطة", "أدور", "رايح", "رايحة", "رايحين",
  // «وين فاتح الحين؟»: what is open is where to go.
  "فاتح", "مبطل",
  // «خلصت شغل وأبي أفك», «مكان أرتاح فيه», «وين آخذها»; and «you choose»:
  // «اختاري لي», «رشحي لي», «فاجئيني», «عطيني خيارات».
  "أفك", "أرتاح", "أستانس", "أتونس", "آخذ", "اختار", "اختاري", "رشح", "رشحي", "فاجئني", "فاجئيني", "فاجئ", "خيارات", "اقتراحات", "متضايج", "fun", "surprise",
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
  "عيد", "رمضان", "صايم", "صايمين", "عقب", "قبل", "بعد", "بعدين", "بعدها", "بعده", "عقبها", "عقبه",
  // 23 December: «هالحزة» (now), «بالعطلة», «بعد الدوام» — an old hospital,
  // on «الدوام» in its line — and «أعياد».
  "حزة", "يومين", "عطلة", "إجازة", "مأجز", "مأجزة", "مأجزين", "دوام", "يومي", "أعياد", "قمر", "أيام", "today", "tomorrow",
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
  "بالسن", "سن",
  "زوجتي", "زوجي", "مرتي", "ريلي", "حبيبتي", "أمي", "أبوي", "والدة", "والد", "جدتي", "جدي", "يدتي",
  "أختي", "خواتي", "أخوي", "خالي", "خالتي", "عمي", "عمتي",
  "صديقي", "صديقتي", "صديقاتي", "رفيجي", "رفيجتي", "رفيجاتي",
  "حريم", "موظفيني", "زملائي", "wife", "husband",
];

const FILLER_SET = new Set([...FILLER, ...GOING_OUT].map(normalise));
const GOING_OUT_SET = new Set(GOING_OUT.map(normalise));
const NEAR_SET = new Set(NEAR_WORDS.map(normalise));
const WHEN_SET = new Set(WHEN_WORDS.map(normalise));
const COMPANY_SET = new Set(COMPANY_WORDS.map(normalise));
const NEGATOR_SET = new Set(NEGATORS.map(normalise));

/**
 * Arabic on a Latin keyboard, by its consonants. «kahwa», «gahwa», «qahwa»,
 * «9ahwa», «ba7ar», «ba7r», «bahar» and seven more were listed one spelling at
 * a time, and the next spelling («ga7wa», «nroo7», «6al3a») found nothing. A
 * word is read as what it sounds like instead: the digits are the letters
 * they stand for, a doubled letter is one, and the vowels go, because nobody
 * agrees on them. A word this table does not have is left as typed, and so is
 * every word of a place's English name — the battery checks both.
 */
export const SOUNDS: Record<string, string> = {
  khw: "قهوه", shw: "قهوه", bhr: "بحر", mtm: "مطعم", smk: "سمك", smc: "سمك", krk: "كرك", yl: "عيال", hdk: "حديقه",
  khrb: "غروب", hd: "هادي", hdy: "هادي", mthf: "متحف", rxs: "رخيص", "$$": "شيشه", hlw: "حلو", ll: "ليل", rb: "ربع", bcr: "باجر", bkr: "بكره",
  rh: "اروح", nrh: "اروح", tl: "اطلع", ntl: "اطلع", kl: "اكل", ym: "يوم", wd: "اودي", hn: "حين", lhn: "حين", b: "ابي", nb: "ابي", wn: "وين",
  "$n": "شنو", "$ln": "شلون", "$f": "اشوف", "n$f": "اشوف", wl: "ولا", hsn: "احسن", zn: "زين", mkn: "مكان", kd: "قعده", l: "علي",
};
const SOUND_LOOKUP = new Map(Object.entries(SOUNDS));
/**
 * The sentence before its words: what is only one thing when it is read
 * whole. Folded, and read by the engine and by the order's asks alike.
 */
export function asRead(query: string): string {
  return READ_AS.reduce((text, [from, to]) => text.replace(from, to), plain(query));
}
/** Folded, its marks taken for spaces, a space at each end: «هوا؟» is «هوا»
 *  to a rule that looks for the word (20 of 868 questions changed with a «؟»
 *  typed after them, 23 December). */
export const plain = (query: string) => ` ${normalise(query).replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
const READ_AS: [RegExp, string][] = [
  // «مليت من المولات» rules malls out; «مليت من البيت» is boredom, and
  // «البيت», with «ال» and no name after it, is home. Every house in the
  // guide is «بيت» and a name, and «طفشانين من البيت» was بيت لوذان.
  [/ (?:زهق|طفش|مل[لي]|ملوا)\S* +من +(?!(?:ال)?بيت )/g, " مو "],
  [/ (?:(?:[وفب]?ال|لل)بيت|(?:من |)بيت(?:ي|نا|هم))(?= )/g, " "],
  // «ما عندي غير دينارين», «ما أبي غير قهوة»: only that.
  [/ ما +(?:\S+ +)?غير(?= )/g, " "],
  // «مكان ما راح له أحد», «ما يعرفه أحد»: somewhere new.
  [/ ما +(?:راح|يعرف|يدري)\S*(?: +\S+)? +(?:احد|حد|الناس)(?= )/g, " "],
  // «ما أدري وين أروح», «مع واحد ما أعرفه», «ما تتفوت»: nothing ruled out.
  [/ ما +(?:[انتي]?(?:دري|عرف)\S*|رحت|تتفوت|جربت|شفت)(?= )/g, " "],
  // «متى صلاة الظهر»: the hour of a prayer is not a place to be at noon. «عقب
  // صلاة الجمعة» is when. And where it is prayed is the mosque: «صلاة الجمعة
  // وين» was a museum.
  [/ (?:متي|وقت|مواعيد) +(?:ال|)صلاه(?= )/g, " متي اذان"],
  [/ [وف]?(بعد|عقب|قبل) +(?:ال|)صلاه(?: +(?:ال|)جمعه)?(?= )/g, " $1"],
  [/ (?:نصلي|(?:ال|لل|ل|)(?:صلاه|مصلي|تراويح))(?: +(?:ال|)(?:جمعه|عيد|قيام|تراويح|فجر|ظهر|عصر|مغرب|عشا)|)(?= )/g, " مسجد"],
  [/ [اي]صلي +(?:ال|)(?:جمعه|عيد|قيام|تراويح|فجر|ظهر|عصر|مغرب|عشا)(?= )/g, " مسجد"],
  // Here to see the country: «يزورون الكويت», «أول مرة أشوف الكويت», «ضيوف
  // من برا الكويت». And where somebody is FROM is not where to go: «عمتي من
  // البحرين» was the sea city, on «بحر».
  [/ \S?(?:شوف|زور)\S* +(?:ال)?كويت(?= )| من +(?:برا|بره|خارج)(?: +(?:ال)?(?:كويت|ديره))?(?= )| (?:اول +|)زيار(?:ه|تي|تنا)(?: +(?:ال|لل)كويت)(?= )/g, " سياح "],
  [/ من +(?:ال)?(?:سعوديه|بحرين|قطر|عمان|امارات|دبي|عراق|مصر|لبنان)(?= )/g, " "],
  // «مكان يشرح الصدر» is a lovely one. «الشمس قوية» is heat, and «نقعد
  // بالشمس» is out in it — a palace said «تشتد الشمس».
  [/ يشرح (?:ال|)صدر(?= )/g, " "],
  [/ [وف]?(?:ال|)شمس (?:قوي|حار|حرق|تحرق)\S*/g, " حر"],
  [/ بالشمس(?= )/g, " برا طبيعه"],
  // «مكان فيه ماي» is water, and the word is the guide's for a month.
  [/ (فيه|فيها|خضره) +(?:و|)(?:ال|)(?:ماي|مي)(?= )/g, " $1 بحيره"],
  // «قهوة تركية» is coffee, where «مطعم تركي» is what the guide lacks.
  [/ (قهوه|قهوتي|شاي) +تركي(?:ه|)(?= )/g, " $1"],
  // «غروب الشمس» is «غروب»: a mall is where there is no sun. «أسوي شوي» is a
  // grill and not «a little», and «بعيد عن الزحمة» is quiet.
  [/ (غروب|شروق) +(?:ال|)شمس(?= )/g, " $1"],
  [/ (?:[انت]سوي +|ال|[انت])شوي(?= )/g, " شواء"],
  [/ بعيد(?:ه|) +عن +(?:ال|)(?:زحمه|ازعاج|دوشه|ضجه|ناس)(?= )/g, " هدوء"],
  [/ (?:ب|)عيد +(?:ال|)ميلاد\S*(?= )/g, " "],
  // «أكل بحري» is fish. «على الواقف», «بدون ما أنزل من السيارة»: on the go,
  // and «وأنا بالسيارة» a drive-through.
  [/ (اكل|اكلات|ماكولات|وجبات|مطعم|مطاعم|غدا|عشا) +بحري(?:ه|)(?= )/g, " $1 سمك"],
  [/ علي +(?:ال|)واقف(?= )| (?:بدون +|)ما +[انت]نزل +من +(?:ال|)سيار\S*/g, " سريع"],
  [/ و(?:انا|احنا|حنا) +بالسيار\S*/g, " درايف ثرو"],
  [/ وحر(?= )/g, " حر"],
  // The meal that breaks a fast is at sunset, not in the morning.
  [/ (?:فطور|فطار|[انتي]فطر)(?= (?:\S+ )*(?:رمضان|صايم))/g, " عشا"],
  // «شي حلو آكله», «خاطري بحلو» is dessert, and «مكان حلو» a nice place: the
  // word alone says neither, and it was dropped as praise. «ابي اكل حلو» is
  // either («آكل» and «أكل» fold alike), so it asks for both.
  [/ (?:حلو|حلي)(?= +[انتي]?اكل)| (?:خاطري|مشته\S*|نفسي)(?: +(?:في|شي|ب|علي))* +(?:|ب|ال|بال)(?:حلو|حلي)(?= )/g, " حلا"],
  [/ ([نت]?اكل) +حلو(?= )/g, " $1 حلا"],
  [/ (?:ب|)(?:نحلي|نتحلي|اتحلي)(?= )/g, " حلا"],
  // «شنو فيه هالأسبوع» is what is on; the word found الخيران, on a best-time
  // line. «هالويكند» stays: some places are for the weekend.
  [/ (?:|ب)هال(?:اسبوع|شهر)(?= )/g, " "],
  // «ما تغديت للحين», «ما كليت شي»: hungry, and not a meal ruled out.
  [/ (?:ما|لا) +(تغدي|تعشي|تريق|فطر|كل)(?:ت|نا|يت|ينا)(?= )/g, " ابي ا$1"],
  // «أشم هوا» is going out for air; «أقرا كتاب» is a quiet corner, not a book
  // fair; and «معرض لوحات» the art, not the fairground.
  [/ [انت]شم +(?:شوي(?:ه|) +|ال|)هوا(?= )/g, " اطلع"],
  [/ ([انت]قرا|قرا|قرايه)((?: +\S+)*) +(?:ال|)كتاب(?= )/g, " $1$2"],
  [/ معرض(?= (?:فن|فني|لوحات|رسم|تشكيلي) )/g, " "],
  // «من فوق» is a view, fireworks are not rides; «ولا لا؟», «أو لا» asks yes
  // or no.
  [/ من +فوق(?= )/g, " اطلاله برج"],
  [/ (?:ال|)العاب +(?:ال|)ناريه(?= )/g, " "],
  [/ (?:ولا|او) +لا(?= *$)/g, " "],
  // «أحسن وقت أزور فيلكا» is فيلكا: «وقت» led with a museum.
  [/ (?:احسن|احلي|افضل|انسب) +وقت(?= )/g, " "],
  // «لين الفجر» is all night, and «عيد زواجنا», «ذكرى زواجنا» a date.
  [/ (?:لين|لي|الي|لحد|حتي) +(?:ال|)(?:فجر|صبح)(?= )/g, " سهره"],
  [/ (?:ب|)(?:عيد|ذكري) +(?:ال|)زواج\S*(?= )/g, " موعد"],
  // «شهر العسل» is for two, «آخر الشهر» is when, and «أروح برا الكويت» is to
  // travel: three words that were looked for.
  [/ [بف]?شهر +(?:ال|)عسل(?= )/g, " موعد"],
  [/ (?:[بف]?(?:اخر|اول|نهايه|بدايه) +|)[بف]?(?:ال|)شهر(?= )/g, " "],
  [/ (?:برا|بره|خارج) +(?:ال|)(?:كويت|ديره|بلد)(?= )/g, " سفر"],
  // A quick outing is not fast food.
  [/ (طلعه|مشوار|لفه) +(?:ال|)سريع(?:ه|)(?= )/g, " $1"],
  // «أسعاره زينة»: said of what it costs.
  [/ (?:ال)?اسعار\S* +(?:زين|حلو|معقول|مناسب|رخيص)\S*/g, " رخيص"],
  [/ وي 60(?= )/g, " v60"],
];
/** With the index, a name half typed is left alone: «be», «bai», «gul» are on
 *  their way to «beach», «bait», «gulf», and each was «أبي» or «أكل», so the
 *  list went empty between two keystrokes. */
export function fromLatin(t: string, index?: SearchIndex): string {
  return !/[a-z]/.test(t) || FILLER_SET.has(t) || SYNONYM_LOOKUP.has(t) || NEAREST[t] || index?.terms.some((x) => x.startsWith(t))
    ? t
    : (SOUND_LOOKUP.get(sounds(t)) ?? SOUND_LOOKUP.get(sounds(t.replace(/^[aei]l(?=...)/, ""))) ?? t);
}
function sounds(t: string): string {
  return t
    .replace(/[ae]h$/, "")
    .replace(/(.)\1+/g, "$1")
    .replace(/kh|5/g, "x")
    .replace(/sh/g, "$")
    .replace(/ch/g, "c")
    .replace(/[gq8]/g, "k")
    .replace(/[7]/g, "h")
    .replace(/6/g, "t")
    .replace(/9/g, "s")
    .replace(/[aeiou23]|y$/g, "");
}

/** «salmiya», «7awally», «fahahil» are areas the guide has, by the English
 *  name on its places; and «museums» is «museum». */
function fromEnglish(t: string, index: SearchIndex): string[] {
  if (!/^(?=.*[a-z])[a-z2-9]{4,}$/.test(t) || SYNONYM_LOOKUP.has(t) || FILLER_SET.has(t)) return [t];
  const bare = (w: string) => sounds(w).replace(/y/g, "");
  const known = index.postings.has(t);
  // «souq sharq» is a place, by its own name.
  if (index.docs.some((d) => d.kind === "place" && tokenize(d.keywords[0]).includes(t))) return [t];
  for (const d of index.docs) {
    const en = d.kind === "area" ? tokenize(d.keywords[0]) : [];
    if (en.length === 1 && (en[0] === t || (!known && bare(t).length > 2 && bare(en[0]) === bare(t)))) return tokenize(d.title);
  }
  const one = t.replace(/s$/, "");
  return [!known && one !== t && (index.postings.has(one) || SYNONYM_LOOKUP.has(one)) ? one : t];
}

/** How many, how old, how long: «لعشرة أشخاص», «عمره ست سنين», «ساعتين». Said
 *  around the question and never what to look for — «ست» prefix-matched
 *  «الستينات», and a boy of six was sent to a palace (23 December). */
const COUNTED =
  /^(?:ال|[ولب])?(?:(?:واحد|وحد|اثن|ثن|ثلاث|اربع|خمس|ست|سبع|ثمان|تسع|عشر)(?:ه|يه|ين|تين)?|اشخاص|شخص(?:ين)?|نفر|انفار|عمر(?:ه|ها|هم|ي)|سن(?:ه|تين|ين|وات)|ساعتين|ساعات)$/;
const NUMBER = /^\p{N}+$/u;
export const isCounted = (t: string) => NUMBER.test(t) || COUNTED.test(t);
/** «زهقان», «طفشانين», «مملين», «ملانة»: bored, however it is said. */
const BORED = /^(?:زهق|طفش|ملل|ممل|ملان|ملي[تن]|ملوا)/;

/**
 * A question's tokens, as every reading below takes them.
 *
 *  - «الساعة ١٢», «عندي ساعة», «كم الساعة» are the hour and «أشتري ساعة» a
 *    watch, and each led with قصر السيف, whose tower has a clock; «بعد
 *    العشا» is when, not dinner.
 *  - «لا تقولين لي الأفنيوز» rules out what follows: «لا» in front of a verb
 *    said to her is a negator, and «لا، أبي بحر» is not one. «ومو غالي», «فما
 *    فيه» are negators with a particle, and «إلا» rules out what follows too.
 *  - Arabic on a Latin keyboard is read by its sounds (fromLatin).
 */
export function queryTokens(query: string, index?: SearchIndex): string[] {
  const raw = tokenize(asRead(query)).map((t) => fromLatin(t, index));
  return raw.flatMap((t, i) => {
    const next = raw[i + 1] ?? "";
    const prev = raw[i - 1] ?? "";
    if (t === "الا" || (t === "لا" && /^ت../.test(next)) || (/^[وف]./.test(t) && NEGATOR_SET.has(t.slice(1)))) return ["مو"];
    if (under(t) === "ساعه" && !raw.some((x) => /^(?:برج|قصر|سيف)$/.test(x))) return [];
    if (/^(?:بعد|عقب|قبل)$/.test(prev) && /^(?:عشا|عشاء|غدا|غداء|فطور|شغل|مدرسه)$/.test(t)) return [];
    // «كبير بالسن», «كبار السن»: an age, and not المسجد الكبير.
    if (/^(?:كبير|كبيره|كبار)$/.test(t) && /^(?:بالسن|سن)$/.test(next)) return [];
    // Home cooking is food, and not a house.
    if (t === "بيت" && prev === "اكل") return [];
    // «آيس لاتيه» is a latte, and «آيس كريم» is not.
    if (t === "ايس" && SYNONYM_LOOKUP.get(next)?.includes("قهوه")) return [];
    return [t];
  });
}

/**
 * The word under one glued particle, for the tables of words the query drops:
 * «بالعيد», «للعيد», «هاليوم», «وعقب», «برمضان», «وأبي». «ب», «ل» and «ف»
 * only in front of four letters or more, or «بعيد» (far) would be «at Eid».
 */
const under = (t: string) => t.replace(/^(?:[بوف]ال|لل|[عه]ال|و(?=.{3})|[بلف](?=.{4}))/, "");
/** Any of a token's readings in a table: as typed, under its particle, and as
 *  the «I» form of the verb it is. A word with a meaning of its own is only
 *  itself — «وناسة» (fun) is not «و» + «ناس» — and two verbs are read only as
 *  typed: «تمر» (dates) is a form of «أمر», and «ياباني» of «أبا». */
const reads = (t: string, set: Set<string>) =>
  set.has(t) ||
  (!SYNONYM_LOOKUP.has(t) && [t, under(t)].some((w) => set.has(w) || formsOf(w).some((f) => set.has(f) && !/^ا(?:مر|با)$/.test(f))));

const isWhen = (t: string) => WHEN_SET.has(t) || WHEN_SET.has(under(t));
const isCompany = (t: string) => COMPANY_SET.has(t) || COMPANY_SET.has(under(t));
/** A token the query drops beside a real word. */
const isFiller = (t: string) => reads(t, FILLER_SET) || isCompany(t) || BORED.test(t) || COUNTED.test(t);
/** «بالكويت», «kuwait» — see readQuery(): the country is where all of it is. */
const isCountry = (t: string) => /^(?:كويت|k[uw]+ai?t|q8)$/.test(under(t));

/** «وين أروح الحين?» — a wish to go out, with nothing to search for. */
const NICE = foldWords(["جديد", "يديد", "مختلف"]);
export function isTopicless(query: string): boolean {
  const raw = queryTokens(query);
  const out = (t: string) => reads(t, GOING_OUT_SET) || isCompany(t) || BORED.test(t);
  return (
    raw.length > 0 &&
    // «شي جديد ما رحت له» asks for somewhere, not for a thing the place must
    // have (23 December). «الجمعة وين نروح» is the day; «سوق الجمعة» has a word
    // more.
    raw.every((t) => isFiller(t) || isWhen(t) || NICE.has(t) || isCountry(t) || under(t) === "جمعه") &&
    // «شنو الجو اليوم» asks about the weather, and «شنو» is no wish there.
    raw.some((t) => out(t) && !(raw.includes("جو") && /^(?:شنو|شلون|كيف)$/.test(t))) &&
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
/**
 * Things people ask for that this guide has nothing like. Asked for, they are
 * the whole of the question, so nothing else in it may answer (answer-order's
 * floor): «أبي أحجز فندق» was the opera house, whose line says «احجز»;
 * «مساج» (a massage) was a prefix of «مساجد» (23 December).
 */
export const NOT_HERE = [
  "مسافة", "كيلو", "كورة", "بادل", "تنس", "ملعب", "جامعة", "جيم", "صالون", "حلاق", "مستشفى", "عيادة", "صيدلية", "بنك", "بنزين", "كراج", "مغسلة",
  "فندق", "فنادق", "مطار", "مساج", "سبا", "مباراة", "مباريات", "أسافر", "سفر", "طيران", "flight", "flights", "hotel", "hotels", "gym", "airport", "أذان", "سلاح", "افراح", "أعراس", "بولينج", "bowling", "بوفيه",
  // Other countries: «أحسن مكان في تركيا».
  "تركيا", "دبي", "بحرين", "سعودية", "قطر", "لندن", "مصر", "عمان", "إمارات", "لبنان", "عراق", "أردن", "رياض", "مكة", "جورجيا",
  // …without the «ال» a typed word arrives without: «أماكن في البحرين» was a
  // sea city, «أماكن في مصر» a street. And bowling, spelt the other way.
  "بولينغ",
  // «صيد» is the market's catch, and asked for it is a rod and a jetty.
  "صيد", "أصيد", "حداق", "fishing",
];
export const NOT_HERE_SET = foldWords(NOT_HERE);
const NEAREST_LOOKUP = new Map(Object.entries(NEAREST).map(([k, v]) => [normalise(k), tokenize(v)[0]]));
const PHRASES = ELSEWHERE_PHRASES.map((phrase) => phrase.map((w) => tokenize(w)[0]));
/** How many words of an ELSEWHERE_PHRASES name start at `i`; its first word
 *  may carry a particle («بابو حليفة»). 0 when none does. */
export function phraseAt(words: string[], i: number): number {
  const at = PHRASES.find((p) => p.every((x, k) => words[i + k] === x || (k === 0 && declitic(words[i] ?? "").includes(x))));
  return at ? at.length : 0;
}

/** Words that mean one thing when they are the whole question: «وين أصلي» is
 *  to pray («أكل كويتي أصلي» is original), and «المباركية» is the souq, not
 *  the tea houses in it. */
const ALONE = new Map([["اصلي", ["مسجد"]], ["مباركيه", ["سوق", "مباركيه"]]]);

/** A word the reading can place as it stands: an index term, or in a table. */
function known(t: string, index: SearchIndex): boolean {
  return t.length > 1 && (index.postings.has(t) || SYNONYM_LOOKUP.has(t) || REWRITE_LOOKUP.has(t) || NEAREST_LOOKUP.has(t) || isFiller(t) || isWhen(t));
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
 * Whether a misspeltKey() reading is a GUESS at another word rather than the
 * typed word read another way. One letter added or lost is a typo or an
 * inflection («رخيصة», «نتعشا»), and so is a swapped final vowel letter or a
 * swapped verb prefix («يسهر» for «اسهر»). One letter swapped anywhere else
 * is usually a different word: «بلاج» read as «بلاش» (free) sent the beach
 * question to a mosque, «شاهي» was «شاطي», «كبار» was «كباب» (2 December,
 * 19 of 24 mid-word swaps in 4,793 measured turns were wrong). So it is not
 * read at all: until 23 December it was offered under «ما عندي … بالضبط»,
 * and «بشوت» (cloaks) was a house, on «بيوت».
 */
const KEYS = ["ضصثقفغعهخحجد", "شسيبلاتنمكط", "ئءؤرىةوزظ"];
function isGuess(typed: string, key: string): boolean {
  if (typed.length !== key.length || typed === key) return false;
  // Two letters swapped are the word itself: «مطمع».
  if ([...typed].sort().join() === [...key].sort().join()) return false;
  const i = [...typed].findIndex((c, k) => c !== key[k]);
  if (i === typed.length - 1 && /[اهيوةى]/.test(typed[i]) && /[اهيوةى]/.test(key[i])) return false;
  if (i === 0 && /[انيت]/.test(typed[0]) && /[انيت]/.test(key[0])) return false;
  // The next key along is the thumb's, not another word: «متحق», «مطعن». None
  // of the wrong swaps measured on 2 December is one.
  return !KEYS.some((row) => row.includes(typed[i]) && row.includes(key[i]) && Math.abs(row.indexOf(typed[i]) - row.indexOf(key[i])) === 1);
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
function misspeltKey(token: string, index: SearchIndex): string {
  if (token.length < 4 || index.postings.has(token) || synonymsOf(token).length) return token;
  if (declitic(token).some((t) => index.postings.has(t) && !isFiller(t))) return token;
  if (index.terms.some((t) => t.startsWith(token))) return token;
  for (const key of SYNONYM_LOOKUP.keys()) {
    if (key.length >= 4 && editDistance(token, key, 1) <= 1 && !isGuess(token, key)) return key;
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
  let raw = queryTokens(query, index)
    .flatMap((t) => fromEnglish(t, index))
    .flatMap((t) => splitGlued(undouble(t, index), index))
    .filter((t) => !isWhen(t));
  // «al» is half a name beside the rest of one («Souq Al-Mubarakiya»), and
  // «the» beside anything else («3ala al ba7ar»).
  if (raw.length > 1 && !raw.some((t) => t !== "al" && /^[a-z]/.test(t) && index.postings.has(t))) raw = raw.filter((t) => t !== "al");
  // «كافيه مفتوح الحين» is open for business; «مكان مفتوح» is open air.
  if (/(^|\s)(?:حين|24|متاخر|ليل|لوقت)(\s|$)/.test(tokenize(query).join(" "))) raw = raw.filter((t) => !/^(?:مفتوح|مفتوحه)$/.test(t));
  // A negator and the want words after it stay for the loop below, which
  // reads them; filler beside them goes.
  const meaningful = raw.filter((t, i) => !isFiller(t) || (reads(t, WANT_SET) && NEGATOR_SET.has(raw[i - 1] ?? "")));
  if (meaningful.length) raw = meaningful;
  // A place's whole tag names it too: «طلعة» is جسر الشيخ جابر's, and
  // audit:search measured it unreachable once titles alone were kept.
  else if (raw.length !== 1 || !index.docs.some((d) => tokenize(d.title).includes(raw[0]) || (d.kind === "place" && d.keywords.some((k) => tokenize(k).join() === raw[0])))) raw = [];
  /* Half a name is a word to search only beside its other half: «الكويت» in
   * «أبراج الكويت», «الجمعة» in «سوق الجمعة». Beside anything else it is where
   * all of it is, or a day — «بالكويت» led with the one place whose prose
   * says it, and «ما عندي «الكويت» بالضبط» was said in front of a burger
   * (23 December, 55 of 561 questions name the country). */
  if (raw.length > 1) {
    const all = raw;
    raw = raw.filter((t) => {
      if (!isCountry(t) && under(t) !== "جمعه") return true;
      return index.docs.some((d) =>
        [d.title, d.area ?? "", d.kind === "place" ? d.keywords[0] : ""].some((n) => {
          const name = tokenize(n);
          return name.some((x) => x.startsWith(t)) && all.some((o) => o !== t && variantsOf(o).some((v) => name.includes(v)));
        })
      );
    });
  }
  /* Guests are who is coming, when something else is asked for: «عندي ضيوف
   * وين أعشيهم» is dinner, and «ضيوف… يشوفون تراث الكويت» was the towers
   * under «ما عندي «تراث»» (23 December). Alone, they are shown the sights. */
  const topic = raw.filter((t) => !/^(?:ضيوف|ضيف|خطار|سياح|سواح|سايح|زوار|اجنبي|اجنبيه|اجانب)$/.test(under(t)));
  if (raw.length) raw = topic.length ? topic : ["سياح"];
  if (raw.length === 1) raw = ALONE.get(under(raw[0])) ?? raw;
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
    while (j < raw.length && reads(raw[j], WANT_SET)) j++;
    if (j >= raw.length) break;
    const unwanted = raw[j];
    /* «ما يكون حر عليهم» asks for the cool. The indoor places are the ones
     * that carry «حر» (SETTING_WORDS), so read like any other word it pushed
     * every one of them down and sent children to an island at noon in July
     * (23 December). */
    if (/^(?:حر|حار|[انتي]حتر|شمس|رطوبه|غبار)$/.test(unwanted)) {
      kept.push("مكيف", "داخلي");
      i = j;
      continue;
    }
    // «قهوة بس مو كافيهات شارع الخليج»: a whole name rules out that place, and
    // not every café.
    const name = index.docs.findIndex((d) => {
      const n = tokenize(d.title);
      return d.kind === "place" && n.length > 1 && n.every((x, k) => raw[j + k] === x);
    });
    if (name >= 0) {
      pushedDown.add(name);
      i = j + tokenize(index.docs[name].title).length - 1;
      continue;
    }
    for (const v of variantsOf(unwanted)) {
      for (const { term, boost } of candidates(v, index)) {
        if (boost < 0.95) continue; // exact or glued; a guess must not exclude anything
        for (const { docIndex } of index.postings.get(term) ?? []) pushedDown.add(docIndex);
      }
    }
    kept.push(...([unwanted, ...formsOf(unwanted)].map((t) => ANTONYM_LOOKUP.get(t)).find(Boolean) ?? []));
    i = j;
  }
  // The word as typed is kept beside its reading: it is what the answer
  // quotes and what a hit's `tokens` name.
  const typed = kept;
  const nearest = kept.map((t) => [t, ...declitic(t)].map((x) => NEAREST_LOOKUP.get(x)).find(Boolean));
  raw = kept.map((t, i) => nearest[i] ?? misspeltKey(t, index));
  const guess = new Set(raw.flatMap((_, i) => (nearest[i] ? [i] : [])));

  const elsewhere = (t: string) => ELSEWHERE_IN_KUWAIT.has(t) && !index.postings.has(t);
  if (raw.some((t) => [t, ...declitic(t)].some(elsewhere))) return null;
  if (raw.some((_, i) => phraseAt(raw, i))) return null;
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
          } else if ((boost >= CONFIDENT && guess.has(at)) || /^[a-z]/.test(token) || (ownName(docIndex, term) && term[0] === token[0])) {
            // A Latin word read loosely («musuem», «aveneus», «fahahil»), or
            // a name two letters off («فيلچا»), is a guess too: offered and
            // owned up to, as it was before answerOrder's floor. Not by
            // another first letter: «إيراني» was الخيران (23 December).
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
