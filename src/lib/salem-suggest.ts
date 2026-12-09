/**
 * سالم's typing help: suggestions while typing (S1), «قصدك:» on a near miss
 * (S2), the buttons under an answer (S3), the starters for the hour (S4), and
 * the «يدوّر عن…» line in his typing bubble (T3).
 *
 * Loaded on demand only (a runtime import() from SalemChat on first focus or
 * when the starters are due), never statically: /callcenter sat at 177.9K of
 * its 178K first-load budget on 9 December, and the owner chose not to raise
 * it. `MARKER` is what audit-js greps first-load chunks for, so a static
 * import anywhere fails the audit by name.
 *
 * Every offer is checked by `finds`, which reads a message the way the chat's
 * own answerLocally does and returns the cards it would show. A chip that
 * shows nothing, or a button that leaves the list as it is, is never drawn —
 * the prototype of 9 December measured 0 such offers with that check, where
 * a fixed list offered «للعيال» under answers it could not change. Nothing
 * here fetches, stores or sends: suggestions are computed in memory per
 * keystroke, which is what the free build's notice promises.
 *
 * `finds` mirrors four branches of answerLocally (SalemChat.tsx); its
 * agreement with them is held by tests/salem-suggest.test.mjs.
 */
import {
  buildIndex,
  declitic,
  FILLER,
  isTopicless,
  normalise,
  search,
  SYNONYMS,
  tokenize,
  type SearchIndex,
} from "@/lib/search";
import { answerFactor, answerOrder, readAsks, type AnswerClock } from "@/lib/answer-order";
import * as follow from "@/lib/salem-followup";
import type { ChatContext, FollowUp } from "@/lib/salem-followup";
import { formatShowPlaces } from "@/lib/salem-tools";
import { dayPart } from "@/lib/find-moment";
import { isKuwaitNight, isSummerMonth } from "@/lib/kuwait-time";
import { categories } from "@/lib/place-kit";
import type { Place } from "@/lib/places";

export const MARKER = "__SALEM_SUGGEST__";

/** Strings shown only once this chunk has loaded (the owner's wording, 9 December). */
export const SUGGEST_COPY = {
  working: (x: string) => `يدوّر عن «${x}»…`,
  workingMore: "يدوّر عن غيرها…",
  noMatchMeant: (w: string) => `ما لقيت «${w}». قصدك:`,
};

export type Guide = {
  index: SearchIndex;
  places: Place[];
  areas: Map<string, string>;
  bySlug: Map<string, Place>;
  lex: Lex;
};

const n = (s: string) => normalise(s).trim();
const stripAl = (s: string) => s.replace(/^(ال|لل|بال|وال)/, "");
const isLatin = (s: string) => /[a-z]/i.test(s);

/** Built once per catalogue. */
export function guide(places: Place[], index: SearchIndex = buildIndex(places)): Guide {
  return {
    index,
    places,
    areas: follow.areaIndex(places),
    bySlug: new Map(places.map((p) => [p.slug, p])),
    lex: buildLex(places),
  };
}

/* ---------- finds: what the chat would put on screen ---------- */

function rank(q: string, g: Guide, clock: AnswerClock) {
  const { hits } = answerOrder(q, search(q, g.index, { limit: 40 }), g.index, g.places, clock);
  const slugOf = (h: { doc: { id: string } }) => h.doc.id.replace(/^place:/, "");
  const ranked = hits.filter((h) => h.doc.kind === "place").map(slugOf).filter((s) => g.bySlug.has(s));
  return { hits, ranked };
}

/** The slugs the chat would show if `text` were sent now, read as answerLocally reads it. [] = nothing. */
export function finds(text: string, ctx: ChatContext | null, g: Guide, clock: AnswerClock): string[] {
  return read(text, ctx, g, clock).shown;
}

