/**
 * What a question is for, when it is not where to go (23 December).
 *
 * Three things people ask a guide that wain had no data for: a fact about a
 * place («متى يفتح المركز العلمي؟», «كم الدخول؟»), which café («قهوة مختصة
 * بالسالمية»), and what is on («شنو صاير هالأسبوع؟»). This only READS them, for
 * answer-order.ts to hand on as `wants` and for the chat to say on a pick; the
 * answer beside it is what it was before, until the data is wired. `what`,
 * `tags` and `about` are spelt as that data spells them.
 *
 * Words only, no catalogue: which place is meant is answer-order's to say.
 */
import { declitic, normalise, plain, tokenize } from "@/lib/search";

export type FactAsked = "hours" | "entry" | "phone" | "instagram" | "website" | "booking" | "parking";
export type CafeTag =
  | "specialty" | "roastery" | "matcha" | "quiet" | "work" | "family" | "sea" | "outdoor" | "late" | "early"
  | "drive-thru" | "dessert" | "breakfast" | "traditional";
export type TrendKind = "event" | "season" | "food" | "place" | "sport";
export type Wants =
  | { kind: "fact"; what: FactAsked; slug?: string }
  | { kind: "cafes"; tags: CafeTag[]; area?: string; slug?: string }
  | { kind: "trends"; about?: TrendKind };

const FACTS: [FactAsked, RegExp][] = [
  ["hours", /^(?:[يت](?:فتح|سكر|بطل|قفل)(?:ون)?|دوام(?:ه|هم|ها)?|اوقات|مواعيد|opens?|closes?|closed|hours|opening|closing)$/],
  ["entry", /^(?:رسوم|دخول(?:يه|ه|هم|ها)?|تذكر(?:ه|ته|تهم)|تذاكر|تيكت|tickets?|entry|entrance|admission)$/],
  ["phone", /^(?:(?:رقم|تلفون|تليفون|هاتف)(?:ه|ها|هم)?|[انت]تصل(?:هم|ي)?|[انت]كلم(?:ه|ها|هم)|phone|number)$/],
  ["instagram", /^(?:انست[قغج]رام(?:ه|ها|هم)?|انستا(?:هم)?|حساب(?:ه|ها|هم)?|instagram|insta)$/],
  // «كتروني» is «إلكتروني» without the «ال» it begins with (tokenize).
  ["website", /^(?:ويب|سايت(?:هم)?|ويبسايت|كتروني|website)$/],
  ["booking", /^(?:[انت]?حجز(?:ه|هم|ي|لي)?|حجوزات|book|booking|reserve|reservations?)$/],
  ["parking", /^(?:مواقف(?:ه|هم)?|موقف|[انت]وقف|باركن(?:ج|ق|غ)?|باركينج|parking)$/],
];
/** What goes with the asking, and names no place: whose ticket it is, the car
 *  to park, the table to book, «موقعهم الإلكتروني» — «موقع» alone is where. */
const WITH_IT: Partial<Record<FactAsked, RegExp>> = {
  entry: /^(?:كبار|صغار|اطفال|طفل|عيال|شخص|حق|adults?|kids|child)$/,
  parking: /^سيار(?:ه|ات|تي|تنا)$/,
  booking: /^(?:طاوله|طاولات|table)$/,
  website: /^موقع(?:ه|ها|هم)?$/,
};
/** «ساعات عمل الأفنيوز»: «عمل» alone is a job. */
const OPENING = /(?:ساعات|[أا]وقات) +(?:ال|)عمل(?= |$)/;
/** «فيه مكان حق السيارات؟»: parking, in more words. */
const CAR_SPOT = /مكان +(?:حق +(?:ال|)|لل|ل)سيار(?:[هة]|ات|تي|تنا)/;
/** «يفتح الجمعة؟», «دوامه بالسبت»: when, not where — while «سوق الجمعة» is a
 *  name. */
const DAY = /^(?:جمعه|سبت|احد|اثنين|ثلاثاء|اربعاء|خميس|ويكند)$/;
/** One word that asks for a fact, for the chat's short replies. */
export const asksFact = (w: string) => FACTS.some(([, re]) => re.test(w));
/** Said of a place these are its hours or its price; said of nothing in
 *  particular — «شنو فاتح الحين», «أماكن ببلاش» — they ask for places. */
const ABOUT_A_PLACE: [FactAsked, RegExp][] = [
  ["hours", /^(?:فاتح|مفتوح|مسكر|مبطل|مقفل)(?:ه|ين)?$|^open$/],
  ["entry", /^(?:ببلاش|بلاش|بلوشي|مجاني|مجانا|بفلوس|free)$/],
];

/** A fact asked for, and the question without the words that ask for it.
 *  `sure` when the words ask for nothing else. */
