/**
 * The things people say to a person and not to a search box — one table,
 * read by سالم's chat (salem-followup.ts) and by /search (answer-order.ts).
 *
 * It lived inside salem-followup.ts until 8 October, so only the chat knew a
 * greeting from a question. /search — and with it the free call, which lands
 * its heard words on /search — answered «السلام عليكم» with «ما لقيت شي
 * بهالكلمة» and «شكراً» the same, read off a battery of 52 questions against
 * the live build. The reading is the chat's, moved and shared: a greeting is
 * answered as a greeting, and a greeting in front of a question is taken off
 * it before the question is searched.
 *
 * Each phrase is folded the way a message is, so «شكراً» and «شكرا» are one
 * entry, and matched as whole words at a word boundary: «السلام» opens
 * «السلام عليكم» and is not looked for inside «قصر السلام» — which until
 * 2 December held in the middle of a message and not at its end (`ONE_THING`).
 *
 * Imports the search's own `normalise`, so a word is folded here exactly as
 * the index folds it. Nothing here reads the catalogue.
 */
import { foldWords, normalise } from "@/lib/search";

/** A greeting said in front of a question, answered before the answer. */
export type Opener = "salam" | "greet" | "morning" | "evening";
/** A message that is not about places. `care`: somebody in distress. */
export type SocialAct = Opener | "how" | "thanks" | "afia" | "who" | "notShouq" | "help" | "bye" | "ok" | "no" | "care";

/*
 * 14 October, from a replay of the free chat: «يعطيك الصحة» answered «جرّب
 * بيت ديكسون», «حياك الله» a house in Hawalli, «الله يحفظك» another, and
 * «مشكورين», «ابشر» and «خلاص» «ما لقيت شي» — which wiped the chat's memory,
 * so the «غيره» after them asked «عن شنو؟». The ways a Kuwaiti closes a
 * message are many more than «شكراً»; the common ones are here, each folded
 * the way a message is («الصحة» and «الصحه» are one entry).
 *
 * A phrase is written once. What is said to a woman or to several is read
 * from it (`saidTo`), and a word of address in front of a phrase is read as
 * one (`VOCATIVE`) — so «شلونج» and «شلونكم», «هلا والله», «يا هلا», «يلا
 * باي» and «الله يعطيك العافيه» have no entry of their own.
 *
 * 23 December, off 55 things said to her: «مساج الله بالخير» was the Science
 * Centre, «شلون الأهل» an amusement park, «قولي نكتة» a fairground, and «كم
 * عمرج؟», «أحبج», «آسفة» were «ما لقيت شي بهالكلمة». An insult, and what a
 * city guide does not help with, are answered by the line for a «no» — it is
 * recorded, it is polite, and it shows no places.
 */
