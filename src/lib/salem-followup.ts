/**
 * What a short reply to سالم means — the chat's memory, in the free build.
 *
 * Every message used to be a new search. «قهوة» answered with eight cafés,
 * and then «أرخص» searched for the word «أرخص» on its own, «غيره» found
 * nothing, and «وين بالضبط؟» was read as a question about the word «وين». A
 * person in a chat answers the last thing said; the chat answered nothing it
 * had said.
 *
 * So a message is read against the last answer first:
 *
 *  - «أرخص», «داخلي», «للعيال», «بس على البحر» narrow it: the words are added
 *    to the last question and it is asked again — and the answer stays inside
 *    the places the last one found (`withinAnswer`). `answerOrder` already
 *    knows what «أرخص» and «بالليل» mean for the order, so nothing here
 *    re-ranks.
 *  - An area name — «السالمية», «بحولي» — narrows it to that area.
 *  - «غيره», «شي ثاني» shows the next places of the same answer, never the
 *    same eight twice.
 *  - «الثاني», «رقم ٣», «أحسن واحد» picks one of the places on screen; «وين
 *    الثاني؟» says where it is.
 *  - «وين بالضبط؟», «الموقع» answers where — for the place the visitor is
 *    pointing at, or the first one.
 *  - «نظيف؟», «عندهم برجر؟», «تاريخه» ask for nothing new and point at the
 *    place: they are about it (23 December).
 *  - Anything else is a new question, and the memory starts again.
 *
 * And a message that is not about places at all is not searched (8 October,
 * read off what the live chat answered while the agent was out of credits):
 * «السلام عليكم» answered «جرّب قصر السلام», «مين أنت؟» a bridge, «شكراً» and
 * «هلا» «ما لقيت شي» — and the «ما لقيت» wiped the memory, so the chips under
 * the answer the visitor had just thanked him for then led somewhere else
 * («وين بالضبط؟» under four cafés → the Grand Mosque). Greetings, thanks,
 * «مين أنت», «شنو تقدر تسوي», goodbyes and «تمام» are `social`, answered in
 * words and never touching the memory; a greeting in front of a question is
 * taken off it and answered first (`opener`); a follow-up with nothing to
 * follow, or «قريب مني» from a page that does not know where you are, is
 * `ask`.
 *
 * Deliberately narrow. A long sentence is a new question even when it starts
 * like a follow-up, because guessing that «أبي مطعم بحري» narrows «قهوة» would
 * answer a question nobody asked. A short reply is the only thing this reads:
 * one whose every word the lists below know, or one that names nothing new.
 *
 * Imports the search's own `normalise`, so a word is folded here exactly as
 * the index folds it. That makes this module part of the search chunk —
 * SalemChat loads it with the index, never up front.
 */
import type { Place } from "@/lib/places";
import { COMPANY_WORDS, foldWords, fromLatin, isCounted, isTopicless, normalise, tokenize, variantsOf } from "@/lib/search";
import { readAsks } from "@/lib/answer-order";
import { asksFact, factAsked, type FactAsked } from "@/lib/answer-wants";
import { isKuwaitNight, isSummerMonth } from "@/lib/kuwait-time";
import { PLACES_COUNT, countAr, toArabicDigits } from "@/lib/place-kit";
import {
  OPENERS,
  SILENT,
  socialAct,
  socialFrame,
  splitWords,
  wholeAct,
  type Opener,
  type SocialAct,
} from "@/lib/social";

/* The social table and the part of Kuwait a question names moved out on
 * 8 October, so /search reads both the same way: social.ts, and
 * `elsewhereNamed` in answer-order.ts. Re-exported here so the chat and the
 * fixture generator keep their imports. */
export type { Opener, SocialAct };
export { elsewhereNamed } from "@/lib/answer-order";

/** What the chat remembers about its last answer. */
export interface ChatContext {
  /** The question that answer was for — refinements included. */
  query: string;
  /** Every place that answer found, in its order (up to 40). */
  ranked: string[];
  /** Those already put on screen, across «غيره» turns. */
  seen: string[];
  /** The ones on screen in the latest turn. */
  shown: string[];
  /**
   * The list before an area cut it, kept while the answer stays in an area:
   * «مطعم» → «السالمية» → «حولي» filtered the Salmiya list for Hawalli and said
   * «ما عندي منها شي بحولي», which was false (December). Optional, so a memory
   * kept from before it existed still reads.
   */
  wide?: string[];
}

/*
 * Three more kinds, 14 October, off a replay of the free chat in which each
 * of these was searched: «كم مكان فيه؟» opened the first place, «الخامس»
 * under four cafés answered with a souq, and «مو هذي» — narrowed by the word
 * «مو» — gave the same eight beaches back.
 *
 *  - `count`: «كم مكان فيه؟», «كم عددهم؟» — how many the last answer found,
 *    or the catalogue holds when nothing is on screen.
 *  - `beyond`: a position past the end of what is on screen; `at` is the
 *    number asked for, counted from one.
 *  - `reject`: «مو هذي», «ما عجبني», «ما أبي بحر» — a «no» to the answer. The
 *    answer stays, and he asks what instead.
 *
 * And `pick` carries `price` when the question was «كم سعره؟»: the catalogue
 * holds a price band, not a price, and the answer says so. `what` names the
 * fact asked for («متى يفتح؟» → hours), for the day the guide holds it.
 */
export type FollowUp =
  | { kind: "new"; query: string; opener?: Opener }
  | { kind: "refine"; query: string; added: string; area?: string; opener?: Opener }
  | { kind: "more"; opener?: Opener }
  | { kind: "pick"; slug: string; price?: true; about?: "facts"; what?: FactAsked; asked?: string; opener?: Opener }
  | { kind: "where"; slug: string; opener?: Opener }
  | { kind: "count"; all?: true; opener?: Opener }
  | { kind: "beyond"; at: number; opener?: Opener }
  | { kind: "reject"; opener?: Opener }
  | { kind: "social"; act: SocialAct; opener?: Opener }
  | { kind: "ask"; what: "subject" | "area"; opener?: Opener };

/** Words that carry nothing: «أبي واحد يكون…», «طيب», «لو سمحت», «عندك…؟». */
const FILLER = foldWords([
  "ابي", "ابيه", "ابيها", "ابيهم", "ابغى", "ابا", "بغيت", "نبي", "عطني", "عطيني", "وريني", "شي", "شيء", "مكان", "واحد", "وحده", "يكون",
  "تكون", "فيه", "في", "هذا", "هذي", "هذاك", "طيب", "اوكي", "اوك", "ok", "يعني", "و", "بس", "حلو", "زين", "عن",
  "على", "ع", "ال", "انا", "احنا", "لو", "سمحت", "تكفى", "ممكن", "شنو", "شو", "ايش", "عاد", "هم", "كذا",
  "اذا", "يا", "سالم", "الله", "يخليك", "لي", "لنا", "حق", "مال", "عندك", "عندكم", "يوجد", "موجود", "موجوده",
  // «مافيه…؟» typed as one word: the question about what there is (THERE_IS).
  "مافيه", "مافي", "ماعندك", "ماعندكم",
  // Small words beside a follow-up, December: each one made «مع العيال», «أرخص
  // شوي», «نفس الشي بس للعيال» a new search of the word left over. «وش», «انت»
  // let «وش رايك» and «انت اختار» reach BEST; the English ones «where is it».
  "مع", "شوي", "شويه", "من", "منهم", "منها", "نفس", "الشي", "يم", "عند", "وش", "انت", "is", "it", "the", "a",
  "please", "one",
  // «منو أحسن واحد فيهم», «ورني الباقي», «أي واحد حق العوائل؟» (23 December).
  "ورني", "ورينا", "فيهم", "بينهم", "منو", "منهو", "اي", "ايهم", "انهو", "قسم", "احد", "الجو", "هناك", "show", "me",
  "هل", "نفسه", "نفسها", "مثل", "تقريبا", "do", "does", "they", "have", "has", "any", "what", "about", "now", "there", "which",
]);

/** «غيره» — the next places of the same answer. */
const MORE = foldWords([
  "غيره", "غيرها", "غيرهم", "غير", "ثاني", "ثانيه", "ثانين", "زود", "اكثر", "باقي", "كمان", "المزيد", "مزيد",
  "خيارات", "اقتراحات", "بدايل", "بديل",
  // «شي مثله», «غيري الأماكن», «بدّلي».
  "مثله", "مثلها", "مثلهم", "زيه", "غيري", "غيروا", "بدل", "بدلي",
]);

/** «وين بالضبط؟» — where, for the place being pointed at. */
const WHERE = foldWords([
  "وين", "وينه", "وينها", "وينهم", "موقع", "الموقع", "موقعه", "موقعها", "لوكيشن", "اللوكيشن", "طريق",
  "الطريق", "بالضبط", "مكانه", "مكانها", "خريطه", "الخريطه", "العنوان", "عنوانه", "هو", "هي",
  // «وين صايرين؟», «ودني له».
  "صاير", "صايره", "صايرين", "موقعهم", "مكانهم", "ودني", "وديني", "ودونا",
]);

/**
 * «الثاني», «رقم ٣» — one of the places on screen, by its position. To the
 * tenth by name and to forty by number (an answer holds up to forty), so a
 * position past the end of what is on screen is read as one — `beyond` —
 * rather than searched: «رقم ٩» under eight places, and «الخامس» under four,
 * each went to the search and came back with a stranger (14 October).
 */
const ORDINALS = new Map<string, number>([
  ...["الاول", "اول", "اولها", "الاولى"].map((w) => [normalise(w), 0] as const),
  ...["الثاني", "الثانيه", "ثانيها"].map((w) => [normalise(w), 1] as const),
  ...["الثالث", "الثالثه", "ثالث", "ثالثها"].map((w) => [normalise(w), 2] as const),
  ...["الرابع", "الرابعه", "رابع"].map((w) => [normalise(w), 3] as const),
  ...["الخامس", "الخامسه", "خامس"].map((w) => [normalise(w), 4] as const),
  ...["السادس", "السادسه", "سادس"].map((w) => [normalise(w), 5] as const),
  ...["السابع", "السابعه", "سابع"].map((w) => [normalise(w), 6] as const),
  ...["الثامن", "الثامنه", "ثامن"].map((w) => [normalise(w), 7] as const),
  ...["التاسع", "التاسعه", "تاسع"].map((w) => [normalise(w), 8] as const),
  ...["العاشر", "العاشره", "عاشر"].map((w) => [normalise(w), 9] as const),
  ...Array.from({ length: 40 }, (_, i) => [String(i + 1), i] as const),
]);
// «اخترت/قصدي/غلطت» (December): «خلاص اخترت الأول» and «قصدي الثاني» were
// searched for the verb. «ولا/او» join two positions, «الأول ولا الثاني؟», and
// the earlier one is the pick; being here they are never peeled to «لا».
const ORDINAL_FILLER = foldWords([
  "رقم", "المكان", "اللي", "الي", "خلنا", "ناخذ", "نروح", "ابي", "ودي", "هذا", "واحد", "اخترت", "باخذ", "قصدي",
  "اقصد", "غلطت", "خلاص", "ولا", "والا", "او", "اقول", "لك", "لج", "خل",
  // «خلاص بروح الثاني», «رجعني للأول», «شنو كان الأول؟».
  "اروح", "بروح", "بنروح", "بناخذ", "بجرب", "نجرب", "رجعني", "رجعيني", "ارجع", "نرجع", "كان", "كانت",
]);
/**
 * «اللي بعده», «اللي قبله» — the next or the previous card from the one being
 * pointed at. Searched, «التالي» was read as «غالي» and «اللي» as «لي».
 */