function read(text: string, ctx: ChatContext | null, g: Guide, clock: AnswerClock) {
  const bySlug = (s: string) => g.bySlug.get(s);
  const intent = follow.readFollowUp(text, ctx, null, g.areas, follow.screenOf(ctx, bySlug));
  let shown: string[] = [];
  let found = 0;
  if (ctx && intent.kind === "more") {
    shown = follow.nextPlaces(ctx);
    found = ctx.ranked.length;
  } else if (ctx && intent.kind === "refine" && intent.area) {
    const { there } = follow.inArea(ctx, intent.area, bySlug);
    shown = there.slice(0, 8);
    found = there.length;
  } else if (ctx && intent.kind === "refine") {
    const { hits, ranked } = rank(intent.query, g, clock);
    const within = follow.withinAnswer(ranked, ctx);
    if (within.length) {
      shown = follow.fitHits(hits, within, intent, bySlug, (h) => formatShowPlaces(intent.query, h, g.places).slugs).slugs;
      found = within.length;
    }
  } else if (intent.kind === "new" || intent.kind === "refine") {
    const { hits, ranked } = rank(intent.query, g, clock);
    if (ranked.length) {
      shown = formatShowPlaces(intent.query, hits, g.places).slugs;
      found = ranked.length;
    }
  }
  return { kind: intent.kind, shown, found };
}

/* ---------- T3: «يدوّر عن X…» ---------- */

const FILLER_SET = new Set([...FILLER.map(n), "هلا", "مرحبا", "السلام", "عليكم", "لو", "سمحت", "يعني", "طيب"]);

/** The topic of a query: greetings and filler off both ends. */
export function askedFor(query: string): string {
  const w = query.replace(/[،,.!?\u061F]/g, " ").trim().split(/\s+/).filter(Boolean);
  while (w.length && FILLER_SET.has(n(w[0]))) w.shift();
  while (w.length && FILLER_SET.has(n(w[w.length - 1]))) w.pop();
  return w.join(" ");
}

/** The words for his typing bubble, or "" for a message that is not a search. */
export function workingLine(intent: FollowUp): string {
  if (intent.kind === "more") return SUGGEST_COPY.workingMore;
  if (intent.kind !== "new" && intent.kind !== "refine") return "";
  const x = askedFor(intent.query);
  return x ? SUGGEST_COPY.working(x) : "";
}

/* ---------- S1: suggestions while typing ---------- */

type Entry = { show: string; kind: "kind" | "area" | "place"; keys: string[]; prior: number; slug?: string; latin?: true };
type Lex = { entries: Entry[]; vocab: Set<string>; spell: Map<string, string> };

// The words people open with (the evidence's first content words), each one a key the search reads.
const KINDS = ["مطعم", "قهوة", "سوق", "مول", "متحف", "حديقة", "بحر", "شاطئ", "عشا", "غدا", "فطور", "كافيه", "برجر", "سمك", "شاي", "كرك", "تراث"];
const KIND_PRIOR: Record<string, number> = { مطعم: 131, قهوة: 85, سوق: 44, مول: 37, متحف: 31, حديقة: 30, بحر: 27, عشا: 12, كافيه: 9, شاطئ: 8 };
// Arabizi and English heads → the Arabic word to show. Display only: every entry is still checked by `finds`.
const LATIN: Record<string, string> = {
  kahwa: "قهوة", gahwa: "قهوة", coffee: "قهوة", cafe: "كافيه", ba7ar: "بحر", bahar: "بحر", beach: "شاطئ", sea: "بحر",
  mat3am: "مطعم", restaurant: "مطعم", food: "مطعم", mall: "مول", souq: "سوق", souk: "سوق", museum: "متحف",
  park: "حديقة", dinner: "عشا", lunch: "غدا", breakfast: "فطور", burger: "برجر", fish: "سمك",
};

