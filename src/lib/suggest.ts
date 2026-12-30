import { FILLER, STOP, SYNONYMS, WANT_WORDS, declitic, normalise, tokenize, type SearchIndex } from "@/lib/search";
import { categories } from "@/lib/place-kit";
import type { Place } from "@/lib/places";

/**
 * What a question still being typed is heading for (23 December, «improve
 * search»).
 *
 * The engine reads finished words. Handed half of one it took any word in any
 * description that starts that way: «الاف», which is half of «الأفنيوز»,
 * suggested a museum for its «آلاف القطع», and one letter said «ما لقيت شي».
 * Here half a word is read against a short list instead: the places by name,
 * the areas, and what people ask for.
 *
 * `readTyping` gives the question to ask the engine meanwhile and the rows to
 * offer. Both follow from the words alone, so a shared address finds what the
 * typing found, and a question whose words are whole is never touched. Every
 * offered word is asked of the engine first: one that finds nothing is not
 * offered.
 *
 * It rides with the engine, on the first question. The list is made from the
 * live records, so a place added in the admin board is in it.
 */

export type Idea =
  | { kind: "place"; text: string; slug: string }
  /** `text` is the whole question with the word finished in it; `count`, how
   *  many places it finds, only where the question is that one word. */
  | { kind: "word"; text: string; count?: number };

export interface Reading {
  query: string;
  ideas: Idea[];
}

/** What people ask for, the commonest first. */
const TOPICS = [
  "قهوة", "مطعم", "بحر", "كافيه", "مول", "سوق", "عشا", "غدا", "ريوق", "حديقة", "متحف", "ملاهي", "ألعاب", "عيال",
  "شاطئ", "سمك", "برجر", "شيشة", "تمشية", "سهرة", "شاي", "كرك", "حلويات", "مسجد", "أبراج", "تراث", "غروب", "جزيرة",
  "مزارع", "شاليه", "أكل كويتي", "تخييم", "تصوير", "فن", "مسرح", "كتب", "سينما", "كوفي", "مقهى", "كورنيش",
];
/** How it should be: after a topic, or alone. The second form follows «قهوة», «طلعة». */
const QUALITIES: [string, string?][] = [
  ["هادي", "هادية"], ["رخيص", "رخيصة"], ["مكيّف", "مكيّفة"], ["داخلي", "داخلية"], ["برا"], ["ببلاش"], ["رومانسي", "رومانسية"], ["راقي", "راقية"],
];
/** Where and with whom, said as it is said: «عشا عل…» is on its way to one of these. */
const TAILS = ["على البحر", "عالبحر", "مع العيال", "للعيال", "حق العيال", "مع الربع", "مع الأهل", "بالليل"];
/** The same words on a Latin keyboard. */
const LATIN: Record<string, string> = {
  coffee: "قهوة", gahwa: "قهوة", kahwa: "قهوة", qahwa: "قهوة", cafe: "كافيه", restaurant: "مطعم", mat3am: "مطعم", food: "مطعم",
  sea: "بحر", ba7ar: "بحر", bahar: "بحر", beach: "شاطئ", mall: "مول", souq: "سوق", souk: "سوق", market: "سوق", park: "حديقة",
  museum: "متحف", mosque: "مسجد", breakfast: "ريوق", lunch: "غدا", dinner: "عشا", burger: "برجر", fish: "سمك", kids: "عيال",
  shisha: "شيشة", tea: "شاي", karak: "كرك", dessert: "حلويات", island: "جزيرة", camping: "تخييم", games: "ألعاب", "3ayal": "عيال",
};
/** A name says what it is before it says which: «سوق», «شارع». */
const KINDS = new Set(
  ["سوق", "شاطئ", "شارع", "مركز", "متحف", "حديقة", "بيت", "برج", "أبراج", "قصر", "مجمع", "مدينة", "مقاهي", "كافيهات", "souq", "street", "mall"].map(normalise)
);
/** Words around a question, which narrow nothing and finish as nothing else. */
const AROUND = new Set([...FILLER, ...WANT_WORDS, ...STOP, "ع", "او", "حق", "مكان", "اماكن", "الخير", "بالخير", "al"].map(normalise));

interface Word {
  text: string;
  her?: string;
  /** Folded, without «ال». */
  key: string;
  herKey?: string;
  kind: "topic" | "quality" | "area";
  latin: string[];
}
interface Name {
  slug: string;
  text: string;
  /** Its words, folded, with their «ال»: one list for each language it is in. */
  keys: string[][];
}
export interface Words {
  words: Word[];
  names: Name[];
}

const bare = (w: string) => (w.length > 3 && w.startsWith("ال") ? w.slice(2) : w);
/** The words whose «هادي» is «هادية»: a feminine one, typed with its ة or a ه,
 *  «سينما» with neither, and anything plural. Not every ه: «كافيه» and «شاليه»
 *  are not. */
