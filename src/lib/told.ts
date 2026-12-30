import { factAsked, type FactAsked, type Wants } from "@/lib/answer-wants";
import { CAFES, cafesIn, type Cafe, type CafeTag } from "@/lib/cafes";
import { placeFacts, type PlaceFacts } from "@/lib/place-facts";
import { toArabicDigits } from "@/lib/place-kit";
import type { Place } from "@/lib/places";
import { normalise, tokenize } from "@/lib/search";
import { keepTimes, sayTimes } from "@/lib/spoken-times";
import { liveTrends, trendsWithin, type Trend } from "@/lib/trends";
import type { SpeechPart } from "@/lib/voice-lines";

/**
 * The answers that are not «where»: a fact about a place, which café, and what
 * is on in Kuwait («improve places knowlague shoug», «and cafe and trands at
 * kuwait», 23 December).
 *
 * answer-wants.ts reads the question and answer-order.ts hands it on as
 * `wants`; this turns it into her words and the rows under them, for the page
 * and for سالم's chat alike. Every fact comes from a file that keeps its
 * sources (data/*.json). What nobody could prove is not there, and she says so
 * and gives the number to ring instead.
 *
 * It rides with the answer engine, on the first question, and may not import
 * the catalogue: whoever calls it has the places.
 */

type About = Pick<Place, "slug" | "nameAr" | "closed">;

export interface Told {
  /** Her words, in place of the usual answer. None: that one stands, and the
   *  rows go under it. */
  parts: SpeechPart[];
  /** A fact's place, with what can be pressed: its phone, its account, its site. */
  fact?: { slug: string; what: FactAsked; facts?: PlaceFacts };
  /** Its heading, and the cafés, the best answer first. */
  cafes?: { title: string; list: readonly Cafe[] };
  trends?: { title: string; list: readonly Trend[] };
}

/** «ب» in front of an area: «بالسالمية», «بحولي». */
const at = (area: string) => `ب${area}`;
const line = (text: string): SpeechPart => {
  const say = sayTimes(text);
  return say === text ? { text } : { text: keepTimes(text), say };
};
const note = (text: string): SpeechPart => ({ ...line(text), note: true });
const stop = (text: string) => (/[.؟!]$/.test(text) ? text : `${text}.`);

/** A phone number is read out a digit at a time, not as twenty-two million. */
const numberLine = (before: string, number: string): SpeechPart => ({
  text: `${before}${toArabicDigits(number)}.`,
  say: `${before}${toArabicDigits(number).split("").join(" ")}.`,
});
/** Who to ring, said after «ما عندي»: the honest end of a fact nobody proved. */
const unknown = (what: string, f?: PlaceFacts): SpeechPart => {
  const number = f?.phone ?? f?.hotline;
  return number ? numberLine(`${what} اتصل فيهم قبل لا تروح: `, number) : line(`${what} اسألهم قبل لا تروح.`);
};

/** What a place's record says about the thing asked, or that it does not say. */
export function factParts(place: About, what: FactAsked): SpeechPart[] {
  const name = place.nameAr;
  const f = placeFacts(place.slug);
  // Asked when it opens, a place that is gone is answered with that.
  if (place.closed) return [line(`${name}: ${stop(place.closed)}`), ...(f?.noteAr ? [note(stop(f.noteAr))] : [])];
  const also = f?.noteAr ? [note(stop(f.noteAr))] : [];
  switch (what) {
    case "hours":
      return f?.hoursAr ? [line(`${name}: ${stop(f.hoursAr)}`), ...also] : [unknown(`ما عندي أوقات ${name} بالضبط.`, f), ...also];
    case "entry":
      return f?.entryAr ? [line(`دخول ${name}: ${stop(f.entryAr)}`), ...also] : [unknown(`ما عندي سعر الدخول حق ${name}.`, f)];
    case "phone":
      if (f?.phone ?? f?.hotline) return [numberLine(`رقم ${name}: `, (f?.phone ?? f?.hotline)!)];
      return [line(f?.instagram ? `ما عندي رقم ${name}، بس هذا حسابهم بالانستقرام.` : `ما عندي رقم ${name}.`)];
    case "instagram":
      return [line(f?.instagram ? `هذا انستقرام ${name}.` : `ما عندي انستقرام ${name}.`)];
    case "website":
      return [line(f?.website ? `هذا موقع ${name} على النت.` : `ما عندي موقع ${name} على النت.`)];
    case "booking":
      return f?.status === "booking"
        ? [line(f.noteAr ? `${name}: ${stop(f.noteAr)}` : `${name} بحجز.`)]
        : [unknown(`ما أدري إذا ${name} بحجز.`, f)];
    case "parking": {
      const said = [f?.entryAr, f?.noteAr].find((t) => t && /موقف|مواقف/.test(t));
      return [line(said ? `${name}: ${stop(said)}` : `ما عندي شي عن مواقف ${name}.`)];
    }
  }
}

