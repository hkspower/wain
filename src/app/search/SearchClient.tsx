"use client";

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { createPortal } from "react-dom";
import SearchMap from "@/components/SearchMap";
import SearchResults, { optionId } from "@/components/SearchResults";
import SearchPlan from "@/components/SearchPlanLazy";
import ShouqAnswer from "@/components/ShouqAnswer";
import VoiceControls from "@/components/VoiceControls";
import SearchHub from "@/components/SearchHub";
import PlaceCard from "@/components/PlaceCard";
import CategoryIcon from "@/components/CategoryIcon";
import { IconCall, IconClose, IconMap, IconRetry, IconSearch } from "@/components/icons";
import { RESULTS_COUNT, categories, countAr, toArabicDigits } from "@/lib/place-kit";
import { usePlaces } from "@/lib/usePlaces";
import type { DocKind } from "@/lib/search";
import { useListboxKeys } from "@/lib/useListboxKeys";
import { answerParts } from "@/lib/voice-lines";
import { kuwaitHour, kuwaitMonth } from "@/lib/kuwait-time";
import type { Place } from "@/lib/places";
import { prepare, speak, stop as stopVoice, useVoice } from "@/lib/voice";
import { haptic } from "@/lib/haptics";
import { callActive, callListening } from "@/lib/wain-ai-bus";
import { noteTypedQuestion, writeJob } from "@/lib/agent-job";

const FILTERS: { id: DocKind | "all"; label: string }[] = [
  { id: "all", label: "الكل" },
  { id: "place", label: "أماكن" },
  { id: "category", label: "تصنيفات" },
  { id: "area", label: "مناطق" },
  { id: "page", label: "صفحات" },
];

/** The results list, named so the box can point at the option that moved. */
const LISTBOX_ID = "wain-search-results";

const SUGGESTIONS = ["قهوة هادية", "طلعة مع العيال", "بحر", "أكل كويتي", "متحف", "السالمية"];

type Engine = Pick<typeof import("@/lib/search"), "buildIndex" | "search" | "highlight"> &
  Pick<typeof import("@/lib/answer-order"), "answerOrder" | "kuwaitClock" | "readQuestion">;