const HERS = new Set(
  [...TOPICS.filter((t) => t.endsWith("ة")), "طلعة", "جلسة", "قعدة", "مطاعم", "أماكن", "شواطئ", "ألعاب", "مقاهي", "قهاوي", "ملاهي", "حدائق", "متاحف", "أسواق", "مزارع", "أبراج", "سينما", "كتب"].map((w) => bare(normalise(w)))
);
const isHers = (word: string) => /(?:ة|ات)$/.test(word) || HERS.has(bare(normalise(word)));
const split = (s: string) => normalise(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Made once for a set of places. */
export function buildWords(places: Place[]): Words {
  const words: Word[] = [];
  const add = (kind: Word["kind"], text: string, her?: string, latin: string[] = []) => {
    const key = bare(normalise(text));
    if (!words.some((w) => w.key === key)) words.push({ text, her, key, herKey: her && normalise(her), kind, latin });
  };
  for (const t of TOPICS) add("topic", t, undefined, Object.keys(LATIN).filter((k) => LATIN[k] === t));
  for (const c of categories) add("topic", c.ar);
  for (const [him, her] of QUALITIES) add("quality", him, her);
  const areas = new Map<string, { latin: string; n: number }>();
  for (const p of places) areas.set(p.areaAr, { latin: p.area, n: (areas.get(p.areaAr)?.n ?? 0) + 1 });
  for (const [a, { latin }] of [...areas].sort((x, y) => y[1].n - x[1].n)) add("area", a, undefined, [split(latin).filter((w) => w !== "al").join("")]);
  const weight = (p: Place) => (p.featured ? 1 : 0) + (p.rating ?? 4) / 5;
  const names = [...places]
    .sort((a, b) => weight(b) - weight(a))
    .map((p) => ({ slug: p.slug, text: p.nameAr, keys: [split(p.nameAr), split(p.name).filter((w) => w !== "the" && w !== "al")] }));
  return { words, names };
}

let meanings: Set<string> | null = null;
/** Is this a word already, and not the start of one? In the engine's table of
 *  meanings, or a word of the list itself — not merely somewhere in the prose. */
function isWord(folded: string, { words, names }: Words): boolean {
  meanings ??= new Set(Object.keys(SYNONYMS).flatMap(tokenize));
  if (AROUND.has(folded)) return true;
  const own = (t: string) =>
    meanings!.has(t) || words.some((w) => w.key === t || w.herKey === t || w.latin.includes(t)) || names.some((n) => n.keys.some((k) => k.some((w) => bare(w) === t)));
  const tokens = tokenize(folded);
  return tokens.length > 0 && tokens.every((t) => own(t) || declitic(t).some(own));
}

/** What is joined onto the front of a word: «بالس» is «بال» and the start of one. */
const JOINED = ["", "وبال", "بال", "عال", "فال", "وال", "لل", "ال", "ب", "ل", "ع", "و"];
/** The finished word with it: «بالس» on its way to «السالمية» is «بالسالمية». */
function join(joined: string, word: string): string {
  const al = word.startsWith("ال");
  const stem = al ? word.slice(2) : word;
  if (!joined) return word;
  if (joined === "ل" && al) return `لل${stem}`;
  if (joined.length === 1) return al ? `${joined}ال${stem}` : joined + stem;
  return joined + stem;
}

const MAX_WORDS = 3;
const MAX_NAMES = 4;

/** Read the typing. `find` is the engine's places for a question, best first,
 *  and none when the answer would own up to lacking a word of it. */
export function readTyping(typed: string, list: Words, index: SearchIndex, find: (q: string) => Place[]): Reading {
  const text = typed.replace(/\s+/g, " ").trimStart();
  const said = text.trimEnd().split(" ").filter(Boolean);
  const last = said[said.length - 1] ?? "";
  const half = split(last).join("");
  const plain: Reading = { query: text.trim(), ideas: [] };
  // «ههههه» folds to one letter, and is not the start of a word. A figure is a whole one: «رقم ٣».
  if (!half || /\s$/.test(text) || (half.length < 2 && (last.length > 2 || /^\p{N}$/u.test(half)))) return plain;

  const before = said.slice(0, -1);
  const head = before.map(normalise);
  const about = head.filter((w) => !AROUND.has(w)).map(bare);
  const stem = half.length > 2 && half.startsWith("ال") ? half.slice(2) : half;
  const latin = /^[a-z0-9]+$/.test(half);
  // «السي» is not «سي», which is «sea» in Arabic letters.
  const done = isWord(half, list) && stem !== "سي";
  const around = AROUND.has(half);
  // «بال», «لل», one Latin letter: nothing is said yet. And «أبي شي» asks for nothing beginning with «شي».
  if ((JOINED.includes(half) && half.length > 1) || (latin && half.length < 2)) return { query: before.join(" "), ideas: [] };
  if (around && before.length) return plain;

  /* ── the places this is the start of ── every word but the last is whole in
     the name, and the last begins one: «سوق المب» is one place. */
  const named: { name: Name; at: number }[] = [];
  if (!around)
    for (const name of list.names)
      for (const key of name.keys) {
        if (about.some((w) => !key.some((k) => bare(k) === w))) continue;
        const i = key.findIndex((k) => !about.includes(bare(k)) && (k.startsWith(half) || bare(k).startsWith(stem)));
        if (i < 0) continue;
        // «المب» begins «سوق المباركية» as much as «أبر» begins «أبراج»; «سو» begins no souq more than another.
        const kind = key.length > 1 && KINDS.has(bare(key[0]));
        // Typed with its «ال» is typed as it is written: «الأفنيوز» before «أبراج».
        const at = (kind ? (i ? i - 1 : 0.6) : i) + (key[i].startsWith(half) ? 0 : 0.2);
        // Deep in a name, a start is a coincidence and a whole word is not; and neither is one after the rest of it.
        if (i > 1 && about.length < i && (half.length < 3 || (done && bare(key[i]) !== stem))) continue;
        named.push({ name, at });
        break;
      }
  named.sort((a, b) => a.at - b.at);
  const lead = named[0] && named[0].at < 0.5 ? named[0].name : null;

  /* ── the words it may be ── */
  const words = new Map<string, string | null>();
  const offer = (w: string, area: string | null = null) => {
    if (normalise(w) !== normalise(text) && !words.has(w)) words.set(w, area);
  };
  if (!latin) {
    const prev = head[head.length - 1] ?? "";
    const led = ["علي", "ع", "مع", "حق"].includes(prev);
    // «عشا على الب» is on its way to «على البحر», whatever comes before it.
    if (half.length > 1 || led)
      for (const t of TAILS) {
        const n = led ? 2 : 1;
        if (normalise(t).startsWith(said.slice(-n).map(normalise).join(" "))) offer([...said.slice(0, -n), t].join(" "));
      }
    const her = isHers(before[before.length - 1] ?? "");
    for (const w of list.words)
      for (const joined of JOINED) {
        const rest = half.slice(joined.length);
        if (!half.startsWith(joined) || !rest || !(w.key.startsWith(rest) || (her && w.herKey?.startsWith(rest)))) continue;
        if (w.kind === "area") {
          // «البنيد القار», «مع السالمية»: nobody says it. And one letter after another word names no area.
          if (led || (joined.endsWith("ال") && !w.text.startsWith("ال")) || (joined === "لل" && !w.text.startsWith("ال"))) continue;
          // Nor after a word already whole: «عشا» is not «عشارع الخليج».
          if (rest.length < (done ? 3 : joined.length === 1 || (!joined && about.length) ? 2 : 1)) continue;
        } else if (w.kind === "quality") {
          if (joined || led || named.length) continue;
        } else if (joined === "و") {
          // «قهوة وق» is not on its way to «قهوة وقهوة».
          if (!about.length || about.includes(bare(w.key))) continue;
        } else if (about.length || led || (joined && (joined !== "ال" || rest.length < 2 || w.text.includes(" ")))) continue;
        offer([...before, join(joined, her && w.her ? w.her : w.text)].join(" "), about.length && w.kind === "area" ? w.text : null);
        break;
      }
  } else if (!about.length)
    for (const w of list.words) if (w.latin.some((l) => l.startsWith(half) && l !== half)) offer([...before, w.text].join(" "));

  const ideas: Idea[] = [];
  for (const [w, area] of words) {
    if (ideas.length === MAX_WORDS) break;
    // The place itself is offered below under the same name, and «مطاعم» asks what «مطعم» did.
    if (named.some((n) => n.name.text === w) || (w === "مطاعم" && words.has("مطعم"))) continue;
    const found = find(w);
    // «سوق الجابرية»: there is no such thing in the guide, and the engine answers with the City's. «حديقة
    // حولي» was offered, and then «ما عندي «حديقة» بالضبط».
    if (!found.length || (area && !found.slice(0, 3).some((p) => p.areaAr === area))) continue;
    ideas.push(about.length ? { kind: "word", text: w } : { kind: "word", text: w, count: found.length });
  }
  const places: Idea[] = named.slice(0, MAX_NAMES).map(({ name }) => ({ kind: "place", text: name.text, slug: name.slug }));
  // Three letters into a name, the name is what is being typed.
  const rows = lead && half.length > 2 ? [...places, ...ideas] : [...ideas, ...places];

  const as = (query: string): Reading => ({ query, ideas: rows });
  // One letter is not a question yet, and after other words it says nothing about them.
  if (half.length < 2) return as(before.join(" "));
  if (done || !rows.length) return as(plain.query);
  const first = ideas[0]?.text;
  // A word some descriptions use («حلو», «قديم») is asked as it stands, unless a name begins with it.
  const prose = stem.length > 2 && tokenize(half).every((t) => (index.postings.get(t)?.length ?? 0) > 2);
  // Several names begin so: the engine finds them all by their start, once it is long enough to say anything.
  const several = named.filter((n) => n.at < 0.5).length > 1 && stem.length > 2 && !prose;
  if (lead && !several && (half.length > 2 || !first)) return as(lead.text);
  if (first && !prose && !lead) return as(first);
  return as(named.length && !first && !prose && !several ? named[0].name.text : plain.query);
}
