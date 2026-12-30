"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import PlaceCard from "@/components/PlaceCard";
import { IconGo, IconSend } from "@/components/icons";
import { line } from "@/components/icon-kit";
import ChatMap from "@/app/salem/ChatMap";
import { directionsLink } from "@/lib/directions";
import type { Place } from "@/lib/places";
import { WAIN_AI_CHAT_COPY } from "@/lib/salem-copy";

/**
 * What سالم's chat draws under his sentence: the places he found, or the one he
 * was asked about. One block each, short enough that the question, his line and
 * all of it stand on one phone screen (23 December; the page's own suite
 * measures it).
 */

/** Drawn here for the same reason as ChatMap's: icons-rare.tsx comes whole. */
const IconList = /* @__PURE__ */ line("M4 6h11M4 12h11M4 18h11M19.5 6h.01M19.5 12h.01M19.5 18h.01");
/** The road sign that is directions everywhere on the site (its IconRoute). */
const IconRoute = /* @__PURE__ */ line(
  "M13.4 4.1l6.5 6.5a2 2 0 0 1 0 2.8l-6.5 6.5a2 2 0 0 1-2.8 0l-6.5-6.5a2 2 0 0 1 0-2.8l6.5-6.5a2 2 0 0 1 2.8 0ZM9 14.8v-2.3a1.6 1.6 0 0 1 1.6-1.6h4.6M13.2 8.6l2.3 2.3-2.3 2.3"
);

const BUTTON = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition";
const BLACK = "bg-ink-900 text-white hover:bg-ink-700";
const WHITE = "border border-line-control bg-white text-ink-900 hover:border-ink-900";
/**
 * A row that scrolls sideways runs under the frame's own edges: it was cut 16px
 * past the column, in the middle of nothing, on anything wider than a phone.
 * The padding, the margin and the snap's padding stay equal. Without the last,
 * the first card snapped to the row's edge, which the bleed puts on the
 * screen's: the recommended place sat flush at 0px, 16px out of line with the
 * rest of the answer (15 October). The 4px above and below are the ring's and
 * the focus's: the row scrolls, so it clips.
 */
const BLEED =
  "-mx-4 flex gap-2 overflow-x-auto overscroll-x-contain scroll-px-4 px-4 py-1 [scrollbar-color:var(--color-sand-300)_transparent] [scrollbar-width:thin] md:mx-[calc(21rem-50cqw)] md:scroll-px-[calc(50cqw-21rem)] md:px-[calc(50cqw-21rem)]";
/** «رسّلها للربع» while its panel is open: the sun is «this one». */
const OPEN = "bg-sun-300 text-ink-900 hover:bg-sun-200";

/** Brings an open panel into view; `was` is how tall it stood before it grew. */
type Reveal = (panel: HTMLElement, was: number) => void;

type Panel = typeof import("@/app/salem/SharePanel").default;
let fetched: Promise<Panel> | null = null;
/** The panel's chunk, once; a failed fetch is forgotten, so the next press asks again. */
function loadPanel(): Promise<Panel> {
  fetched ??= import("@/app/salem/SharePanel").then(
    (m) => m.default,
    (err) => {
      fetched = null;
      throw err;
    }
  );
  return fetched;
}
const warm = () => void loadPanel().catch(() => {});

/**
 * «رسّلها للربع»: a button, and the panel it opens under its row.
 *
 * The chunk is asked for as the button is approached: a finger is on the glass
 * 100–300ms before its click, a mouse and the Tab key longer.
 */