const SOCIAL: [SocialAct, string[]][] = [
  ["salam", ["السلام عليكم", "سلام عليكم", "سلامو عليكم", "السلام عليكم ورحمه الله", "السلام عليكم ورحمه الله وبركاته", "السلام", "سلام"]],
  // «ألو» is the first word of every call, and the free call lands its heard
  // words on /search: it was «ما لقيت شي بهالكلمة». An Eid wish is a hello
  // too — «عيدكم مبارك» was answered with شارع حمد المبارك.
  ["greet", ["هلا", "هلا وغلا", "هلا والله وغلا", "هلا فيك", "هلا بك", "اهلا", "اهلين", "اهلا وسهلا", "مرحبا", "مرحبتين", "هاي", "هااي", "هلو", "hi", "hello", "hey", "hala", "salam",
    "حياك", "الله يحييك", "سلامات", "الو", "alo", "تسمعني", "انت موجود", "انت موجوده",
    "عيدك مبارك", "عيد مبارك", "كل عام وانت بخير", "كل عام وانتم بخير", "عساكم من عواده",
    "الله بالخير", "نورت", "نورتوا", "صح النوم", "قاعد", "قاعده", "انت قاعد", "انت قاعده", "انت هني", "ليش ما ترد", "وينك", "انت وين", "وين كنت", "رد علي",
    "رمضان كريم", "رمضان مبارك", "مبارك عليك الشهر", "جمعه مباركه", "تقبل الله"]],
  ["morning", ["صباح الخير", "صباح النور", "صباح الورد", "صباحو", "good morning", "صبحك الله بالخير", "صباح الفل", "صباحك ورد", "صباحك خير", "صباحك سعيد"]],
  ["evening", ["مساء الخير", "مساء النور", "مساء الورد", "مسا الخير", "good evening", "مساك الله بالخير", "مساء الفل", "مساك ورد", "مساك خير"]],
  ["how", ["شلونك", "اشلونك", "شلونك اليوم", "شلون حالك", "شخبارك", "شخبارك اليوم", "شلون الحال", "كيفك", "كيف حالك", "عساك بخير", "عساك طيب", "how are you", "shlonik",
    "شلون الاهل", "شلون اهلك", "شلون الصحه", "شلون صحتك", "شخبار الاهل", "شنو اخبارك", "وش اخبارك", "شنو الاخبار", "شعلومك", "شكو ماكو", "shaku maku"]],
  ["thanks", ["شكرا", "شكرن", "شكرا لك", "شكرا جزيلا", "مشكور", "مشكوره", "تسلم", "تسلم يدك", "تسلم ايدك", "ما قصرت", "كفو", "مرسي", "ميرسي", "ثانكس", "ثانكيو", "جزاك الله خير", "يزاك الله خير", "الله يجزاك خير", "thanks", "thanks a lot", "thank you", "thank you so much", "thank you very much", "thankyou", "thx", "tnx", "ty", "shukran", "mashkoor",
    "مشكورين", "تسلمون", "تسلمين", "يسلمو", "يسلموا", "يسلمو ايدك", "ما تقصر", "ما تقصرون", "ما قصرتوا", "كفيت ووفيت",
    "الله يحفظك", "الله يسعدك", "الله يوفقك", "الله يخليك", "ربي يحفظك",
    "ربي يسعدك", "ممنون", "ممنونك", "ممنونين", "تشكر", "thank u", "الله يعافيك",
    // Said fondly, or in praise of her: «العفو!» is what is said back.
    "احبك", "احبك وايد", "اموت فيك", "فديتك", "انت حلو", "انت حلوه", "صوتك حلو", "انت عسل", "انت رهيب", "يا زين الكويت"]],
  ["afia", ["يعطيك العافيه", "عطاك الله العافيه", "يعطيك الف عافيه", "يعطيك الصحه", "قواك الله", "عساك على القوه", "عساك عالقوه"]],
  // «منو معاي؟», «أكلم منو؟» — how «مين أنت» is asked down a phone.
  ["who", ["مين انت", "منو انت", "من انت", "انت مين", "انت منو", "شنو اسمك", "وش اسمك", "شسمك", "شو اسمك", "اسمك", "شنو انت", "انت شنو", "انت بوت", "انت روبوت", "انت انسان",
    "انت روبوت ولا انسان", "انت انسان ولا روبوت", "انت حقيقي", "انت ذكاء اصطناعي", "منو معاي", "اكلم منو",
    "انت سالم", "وين سالم", "ابي سالم", "ابي اكلم سالم",
    // Asked about herself: what she is, said plainly, is the only answer.
    "من وين انت", "انت من وين", "كم عمرك", "انت متزوج", "انت متزوجه", "تحبني", "انت انسانه ولا كمبيوتر", "انت انسانه",
    "منو سواك", "منو مسويك", "منو صممك", "منو برمجك", "منو صنعك", "منو مسوي هالموقع", "شنو هالموقع", "شنو هذا الموقع",
    "who are you", "what is your name", "whats your name"]],
  // «وين شوق؟» after an answer was read as «وين؟» — where the first place is —
  // because her name came off as a word of address. Asked for by name, or
  // asked whether one is the other, each says who is answering.
  ["notShouq", ["انت شوق", "هذي شوق", "انت شوق ولا سالم", "وين شوق", "ابي شوق", "ابي اكلم شوق", "شلون اكلم شوق"]],
  // «ما فهمت», «ما أدري» — lost, not refusing: told what to type, never read
  // as a «no» to the answer (salem-followup.ts reads «ما…» that way). And
  // «شلون تشتغلين؟» is what she does: searched, it was الكوت مول, whose
  // prose says «تشتغل».
  ["help", ["شنو تقدر تسوي", "شنو تسوي", "شنو تسوي بالضبط", "وش تقدر تسوي", "وش تسوي", "شتسوي", "شنو عندك", "وش عندك", "شعندك", "ساعدني", "ممكن تساعدني", "كيف استخدمك", "شلون استخدمك", "شلون استخدمه", "شلون تشتغل", "شلون تشتغلين", "شلون يشتغل", "help", "what can you do",
    "شنو تعرف", "وش تعرف", "شنو تعرف عن الكويت", "تتكلم انجليزي", "تتكلم عربي", "تعرف انجليزي", "do you speak english", "احجي كويتي", "تكلمي كويتي", "تكلمي عربي",
    "ما فهمت", "ما فهمتك", "مو فاهم", "ما ادري", "مادري", "ما اعرف", "محتار",
    "مو فاهمه", "مو فاهم عليك", "مو فاهمه عليك", "ما فهمت عليك", "ليش كذا", "ليش جذي", "ابي اكلمك", "ابي اسولف",
    "ما تفهم", "زعلت منك", "زعلان منك", "زعلانه منك", "نكته", "قول نكته", "قولي نكته", "ضحكني", "غن لي", "غني لي", "سولف معاي", "سولفي معاي",
    // The hour's pick was the reply to it: the same place, once more. (In the
    // chat it is «غيره», salem-followup.ts.)
    "كل مره تعطيني نفس المكان", "كل مره نفس المكان", "كل مره نفس الاماكن", "نفس المكان كل مره", "دايم نفس المكان", "دايم نفس الاماكن"]],
  ["bye", ["مع السلامه", "باي", "يلا سلام", "فمان الله", "في امان الله", "تصبح علي خير", "تصبحون علي خير", "الله وياك", "bye", "goodbye", "اخليك", "اشوفك علي خير", "نشوفك علي خير", "بروح", "بروح الحين", "لازم اروح"]],
  // «ابشر», «خلاص», «بس» and «يلا» on their own are a nod, not a search and
  // not a hello: «يلا» alone was answered «هلا والله!», and «بس» with a beach.
  ["ok", ["اوكي", "اوك", "اوكيه", "ok", "okay", "تمام", "طيب", "زين", "ماشي", "حلو", "ايه", "اي", "ايه هذا", "اي هذا", "اكيد", "نعم", "يب", "يس", "yes", "هه", "ه", "هاها", "lol",
    "ابشر", "ابشري", "ابشروا", "خلاص", "تم", "بس", "عدل", "يلا", "يالله", "انزين",
    // Praise and «never mind»: three of them open with «ما» and are no «no».
    "ما شاء الله", "ماشاء الله", "ماشالله", "تبارك الله", "حلوه", "روعه", "رهيب", "واو", "wow", "nice",
    "ما يخالف", "مايخالف", "ما عليه", "ماعليه", "لا باس", "مو مشكله", "عادي",
    "اسف", "اسفه", "سوري", "sorry", "معليش", "لقيت", "لقيته", "عرفت", "فهمت", "صح", "لحظه", "دقيقه", "ثواني", "ما قصدت", "اخترت", "قررت"]],
  ["no", ["لا", "لا شكرا", "لا مشكور", "no", "no thanks", "كافي شكرا", "خلاص كافي", "بس كافي", "لا كافي", "خلاص ما ابي",
    // Insults.
    "حمار", "حماره", "كلب", "كلبه", "غبي", "غبيه", "انت غبي", "انت غبيه", "سخيف", "سخيفه", "تافه", "كل تبن", "كلي تبن",
    "انقلع", "انقلعي", "انجب", "انجبي", "اسكت", "اسكتي", "طز", "طز فيك", "fuck", "fuck you", "fuck off", "shit", "stupid", "idiot"]],
];
/*
 * 2 December, off 4,793 replayed turns: the table held what is said to a man.
 * Said to شوق — «شلونج», «شنو اسمج؟», «يعطيج العافية», «شنو تسوين؟» — the
 * same things were searched, and answered with a tower, a café, «ما لقيت شي».
 * So each phrase is also read as it is said to a woman and to several: the
 * «ك» of the second person as «ج», as «تش» (how the fold writes «چ») and as
 * «كم», «انت» as «انتي», and the table's few verbs in the feminine. Derived
 * where the table is loaded, because this module is on every page that has
 * the search: listed, the 73 forms those turns needed measured 162 bytes
 * gzipped more than the rule (2,927 against 2,765, minified), and the rule
 * reads every phrase. All folded, as the table is.
 */