export default function SearchClient() {
  const router = useRouter();
  const params = useSearchParams();
  const { places } = usePlaces();

  const [q, setQ] = useState(params.get("q") ?? "");
  const [kind, setKind] = useState<DocKind | "all">("all");
  // Shared between the map and the list: pointing at either end highlights the
  // other, so the two read as one view of the same results.
  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  /* The place the share panel acts on, apart from the one under the pointer.
     They were one state, so on a desktop every row and pin the mouse crossed
     moved «رسّلها للربع» and «غيّر» to that place, and leaving it dropped the
     panel back to the first result (UX survey M1, 26 November). Hover still
     lights the row and its pin; only a choice moves the panel: her «رسّلها»,
     a chip in the panel, or a pin tapped where there is no hover. */
  const [planSlug, setPlanSlug] = useState<string | null>(null);
  const pick = useCallback((slug: string | null) => {
    setActiveSlug(slug);
    setPlanSlug(slug);
  }, []);
  const mapActive = useCallback((slug: string | null) => {
    setActiveSlug(slug);
    if (slug && window.matchMedia("(hover: none)").matches) setPlanSlug(slug);
  }, []);
  const inputRef = useRef<HTMLInputElement>(null);
  // The one map is drawn into whichever slot the screen has: a bar under the
  // result count on a phone, the sticky column from lg. A portal rather than
  // two copies — two maps would be two basemap fetches and two sets of pins
  // answering one hover.
  const [phoneSlot, setPhoneSlot] = useState<HTMLDivElement | null>(null);
  const [wideSlot, setWideSlot] = useState<HTMLElement | null>(null);
  const [wide, setWide] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  /**
   * The query the RESULTS are for, which is allowed to lag the query the BOX
   * shows.
   *
   * Measured on a 4× throttled phone, a keystroke took up to 615ms to paint
   * and typing one phrase produced fourteen long tasks. Almost none of it was
   * the search: `search()` costs 0.09ms over this catalogue. It was the
   * rendering hanging off it — up to sixty result cards, and a map that
   * re-fits its frame and re-spreads every pin, all synchronously, between the
   * key going down and the letter appearing.
   *
   * useDeferredValue splits the two. `q` still updates instantly, so the box
   * echoes the finger; everything derived from `deferredQ` re-renders at a
   * lower priority and is interruptible, so the next keystroke pre-empts a
   * results render still in flight instead of queueing behind it.
   */
  const deferredQ = useDeferredValue(q);
  /** True while the results on screen are for an older query than the box. */
  /**
   * The engine (search, answer-order and their word tables), loaded on the
   * first question rather than with the page. The owner kept the 178K budget
   * (9 December) when the engine and its word tables took /search to 180.3K;
   * an empty box shows suggestions, categories and featured places, none of
   * which read it. Until it arrives a question is «not finished»:
   * the same quiet state as a query still settling, never the dead end.
   *
   * A failed load is not remembered: webpack forgets a chunk that failed, so
   * «جرّب مرة ثانية» asks for it again rather than replaying the rejection
   * (a remembered rejection failed every later message on /salem once).
   */
  const [engine, setEngine] = useState<Engine | null>(null);
  const [engineFailed, setEngineFailed] = useState(false);
  const [engineTry, setEngineTry] = useState(0);
  const wantsEngine = !!q.trim();
  useEffect(() => {
    if (!wantsEngine || engine) return;
    let live = true;
    setEngineFailed(false);
    // The two modules by themselves, not through one module of our own: /salem
    // and the call import exactly these, so webpack reuses their chunks, and a
    // new async chunk would add its name to the runtime every route loads.
    Promise.all([import("@/lib/search"), import("@/lib/answer-order")]).then(
      ([s, o]) =>
        live &&
        setEngine({ buildIndex: s.buildIndex, search: s.search, highlight: s.highlight, answerOrder: o.answerOrder, kuwaitClock: o.kuwaitClock, readQuestion: o.readQuestion }),
      () => live && setEngineFailed(true)
    );
    return () => {
      live = false;
    };
  }, [wantsEngine, engine, engineTry]);
  const engineWaiting = !!deferredQ.trim() && !engine;
  const settling = deferredQ !== q || (engineWaiting && !engineFailed);

  // Rebuilt whenever the place data changes (admin edits arrive live).
  const index = useMemo(() => (engine ? engine.buildIndex(places) : null), [engine, places]);

  /**
   * The hits in the order her answer gives them — `answerOrder`, the one
   * ordering /salem uses too. The list, the map and the answer above them all
   * lead with the same place: the season (Kuwait's, not the device's), the
   * price the question asked for and the reviews have already had their say.
   * A question with no topic («وين أروح الحين») comes back as the hour's
   * default picks, which is what the list then shows.
   *
   * The engine is given the question as `readQuestion` reads it (8 October):
   * a greeting in front of it taken off, and a message that is all greeting
   * not searched at all — «هلا» was a word to match, and «السلام عليكم» was
   * answered «ما لقيت شي بهالكلمة». What `answerOrder` reads beside the
   * order — a social act, «قريب مني», a part of Kuwait with nothing in it, a
   * word the place named did not answer — rides through to the answer.
   */
  const { hits, fallback, clock, special, opener, missed } = useMemo(() => {
    if (!engine || !index) {
      return { hits: [], fallback: false, clock: { month: kuwaitMonth(), hour: kuwaitHour() }, special: undefined, opener: undefined, missed: undefined };
    }
    const { answerOrder, kuwaitClock, readQuestion, search } = engine;
    const clock = kuwaitClock();
    const read = readQuestion(deferredQ);
    const raw = read.social ? [] : search(read.query, index, { limit: 40, kinds: kind === "all" ? undefined : [kind] });
    const ordered = answerOrder(deferredQ, raw, index, places, clock);
    const shown = ordered.fallback && kind !== "all" && kind !== "place" ? [] : ordered.hits;
    return {
      hits: shown,
      fallback: ordered.fallback,
      clock,
      special: ordered.special,
      opener: ordered.opener,
      missed: ordered.missed,
    };
  }, [deferredQ, engine, index, kind, places]);

  // The place hits, in result order, resolved back to full records so the map
  // can plot them. Only places carry coordinates — categories, areas and pages
  // have nothing to pin.
  const hitPlaces = useMemo(() => {
    const bySlug = new Map(places.map((p) => [p.slug, p]));
    return hits
      .filter((h) => h.doc.kind === "place")
      .map((h) => bySlug.get(h.doc.id.replace(/^place:/, "")))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
  }, [hits, places]);

  /**
   * A `?q=` that arrives from somewhere else on this same page.
   *
   * `q` was seeded from the URL once, at mount, which is right for arriving
   * here from another route and wrong for everything that pushes `/search?q=…`
   * while /search is already on screen. Two things do: the ⌘K palette's «شوف
   * كل النتائج», which is in the navbar and therefore available here, and
   * شوق's `show_places`, now that the call is placed from this page. Both are
   * same-route pushes, so nothing remounts, `q` never hears about it, and the
   * URL and the box disagree — the address bar says «قهوة هادية» and the
   * results are for whatever was typed before.
   *
   * Adopting it only when it differs from what the box holds is what keeps
   * this from fighting the effect below, which writes the URL *from* `q`: the
   * echo of our own write is a no-op, an outside push is not.
   *
   * «Our own write» is the TRIMMED box, and «differs» once compared it with
   * the untrimmed one: a pause after «قهوة » took the space back and the next
   * word was glued on, «قهوةهادية» (7 October). So the echo is recognised by
   * what was written — which also covers a write that lands after more has
   * been typed — and by the trimmed box.
   */
  const wroteRef = useRef<string | null>(null);
  // The first arrival after a mount is the page's own address (Back, a reload,
  // a shared link), not a question typed here: it must not replace the job an
  // agent is holding (review, handover-1).
  const arrivedRef = useRef(false);
  useEffect(() => {
    const incoming = params.get("q") ?? "";
    const firstArrival = !arrivedRef.current;
    arrivedRef.current = true;
    if (incoming === wroteRef.current) return;
    // A question that arrives in the address is the visitor's latest, as much as a
    // typed one (noteTypedQuestion does nothing when the held job asks the same).
    if (incoming && !firstArrival) noteTypedQuestion(incoming);
    setQ((current) => (incoming && incoming !== current.trim() ? incoming : current));
  }, [params]);

  // Keep ?q= in step with the box so a search can be shared or bookmarked,
  // replacing rather than pushing so Back leaves the page instead of
  // walking through every keystroke.
  useEffect(() => {
    const t = setTimeout(() => {
      const next = q.trim() ? `/search?q=${encodeURIComponent(q.trim())}` : "/search";
      wroteRef.current = q.trim();
      router.replace(next, { scroll: false });
    }, 250);
    return () => clearTimeout(t);
  }, [q, router]);

  // Not under a call: the tap on /find pushes this page at once, and on
  // Android the keyboard this focus opens covered the call's hang-up button.
  useEffect(() => {
    if (!callActive()) inputRef.current?.focus();
  }, []);

  const counts = useMemo(() => {
    // The default picks ARE the results for a topicless question; counting
    // the search's own matches for «وين» and «حين» would offer tabs onto
    // nothing she said.
    if (!engine || !index) return { all: 0, place: 0, category: 0, area: 0, page: 0 };
    const all = fallback
      ? engine.answerOrder(deferredQ, [], index, places).hits
      : engine.search(engine.readQuestion(deferredQ).query, index, { limit: 200 });
    return {
      all: all.length,
      place: all.filter((h) => h.doc.kind === "place").length,
      category: all.filter((h) => h.doc.kind === "category").length,
      area: all.filter((h) => h.doc.kind === "area").length,
      page: all.filter((h) => h.doc.kind === "page").length,
    };
  }, [deferredQ, engine, index, fallback, places]);

  // A kind filter chosen for an earlier query can have nothing for the new
  // one. Left alone it becomes a dead end: the chip stays selected but
  // disabled, and the page shows "ما لقينا شي" while the الكل chip is still
  // counting results. Drop back to الكل so the visitor sees them.
  useEffect(() => {
    if (kind !== "all" && counts[kind] === 0 && counts.all > 0) setKind("all");
  }, [kind, counts]);

  /**
   * A question asked out loud, handed over by وين AI.
   *
   * Not «read once at mount» any more, for the same reason as the `?q=` above:
   * the call is placed from this page now, so handing the question over is a
   * same-route push and there is no mount to read on. She wrote the key and
   * pushed, and the page never looked — so she repeated nothing and said
   * nothing, on the one flow that exists to be spoken.
   *
   * Still read-and-delete, so it stays a property of the arrival rather than
   * of every later edit of the box: the key is gone the moment it is taken,
   * and re-running on a URL change cannot resurrect it.
   */
  const [asked, setAsked] = useState<string | null>(null);
  // Declared above the handover that resets it (review, call-sheet-3).
  const lastSpokenRef = useRef("");
  useEffect(() => {
    try {
      const value = sessionStorage.getItem("wain:asked");
      if (value) {
        sessionStorage.removeItem("wain:asked");
        setAsked(value);
        // A new spoken question is answered aloud even when it finds the same
        // places as the last one (review, call-sheet-3).
        lastSpokenRef.current = "";
        /* A follow-up from the call's bar is a same-route push, so the page
           kept the old scroll and the new answer opened mid-list, with her
           card scrolled off the top (UX survey M21, 26 November). Her card
           sits under the box, so the top of the page is where it is. */
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
      }
    } catch {
      /* private mode — no echo */
    }
  }, [params]);
  // And forgotten the moment the box is edited. The card compared the box
  // with the spoken words on every render, so a visitor who typed something
  // else and then the same words back was told the question came «من
  // مكالمتك» again, and سالم was handed it as her call's (14 October).
  useEffect(() => {
    if (asked !== null && q.trim() !== asked) setAsked(null);
  }, [q, asked]);

  /**
   * What شوق says about this search — once, for the page and for the voice.
   *
   * This used to be built inside the speaking effect, which meant it existed
   * only while صوت وين was switched on. Off — the default — the page computed
   * nothing and showed nothing, so a typed search met a list of cards with no
   * sign that anyone had been asked anything. Hoisted, it is the same object
   * rendered above the results and handed to `speak()`, so the written answer
   * and the spoken one cannot say different things.
   */
  /**
   * Note the guard: a query, not a query WITH RESULTS.
   *
   * `hits.length` used to be part of it, which made `answerParts`'s
   * no-results branch unreachable from the site. That branch returns the one
   * line written for the worst moment — «ما لقيت شي بهالكلمة. قول لي الجو
   * اللي تبيه — قهوة، بحر، مطعم، ولا طلعة عيال.» — and it is in the clip
   * library, so the generator would have paid ElevenLabs to record a sentence
   * that could never play.
   *
   * What shipped instead was a card saying «جرّب كلمة أقصر». That tells
   * somebody they failed; her line tells them the four things she is good at,
   * which after a MISHEARD spoken question is the only useful reply. A service
   * call never goes quiet on a failed lookup, and this was the one place she
   * did.
   */
  const answer = useMemo(
    () =>
      deferredQ.trim() && engine
        ? answerParts(hits, hitPlaces, {
            asked: asked && asked === deferredQ.trim() ? asked : undefined,
            // Kuwait's month and hour, read with the hits rather than at module
            // load: an installed app can sit open across midnight, and across
            // the end of a month. It was the DEVICE's month until 3 October,
            // which in another time zone is the wrong one for a day each side
            // of the turn — and the hour, which decides whether the heat line
            // is said at all, was not read.
            month: clock.month,
            hour: clock.hour,
            special,
            opener,
            missed,
          })
        : [],
    [deferredQ, engine, hits, hitPlaces, asked, clock, special, opener, missed]
  );

  // صوت وين: once a search settles, say the best suggestion out loud —
  // only while the visitor has the voice toggle on, and never twice for the
  // same outcome.
  const { enabled: voiceEnabled, speaking } = useVoice();
  // The question the keyboard's «بحث» key was pressed on: finished, so it is
  // not waited on like one still being typed.
  const [entered, setEntered] = useState<string | null>(null);
  // Once it has been on here it stays on screen: a switch that vanished as it
  // was turned off would take the keyboard's place on the page with it.
  const [voiceUsed, setVoiceUsed] = useState(false);
  useEffect(() => {
    if (voiceEnabled) setVoiceUsed(true);
  }, [voiceEnabled]);
  useEffect(() => {
    if (!voiceEnabled) return;
    if (!q.trim()) {
      lastSpokenRef.current = "";
      return;
    }
    // What is on screen still answers an older question, or nothing yet.
    if (settling) return;
    /* A typed question is waited on, because the next word may be on its way.
       One that was spoken, or sent with the keyboard's «بحث», is finished when
       it arrives, and waiting only leaves the visitor listening to silence.
       Her files are fetched while the typing settles, so the wait is the only
       one: a first word used to come 1.3 seconds after the last letter (900ms,
       then the file), and 1.6 after a caller had stopped talking. */
    const done = (asked && asked === q.trim()) || entered === q.trim();
    const early = done ? undefined : setTimeout(() => prepare(answer), 250);
    const t = setTimeout(
      () => {
        /* By the words, not by the result list: a hello and a thank-you both
           come back with no results, so the second of the two was taken for the
           first said again and met with silence. */
        const signature = answer.filter((p) => !p.optional).map((p) => p.text).join(" ");
        if (signature === lastSpokenRef.current) return;
        lastSpokenRef.current = signature;
        // Not into a call on the line. Asked when the timer fires, not when the
        // effect runs: her `show_places` lands here mid-call, and the device
        // voice read this answer over hers (callListening). Marked as said, so
        // hanging up does not read out what she has just said.
        if (callListening()) return;
        speak(answer);
      },
      done ? 30 : 700
    );
    return () => {
      clearTimeout(early);
      clearTimeout(t);
    };
  }, [q, settling, voiceEnabled, asked, entered, answer]);
  // The list of her files, before there is an answer to look up in it.
  useEffect(() => {
    if (voiceEnabled) prepare([]);
  }, [voiceEnabled]);

  // Leaving the page shouldn't leave a voice talking.
  useEffect(() => () => stopVoice(), []);

  /* The box's own microphone went first, for a call button in its place; the
   * call button went next, 1 October, because the owner asked for ONE way to
   * call شوق and that is /find's. A call placed there still ends here: her
   * question arrives through the `wain:asked` handover above and `show_places`
   * pushes `/search?q=…`, so this page answers it without offering the call.
   */

  /**
   * The keyboard, which this page did not answer at all.
   *
   * The ⌘K palette has had ↑/↓/Enter since it was written, and this — the
   * page that exists to search — had nothing, so anyone who learned the keys
   * in the overlay lost them the moment they landed here. Same hook on both
   * now, so the two cannot drift.
   *
   * Reset on `deferredQ` rather than `q`: the cursor belongs to the list on
   * screen, and the list on screen is the one for the deferred query. Keyed
   * to `q` it jumped back to the top on a keystroke whose results had not
   * arrived yet, which reads as the selection flickering while you type.
   */
  const choose = useCallback(
    (i: number) => {
      /* Enter acts on what is typed (UX survey M16, 26 November). While the
         list is still the previous query's, it opened one of those; and on a
         phone the keyboard's «بحث» key opened the first place and skipped the
         list it had just asked for. Now a stale list is left alone, and a
         touch screen only puts the keyboard away so the results show. */
      if (window.matchMedia("(pointer: coarse)").matches) {
        // Before the stale check: a quick «بحث» after the last letter found the
        // list one letter behind and did nothing, keyboard and all.
        setEntered(q.trim());
        (document.activeElement as HTMLElement | null)?.blur();
        return;
      }
      if (q.trim() !== deferredQ.trim()) return;
      const target = hits[i]?.doc.url;
      if (target) router.push(target);
    },
    [hits, router, q, deferredQ]
  );
  const { active, onKeyDown } = useListboxKeys({
    count: hits.length,
    onChoose: choose,
    resetOn: deferredQ,
    optionIdAt: useCallback((i: number) => optionId(LISTBOX_ID, i), []),
  });

  const showResults = q.trim().length > 0 && hits.length > 0;
  // The home page's own picks, from the rows this page already holds for its
  // index — so the empty state costs no second copy of anything.
  const featured = useMemo(() => places.filter((p) => p.featured).slice(0, 6), [places]);

  return (
    // From lg the page is two columns: everything that reads on the start
    // side, the map beside it and sticky. Until 2 October it was one 736px
    // column, and the map stood between the box and the list.
    <div className="mx-auto max-w-3xl gutter py-2 sm:py-3 lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)] lg:items-start lg:gap-8">
      <div className="min-w-0">
        <div className="mb-4 flex min-h-tap flex-wrap items-center justify-between gap-3">
          <h1 className="font-display text-3xl font-bold text-ink-900 sm:text-4xl">
            دوّر في وين
          </h1>
          {/* Not beside an answer that has its own «اسمعها», unless it is on:
              then this is the one way to turn it off or change who reads
              (22 December, on request — two read-aloud buttons, 260px apart). */}
          {(voiceEnabled || voiceUsed || answer.length === 0) && <VoiceControls />}
        </div>

        {/* «١. دوّر بالكتابة · ٢. كلّمي شوق · ٣. عالخريطة» stood here until
            3 October. Only the second was a link, so it read as a stepper the
            visitor was somewhere in, and it pushed the box down a line. Removed
            on request: the call is offered by the empty state below and by the
            dead end, and the map arrives with the results. */}

        {/* Query box */}
        <div className="relative">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 start-4 flex items-center text-ink-500"
          >
            <IconSearch className="size-5" />
          </span>
          <input
            ref={inputRef}
            type="search"
            // The key that sends it says «بحث» on an iPhone. iOS picks Search
            // or Go only for a box inside a <form action>, and this one is in
            // none, so the keyboard showed a bare return (8 October).
            enterKeyHint="search"
            value={q}
            // What is typed here is answered on this device, so it is the visitor's
            // latest question: it replaces the job an earlier agent left
            // (agent-job.ts, noteTypedQuestion). Typing is never sent to an agent.
            onChange={(e) => {
              setQ(e.target.value);
              // Typing again is an interruption: she stops, and the answer that
              // settles next is said from its first word.
              if (speaking) {
                stopVoice();
                lastSpokenRef.current = "";
              }
              noteTypedQuestion(e.target.value);
            }}
            onKeyDown={onKeyDown}
            role="combobox"
            aria-expanded={hits.length > 0}
            aria-controls={LISTBOX_ID}
            aria-autocomplete="list"
            aria-activedescendant={hits.length ? optionId(LISTBOX_ID, active) : undefined}
            aria-label="ابحث في كل محتوى وين"
            placeholder="اكتب اسم مكان، منطقة، أو جو…"
            className="w-full rounded-2xl border border-line-control bg-white py-4 pe-12 ps-12 text-lg text-ink-800 shadow-sm outline-none transition placeholder:text-ink-500/60 focus:border-sea-400"
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ("")}
              aria-label="مسح البحث"
              // The call button that sat at end-3 is gone (it is /find's now), so
              // the clear button takes its place; the input's pe-12 keeps typed
              // text out from under it, at the 40px a finger gets.
              className="absolute inset-y-0 end-1.5 my-auto grid size-tap place-items-center rounded-full text-ink-500 transition hover:bg-sand-200 hover:text-ink-800"
            >
              <IconClose className="size-4" />
            </button>
          )}
        </div>

        {/* The listening line went with the mic. The call has its own sheet, and
            it says «يرن…» / «متصل» / why it failed with far more room than a
            caption under a text field ever had. */}

        {/* Filters — only the kinds this query found. A tab for a kind with
            nothing in it used to be drawn greyed and disabled: two of five
            were dead for most searches, and a disabled control is still
            something to read and rule out. */}
        {q.trim() && counts.all > 0 && (
          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="نوع النتيجة">
            {FILTERS.filter((f) => counts[f.id as keyof typeof counts] > 0).map((f) => {
              const n = counts[f.id as keyof typeof counts];
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => { haptic("select"); setKind(f.id); }}
                  aria-pressed={kind === f.id}
                  className={`min-h-tap rounded-full px-4 text-sm font-semibold transition ${
                    kind === f.id
                      ? "border border-sea-200 bg-sea-100 text-sea-700"
                      : "border border-line-control bg-white text-ink-600 hover:border-sea-300"
                  }`}
                >
                  {/* opacity-70 put the count at 3.97:1 on white — it reads as a
                      dimmed detail but it is the number the reader is choosing
                      by, so it has to clear 4.5:1 like any other text. */}
                  {f.label} <span className="opacity-80">{toArabicDigits(n)}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="mt-5">
          {/* Above the branch, not inside it.
              She used to be rendered in the `hits.length > 0` arm only, so the
              one moment a service call must not go quiet — the failed lookup —
              was the one moment she could not appear. Here she covers both
              outcomes and renders nothing on an empty box, because
              `answerParts` returns no parts for one. */}
          <ShouqAnswer
            parts={answer}
            query={deferredQ.trim()}
            fromCall={!!asked && asked.trim() === deferredQ.trim()}
            onToSalem={() => {
              // The job goes with the question: the places she put on screen,
              // in their order, and the one pointed at — so «الثاني» in his
              // chat is her second, and his agent is told what she found.
              const slugs = hitPlaces.map((p) => p.slug);
              const fromCall = !!asked && asked.trim() === deferredQ.trim();
              const chosen = planSlug ?? activeSlug;
              writeJob(fromCall ? "shouq-call" : "shouq-answer", {
                asked: deferredQ,
                shown: slugs.slice(0, 8),
                ranked: slugs,
                picked: chosen && slugs.includes(chosen) ? chosen : null,
              });
            }}
            onShare={(slug) => {
              pick(slug);
              const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
              document.getElementById("share-plan")?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
            }}
          />

          {!q.trim() ? (
            <section>
              {/* The second thing that happens: the visitor hits the search
                  bar, and the page asks. It read «جرّب تدوّر عن» — a caption
                  introducing the chips as examples — so the first move was
                  the visitor's and the page only labelled it. As a question
                  the chips become answers to it, which is what they are.

                  Same words as the category band on the home page and the
                  empty palette, on purpose: one question, asked at each of
                  the three points where it can be answered.

                  A step up from text-sm/ink-600 because the role changed. At
                  caption weight a question reads as a footnote to the chips
                  rather than the thing they answer. */}
              <h2 className="mb-3 text-base font-semibold text-ink-800">شنو تدوّر؟</h2>
              <ul role="list" className="flex flex-wrap gap-2">
                {SUGGESTIONS.map((s) => (
                  <li key={s}>
                    <button
                      type="button"
                      onClick={() => {
                        setQ(s);
                        // A suggestion is a question typed here, so it replaces the
                        // job as typing does (review of 14 November, search 511).
                        noteTypedQuestion(s);
                      }}
                      className="flex min-h-tap items-center rounded-full border border-line-control bg-white px-4 text-sm font-semibold text-ink-700 transition hover:border-sea-300 hover:text-sea-700"
                    >
                      {s}
                    </button>
                  </li>
                ))}
              </ul>

              {/* The voice way in, said once, where nobody has typed yet. It
                  was the middle item of a numbered line over the box; it is a
                  link to /find's call button rather than a button of its own —
                  one way to call شوق, on request (1 October). */}
              <p className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-ink-600">
                تبي تحكي بدال ما تكتب؟
                <Link
                  href="/find/"
                  className="inline-flex min-h-tap items-center gap-2 rounded-full bg-sea-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-sea-700"
                >
                  <IconCall className="size-4" aria-hidden="true" />
                  كلّمي شوق
                </Link>
              </p>

              {/* The rest of the screen was blank until 3 October: six chips
                  and then nothing, on the one page a visitor arrives at
                  without knowing what to type. Two more ways in, both things
                  the site already has — its categories, and the places the
                  home page leads with. */}
              <h2 className="mb-3 mt-6 text-base font-semibold text-ink-800">دوّر بالتصنيف</h2>
              <ul role="list" className="flex flex-wrap gap-2">
                {categories.map((cat) => (
                  <li key={cat.id}>
                    <Link
                      href={`/explore/?category=${cat.id}`}
                      className="flex min-h-tap items-center gap-2 rounded-full border border-line-control bg-white px-3.5 text-sm font-semibold text-ink-700 transition hover:border-sea-300 hover:text-sea-700"
                    >
                      <CategoryIcon name={cat.icon} className="size-4 text-ink-500" />
                      {cat.ar}
                    </Link>
                  </li>
                ))}
              </ul>

              {featured.length > 0 && (
                <>
                  <h2 className="mb-3 mt-6 text-base font-semibold text-ink-800">أماكن ما تنقال عنها لا</h2>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {featured.map((place) => (
                      <PlaceCard key={place.slug} place={place} />
                    ))}
                  </div>
                </>
              )}
            </section>
          ) : hits.length > 0 ? (
            /* Dimmed, not blanked, while the results are still for an older
               query than the box. Blanking would make every keystroke a flash
               of empty page; this says «catching up» quietly and keeps what is
               on screen readable, which is usually still the right answer. */
            <div className={settling ? "opacity-60 transition-opacity duration-150" : "transition-opacity duration-150"}>
              {/* Not a live region any more: ShouqAnswer took the role, and it
                  says what the top result IS rather than how many there are.

                  countAr rather than the digits and a bare «نتيجة»: Arabic takes
                  the plural for 3–10, so this read «٣ نتيجة» for every small
                  result set — the most-read number on the site, and it disagreed
                  with /explore's own counter, which has always used countAr. */}
              <p className="mb-4 text-sm text-ink-500">
                {countAr(hits.length, RESULTS_COUNT)}
              </p>
              {/* Phone only: the map used to be the last thing on the page, at
                  1480px of 1722 behind the list and the share panel. Here it is
                  one line under the count, and opens in place. */}
              <div ref={setPhoneSlot} className="mb-4 lg:hidden" />
              <SearchResults
                hits={hits}
                activeIndex={active}
                activeSlug={activeSlug}
                onActiveSlug={setActiveSlug}
                listboxId={LISTBOX_ID}
                highlight={engine!.highlight}
              />
              {/* After the list. It used to come first, as «the only thing on
                  this page that finishes the errand» — and on a phone that put
                  the first result row at 1248px, a screen and a half under the
                  box, so a search answered with a share form. The list is the
                  answer; this acts on it. */}
              <SearchPlan
                places={hitPlaces}
                activeSlug={planSlug}
                onActiveSlug={pick}
              />
            </div>
          ) : engineFailed && engineWaiting ? (
            /* The engine's chunk did not arrive (a dropped line, a deploy that
               replaced it). The page and the box still work; this asks for it
               again. Same words as the site's own error page. */
            <div role="alert" className="rounded-3xl border border-dashed border-line-strong bg-sand-100 py-10 text-center">
              <p className="font-display text-xl font-semibold text-ink-900">صار خلل بهالصفحة</p>
              <button
                type="button"
                data-engine-retry
                onClick={() => setEngineTry((n) => n + 1)}
                className="mt-5 inline-flex min-h-tap items-center gap-2 rounded-2xl bg-ink-900 px-6 font-display text-lg font-semibold text-white shadow-md transition hover:bg-ink-800"
              >
                <IconRetry className="size-5" />
                جرّب مرة ثانية
              </button>
            </div>
          ) : settling ? (
            /* Nothing yet for the newest query, but the older one is still being
               replaced — so this is «not finished», not «nothing there». The
               empty state below announces a dead end, and announcing one mid-word
               is the single most annoying thing a live search box can do. */
            null
          ) : special?.kind === "social" ? (
            /* «شكراً», «مع السلامة»: nothing was asked, so there is no dead end
               to announce — her word back, above, is the whole of it. */
            null
          ) : (
            /* Only the ways on. A compass and «ما لقينا شي عن «…»» headed this
               box, straight under her «ما لقيت شي بهالكلمة» — the same news
               twice in 200px, and the categories a screen down (22 December,
               on request). The word that failed is still in the box above.
               The padding is on all four sides: it had none at the sides, and
               the chips ran to 3px from the border. */
            <div className="rounded-3xl border border-dashed border-line-strong bg-sand-100 px-4 py-6 text-center">
              {/* A dead end used to offer one way out — «تصفّح الأماكن», the whole
                  catalogue — which answers "I give up" and not "I still want
                  something". The ways on live in SearchHub now, because the ⌘K
                  palette met the same dead end with «ما لقينا شي.» and nothing
                  else: two surfaces of one search box, answering the same
                  question differently. One component, drawn in both. */}
              <SearchHub />
            </div>
          )}
        </div>
      </div>

      {/* One map, rendered once, into the slot the screen has (see `wide`).
          From lg this is the sticky column; below it the map lives in the bar
          under the count. Same dimming as the list while the results catch up
          with the box. */}
      {showResults && (
        <aside
          ref={setWideSlot}
          className={`hidden lg:sticky lg:top-4 lg:block transition-opacity duration-150 ${settling ? "opacity-60" : ""}`}
        />
      )}
      {showResults && wide && wideSlot &&
        createPortal(
          <SearchMap places={hitPlaces} active={activeSlug} onActive={mapActive} tall />,
          wideSlot
        )}
      {showResults && !wide && phoneSlot &&
        createPortal(
          <PhoneMap
            places={hitPlaces}
            active={activeSlug}
            onActive={mapActive}
            open={mapOpen}
            onOpen={setMapOpen}
          />,
          phoneSlot
        )}
    </div>
  );
}

/**
 * The phone's map: a bar until it is asked for.
 *
 * SearchMap is mounted only while open, which is not an optimisation — its
 * frame width is measured once, when the frame first mounts, so a map that
 * was mounted hidden would measure 0 and fit nothing.
 */
function PhoneMap({
  places,
  active,
  onActive,
  open,
  onOpen,
}: {
  places: Place[];
  active: string | null;
  onActive: (slug: string | null) => void;
  open: boolean;
  onOpen: (open: boolean) => void;
}) {
  if (open) {
    return (
      <SearchMap
        places={places}
        active={active}
        onActive={onActive}
        tall
        onCollapse={() => onOpen(false)}
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => onOpen(true)}
      aria-expanded="false"
      className="flex min-h-tap w-full items-center justify-between gap-3 rounded-2xl border border-line-control bg-white px-4 py-2.5 text-sm font-semibold text-ink-800 shadow-sm transition hover:border-sea-300"
    >
      <span className="flex items-center gap-2">
        <IconMap className="size-4 text-sea-600" />
        {toArabicDigits(places.length)} على الخريطة
      </span>
      <span className="text-xs text-sea-700">اعرض الخريطة</span>
    </button>
  );
}