/** A tag after «كافيه»: what makes it that one. */
const THAT: Record<CafeTag, string> = {
  specialty: "قهوة مختصة",
  roastery: "محمصة",
  matcha: "ماتشا",
  quiet: "كافيه هادي",
  work: "كافيه ينفع للشغل والدراسة",
  family: "كافيه حق العيال",
  sea: "كافيه على البحر",
  outdoor: "كافيه بقعدات برا",
  late: "كافيه لآخر الليل",
  early: "كافيه يفتح بدري",
  "drive-thru": "قهوة درايف ثرو",
  dessert: "حلو وقهوة",
  breakfast: "كافيه حق الريوق",
  traditional: "قهوة شعبية",
};

/** The cafés that answer: every tag asked for first, then the ones with some of them. */
export function cafesFor(tags: readonly CafeTag[], area?: string): Cafe[] {
  const from = area ? cafesIn(area) : [...CAFES];
  if (!tags.length) return from;
  const kept = from.map((c, i) => ({ c, i, n: tags.filter((t) => c.tags.includes(t)).length })).filter((x) => x.n > 0);
  return kept.sort((a, b) => b.n - a.n || a.i - b.i).map((x) => x.c);
}

function cafesTold(wants: Extract<Wants, { kind: "cafes" }>, elsewhere: boolean): Told | null {
  const { tags, area } = wants;
  // A place asked for by name is that place («قهوة بالأفنيوز»), not a list.
  if (wants.slug) return null;
  const kind = tags[0];
  let list = cafesFor(tags, area);
  // None of that kind there, and some of another: say which part is missing.
  const missed = !list.length && !!area && !!kind;
  if (missed) list = cafesIn(area);
  const [top] = list;
  if (!top) return null;
  const there = area ? ` ${at(area)}` : "";
  return {
    // Asked for a kind the guide's own places cannot answer, or in a part of
    // Kuwait it has none in («كافيه بالجهراء»), the café is the answer. «قهوة
    // بالسالمية» keeps the guide's, with these under it.
    parts: !kind && !elsewhere
      ? []
      : [
          ...(missed ? [note(`ما عندي ${THAT[kind]}${there}، بس هذي كافيهات هناك.`)] : []),
          line(`جرّب ${top.nameAr ?? top.name} ${at(top.areaAr)}${top.atAr ? `، ${top.atAr}` : ""}. ${stop(top.knownForAr)}`),
        ],
    cafes: { title: `${kind && !missed ? CAFE_TITLE[kind] : "كافيهات"}${there}`, list },
  };
}
/** The heading over cafés of one kind. */
const CAFE_TITLE: Record<CafeTag, string> = {
  specialty: "قهوة مختصة",
  roastery: "محامص",
  matcha: "ماتشا",
  quiet: "كافيهات هادية",
  work: "كافيهات تنفع للشغل والدراسة",
  family: "كافيهات حق العيال",
  sea: "كافيهات على البحر",
  outdoor: "كافيهات بقعدات برا",
  late: "كافيهات لآخر الليل",
  early: "كافيهات تفتح بدري",
  "drive-thru": "قهوة درايف ثرو",
  dessert: "حلو وقهوة",
  breakfast: "كافيهات حق الريوق",
  traditional: "قهاوي شعبية",
};

/** What is on: this week's first, then what comes after it; and in each, what
 *  somebody can go to before a cold spell or a holiday. */
export function trendsFor(about: Trend["kind"] | undefined, now: Date = new Date()): Trend[] {
  const soon = new Set(trendsWithin(now, 7).map((t) => t.id));
  const rank = (t: Trend) => (soon.has(t.id) ? 0 : 2) + (t.placeSlug || t.url || t.instagram ? 0 : 1);
  return liveTrends(now)
    .filter((t) => !about || t.kind === about)
    .map((t, i) => ({ t, i }))
    .sort((a, b) => rank(a.t) - rank(b.t) || a.i - b.i)
    .map((x) => x.t);
}

/** What a question about what is on is after, past its kind, and how a record
 *  that has it is written: «معرض» is not a concert on Friday. */
