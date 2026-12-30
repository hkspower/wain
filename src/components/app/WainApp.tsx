"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import CategoryIcon from "@/components/CategoryIcon";
import HomeHero from "@/components/HomeHero";
import HomePicks from "@/components/HomePicks";
import PlaceCard from "@/components/PlaceCard";
import SearchHub from "@/components/SearchHub";
import SearchMap from "@/components/SearchMap";
import SearchPlan from "@/components/SearchPlanLazy";
import SearchResults, { optionId } from "@/components/SearchResults";
import ShouqAnswer from "@/components/ShouqAnswer";
import VoiceControls from "@/components/VoiceControls";
import NowRail, { type NowCard } from "@/components/app/NowRail";
import PlaceSheet from "@/components/app/PlaceSheet";
import SearchBar, { type Look } from "@/components/app/SearchBar";
import { IconCall, IconMap, IconPinSolid, IconRetry } from "@/components/icons";
import { noteTypedQuestion, writeJob } from "@/lib/agent-job";
import { at, setMover, viewOf } from "@/lib/app-view";
import { haptic } from "@/lib/haptics";
import { kuwaitHour, kuwaitMonth } from "@/lib/kuwait-time";
import { closeHits, narrowings } from "@/lib/narrow";
import {
  PLACES_COUNT,
  RESULTS_COUNT,
  categories,
  countAr,
  toArabicDigits,
  type CategoryId,
} from "@/lib/place-kit";
import type { Place } from "@/lib/places";
import { rememberQuestion } from "@/lib/recent";
import { useListboxKeys } from "@/lib/useListboxKeys";
import { usePlaces } from "@/lib/usePlaces";
import { prepare, speak, stop as stopVoice, useVoice } from "@/lib/voice";
import { answerParts } from "@/lib/voice-lines";
import { callActive, callListening } from "@/lib/wain-ai-bus";

/**
 * وين on one screen (23 December, «make one page app for wain»).
 *
 * The home page, the full list, a category, a search and the map were four
 * pages that showed the same places. They are one now: one box, one row of
 * categories, one list, and the map beside it (a tab of its own on a phone). A
 * place opened from here slides up over it and closes back onto it.
 *
 * Every view keeps its address — `/`, `/explore/?category=`, `/search/?q=`,
 * `/map/` — because links are how this site travels. A move between them
 * changes the address and nothing else (`move`), so there is no request in
 * front of a category and the list, the box and the scroll survive it. What is
 * searched and what is chosen belong to the app, not to a view: ask on the
 * list, tap «الخريطة», and the same results are on the map.
 *
 * AppFrame keeps this mounted while other pages are open (`away`) and hands it
 * the page the router loaded: the home page's lower sections as `children`, or
 * a place's own page, already rendered, as `place`.
 */

/** The full map, with Leaflet in it: 45K nobody pays for until they open it. */
const MapView = dynamic(() => import("@/components/app/MapView"), { ssr: false });

/** The results list, named so the box can point at the option that moved. */
const LISTBOX_ID = "wain-search-results";

const SUGGESTIONS = ["قهوة هادية", "طلعة مع العيال", "بحر", "أكل كويتي", "متحف", "السالمية"];

const NAME = "وين؟";
/** What the tab says for each view: a move inside the app loads no page to say it. */
const TITLES: Record<string, string> = {
  "/": `${NAME} — وين الطلعة اليوم؟`,
  "/explore": `استكشف | ${NAME}`,
  "/search": `بحث | ${NAME}`,
  "/map": `الخريطة | ${NAME}`,
};

type Engine = Pick<typeof import("@/lib/search"), "buildIndex" | "search" | "highlight"> &
  Pick<typeof import("@/lib/answer-order"), "answerOrder" | "kuwaitClock" | "readQuestion"> &
  Pick<typeof import("@/lib/suggest"), "buildWords" | "readTyping"> & {
    /** Her answers that are not «where», and the rows under them. */
    told: typeof import("@/components/Told");
  };

type Category = CategoryId | "all";

const isCategory = (v: string | null): v is CategoryId => categories.some((c) => c.id === v);
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Where the list, or the map, is with this question and this category on it. */
function addressOf(view: "list" | "map", q: string, category: Category): string {
  const what = q ? `?q=${encodeURIComponent(q)}` : category !== "all" ? `?category=${category}` : "";
  if (view === "map") return `/map/${what}`;
  return q ? `/search/${what}` : category !== "all" ? `/explore/${what}` : "/";
}

/**
 * The part of the address after «?», read apart from the rest: the hook makes
 * whatever calls it wait for the browser, and the list has to be in the HTML.
 */
function Params({ onChange }: { onChange: (search: string) => void }) {
  const search = useSearchParams().toString();
  useEffect(() => onChange(search), [search, onChange]);
  return null;
}