function buildLex(places: Place[]): Lex {
  const entries: Entry[] = [];
  for (const k of KINDS) entries.push({ show: k, kind: "kind", keys: [n(k)], prior: KIND_PRIOR[k] ?? 3 });
  for (const a of new Set(places.map((p) => p.areaAr))) entries.push({ show: a, kind: "area", keys: [n(a), stripAl(n(a))], prior: 5 });
  for (const p of places) {
    const keys = [n(p.nameAr), stripAl(n(p.nameAr))];
    if (p.name) keys.push(p.name.toLowerCase(), ...p.name.toLowerCase().split(/[\s-]+/).filter((w) => w.length > 2 && w !== "the"));
    entries.push({ show: p.nameAr, kind: "place", slug: p.slug, keys, prior: 4 });
  }
  for (const [lat, ar] of Object.entries(LATIN)) entries.push({ show: ar, kind: "kind", keys: [lat], prior: (KIND_PRIOR[ar] ?? 3) + 1, latin: true });
  // The vocabulary S2 corrects towards, and each folded form's catalogue spelling
  // (the prototype built «وين المباركيه», with ه for ة, from folded text).
  const vocab = new Set<string>();
  const spell = new Map<string, string>();
  const add = (orig: string) => {
    for (const w of orig.split(/\s+/)) {
      const f = stripAl(n(w));
      if (f.length < 2) continue;
      vocab.add(f);
      if (!spell.has(f)) spell.set(f, w.replace(/^ال/, ""));
    }
  };
  for (const p of places) {
    add(p.nameAr);
    add(p.areaAr);
  }
  for (const c of categories) add(c.ar);
  for (const k of [...KINDS, ...Object.keys(SYNONYMS)]) add(k);
  for (const k of Object.keys(SYNONYMS)) for (const t of tokenize(k)) for (const d of declitic(t)) vocab.add(stripAl(d));
  return { entries, vocab, spell };
}

const LONE = new Set(["ابي", "ابغي", "ودي", "وين", "شي", "مكان", "مو", "ما", "شنو", "وش", "في", "فيه", "عطني", "ممكن", "الحين", "اليوم", "هلا", ...FILLER.map(n)]);
// Replies that change an answer on screen.
const REPLIES = ["أرخص", "داخلي", "برا", "أهدى", "على البحر", "للعيال", "غيره"];

export type Suggestion = { label: string; send: string };

const areaLabel = (a: string) => "ب" + a;