const NEXT = foldWords(["بعده", "بعدها", "التالي", "الجاي", "next"]);
const PREV = foldWords(["قبله", "قبلها", "السابق", "previous"]);
/** «رقم اثنين» — a number said in words, read only after «رقم». */
const CARDINAL = new Map([
  ...["واحد"].map((w) => [normalise(w), "1"] as const),
  ...["اثنين", "ثنين", "ثنتين"].map((w) => [normalise(w), "2"] as const),
  ...["ثلاثه", "ثلاث"].map((w) => [normalise(w), "3"] as const),
  ...["اربعه", "اربع"].map((w) => [normalise(w), "4"] as const),
  ...["خمسه", "خمس"].map((w) => [normalise(w), "5"] as const),
]);
const RAQM = normalise("رقم");
const THESE = normalise("هذول");
/** «وين» on its own — see readFollowUp. */
const WHERE_ALONE = normalise("وين");
const LAST = foldWords(["الاخير", "الاخيره", "اخر", "اخرها"]);
/**
 * «أحسن واحد» is the first place: the answer's order IS its best guess. It was
 * searched for the words «أحسن واحد» and answered with a souq.
 */
const BEST = foldWords([
  "احسن", "الاحسن", "افضل", "الافضل", "احلى", "الاحلى",
  // «اختار لي», «شنو تنصح؟», «وش رايك؟» ask him to choose (December): each was
  // searched, and «اختار لي» answered with a mall.
  "اختار", "اختر", "اختارلي", "تنصح", "تنصحني", "نصيحتك", "رايك", "شرايك", "احسنهم", "افضلهم", "اشهر",
]);
/**
 * «كم سعر الأول؟» is the first place, and its card says the price band — the
 * catalogue has no prices, so a card is all an honest answer can show. It was
 * searched for «سعر» and answered with a bridge.
 */
const PRICE = foldWords(["كم", "بكم", "سعر", "سعره", "سعرها", "اسعار", "الاسعار", "اسعاره", "اسعارها", "السعر",
  // «كم أدفع؟», «كم يكلف؟»: what it costs, too.
  "ادفع", "ندفع", "يكلف", "يكلفون"]);
/** «أسعارهم شلون؟». */
const HOW = foldWords(["شلون", "كيف"]);
/**
 * «قريب مني», «وين أقرب واحد». The page does not know where the visitor is —
 * on purpose, it never asks for a position — so the only honest answer is a
 * question back. Searched, «قريب مني» answered with a Friday market.
 */
const NEAR = foldWords(["قريب", "قريبه", "اقرب", "الاقرب", "جنبي", "حذالي", "near", "nearby", "closest", "nearest"]);
const NEAR_FILLER = foldWords(["مني", "منا", "عندي", "عندنا", "بيتي", "لبيتي", "بيتنا", "لبيتنا", "me", "us"]);

/**
 * Words that narrow an answer. «مو غالي» is two of them: the negator travels
 * with the word for dear, and `answerOrder` reads the pair. «قريب» is not one:
 * the order cannot know what is near (see NEAR). The negators are here so that
 * «وما»/«ومو» lose their «و» (`known`); a negator on its own narrows nothing
 * — see NEGATORS_CHAT.
 */
const REFINERS = foldWords([
  // the price
  "رخيص", "رخيصه", "ارخص", "اقتصادي", "ميزانيه", "بلاش", "غالي", "مو", "ما", "مب",
  // inside or out
  "داخلي", "داخل", "مكيف", "مكيفه", "مسكر", "برا", "بره", "خارجي", "مكشوف",
  // who with
  "عيال", "للعيال", "لعيال", "اطفال", "للاطفال", "صغار", "عائلي", "عائليه", "عايلي", "عائله", "عايله", "شباب",
  "للشباب", "بنات", "ربع", "الربع", "للربع", "شخصين", "زوجتي", "رومانسي",
  // the kind of outing
  "هادي", "هادئ", "هاديه", "زحمه", "رايق", "فخم", "بحر", "البحر", "عالبحر", "بالبحر", "شاطئ", "منظر",
  // the hour
  "ليل", "بالليل", "الليله", "سهره", "عشا", "غدا", "فطور", "ريوق", "الصبح", "العصر", "الحين", "باجر", "الويكند",
  // December: «أبي أتغدى» → «كويتي», and the hours after sunset, were searched alone.
  "كويتي", "كويتيه", "المغرب", "مغرب", "الغروب", "بدري", "الظهر", "عوائل",
  // Who is coming. The search drops these words (COMPANY_WORDS) and orders the
  // topic as it is, so «مطعم» → «مع زوجتي» narrows instead of searching the
  // one word it has no posting for (U16).
  ...COMPANY_WORDS,
]);

/**
 * Spellings of a word the lists know (December, U03, U19): a comparative, a
 * misspelling, the «ج» said for «ك», English. Each one failed the every-word
 * test and was searched alone — «الأغلى» through the index's own fuzz became
 * «اهلي», and answered with the family places. Written canonical: variants.
 */
const ALIAS = new Map<string, string>(
  Object.entries({
    غالي: "اغلى",
    هادي: "اهدى هدوء quiet",
    فخم: "افخم",
    بالضبط: "بالظبط بالزبط exactly",
    بكم: "بجم بتشم",
    سعر: "سعرهم اسعارهم price",
    باجر: "باتشر",
    بلاش: "مجاني مجانا مجانيه free",
    ثاني: "تاني",
    غيره: "غيرو more another else other others ghair ghairah",
    وين: "فين wen wain ween",
    وينه: "where wainah weenah",
    الموقع: "location map address makana makanah",
    ارخص: "cheaper cheapest arkhas",
    رخيص: "cheap",
    داخلي: "indoor indoors inside",
    برا: "outdoor outdoors outside",
    للعيال: "kids children",
    عائلي: "family",
    الاول: "first",
    الثاني: "second التاني",
    الثالث: "third",
    الرابع: "fourth",
    الخامس: "fifth",
    الاخير: "last",
    احسن: "best",
    خيارات: "options",
    اقرب: "closer nearer",
    عندهم: "3ndhom 3endhom",
  }).flatMap(([to, from]) => from.split(" ").map((w) => [normalise(w), normalise(to)] as const))
);
/** A particle glued to a word, peeled only when what is left is a word the
 *  lists know: «العيال», «ببلاش», «لشخصين», «وأرخص». «و» first, so
 *  «والثاني» is «الثاني» and not «ثاني» (another). */
const CLITICS = ["و", "بال", "وال", "لل", "عال", "ال", "ب", "ل", "ع"];

/**
 * «كم مكان فيه؟», «كم عددهم؟», «عدد الأماكن» — a count. It needs a word for
 * what is counted: «كم» alone, and «كم سعره؟», stay price questions (PRICE).
 */
const COUNT_ASK = foldWords(["كم", "عدد", "العدد", "عددهم", "عددها"]);
const COUNT_NOUN = foldWords([
  "مكان", "اماكن", "الاماكن", "واحد", "عدد", "العدد", "عددهم", "عددها", "خيار", "خيارات", "نتيجه", "نتايج", "نتائج",
  "محل", "محلات",
]);
const COUNT_WORDS = foldWords(["لقيت", "طلع", "طلعت", "كلها", "كلهم", "بالكل", "تقريبا"]);

/**
 * A «no» to the answer, and the words it is said with. A negator reads with
 * the next word that says something (wants and fillers skipped):
 *
 *  - «غالي» → the pair stays, because `answerOrder` reads «مو غالي» itself;
 *  - «برا», «داخلي», «زحمة» → their opposite, so «مو برا» is «داخلي» — read
 *    as a narrowing by the word, it was narrowed TO the outdoors;
 *  - anything else, and nothing at all — «مو هذي», «ما أبي», «ما عجبني»,
 *    «مو قهوة», «ما أبي بحر» — is `reject`, when it is the whole message.
 *
 * «مو» and «ما» were in REFINERS for «مو غالي», so on their own they were a
 * narrowing by nothing, and «مو هذي» gave the same eight beaches back.
 * «ولا» is not one: it is «or», and is never peeled to «لا».
 */
const NEGATORS_CHAT = foldWords(["مو", "ما", "مب", "مش", "موب", "مهوب", "لا"]);
/** Skipped between a negator and what it negates: «ما أبي أروح البحر». */
const WANT = foldWords(["ابي", "ابغى", "ابا", "نبي", "نبغى", "ودي", "بغيت", "اروح", "نروح", "اطلع", "نطلع"]);
/** What a «no» says after its negator, and needs nothing after it. */
const NOT_THIS = foldWords([
  "هذا", "هذي", "هذاك", "هذيك", "هذول", "هذولا", "هاذي", "هاذا", "ذا", "ذي", "اللي", "الي", "كذا", "عجبني",
  "هذيل", "هذيلا", "يعجبني", "عاجبني", "عجبتني", "تعجبني", "عاجبتني", "حبيته", "حبيتها", "احبه", "احبها", "ابيه", "ابيها", "ابيهم",
  "ابغاه", "ابغاها", "حلو", "حلوه", "زين", "زينه", "صح", "مناسب", "مناسبه", "يصلح", "ينفع",
]);
/** «غلط», «خايس» — a «no» with no negator. */
const WRONG = foldWords(["غلط", "خطا", "سيء", "سيئ", "سيئه", "خايس", "خايسه", "زفت", "بايخ", "بايخه"]);
/** «مو غالي» — the one pair `answerOrder` reads (readAsks, «not dear»). */
const DEAR = foldWords(["غالي", "غاليه", "مكلف"]);
/** A word that a negator turns into another narrowing. */
const OPPOSITE = new Map<string, string>([
  ...["برا", "بره", "خارجي", "مكشوف"].map((w) => [normalise(w), "داخلي"] as const),
  ...["داخلي", "داخل", "مكيف", "مكيفه", "مسكر"].map((w) => [normalise(w), "برا"] as const),
  [normalise("زحمه"), "هادي"],
  // «مو حر» (U27) was a «no» to the answer.
  ...["حر", "حار", "شمس"].map((w) => [normalise(w), "داخلي"] as const),
]);
/**
 * «ما فيه…؟», «ما في…؟», «ما عندك…؟» — a question about what there is, not
 * a «no»: its «ما» says nothing and is dropped before anything reads it. «ما
 * فيه شي بالسالمية؟» after an answer was searched whole and found nothing.
 */
const THERE_IS = foldWords(["فيه", "في", "عندك", "عندكم", "يوجد", "موجود"]);
const MA = normalise("ما");

type Negation = { kind: "none" | "keep" | "reject" } | { kind: "swap"; words: string[] };
const NO_NEGATION: Negation = { kind: "none" };