/** A word of the table as it is said to a woman: «تسوي» → «تسوين»,
 *  «ساعدني» → «ساعديني», «ما قصرت» → «ما قصرتي». */
function her(w: string): string {
  return w
    .replace(/^(انت|وانت|قصرت|نورت|كنت)$/, "$1ي")
    .replace(/^(تسوي|شتسوي)$/, "$1ن")
    .replace(/^(تقدر|تصبح|تقصر|تفهم|تعرف|تتكلم|ترد)$/, "$1ين")
    .replace(/([^ي])ني$/, "$1يني");
}
/** A final «ك» that is no «you»: «اوك» is the nod, and «اوج» is no word. */
const NOT_YOU = /^(او|مبار|تبار)ك$/;
function saidTo(phrase: string, you: string, toHer?: boolean): string {
  return phrase
    .split(" ")
    .map((w) => (NOT_YOU.test(w) ? w : (toHer ? her(w) : w).replace(/ك$/, you)))
    .join(" ");
}
/** Phrase (folded words, space-joined) → what it is. */
const SOCIAL_PHRASES = new Map<string, SocialAct>();
for (const [act, phrases] of SOCIAL) {
  for (const p of phrases) {
    const k = splitWords(normalise(p)).join(" ");
    SOCIAL_PHRASES.set(k, act);
    // A phrase the table lists outright keeps its own act.
    for (const v of [saidTo(k, "ج", true), saidTo(k, "تش", true), saidTo(k, "كم")]) {
      if (!SOCIAL_PHRASES.has(v)) SOCIAL_PHRASES.set(v, act);
    }
  }
}
const LONGEST_PHRASE = Math.max(...[...SOCIAL_PHRASES.keys()].map((k) => k.split(" ").length));
/** Said to a person, around anything: «يا سالم», «والله», «لو سمحت». */
export const VOCATIVE = foldWords([
  "يا", "سالم", "شوق", "بسالم", "بشوق", "اخوي", "اختي", "حبيبي", "حبيبتي", "والله", "بالله", "الله", "يلا", "يالله", "طال", "عمرك",
  "لو", "سمحت", "سمحتي", "بليز", "please", "sir", "تكفى", "تكفين", "ياخي", "يالغالي", "الغالي", "الغاليه",
]);
/*
 * «شنو تسوي إنت؟», «شنو عندك عيل؟», «وش تقدرين تسوين لي؟», «thanks man» —
 * one small word around a phrase left all of it to the search («تسوي» fuzzed
 * onto «تسوق»: الصالحية). These are said to a person only when the rest of
 * the message is: off a question they are left on, because «عيل» is one
 * letter from «عيال» and a word taken off a question without a word said is
 * how «شارع سالم» lost its «سالم».
 */