/** Up to three things the typist may be heading for, each one checked to answer. */
export function suggest(draft: string, ctx: ChatContext | null, g: Guide, clock: AnswerClock): Suggestion[] {
  const raw = draft.trim();
  if (raw.length < 2 || isTopicless(raw)) return [];
  const words = raw.split(/\s+/);
  const last = words[words.length - 1];
  const content = words.filter((w) => !LONE.has(n(w)));
  if (content.length > 3 || content.length === 0) return [];
  const pre = isLatin(last) ? last.toLowerCase() : n(last);
  if (pre.length < (isLatin(pre) ? 3 : 2) || LONE.has(pre)) return [];
  const pre2 = isLatin(pre) ? pre : stripAl(pre);
  if (pre2.length < 2) return [];
  type Cand = { show: string; send: string; rank: number; reply?: true; slug?: string };
  const out: Cand[] = [];
  const onScreen = !!ctx && ctx.shown.length > 0;
  if (onScreen && words.length === 1)
    for (const r of REPLIES) if (n(r).startsWith(pre) || stripAl(n(r)).startsWith(pre2)) out.push({ show: r, send: r, rank: 1000, reply: true });
  if (onScreen && /^ب/.test(pre) && pre.length <= 3)
    for (const a of new Set(ctx!.ranked.map((s) => g.bySlug.get(s)?.areaAr).filter(Boolean) as string[]))
      if (("ب" + stripAl(n(a))).startsWith(pre) || ("ب" + n(a)).startsWith(pre)) out.push({ show: areaLabel(a), send: areaLabel(a), rank: 900, reply: true });
  // A multi-word draft is the head of a name or nothing of the kind: «سوق السم»
  // joined to the kind «سمك» gave «سوق سمك» (prototype, 9 December).
  let headOnly = false;
  if (words.length > 1) {
    const whole = n(content.join(" "));
    for (const e of g.lex.entries)
      if (e.kind !== "kind" && whole.length >= 4 && (e.keys[0].startsWith(whole) || e.keys[1]?.startsWith(stripAl(whole)))) {
        headOnly = true;
        out.push({ show: e.show, send: e.show, rank: 2000 + e.prior, slug: e.slug });
      }
  }
  if (!headOnly) {
    const before = content.slice(0, -1).map((w) => stripAl(n(w)));
    for (const e of g.lex.entries) {
      if (isLatin(pre) ? !e.latin && e.kind !== "place" : e.latin) continue;
      // A name matches by its head only: «بح» offered «مدينة صباح الأحمد البحرية» on its last word.
      const hit = e.keys.find((k) => k.startsWith(pre) || k.startsWith(pre2));
      if (!hit) continue;
      if (e.kind !== "kind" && before.some((w) => !n(e.show).includes(w))) continue;
      const send = e.kind === "kind" ? [...content.slice(0, -1), e.show].join(" ") : e.show;
      const whole = hit === pre || hit === pre2;
      out.push({ show: e.show, send, slug: e.slug, rank: (e.kind === "kind" ? 2 * e.prior : 100 + e.prior) - hit.length * 0.1 - (whole ? 50 : 0) });
    }
  }
  out.sort((a, b) => b.rank - a.rank);
  const seen = new Set<string>();
  const keep: Suggestion[] = [];
  for (const c of out) {
    if (seen.has(c.show) || n(c.show) === n(raw)) continue;
    seen.add(c.show);
    const a = read(c.send, c.reply ? ctx : null, g, clock);
    if (!a.shown.length) continue;
    if (c.slug && a.shown[0] !== c.slug) continue;
    if (c.reply && (a.kind === "new" || (a.shown.join() === ctx!.shown.join() && a.found >= ctx!.ranked.length))) continue;
    keep.push({ label: c.show, send: c.send });
    if (keep.length === 3) break;
  }
  return keep;
}

/* ---------- S2: «ما لقيت «X». قصدك:» ---------- */

const SOUND: [string, string][] = [["چ", "ك"], ["ج", "ك"], ["ج", "ق"], ["ي", "ج"], ["ت", "ث"], ["ق", "ج"], ["g", "q"], ["k", "q"], ["oo", "u"]];
const STOPLIST = new Set(["شلون", "متي", "متى", "باجر", "صوب", "جهه", "عند", "يوم", "انا"].map(n));

function variants(tok: string): string[] {
  const v = new Set<string>();
  const collapsed = tok.replace(/(.)\1+/g, "$1");
  if (collapsed !== tok) v.add(collapsed);
  for (const base of [tok, collapsed])
    for (const [a, b] of SOUND) {
      let i = base.indexOf(a);
      while (i >= 0) {
        v.add(base.slice(0, i) + b + base.slice(i + a.length));
        i = base.indexOf(a, i + 1);
      }
    }
  for (const head of ["وين", "ابي"]) if (tok.startsWith(head) && tok.length > head.length + 2) v.add(head + " " + tok.slice(head.length));
  return [...v];
}

/** One correction that answers, on a miss; null when there is none. Labels use the catalogue's spelling. */
export function meant(message: string, ctx: ChatContext | null, g: Guide, clock: AnswerClock): { word: string; fixed: string; line: string } | null {
  const words = message.trim().split(/\s+/);
  const { vocab, spell } = g.lex;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const tok = isLatin(w) ? w.toLowerCase() : n(w);
    if (tok.length < 3 || STOPLIST.has(tok) || vocab.has(stripAl(tok))) continue;
    for (const v of variants(tok)) {
      const parts = v.split(" ");
      const ok = parts.every((p) => (vocab.has(stripAl(p)) && stripAl(p).length >= 3 && !LONE.has(p)) || (parts.length > 1 && LONE.has(p)));
      if (!ok) continue;
      const shown = parts.map((p) => (spell.has(stripAl(p)) ? (/^ال/.test(p) ? "ال" : "") + spell.get(stripAl(p)) : LATIN[p] ?? p)).join(" ");
      const fixed = [...words.slice(0, i), shown, ...words.slice(i + 1)].join(" ");
      if (finds(fixed, ctx, g, clock).length) return { word: shown, fixed, line: SUGGEST_COPY.noMatchMeant(w) };
    }
  }
  return null;
}

