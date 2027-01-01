"use client";
/**
 * The drawn half of سالم's typing help, loaded with lib/salem-suggest.ts by
 * the same runtime import(): the starters, and every control that only matters
 * once the visitor is typing. The page keeps the box and four hooks.
 */
import { useEffect, useId, useLayoutEffect, useState } from "react";
import CategoryIcon from "@/components/CategoryIcon";
import { IconClose, IconSparkle } from "@/components/icons";
import { IconCoins } from "@/components/icons-rare";
import { WAIN_AI_CHAT_COPY } from "@/lib/salem-copy";
import type { ChatContext, FollowUp } from "@/lib/salem-followup";
import type { AnswerClock } from "@/lib/answer-order";
import { buttonsFor, guide, kuwaitClock, meant, startersFor, suggest, workingLine, type Guide, type Suggestion } from "@/lib/salem-suggest";

export * from "@/lib/salem-suggest";

/** The × name (the owner's word, 9 December). */
export const CLEAR = "امسح";
const CHIP =
  "inline-flex min-h-tap shrink-0 items-center rounded-full border border-line-control bg-white px-3.5 text-sm font-semibold text-ink-900 transition hover:border-ink-900 disabled:opacity-50";

/** A starter's picture: its category's own, the first that fits, so dinner by the
 *  sea is dinner. «شي رخيص» is money, and what fits nothing («سهرة») the sparkle. */
const SUBJECTS = [
  [/قهوة/, "coffee"],
  [/ريوق|غدا|عشا|مطعم/, "cutlery"],
  [/عيال/, "ferris"],
  [/مول/, "bag"],
  [/بحر/, "palm"],
] as const;
function Subject({ of }: { of: string }) {
  const name = SUBJECTS.find(([words]) => words.test(of))?.[1];
  if (name) return <CategoryIcon name={name} className="size-5" />;
  const Icon = /رخيص/.test(of) ? IconCoins : IconSparkle;
  return <Icon className="size-5" />;
}

/** The box grows with its text; its class caps it (three lines, two under 360px tall). */
export function fit(el: HTMLTextAreaElement | null) {
  if (!el) return;
  // Three lines; two under 360px of window height, one at 300 or less (where the
  // notice already steps aside) — the log keeps its room on a short screen.
  const h = innerHeight;
  el.style.maxHeight = `${h <= 300 ? 44 : h < 360 ? 68 : 92}px`;
  // Empty, the class's one line holds: an empty textarea measures two rows.
  el.style.height = "0px";
  // scrollHeight stops at the border, and the height set here does not.
  el.style.height = el.value ? `${el.scrollHeight + el.offsetHeight - el.clientHeight}px` : "";
}

/** What SalemChat hands its controls: its draft, its send, its box. */
export type Kit = {
  draft: string;
  setDraft: (s: string) => void;
  submit: (text: string) => boolean;
  inputRef: { current: HTMLTextAreaElement | null };
  ctx: ChatContext | null;
  busy: boolean;
  ready: boolean;
};

const focusBox = (kit: Kit) => kit.inputRef.current?.focus({ preventScroll: true });

/** × in the box: out of the Tab order (box → send stays as it was); Escape is its keyboard twin. */
export function Clear({ kit }: { kit: Kit }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => {
        kit.setDraft("");
        focusBox(kit);
      }}
      aria-label={CLEAR}
      className="absolute inset-y-0 end-1.5 my-auto grid size-tap place-items-center rounded-full text-ink-500"
    >
      <IconClose className="size-4" />
    </button>
  );
}

/**
 * «يدوّر عن…» in the typing bubble. aria-hidden: the bubble is inside the
 * transcript's live log, which already says «يكتب…»; this line made a screen
 * reader hear one more line before every answer (review, 9 December).
 */
export function Doing({ t }: { t: string }) {
  return t ? <span aria-hidden="true" className="me-2 max-w-[60vw] truncate text-sm">{t}</span> : null;
}

/** «قصدك:» — one button, part of his sentence. */
// Tappable under an older line too: it sends the corrected question afresh,
// which needs no answer of its own on screen.
export function Offer({ kit, offer }: { kit: Kit; offer: [string, string] }) {
  return (
    <button type="button" dir="auto" disabled={kit.busy} onClick={() => kit.submit(offer[1])} className={`mb-1 ${CHIP}`}>
      {offer[0]}
    </button>
  );
}

/**
 * Suggestions while typing, above the box, computed in memory after a quiet
 * 120ms — nothing is fetched, stored or sent per keystroke. While it is up
 * the starters (the other group named «جرّب تسأل:») step aside, by CSS on
 * `data-suggest`.
 */