/** What the negators in a short reply do — see NEGATORS_CHAT. */
function readNegation(words: string[], topic: Set<string>): Negation {
  if (!words.some((w) => NEGATORS_CHAT.has(w))) return { kind: "none" };
  const says = (w: string) => !FILLER.has(w) && !WANT.has(w) && !NEGATORS_CHAT.has(w) && !/^(?:ولا|او)$/.test(w);
  const out: string[] = [];
  let swapped = false;
  for (let k = 0; k < words.length; k++) {
    const w = words[k];
    if (!NEGATORS_CHAT.has(w)) {
      out.push(w);
      continue;
    }
    let n = k + 1;
    while (n < words.length && !NOT_THIS.has(words[n]) && !says(words[n])) n++;
    const next = words[n];
    if (next !== undefined && DEAR.has(next)) {
      out.push(w);
      continue;
    }
    const opposite = next === undefined ? undefined : OPPOSITE.get(next);
    if (opposite) {
      out.push(opposite);
      swapped = true;
      k = n;
      continue;
    }
    // A «no»: only when nothing after it asks for something else — «ما أبي
    // بحر، أبي مطعم» is a question, and is read as one.
    const after = words.slice(n + 1).filter((x) => says(x) && !NOT_THIS.has(x));
    // …or something was asked for before it: «أقصد مطعم مو كافيه». The topic
    // of the answer said again is not that («القهوة مو حلوة»).
    const before = out.filter((x) => says(x) && !known(x) && !topic.has(bareWord(x)));
    return after.length === 0 && before.length === 0 ? { kind: "reject" } : { kind: "none" };
  }
  return swapped ? { kind: "swap", words: out } : { kind: "keep" };
}

/** A message as words, each folded, and the stretch of the TYPED text it came
 *  from — so the part of a question left after its greeting is handed on in
 *  the visitor's own spelling. */
interface Word {
  w: string;
  unit: number;
}
function wordsOf(message: string): { words: Word[]; units: string[] } {
  const units = message.split(/\s+/).filter(Boolean);
  const words: Word[] = [];
  units.forEach((u, unit) => {
    for (const w of splitWords(normalise(u))) words.push({ w, unit });
  });
  return { words, units };
}

/**
 * A folded word as the lists spell it: itself when known, its ALIAS, or the
 * known word under one clitic — «وللعيال» is «للعيال», «الأرخص» «أرخص».
 * Replaces a peel of «و» alone, which left «العيال», «ببلاش», «لشخصين» and
 * every misspelling to be searched (December, U03).
 */
function canon(w: string): string {
  if (known(w)) return w;
  const alias = ALIAS.get(w);
  if (alias) return alias;
  // «غير هالأماكن», «مو هالنوع»: these.
  if (/^هال(?:اماكن|مكان|محلات|محل|مطاعم|مطعم|نوع|انواع|اشياء|شي)$/.test(w)) return THESE;
  // «عندج», «رايج», «لج»: the «ج» said for «ك».
  if (w.length > 1 && w.endsWith("ج") && known(w.slice(0, -1) + "ك")) return w.slice(0, -1) + "ك";
  for (const p of CLITICS) {
    if (w.length - p.length < 2 || !w.startsWith(p)) continue;
    const bare = w.slice(p.length);
    // «بالثاني» is the second one, and «ثاني» another.
    if (/^(?:بال|وال|لل)$/.test(p) && ORDINALS.has("ال" + bare)) return "ال" + bare;
    if (known(bare)) return bare;
    const a = ALIAS.get(bare);
    if (a) return a;
  }
  // «3ndhom shisha»: a word on a Latin keyboard, by its sound.
  return fromLatin(w);
}
/** A number said after «رقم» is the number: «رقم اثنين» is «رقم ٢». And
 *  «ثاني واحد» is the second one, where «واحد ثاني» stays «another». */
function positions(ws: string[]): string[] {
  return ws.map((w, k) => {
    if (k > 0 && ws[k - 1] === RAQM && CARDINAL.has(w)) return CARDINAL.get(w)!;
    if (w === SECOND_ANOTHER && ws[k + 1] === ONE) return SECOND;
    return w;
  });
}
function known(w: string): boolean {
  return (
    FILLER.has(w) || MORE.has(w) || WHERE.has(w) || REFINERS.has(w) || ORDINALS.has(w) || LAST.has(w) ||
    BEST.has(w) || PRICE.has(w) || NEAR.has(w) || COUNT_ASK.has(w) || COUNT_NOUN.has(w) || WRONG.has(w) ||
    NOT_THIS.has(w) || NEXT.has(w) || PREV.has(w) || asksFact(w) || FACT_FILLER.has(w) || THEN.has(w) ||
    NEAR_IT.has(w) || CONSTRAIN.has(w) || COMPLAINT.has(w) || FAR.has(w) || FIT.has(w) || JUDGED.has(w) || OUTSIDE_BAD.has(w)
  );
}
function words(message: string): string[] {
  return splitWords(normalise(message)).map(canon);
}
const SECOND_ANOTHER = normalise("ثاني");
const SECOND = normalise("الثاني");
const ONE = normalise("واحد");

/*
 * What the guide does not hold about a place — its hours, bookings, parking,
 * phone (December, U01) — is read by answer-wants.ts, the same for the chat and
 * for /search. «متى يفتح؟» under an answer was searched for «متى يفتح» and
 * replaced the list with a museum. It is about the place pointed at; the line
 * said for it is the owner's (2 December, FACT_NOTE). These are the small words
 * beside it.
 */
const FACT_FILLER = foldWords(["متى", "اقدر", "نقدر", "تقدر", "يبيله", "يبي", "يبيلها", "لهم", "له", "لها", "الساعه", "ساعه", "كم",
  "عندهم", "عنده", "الحين", "اليوم", "باجر", "للحين", "الجمعه", "السبت", "الويكند", "يوم", "لاي", "متاخر", "شلون"]);
/** «وبعدين؟», «وعقبها؟» — what next, a new wish to go out (U10). */
const THEN = foldWords(["بعدين", "عقبها", "عقب", "عقبه"]);
/** «قريب منه», «حواليه» — near the place on screen (U23). */
const NEAR_IT = foldWords(["منه", "منها", "حواليه", "حواليها", "جنبه", "جنبها", "يمه", "يمها"]);
/** «بدون شيشة», «بلا شيشة» — a constraint, never a «no» to the answer (U27). */
const CONSTRAIN = foldWords(["بدون", "بلا"]);
/** «شيل», «اشطب», «احذف»: take something said off the question. */
const UNSAY = foldWords(["شيل", "اشطب", "احذف"]);
/**
 * What «بدون» can take out of an answer: a thing a place has. Measured on the
 * corpus: «بدون مشي» for a mother who cannot walk narrowed a park list to the
 * fairground, so a «بدون» before anything else stays as it was.
 */
const WITHOUT_THING = foldWords(["شيشه", "زحمه", "ناس", "دخان", "تدخين", "حجز", "موسيقى", "اغاني", "اطفال", "عيال"]);
const OTHER_THAN = normalise("غير");
/** «غالي علي», «وايد غالي», «كلهم غاليين» — a complaint, read as «أرخص» (U27);
 *  it was read as a narrowing TOWARD dear. */
const COMPLAINT = foldWords(["علي", "علينا", "وايد", "مره", "حيل", "كلهم", "كلها", "شكله", "شكلها", "شكلهم", "يبين"]);
/** «بعيد», «كم يبعد؟» — the page does not know where anyone is (U27). */
const FAR = foldWords(["بعيد", "بعيده", "بعيدين", "يبعد", "تبعد", "far"]);
/** A word before an area that only points at it: «صوب السالمية» (U08), «شي
 *  أقرب للسالمية». */
const AREA_LEAD = foldWords(["صوب", "جهه", "عند", "يم", "منطقه", "وسط", "حوالين", "قريب", "قريبه", "اقرب", "near", "in"]);
/** Areas said another way (U29, U19). «الديرة» for مدينة الكويت waits for the
 *  owner. */
const GUIDE = foldWords(["عندك", "عندكم", "بالكل"]);
const CHEAPER = normalise("ارخص");
const AFTER = normalise("بعد");
/** The question a «وبعدين؟» asks: where to go now (answer-order's picks). */
const GO_OUT = "وين نروح";
const COMPANY = foldWords(COMPANY_WORDS);
const KINDS = foldWords([
  "سوق", "اسواق", "مول", "مجمع", "مطعم", "مطاعم", "مقاهي", "كافيهات", "كافيه", "قهوه", "شاطئ", "بحر", "متحف", "مركز",
  "بيت", "حديقه", "برج", "ابراج", "جزيره", "شارع", "قصر", "مسجد", "مدينه", "منتزه", "سمك",
]);
/** Words of a name that say something else on their own: «الكويت», «صباح». */
const NOT_A_NAME = foldWords(["كويت", "كويتي", "صباح", "فن", "سلام", "مجمع", "ثقافي", "معرض", "خضراء", "مزارع"]);
const DEAR_ASK = foldWords(["غالي", "غاليه", "فخم", "راقي", "اغلي", "افخم"]);
const ASKING = foldWords(["شنو", "شو", "ايش", "وش", "ابي", "ابغى", "ابا", "نبي", "بغيت", "عطني", "عطيني", "وريني", "عندك", "عندكم", "فيه"]);
const SOFT = foldWords(["مع", "شوي", "شويه", "من", "منهم", "منها", "نفس", "الشي", "فيهم", "بينهم", "منو", "اي", "ايهم"]);
/** «يصلح للعيال؟» asks for «للعيال». */
const FIT = foldWords(["يصلح", "ينفع", "يناسب", "مناسب", "مناسبه", "يصير"]);
/** «خل نشوف غيرهم». */
const SEE = foldWords(["خل", "خلنا", "خلينا", "نشوف", "اشوف", "شوف", "جيب", "هات"]);
const HAS = foldWords(["فيه", "فيها", "عنده", "عندهم", "في", "يوجد"]);
/** «والجو حر؟», «طيب إذا مطر؟»: what is inside, then. */
const OUTSIDE_BAD = foldWords(["حر", "حار", "مطر", "غبار", "عجاج", "طوز", "رطوبه"]);
const INSIDE = normalise("داخلي");
const GOING = foldWords(["اروح", "نروح", "اطلع", "نطلع"]);
const SEA = foldWords(["بحر", "البحر", "شاطئ"]);
/** A dinner asked for after a coffee is another stop, not a kind of coffee. */
const DINNER = foldWords(["عشا", "غدا"]);
const CAFE = foldWords(["قهوه", "كافيه", "كافيهات", "كوفي", "مقهى", "شاي"]);

/*
 * 23 December, off 190 replies typed under an answer: most were a new search,
 * and threw the list away — «نظيف؟» fetched a beach, «فيه نت؟» a house of
 * mirrors, «والثاني شنو يقدم؟» a hospital. A short reply that asks for nothing
 * new and points at the place is about it, and its card and its line are the
 * answer. The signs of it, read off the folded reply (see the end of
 * readFollowUp).
 */