const AFTER: [RegExp, RegExp][] = [
  [/خيم|خيام|camp/, /تخييم/],
  [/كشت/, /كشت/],
  [/معرض|معارض|بازار|سوق/, /معرض|سوق/],
  [/حفل|كونسرت|concert|غنا/, /حفل|غنا|اغاني|اوركسترا/],
  [/ماراثون|ركض|marathon|run/, /ماراثون|ركض/],
  [/خيل|فروسيه|horse/, /خيل|فروسيه/],
];
/** «فعاليات للعيال» is not only events: most of what is new for them is a place. */
const FOR_KIDS = /عيال|اطفال|يهال|kids/;
const HAS_KIDS = /عيال|العاب (?:نفخ|ناعمه|زفاري)|عوايل/;
const FASHION = /ترند|trend/;
const MATCH = /مبارا|ماتش|match/;

const TREND_TITLE: Record<Trend["kind"], string> = {
  event: "فعاليات الكويت",
  season: "موسمه الحين",
  food: "أكل وقهوة",
  place: "أماكن جديدة",
  sport: "رياضة وسباقات",
};

function trendsTold(about: Trend["kind"] | undefined, now: Date, asked: string, first?: string): Told | null {
  const text = normalise(asked);
  const fashion = !about && FASHION.test(text);
  const kids = FOR_KIDS.test(text);
  if (kids) about = undefined;
  let list = trendsFor(about, now);
  const none = about && !list.length;
  if (none) list = trendsFor(undefined, now);
  const front = (is: (t: Trend) => boolean) => { list = [...list.filter(is), ...list.filter((t) => !is(t))]; };
  if (kids) front((t) => HAS_KIDS.test(normalise(`${t.titleAr} ${t.whatAr}`)));
  for (const [asks, has] of AFTER) if (asks.test(text)) front((t) => has.test(normalise(`${t.titleAr} ${t.whatAr}`)));
  // «شنو الترند؟» is where people have started going and what they are eating,
  // the newest first, and none of it has an end.
  if (fashion) {
    const inFashion = (t: Trend) => (t.kind === "place" || t.kind === "food") && !t.until;
    list = [...list.filter(inFashion).sort((a, b) => (b.from ?? "").localeCompare(a.from ?? "")), ...list.filter((t) => !inFashion(t))];
  }
  if (first) front((t) => t.id === first);
  if (!list.length) return null;
  const [top] = list;
  return {
    parts: [
      ...(none ? [note("ما عندي من هالنوع الحين، بس هذا اللي صاير.")] : MATCH.test(text) ? [note("ما عندي جدول المباريات، بس هذي رياضة وسباقات صايرة.")] : []),
      line(`${top.titleAr}: ${[top.whenAr, top.whereAr].filter(Boolean).join("، ")}.`),
      { ...line(stop(top.whatAr)), note: true },
    ],
    trends: { title: kids ? "صاير بالكويت، والعيال أول" : fashion ? "ترند الكويت" : about && !none ? TREND_TITLE[about] : "صاير بالكويت", list },
  };
}

/** The words that ask, which name no place. */
const ASKING = /^(?:متي|كم|جم|بكم|بجم|هل|شلون|وين|شنو|وش|شو|ايش|عندهم|عندكم|عندك|فيه|في|هناك|عليه|حق|اليوم|باجر|الحين|بالضبط|لو سمحت|when|what|how|much|is|the|does)$/;

/** Her answer to a question that is not «where», or null to answer it as before.
 *  `asked` is the question, `elsewhere` that the guide has nothing in the area
 *  it names, and `first` the thing that is on whose card was tapped. */
export function tell(
  wants: Wants | undefined,
  places: readonly About[],
  { asked = "", elsewhere = false, first, now = new Date() }: { asked?: string; elsewhere?: boolean; first?: string; now?: Date } = {}
): Told | null {
  if (!wants) return null;
  if (wants.kind === "cafes") return cafesTold(wants, elsewhere);
  if (wants.kind === "trends") return trendsTold(wants.about, now, asked, first);
  const place = places.find((p) => p.slug === wants.slug);
  if (!place) {
    // «متى يفتح بيت القرين؟»: a place was said, and the guide does not have it.
    const said = (factAsked(asked)?.rest ?? "").split(/\s+/).filter((w) => w && !ASKING.test(normalise(w).replace(/[^\p{L}\p{N}]/gu, ""))).join(" ");
    return { parts: [line(tokenize(said).length ? `ما عندي «${said}» بالدليل، فما أعرف عنه هالشي.` : "أي مكان تقصد؟ قول لي اسمه وأقول لك.")] };
  }
  return { parts: factParts(place, wants.what), fact: { slug: place.slug, what: wants.what, facts: placeFacts(place.slug) } };
}