export function factAsked(query: string): { what: FactAsked; rest: string; sure: boolean } | null {
  const units = query.replace(OPENING, "دوام").replace(CAR_SPOT, "مواقف").split(/\s+/).filter(Boolean);
  const fold = units.map((u) => tokenize(u)[0] ?? "");
  const cost = fold.includes("كم");
  const read = (list: [FactAsked, RegExp][], t: string, i: number) =>
    // «رقم ٣», «رقم واحد» is a position in a list.
    t === "رقم" && /^(?:\p{N}+|واحد|اثنين|ثلاثه|اربعه|خمسه)$/u.test(plain(units[i + 1] ?? "").trim())
      ? undefined
      : // «كم يكلف المركز العلمي»; without the «كم», «ما يكلف» is cheap.
        list === FACTS && cost && /^[يت]كلف/.test(t)
        ? "entry"
        : list.find(([, re]) => [t, ...declitic(t)].some((r) => re.test(r)))?.[0];
  for (const [list, sure] of [[FACTS, true], [ABOUT_A_PLACE, false]] as const) {
    const said = fold.map((t, i) => read(list, t, i));
    const what = said.find(Boolean);
    if (what) {
      const day = (t: string, i: number) =>
        what === "hours" && (DAY.test(t) ? !!said[i - 1] || fold[i - 1] === "يوم" : declitic(t).some((r) => DAY.test(r)));
      return {
        what,
        sure,
        rest: units.filter((_, i) => !said[i] && !read(ABOUT_A_PLACE, fold[i], i) && !WITH_IT[what]?.test(fold[i]) && !day(fold[i], i)).join(" "),
      };
    }
  }
  return null;
}

const CAFE_TAGS: [CafeTag, RegExp][] = [
  ["specialty", /^(?:مختص(?:ه)?|سبيشلتي|v60|فلتر|specialty|speciality)$/],
  ["roastery", /^(?:محمص(?:ه)?|محامص|roaster(?:y)?)$/],
  ["matcha", /^(?:ماتشا|متشا|matcha)$/],
  ["quiet", /^(?:هاد[يئ](?:ه)?|هدوء|اهدي|رايق(?:ه)?|quiet)$/],
  ["work", /^(?:[انتي]?درس|دراسه|[انتي]?ذاكر|مذاكره|اختبارات|لابتوب|[انتي]?شتغل|شغل|اجتماع|study|work|laptop)$/],
  ["family", /^(?:عيال(?:ي)?|يهال|اطفال|عوايل|عوائل|عا(?:ي|)ل[يه]|عائل(?:ي|يه|ه)|اهل(?:ي)?|kids|family)$/],
  ["sea", /^(?:بحر|شاطئ|شاطي|كورنيش|sea|beach)$/],
  ["outdoor", /^(?:برا|بره|خارجي(?:ه)?|مكشوف|outdoors?|outside)$/],
  ["late", /^(?:ليل(?:ه)?|متاخر|متاخره|سهره|24|late|night)$/],
  ["early", /^(?:صبح|بدري|مبجر|فجر|early|morning)$/],
  ["drive-thru", /^(?:درايف|drive)$/],
  ["dessert", /^(?:حلا|حلويات|كيك|دونات|كنافه|دسرت|dessert|cake)$/],
  ["breakfast", /^(?:ريوق|فطور|فطار|[انتي]تريق|برنش|breakfast|brunch)$/],
  ["traditional", /^(?:شعبي(?:ه)?|تراثي(?:ه)?|قديم(?:ه)?|traditional)$/],
];
/** What kind of café the question's words name, in the data's own words. */
export function cafeTags(tokens: string[]): CafeTag[] {
  return CAFE_TAGS.filter(([, re]) => tokens.some((t) => [t, ...declitic(t)].some((r) => re.test(r)))).map(([tag]) => tag);
}

const TRENDS: [TrendKind | undefined, RegExp][] = [
  ["season", / (?:[انتي]خيم|(?:ال)?مخيم(?:ات)?|(?:ال)?تخييم|(?:ال)?كشت(?:ه|ات)|camp(?:ing)?|(?:ال)?موسم) /],
  ["sport", / (?:ال)?(?:مبارا(?:ه|ت)|مباريات|ماتش|رالي|match) /],
  ["place", / (?:مطاعم|مطعم|كافيه|كافيهات|كوفي|قهاوي|مقاهي|محلات|اماكن)(?: \S+)? (?:ال)?(?:جديد|يديد)(?:ه)? | (?:جديد|يديد) (?:كافيه|كافيهات|مطاعم|فتح|افتتح) /],
  ["event", / (?:ال)?(?:فعالي(?:ه|ات)|مهرجان(?:ات)?|حفلات|كونسرت|معرض|بازار|العاب (?:ال)?ناريه|events?|concerts?|festival|fireworks) /],
  // «هبّة» is a craze.
  [undefined, / (?:شنو|وش|شو|ايش) (?:ال)?(?:صاير|يصير|جديد|يديد) | (?:ال)?(?:ترند(?:ات)?|هب(?:ه|ات)|trends?|trending) | (?:شنو|وش) (?:فيه|في|عندكم|عندك|اكو) (?:اليوم|هالاسبوع|هالويكند|هالشهر|الويكند|باجر|شي (?:جديد|يديد)|جديد|يديد) /],
];
/** «شنو صاير بالكويت؟», «وين نخيّم؟», «شنو الترند؟»: what is on, and of which
 *  kind when it says. */
export function trendAsked(query: string): { about?: TrendKind } | null {
  const text = ` ${normalise(query).split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(" ")} `;
  const hit = TRENDS.find(([, re]) => re.test(text));
  return hit ? (hit[0] ? { about: hit[0] } : {}) : null;
}