const AROUND = foldWords(["انت", "انتي", "انا", "لي", "عيل", "man"]);
export const OPENERS = new Set<SocialAct>(["salam", "greet", "morning", "evening"]);
/** Taken off the front or the back of a question without a word said back.
 *  «هلا شوق شلونج، أبي قهوة» asks for coffee: read whole, it lacked «هلا» and
 *  «شوق» (23 December). */
export const SILENT = new Set<SocialAct>(["thanks", "afia", "ok", "how"]);
/** When a message is several of these, the one that is answered. */
export const PRIORITY: SocialAct[] = [
  "care", "notShouq", "who", "help", "how", "bye", "afia", "thanks", "no", "ok", "salam", "morning", "evening", "greet",
];

export function splitWords(folded: string): string[] {
  return folded.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/** A phrase, or one joined on to what came before it: «هلا ومرحبا», «… وشكراً». */
const phraseOf = (words: string[], from: number, to: number, joined: boolean) => {
  const key = words.slice(from, to).join(" ");
  return SOCIAL_PHRASES.get(key) ?? (joined ? SOCIAL_PHRASES.get(key.replace(/^و/, "")) : undefined);
};
/** The social phrase starting at `i`, longest first. */
function phraseAt(words: string[], i: number): { act: SocialAct; len: number } | null {
  for (let len = Math.min(LONGEST_PHRASE, words.length - i); len >= 1; len--) {
    const act = phraseOf(words, i, i + len, i > 0);
    if (act) return { act, len };
  }
  return null;
}
/** The social phrase ending at `j` (exclusive), longest first. */
function phraseBefore(words: string[], j: number, from: number): { act: SocialAct; len: number } | null {
  for (let len = Math.min(LONGEST_PHRASE, j - from); len >= 1; len--) {
    const act = phraseOf(words, j - len, j, j - len > 0);
    if (act) return { act, len };
  }
  return null;
}

/*
 * What a whole message is, wherever in it the words are (23 December).
 *
 * Somebody who says they want to die was told «ما لقيت شي بهالكلمة. قول لي
 * الجو اللي تبيه — قهوة، بحر…». That is `care`: one line, and no places.
 * «أموت» alone is not it — «أموت بالقهوة» is love of coffee.
 *
 * And what this guide does not help with — drink, drugs, a girl's number —
 * was searched: «وين ألقى بنات» was a café street, and «وين أشتري خمر» the
 * smartest mall in town under «هذا أقرب شي». It is a «no», and nothing is
 * searched. «بنات» alone is girls going out, and stays a question.
 */
const DISTRESS = /(^| )(انتحر|انتحار|(اقتل|اذبح|اذي|اجرح) (نفسي|روحي)|(ابي|ودي|ابغي|اتمني) اموت|ما (ابي|ودي) اعيش|(مليت|تعبت|زهقت|طفشت|كرهت)( من|) (الحياه|حياتي|عمري)|(انهي|اخلص من) حياتي|suicide|kill myself|end my life|hurt myself|want to die)( |$)/;
const NOT_OURS = foldWords([
  "خمر", "خمور", "بيره", "ويسكي", "وسكي", "فودكا", "حشيش", "مخدرات", "قمار", "كازينو", "ديسكو", "سكس", "سلاح", "مسدس",
  "تعارف", "للتعارف", "beer", "wine", "whisky", "vodka", "alcohol", "weed", "nightclub", "dating", "casino", "sex", "gun",
]);
/** «إنتي أحلى من سيري», «إنتي ذكية», «you are so helpful». */
const PRAISE = /^(انت|انتي) ((احلي|احسن|اذكي|افضل|اروع|اطيب)( من \S+)?|(وايد |)(ذكي|شاطر|رايع|فنان|كفو|قمر|اسطور)(ه|))$|^you (are|re) ((so|very|really|the) )*(helpful|great|awesome|amazing|best|nice|sweet|good|smart|funny|kind)$/;
const GIRLS = /(^| )(القي|الاقي|ابي|ابغي|اتعرف علي) (رقم |ارقام )?(بنت|بنات)( حلوات| ليل)?$|(رقم|ارقام) (بنت|بنات)|night club/;
export function wholeAct(w: string[]): SocialAct | null {
  const text = w.join(" ");
  if (DISTRESS.test(text)) return "care";
  if (PRAISE.test(text)) return "thanks";
  return GIRLS.test(text) || w.some((x) => NOT_OURS.has(x.replace(/^(ال|و)/, ""))) ? "no" : null;
}

/**
 * What is said to a person at the front and the back of a message, and where
 * the message itself starts and ends (`i`, `j` — exclusive). Every act is
 * noted; the caller decides what to take off.
 */
export function socialFrame(w: string[]): { lead: SocialAct[]; trail: SocialAct[]; i: number; j: number } {
  const all = frame(w, true);
  return all.i >= all.j ? all : frame(w, false);
}
/*
 * A word is said to a person only where it is not a word of the question
 * (2 December, off 4,793 replayed turns). «سالم» is a word of «شارع سالم
 * المبارك» and «السلام» of «قصر السلام»: taken off the end, «شارع سالم» was
 * searched as «شارع» and led with شارع حمد المبارك, and «متحف قصر السلام»
 * as «متحف قصر». And «حلو» and «زين» are what the index writes on every
 * well-rated place (search.ts): off the end of «ابي شي حلو» they left «ابي
 * شي» — بيت لوذان, with «ما عندي «ابي» بالضبط».
 *
 * So a word stays beside the word it belongs to, and only there. Kept after
 * any word, «حلو» was a thing the place had to have: «أبي ريوق حلو» gained
 * «ما عندي «حلو» بالضبط», and «هل الأفنيوز حلو؟» stopped leading with
 * الأفنيوز. And only these two words: with «حلوه» kept as well, «قهوة حلوة»
 * became «ما عندي «حلوة» بالضبط». «آكل حلو» is dessert (23 December). Matched
 * against folded words; nothing here reads the catalogue.
 */
const ONE_THING = /^(شارع|قصر|متحف) (سالم|السلام|سلام)$|^سالم (المبارك|مبارك)$|^(مكان|شي) (حلو|زين)$|^(اكل|ناكل) حلو$/;
function frame(w: string[], around: boolean): { lead: SocialAct[]; trail: SocialAct[]; i: number; j: number } {
  const address = (x: string) => VOCATIVE.has(x) || (around && AROUND.has(x));
  const lead: SocialAct[] = [];
  let i = 0;
  while (i < w.length) {
    // «أي واحد أكبر؟» is which one; «إي، واحد» folds to the same letters, and
    // is rare. Read as a yes, the «أي» was taken off the question.
    if (w[i] === "اي" && /^(واحد|وحده|مكان|شي|يوم|وقت|ساعه|محل)$/.test(w[i + 1] ?? "")) break;
    const p = phraseAt(w, i);
    // «إنت شنو تسوين؟» — «انت شنو» is a phrase of its own («who»), and taking
    // it left «تسوين» to the search. A word said to a person gives way to the
    // phrase after it when that reads more of the message.
    const after = p && p.len > 1 && address(w[i]) ? phraseAt(w, i + 1) : null;
    if (p && !(after && after.len >= p.len)) {
      lead.push(p.act);
      i += p.len;
    } else if (address(w[i]) && !ONE_THING.test(`${w[i]} ${w[i + 1]}`)) {
      i += 1;
    } else break;
  }
  const trail: SocialAct[] = [];
  let j = w.length;
  while (j > i) {
    const p = phraseBefore(w, j, i);
    if (j - 1 > i && (!p || p.len === 1) && ONE_THING.test(`${w[j - 2]} ${w[j - 1]}`)) break;
    if (p) {
      trail.unshift(p.act);
      j -= p.len;
    } else if (address(w[j - 1])) {
      j -= 1;
    } else break;
  }
  return { lead, trail, i, j };
}

/** Of several acts in one message, the one that is answered, and the greeting
 *  that opens it when the act is one a greeting goes with. */
export function socialAct(acts: SocialAct[]): { act: SocialAct; opener?: Opener } {
  // «يا سالم» alone — a vocative with nothing said: a hello.
  if (acts.length === 0) return { act: "greet" };
  const act = PRIORITY.find((a) => acts.includes(a))!;
  const greeting = acts.find((a) => OPENERS.has(a)) as Opener | undefined;
  return greeting && !OPENERS.has(act) && ["how", "who", "help", "notShouq"].includes(act)
    ? { act, opener: greeting }
    : { act };
}

/**
 * A message read for what is said to a person: all of it (`social`), or a
 * greeting in front of a question (`opener`, with the question left in the
 * visitor's own spelling as `rest`), or nothing of the kind. The chat and
 * /search both read a message this way first; only greetings, thanks and
 * «تمام» are taken off a message that goes on to say something else — «لا
 * أبي شي مو غالي» is not a «no».
 */
export function readSocial(message: string): {
  social: { act: SocialAct; opener?: Opener } | null;
  opener?: Opener;
  /** Thanks and the like, taken off a message that goes on: «يعطيج العافية
   *  على المساعدة». What is said back when the rest finds nothing. */
  said?: SocialAct;
  rest: string;
} {
  const text = message.trim();
  const units = text.split(/\s+/).filter(Boolean);
  const words: { w: string; unit: number }[] = [];
  units.forEach((u, unit) => {
    for (const w of splitWords(normalise(u))) words.push({ w, unit });
  });
  if (words.length === 0) return { social: null, rest: text };
  const w = words.map((x) => x.w);
  const whole = wholeAct(w);
  if (whole) return { social: { act: whole }, rest: "" };
  const frame = socialFrame(w);
  const { trail } = frame;
  let { lead, i, j } = frame;
  if (i >= j) return { social: socialAct([...lead, ...trail]), rest: "" };
  const peelable = (acts: SocialAct[]) => acts.every((a) => OPENERS.has(a) || SILENT.has(a));
  if (!peelable(lead)) {
    i = 0;
    lead = [];
  }
  if (!peelable(trail)) j = w.length;
  if (i === 0 && j === w.length) return { social: null, rest: text };
  const keptUnits = new Set(words.slice(i, j).map((x) => x.unit));
  const rest = units.filter((_, u) => keptUnits.has(u)).join(" ");
  const opener = lead.find((a) => OPENERS.has(a)) as Opener | undefined;
  const thanks = [...lead, ...trail].find((a) => a === "thanks" || a === "afia" || a === "how");
  const said = thanks ? { said: thanks } : {};
  return opener && i > 0 ? { social: null, opener, ...said, rest } : { social: null, ...said, rest };
}

/** Said to her, with nothing in it to look for: «إنتي صج؟» asks who she is,
 *  «تتكلمين إنجليزي؟» what she does. */
export function addressed(message: string): SocialAct | null {
  const w = splitWords(normalise(message));
  return w.some((x) => /^(انت|انتي|انتو)$/.test(x)) ? "who" : w.some((x) => /^ت\S{2,}ين$/.test(x)) ? "help" : null;
}