/** «عندهم», «عليه», «هناك», «هالمكان», «هو»: it, or the people who run it. */
const IT = / (?:و|)(?:(?:عند|علي|في|عن|ل)(?:ه|ها|هم)|هناك|هالمكان|المكان|هو|هي|3e?ndhom|they|there|it) /;
/** Something of its own: «تاريخه», «أكلهم». Listed — «قهوه» ends the same way. */
const ITS = / (?:و|)(?:تاريخ|عمر|اسم|قصت|سالفت|شكل|يميز|اكل|قهوت|خدمت|صاحب|حجم|منيو|طعم|جو|صور|تقييم(?:ات)?|نجوم)(?:ه|ها|هم) | (?:تفاصيل|معلومات|كم نجم(?:ه|)|details|reviews?|rating) /;
/** «يوصلون للبيت؟», «شنو يقدمون؟» — and not «يبون», «يحبون», who are the visitor's. */
const THEY = / (?:و|)ي(?!بون|بغون|ودون|حبون|قولون|فضلون)\S{2,}ون /;
/** …asked whether, when it comes first: «شنو يقدمون؟» asks what. */
const DO_THEY = /^ (?:و|)(?:هل |)ي(?!بون|بغون|ودون|حبون|قولون|فضلون)\S{2,}ون /;
/** «أقدر أدرس فيه؟», «مسموح التصوير؟», «يناسب الكبار؟»: whether it is all right there. */
const CAN = /^ (?:و|)(?:هل )?(?:[انت]قدر|مسموح|ممنوع|لازم|ينفع|يصير|يصلح|يناسب|مناسب(?:ه|)|can|is) /;
/** What somebody who has been would know: «نظيف؟», «الماي بارد؟». */
const SEEN = foldWords([
  "نظيف", "نظيفه", "وسخ", "وسخه", "بارد", "بارده", "كبير", "كبيره", "صغير", "صغيره", "وسيع", "وسيعه", "واسع", "ضيق", "ضيقه",
  "مريح", "مريحه", "امن", "امان", "لذيذ", "لذيذه", "طازج", "طازه", "سريع", "سريعين", "مرتب", "مرتبه", "قديم", "قديمه", "clean",
]);
/** What is thought of it: those, and «حلو؟», «يستاهل؟», which are his to say. */
const JUDGED = new Set([...SEEN, ...foldWords([
  "مشهور", "معروف", "خوش", "يستاهل", "يسوي", "يونس", "زين", "زينه", "حلو", "حلوه", "good", "nice", "worth",
])]);
/** «أي واحد أكبر؟», «منو أنظف؟»: he chooses — the first, as for «أحسن واحد». */
const CHOICE = /^ (?:و|)(?:اي|ايهم|انهو|منو|which) /;
/** «فيه نت؟», «عندهم برجر؟», «أي واحد فيه سينما؟». «في الأفنيوز؟» is where. */
const HAS_IT = /^ (?:و|)(?:هل |اي واحد |احد (?:فيهم |منهم )?|اللي |الي |do they |does it )?(?:فيه|فيها|في(?= (?!ال))|يوجد|have|is there|any) \S| (?:و|)(?:عنده|عندهم|3e?ndhom|have) \S/;
/** Read whole, before the word lists take a part of it for a narrowing: why it,
 *  how long, when, say it again, send it on. */
const ABOUT_IT = [
  /^ (?:و|)ليش(?: (?:هذا|هذي|هالمكان|المكان|بالذات|اخترت(?:ه|يه|ي|)|قلت(?:ه|يه|ي|)|رشحت(?:ه|يه|)|الاول|الثاني|الثالث|يعني))* $/,
  / (?:شنو|وش|ايش) (?:احسن|اطيب|الذ|اشهر|افضل|احلي) (?:شي|طبق|اكله|اكل|طلب) (?:عنده|عندهم|فيه|فيهم)/,
  // «ما أعرف أي واحد أختار»: he chooses, as for «أحسن واحد».
  / (?:اي|ايهم|ايها|شنو|وش)(?: واحد| مكان|) [انت]ختار /,
  / (?:ياخذ|تاخذ|يبيله|يبيلها|يطول|نحتاج) (?:وقت|كم|ساعه)| كم (?:ياخذ|يطول|يبيله) /,
  /^ (?:زحمه|هدوء|هادي) (?:هناك|عندهم|فيه|الحين) $/,
  / [انت]?رسل(?:ه|ها|هم|يه|ي|ي ه|) | [ان]?(?:دز|طرش|شارك)(?:ه|ها|هم|ي|يه|يها|) | (?:مشاركه|share|send) /,
  / (?:شنو|وش|ايش) قلت(?:ي|) |^ (?:لا )?(?:عيد|كرر|اعد)(?:ي|ها|يها|)(?: (?:ما سمعت(?:ك|)|كلامك|الجواب|الكلام|مره ثانيه|مره|ثاني))* $| ما سمعت(?:ك|) | repeat /,
  / (?:ال)?فرق /,
  / (?:احسن|احلي|افضل) وقت |^ (?:متي|اي وقت) (?:اروح|نروح|احسن|احلي|افضل|اييه|اخف)(?: (?:له|لها|لهم|احسن|احلي|زحمه))* $/,
];
/** «وإذا كنا عشرين؟», «لعشرة أشخاص»: who is counted, beside how many. */
const GROUP = /^(?:و|)(?:كنا|احنا|عددنا|(?:ل|)(?:شخص|اشخاص|نفر))$/;
const SUPPOSE = foldWords(["اذا", "واذا", "لو", "ولو", "حق"]);
/** «رحت له قبل», «رحت كل هذي», «الأول جربته»: the others, then. */
const BEEN = /^ (?:(?:رحت|رحنا|رايح|رايحين|زرته|زرتهم|زرناه|مجربه|مجربته|مجربين|جربت|جربته|جربتهم|جربناه|شفته|شفتهم|شايفه|شايفهم|اعرفه|اعرفهم|انا|احنا|له|لها|لهم|لهالمكان|قبل|من|كل|كلهم|كلها|هذي|هذا|هذول|هالمكان|المكان|وايد|مره|مرات|اللي|قلته|اوريدي|اصلا|خلاص|كلنا|(?:و|)الاول|(?:و|)الثاني|(?:و|)الثالث) )+$/;
const BEEN_VERB = / (?:رحت|رحنا|رايح|رايحين|زرته|زرتهم|زرناه|مجربه|مجربته|مجربين|جربت|جربته|جربتهم|جربناه|شفته|شفتهم|شايفه|شايفهم|اعرفه|اعرفهم) /;
const SAME = / (?:كل مره|دايم|دايما|كله) (?:\S+ )*نفس (?:المكان|الاماكن|الشي|المحلات) | نفس (?:المكان|الاماكن|المحلات) (?:كل مره|دايم|دايما) /;
/** «بس هذول؟», «تعرفين شي أحسن؟», «في أحسن؟»: is there more. */
const IS_THERE_MORE = /^ (?:بس (?:هذي|هذول|هذولا|هذيل|هم)|(?:هذي|هذول|هذيل) بس) $| (?:شي|في|فيه|مكان|غيره) (?:احسن|افضل|احلي) $/;
/** «شلون أروح له؟» — the way there. */
const WAY = /^ (?:شلون|كيف|شنو الطريق) (?:[ان]روح|[ان]وصل(?:ه|ها|)|الوصول|اييه|نييه)(?: (?:له|لها|لهم|هناك|المكان|هالمكان|لهالمكان|للمكان|للاول|للثاني|للثالث))* $| how (?:do|can) (?:i|we) (?:get|go) /;
/** «غالي؟», «هالمكان غالي؟» asks what it costs; «غالي», «غالي علي» complains. */
const DEAR_SAID = / (?:و|)غال(?:ي|يه|يين|ين) | (?:expensive|ghali) /;
/** Typed with its mark, either script's, or as English asks: «is it expensive». */
const QUESTION = /[\u061f?]\s*$|^\s*(?:is|are) /i;
/** «ما عندي فلوس», «مفلس»: cheaper, then. */
const BROKE = / (?:ما عند(?:ي|نا) (?:فلوس|بيزات)|(?:مفلس|طفران)\S*|ميزانيتي ضعيفه) /;
const AREA_ALIAS = new Map<string, string>(
  Object.entries({ الري: "الراي راي", "مدينة الكويت": "البلد العاصمه" }).flatMap(([to, from]) => from.split(" ").map((w) => [normalise(w), normalise(to)] as const))
);

/** The longest reply that is read as a follow-up rather than a question. */
const SHORT = 4;
const PLACE = normalise("مكان");
/** A word around a reply that says nothing of its own: «تعرفين», «الحين», «الثالث». */
const small = (x: string) =>
  FILLER.has(x) || FACT_FILLER.has(x) || WHERE.has(x) || ORDINALS.has(x) || ORDINAL_FILLER.has(x) || /^ت\S{2,}ين$/.test(x) || IT.test(` ${x} `);

/** A catalogue area named by the whole of `core` — «السالمية», «بحولي», «في
 *  مدينة الكويت», «صوب السالمية», «وحولي؟», «الراي», «salmiya» — as the
 *  catalogue spells it, or null. */
function areaNamed(core: string[], areas: Map<string, string> | undefined): string | null {
  if (!areas || core.length === 0) return null;
  const said = AREA_LEAD.has(core[0]) && core.length > 1 ? core.slice(1) : core;
  if (said.length > 3) return null;
  const joined = said.map((w) => AREA_ALIAS.get(w) ?? w).join(" ");
  const tries = [joined];
  // «بالسالمية», «لحولي», «وحولي» — a particle glued to the first word.
  const m = joined.match(/^(?:وبال|بال|لل|وال|و|ب|ل)(.+)$/);
  if (m) tries.push(m[1], "ال" + m[1]);
  // «سالمية» for «السالمية», «الشرق» for «شرق».
  tries.push("ال" + joined);
  if (joined.startsWith("ال")) tries.push(joined.slice(2));
  for (const t of tries) {
    const hit = areas.get(AREA_ALIAS.get(t) ?? t);
    if (hit) return hit;
  }
  return null;
}

/** The words that are only a place's name, from the rows the areas came from.
 *  «المركز العلمي فيه أكل؟» under restaurants asks about neither the first of
 *  them nor any of them. */
const NAMES = new WeakMap<Map<string, string>, Set<string>>();

/** The catalogue's areas, folded → as written, for `readFollowUp`. A row may
 *  carry its English name, which is read too: «salmiya» after an answer was a
 *  new search that found nothing (U19). */
export function areaIndex(areaNames: Iterable<string | { areaAr: string; area?: string; nameAr?: string }>): Map<string, string> {
  const map = new Map<string, string>();
  const names = new Set<string>();
  NAMES.set(map, names);
  for (const row of areaNames) {
    if (typeof row !== "string") {
      for (const n of splitWords(normalise(row.nameAr ?? "")).map(bareWord)) {
        if (![n, "ال" + n].some((x) => known(x) || KINDS.has(x) || NOT_A_NAME.has(x))) names.add(n);
      }
    }
    const ar = typeof row === "string" ? row : row.areaAr;
    map.set(splitWords(normalise(ar)).join(" "), ar);
    if (typeof row !== "string" && row.area) {
      const en = splitWords(normalise(row.area)).join(" ");
      if (!map.has(en)) map.set(en, ar);
      const bare = en.replace(/^al[ -]/, "");
      if (!map.has(bare)) map.set(bare, ar);
    }
  }
  return map;
}

/** What the chat knows of a place its answer found: its name's words (without
 *  «ال»), its area, and the words the guide says it with — «عندهم برجر؟»
 *  narrows only when one of them has a burger. */