export function Row({ kit, g }: { kit: Kit; g: Guide }) {
  const { draft, ctx } = kit;
  // Row is drawn whenever this module is in, so it also sizes the box: grown
  // with a draft, back to one line once it is sent or cleared.
  useLayoutEffect(() => fit(kit.inputRef.current), [draft, kit.inputRef]);
  // Escape empties the box (× is out of the Tab order, so this is its keyboard
  // twin), and a soft keyboard's return — an input of its own kind, which no
  // keydown names reliably — sends instead of breaking the line.
  const { setDraft, inputRef } = kit;
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDraft("");
      // An IME's Enter picks a word, not a send: stopped here, before the
      // page's own Enter (React listens at the root) can send half a word.
      if (e.key === "Enter" && e.isComposing) e.stopPropagation();
    };
    const ret = (e: InputEvent) => {
      if (e.inputType !== "insertLineBreak") return;
      e.preventDefault();
      el.form?.requestSubmit();
    };
    el.addEventListener("keydown", esc);
    el.addEventListener("beforeinput", ret);
    return () => {
      el.removeEventListener("keydown", esc);
      el.removeEventListener("beforeinput", ret);
    };
  }, [inputRef, setDraft]);
  const [items, setItems] = useState<Suggestion[]>([]);
  useEffect(() => {
    const t = setTimeout(() => setItems(suggest(draft, ctx, g, kuwaitClock())), 120);
    return () => clearTimeout(t);
  }, [draft, ctx, g]);
  if (!items.length) return null;
  return (
    <div data-suggest="" role="group" aria-label={WAIN_AI_CHAT_COPY.starterLabel} className="flex basis-full gap-2 overflow-x-auto pb-1 [@media(max-height:359px)]:hidden">
      {items.map((x) => (
        <button
          key={x.label}
          type="button"
          dir="auto"
          disabled={kit.busy}
          // The box keeps its focus while the tap lands; a finger then drops
          // the keyboard so the answer is seen, a key keeps it.
          onPointerDown={(e) => e.preventDefault()}
          onClick={(e) => {
            const keyboard = e.currentTarget.matches(":focus-visible");
            if (kit.submit(x.send)) kit.setDraft("");
            if (keyboard) focusBox(kit);
            else kit.inputRef.current?.blur();
          }}
          className={CHIP}
        >
          {x.label}
        </button>
      ))}
    </div>
  );
}

/**
 * The starters for this hour and season (S4), drawn from here: none is in the
 * page's HTML, so nothing is swapped under a finger, and their markup costs
 * the first load nothing. They step aside while the suggestions row (the
 * other «جرّب تسأل:») is up.
 */
function Starters({ kit, list }: { kit: Kit; list: string[] }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} data-starters="" className="pt-1 [html:has([data-suggest])_&]:hidden">
      <p id={id} className="text-sm font-semibold text-ink-700">{WAIN_AI_CHAT_COPY.starterLabel}</p>
      {/* Two to a row, and one where text at 200% leaves a tile no room for its
          words; four on a computer. */}
      <div className="mt-2.5 grid grid-cols-[repeat(auto-fit,minmax(min(100%,8.5rem),1fr))] gap-2">
        {list.map((q) => (
          <button
            key={q}
            type="button"
            disabled={!kit.ready}
            onClick={(e) => {
              // The starters leave with the first message, and a keyboard's
              // focus left with them to <body>. From the keyboard the focus goes
              // to the box; a tap does not, so the keyboard does not come up
              // over the answer.
              const keyboard = e.currentTarget.matches(":focus-visible");
              kit.submit(q);
              if (keyboard) focusBox(kit);
            }}
            className="flex min-h-14 items-center gap-2.5 rounded-2xl border border-line-control bg-white px-2.5 py-2 text-start text-sm font-semibold leading-snug text-ink-900 transition hover:border-ink-900 disabled:opacity-50"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-coral-50">
              <Subject of={q} />
            </span>
            {q}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Everything the page asks of this module, bound to one catalogue, so the
 * page's own code stays a handful of calls (the budget note at the top).
 */
export function help(places: Parameters<typeof guide>[0]) {
  const g = guide(places);
  // Read again at each draw, not once at load: a page left open past the hour
  // kept the morning's starters into the evening (review, 9 December).
  return {
    m: { Row: ({ kit }: { kit: Kit }) => <Row kit={kit} g={g} />, Starters: ({ kit }: { kit: Kit }) => <Starters kit={kit} list={startersFor(g, kuwaitClock())} />, Clear, Offer, Doing },
    g,
    /** Shows «يدوّر عن…» and holds it 0.4s (the owner's choice), not under reduced motion. */
    async beat(intent: FollowUp, set: (s: string) => void) {
      const w = workingLine(intent);
      if (!w || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      set(w);
      await new Promise((r) => setTimeout(r, BEAT_MS));
    },
    chips: (ctx: ChatContext, clock: AnswerClock) => buttonsFor(ctx, g, clock),
    meant: (q: string, ctx: ChatContext | null, clock: AnswerClock) => meant(q, ctx, g, clock),
    /** An agent's show_places: the words in his bubble, and the buttons for the cards (checked on the guide's search only). */
    agent(query: string, ranked: string[], shown: string[], set: (s: string) => void) {
      set(workingLine({ kind: "new", query }));
      return shown.length ? buttonsFor({ query, ranked, seen: shown, shown }, g, kuwaitClock()) : undefined;
    },
  };
}
export type Help = ReturnType<typeof help>;
/** How long «يدوّر عن…» shows before a free answer replaces it (the owner, 9 December). */
const BEAT_MS = 400;