export default function WainApp({
  now,
  home,
  away,
  place,
  children,
}: {
  /** What is on in Kuwait, chosen on the server for the home view. */
  now: readonly NowCard[];
  /** The page the router holds is the home page (its lower sections are here). */
  home: boolean;
  /** Another page is on screen. The app keeps its place and draws nothing. */
  away: boolean;
  /** The place opened over the app, as its own page rendered it. */
  place: ReactNode;
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const path = pathname.replace(/\/+$/, "") || "/";
  const { places } = usePlaces();

  const [q, setQ] = useState("");
  const [category, setCategory] = useState<Category>("all");
  /** The app's own address last, which is still what is behind an open place:
   *  read off the place's address, the list under it lost its picture and
   *  moved while the sheet was up. */
  const [spot, setSpot] = useState(path);
  const mineNow = viewOf(pathname) === "list" || viewOf(pathname) === "map";
  if (mineNow && spot !== path) setSpot(path);
  const base = spot === "/map" ? "map" : "list";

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

  /* ── the place that slides up ─────────────────────────────────────────── */

  /**
   * A place that was tapped and has not arrived. The sheet is up from the tap
   * itself: on a slow line a card that did nothing for half a second was tapped
   * again. Its name is the card's own.
   */
  const [opening, setOpening] = useState<{ path: string; name: string } | null>(null);
  useEffect(() => {
    if (!opening) return;
    if (opening.path === path) return setOpening(null);
    const t = setTimeout(() => setOpening(null), 10_000);
    return () => clearTimeout(t);
  }, [opening, path]);
  const covered = place !== null || opening !== null;
  const onList = base === "list" && !away;
  const onTop = !away && !covered;

  /** How many places deep the sheet is, so its × closes all of them at once. */
  const deep = useRef(0);
  const popped = useRef(false);
  useEffect(() => {
    const onPop = () => {
      popped.current = true;
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    if (viewOf(pathname) !== "place") deep.current = 0;
    else deep.current = Math.max(1, deep.current + (popped.current ? -1 : 1));
    popped.current = false;
  }, [pathname]);
  const closeSheet = useCallback(() => {
    if (deep.current > 0) window.history.go(-deep.current);
    else setOpening(null);
  }, []);

  /* ── moving ───────────────────────────────────────────────────────────── */

  const homeRef = useRef(home);
  homeRef.current = home;
  const move = useCallback(
    (to: string, name = "") => {
      const url = new URL(to, location.href);
      if (url.href === location.href) {
        window.scrollTo({ top: 0, behavior: calm() ? "auto" : "smooth" });
        return;
      }
      if (viewOf(url.pathname) === "place") {
        // A question that led somewhere is worth finding again.
        if (boxRef.current.trim()) rememberQuestion(boxRef.current);
        if (url.pathname !== location.pathname) setOpening({ path: url.pathname.replace(/\/+$/, ""), name });
        router.push(url.pathname + url.search + url.hash, { scroll: false });
        return;
      }
      // The home page's lower sections come with its own page, so going home
      // from anywhere else loads it. Everything else is on the screen already.
      if (url.pathname === "/" && !homeRef.current) router.push("/", { scroll: false });
      else window.history.pushState(null, "", url);
    },
    [router]
  );
  useEffect(() => {
    setMover(move);
    return () => setMover(null);
  }, [move]);

  /**
   * A tap on any link into the app — a card, a category, «كل الأماكن», a pick
   * for the hour — moves inside it instead of loading a page.
   *
   * Two listeners because the link's own handler has to run between them (the
   * tick under the finger, the job handed to سالم): the first, before anything
   * else on the page, keeps the browser and the router from acting on the tap;
   * the second, after everything else, makes the move. A link that decides for
   * itself whether to open (a pin's first tap only points at the place) says so
   * with `data-no-view-transition`, the mark RouteTransitions already reads.
   */
  useEffect(() => {
    const mine = new WeakSet<Event>();
    const linkOf = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a?.href || (a.target && a.target !== "_self") || a.hasAttribute("download")) return null;
      const url = new URL(a.href, location.href);
      return url.origin === location.origin && viewOf(url.pathname) !== "other" ? a : null;
    };
    const first = (e: MouseEvent) => {
      if (e.defaultPrevented) return;
      const a = linkOf(e);
      if (!a || a.closest("[data-no-view-transition]") || a.getAttribute("href")?.startsWith("#")) return;
      e.preventDefault();
      mine.add(e);
    };
    const last = (e: MouseEvent) => {
      const a = mine.has(e) && linkOf(e);
      if (a) move(a.href, a.dataset.name ?? a.querySelector("h2, h3")?.textContent ?? "");
    };
    window.addEventListener("click", first, true);
    window.addEventListener("click", last);
    return () => {
      window.removeEventListener("click", first, true);
      window.removeEventListener("click", last);
    };
  }, [move]);

  /* ── the list keeps its place ─────────────────────────────────────────── */

  /**
   * Where the list was scrolled to, kept while the map, a place or another page
   * is in front of it. Read and put back before the browser paints: hiding the
   * list shortens the page, and the browser pulls the scroll down to fit.
   */
  const listY = useRef(0);
  const listOnTop = onList && !covered;
  const seen = useRef(false);
  useLayoutEffect(() => {
    if (!listOnTop) {
      // The router scrolls to the top of what it opened, which for a place is
      // inside the sheet: the list behind it must not jump.
      if (onList) window.scrollTo(0, listY.current);
      return;
    }
    if (seen.current) window.scrollTo(0, listY.current);
    seen.current = true;
    const onScroll = () => {
      listY.current = window.scrollY;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [listOnTop, onList]);

  const lower = useRef<HTMLDivElement>(null);
  const lowerH = useRef(0);
  useLayoutEffect(() => {
    if (!covered && lower.current) lowerH.current = lower.current.offsetHeight;
  });

  /** A new question or category is a new list, read from its top. */
  const toTop = useCallback(() => {
    listY.current = 0;
    window.scrollTo(0, 0);
  }, []);

  /* ── the address and the box ──────────────────────────────────────────── */

  const [search, setSearch] = useState("");
  /** What this app last wrote to the address, so its own echo is not an arrival. */
  const wrote = useRef<string | null>(null);
  /** The entry before this one is the list the question was typed over. */
  const typedOver = useRef(false);
  // The first arrival is the page's own address (Back, a reload, a shared
  // link), not a question asked here: it must not replace the job an agent is
  // holding (review, handover-1).
  const arrived = useRef(false);
  const [adopted, setAdopted] = useState(false);
  const boxRef = useRef(q);
  boxRef.current = q;
  const categoryRef = useRef(category);
  categoryRef.current = category;
  useEffect(() => {
    if (viewOf(pathname) !== "list" && viewOf(pathname) !== "map") return;
    const params = new URLSearchParams(window.location.search);
    const asked = params.get("q") ?? "";
    const chosen = asked ? null : params.get("category");
    const first = !arrived.current;
    arrived.current = true;
    setAdopted(true);
    /* «Our own write» is the TRIMMED box, and comparing it with the untrimmed
       one took a space back in the middle of typing: «قهوة » lost it and the
       next word was glued on, «قهوةهادية» (7 October). */
    if (wrote.current === window.location.search && !first) return;
    wrote.current = null;
    typedOver.current = false;
    // A question that arrives in the address is the visitor's latest, as much
    // as a typed one (noteTypedQuestion does nothing when the held job asks the
    // same).
    if (asked && !first) noteTypedQuestion(asked);
    if (asked !== boxRef.current.trim()) {
      setQ(asked);
      if (!first) toTop();
    }
    const next: Category = isCategory(chosen) ? chosen : "all";
    if (next !== categoryRef.current) {
      setCategory(next);
      if (!first) toTop();
    }
  }, [pathname, search, toTop]);

  // The HTML is the same for every address, so a question in it is answered a
  // moment after the page arrives. layout.tsx hides the list until then
  // (`data-asking`), or 52 places would flash in front of the four asked for.
  useLayoutEffect(() => {
    if (adopted) document.documentElement.removeAttribute("data-asking");
  }, [adopted, q, category]);

  // Keep the address in step with the box so a search can be shared. The first
  // word is a step Back can undo; every word after it replaces the last, or
  // Back would walk through the typing one letter at a time. An emptied box
  // takes that same step back itself, rather than leaving a second copy of the
  // list in the way of the next one.
  useEffect(() => {
    if (!adopted || !onTop) return;
    const words = q.trim();
    const t = setTimeout(() => {
      const now = new URLSearchParams(location.search);
      const had = now.get("q") ?? "";
      if (had === words && (words || (now.get("category") ?? "all") === category)) return;
      if (!words && typedOver.current) {
        typedOver.current = false;
        wrote.current = category === "all" ? "" : null;
        window.history.back();
        return;
      }
      const to = new URL(words || category !== "all" || base === "map" || home ? addressOf(base, words, category) : "/search/", location.href);
      wrote.current = to.search;
      try {
        if (had || !words) window.history.replaceState(null, "", to);
        else {
          window.history.pushState(null, "", to);
          typedOver.current = true;
        }
      } catch {
        /* Safari refuses a hundred address changes in half a minute. The search
           is on the screen either way. */
      }
    }, 250);
    return () => clearTimeout(t);
  }, [q, category, base, home, adopted, onTop]);

  // Where each tab goes back to, with this question on it.
  useEffect(() => {
    if (!adopted) return;
    at.list = addressOf("list", q.trim(), category);
    at.map = addressOf("map", q.trim(), category);
  }, [q, category, adopted]);

  useEffect(() => {
    if (!away && TITLES[path]) document.title = TITLES[path];
  }, [path, away]);

  /** Typing is a question about everything, so it takes the category off. */
  const type = (words: string) => {
    if (words.trim() && !q.trim()) toTop();
    setQ(words);
    if (words.trim()) setCategory("all");
    noteTypedQuestion(words);
  };
  const clear = () => {
    setQ("");
    toTop();
  };
  const choose = (next: Category) => {
    haptic("select");
    const plain = category === "all" && !q.trim();
    setQ("");
    setCategory(next);
    toTop();
    const to = new URL(next === "all" && base === "list" && !home ? "/explore/" : addressOf(base, "", next), location.href);
    typedOver.current = false;
    if (to.href === location.href) return;
    wrote.current = to.search;
    // Leaving «الكل» is a step Back undoes; one category to another is not.
    if (plain) window.history.pushState(null, "", to);
    else window.history.replaceState(null, "", to);
  };

  // Not under a call: a tap that places one can open this page at once, and on
  // Android the keyboard this focus opens covered the call's hang-up button.
  // Only on /search/, whose one job is the box, and only for a visitor with a
  // keyboard of their own: on a phone the four tabs step aside for the one on
  // the screen, so a shared search opened with no way to the map (and on an
  // iPhone, which opens no keyboard by itself, with nothing in their place).
  useEffect(() => {
    if (window.location.pathname.startsWith("/search") && !callActive() && window.matchMedia("(pointer: fine)").matches) inputRef.current?.focus();
  }, []);

  /* ── the answer ───────────────────────────────────────────────────────── */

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
  /** The question on screen, where it was asked out loud on a call. */
  const [asked, setAsked] = useState<string | null>(null);
  /**
   * The engine (search, answer-order and their word tables), loaded on the
   * first question rather than with the page. The owner kept the 178K budget
   * (9 December) when the engine and its word tables took /search to 180.3K;
   * a list nobody has searched reads none of it. Until it arrives a question is
   * «not finished»: the same quiet state as a query still settling, never the
   * dead end.
   *
   * A failed load is not remembered: webpack forgets a chunk that failed, so
   * «جرّب مرة ثانية» asks for it again rather than replaying the rejection
   * (a remembered rejection failed every later message on /salem once).
   */
  const [engine, setEngine] = useState<Engine | null>(null);
  const [engineFailed, setEngineFailed] = useState(false);
  const [engineTry, setEngineTry] = useState(0);
  /** The box was tapped: the engine is fetched while the first word is typed. */
  const [warm, setWarm] = useState(false);
  const wantsEngine = warm || !!q.trim() || category === "coffee";
  useEffect(() => {
    if (!wantsEngine || engine) return;
    let live = true;
    setEngineFailed(false);
    // The two modules by themselves, not through one module of our own: /salem
    // and the call import exactly these, so webpack reuses their chunks, and a
    // new async chunk would add its name to the runtime every route loads.
    Promise.all([import("@/lib/search"), import("@/lib/answer-order"), import("@/lib/suggest"), import("@/components/Told")]).then(
      ([s, o, t, told]) =>
        live &&
        setEngine({
          buildIndex: s.buildIndex,
          search: s.search,
          highlight: s.highlight,
          answerOrder: o.answerOrder,
          kuwaitClock: o.kuwaitClock,
          readQuestion: o.readQuestion,
          buildWords: t.buildWords,
          readTyping: t.readTyping,
          told,
        }),
      () => live && setEngineFailed(true)
    );
    return () => {
      live = false;
    };
  }, [wantsEngine, engine, engineTry]);
  const engineWaiting = !!deferredQ.trim() && !engine;
  /** True while the results on screen are for an older query than the box. */
  const settling = deferredQ !== q || (engineWaiting && !engineFailed);

  /**
   * The engine over the live places (rebuilt when an admin edit arrives):
   * `answerTo` a question whole, and `look` at one still being typed.
   */
  const guide = useMemo(() => {
    if (!engine) return null;
    const { answerOrder, kuwaitClock, readQuestion, readTyping, search } = engine;
    const index = engine.buildIndex(places);
    const words = engine.buildWords(places);
    const bySlug = new Map(places.map((p) => [p.slug, p]));
    const answerTo = (asked: string, clock = kuwaitClock()) => {
      const read = readQuestion(asked);
      return answerOrder(asked, read.social ? [] : search(read.query, index, { limit: 40 }), index, places, clock);
    };
    const placeOf = (id: string) => bySlug.get(id.replace(/^place:/, ""));
    // The same few questions are asked again at every letter.
    const kept = new Map<string, Place[]>();
    const find = (asked: string): Place[] => {
      const had = kept.get(asked);
      if (had) return had;
      const found = closeHits(answerTo(asked).hits).close.flatMap((h) => (h.doc.kind === "place" ? (placeOf(h.doc.id) ?? []) : []));
      kept.set(asked, found);
      return found;
    };
    const look = (typed: string): Look & { query: string } => {
      const { query, ideas } = readTyping(typed, words, index, find);
      return { query, ideas, whole: query === typed.trim().replace(/\s+/g, " "), places: query ? find(query) : [] };
    };
    return { answerTo, placeOf, look };
  }, [engine, places]);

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
   *
   * And half a word at its end is read for what it is heading for
   * (lib/suggest.ts): `sought` is the question as it was understood. One that
   * was spoken came as whole words.
   */
  const { ordered, sought, clock } = useMemo(() => {
    const clock = engine ? engine.kuwaitClock() : { month: kuwaitMonth(), hour: kuwaitHour() };
    const sought = guide && asked !== deferredQ.trim() ? guide.look(deferredQ).query : deferredQ.trim();
    return { ordered: guide && sought ? guide.answerTo(sought, clock) : null, sought, clock };
  }, [deferredQ, engine, guide, asked]);
  const { special, opener, missed, wants } = ordered ?? {};
  /** A fact, the cafés or what is on, when that is what was asked (told.ts). */
  const [nowFirst, setNowFirst] = useState<string>();
  const told = useMemo(
    () => (engine && wants ? engine.told.tell(wants, places, { asked: sought, elsewhere: special?.kind === "elsewhere", first: nowFirst }) : null),
    [engine, wants, places, sought, special, nowFirst]
  );

  /** The answer, the places a step further from it, and the cuts worth making
   *  (lib/narrow.ts). A cut and «وريني بعد» belong to the question they were
   *  made on. */
  const [cut, setCut] = useState({ of: "", id: "all" });
  const [further, setFurther] = useState("");
  const { hits, cuts, left } = useMemo(() => {
    // What is on is its own list: the places a festival's words happen to match are not it.
    if (!ordered || told?.trends) return { hits: [], cuts: [], left: 0 };
    // Asked for one place's hours, that place is the answer and the whole of it.
    const about = told?.fact && ordered.hits.filter((h) => h.doc.id === `place:${told.fact!.slug}`);
    if (about?.length) return { hits: about, cuts: [], left: 0 };
    const { close, rest } = closeHits(ordered.hits);
    const base = further === deferredQ ? ordered.hits : close;
    const placeOf = (h: (typeof base)[number]) => (h.doc.kind === "place" ? guide?.placeOf(h.doc.id) : undefined);
    const cuts = narrowings(base.flatMap((h) => placeOf(h) ?? []));
    const made = cut.of === deferredQ ? cuts.find((c) => c.id === cut.id) : undefined;
    return {
      hits: made ? base.filter((h) => { const p = placeOf(h); return !!p && made.test(p); }) : base,
      cuts,
      left: base === close && !made ? rest.length : 0,
    };
  }, [ordered, told, further, deferredQ, cut, guide]);
  const cutId = cut.of === deferredQ ? cut.id : "all";
  const Told = engine?.told.default;
  const factOf = told?.fact && places.find((p) => p.slug === told.fact!.slug);
  const rows = told && Told && (
    <div className={`mb-4 empty:hidden ${settling ? "opacity-60" : ""}`}>
      <Told told={told} name={factOf?.nameAr} />
    </div>
  );

  // The place hits, in result order, resolved back to full records so the map
  // can plot them. Only places carry coordinates — categories, areas and pages
  // have nothing to pin.
  const hitPlaces = useMemo(() => {
    const at = told?.trends ? [...new Set(told.trends.list.flatMap((t) => t.placeSlug ?? []))] : hits.flatMap((h) => (h.doc.kind === "place" ? h.doc.id : []));
    return at.flatMap((id) => guide?.placeOf(id) ?? []);
  }, [hits, told, guide]);

  /**
   * A question asked out loud, handed over by وين AI.
   *
   * Read whenever the address changes, not once at mount: the app is already on
   * the page when a call hands its question over, so there is no mount to read
   * on. Still read-and-delete, so it stays a property of the arrival rather
   * than of every later edit of the box: the key is gone the moment it is
   * taken, and re-running on an address change cannot resurrect it.
   */
  // Declared above the handover that resets it (review, call-sheet-3).
  const lastSpoken = useRef("");
  useEffect(() => {
    if (away) return;
    try {
      const value = sessionStorage.getItem("wain:asked");
      if (value) {
        sessionStorage.removeItem("wain:asked");
        setAsked(value);
        // A new spoken question is answered aloud even when it finds the same
        // places as the last one (review, call-sheet-3).
        lastSpoken.current = "";
        /* A follow-up from the call's bar used to keep the old scroll, and the
           new answer opened mid-list with her card scrolled off the top (UX
           survey M21, 26 November). */
        toTop();
      }
    } catch {
      /* private mode — no echo */
    }
  }, [search, pathname, away, toTop]);
  // And forgotten the moment the box is edited. The card compared the box
  // with the spoken words on every render, so a visitor who typed something
  // else and then the same words back was told the question came «من
  // مكالمتك» again, and سالم was handed it as her call's (14 October).
  useEffect(() => {
    if (asked !== null && q.trim() !== asked) setAsked(null);
  }, [q, asked]);

  /**
   * What شوق says about this search — once, for the page and for the voice, so
   * the written answer and the spoken one cannot say different things.
   *
   * Note the guard: a query, not a query WITH RESULTS. Her line for the worst
   * moment («ما لقيت شي بهالكلمة. قول لي الجو اللي تبيه…») is the answer to a
   * failed lookup, and a service call never goes quiet on one.
   */
  const answer = useMemo(
    () =>
      !ordered
        ? []
        : told?.parts.length
        ? told.parts
        : answerParts(hits, hitPlaces, {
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
          }),
    [deferredQ, ordered, told, hits, hitPlaces, asked, clock, special, opener, missed]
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
    if (!voiceEnabled || !onTop) return;
    if (!q.trim()) {
      lastSpoken.current = "";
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
        if (signature === lastSpoken.current) return;
        lastSpoken.current = signature;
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
  }, [q, settling, voiceEnabled, asked, entered, answer, onTop]);
  // The list of her files, before there is an answer to look up in it.
  useEffect(() => {
    if (voiceEnabled) prepare([]);
  }, [voiceEnabled]);

  // Going somewhere else, or closing the site, should not leave a voice talking.
  useEffect(() => {
    if (!onTop) return;
    return () => stopVoice();
  }, [onTop]);

  /**
   * The keyboard: ↑ ↓ Home End and Enter over the results.
   *
   * Reset on `deferredQ` rather than `q`: the cursor belongs to the list on
   * screen, and the list on screen is the one for the deferred query. Keyed
   * to `q` it jumped back to the top on a keystroke whose results had not
   * arrived yet, which reads as the selection flickering while you type.
   */
  const enter = useCallback(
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
      const target = hits[i]?.doc;
      if (!target) return;
      if (viewOf(new URL(target.url, location.href).pathname) === "other") router.push(target.url);
      else move(target.url, target.title);
    },
    [hits, router, move, q, deferredQ]
  );
  const { active, onKeyDown } = useListboxKeys({
    count: hits.length,
    onChoose: enter,
    resetOn: deferredQ,
    optionIdAt: useCallback((i: number) => optionId(LISTBOX_ID, i), []),
  });

  /* ── what is on the screen ────────────────────────────────────────────── */

  // One letter is not a question yet: the page stays as it is, and what it may
  // be the start of is under the box.
  const asking = q.trim().length > 1;
  const listed = useMemo(
    // One that has closed is found by its name and offered nowhere.
    () => places.filter((p) => !p.closed && (category === "all" || p.category === category)),
    [places, category]
  );
  const featured = useMemo(() => places.filter((p) => p.featured && !p.closed).slice(0, 6), [places]);
  /** What the map beside the list, and the map tab, stand on. */
  const mapped = asking ? hitPlaces : listed;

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

  const heading =
    base === "map" ? "خريطة وين" : asking || spot === "/search" ? "دوّر في وين" : spot === "/" ? "وين" : "استكشف الكويت";
  const chosen = category === "all" ? undefined : categories.find((c) => c.id === category);

  return (
    <>
      <Suspense>
        <Params onChange={setSearch} />
      </Suspense>

      <div data-app="" data-app-view={base} hidden={away} inert={covered}>
        {/* The bar that stays: the logo, the box, and one row of ways to
            narrow. Two rows of fixed height, because the map under it starts
            where they end (--app-top, globals.css). */}
        <div data-app-top="" className="sticky top-0 z-30 border-b border-line bg-sand-50 pt-[env(safe-area-inset-top)]">
          <SearchBar
            q={q}
            inputRef={inputRef}
            places={places}
            look={guide?.look ?? null}
            warm={() => setWarm(true)}
            // What is typed here is answered on this device, so it is the visitor's
            // latest question: it replaces the job an earlier agent left
            // (agent-job.ts, noteTypedQuestion). Typing is never sent to an agent.
            onType={type}
            // She stops, and the answer that settles next is said from its first word.
            hush={() => {
              if (!speaking) return;
              stopVoice();
              lastSpoken.current = "";
            }}
            onAsk={(words) => {
              type(words);
              setEntered(words.trim());
              if (words.trim() !== q.trim()) toTop();
            }}
            onClear={clear}
            onTop={onTop}
            results={{ onKeyDown, id: LISTBOX_ID, count: hits.length, activeId: hits.length ? optionId(LISTBOX_ID, active) : undefined }}
          />

          {/* The categories, or — with an answer on the screen — what cuts it
              smaller. They were the kinds of record it had found («أماكن»،
              «تصنيفات»), which is nobody's next question. An answer too small to
              cut keeps the categories: the way on is another one. */}
          <Rail on={asking ? cutId : category}>
            {asking && cuts.length > 0
              ? [
                  <Chip key="all" on={cutId === "all"} onClick={() => { haptic("select"); setCut({ of: deferredQ, id: "all" }); }}>
                    الكل
                  </Chip>,
                  ...cuts.map((c) => (
                    <Chip key={c.id} on={cutId === c.id} onClick={() => { haptic("select"); setCut({ of: deferredQ, id: cutId === c.id ? "all" : c.id }); }}>
                      {c.icon === "pin" ? <IconPinSolid className="size-3.5" /> : c.icon ? <CategoryIcon name={c.icon} className="icon-pop size-4" /> : null}
                      {/* The count is what is being chosen by, so it clears 4.5:1
                          like any other text. */}
                      {c.label} <span className="opacity-80">{toArabicDigits(c.n)}</span>
                    </Chip>
                  )),
                ]
              : [
                  <Chip key="all" on={!asking && category === "all"} onClick={() => choose("all")}>
                    <CategoryIcon name="all" className="icon-pop size-4" />
                    الكل
                  </Chip>,
                  ...categories.map((c) => (
                    <Chip key={c.id} on={!asking && category === c.id} onClick={() => choose(c.id)}>
                      <CategoryIcon name={c.icon} className="icon-pop size-4" />
                      {c.ar}
                    </Chip>
                  )),
                ]}
          </Rail>
        </div>

        <h1 className="sr-only">{heading}</h1>

        {base === "map" ? (
          !away && <MapView places={mapped} settling={settling} active={activeSlug} onActive={mapActive} whole={!asking && category === "all"} />
        ) : (
          // From lg the page is two columns: everything that reads on the start
          // side, the map beside it and sticky.
          <div className="mx-auto max-w-3xl gutter pb-3 pt-3 lg:grid lg:max-w-6xl lg:grid-cols-[minmax(0,1fr)_minmax(0,27rem)] lg:items-start lg:gap-6">
            <div className="min-w-0">
              {asking ? (
                <>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-3 empty:hidden">
                    {/* Not beside an answer that has its own «اسمعها», unless it is
                        on: then this is the one way to turn it off or change who
                        reads (22 December, on request — two read-aloud buttons,
                        260px apart). */}
                    {(voiceEnabled || voiceUsed || answer.length === 0) && <VoiceControls />}
                  </div>
                  {/* Above the branch, not inside it: rendered with the results
                      only, she could not appear at the one moment a service call
                      must not go quiet, the failed lookup. */}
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
                      const picked = planSlug ?? activeSlug;
                      writeJob(fromCall ? "shouq-call" : "shouq-answer", {
                        asked: deferredQ,
                        shown: slugs.slice(0, 8),
                        ranked: slugs,
                        picked: picked && slugs.includes(picked) ? picked : null,
                      });
                    }}
                    onShare={(slug) => {
                      pick(slug);
                      document.getElementById("share-plan")?.scrollIntoView({ behavior: calm() ? "auto" : "smooth", block: "start" });
                    }}
                  />
                  {told && told.parts.length > 0 && rows}
                  {hits.length > 0 ? (
                    /* Dimmed, not blanked, while the results are still for an older
                       query than the box. Blanking would make every keystroke a flash
                       of empty page; this says «catching up» quietly and keeps what is
                       on screen readable, which is usually still the right answer. */
                    <div className={settling ? "opacity-60 transition-opacity duration-150" : "transition-opacity duration-150"}>
                      {/* Not a live region any more: ShouqAnswer took the role, and it
                          says what the top result IS rather than how many there are. */}
                      <p className="mb-3 text-sm text-ink-500">
                        {countAr(hits.length, RESULTS_COUNT)}
                        {/* Half a word was read for what it was heading for: say which. */}
                        {sought !== deferredQ.trim() && ` لـ«${sought}»`}
                      </p>
                      <div ref={setPhoneSlot} className="mb-3 empty:hidden lg:hidden" />
                      <SearchResults
                        hits={hits}
                        activeIndex={active}
                        activeSlug={activeSlug}
                        onActiveSlug={setActiveSlug}
                        listboxId={LISTBOX_ID}
                        highlight={engine!.highlight}
                      />
                      {left > 0 && (
                        <button
                          type="button"
                          data-further=""
                          onClick={() => setFurther(deferredQ)}
                          className="mt-2 flex min-h-11 w-full items-center justify-center rounded-xl border border-dashed border-line-strong px-4 text-sm font-semibold text-ink-700 transition hover:border-ink-900 hover:text-ink-900"
                        >
                          وريني بعد {countAr(left, RESULTS_COUNT)} أبعد عن اللي طلبته
                        </button>
                      )}
                      {/* Beside the guide's own answer, after it: «قهوة» is
                          answered by a place, and then by the cafés. */}
                      {told && told.parts.length === 0 && <div className="mt-4">{rows}</div>}
                      {/* After the list. It used to come first, as «the only thing on
                          this page that finishes the errand» — and on a phone that put
                          the first result row at 1248px, so a search answered with a
                          share form. The list is the answer; this acts on it. */}
                      <SearchPlan places={hitPlaces} activeSlug={planSlug} onActiveSlug={pick} />
                    </div>
                  ) : engineFailed && engineWaiting ? (
                    /* The engine's chunk did not arrive (a dropped line, a deploy that
                       replaced it). The page and the box still work; this asks for it
                       again. Same words as the site's own error page. */
                    <div role="alert" className="rounded-3xl border border-dashed border-line-strong bg-sand-100 py-10 text-center">
                      <p className="font-display text-xl font-semibold text-ink-900">صار خلل بهالصفحة</p>
                      <button
                        type="button"
                        data-engine-retry=""
                        onClick={() => setEngineTry((n) => n + 1)}
                        className="mt-5 inline-flex min-h-tap items-center gap-2 rounded-2xl bg-ink-900 px-6 font-display text-lg font-semibold text-white transition hover:bg-ink-700"
                      >
                        <IconRetry className="size-5" />
                        جرّب مرة ثانية
                      </button>
                    </div>
                  ) : settling || !sought || special?.kind === "social" || told ? (
                    /* «Not finished» is not «nothing there»: announcing a dead end
                       mid-word is the single most annoying thing a live search box can
                       do. And «شكراً», «مع السلامة» asked nothing, so her word back,
                       above, is the whole of it. */
                    null
                  ) : (
                    /* Only the ways on: her «ما لقيت شي بهالكلمة» above has already
                       said the news (22 December, on request). */
                    <div className="rounded-3xl border border-dashed border-line-strong bg-sand-100 px-4 py-6 text-center">
                      <SearchHub />
                    </div>
                  )}
                </>
              ) : (
                <div data-browse="">
                  {spot === "/" && (
                    <>
                      <HomeHero />
                      <div className="mt-3">
                        <HomePicks />
                      </div>
                      <NowRail
                        cards={now}
                        onAsk={(id) => {
                          setNowFirst(id);
                          type("شنو صاير بالكويت");
                          toTop();
                        }}
                      />
                    </>
                  )}
                  {spot === "/search" && category === "all" && <Suggestions onPick={type} />}
                  {spot === "/" && featured.length > 0 && (
                    <section className="mt-4">
                      <h2 className="mb-2.5 font-display text-xl font-bold text-ink-900">أماكن ما تنقال عنها لا</h2>
                      {/* A rail at every width. Six cards stacked were 1901px, nearly
                          half the page, to pass six suggestions with the whole list
                          right under them. proximity snapping so a small nudge is not
                          corrected into a whole-card jump, and overscroll-x-contain so
                          a flick past the end cannot trigger the browser's back
                          gesture; it bleeds into the gutter and pads by the same, or
                          the page slides sideways. */}
                      <ul role="list" data-featured="" className="-mx-2.5 flex snap-x snap-proximity gap-2.5 overflow-x-auto overscroll-x-contain scroll-px-2.5 px-2.5 pb-2 [scrollbar-width:none] sm:-mx-4 sm:scroll-px-4 sm:px-4 [&::-webkit-scrollbar]:hidden">
                        {featured.map((p) => (
                          <li key={p.slug} className="w-56 shrink-0 snap-start">
                            <PlaceCard place={p} shareable />
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                  <section className={spot === "/explore" ? "" : "mt-4"}>
                    <div className="mb-2.5 flex items-baseline justify-between gap-3">
                      <h2 className="font-display text-xl font-bold text-ink-900">{chosen?.ar ?? "كل الأماكن"}</h2>
                      <p className="shrink-0 text-xs font-semibold text-ink-500">{countAr(listed.length, PLACES_COUNT)}</p>
                    </div>
                    <div data-list="" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {listed.map((p) => (
                        <PlaceCard key={p.slug} place={p} shareable />
                      ))}
                    </div>
                  </section>
                  {/* The cafés people name to each other, which have no page
                      here (23 December): they come with the engine, and a kind
                      of café is a question like any other. */}
                  {category === "coffee" && engine && (
                    <div className="mt-3">
                      <engine.told.CafeRows title="كافيهات الكويت" list={engine.told.cafesFor([])} onAsk={(words) => { type(words); toTop(); }} />
                    </div>
                  )}
                </div>
              )}
              {/* The home page's lower sections. Kept mounted and out of sight on
                  the other views, because the router's own piece is inside them.
                  An open place takes the router's piece with it, so their room is
                  kept: without it a list read to its end jumped under the sheet. */}
              <div ref={lower} hidden={spot !== "/" || asking} style={covered ? { minHeight: lowerH.current } : undefined}>
                {children}
              </div>
            </div>

            <aside
              ref={setWideSlot}
              className={`hidden lg:sticky lg:top-[calc(var(--app-top)+0.75rem)] lg:block transition-opacity duration-150 ${settling ? "opacity-60" : ""}`}
            />
            {wide && wideSlot && !away && mapped.length > 0 &&
              createPortal(<SearchMap places={mapped} active={activeSlug} onActive={mapActive} tall />, wideSlot)}
            {!wide && phoneSlot && asking && mapped.length > 0 &&
              createPortal(
                <PhoneMap places={mapped} active={activeSlug} onActive={mapActive} open={mapOpen} onOpen={setMapOpen} />,
                phoneSlot
              )}
          </div>
        )}
      </div>

      {covered && !away && (
        <PlaceSheet name={opening?.name} path={opening?.path ?? path} onClose={closeSheet}>
          {opening ? null : place}
        </PlaceSheet>
      )}
    </>
  );
}

/** One row that swipes, under the box. */
function Rail({ on, children }: { on: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // A category that arrived in the address can be off the side of the row.
  useEffect(() => {
    const row = ref.current;
    const chip = row?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!row || !chip) return;
    const r = row.getBoundingClientRect();
    const c = chip.getBoundingClientRect();
    if (c.left < r.left || c.right > r.right) row.scrollBy({ left: (c.left + c.right - r.left - r.right) / 2 });
  }, [on]);
  return (
    <div
      ref={ref}
      role="group"
      aria-label="تصفية"
      data-rail=""
      className="mx-auto flex h-12 max-w-6xl items-center gap-1.5 overflow-x-auto overscroll-x-contain gutter pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {children}
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`flex min-h-tap shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
        on ? "border-ink-900 bg-ink-900 text-white" : "border-line-control bg-white text-ink-700 hover:border-ink-900 hover:text-ink-900"
      }`}
    >
      {children}
    </button>
  );
}

/** /search/ with nothing in the box: the question, and answers to it. */
function Suggestions({ onPick }: { onPick: (words: string) => void }) {
  return (
    <section>
      <h2 className="mb-2.5 text-base font-semibold text-ink-900">شنو تدوّر؟</h2>
      <ul role="list" className="flex flex-wrap gap-2">
        {SUGGESTIONS.map((s) => (
          <li key={s}>
            {/* A suggestion is a question typed here, so it replaces the job as
                typing does (review of 14 November, search 511). */}
            <button
              type="button"
              onClick={() => onPick(s)}
              className="flex min-h-tap items-center rounded-full border border-line-control bg-white px-4 text-sm font-semibold text-ink-800 transition hover:border-ink-900"
            >
              {s}
            </button>
          </li>
        ))}
      </ul>
      {/* The voice way in, said once, where nobody has typed yet. */}
      <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-ink-600">
        تبي تحكي بدال ما تكتب؟
        <Link
          href="/callcenter/"
          className="inline-flex min-h-tap items-center gap-2 rounded-full bg-ink-900 px-4 text-sm font-semibold text-white transition hover:bg-ink-700"
        >
          <IconCall className="size-4" aria-hidden="true" />
          كلّم شوق
        </Link>
      </p>
    </section>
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
    return <SearchMap places={places} active={active} onActive={onActive} tall onCollapse={() => onOpen(false)} />;
  }
  return (
    <button
      type="button"
      onClick={() => onOpen(true)}
      aria-expanded="false"
      className="flex min-h-tap w-full items-center justify-between gap-3 rounded-2xl border border-line-control bg-white px-4 py-2.5 text-sm font-semibold text-ink-900 transition hover:border-ink-900"
    >
      <span className="flex items-center gap-2">
        <IconMap className="size-4" />
        {toArabicDigits(places.length)} على الخريطة
      </span>
      <span className="text-xs">اعرض الخريطة</span>
    </button>
  );
}