type Shown = { name: string[]; area: string; says?: Set<string> };
export type OnScreen = Map<string, Shown>;
const bareWord = (w: string) => (w.startsWith("ال") && w.length > 3 ? w.slice(2) : w);
/** Read once per place: the typing help reads a reply for every offer it
 *  checks, at every key. */
const ROWS = new WeakMap<object, Shown>();
export function onScreenIndex(
  rows: (Pick<Place, "slug" | "nameAr" | "areaAr"> & Partial<Pick<Place, "tagsAr" | "highlightsAr" | "descriptionAr" | "shisha">>)[]
): OnScreen {
  return new Map(
    rows.map((p) => {
      const row = ROWS.get(p) ?? {
        name: splitWords(normalise(p.nameAr)).map(bareWord),
        area: p.areaAr,
        says: new Set(tokenize([...(p.tagsAr ?? []), ...(p.highlightsAr ?? []), p.descriptionAr ?? "", p.shisha ? "شيشة" : ""].join(" "))),
      };
      ROWS.set(p, row);
      return [p.slug, row];
    })
  );
}

/** Words of a question taken out when another ask replaces it (U12): «مول» →
 *  «أرخص» → «لا أبي شي فخم» kept «أرخص», and the order still halved the dear
 *  malls. Each group replaces its opposite. */
const ASK_GROUPS: [Set<string>, Set<string>][] = [
  [foldWords(["رخيص", "رخيصه", "ارخص", "اقتصادي", "ميزانيه", "بلاش"]), foldWords(["غالي", "غاليه", "فخم", "راقي"])],
  [foldWords(["داخلي", "داخل", "مكيف", "مكيفه", "مسكر"]), foldWords(["برا", "بره", "خارجي", "مكشوف"])],
  [foldWords(["هادي", "هادئ", "هاديه", "رايق"]), foldWords(["زحمه"])],
];
/** The parts of the day: one said replaces another («باجر الصبح» → «العصر»
 *  asked for both, and the order read no hour at all). */
const PARTS = [
  foldWords(["الصبح", "صبح", "فطور", "ريوق", "بدري"]),
  foldWords(["الظهر", "ظهر", "غدا"]),
  foldWords(["العصر", "عصر"]),
  foldWords(["ليل", "بالليل", "الليل", "الليله", "سهره", "عشا", "المغرب", "مغرب", "الغروب"]),
];
/** Words for how a place feels: not a word a place's own match holds, so a
 *  narrowing by one is left to the order (fitFirst). Read as words, «مطعم» →
 *  «هادي» or «فخم» put a mall first. */
const MOOD = foldWords(["هادي", "هادئ", "هاديه", "رايق", "زحمه", "فخم", "غالي", "رومانسي", "حلو", "زين"]);
/** `query` with the units that say `drop` — or a catalogue area — taken out. */
function withoutWords(query: string, drop: (w: string) => boolean, areas?: Map<string, string>): string {
  const units = query.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (let k = 0; k < units.length; k++) {
    const f = (u: string) => splitWords(normalise(u)).map(canon);
    if (areas && k + 1 < units.length && areaNamed([...f(units[k]), ...f(units[k + 1])], areas)) {
      k++;
      continue;
    }
    const ws = f(units[k]);
    if (ws.length > 0 && (ws.every(drop) || (areas && areaNamed(ws, areas)))) continue;
    out.push(units[k]);
  }
  return out.join(" ");
}
function replacingAsks(query: string, added: string[], areas?: Map<string, string>): string {
  const opposed = new Set<string>();
  for (const [a, b] of ASK_GROUPS) {
    if (added.some((w) => a.has(w))) b.forEach((w) => opposed.add(w));
    if (added.some((w) => b.has(w))) a.forEach((w) => opposed.add(w));
  }
  for (const part of PARTS) {
    if (added.some((w) => part.has(w))) PARTS.filter((o) => o !== part).forEach((o) => o.forEach((w) => opposed.add(w)));
  }
  return opposed.size || areas ? withoutWords(query, (w) => opposed.has(w), areas) : query;
}

/** The owner's line for a fact the guide does not hold (approved 2 December). */
export const FACT_NOTE = (name: string) =>
  `${name}: ما عندي ساعات دوامه ولا رقمه — عندي وصفه وأحسن وقت له، ومكانه على الخريطة تحت.`;

/** …and for a thing nothing here says of it: «فيه شيشة؟», «نظيف؟». The line
 *  about hours was said to those too, and answered nothing (23 December). */
export const UNSAID = (name: string, asked: string) => `${name}: ما أدري${asked && ` إذا ${asked}`} — اللي عندي عنه بصفحته.`;

/** What is said to a question about a place that the guide cannot answer (`about: "facts"`), or null. */
export const factParts = (intent: { about?: string; asked?: string }, place: { nameAr: string }) =>
  intent.about === "facts" ? [{ text: intent.asked === undefined ? FACT_NOTE(place.nameAr) : UNSAID(place.nameAr, intent.asked) }] : null;

