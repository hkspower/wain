"use client";

import Link from "next/link";
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import SiteNav from "@/components/SiteNav";
import WainLogo from "@/components/WainLogo";
import type { Row } from "@/components/app/SearchPanel";
import { IconClose, IconSearch } from "@/components/icons";
import type { Place } from "@/lib/places";
import { forgetQuestions, recentQuestions, rememberQuestion } from "@/lib/recent";
import { step } from "@/lib/steps";
import { useLate } from "@/lib/useLate";

/**
 * The bar that stays: the logo, the search box, and what opens under it.
 *
 * On a phone, tapping the box opens a sheet that covers the page, and what is
 * typed is a draft: rows follow it, the page behind waits, and «بحث» (or a row)
 * is what asks. It used to rebuild the whole page at every letter — her answer,
 * the list, the map — in the half of the screen the keyboard left, where her
 * card alone filled it, and an empty box said nothing at all (23 December,
 * «improve search»).
 *
 * Under a mouse there is room for the page to answer as it is typed, so it
 * still does, and only the ideas drop down: for an empty box, and for half a
 * word.
 */
const PANEL_LIST = "wain-search-ideas";

/** What the engine makes of the typing: the question as it is read, rows to offer, whether the words are whole, and the places so far. */
export interface Look {
  query: string;
  ideas: ({ kind: "place"; slug: string } | { kind: "word"; text: string; count?: number })[];
  /** The words stand as they are typed: nothing better is known for the last one. */
  whole: boolean;
  places: Place[];
}

const MAX_ROWS = 8;
const finger = () => window.matchMedia("(pointer: coarse)").matches;