/* ---------- S3: buttons that change the answer ---------- */

const BUTTONS = ["أرخص", "على البحر", "برا", "أهدى", "للعيال"];

/** At most three buttons that change the list, then «غيره» or «وين بالضبط؟». */
export function buttonsFor(ctx: ChatContext, g: Guide, clock: AnswerClock): string[] {
  const asked = new Set(tokenize(ctx.query).flatMap((t) => [t, stripAl(t), ...declitic(t)]));
  const summerDay = isSummerMonth(clock.month) && !isKuwaitNight(clock.hour);
  const counts = new Map<string, number>();
  for (const s of ctx.ranked) {
    const a = g.bySlug.get(s)?.areaAr;
    if (a) counts.set(a, (counts.get(a) ?? 0) + 1);
  }
  const areas = [...counts].filter(([, c]) => c < ctx.ranked.length).sort((a, b) => b[1] - a[1]).map(([a]) => a);
  // Kuwait City led 153 of 232 rows in the prototype: offered only when nothing else is.
  const area = areas.find((a) => a !== "مدينة الكويت") ?? areas[0];
  const pool = [...(summerDay ? ["داخلي"] : []), BUTTONS[0], ...(area ? [areaLabel(area)] : []), ...BUTTONS.slice(1)];
  const out: string[] = [];
  for (const b of pool) {
    if (out.length >= 3) break;
    if (tokenize(b).some((t) => asked.has(t) || asked.has(stripAl(t)) || declitic(t).some((d) => asked.has(d)))) continue;
    const a = read(b, ctx, g, clock);
    if (a.kind !== "refine" || !a.shown.length) continue;
    if (a.shown.join() !== ctx.shown.join() || a.found < ctx.ranked.length) out.push(b);
  }
  out.push(follow.nextPlaces(ctx).length > 0 ? "غيره" : "وين بالضبط؟");
  return out;
}

/* ---------- S4: starters for the hour and season ---------- */

const POOL = {
  morning: { rest: ["ريوق", "قهوة هادية", "مشي على البحر", "طلعة مع العيال"], summer: ["ريوق", "قهوة هادية", "مول مكيّف", "طلعة مع العيال"] },
  noon: { rest: ["غدا", "قهوة هادية", "طلعة مع العيال", "شي رخيص"], summer: ["غدا", "مول مكيّف", "قهوة هادية", "شي رخيص"] },
  evening: { rest: ["قهوة هادية", "عشا على البحر", "طلعة مع العيال", "شي رخيص"], summer: ["قهوة هادية", "بحر عقب المغرب", "طلعة مع العيال", "شي رخيص"] },
  night: { rest: ["عشا", "قهوة هادية", "سهرة", "شي رخيص"], summer: ["عشا", "قهوة هادية", "سهرة", "شي رخيص"] },
};
const SPARE = ["قهوة هادية", "شي رخيص", "مطعم", "مول", "طلعة مع العيال"];

/** Four starters that each find at least three places and do not lead with one the hour penalises. */
export function startersFor(g: Guide, clock: AnswerClock): string[] {
  const pool = POOL[dayPart(clock.hour)][isSummerMonth(clock.month) ? "summer" : "rest"];
  const out: string[] = [];
  for (const s of [...pool, ...SPARE]) {
    if (out.length === 4 || out.includes(s)) continue;
    const a = read(s, null, g, clock);
    if (a.found < 3) continue;
    const top = g.bySlug.get(a.shown[0]);
    if (!top || answerFactor(top, readAsks(s), clock) < 1) continue;
    out.push(s);
  }
  return out;
}

export { kuwaitClock } from "@/lib/answer-order";