export function readFollowUp(
  message: string,
  ctx: ChatContext | null,
  active?: string | null,
  areas?: Map<string, string>,
  screen?: OnScreen
): FollowUp {
  // «فاتح ولا لا؟» asks; its «لا» is no «no».
  const text = message.trim().replace(/\s+(?:ولا|أو|او)\s+لا[\s\p{P}]*$/u, "");
  const { words: all, units } = wordsOf(text);
  if (all.length === 0) {
    // «؟», «👍» — punctuation or an emoji: a nod, never a search. With nothing
    // on screen a thumbs-up was answered «هلا والله!» (14 October).
    return text ? { kind: "social", act: "ok" } : { kind: "new", query: text };
  }

  // What is said to a person, at the front and the back. Every act is noted;
  // only greetings, thanks and «تمام» are taken off a message that goes on to
  // say something else.
  const w = all.map((x) => x.w);
  const whole = wholeAct(w);
  if (whole) return { kind: "social", act: whole };
  const line = (ws: string[]) => ` ${ws.join(" ")} `;
  if (SAME.test(line(w))) return ctx?.shown.length ? { kind: "more" } : { kind: "ask", what: "subject" };
  const frame = socialFrame(w);
  const { lead, trail } = frame;
  let { i, j } = frame;

  // All of it is said to a person: answer that, and read nothing else. Unless
  // it asks: «حلو؟», «زين؟» under an answer is whether the place is.
  if (i >= j && ctx?.shown.length && QUESTION.test(message) && JUDGED.has(w.at(-1)!)) {
    i = 0;
    j = w.length;
  }
  if (i >= j) return { kind: "social", ...socialAct([...lead, ...trail]) };
  // A greeting in front of a question is answered first; a «who» or a goodbye
  // in front of one is not a greeting, and the message is read whole. A «لا» in
  // front is the «no» to the last answer said before what is wanted instead:
  // «لا، أبي مطعم» asks for a restaurant, and «لا مو هذا» is a «no» either way,
  // so it is taken off too and the rest is read.
  const peelable = (acts: SocialAct[]) => acts.every((a) => OPENERS.has(a) || SILENT.has(a));
  if (!lead.every((a) => OPENERS.has(a) || SILENT.has(a) || a === "no")) i = 0;
  if (!peelable(trail)) j = w.length;
  const opener = lead.find((a) => OPENERS.has(a)) as Opener | undefined;
  const withOpener = <T extends FollowUp>(f: T): T => (opener && i > 0 ? ({ ...f, opener } as T) : f);

  // «ما فيه…؟», «ما عندك…؟» — a question about what there is: its «ما» says
  // nothing. Read as a «no», «ما فيه شي بالسالمية؟» after an answer was
  // searched whole and found nothing (14 October).
  const framed = all.slice(i, j);
  const kept = framed.filter(
    (x, k) => !(canon(x.w) === MA && k + 1 < framed.length && THERE_IS.has(canon(framed[k + 1].w)))
  );
  // The question as typed, without the greeting: every typed unit with a word
  // left in it.
  const keptUnits = new Set(kept.map((x) => x.unit));
  const rest =
    i === 0 && j === w.length && kept.length === all.length
      ? text
      : units.filter((_, u) => keptUnits.has(u)).join(" ");
  const restWords = positions(kept.map((x) => canon(x.w)));
  // A word read through its spelling (ALIAS, a clitic) is handed on as the
  // lists spell it: the search does not read «عالبحر», «ببلاش» or «الأغلى»
  // the way it reads «البحر», «بلاش», «غالي».
  const respelt = restWords.some((x, k) => x !== kept[k].w);
  const core = restWords.filter((x) => !FILLER.has(x));
  const said = line(kept.map((x) => x.w));
  const asNew = withOpener({ kind: "new" as const, query: rest });
  const onScreen = !!ctx && ctx.shown.length > 0;
  const pointed = ctx && active && ctx.shown.includes(active) ? active : null;

  // How many: «كم مكان فيه؟», «عددهم كم؟» — the last answer's, or the
  // catalogue's with nothing on screen. «كم سعره؟» is not one: a count names
  // what it counts. Read as a price, «كم مكان فيه؟» opened the first place.
  // «عندكم» or «بالكل» asks about the guide (U02): «كم مكان عندكم بالكل؟»
  // counted the answer on screen.
  if (
    restWords.some((x) => COUNT_ASK.has(x)) &&
    restWords.some((x) => COUNT_NOUN.has(x)) &&
    restWords.every((x) => COUNT_ASK.has(x) || COUNT_NOUN.has(x) || COUNT_WORDS.has(x) || FILLER.has(x))
  ) {
    const guide = restWords.some((x) => GUIDE.has(x));
    return withOpener(guide ? { kind: "count", all: true } : { kind: "count" });
  }

  // Which place a reply is about: the one it numbers («ليش الثاني؟»), the one
  // pointed at, or the first. A number with neither «ال» nor «رقم» counts
  // something: «فاتح ٢٤ ساعة؟».
  const nth = restWords.findIndex((x, k) => ORDINALS.has(x) && (x.startsWith("ال") || restWords[k - 1] === RAQM));
  const number = nth < 0 ? -1 : ORDINALS.get(restWords[nth])!;
  // …or names: «فريج صويلح نظيف؟». A place named that is not on screen makes it
  // a question of its own.
  const names = areas && NAMES.get(areas);
  const unglued = (x: string) => [x, x.replace(/^(?:[وبل]|لل)(?=.{4})/, "")].map(bareWord);
  const named = names ? kept.flatMap((x) => unglued(x.w).find((n) => names.has(n)) ?? []) : [];
  const owner = named.length ? ctx?.shown.find((s) => named.every((n) => screen?.get(s)?.name.includes(n))) : undefined;
  const stranger = named.length > 0 && !owner;
  const about = (read: (slug: string) => FollowUp): FollowUp =>
    withOpener(
      !onScreen
        ? { kind: "ask", what: "subject" }
        : number >= ctx!.shown.length
          ? { kind: "beyond", at: number + 1 }
          : read(ctx!.shown[number] ?? owner ?? pointed ?? ctx!.shown[0])
    );
  const brief = restWords.length <= SHORT + 2;
  if (brief) {
    // «بس هذول؟»: the «بس» is a nod to the frame, and came off with it.
    if ((BEEN.test(said) && BEEN_VERB.test(said)) || IS_THERE_MORE.test(line(w))) {
      return withOpener(onScreen ? { kind: "more" } : { kind: "ask", what: "subject" });
    }
    if (onScreen && WAY.test(said)) return about((slug) => ({ kind: "where", slug }));
    const howMany = onScreen && restWords.length > 1 && restWords.some((x) => GROUP.test(x)) && restWords.every((x) => GROUP.test(x) || SUPPOSE.has(x) || isCounted(x));
    if (howMany || (!stranger && ABOUT_IT.some((re) => re.test(said)))) return about((slug) => ({ kind: "pick", slug }));
  }

  // «بعيد», «مو بعيد», «كم يبعد؟» — there is nothing on this page to be far
  // from; the area is asked, as for «قريب مني».
  if (onScreen && core.some((x) => FAR.has(x)) && core.every((x) => FAR.has(x) || NEGATORS_CHAT.has(x) || PRICE.has(x) || COMPLAINT.has(x))) {
    return withOpener({ kind: "ask", what: "area" });
  }
  // «كم يبعد عن السالمية؟»: the map says it.
  if (onScreen && core.some((x) => FAR.has(x)) && areaNamed(core.filter((x) => !FAR.has(x) && !PRICE.has(x)), areas)) {
    return about((slug) => ({ kind: "where", slug }));
  }

  // «غالي علي», «وايد غالي», «ما عندي فلوس» — a complaint about the price is
  // «أرخص»; read as words, «غالي» narrowed toward the dear places. «هالمكان
  // غالي؟» asks what it costs.
  const wish = restWords.some((x) => WANT.has(x) && !GOING.has(x));
  const dear = DEAR_SAID.test(said) && !wish && !restWords.some((x) => NEGATORS_CHAT.has(x));
  if (
    onScreen &&
    brief &&
    (BROKE.test(said) || (dear && kept.every((x, k) => DEAR_SAID.test(line([x.w])) || COMPLAINT.has(restWords[k]) || small(restWords[k]))))
  ) {
    if (dear && QUESTION.test(message) && !restWords.some((x) => COMPLAINT.has(x))) return about((slug) => ({ kind: "pick", slug, price: true }));
    const added = "أرخص";
    return withOpener({ kind: "refine", query: `${replacingAsks(ctx!.query, [CHEAPER])} ${added}`, added });
  }

  // A constraint, not a «no» to the answer (U27): «بدون شيشة», «مو بالسالمية»,
  // «غير المارينا». The words go with the question, and the search's own
  // negation pushes those places down inside the answer. A «غير» before the
  // topic itself — «شي ثاني غير القهوة» after «قهوة» — is a «no».
  // «شيل السالمية» after «مطعم» → «بالسالمية»: the area comes off the
  // question and the rest is asked again. It was a new search for the words
  // «شيل السالمية», a list of Salmiya places (review of 9 December).
  if (onScreen && UNSAY.has(restWords[0] ?? "") && restWords.length >= 2) {
    const named = areaNamed(restWords.slice(1).filter((x) => !FILLER.has(x)), areas);
    const base = named ? withoutWords(ctx!.query, () => false, areas).trim() : "";
    if (named && base && base !== ctx!.query.trim()) return withOpener({ kind: "new", query: base });
  }
  if (onScreen && brief) {
    const askedWords = new Set(words(ctx!.query).map(bareWord));
    const at = restWords.findIndex((x) => CONSTRAIN.has(x) || x === OTHER_THAN || NEGATORS_CHAT.has(x));
    const after = at < 0 ? [] : restWords.slice(at + 1).filter((x) => !FILLER.has(x) && !WANT.has(x));
    const thing = (x: string) => !known(x) || REFINERS.has(x);
    if (at >= 0 && after.length > 0) {
      const head = restWords[at];
      // «طيب غير الأول؟».
      if (head === OTHER_THAN && after.every((x) => ORDINALS.has(x) || LAST.has(x) || NOT_THIS.has(x))) return withOpener({ kind: "more" });
      const aboutArea = !!areaNamed(after, areas);
      // «شي ثاني غير القهوة» after «قهوة», «بدون مشي» after «أتمشى», «غير
      // المطاعم» after «مطعم»: the word is the topic, said another way.
      const onTopic = after.map(bareWord).some((x) => [...askedWords].some((a) => a.includes(x) || x.includes(a) || variantsOf(a).includes(x)));
      const constraint =
        (CONSTRAIN.has(head) && !onTopic && after.every((x) => WITHOUT_THING.has(x) || !!areaNamed([x], areas))) ||
        ((NEGATORS_CHAT.has(head) || head === OTHER_THAN) && aboutArea) ||
        (head === OTHER_THAN && !onTopic && after.every(thing) && !after.every((x) => MORE.has(x)));
      if (constraint) return withOpener({ kind: "refine", query: `${ctx!.query} ${rest}`, added: rest });
      if (head === OTHER_THAN && onTopic) return withOpener({ kind: "reject" });
    }
  }

  // A «no» to the answer: «مو هذي», «ما عجبني», «ما أبي بحر», «غلط». The
  // answer stays and he asks what instead; with nothing on screen there is no
  // answer to say no to, so he asks what about.
  const negation = brief ? readNegation(restWords, new Set(ctx ? words(ctx.query).map(bareWord) : [])) : NO_NEGATION;
  const wrong =
    (core.some((x) => WRONG.has(x)) && core.every((x) => WRONG.has(x) || NOT_THIS.has(x))) ||
    // «لا هذا ولا هذا».
    (lead.includes("no") && i > 0 && restWords.every((x) => NOT_THIS.has(x) || x === "ولا") && restWords.includes("ولا"));
  if (negation.kind === "reject" || wrong) {
    return withOpener(onScreen ? { kind: "reject" } : { kind: "ask", what: "subject" });
  }
  // «مو برا» is «داخلي», «ما أبي مكان زحمة» is «هادي» — the opposite, asked
  // for (readNegation). Narrowed by the words themselves, «مو برا» was
  // narrowed TO the outdoors.
  if (negation.kind === "swap") {
    const asks = negation.words.filter((x) => !FILLER.has(x) && !MORE.has(x));
    const narrowing = asks.filter((x) => !NEGATORS_CHAT.has(x));
    if (narrowing.length > 0 && asks.length <= SHORT && narrowing.every((x) => REFINERS.has(x))) {
      const added = asks.join(" ");
      return withOpener(
        onScreen ? { kind: "refine", query: `${replacingAsks(ctx!.query, asks)} ${added}`, added } : { kind: "new", query: added }
      );
    }
  }

  // «قريب منه», «وش قريب منه؟», «مطعم قريب منه» — near the place pointed at:
  // the rest of the question, in that place's area (U23). It was searched, and
  // «منه» matched a beach's «والغروب منه».
  // «منه» on its own is «than it»: «أرخص منه».
  if (onScreen && screen && brief && core.some((x) => NEAR_IT.has(x) && (x.length > 4 || core.some((y) => NEAR.has(y))))) {
    const there = screen.get(pointed ?? ctx!.shown[0])?.area;
    if (there) {
      const near = (x: string) => NEAR.has(x) || NEAR_IT.has(x);
      const topic = kept.filter((x) => {
        const c = canon(x.w);
        return !near(c) && !FILLER.has(c) && !WHERE.has(c);
      });
      const asked = [...new Set(topic.map((x) => x.unit))].map((u) => units[u]).join(" ");
      return withOpener({ kind: "new", query: asked ? `${asked} ${there}` : there });
    }
  }

  // «قريب مني» — there is nothing on this page to be near to.
  if (
    core.some((x) => NEAR.has(x)) &&
    core.every((x) => NEAR.has(x) || NEAR_FILLER.has(x) || WHERE.has(x) || MORE.has(x) || ORDINAL_FILLER.has(x))
  ) {
    return withOpener({ kind: "ask", what: "area" });
  }

  // A follow-up with nothing to follow: «غيره», «وين بالضبط؟», «الثاني» as the
  // first thing said, or after a question that found nothing. Searched, these
  // answered with whatever the words happened to match. «وين» alone is not
  // one — «وين نروح» is the commonest question there is (a pick for the hour,
  // answer-order.ts), and «وين» alone still finds the page about وين.
  const followOnly = (x: string) =>
    MORE.has(x) || x === AFTER || WHERE.has(x) || ORDINALS.has(x) || ORDINAL_FILLER.has(x) || LAST.has(x) ||
    BEST.has(x) || PRICE.has(x) || NEXT.has(x) || PREV.has(x) || asksFact(x) || FACT_FILLER.has(x);
  const followWord = (x: string) =>
    MORE.has(x) || x === AFTER || (WHERE.has(x) && x !== WHERE_ALONE) || ORDINALS.has(x) || LAST.has(x) ||
    BEST.has(x) || PRICE.has(x) || NEXT.has(x) || PREV.has(x) || asksFact(x);
  if (!ctx || ctx.shown.length === 0) {
    if (core.length > 0 && core.every(followOnly) && core.some(followWord)) return withOpener({ kind: "ask", what: "subject" });
    // «غيره أرخص» with nothing before it is «أرخص»: there is no «غيره» to give.
    if (core.some((x) => MORE.has(x)) && !core.every((x) => MORE.has(x))) {
      const units2 = new Set(kept.filter((x) => !MORE.has(canon(x.w))).map((x) => x.unit));
      return withOpener({ kind: "new", query: units.filter((_, u) => units2.has(u)).join(" ") });
    }
    return asNew;
  }
  if (!brief) return asNew;
  // «لا أبي بحر» is another wish; «بس على البحر» narrows the one before.
  if (lead.includes("no") && i > 0 && WANT.has(restWords[0]) && core.length === 1 && SEA.has(core[0])) return asNew;

  // «هذا», «ايه هذا» under an answer: a nod, never a search of the filler
  // word (U08). Only that: a nod to «شنو هذا؟», «وريني» or «أي شي» read as
  // «تمام!» on the corpus. «حلو؟» with its mark is not one (above).
  if (core.length === 0 && restWords.some((x) => NOT_THIS.has(x)) && !restWords.some((x) => ASKING.has(x))) {
    return JUDGED.has(restWords.at(-1)!) && QUESTION.test(message) ? about((slug) => ({ kind: "pick", slug })) : withOpener({ kind: "social", act: "ok" });
  }
  // «بعد؟», «عطني بعد» — «غيره». Not a word of MORE, so «بعد المغرب» stays
  // the hour (U08).
  if (core.length > 0 && core.every((x) => x === AFTER)) return withOpener({ kind: "more" });
  // «وبعدين؟», «وعقبها وين نروح؟» — the next stop: a new wish to go out
  // (U10). The connective was searched, and fuzzed onto a best-time line.
  // «وبعدها وين نروح؟» is it too; «اللي بعدها» is the next card.
  const next = (x: string) => THEN.has(x) || (NEXT.has(x) && core.some((y) => GOING.has(y)));
  if (core.some(next) && core.every((x) => next(x) || x === WHERE_ALONE || ORDINAL_FILLER.has(x) || WANT.has(x))) {
    return withOpener({ kind: "new", query: GO_OUT });
  }

  // A question about a fact the guide does not hold — «متى يفتح؟», «يفتحون
  // الجمعة؟», «وين أوقف سيارتي؟», «متى يفتح الثالث؟» — is about the place named,
  // the one pointed at, or the first (U01). The list stays. «فاتح» and «مفتوح»
  // are one only of what is on screen: «مكان مفتوح» is open air.
  const fact = factAsked(rest);
  const open = fact?.what === "hours" && !wish && !restWords.some((x) => x === PLACE);
  const its = owner ? screen!.get(owner)!.name : [];
  // What is asked of the one it numbers or names, without the number or the
  // name: with it there, «الثالث فيه شيشة؟» was not seen to ask, and «جرّب
  // ميس الغانم» sounded like a yes.
  const itsName = (x: string) => unglued(x).some((n) => its.includes(n));
  const bare = kept.filter((x, k) => !(number >= 0 && (k === nth || restWords[k] === RAQM)) && !itsName(x.w));
  const asksOfIt = line(bare.map((x) => x.w));
  if (fact && (fact.sure || open) && words(fact.rest).every((x) => small(x) || its.includes(bareWord(x)))) {
    const { what } = fact;
    return about((slug) => (what === "entry" ? { kind: "pick", slug, price: true, what } : { kind: "pick", slug, about: "facts", what }));
  }

  // A position on screen: «الثاني», «رقم ٢», «الأخير», «أحسن واحد», «اللي
  // بعده» — and where it is, when that is what was asked: «وين الثاني؟». A
  // position past the end of what is on screen is `beyond`, never a search.
  const priceWord = (x: string) => PRICE.has(x) || (HOW.has(x) && core.some((y) => PRICE.has(y)));
  const positional = (x: string) =>
    ORDINALS.has(x) || ORDINAL_FILLER.has(x) || LAST.has(x) || BEST.has(x) || WHERE.has(x) || priceWord(x) ||
    NEXT.has(x) || PREV.has(x);
  const price = core.some((x) => PRICE.has(x)) ? ({ price: true } as const) : {};
  if (core.length > 0 && core.every(positional)) {
    // Two positions — «الأول ولا الثاني؟» — is a choice, and the earlier is the
    // answer's own better guess.
    const named = core.filter((x) => ORDINALS.has(x)).map((x) => ORDINALS.get(x)!);
    let at = named.length ? Math.min(...named) : undefined;
    const from = pointed ? ctx.shown.indexOf(pointed) : 0;
    if (at === undefined && core.some((x) => NEXT.has(x))) at = from + 1;
    if (at === undefined && core.some((x) => PREV.has(x))) at = Math.max(0, from - 1);
    if (at !== undefined && at >= ctx.shown.length) return withOpener({ kind: "beyond", at: at + 1 });
    const slug =
      at !== undefined
        ? ctx.shown[at]
        : core.some((x) => LAST.has(x))
          ? ctx.shown[ctx.shown.length - 1]
          : core.some((x) => BEST.has(x))
            ? ctx.shown[0]
            : undefined;
    if (slug) {
      return core.some((x) => WHERE.has(x))
        ? withOpener({ kind: "where", slug })
        : withOpener({ kind: "pick", slug, ...price });
    }
  }

  // «كم سعره؟» — the place being pointed at, or the first.
  const plate = (x: string) => core.length > 1 && /^(?:ال|)(?:اكل|عشا|غدا|ريوق|فطور|قهوه|وجبه|طبق|كوب|جلسه)$/.test(x);
  if (core.length > 0 && core.some((x) => PRICE.has(x)) && core.every((x) => priceWord(x) || WHERE.has(x) || plate(x))) {
    return withOpener({ kind: "pick", slug: pointed ?? ctx.shown[0], price: true });
  }

  // Where — and only where: «وين بالضبط؟» is a follow-up, «وين أتعشى» is not.
  if (core.length > 0 && core.every((x) => WHERE.has(x))) {
    return withOpener({ kind: "where", slug: pointed ?? ctx.shown[0] });
  }

  // «غيره», «شي ثاني» — and a bare «ثاني» is «another», not «the second».
  // «غير هذا», «ابي غير هذيل» — the others, too.
  // «مطعم ثاني» under restaurants is another of them: searched, it gave the
  // same first place back.
  const asked = new Set(words(ctx.query).flatMap(variantsOf));
  const again = (x: string) => COUNT_NOUN.has(x) || variantsOf(x).some((v) => asked.has(v));
  if (core.length > 0 && core.some((x) => MORE.has(x)) && core.every((x) => MORE.has(x) || NOT_THIS.has(x) || SEE.has(x) || again(x))) {
    return withOpener({ kind: "more" });
  }

  // A narrowing of the hour's picks — «وين أروح» then «للعيال» — asks the
  // whole guide: the picks are eight places, and narrowing inside them found
  // a souq for children (U12).
  const topicless = isTopicless(ctx.query) || isTopicless(replacingAsks(ctx.query, core));

  // Narrowing: short, and every word one that narrows. «غيره أرخص» is the
  // same narrowing — the «غيره» says nothing the narrowed answer does not. A
  // negator narrows nothing by itself: it travels with the word it negates
  // («مو غالي», read by `answerOrder`).
  // «داخلي أحسن», «خلنا نشوف شي داخلي», «مثل الأول بس هادي»: the rest of it
  // narrows.
  const like = / (?:مثل|نفس|بس) /.test(said);
  const refining = core
    .filter(
      (x) =>
        !MORE.has(x) &&
        !((FIT.has(x) || SEE.has(x) || NEAR.has(x) || HAS.has(x) || BEST.has(x) || NEAR_IT.has(x) || (like && ORDINALS.has(x))) && core.length > 1)
    )
    .map((x) => (OUTSIDE_BAD.has(x) ? INSIDE : x));
  const narrowing = refining.filter((x) => !NEGATORS_CHAT.has(x) && x !== AFTER);
  // «فيه شيشة؟», «عندهم برجر؟»: which of these has it — when one is said to.
  // Of the place being pointed at, it is a question about that place.
  const has = HAS_IT.test(asksOfIt);
  const says = (x: string) => variantsOf(x).some((v) => ctx.ranked.some((s) => screen?.get(s)?.says?.has(bareWord(v))));
  // «الجلسة برا ولا داخل؟», «بالليل أحسن ولا العصر؟»: which it is, not two asks.
  const or = restWords.findIndex((x, k) => k > 0 && /^(?:ولا|او)$/.test(x));
  const either = or > 0 && !wish && [restWords.slice(0, or), restWords.slice(or + 1)].every((side) => side.some((x) => REFINERS.has(x)));
  if (refining.length > 0 && refining.every((x) => DINNER.has(x)) && words(ctx.query).some((x) => CAFE.has(x))) return asNew;
  if (
    narrowing.length > 0 &&
    refining.length <= SHORT &&
    !(has && (pointed || owner || number >= 0)) &&
    narrowing.every((x) => REFINERS.has(x) || (has && says(x)))
  ) {
    // The soft words — «شوي», «مع» — are left out of what is added: the search
    // reads «شوي» as «الشويخ».
    const asTyped = core.length === refining.length && !respelt && !restWords.some((x) => SOFT.has(x) || OUTSIDE_BAD.has(x));
    const added = asTyped ? rest : refining.join(" ");
    if (topicless) return withOpener({ kind: "new", query: `${replacingAsks(ctx.query, refining)} ${added}` });
    return withOpener({ kind: "refine", query: `${replacingAsks(ctx.query, refining)} ${added}`, added });
  }

  // A place on screen named by a word of its name — «شرق» under souqs,
  // «مارينا» under malls — is that place, as «الثاني» would be (U30). Searched,
  // the word found another place carrying it, and «شرق» was read as the area.
  if (screen) {
    const said = core.filter((x) => !WHERE.has(x) && !PRICE.has(x)).map(bareWord);
    // A kind of place is not a name: «سوق» with one souq on screen asks for
    // souqs, and «المول» for malls (corpus, December).
    const hits = said.length && !said.some((x) => KINDS.has(x))
      ? ctx.shown.filter((s) => {
          const name = screen.get(s)?.name;
          return !!name && said.every((x) => name.includes(x));
        })
      : [];
    if (hits.length === 1) {
      const slug = hits[0];
      if (core.some((x) => WHERE.has(x))) return withOpener({ kind: "where", slug });
      return withOpener({ kind: "pick", slug, ...price });
    }
  }

  // An area: the last answer, there. «قهوة» then «السالمية» is coffee in
  // Salmiya, not everything in Salmiya. An area replaces one said before
  // (U12): the list before the first cut is searched for the second, or, when
  // the first was part of the question, the question is asked again.
  // «بنفس المنطقة» is where the place pointed at is.
  const area = areaNamed(core, areas) ?? (/ (?:ب|)نفس المنطقه /.test(said) ? screen?.get(pointed ?? ctx.shown[0])?.area : null);
  if (area) {
    const base = withoutWords(ctx.query, () => false, areas);
    const query = `${base} ${area}`.trim();
    if (topicless) return withOpener({ kind: "new", query });
    return withOpener({ kind: "refine", query, added: rest, area });
  }

  // What asks for nothing new and points at the place is about it (IT, above).
  // «مكان فيه نت», «مطعم فيه شيشة» ask for a place that has it, «فيه سينما
  // بالأفنيوز؟» about another one.
  const kind = (x: string) => KINDS.has(x) && !again(x);
  const asksNew =
    wish ||
    stranger ||
    core.some(kind) ||
    restWords.includes(WHERE_ALONE) ||
    restWords.some((x, k) => (KINDS.has(x) || (/^(?:مكان|اماكن|محل|واحد|شي)$/.test(x) && !/^(?:اي|احد)$/.test(restWords[k - 1] ?? ""))) && HAS.has(restWords[k + 1] ?? "")) ||
    (has && !/عند|have/.test(said) && (/\S في /.test(asksOfIt) || bare.some((x) => x.w.startsWith("بال") && !known(canon(x.w)))));
  if (!asksNew || (number >= 0 && !stranger && !core.some(kind))) {
    const things = core.filter((x) => !small(x) && !HAS.has(x) && !JUDGED.has(x) && !REFINERS.has(x) && !BEST.has(x) && !again(x) && !itsName(x));
    // «يبيعون ذهب؟» is about the gold; «يوصلون؟» about nothing else.
    const claims = things.filter((x) => things.length < 2 || !DO_THEY.test(line([x])));
    const whether = has || [CAN, DO_THEY].some((re) => re.test(asksOfIt));
    const pointsAtIt =
      number >= 0 || !!owner || dear || has || either || [IT, ITS, THEY, CAN, CHOICE].some((re) => re.test(said)) || (core.some((x) => JUDGED.has(x)) && things.length < 2);
    if (pointsAtIt) {
      return about((slug) => {
        if (core.some((x) => WHERE.has(x) && !/^(?:هو|هي)$/.test(x))) return { kind: "where", slug };
        if (dear) return { kind: "pick", slug, price: true };
        // A thing the guide does not say of it is one it does not hold.
        const holds = (x: string) => variantsOf(x).some((v) => screen?.get(slug)?.says?.has(bareWord(v)));
        if ([...(whether ? claims : []), ...core.filter((x) => SEEN.has(x))].every(holds)) return { kind: "pick", slug };
        // Not in his own mouth: «ما أدري إذا أقدر أسبح فيه». Nor with the «و»
        // it was joined on with.
        const and = bare.length > 0 && bare[0].w.startsWith("و") && (canon(bare[0].w) === bare[0].w.slice(1) || DO_THEY.test(asksOfIt));
        const asked = [...new Set(bare.map((x) => x.unit))].map((u) => units[u]).join(" ").slice(and ? 1 : 0).replace(/^هل\s+/, "").replace(/[\s\p{P}]+$/u, "");
        return { kind: "pick", slug, about: "facts", asked: /[a-z]|^[أان]قدر/i.test(asked) ? "" : asked };
      });
    }
  }

  // An area said first — «السالمية», «أنا بالسالمية» — is kept for the topic
  // that follows (U12): «السالمية» then «قهوة» was coffee anywhere.
  const before = words(ctx.query).filter((x) => !FILLER.has(x) && !WANT.has(x) && x !== WHERE_ALONE);
  const first = areaNamed(before, areas);
  if (first && !core.some((x) => areaNamed([x], areas))) return withOpener({ kind: "new", query: `${rest} ${first}` });

  return asNew;
}