export default function SearchBar({
  q,
  inputRef,
  places,
  look,
  warm,
  onType,
  onAsk,
  onClear,
  hush,
  onTop,
  onSheet,
  moves,
  ways,
  results,
}: {
  /** The question on the page. */
  q: string;
  inputRef: RefObject<HTMLInputElement | null>;
  places: Place[];
  /** Null until the engine is here. */
  look: ((typed: string) => Look) | null;
  /** Fetch the engine: the box is about to be used. */
  warm: () => void;
  /** Typed under a mouse: the page follows every letter. */
  onType: (words: string) => void;
  /** Asked: «بحث», a row, a recent question. */
  onAsk: (words: string) => void;
  onClear: () => void;
  /** Typing is an interruption: whoever is reading the last answer aloud stops. */
  hush: () => void;
  /** Nothing is over the app. */
  onTop: boolean;
  /** The sheet is over the page, with a step of its own in the history; or gone. */
  onSheet: (open: boolean) => void;
  /** Counts the visitor's moves to another part of the app: each one closes the sheet. */
  moves: number;
  /** The list and the map with this question on them, for the ways at the end of the bar. */
  ways: { list: string; map: string };
  /** The results list's own keyboard, when nothing is dropped down over it. */
  results: { onKeyDown: (e: KeyboardEvent) => void; id: string; count: number; activeId?: string };
}) {
  const [open, setOpen] = useState<"sheet" | "drop" | null>(null);
  /** The box's words while a phone's sheet is up, which are not the page's yet. */
  const [draft, setDraft] = useState<string | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [active, setActive] = useState(-1);
  /** A finger is down on the panel: the box is about to lose the cursor to it,
   *  which must not close what is being tapped. */
  const pressing = useRef(false);
  const words = draft ?? q;
  const settled = useDeferredValue(words);

  // Fetched once the page has nothing better to do, so the first tap finds it.
  // Without it the box still asks: only the rows under it are missing.
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setIdle(true), 2500);
    return () => clearTimeout(t);
  }, []);
  const late = useLate(() => import("@/components/app/SearchPanel"), idle || open !== null);
  const Panel = late.got?.default;

  const close = useCallback(() => {
    setOpen(null);
    setDraft(null);
    setActive(-1);
    pressing.current = false;
  }, []);
  useEffect(() => {
    if (!onTop) close();
  }, [onTop, close]);
  useEffect(() => close(), [moves, close]);
  /** Put the keyboard away without that reading as «done typing». */
  const leave = useCallback(() => {
    pressing.current = true;
    inputRef.current?.blur();
    pressing.current = false;
  }, [inputRef]);

  /* The sheet is a step in the tab's history, so the phone's Back closes it and
     nothing else: it used to act on the page behind it, and on the first page
     of a visit it left the site. Whatever is opened from the sheet takes that
     step (lib/steps.ts); closed with nothing opened, the step is taken back. */
  const sheet = open === "sheet";
  /** A place is on its way from it, and will take the step when it arrives. */
  const going = useRef(false);
  const tell = useRef(onSheet);
  tell.current = onSheet;
  useLayoutEffect(() => {
    if (!sheet) return;
    going.current = false;
    tell.current(true);
    const onPop = () => {
      if (step().sheet) return;
      close();
      leave();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      tell.current(false);
      if (step().sheet && !going.current) window.history.back();
    };
  }, [sheet, close, leave]);

  const show = (start?: string) => {
    warm();
    if (late.failed) late.again();
    setRecent(recentQuestions());
    if (open) return;
    if (finger()) {
      setDraft(start ?? q);
      setOpen("sheet");
    } else setOpen("drop");
  };
  /** Kept as it was read: «قهو» is not a question worth asking again. */
  const remember = (asked: string) => rememberQuestion(look?.(asked).query || asked);
  const ask = (asked: string) => {
    close();
    // On a phone the keyboard goes with the question, so the answer is what is on the screen.
    if (open === "sheet") leave();
    if (asked.trim()) {
      remember(asked);
      onAsk(asked);
    } else if (q.trim()) onClear();
  };

  const said = settled.trim();
  const rows = useMemo<Row[]>(() => {
    if (!open || !said) return [];
    const found = look?.(settled);
    if (!found) return open === "sheet" ? [{ kind: "word", text: said, whole: true }] : [];
    const by = new Map(places.map((p) => [p.slug, p]));
    const ideas = found.ideas.flatMap((i): Row[] => {
      if (i.kind === "word") return [i];
      const place = by.get(i.slug);
      return place ? [{ kind: "place", place, named: true }] : [];
    });
    // The page behind has whole words answered already.
    if (open === "drop") return found.whole ? [] : ideas;
    const named = new Set(ideas.map((r) => (r.kind === "place" ? r.place.slug : "")));
    return [
      ...(found.whole && said.length > 1 ? [{ kind: "word", text: said, whole: true } as Row] : []),
      ...ideas,
      ...found.places.filter((p) => !named.has(p.slug)).map((place): Row => ({ kind: "place", place, named: false })),
    ].slice(0, MAX_ROWS);
  }, [open, said, settled, look, places]);
  useEffect(() => setActive(-1), [said]);
  const dropped = open === "sheet" || (open === "drop" && (!said || rows.length > 0));
  const listed = dropped && rows.length > 0;

  const openPlace = (row: Extract<Row, { kind: "place" }>) => {
    if (row.named) rememberQuestion(row.place.nameAr);
    // Closing the place leads back to what found it.
    else if (open === "sheet" && said) {
      remember(words);
      onAsk(words);
    }
    going.current = true;
    close();
    // The keyboard and the cursor with it: the box took them back when the
    // place closed, and with them the tab bar went.
    if (open === "sheet") leave();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape" && dropped) {
      // Chrome empties a search box on Escape; the first one only closes this.
      e.preventDefault();
      close();
      if (open === "sheet") leave();
      return;
    }
    if (listed && (e.key === "ArrowDown" || (e.key === "ArrowUp" && active >= 0))) {
      e.preventDefault();
      setActive((i) => Math.min(rows.length - 1, Math.max(-1, i + (e.key === "ArrowDown" ? 1 : -1))));
      return;
    }
    if (e.key === "Enter" && listed && active >= 0) {
      e.preventDefault();
      document.getElementById(`${PANEL_LIST}-r${active}`)?.click();
      return;
    }
    if (e.key === "Enter" && open === "sheet") {
      e.preventDefault();
      ask(words);
      return;
    }
    if (e.key === "ArrowDown" && !open && !q.trim()) return show();
    if (e.key === "Enter") {
      if (q.trim()) remember(q);
      close();
    }
    results.onKeyDown(e);
  };
  useEffect(() => {
    if (active >= 0) document.getElementById(`${PANEL_LIST}-r${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const hold = {
    // Before the box loses the cursor to what is being tapped, and after.
    onPointerDown: () => {
      pressing.current = true;
    },
    onPointerCancel: () => {
      pressing.current = false;
    },
    onMouseDown: (e: React.MouseEvent) => e.preventDefault(),
    onClick: () => {
      pressing.current = false;
    },
  };
  const panel = Panel && (
    <Panel
      rows={rows}
      active={active}
      listId={PANEL_LIST}
      empty={!listed}
      recent={recent}
      places={places}
      onWord={ask}
      onPlace={openPlace}
      onForget={() => {
        forgetQuestions();
        setRecent([]);
      }}
    />
  );

  return (
    <div className="relative z-10">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2.5 gutter lg:gap-4">
        <Link
          href="/"
          aria-label="وين — الصفحة الرئيسية"
          className={`min-h-tap shrink-0 items-center ${open === "sheet" ? "hidden" : "inline-flex"}`}
        >
          {/* The logo, the glass and the room round the words do not grow with
              large letters: they had left the words 54px of a 390px screen. */}
          <WainLogo className="h-[44px] w-auto" />
        </Link>
        <div
          className="relative min-w-0 flex-1"
          onBlur={(e) => {
            if (open === "drop" && !pressing.current && !e.currentTarget.contains(e.relatedTarget)) close();
          }}
        >
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 start-[14px] flex items-center text-ink-500">
            <IconSearch className="size-[20px]" />
          </span>
          <input
            ref={inputRef}
            type="search"
            // The key that sends it says «بحث» on an iPhone. iOS picks Search or Go
            // only for a box inside a <form action>, and this one is in none, so
            // the keyboard showed a bare return (8 October).
            enterKeyHint="search"
            value={words}
            onClick={() => show()}
            onChange={(e) => {
              const typed = e.target.value;
              hush();
              if (open === "sheet") return setDraft(typed);
              // Words can arrive with no tap before them: dictation, a paste, the Tab key.
              if (!finger()) onType(typed);
              show(typed);
            }}
            onBlur={(e) => {
              // It is still the box when only the page lost the cursor: another app, another tab.
              if (document.activeElement === e.currentTarget) return;
              // The keyboard was put away with words in the box: the typing is done.
              if (pressing.current || open !== "sheet" || !words.trim()) return;
              if (words.trim() === q.trim()) close();
              else ask(words);
            }}
            onKeyDown={onKeyDown}
            role="combobox"
            aria-expanded={listed || results.count > 0}
            aria-controls={listed ? PANEL_LIST : results.id}
            aria-autocomplete="list"
            aria-activedescendant={listed ? (active >= 0 ? `${PANEL_LIST}-r${active}` : undefined) : results.activeId}
            aria-label="ابحث في كل محتوى وين"
            placeholder="دوّر على مكان أو جو…"
            className="h-11 w-full rounded-full border border-line-control bg-white pe-[44px] ps-[44px] placeholder-shown:pe-3 text-base text-ink-900 outline-none transition placeholder:text-ink-500/80 focus:border-ink-900"
          />
          {/* The room at the end is the clear button's, which only typed words bring:
              an empty box gives it to the hint, which the red logo had cut at 320px
              (1 January). */}
          {words && (
            <button
              type="button"
              {...hold}
              onClick={() => {
                pressing.current = false;
                if (open === "sheet") setDraft("");
                else {
                  onClear();
                  show("");
                }
                inputRef.current?.focus();
              }}
              aria-label="مسح البحث"
              className="absolute inset-y-0 end-1 my-auto grid size-tap place-items-center rounded-full text-ink-500 transition hover:bg-sand-200 hover:text-ink-800"
            >
              <IconClose className="size-4" />
            </button>
          )}
          {dropped && open === "drop" && (
            <div
              {...hold}
              data-search-panel="drop"
              className="absolute inset-x-0 top-full mt-2 max-h-[min(34rem,72vh)] overflow-y-auto overscroll-contain rounded-2xl border border-line-strong bg-white p-2 shadow-xs"
            >
              {panel}
            </div>
          )}
        </div>
        {open === "sheet" && (
          <button
            type="button"
            {...hold}
            onClick={() => {
              close();
              leave();
            }}
            className="flex min-h-tap shrink-0 items-center px-1 text-sm font-semibold text-ink-900"
          >
            إلغاء
          </button>
        )}
        <SiteNav list={ways.list} map={ways.map} />
      </div>
      {/* Over the row of categories and the page. The room at its foot is the
          keyboard's: iOS lays the page out as if it were not there, and the last
          row has to scroll clear of it. */}
      {open === "sheet" && (
        <div
          {...hold}
          data-search-panel="sheet"
          className="absolute inset-x-0 top-full h-[calc(100dvh-3.5rem-env(safe-area-inset-top))] overflow-y-auto overscroll-contain bg-sand-50"
        >
          <div className="mx-auto min-h-[calc(100%+1px)] max-w-2xl gutter pb-[45vh] pt-1">{panel}</div>
        </div>
      )}
    </div>
  );
}