function useShare(
  { place, places, onChoose }: { place: Place; places: Place[]; onChoose?: (slug: string) => void },
  onReveal: Reveal
) {
  const C = WAIN_AI_CHAT_COPY;
  const [open, setOpen] = useState(false);
  const [Panel, setPanel] = useState<Panel | null>(null);
  const [failed, setFailed] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const toggle = () => {
    // «جرّب مرة ثانية» is on the screen after a failure, and the press is that.
    if (open && !failed) return setOpen(false);
    setOpen(true);
    setFailed(false);
    loadPanel().then(
      (P) => setPanel(() => P),
      () => setFailed(true)
    );
  };
  // Kept in view as it opens, as its code lands, and as it grows: «غيّر» opens
  // the choices, and what happened to the message is said under its button.
  useEffect(() => {
    const el = box.current;
    if (!open || !el) return;
    let was = 0;
    const ro = new ResizeObserver(() => {
      const { height } = el.getBoundingClientRect();
      if (height > was) onReveal(el, was);
      was = height;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [open, Panel, onReveal]);

  return {
    button: {
      type: "button" as const,
      onClick: toggle,
      onPointerEnter: warm,
      onTouchStart: warm,
      onFocus: warm,
      "aria-expanded": open,
      "aria-controls": open ? id : undefined,
      "data-share-toggle": "",
    },
    look: open ? OPEN : BLACK,
    // Not in an aria-live="off" box, as the row above it is: what the panel says
    // after sending («انتسخت — الصقها بالجروب.») is read out by the transcript.
    panel: open && (
      <div ref={box} id={id}>
        {Panel ? (
          <Panel place={place} places={places} onChoose={onChoose} />
        ) : (
          <p className="rounded-3xl border border-line bg-white p-4 text-center text-sm text-ink-600 sm:p-5">
            {failed ? C.shareFailed : C.loading}
          </p>
        )}
      </div>
    ),
  };
}

/**
 * One `show_places` turn, as its own component so that the place chosen in it is
 * its own: picking a different place in an earlier answer retargeted a later
 * one too when both read the same state.
 *
 * The rail, the map and the share panel point at one place together: a pin, a
 * card's ring and the panel's «أي مكان؟».
 */
export function PlacesAnswer({
  at,
  places,
  query,
  chips,
  onChip,
  onActive,
  onReveal,
}: {
  /** Its line in the transcript. */
  at: number;
  places: Place[];
  query: string;
  chips?: readonly string[];
  // `keyboard`: the chip was activated from the keyboard (see the chat's focus).
  onChip?: (chip: string, keyboard: boolean) => void;
  onActive?: (slug: string) => void;
  onReveal: Reveal;
}) {
  const C = WAIN_AI_CHAT_COPY;
  // The place chosen: the share panel's, and what «وينه؟», «كم سعره؟» and the
  // handover job mean (onActive). Only a choice moves it: a card or a pin
  // clicked (by a mouse, a finger, or Enter), or a chip in the share panel.
  const [chosen, setChosen] = useState<string | null>(null);
  // The place lit: a card or a pin under the mouse or the keyboard's focus. It
  // rings the card and lifts the pin, and moves nothing else. The two were one
  // state, so a mouse crossing the third card on its way to the box chose it:
  // the share panel moved, «وينه؟» answered about it, and the next agent was
  // told the visitor had picked it — and tabbing across the cards did the same
  // (2 December's scan, C8; /search was split the same way on 26 November, M1).
  // At rest the ring, the pin and the panel still name one place.
  const [lit, setLit] = useState<string | null>(null);
  // The map's own light is another one. Off the map and onto a card, the map
  // hears that the mouse has gone after the card has heard that it is there, and
  // with one light between them it put the card's out (23 December).
  const [litOnMap, setLitOnMap] = useState<string | null>(null);
  const shown = lit ?? litOnMap ?? chosen;
  // Nobody is asked to bring the group to a place that has closed.
  const going = places.filter((p) => !p.closed);
  const target = going.find((p) => p.slug === chosen) ?? going[0] ?? places[0];
  const railRef = useRef<HTMLUListElement>(null);

  // Brings a card into the rail's own view, sideways only — a pin pressed for
  // the seventh place pointed at a card off the screen. It was scrollIntoView,
  // which scrolls every box above the rail too: from the share panel just
  // pressed the transcript went back up to the rail (C8). The card's start
  // meets the rail's, where it snaps.
  const reveal = (slug: string) => {
    const rail = railRef.current;
    const card = rail?.querySelector<HTMLElement>(`[data-slug="${slug}"]`);
    if (!rail || !card) return;
    const r = rail.getBoundingClientRect();
    const c = card.getBoundingClientRect();
    if (c.left >= r.left && c.right <= r.right) return;
    const style = getComputedStyle(rail);
    const pad = parseFloat(style.scrollPaddingInlineStart) || 0;
    const left = style.direction === "rtl" ? c.right - (r.right - pad) : c.left - (r.left + pad);
    rail.scrollBy({ left, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  const choose = (slug: string) => {
    setChosen(slug);
    onActive?.(slug);
    reveal(slug);
  };
  // The map lights the place under a pointer or the focus, as a card does, and
  // chooses nothing by it: where there is no hover the pin's focus chose, so a
  // keyboard or a screen reader crossing the pins picked each one (the review of
  // the C8 change). A press is the choice (ChatMap).
  const point = (slug: string | null) => {
    setLitOnMap(slug);
    if (slug) reveal(slug);
  };
  const share = useShare({ place: target, places: going, onChoose: choose }, onReveal);

  return (
    <div className="space-y-2" data-block={at} data-salem-places="">
      {/* The rail, the map, the buttons and the chips are aria-live="off": they
          sit in the transcript's polite log, and one «قهوة» queued 550–900
          characters of cards, map buttons and chips after his one line (2
          December's scan, C12). They stay in the log to be read at will. What
          is read out as it comes is his sentence, and the share panel when it
          is opened, then its outcome lines. */}
      <ul role="list" ref={railRef} aria-live="off" className={`${BLEED} -mt-1 mb-1 snap-x`}>
        {places.map((place) => (
          <li
            key={place.slug}
            data-slug={place.slug}
            // A mouse only. On an iPhone a finger «enters» the card at
            // touchstart; lighting it then makes a pin of its dot on the map,
            // and iOS reads new content under a tap as a hover menu and drops
            // the click — the first tap on any card but the first opened
            // nothing (8 October, WebKit's ContentChangeObserver). A tap
            // chooses it with the click, once iOS has taken the tap.
            onPointerEnter={(e) => e.pointerType === "mouse" && setLit(place.slug)}
            onPointerLeave={(e) => e.pointerType === "mouse" && setLit(null)}
            onFocus={() => setLit(place.slug)}
            onBlur={() => setLit(null)}
            onClick={() => choose(place.slug)}
            // The mark of «this one» on the site's maps: black edge, sun round it,
            // on the card itself, which lifts under a mouse. And no category chip:
            // PlaceCard shows it from 640px of screen, and on a card that is 160px
            // on every screen it cut the area's name.
            className={`w-40 shrink-0 snap-start [&_span[class*=inline-block]]:hidden ${
              place.slug === shown ? "[&>a]:border-ink-900! [&>a]:ring-2 [&>a]:ring-sun-300" : ""
            }`}
          >
            <PlaceCard place={place} headingLevel={2} />
          </li>
        ))}
      </ul>
      <div aria-live="off">
        <ChatMap places={places} active={shown} onPoint={point} onChoose={choose} query={query} />
      </div>
      <div aria-live="off" className="grid auto-cols-fr grid-flow-col gap-2">
        {going.length > 0 && (
          <button {...share.button} className={`${BUTTON} ${share.look}`}>
            <IconSend className="size-4" />
            {C.share}
          </button>
        )}
        {/* Fetched when it is pressed. Next fetches a link as it comes into view,
            with its address, and this address is what was typed: the chat had just
            said it goes to nobody (23 December). */}
        <Link href={`/search/?q=${encodeURIComponent(query)}`} prefetch={false} className={`${BUTTON} ${WHITE}`}>
          <IconList className="size-4" />
          {C.seeAll}
        </Link>
      </div>
      {share.panel}
      {chips && chips.length > 0 && (
        // One row, as the rail is: wrapped, the chips' second line was what no
        // longer fitted the screen.
        <div
          role="group"
          aria-label={C.followLabel}
          aria-live="off"
          data-followups=""
          className={`${BLEED} -my-1`}
        >
          {chips.map((c) => (
            <button
              key={c}
              type="button"
              onClick={(e) => onChip?.(c, e.currentTarget.matches(":focus-visible"))}
              className={`inline-flex min-h-10 shrink-0 items-center rounded-full px-3.5 text-sm font-semibold transition ${WHITE}`}
            >
              {c}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * One place: «وين بالضبط؟», «الثاني», or the one his agent opened. On the map,
 * with the way there, its page and the same send button. Not read out as it
 * arrives: his sentence above it says it (see PlacesAnswer).
 */
export function PlaceAnswer({
  at,
  place,
  card = false,
  onReveal,
}: {
  at: number;
  place: Place;
  /** Its card too, where the answer is about the place and not only where it is. */
  card?: boolean;
  onReveal: Reveal;
}) {
  const C = WAIN_AI_CHAT_COPY;
  const share = useShare({ place, places: [place] }, onReveal);
  return (
    <div className="space-y-2" data-block={at} data-salem-place="">
      {card && (
        <div aria-live="off" className="w-48">
          <PlaceCard place={place} headingLevel={2} />
        </div>
      )}
      <div aria-live="off">
        <ChatMap places={[place]} active={place.slug} query={place.nameAr} />
      </div>
      {/* No way there and nothing to send, for one that has closed. */}
      <div aria-live="off" className={place.closed ? "grid" : "grid grid-cols-[1fr_1fr_auto] gap-2"}>
        {!place.closed && (
          <a href={directionsLink(place)} target="_blank" rel="noopener noreferrer" className={`${BUTTON} ${BLACK}`}>
            <IconRoute className="size-4" />
            {C.directions}
          </a>
        )}
        <Link href={`/places/${place.slug}/`} className={`${BUTTON} ${WHITE}`}>
          {C.openPlace}
          <IconGo className="size-4" />
        </Link>
        {!place.closed && (
          <button
            {...share.button}
            aria-label={C.share}
            title={C.share}
            className={`${BUTTON} w-11 px-0 ${share.look === OPEN ? OPEN : WHITE}`}
          >
            <IconSend className="size-4" />
          </button>
        )}
      </div>
      {share.panel}
    </div>
  );
}