/**
 * What fits a narrowing, first (U28). «عشا» → «أرخص» kept a dearer place
 * first and said «هذي أرخصها»; «متحف» → «للعيال» led with a museum that says
 * nothing about children under «ضيّقتها لك». A cheap ask is the cheapest band
 * of the answer, an inside one an indoor place, any other word one the place's
 * own match holds. The places that fit go first in the engine's order, and
 * `fits` says whether the first one does — the lead is said only then.
 * Nothing that fits: the order as it was, and no lead.
 */
/**
 * The chat's glue around `fitFirst` and `onScreenIndex`. It lives here, behind
 * the chat's own dynamic import, and not in SalemChat: /callcenter draws the
 * chat inline and sat 104 bytes over its 178K first-load budget with this
 * glue in the page (9 December).
 */
export function fitHits<H extends { doc: { id: string; kind: string }; tokens: string[] }>(
  hits: H[],
  within: string[],
  ask: { added: string; query: string },
  bySlug: (slug: string) => Pick<Place, "priceLevel" | "setting"> | undefined,
  format: (inside: H[]) => string[]
): { slugs: string[]; fits: boolean; inside: H[] } {
  const keep = new Set(within);
  const slugOf = (h: H) => h.doc.id.replace(/^place:/, "");
  const inside = hits.filter((h) => h.doc.kind !== "place" || keep.has(slugOf(h)));
  const tokensOf = new Map(inside.map((h) => [slugOf(h), h.tokens] as const));
  const fit = fitFirst(format(inside), ask.added, (s) => ({ ...bySlug(s)!, tokens: tokensOf.get(s) ?? [] }), ask.query);
  return { ...fit, inside };
}

/** The last answer in one area, from the list before any area cut, so a second area replaces the first. */
export function inArea(ctx: ChatContext, area: string, bySlug: (slug: string) => Place | undefined) {
  const pool = ctx.wide ?? ctx.ranked;
  return { pool, there: pool.filter((s) => bySlug(s)?.areaAr === area) };
}

/** The memory for a list on screen; `wide` only when an area cut it. */
export const contextOf = (query: string, ranked: string[], seen: string[], shown: string[], wide?: string[]): ChatContext =>
  wide ? { query, ranked, seen, shown, wide } : { query, ranked, seen, shown };

/**
 * The lead said when a narrowing kept the same first place, or "". Here and
 * not in SalemChat for /callcenter's first-load budget (9 December).
 */
export function sameTopLead(
  prev: ChatContext,
  slugs: string[],
  kept: string[],
  added: string,
  copy: { refineSameTopCheaper: string; refineSameTop: string }
): string {
  if (slugs[0] !== prev.shown[0]) return "";
  const changed = kept.length < prev.ranked.length || slugs.join() !== prev.shown.join();
  if (!changed) return "";
  return `${readAsks(added).cheap ? copy.refineSameTopCheaper : copy.refineSameTop} `;
}

/**
 * «كم مكان؟» and a position past the end, as he says them. Here, behind the
 * chat's dynamic import, and not in SalemChat: with the typing help's hooks in
 * the page /callcenter sat 69 bytes over its 178K first-load budget
 * (9 December).
 */
type CountCopy = {
  count: (n: string, query: string, seen: string | null) => string;
  countAll: (n: string) => string;
  ordinals: readonly string[];
  ordinalNumber: (n: string) => string;
  beyond: (ordinal: string, n: string, more: boolean) => string;
};
export function countLine(ctx: ChatContext | null | undefined, all: boolean, total: number, C: CountCopy): string {
  // The answer on screen, or the whole guide when there is none.
  if (ctx && ctx.shown.length > 0 && !all) {
    const seen = ctx.seen.length < ctx.ranked.length ? toArabicDigits(ctx.seen.length) : null;
    return C.count(countAr(ctx.ranked.length, PLACES_COUNT), ctx.query, seen);
  }
  return C.countAll(countAr(total, PLACES_COUNT));
}
export function beyondLine(ctx: ChatContext, at: number, C: CountCopy): string {
  const ordinal = at <= C.ordinals.length ? C.ordinals[at - 1] : C.ordinalNumber(toArabicDigits(at));
  return C.beyond(ordinal, countAr(ctx.shown.length, PLACES_COUNT), nextPlaces(ctx).length > 0);
}

export function screenOf(ctx: ChatContext | null | undefined, bySlug: (slug: string) => Place | undefined) {
  return ctx ? onScreenIndex([...new Set([...ctx.shown, ...ctx.ranked])].flatMap((s) => bySlug(s) ?? [])) : undefined;
}

export function fitFirst(
  slugs: string[],
  added: string,
  info: (slug: string) => Pick<Place, "priceLevel" | "setting"> & { tokens: string[] },
  query = added
): { slugs: string[]; fits: boolean } {
  const asks = readAsks(added);
  // What the question already asked still holds: «بحر» → «مو برا» → «أرخص»
  // put a free beach first over the indoor answer.
  const held = readAsks(query);
  const rows = slugs.map((s) => ({ s, p: info(s) }));
  const things = words(added).filter(
    (x) => !FILLER.has(x) && !NEGATORS_CHAT.has(x) && !COMPANY.has(x) && !MORE.has(x) && x !== AFTER && !MOOD.has(x)
  );
  const holds = (tokens: string[], t: string) => tokens.some((k) => k === t || bareWord(k) === bareWord(t) || canon(k) === t);
  // «أرخص» moves the cheapest of what the answer was ABOUT, not the cheapest
  // of whatever the list held: «مطعم» → «أبي أرخص» put سوق المباركية second
  // and «عشا رومانسي» → «مو غالي» put شارع تونس over the romantic lead
  // (review of 9 December). The topic is the question's words the first
  // place answers; with none, every row is on it.
  const topic = words(query).filter((x) => !FILLER.has(x) && !NEGATORS_CHAT.has(x) && holds(rows[0]?.p.tokens ?? [], x));
  const onTopic = (p: { tokens: string[] }) => topic.every((t) => holds(p.tokens, t));
  const topical = rows.filter((r) => onTopic(r.p));
  const cheapest = Math.min(...(topical.length ? topical : rows).map((r) => r.p.priceLevel));
  const fit = (p: Pick<Place, "priceLevel" | "setting"> & { tokens: string[] }): boolean | null =>
    held.inside && !asks.inside && p.setting === "outdoor"
      ? false
      : asks.cheap
      ? onTopic(p) && p.priceLevel === cheapest
      : asks.inside
        ? p.setting === "indoor"
        : asks.outside
          ? p.setting !== "indoor"
          : asks.part || things.length === 0
            ? null
            : things.every((t) => holds(p.tokens, t));
  // «أغلى», «فخم»: the lead only when the first is in the dearest band — and
  // nothing is moved, because the dearest place of a restaurant answer was a
  // mall (corpus).
  if (!asks.cheap && words(added).some((x) => DEAR_ASK.has(x))) {
    const dearest = Math.max(...rows.map((r) => r.p.priceLevel));
    return { slugs, fits: rows.length > 0 && rows[0].p.priceLevel === dearest };
  }
  const marks = rows.map((r) => fit(r.p));
  if (marks.every((m) => m === null)) return { slugs, fits: true };
  const yes = rows.filter((_, k) => marks[k]).map((r) => r.s);
  if (yes.length === 0) return { slugs, fits: false };
  return { slugs: [...yes, ...rows.filter((_, k) => !marks[k]).map((r) => r.s)], fits: true };
}

/**
 * Where a place is, as he says it: its name and its area — once. «شاطئ الشعب
 * — الشعب.» said the area twice, because the place is named after it
 * (14 October). Matched as whole words, folded, so an area inside a longer
 * word is not taken for the area itself.
 */
export function whereLine(p: Pick<Place, "nameAr" | "areaAr">): string {
  const name = ` ${splitWords(normalise(p.nameAr)).join(" ")} `;
  const area = ` ${splitWords(normalise(p.areaAr)).join(" ")} `;
  return name.includes(area) ? `${p.nameAr}.` : `${p.nameAr} — ${p.areaAr}.`;
}

/**
 * A narrowed question's places, kept to the ones the answer it narrows had
 * found, in the narrowed order. «قهوة» then «أرخص» searched «قهوة أرخص», and
 * «أرخص» matched on its own: the zoo came into a list of cafés, and «عشا»
 * then «للعيال» led with the zoo «روح الصبح».
 */
export function withinAnswer(ranked: string[], ctx: ChatContext): string[] {
  const had = new Set(ctx.ranked);
  return ranked.filter((s) => had.has(s));
}

/** The next places of the same answer, for «غيره». Empty when it has none. */
export function nextPlaces(ctx: ChatContext, count = 8): string[] {
  const seen = new Set(ctx.seen);
  return ctx.ranked.filter((s) => !seen.has(s)).slice(0, count);
}

type Chippable = Pick<Place, "slug" | "priceLevel" | "setting" | "summerOk">;

/**
 * The replies offered under an answer — the ones that would change it.
 *
 * Each is checked against the answer rather than offered every time: «أرخص»
 * under eight places that are all in the cheapest band would return the same
 * eight, and a chip that does nothing teaches people to stop tapping chips.
 * At most four, so the row stays one row on a phone.
 */
export function followUpChips(
  ctx: ChatContext,
  shown: Chippable[],
  clock: { month: number; hour: number }
): string[] {
  const asked = new Set(words(ctx.query));
  const has = (...w: string[]) => w.some((x) => asked.has(normalise(x)));
  const chips: string[] = [];
  if (!has("رخيص", "رخيصه", "ارخص", "اقتصادي", "ميزانيه") && shown.some((p) => p.priceLevel > 1)) chips.push("أرخص");
  if (
    isSummerMonth(clock.month) &&
    !isKuwaitNight(clock.hour) &&
    !has("داخلي", "مكيف", "برا", "بحر") &&
    shown.some((p) => p.setting !== "indoor" && !p.summerOk)
  ) {
    chips.push("داخلي");
  }
  if (!has("عيال", "للعيال", "اطفال", "عائلي") && chips.length < 2) chips.push("للعيال");
  if (nextPlaces(ctx).length > 0) chips.push("غيره");
  chips.push("وين بالضبط؟");
  return chips.slice(0, 4);
}
