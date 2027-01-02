"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { PlaceAnswer, PlacesAnswer } from "@/app/salem/ChatAnswer";
import BackButton from "@/components/BackButton";
import ShouqCallButton from "@/components/ShouqCallButton";
import { IconSend, IconSpeaker, IconSpeakerOff } from "@/components/icons";
import type { KeptRows } from "@/components/Told";
import type { Place } from "@/lib/places";
import { WAIN_AI_CHAT_COPY } from "@/lib/salem-copy";
import {
  SALEM_AGENT_ENABLED,
  SALEM_ASK_EVENT,
  WAIN_AI_RECORDING,
  SALEM_NAME,
  agentSay,
  type SalemHandoffFrom,
} from "@/lib/wain-ai";
import { jobFor, jobToTell, pickInJob, readJob, writeJob } from "@/lib/agent-job";
import { jobContext } from "@/lib/agent-job-context";
import { answerParts, placeParts, type SpeechPart } from "@/lib/voice-lines";
import { primeAudio, speak, stop as stopVoice } from "@/lib/voice";
import type { ChatContext, Opener, SocialAct } from "@/lib/salem-followup";
import { startSalemChat, type SalemChatHandle, type SalemFailure, type SalemStatus } from "@/lib/salem-chat";
import { markAgentUnavailable, markSalemLineUnavailable, salemLineAvailable } from "@/lib/agent-health";
import { callListening } from "@/lib/wain-ai-bus";
import { usePlaces } from "@/lib/usePlaces";
import { FACES } from "@/lib/faces";
import { PRICE_LABEL } from "@/lib/place-words";

/** A typed-chat line — سالم's own reply, the visitor's own, a note from this
 * page itself (a tool it could not run), or one of the agent's two tool RESULTS
 * rendered inline: a row of place cards from `show_places`, or one fuller
 * card from `open_place`. Kept apart from `SalemMessage` (which only ever
 * carries "user" | "agent") because none of the other three is something
 * either side of the conversation SAID.
 *
 * Both card lines carry SLUGS only — `salem-tools.ts`'s own pure half never
 * touches the catalogue, so it cannot hand back a trimmed copy of a place's
 * fields. This component already holds `places` (`usePlaces()`, below), so
 * it resolves each slug against the live rows and renders the real
 * `PlaceCard` — the same one /explore and every "أماكن مشابهة" rail use —
 * rather than a second, ad-hoc card shape that would drift from it. */
type ChatLine =
  // `handoff`: the line saying where a handed-over question came from — the
  // scroll keeps it in view with the reply (see the scroll effect). `picked`:
  // the line also names the place picked there. `fresh`: the divider of a new
  // conversation («ابدأ من جديد»), which the scroll reads a reply from.
  // `offers`: «قصدك:» — one corrected message under a near miss (lib/salem-suggest.ts).
  | { role: "user" | "agent" | "system"; text: string; handoff?: true; picked?: true; fresh?: true; offers?: [string, string] }
  | { role: "places"; query: string; slugs: string[]; chips?: string[]; ctx?: ChatContext }
  | { role: "place"; slug: string }
  | { role: "where"; slug: string }
  // The cafés, what is on, or a place's phone, under his words for them.
  // `alone`: they are the whole answer, not rows under a list of places.
  | { role: "told"; rows: KeptRows; alone?: true };

/** Where the conversation is kept while the visitor is on another page.
 * A card in the chat is a link, and coming back with the browser's back
 * button used to land on «هلا! أنا سالم» and nothing else — the answer they
 * had followed was gone. Session storage: this tab, this visit, this device;
 * nothing leaves the page, which is what the notice under the chat says. The
 * job lib/agent-job.ts keeps is a separate key with its own rule: what this
 * chat answered on the device is marked there, and no agent is told it. */
const KEPT = "wain:salem:v1";
type Kept = {
  messages?: ChatLine[];
  ctx?: ChatContext | null;
  /** Where the reading had got to: the line at the top of the transcript,
   *  counted from the last one because only the newest are kept, and how far
   *  its top stood from the transcript's. */
  at?: { back: number; y: number };
};
/** Lines kept, the newest. A long chat is a long JSON string on every turn. */
const KEPT_LINES = 60;
/** His replies read aloud — this device's choice, like صوت وين's. */
const READ_PREF = "wain-salem-read";

/** The place a slug names among a list of live rows, or undefined. Every
 * answer, card and pin on this page resolves a slug this way. It was written
 * out at six sites, and a seventh copy is where the lookup would drift. */
function placeBySlug(list: readonly Place[], slug: string): Place | undefined {
  return list.find((p) => p.slug === slug);
}

/** The visitor's last question if nothing has answered it yet: the last line
 * that is not a note from the page, when it is theirs. */
function owedQuestion(lines: ChatLine[]): string | null {
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (line.role === "system") continue;
    return line.role === "user" ? line.text : null;
  }
  return null;
}

/** What he says to a message that is not about places — see salem-followup's
 *  `social`. `remembers`: there is an answer on screen for «تمام» to point
 *  back at. */
function socialLine(act: SocialAct, opener: Opener | undefined, remembers: boolean): string {
  const C = WAIN_AI_CHAT_COPY;
  const open = opener ? `${C.opener[opener]} ` : "";
  switch (act) {
    case "salam":
    case "greet":
    case "morning":
    case "evening":
      return `${C.opener[act]} ${C.askTail}`;
    case "how":
      return `${open}${C.social.how} ${C.askTail}`;
    case "ok":
      return remembers ? C.social.ok : C.social.okFresh;
    default:
      return `${open}${C.social[act]}`;
  }
}

/**
 * سالم's typed chat — his own agent (`SALEM_AGENT_ID`), his name and his
 * portrait. The socket opens with `text_only` and no voice override: his
 * agent speaks in its own voice, and a typed session renders no audio anyway.
 * Until 14 October this page shared شوق's agent and sent his voice on it, which
 * is the mix the owner ended. Nothing here may fall back to her agent.
 *
 * `show_places`/`open_place` are wired now, on request — see
 * `lib/salem-tools.ts` for why they could not simply be `WainAiCall.tsx`'s
 * own versions (those navigate the page; this page IS the page, and a
 * navigation would end the conversation) and for the pure half of the
 * logic. `usePlaces()` is the one narrow exception to "the catalogue must
 * not reach a client bundle" this file makes, same as `WainAiCall.tsx`
 * already does — safe because this component is its own route's chunk, not
 * the shared bundle every page pays for.
 *
 * `ShareHangout` rides along with both tool results — «integrate hangout»,
 * on request: a شوق CALL reaches it on the page each of its tools opens, and
 * neither tool result on THIS page ever leaves it. It is behind the answer's
 * «رسّلها للربع» (ChatAnswer.tsx), the same component the place pages have, so
 * the time rules, the summer rule and the message format stay in one file.
 */

/**
 * The free build — no agent id for سالم (`NEXT_PUBLIC_ELEVENLABS_SALEM_AGENT_ID`
 * unset or «none», see wain-ai.ts): no agent, no socket, nothing sent anywhere. Each message is answered from وين's own
 * search inside the page, with the same cards and hangout panel `show_places`
 * draws for the agent, and a sentence from `answerParts` — the words the
 * free CALL already speaks on /search, so the two free paths say the same
 * thing about the same place. It used to be «المحادثة مو متاحة الحين» under
 * a notice that the chat was being saved: a dead end that also claimed
 * something untrue.
 */
const FREE = !SALEM_AGENT_ENABLED;

/**
 * An agent build answers this way too when the agent cannot: a refusal for
 * credits (lib/agent-health.ts) used to leave «سالم مو متاح» over a page whose
 * search engine was already loaded. So «free» is state, not only the build:
 * it starts as the build says, and turns on at a refusal, or at mount when
 * this device met one in the last quarter hour.
 */

/** How long a free answer may take before the chat says it got none. */
const FREE_REPLY_MS = 10_000;
/** How long the chat waits for his greeting before it gives up and says so.
 * Until 14 October a greeting that never came kept the dots up and the send
 * held for ever; the app's own reply wait is the same 45 seconds. */
const GREETING_WAIT_MS = 45_000;
/** A scroll the transcript makes itself holds the follow this long: the
 * upward move it makes while it runs is not the visitor reading back. */
const FOLLOW_HOLD_MS = 1_500;

/** Scrolls the transcript on the page's own account (see FOLLOW_HOLD_MS). */
function scrollOwn(el: HTMLElement, top: number, behavior: ScrollBehavior, hold: { current: number }) {
  hold.current = performance.now() + FOLLOW_HOLD_MS;
  el.scrollTo({ top, behavior });
}

/** «ماتشا بالسالمية» without the «بالسالمية», for the part of town asked next. */
const sansArea = (q: string, area?: string) => (area && q.replace(new RegExp(`\\s*\\S*${area}`), "").trim()) || q;

/** The facts that can be pressed: a number, an account, a site. */
const PRESSED = new Set(["phone", "instagram", "website", "booking"]);

/** The lines that are cards, not his sentences: a reply's middle. */
const isCardLine = (m: ChatLine) => m.role === "places" || m.role === "place" || m.role === "where" || m.role === "told";

/**
 * The direction a line is laid out in, for the bubbles and the box: left to
 * right only when it has a letter and none of them is Arabic («ok thx!»,
 * «ba7ar», a link), right to left otherwise — empty, spaces, an emoji, digits.
 * Not dir="auto" (UX survey M11, 26 November): auto takes the first strong
 * letter, so «KFC وين أقرب واحد؟» became a line laid out left to right, read
 * «وين أقرب واحد؟ KFC», and the empty box, with no letter at all, was ltr with
 * its placeholder against the send button (2 December's scan, C3).
 * Script_Extensions, so a lone «؟» or «،» counts as Arabic.
 */
const ARABIC = /\p{Script_Extensions=Arabic}/u;
const LETTER = /\p{L}/u;
function textDir(text: string): "ltr" | "rtl" {
  return LETTER.test(text) && !ARABIC.test(text) ? "ltr" : "rtl";
}

/** From 768px every row keeps to one centred 42rem column: the chat ran the
 *  whole window, his replies at one edge and the visitor's at the other, over a
 *  1200px box (7 October). `cqw` is the frame's own width, so that a row deep in
 *  the transcript can reach back over the same padding (ChatAnswer's BLEED). */
const COLUMN = "md:px-[calc(50cqw-21rem)]";
/** The tab bar's room comes back a beat late, as the bar itself does
 *  (globals.css). With the keyboard up the bar is away; the tap that leaves the box
 *  is the tap on what the visitor saw, and the 68px that came back between the
 *  finger going down and up moved it from under the finger: after a typed question
 *  the first press of «رسّلها للربع», or of a chip, did nothing (23 December). */
const LATE = "pointer-coarse:duration-0 pointer-coarse:delay-150 [html:has(:is(input,textarea):focus)_&]:transition-none";
/** How the page moves the transcript: smoothly, unless the visitor asked for less. */
const motion = (): ScrollBehavior =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";

/** What the agent is told when the search engine could not load for a tool
 *  call: a sentence it can say, not the error (review, salem-chat-2). */
const CHAT_TOOL_FAILED = "ما قدرت أجيب الأماكن الحين — قول للزائر يعيد السؤال بعد شوي.";

export default function SalemChat() {
  const [free, setFree] = useState(FREE);
  const freeRef = useRef(FREE);
  const [status, setStatus] = useState<SalemStatus>(FREE ? "connected" : "connecting");
  const [messages, setMessages] = useState<ChatLine[]>(() =>
    FREE ? [{ role: "agent", text: WAIN_AI_CHAT_COPY.freeGreeting }] : []
  );
  const [draft, setDraft] = useState("");
  // Why the session failed, for the banner — see SalemFailure.
  const [failure, setFailure] = useState<SalemFailure | null>(null);
  // A message is out and the reply has not come: the typing bubble, and the
  // send button held back so a second question does not cross the first.
  const [pending, setPending] = useState(false);
  // True from a session opening until his first line lands: he speaks first,
  // and until then the transcript is empty.
  const [awaitingGreeting, setAwaitingGreeting] = useState(false);
  // A reply is taking long (see WAIN_AI_CHAT_COPY.slow).
  const [slow, setSlow] = useState(false);
  // The transcript as it stands, for answerHere: it runs inside the socket's
  // callback, which holds the mount render's `messages`.
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  // A question that went down a socket the server then refused for credits —
  // answered from our own search once the page has switched (see answerHere).
  const owedRef = useRef<string | null>(null);
  const handleRef = useRef<SalemChatHandle | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  // Whether the visitor is reading the bottom of the transcript. Forcing the
  // list down on every new line took the place away from anyone scrolled up to
  // re-read an earlier answer.
  const stickRef = useRef(true);
  // Only the visitor moves `stickRef` away from the end: a scroll the page made
  // holds it until `followUntilRef`, and the transcript growing under a
  // following visitor is not a scroll at all (see onScroll).
  const followUntilRef = useRef(0);
  const lastTopRef = useRef(0);
  // What the transcript is held to: its foot («bottom», the visitor's own
  // message and the dots); a whole turn that fits above the box («turn», its
  // foot too) or a share panel just opened («panel»), both until the visitor
  // touches the transcript; or a reply's start.
  const anchorRef = useRef<"bottom" | "turn" | "panel" | "start">("bottom");
  const panelRef = useRef<HTMLElement | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // A restart started from the keyboard hands the keyboard back to the box once
  // the new line is open (its button is gone by then, and the box is disabled
  // while it was pressed).
  const restartByKeyboardRef = useRef(false);
  const focusBox = () => inputRef.current?.focus({ preventScroll: true });
  const { places } = usePlaces();
  // The memory: what the last answer was, and which of its places the visitor
  // last pointed at (a pin or a card), for «وين بالضبط؟».
  const ctxRef = useRef<ChatContext | null>(null);
  const activeRef = useRef<string | null>(null);
  /** The question his last answer gave cafés for, and the part of town it was
   *  for: «بالسالمية» after it is theirs. */
  const toldAskRef = useRef<{ q: string; area?: string } | null>(null);
  /** What draws the cafés and what is on. It comes with the engine. */
  const [rowsModule, setRowsModule] = useState<typeof import("@/components/Told") | null>(null);
  const [readAloud, setReadAloud] = useState(false);
  const readAloudRef = useRef(false);
  readAloudRef.current = readAloud;
  const primedRef = useRef(false);

  // Same shape as WainAiCall.tsx's own `loadIndex`, for the same reason: the
  // search engine belongs to a conversation that may never happen, so it is
  // a runtime import() started on approach (here: as soon as a session opens,
  // since unlike the call there is no separate "ringing" moment to hide it
  // behind) rather than a static one paid by every visit to this page.
  // answer-order.ts comes with it: it is the ordering /search uses, so the
  // same question names the same place here and there — and it sits on the
  // search module, so it belongs to the same lazy load.
  const loadIndex = useMemo(() => {
    let pending: Promise<{
      mod: typeof import("@/lib/search");
      order: typeof import("@/lib/answer-order");
      follow: typeof import("@/lib/salem-followup");
      tools: typeof import("@/lib/salem-tools");
      told: typeof import("@/components/Told");
      index: import("@/lib/search").SearchIndex;
      areas: Map<string, string>;
    }> | null = null;
    // salem-followup rides with the search because it folds words with the
    // search's own `normalise` — up front it would carry the engine with it.
    return () =>
      (pending ??= Promise.all([
        import("@/lib/search"),
        import("@/lib/answer-order"),
        import("@/lib/salem-followup"),
        // The sentences a tool result is said in are only needed once the
        // engine has an answer, so they ride with it and not with the page.
        import("@/lib/salem-tools"),
        // The cafés, what is on and the facts, with their rows (lib/told.ts).
        import("@/components/Told"),
      ]).then(
        ([mod, order, follow, tools, told]) => ({
          mod,
          order,
          follow,
          tools,
          told,
          index: mod.buildIndex(places),
          areas: follow.areaIndex(places),
        }),
        (err) => {
          // Forget a failure: a remembered rejection failed every message
          // after the first, for the rest of the visit.
          pending = null;
          throw err;
        }
      ));
  }, [places]);

  // سالم's typing help, on demand only: the module is fetched on the first focus
  // of the box or when the starters are due, and the chat works without it until
  // it is here (lib/salem-suggest.ts).
  const [sug, setSug] = useState<import("@/lib/salem-suggest-ui").Help | null>(null);
  const sugRef = useRef(sug);
  sugRef.current = sug;
  const [doing, setDoing] = useState("");
  const queuedRef = useRef("");
  const loadSuggest = useMemo(() => {
    let p: Promise<void> | null = null;
    return () =>
      (p ??= import("@/lib/salem-suggest-ui").then(
        (m) => setSug(m.help(places)),
        () => {
          // Forgotten, so the next focus tries again.
          p = null;
        }
      ));
  }, [places]);

  // An answer that carries a «قصدك:» button needs the module that draws it. If
  // its first load failed, it is asked for again here, so the button is not
  // lost for the rest of the chat (review, salem-chat-5).
  useEffect(() => {
    if (!sug && messages.some((m) => m.role === "agent" && !!m.offers)) void loadSuggest();
  }, [messages, sug, loadSuggest]);

  // The socket opens once, at mount, so its tool handlers outlive the first
  // render — and that render's `places` is the build-time snapshot, replaced
  // by the server's rows a moment later. They read these instead, or a place
  // renamed or unpublished in the admin is answered the old way (the call's
  // tools had the same fix, WainAiCall.tsx).
  const placesRef = useRef(places);
  const loadIndexRef = useRef(loadIndex);
  useEffect(() => {
    placesRef.current = places;
    loadIndexRef.current = loadIndex;
  }, [places, loadIndex]);

  // The box is live in the server HTML, before the page's script has run, and
  // a tap or an Enter then did nothing — or submitted the form the old way and
  // reloaded the page with the question gone. It waits for this instead.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  // The conversation, back where it was after a visit to a place page (see
  // KEPT). Only while he answers from our own search: an agent conversation
  // lives on its socket, and a transcript restored without the session behind
  // it would be a chat that cannot answer. Restored after mount — the HTML is
  // one file for everybody.
  //
  // And into a NEW log, not the one on the page: added to the live log that
  // was already there, the whole old conversation was read out again on every
  // return (about twenty additions, a thousand characters; 2 December's scan,
  // C18). `logKey` makes React create the log afresh in the same commit as the
  // restored lines, so they are its first content. That a live region does not
  // read out what it is created with is assumed, as the suites' recorder
  // models it in Chromium; no screen reader was run. The lines after them are
  // read. Reading storage while rendering instead would differ from the HTML
  // as sent: the hydration error (React's 418) this page has met.
  const restoredRef = useRef(false);
  const [logKey, setLogKey] = useState(0);
  // What was put back, and where it had been read to (see Kept).
  const returnRef = useRef<{ lines: ChatLine[]; at: NonNullable<Kept["at"]> | null } | null>(null);
  function restoreKept(): boolean {
    try {
      const raw = sessionStorage.getItem(KEPT);
      const kept = raw ? (JSON.parse(raw) as Kept) : null;
      if (!kept?.messages?.length) return false;
      setMessages(kept.messages);
      setLogKey((k) => k + 1);
      lastTopRef.current = 0;
      ctxRef.current = kept.ctx ?? null;
      returnRef.current = { lines: kept.messages, at: kept.at ?? null };
      return true;
    } catch {
      return false; /* private mode, or a shape from an older build — start fresh */
    }
  }
  // Before the browser paints: after it, the way back from a place showed his
  // greeting and the starters for a frame, and then the conversation.
  useLayoutEffect(() => {
    try {
      setReadAloud(localStorage.getItem(READ_PREF) === "1");
    } catch {
      /* private mode — off */
    }
    if (FREE) {
      restoreKept();
      restoredRef.current = true;
    } else if (!salemLineAvailable()) {
      // The HTML of an agent build says «connecting»; a device that met a
      // refusal in the last quarter hour is answered here instead, at once.
      answerHere(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, at mount; restoreKept and answerHere touch only setters and refs
  }, []);
  useEffect(() => {
    // Nothing said, nothing to keep: his greeting alone, written on the render
    // the kept conversation is still being put back in, went over it.
    if (!freeRef.current || !restoredRef.current || !messages.some((m) => m.role === "user")) return;
    try {
      sessionStorage.setItem(KEPT, JSON.stringify({ messages: messages.slice(-KEPT_LINES), ctx: ctxRef.current } satisfies Kept));
    } catch {
      /* full or private — the chat still works, it just will not survive a back */
    }
  }, [messages]);

  // Where the reading had got to, noted as the page is left. «شوف الكل» and
  // «كبّر الخريطة» leave from the middle of an answer (23 December), and the way
  // back stood at the start of the last reply, whichever answer they left from.
  //
  // A layout effect's cleanup: an ordinary effect's runs once the transcript is
  // out of the page, where every line is at 0. `pagehide` is the reload and the
  // address bar.
  useLayoutEffect(() => {
    const note = () => {
      const log = listRef.current;
      const content = contentRef.current;
      if (!freeRef.current || !log || !content) return;
      try {
        const raw = sessionStorage.getItem(KEPT);
        if (!raw) return;
        const top = log.getBoundingClientRect().top;
        for (const el of content.children as HTMLCollectionOf<HTMLElement>) {
          const i = el.dataset.line ?? el.dataset.block;
          const box = el.getBoundingClientRect();
          if (i === undefined || box.bottom <= top) continue;
          const at = { back: messagesRef.current.length - Number(i), y: Math.round(box.top - top) };
          sessionStorage.setItem(KEPT, JSON.stringify({ ...(JSON.parse(raw) as Kept), at }));
          return;
        }
      } catch {
        /* the conversation comes back at its last reply */
      }
    };
    window.addEventListener("pagehide", note);
    return () => {
      window.removeEventListener("pagehide", note);
      note();
    };
  }, []);

  // And put back there, in the same frame the lines are. Not before: on the first
  // run the log is still the page's own (0), the line is not in it, and the place
  // was given up there.
  useLayoutEffect(() => {
    const back = returnRef.current;
    const log = listRef.current;
    if (logKey === 0 || !back?.at || !log) return;
    const i = back.lines.length - back.at.back;
    const el = contentRef.current?.querySelector(`:scope > :is([data-line="${i}"], [data-block="${i}"])`);
    if (!el) {
      back.at = null;
      return;
    }
    log.scrollTop += el.getBoundingClientRect().top - log.getBoundingClientRect().top - back.at.y;
    lastTopRef.current = log.scrollTop;
    anchorRef.current = "start";
    stickRef.current = log.scrollHeight - log.scrollTop - log.clientHeight < 120;
  }, [logKey]);

  // A question handed over from somewhere else — «كمّل مع سالم» on /search,
  // «اسأل سالم» on an invitation. Asked once, as the visitor's own message,
  // and taken off the address bar so a reload does not ask it again.
  // `own`: the question came from his own call on this page (SALEM_ASK_EVENT),
  // not from a link — a follow-up to what this chat showed (see the effect below).
  const handoffRef = useRef<{ q: string; from: SalemHandoffFrom | null; own?: true } | null>(null);
  // The place the visitor had picked with the agent before, for the first
  // answer here to point at (see showList).
  const carriedPickRef = useRef<string | null>(null);
  // A question handed to the chat that is already open (SALEM_ASK_EVENT) has
  // no mount to be read at; this makes the effect below look again.
  const [askTick, setAskTick] = useState(0);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get("q")?.trim();
    if (!q) return;
    const from = params.get("from");
    // `own=1`: his free call's question, heard on this device (see salemHandoff).
    const own = params.get("own") === "1";
    handoffRef.current = {
      q: q.slice(0, 120),
      from: from === "call" || from === "shouq" || from === "call-center" ? from : null,
      ...(own ? { own: true as const } : {}),
    };
    params.delete("own");
    params.delete("q");
    params.delete("from");
    const rest = params.toString();
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`
    );
  }, []);
  useEffect(() => {
    const ask = (event: Event) => {
      const q = String((event as CustomEvent<{ q?: string }>).detail?.q ?? "").trim();
      if (!q) return;
      handoffRef.current = { q: q.slice(0, 120), from: null, own: true };
      setAskTick((n) => n + 1);
    };
    window.addEventListener(SALEM_ASK_EVENT, ask);
    return () => window.removeEventListener(SALEM_ASK_EVENT, ask);
  }, []);

  // Sized to the screen that is actually visible. `h-dvh` alone ignored the
  // keyboard on iPhones (the browser panned the page and the header slid
  // off), and inside a `min-h-screen` body the page scrolled under the chat by
  // the height of the toolbar. The frame is fixed to the visual viewport now,
  // and the page behind it does not scroll.
  const frameRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    const vv = window.visualViewport;
    const fit = () => {
      const el = frameRef.current;
      if (!el || !vv) return;
      el.style.setProperty("--vvh", `${vv.height}px`);
      el.style.setProperty("--vvt", `${vv.offsetTop}px`);
      // An iPhone's keyboard lies over the page without shrinking it: over the
      // home indicator, and over the tab bar, which is back as soon as the box is
      // left. Room kept for either is a gap above the keys until they are gone.
      const covered = root.clientHeight - vv.height > 120;
      for (const room of ["--foot", "--tabbar"])
        if (covered) el.style.setProperty(room, "0px");
        else el.style.removeProperty(room);
    };
    fit();
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    return () => {
      root.style.overflow = before;
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
    };
  }, []);

  useEffect(() => {
    let live = true;
    void loadIndex().then(
      ({ told }) => live && setRowsModule(() => told),
      () => {
        // The tool call (or the free answer) retries on its own.
      }
    );
    return () => {
      live = false;
    };
  }, [loadIndex]);

  /**
   * The free build's reply: our own search, our own words, no wire — read
   * against the last answer first (lib/salem-followup.ts), so «أرخص», «غيره»
   * and «وين بالضبط؟» answer what he just said instead of starting again, and
   * «هلا», «شكراً» or «مين أنت؟» are answered as what they are rather than
   * searched for.
   *
   * `asked` is the answer a chip was offered under: a chip acts on THAT
   * answer, whatever the memory says now. They used to read the memory, and a
   * «شكراً» that found nothing had wiped it, so «وين بالضبط؟» under four cafés
   * searched the words and answered with the Grand Mosque (8 October).
   */
  async function answerLocally(q: string, asked?: ChatContext) {
    setPending(true);
    try {
      // Bounded: a search chunk stuck on a weak connection kept the dots up and
      // the box locked for ever. Ten seconds, then say so; the next message
      // tries again.
      const { mod, order, follow, tools, told, index, areas } = await Promise.race([
        loadIndex(),
        new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error("timeout")), FREE_REPLY_MS)),
      ]);
      const clock = order.kuwaitClock();
      const ctx = asked ?? ctxRef.current;
      const bySlug = (slug: string) => placeBySlug(places, slug);
      const screen = follow.screenOf(ctx, bySlug);
      const intent = follow.readFollowUp(q, ctx, activeRef.current, areas, screen);
      await sug?.beat(intent, setDoing);
      const lines: ChatLine[] = [];
      let parts: SpeechPart[] = [];
      const opener = "opener" in intent && intent.opener ? `${WAIN_AI_CHAT_COPY.opener[intent.opener]} ` : "";
      // A line of his own that is not an answer: said, and nothing remembered.
      const say = (text: string) => {
        lines.push({ role: "agent", text });
        parts = [{ text }];
      };

      // Cards for a list of slugs, the answer's own sentence, and the memory
      // and the chips that go with them.
      const showList = (
        query: string,
        slugs: string[],
        ranked: string[],
        seen: string[],
        spoken: SpeechPart[],
        wide?: string[]
      ) => {
        const next = follow.contextOf(query, ranked, seen, slugs, wide);
        const shown = slugs.flatMap((s) => bySlug(s) ?? []);
        lines.push({ role: "places", query, slugs, chips: sug ? sug.chips(next, clock) : follow.followUpChips(next, shown, clock), ctx: next });
        ctxRef.current = next;
        // The place picked with the agent before, when this answer has it: «وينه؟»
        // and «كم سعره؟» then mean the one the visitor had already chosen.
        const carried = carriedPickRef.current;
        carriedPickRef.current = null;
        activeRef.current = carried && ranked.includes(carried) ? carried : null;
        parts = spoken;
        // Marked local: this answer was made on the device from our own search,
        // and nothing typed to it went to an agent, so no call is told the job
        // (lib/agent-job.ts, jobToTell). The notice under the box says so.
        writeJob("salem-chat", { asked: query, shown: slugs, ranked, picked: activeRef.current, local: true });
      };
      // His sentence for an answer, with the greeting it was asked with.
      const answerLine = (spoken: SpeechPart[], intro = "") => {
        lines.push({ role: "agent", text: `${opener}${intro}${spoken.map((p) => p.text).join(" ")}` });
      };
      // A narrowing that kept the first place says the same sentence: said so
      // first, the way «غيره» leads with moreIntro — «أرخصها» when it asked for
      // the cheap end (the order's own reading). Only when it changed something:
      // «قهوة» then «للعيال» or «هادي», and «بحر» then «برا», gave back the
      // same places in the same order, and «ضيّقتها لك» said a narrowing had
      // happened that had not (15 October). Those repeat the answer as it is.
      const sameTopLead = (prev: ChatContext, slugs: string[], kept: string[], added: string) =>
        follow.sameTopLead(prev, slugs, kept, added, WAIN_AI_CHAT_COPY);
      const search = (query: string) => {
        const { hits, wants, special } = order.answerOrder(query, mod.search(query, index, { limit: 40 }), index, places, clock);
        const ranked = hits.filter((h) => h.doc.kind === "place").map((h) => h.doc.id.replace(/^place:/, ""));
        // What was asked is not «where»: a fact, the cafés, what is on.
        const said = told.tell(wants, places, { asked: query, elsewhere: special?.kind === "elsewhere" });
        return { hits, ranked: ranked.filter((s) => bySlug(s)), wants, said };
      };
      /** An answer that is not a list of places: his words, and the rows it came
       *  with. The memory is cleared, since «غيره» after ten cafés is not the
       *  list before them; words alone («أي مكان تقصد؟») leave it. */
      const showRows = (q: string, said: NonNullable<ReturnType<typeof told.tell>>, area?: string) => {
        parts = said.parts;
        const rows = told.keepRows(said);
        answerLine(rows ? parts.filter((p) => !p.row) : parts);
        if (!rows) return;
        lines.push({ role: "told", rows, alone: true });
        ctxRef.current = null;
        activeRef.current = null;
        toldAskRef.current = { q: sansArea(q, area), area };
      };

      const C = WAIN_AI_CHAT_COPY;
      if (intent.kind === "social") {
        say(socialLine(intent.act, intent.opener, !!ctx && ctx.shown.length > 0));
      } else if (intent.kind === "ask") {
        say(`${opener}${intent.what === "area" ? C.askArea : C.askSubject}`);
      } else if (intent.kind === "count") {
        // The answer on screen, or the whole guide when there is none. Said,
        // and nothing remembered changes.
        // Worded in the follow-up module (countLine), for the budget.
        say(opener + follow.countLine(ctx, !!intent.all, places.filter((p) => !p.closed).length, C));
      } else if (ctx && intent.kind === "beyond") {
        say(opener + follow.beyondLine(ctx, intent.at, C));
      } else if (ctx && intent.kind === "reject") {
        // A «no» to the answer: it stays, and he asks what instead.
        say(`${opener}${C.reject(ctx.shown.length === 1, follow.nextPlaces(ctx).length > 0)}`);
      } else if (ctx && intent.kind === "more") {
        const slugs = follow.nextPlaces(ctx);
        if (slugs.length === 0) {
          say(`${opener}${WAIN_AI_CHAT_COPY.moreNone}`);
        } else {
          const top = bySlug(slugs[0])!;
          const spoken = placeParts(top, clock.month, clock.hour);
          answerLine(spoken, `${WAIN_AI_CHAT_COPY.moreIntro} `);
          showList(ctx.query, slugs, ctx.ranked, [...ctx.seen, ...slugs], spoken, ctx.wide);
        }
      } else if (intent.kind === "pick" || intent.kind === "where") {
        const place = bySlug(intent.slug)!;
        activeRef.current = place.slug;
        pickInJob("salem-chat", place.slug, place.nameAr, undefined, undefined, freeRef.current);
        if (intent.kind === "pick") {
          // «كم سعره؟» — the guide holds a band, not a price, and says so
          // instead of the place's try-line (14 October).
          // But «كم دخوله؟», where the way in has a price, is told it, and so is
          // «متى يفتح؟» and «شنو رقمه؟» (told.ts, 23 December).
          const fact = intent.what && told.tell({ kind: "fact", slug: place.slug, what: intent.what }, places);
          parts =
            fact && !(intent.price && !fact.fact?.facts?.entryAr)
              ? fact.parts
              : intent.price
                ? [{ text: C.priceNote(place.nameAr, PRICE_LABEL[place.priceLevel] ?? "") }]
                : (follow.factParts(intent, place) ?? placeParts(place, clock.month, clock.hour));
          answerLine(parts);
          lines.push({ role: "place", slug: place.slug });
          const rows = fact && PRESSED.has(intent.what!) ? told.keepRows(fact, place.nameAr) : null;
          if (rows) lines.push({ role: "told", rows });
        } else {
          parts = [{ text: follow.whereLine(place) }];
          lines.push(
            { role: "agent", text: `${opener}${parts[0].text} ${WAIN_AI_CHAT_COPY.where}` },
            { role: "where", slug: place.slug }
          );
        }
      } else if (ctx && intent.kind === "refine" && intent.area) {
        // The last answer, in that area — its own places, in its own order.
        // From the list before any area cut (follow.inArea).
        const area = intent.area;
        const { pool, there } = follow.inArea(ctx, area, bySlug);
        const said = there.length === 0 && search(intent.query).said;
        if (said && said.cafes && said.parts.length) {
          // «قهوة», then «بالجهراء»: the guide has none there, and there are cafés.
          showRows(intent.query, said);
        } else if (there.length === 0) {
          say(`${opener}${WAIN_AI_CHAT_COPY.areaNone(area)}`);
        } else {
          const slugs = there.slice(0, 8);
          const spoken = answerParts([], slugs.flatMap((s) => bySlug(s) ?? []), clock);
          answerLine(spoken, sameTopLead(ctx, slugs, there, intent.added));
          showList(intent.query, slugs, there, slugs, spoken, pool);
        }
      } else if (ctx && intent.kind === "refine") {
        // Narrowed, and kept to what the last answer found: «قهوة» then «أرخص»
        // is cheaper coffee, not everything cheap.
        const { hits, ranked, said } = search(intent.query);
        const within = follow.withinAnswer(ranked, ctx);
        if (within.length === 0 && said?.cafes && said.parts.length) {
          // «قهوة», then «ماتشا»: none of the guide's places, and cafés that have it.
          showRows(intent.query, said);
        } else if (within.length === 0) {
          // Nothing fits both — say so, and leave the last answer where it is
          // rather than replacing it with the dead end.
          say(`${opener}${WAIN_AI_CHAT_COPY.refineNone}`);
        } else {
          // What fits the narrowing goes first, and the lead is said only for a
          // first place that fits it (follow.fitHits).
          const fit = follow.fitHits(hits, within, intent, bySlug, (h) => tools.formatShowPlaces(intent.query, h, places).slugs);
          const { slugs, inside } = fit;
          const spoken = answerParts(inside, slugs.flatMap((slug) => bySlug(slug) ?? []), clock);
          answerLine(spoken, fit.fits ? sameTopLead(ctx, slugs, within, intent.added) : "");
          showList(intent.query, slugs, within, slugs, spoken, ctx.wide);
        }
      } else {
        const typed = intent.kind === "new" || intent.kind === "refine" ? intent.query : q;
        // «قهوة مختصة», then «بالسالمية»: the cafés of that part of town.
        // …or after coffee places of the guide's: «بالجهراء» has none of them.
        const was = !toldAskRef.current && ctx ? search(ctx.query).wants : undefined;
        const last = toldAskRef.current ?? (was?.kind === "cafes" ? { q: sansArea(ctx!.query, was.area), area: was.area } : null);
        const joined = last && /^\s*(?:(?:في|وفي)\s+)?\S+\s*$/u.test(typed) ? search(`${last.q} ${typed}`) : null;
        const area = joined?.wants?.kind === "cafes" && joined.said?.parts.length ? joined.wants.area : undefined;
        const moved = !!last && !!area && area !== last.area;
        const query = moved ? `${last.q} ${typed}` : typed;
        const { hits, ranked, wants, said } = moved ? joined! : search(typed);
        toldAskRef.current = null;
        if (said?.fact) {
          // One place's hours or its number: his words for it, that place as one
          // card, and what can be pressed. «وينه؟» and «كم دخوله؟» next are its.
          const { slug } = said.fact;
          const place = bySlug(slug)!;
          parts = said.parts;
          answerLine(parts);
          lines.push({ role: "place", slug });
          ctxRef.current = follow.contextOf(query, [slug, ...ranked.filter((s) => s !== slug)], [slug], [slug]);
          activeRef.current = slug;
          writeJob("salem-chat", { asked: query, shown: [slug], ranked: [slug], picked: slug, local: true });
          const rows = PRESSED.has(said.fact.what) ? told.keepRows(said, place.nameAr) : null;
          if (rows) lines.push({ role: "told", rows });
        } else if (said?.parts.length) {
          showRows(moved ? last.q : query, said, wants?.kind === "cafes" ? wants.area : undefined);
        } else if (ranked.length === 0) {
          // A part of Kuwait with nothing in it says so by name; anything else
          // is a word that matched nothing. The answer on screen stays — a
          // miss used to wipe the memory, so the «غيره» typed next asked «عن
          // شنو؟» while the chip under that answer still worked (14 October).
          const where = follow.elsewhereNamed(query, index);
          const kept = !!ctx && ctx.shown.length > 0;
          const mt = !where && sug ? sug.meant(q, ctx, clock) : null;
          if (mt) lines.push({ role: "agent", text: opener + mt.line, offers: [mt.word, mt.fixed] });
          else say(`${opener}${where ? C.elsewhere(where) : kept ? C.freeEmptyKept : C.freeEmpty}`);
        } else {
          const { slugs } = tools.formatShowPlaces(query, hits, places);
          const found = slugs.flatMap((slug) => bySlug(slug) ?? []);
          const spoken = answerParts(hits, found, clock);
          answerLine(spoken);
          showList(query, slugs, ranked, slugs, spoken);
          // «قهوة بالسالمية» is the guide's own places, and the cafés there are
          // under them. «قهوة» alone stays one short answer: /search has the list.
          const rows = said && wants?.kind === "cafes" && wants.area ? told.keepRows(said) : null;
          if (rows) lines.push({ role: "told", rows });
        }
      }
      setRowsModule(() => told);
      setMessages((prev) => [...prev, ...lines]);
      if (readAloudRef.current && parts.length && !goneRef.current) speak(parts, { persona: "salem" });
    } catch {
      setMessages((prev) => [...prev, { role: "system", text: WAIN_AI_CHAT_COPY.noReply }]);
    } finally {
      setPending(false);
      const next = queuedRef.current;
      queuedRef.current = "";
      if (next) void answerLocally(next);
    }
  }

  /**
   * From here on he answers from our own search, as the free build does. Said
   * once in the transcript — the notice under the box changes with it, since
   * nothing typed leaves the device any more. `refused` is the refusal itself;
   * otherwise this device met one earlier and the agent is not tried at all.
   *
   * Two things a refusal used to lose (review of 7 October, both reproduced):
   * the question the visitor had just sent, left unanswered under a line
   * promising an answer; and the conversation kept from earlier in this tab,
   * which the next save wrote over — a visitor back after the 15 minutes met
   * the agent again, was refused again, and lost the chat.
   */
  function answerHere(refused: boolean) {
    freeRef.current = true;
    handleRef.current?.close();
    handleRef.current = null;
    setFree(true);
    setFailure(null);
    setPending(false);
    setAwaitingGreeting(false);
    setStatus("connected");
    const before = messagesRef.current;
    // Nothing asked yet on this page: the kept conversation comes back, as it
    // does at mount, instead of a fresh greeting saved over it.
    const restored = !before.some((m) => m.role === "user") && restoreKept();
    restoredRef.current = true;
    if (restored) return;
    owedRef.current = refused ? owedQuestion(before) : null;
    setMessages((prev) => [
      ...prev,
      { role: "system", text: WAIN_AI_CHAT_COPY.agentFallback },
      ...(prev.some((m) => m.role === "agent") ? [] : [{ role: "agent" as const, text: WAIN_AI_CHAT_COPY.freeGreeting }]),
    ]);
  }

  // The owed question, answered once the page has switched — from an effect,
  // because answerHere runs in the socket's callback, which holds the mount
  // render's `places` and `loadIndex`. Its bubble is already on screen.
  useEffect(() => {
    const q = owedRef.current;
    if (!q || !free || status !== "connected" || pending) return;
    owedRef.current = null;
    // The question was asked of his agent, so the job it wrote is not local.
    // The answer made here is local, and a call opened later must not be told
    // a question its agent never received (round three, handover #1-B).
    const job = jobFor("salem-chat");
    if (job && job.asked.slice(0, 120) === q) writeJob(job.by, { ...job, local: true }, undefined, job.at);
    void answerLocally(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- answerLocally is this render's; the ref is the trigger
  }, [free, status, pending]);

  /**
   * Opens a session and points `handleRef` at it. Called once on mount, and
   * again by the "ابدأ من جديد" button once `status` has settled to
   * "error" or "disconnected" — before this, retrying meant a page reload,
   * because nothing ever called `startSalemChat` a second time.
   */
  function connect() {
    handleRef.current?.close();
    setFailure(null);
    setPending(false);
    setAwaitingGreeting(true);
    // A second session's greeting would otherwise land directly under the
    // first one's last line, as if it were the next thing said.
    setMessages((prev) =>
      prev.length > 0 ? [...prev, { role: "system", text: WAIN_AI_CHAT_COPY.newConversation, fresh: true }] : prev
    );
    const handle = startSalemChat({
      onStatus: (s, f) => {
        // The phone put the page away while the line was opening (iOS does it
        // within seconds of an app switch): not the agent's answer, so not a
        // reason to switch the line off — try again once the page is back.
        if (s === "error" && f === "interrupted") {
          const again = () => {
            if (document.visibilityState === "hidden") return;
            document.removeEventListener("visibilitychange", again);
            // Not after the page has gone, or a newer line has replaced this one.
            if (handleRef.current === handle) connect();
          };
          document.addEventListener("visibilitychange", again);
          again();
          return;
        }
        // A refusal for credits: he answers from our own search instead, and
        // this device skips the agents for a while (lib/agent-health.ts). And
        // a line that never opened — refused at the door, or no answer from
        // the server in time — is the same for a visitor: there is no agent to
        // talk to, and there is a search engine on this page. It used to be
        // «ما قدرنا نوصله — جرّب مرة ثانية» over a locked box, and the retry
        // met the same wall (8 October). A line that dropped mid-chat still
        // offers to start again: the agent was there a moment ago. Only the
        // credits case is the account; any other failure is his line alone,
        // so شوق's calls keep their agent (14 October).
        if (s === "error" && (f === "unavailable" || f === "refused" || f === "timeout" || f === undefined)) {
          if (f === "unavailable") markAgentUnavailable();
          else markSalemLineUnavailable();
          answerHere(true);
          return;
        }
        if (freeRef.current) return;
        // The line is open: the job the visitor brings from another agent goes
        // in as background before anything is asked (lib/agent-job.ts) — the
        // handed-over question waits for his greeting, so it comes after this.
        if (s === "connected") {
          const job = jobToTell("salem-chat");
          if (job) {
            const nameOf = (slug: string) => placesRef.current.find((p) => p.slug === slug)?.nameAr;
            // The job goes to his agent: his grammar, whoever is on the page.
            handle.tell(jobContext(job, nameOf, agentSay("salem")));
          }
        }
        setStatus(s);
        if (s === "error" || s === "disconnected") setAwaitingGreeting(false);
        setFailure(s === "error" ? (f ?? "refused") : null);
      },
      onPending: setPending,
      onMessage: (m) => {
        if (m.role === "agent") setAwaitingGreeting(false);
        setMessages((prev) => [...prev, m]);
        // His reply in his voice, a sentence at a time through the bridge
        // (lib/voice.ts) — the agent's own audio is off on this channel.
        // Not while a call of his or hers is on the line: the device voice would
        // talk over the caller and into the open microphone. /search holds its
        // voice for the same reason (callListening, lib/wain-ai-bus.ts; R14,
        // 15 October's sweep).
        if (m.role === "agent" && readAloudRef.current && !callListening()) speak([{ text: m.text }], { persona: "salem" });
      },
      onNoReply: () => setMessages((prev) => [...prev, { role: "system", text: WAIN_AI_CHAT_COPY.noReply }]),
      onSlow: () => setSlow(true),
      // He corrected what he had just said: replace that bubble rather than
      // leave both on screen.
      onCorrection: ({ original, corrected }) =>
        setMessages((prev) => {
          let at = -1;
          for (let i = prev.length - 1; i >= 0; i--) {
            const line = prev[i];
            if (line.role === "agent" && (original === "" || line.text === original)) {
              at = i;
              break;
            }
          }
          if (at < 0) return prev;
          const next = prev.slice();
          next[at] = { role: "agent", text: corrected };
          return next;
        }),
      onToolUnavailable: () =>
        setMessages((prev) => [...prev, { role: "system", text: WAIN_AI_CHAT_COPY.toolUnavailable }]),
      clientTools: {
        show_places: async ({ query }) => {
          const q = String(query ?? "").trim();
          if (!q) return "ما وصلت كلمات بحث — ما تغيّر شي عند الزائر.";
          const loaded = await loadIndexRef.current().then(
            (l) => l,
            () => null
          );
          if (!loaded) return CHAT_TOOL_FAILED;
          const { mod, order, index, tools } = loaded;
          const live = placesRef.current;
          const { hits } = order.answerOrder(q, mod.search(q, index, { limit: 40 }), index, live);
          const { spoken, slugs } = tools.formatShowPlaces(q, hits, live);
          const ranked = hits.filter((h) => h.doc.kind === "place").map((h) => h.doc.id.replace(/^place:/, ""));
          const chips = sugRef.current ? sugRef.current.agent(q, ranked, slugs, setDoing) : undefined;
          setMessages((prev) => [...prev, { role: "places", query: q, slugs, chips }]);
          writeJob("salem-chat", { asked: q, shown: slugs, ranked });
          return spoken;
        },
        open_place: async ({ slug }) => {
          // A chunk that fails to load is said as a sentence the agent can
          // use, not as the raw error (review, salem-chat-2).
          const tools = await loadIndexRef.current().then(
            (l) => l.tools,
            () => null
          );
          if (!tools) return CHAT_TOOL_FAILED;
          const { spoken, slug: opened } = tools.formatOpenPlace(String(slug ?? ""), placesRef.current);
          if (opened) {
            setMessages((prev) => [...prev, { role: "place", slug: opened }]);
            const name = placesRef.current.find((p) => p.slug === opened)?.nameAr ?? opened;
            pickInJob("salem-chat", opened, name);
          }
          return spoken;
        },
      },
    });
    handleRef.current = handle;
  }

  useEffect(() => {
    if (FREE || !salemLineAvailable()) return;
    connect();
    return () => {
      handleRef.current?.close();
      handleRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- connect closes over stable setters, `places`/`loadIndex` through refs, and a build-time constant; re-running this effect on every render would open a new socket each time
  }, []);

  // The transcript's own follow. A turn that fits is shown whole, its last chip
  // on the box and the visitor's question at the top (23 December): on a 390×844
  // phone that is any answer of cards. Where it does not fit, a reply is read
  // from where it STARTS: scrolled to the bottom, his sentence was above the
  // screen and the visitor met the middle of the answer (320×568, 3 October).
  // The bottom is also for the visitor's own message and the typing dots.
  //
  // Two more take the bottom. A line that follows cards is read from its own
  // bottom: the cards are the middle of a reply, and his closing sentence after
  // them is what the visitor needs, so it is the line on screen (it sat 206px
  // below the box, dots and all). And a conversation that has ended keeps its
  // alert and «ابدأ من جديد» on screen, where the visitor reads them (they were
  // added under the fold with no scroll).
  //
  // Before anything is asked, his greeting and the starters are read from the top:
  // at 200% text the page opened on the last starter, with the greeting above the
  // screen. What he says after his greeting is followed all the same.
  //
  // A new conversation (after «ابدأ من جديد») is read from its divider, when
  // nothing has been asked since it, so the divider and his greeting are on
  // screen. Read from the newest reply's first line, as it was, that line was
  // the previous conversation's, and the view went back to it.
  //
  // A layout effect, so that it has run when the resize observer below hears of
  // the new lines: that one still saw the dots' «bottom», and showed the foot of
  // a reply for a frame before the scroll to its start.
  useLayoutEffect(() => {
    const el = listRef.current;
    const content = contentRef.current;
    if (!el || !content) return;
    // A conversation put back where it was left is not a new line to follow; one
    // with no place noted goes to its last reply, without scrolling there.
    const back = returnRef.current?.lines === messages ? returnRef.current : null;
    if (back?.at || !stickRef.current) return;
    const behavior = back ? "auto" : motion();
    const toFoot = (anchor: "bottom" | "turn") => {
      anchorRef.current = anchor;
      scrollOwn(el, el.scrollHeight, behavior, followUntilRef);
    };
    if (!free && (status === "error" || status === "disconnected")) return toFoot("bottom");
    let lastUser = -1;
    let lastFresh = -1;
    messages.forEach((m, i) => {
      if (m.role === "user") lastUser = i;
      else if (m.role === "system" && m.fresh) lastFresh = i;
    });
    const newConversation = lastFresh > lastUser;
    const from = newConversation ? lastFresh : lastUser;
    const last = messages.length - 1;
    if (from < 0) {
      const greeting = messages.findIndex((m) => m.role === "agent");
      if (greeting >= 0 && greeting < last) return toFoot("bottom");
      anchorRef.current = "start";
      return;
    }
    const replied = !pending && from < last;
    const line = (i: number) => el.querySelector<HTMLElement>(`[data-line="${i}"]`);
    // A question handed over from a call or from شوق comes under a line saying
    // so, and that line belongs to the turn: anchoring the reply at its own start
    // left it above the transcript at every phone width — the visitor never saw
    // where the question came from, or the place picked with him (15 October).
    const above = newConversation || lastUser < 1 ? undefined : messages[lastUser - 1];
    const handoff = above?.role === "system" && above.handoff ? above : null;
    const handoffLine = handoff ? line(lastUser - 1) : null;
    const top = handoffLine ?? line(from);
    // 24: the 16 the transcript pads at its foot, and 8 over the first line.
    const height = top ? content.getBoundingClientRect().bottom - top.getBoundingClientRect().top + 24 : Infinity;
    if (replied && height <= el.clientHeight) return toFoot("turn");
    // The line the reply is held to: the divider of a new conversation, or the
    // first line after the visitor's question.
    const start = replied ? line(newConversation ? from : from + 1) : null;
    const afterCards = replied && messages[last].role === "agent" && messages.slice(from + 1, last).some(isCardLine);
    if (!start || afterCards) return toFoot("bottom");
    anchorRef.current = "start";
    // The handed-over line is where to start when it, the question and the
    // reply's first card fit the transcript together; otherwise the reply's
    // start. A line that names a pick only needs the reply's sentence under it:
    // the pick is what a later «وينه؟» answers about, and gated on the card its
    // two-line text at 320×568 still sat 58px above the transcript, 0px of it
    // on screen (15 October). The card is cut instead (158 of 174px there).
    let target = start;
    if (handoffLine) {
      const card = handoff?.picked ? null : start.nextElementSibling?.querySelector("li[data-slug]");
      const end = (card ?? start).getBoundingClientRect().bottom;
      if (end - handoffLine.getBoundingClientRect().top + 8 <= el.clientHeight) target = handoffLine;
    }
    scrollOwn(el, el.scrollTop + target.getBoundingClientRect().top - el.getBoundingClientRect().top - 8, behavior, followUntilRef);
  }, [messages, pending, status, free]);

  // The share panel opens under its button, which is often the last thing on the
  // screen. The transcript moves until all of the panel shows, or its top where
  // it is the taller — the transcript alone, where scrollIntoView moves every
  // box around it too (C8).
  const showPanel = useCallback((behavior: ScrollBehavior) => {
    const el = listRef.current;
    const panel = panelRef.current;
    if (!el || !panel?.isConnected) return;
    const log = el.getBoundingClientRect();
    const box = panel.getBoundingClientRect();
    const under = box.bottom + 8 - log.bottom;
    const over = box.top - 8 - log.top;
    // With its top above the screen already, its foot is what is being read. A
    // pixel of slack: a panel opened at the very top stood a fraction over it, and
    // «غيّر» then went to the foot of the choices (844×390).
    const by = over < -1 ? under : Math.min(under, over);
    if (by > 0) scrollOwn(el, el.scrollTop + by, behavior, followUntilRef);
  }, []);
  // Only ever on, and only where the panel's foot was on the screen, or just
  // under it: a visitor reading further up stays there.
  const reveal = useCallback(
    (panel: HTMLElement, was: number) => {
      const log = listRef.current?.getBoundingClientRect();
      const foot = panel.getBoundingClientRect().top + was;
      if (!log || foot < log.top || foot > log.bottom + 64) return;
      anchorRef.current = "panel";
      panelRef.current = panel;
      showPanel(motion());
    },
    [showPanel]
  );

  // The transcript's content is not one fixed height: the starters come in with
  // their own code, and the typing dots grow a «ثواني ويرد عليك» line. While the
  // transcript is held to its foot, that growth is followed, so the newest
  // thing on the screen stays the newest thing in the box. A reply held to its
  // start must not be pulled down off it.
  //
  // Its own height moves too: the keyboard, the tab bar, a box grown by a line.
  // Whatever stood on the box stays on it, and does not come after. A press on the
  // answer brings the bar back 150ms later, and its last row went under the box.
  useEffect(() => {
    const content = contentRef.current;
    const log = listRef.current;
    if (!content || !log || typeof ResizeObserver === "undefined") return;
    let was = log.clientHeight;
    const ro = new ResizeObserver(() => {
      const own = log.clientHeight !== was;
      const atFoot = log.scrollHeight - log.scrollTop - was < 8;
      was = log.clientHeight;
      const held = stickRef.current && (anchorRef.current === "bottom" || anchorRef.current === "turn");
      if (own && anchorRef.current === "panel") showPanel("auto");
      else if (held || (own && atFoot)) scrollOwn(log, log.scrollHeight, own ? "auto" : motion(), followUntilRef);
    });
    ro.observe(content);
    ro.observe(log);
    return () => ro.disconnect();
    // The log is created afresh around a restored conversation (logKey), and
    // its content with it: observe the new one.
  }, [logKey, showPanel]);

  // A gesture of the visitor's own in the transcript ends the page's hold at
  // once: the next move up is read as theirs, and a turn shown whole stays where
  // they put it when something in it opens.
  const theirs = () => {
    followUntilRef.current = 0;
    if (anchorRef.current === "turn" || anchorRef.current === "panel") anchorRef.current = "start";
  };

  // A restart from the keyboard: its button is gone once the line is connecting,
  // and the box is disabled while the button was pressed, so the focus is handed
  // back here, once the box can take it.
  useEffect(() => {
    if (status !== "connected" || !restartByKeyboardRef.current) return;
    restartByKeyboardRef.current = false;
    focusBox();
  }, [status]);

  const typing = status === "connected" && (pending || awaitingGreeting);
  useEffect(() => {
    if (!typing) {
      setSlow(false);
      setDoing("");
      return;
    }
    const t = setTimeout(() => setSlow(true), 10_000);
    return () => clearTimeout(t);
  }, [typing]);

  // A greeting that never comes (an empty first message, or a first line that
  // was only filler) kept the dots up and the send held for ever, and typing
  // was the only way out. After the wait the chat says what the app says.
  useEffect(() => {
    if (free || !awaitingGreeting || status !== "connected") return;
    const t = setTimeout(() => {
      setAwaitingGreeting(false);
      setMessages((prev) => [...prev, { role: "system", text: WAIN_AI_CHAT_COPY.noReply }]);
    }, GREETING_WAIT_MS);
    return () => clearTimeout(t);
  }, [awaitingGreeting, status, free]);

  function submit(raw: string, asked?: ChatContext): boolean {
    const text = raw.trim();
    // Held while his greeting is not in: a message sent before it crossed the
    // greeting, which then read as the answer to it. The draft stays
    // in the box, and the send button waits with it.
    // A line typed during the free answer's 0.4s «يدوّر عن…» used to be held
    // and, in review, never reached the transcript (9 December): the free
    // build queues it instead and answers it the moment this one is out.
    if (!text || status !== "connected" || awaitingGreeting) return false;
    if (pending) {
      if (!freeRef.current || queuedRef.current) return false;
      queuedRef.current = text;
      setMessages((prev) => [...prev, { role: "user", text }]);
      return true;
    }
    // iOS lets speechSynthesis talk only once a speak() has run inside a tap,
    // and drops the rest without an error or an end (WebKit, SpeechSynthesis).
    // Reading aloud remembered from an earlier visit therefore said nothing on
    // an iPhone: his reply arrives off the socket, or after the search chunk
    // has loaded, never inside the tap that asked. Every send is a tap or a
    // key, so the first one unlocks it (8 October).
    if (readAloudRef.current && !primedRef.current) {
      primedRef.current = true;
      primeAudio();
    }
    // A chip under a local answer («غيره», «أرخص») carries that answer's memory
    // (`asked`): it is answered on the device even in his agent's chat, because
    // the list it means was never on his agent's side (review of 14 November,
    // SalemChat 1289). Only a typed line goes down the socket.
    if (freeRef.current || asked) {
      stickRef.current = true;
      setMessages((prev) => [...prev, { role: "user", text }]);
      void answerLocally(text, asked);
      return true;
    }
    // Send first, draw the bubble only if the message left: it used to be the
    // other way round, so a closed socket showed a message that was never sent.
    if (!handleRef.current?.send(text)) {
      setMessages((prev) => [...prev, { role: "system", text: WAIN_AI_CHAT_COPY.sendFailed }]);
      return false;
    }
    stickRef.current = true;
    setMessages((prev) => [...prev, { role: "user", text }]);
    return true;
  }

  // Whether the visitor has sent anything from this page: the notice under the
  // box steps aside for the answer once they have. A question that was handed
  // over is sent by the page, so on his agent's line it does not count — the
  // notice is what tells them the conversation is kept, and nobody had read it.
  const [said, setSaid] = useState(false);
  const ask = (text: string, asked?: ChatContext) => {
    const went = submit(text, asked);
    if (went) setSaid(true);
    return went;
  };

  // The handed-over question goes as soon as the chat can take it: at once in
  // the free build, after his greeting on a socket. His own question (the free
  // call's words) is answered on the device, so it needs neither the socket nor
  // his greeting: it waited 45 s for a greeting that never came, then answered
  // under a «no reply» line (review of 14 November, SalemChat 995).
  useEffect(() => {
    const handoff = handoffRef.current;
    if (!handoff || !ready || pending) return;
    if (!handoff.own && (status !== "connected" || awaitingGreeting)) return;
    handoffRef.current = null;
    // A NEW question, whatever this tab remembers: read against an older chat,
    // «شي رخيص» from him came out as a narrowing of that chat's subject, and
    // the cards were not the ones he had just named. Asked fresh, the same
    // ordering his answer uses (lib/answer-order.ts) puts the same place first.
    // Not for a question his own call put to this chat: that one is a follow-up,
    // and «الثاني» or «غيره» in it means what the chat just showed (15 October's
    // handover sweep, #2). A `?q=` link from another page stays a new question.
    if (!handoff.own) {
      ctxRef.current = null;
      activeRef.current = null;
    }
    // The job this question comes with, when it is this question's: the place
    // the visitor picked there is the one «وينه؟» means here, and the line
    // says so. (His agent is told the whole job when its line opens.) His own
    // call's question has the chat's own memory instead, so there is no job to
    // carry from.
    const job = handoff.own ? null : jobFor("salem-chat");
    const picked = job && job.asked.slice(0, 120) === handoff.q ? job.picked : null;
    carriedPickRef.current = picked;
    // The same question, answered here on this device by a free chat: no agent
    // was sent it, so the job it came with is marked local and no call opened
    // later is told it (round three, review #1). The branches that write a job
    // of their own overwrite this mark; the miss branch writes none, so without
    // it the question went on in the job unmarked.
    if (job && !handoff.own && freeRef.current && job.asked.slice(0, 120) === handoff.q) {
      writeJob(job.by, { ...job, local: true }, undefined, job.at);
    }
    if (handoff.from) {
      const C = WAIN_AI_CHAT_COPY;
      const label = handoff.from === "call" ? C.fromCall : handoff.from === "call-center" ? C.fromCallCenter : C.fromShouq;
      const name = picked ? placeBySlug(places, picked)?.nameAr : undefined;
      setMessages((prev) => [
        ...prev,
        {
          role: "system",
          text: `${label}: «${handoff.q}»${name ? C.fromPicked(name) : ""}`,
          handoff: true,
          ...(name ? { picked: true as const } : {}),
        },
      ]);
    }
    // His own call's question on a chat that is connected to his agent: it is
    // answered here, on the device, as the free call said its words would be.
    // Sent down the socket it would reach the voice provider (round three,
    // handover #2). A `?q=` link is still a question for his agent.
    if (handoff.own && !freeRef.current) {
      // «الثاني» means the list on screen last, and the job holds that list: the
      // agent's, or the one this chat answered locally, whichever was written last.
      // It is read every time, not once: a memory kept from an older answer went
      // on answering from that answer (review of 14 November, SalemChat 1047). A
      // job with nothing shown (a miss) leaves the memory as it was.
      const held = readJob();
      if (held && held.shown.length > 0) {
        ctxRef.current = { query: held.asked, ranked: held.ranked, seen: held.shown, shown: held.shown };
        activeRef.current = held.picked;
      }
      stickRef.current = true;
      setMessages((prev) => [...prev, { role: "user", text: handoff.q }]);
      void answerLocally(handoff.q);
    } else {
      submit(handoff.q);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- submit closes over the same state listed here
  }, [ready, status, pending, awaitingGreeting, askTick]);

  function toggleReadAloud() {
    const on = !readAloud;
    // Inside the tap, so iOS lets the first reply play.
    if (on) {
      primedRef.current = true;
      primeAudio();
    }
    else stopVoice();
    setReadAloud(on);
    try {
      localStorage.setItem(READ_PREF, on ? "1" : "0");
    } catch {
      /* private mode — this visit only */
    }
  }

  // Leaving the chat should not leave him talking, nor start him once it has
  // been left while an answer was still being prepared (review, salem-chat-4).
  const goneRef = useRef(false);
  useEffect(() => {
    goneRef.current = false;
    return () => {
      goneRef.current = true;
      stopVoice();
    };
  }, []);

  function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // A keyboard's Tab-then-Enter on «إرسال» keeps its focus on the button,
    // which disables itself on the empty draft: focus fell to <body>.
    // A tap cannot put focus there (the button's mousedown is prevented), so
    // only a keyboard send hands the focus back to the box.
    const viaButton = document.activeElement === (e.nativeEvent as SubmitEvent).submitter;
    if (ask(draft)) {
      setDraft("");
      if (viaButton) focusBox();
    }
  }

  // Starters are for a conversation that has not begun: gone once anyone has
  // typed, and gone while a reply is on its way. Answered here, «begun» is
  // the first answer with places in it — a «هلا» answered «هلا والله! قول لي
  // وش تبي» is still a conversation with nothing in it, and the four starters
  // are the quickest way on from there.
  // What the help module's controls act through (lib/salem-suggest-ui.tsx).
  const kit = { draft, setDraft, submit: ask, inputRef, ctx: ctxRef.current, busy: pending || awaitingGreeting, ready };

  const showStarters =
    status === "connected" &&
    !pending &&
    !awaitingGreeting &&
    (free
      ? !messages.some(isCardLine)
      : !messages.some((m) => m.role === "user"));

  // The starters wait for the help module (none is in the HTML, so nothing is
  // swapped under a finger); asked for as soon as they are due.
  useEffect(() => {
    if (showStarters) void loadSuggest();
  }, [showStarters, loadSuggest]);

  // A refusal for credits, and a line that never opened, switch the page to
  // our own search (answerHere) instead of failing it, so in practice only a
  // line that dropped mid-chat reaches the banner; the other two stay worded
  // for whatever new failure is not yet read that way.
  const failureText =
    failure === "timeout"
      ? WAIN_AI_CHAT_COPY.failedTimeout
      : failure === "dropped"
        ? WAIN_AI_CHAT_COPY.failedDropped
        : WAIN_AI_CHAT_COPY.failed;

  // Not «جاهز» before the page's script has run: the box is disabled until it
  // has, and the header said ready over it — a tap in those 3–4 seconds on a
  // slow phone was lost, with nothing on screen saying why (15 October). The
  // server render and the first client render both have `ready` false, so
  // the two agree.
  const statusLine = !ready
    ? WAIN_AI_CHAT_COPY.connecting
    : free
      ? WAIN_AI_CHAT_COPY.freeStatus
      : status === "connecting"
        ? WAIN_AI_CHAT_COPY.connecting
        : status === "connected"
          ? WAIN_AI_CHAT_COPY.connected
          : status === "disconnected"
            ? WAIN_AI_CHAT_COPY.disconnected
            : WAIN_AI_CHAT_COPY.offline;

  // The notice stays until something has been sent from here, then leaves its
  // room to the answers; /privacy stays one press away, under his name.
  const noticed = free ? messages.some((m) => m.role === "user") : said;
  // On a narrow header there is room for one of the two, and a line that is up
  // is not news. Any other status is.
  const privacyLink = noticed && ready && status === "connected";

  return (
    // The height is EXACT, not a minimum. It was `min-h-dvh`, and a minimum
    // gives the transcript's `overflow-y-auto` nothing to overflow: the page
    // grew instead, the box and the newest reply slid below the fold, and the
    // scroll-to-newest effect scrolled a list that could not scroll. Reported
    // as «she did not answer», 1 October.
    //
    // It ends at the tab bar (`--tabbar`, globals.css), which is on this page too
    // since 23 December; with a keyboard up the bar is gone and that is 0, and
    // `--vvh` is what the keyboard left. From `lg` it is a column in the page,
    // under the row of links page.tsx draws.
    //
    // It scrolls itself only when its fixed rows alone are taller than the
    // screen: at 200% text the header wraps to three rows, and the box was cut
    // off below, where no scroll reached (the review of 2 December's C17).
    //
    // `data-salem-frame`: the call bar's room is made here, not in <main>
    // (globals.css) — this frame is fixed, so padding the page moved nothing.
    <div
      ref={frameRef}
      data-salem-frame=""
      className={`@container fixed inset-x-0 top-(--vvt,0px) z-10 flex h-[calc(var(--vvh,100dvh)-var(--tabbar))] flex-col overflow-y-auto overscroll-contain bg-sand-100 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] text-ink-900 pointer-coarse:transition-[height] lg:inset-x-[calc(50%-24rem)] lg:top-[calc(var(--vvt,0px)+3.25rem)] lg:h-[calc(var(--vvh,100dvh)-4.25rem)] lg:rounded-3xl lg:border lg:border-line lg:shadow-xs ${LATE}`}
    >
      {/* It wraps: the row is 16rem of fixed controls and his name, and at
          200% text, or a phone zoomed to 200%, it ran past the frame, which
          clipped «كلّم سالم» off whole and his name to 0px (2 December's
          scan, C17). The name keeps 2.5rem, which every usual width from
          320px leaves it, so those stay one row. */}
      <header className={`flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-sand-50 px-4 py-3 ${COLUMN}`}>
        {/* In the header, not floating: this page is one fixed frame, so the
            header never scrolls away and a floating circle would sit on his
            portrait. Opened from a shared link, there is no page of ours
            behind it, and /callcenter is where he is offered. */}
        <BackButton floating={false} fallback="/callcenter" />
        {/* The small picture: three device pixels to the CSS pixel and a little
            over. It was the 320px portrait, 24KB, competing with the page's
            scripts for the link before the socket opens — leaving it out
            entirely saved 0.28s at 1.6 Mbps, measured. 5KB now.

            Not at 200% text on a 320px phone: the header took a third row for
            it, and the box was under the tab bar (23 December). */}
        {/* eslint-disable-next-line @next/next/no-img-element -- static export, no image optimiser */}
        <img
          src={FACES.salem.small}
          alt=""
          aria-hidden="true"
          width={160}
          height={160}
          className="size-11 shrink-0 rounded-full object-cover @max-[11rem]:hidden"
        />
        <div className="@container min-w-10 flex-1">
          <h1 className="truncate font-display text-base font-bold">{SALEM_NAME}</h1>
          <div className="flex items-center gap-1 text-xs text-ink-500">
            <p aria-live="polite" className={`truncate ${privacyLink ? "@max-[6rem]:sr-only" : ""}`}>
              {statusLine}
            </p>
            {privacyLink && (
              <>
                <span aria-hidden="true" className="@max-[6rem]:hidden">·</span>
                {/* A finger's 40px, on a line of 16: the rest lies over the
                    header's own padding and the foot of his name. */}
                <Link href="/privacy/#wain-ai" className="-my-3 inline-flex min-h-10 shrink-0 items-center link">
                  {WAIN_AI_CHAT_COPY.privacy}
                </Link>
              </>
            )}
          </div>
        </div>
        {/* His voice, on request: off until pressed, and remembered. */}
        <button
          type="button"
          onClick={toggleReadAloud}
          aria-pressed={readAloud}
          aria-label={WAIN_AI_CHAT_COPY.readAloud}
          title={`${WAIN_AI_CHAT_COPY.readAloud}: ${readAloud ? WAIN_AI_CHAT_COPY.readAloudOn : WAIN_AI_CHAT_COPY.readAloudOff}`}
          className={`grid size-11 shrink-0 place-items-center rounded-full transition ${
            readAloud ? "bg-coral-600 text-white hover:bg-coral-700" : "bg-sand-200 text-ink-900 hover:bg-sand-300"
          }`}
        >
          {readAloud ? <IconSpeaker className="size-5" /> : <IconSpeakerOff className="size-5" />}
        </button>
        {/* The call itself, placed from here (7 October, on request). It was a
            link to /find — one call button on the site — so calling him from
            here cost a page and a second tap. The real ShouqCallButton, never a
            look-alike: the tap has to spend its gesture on the audio and the
            recogniser, or the call rings silently. */}
        <ShouqCallButton size="pill" persona="salem" className="shrink-0" />
      </header>

      {/* role="log": the transcript is the one thing on this page that changes
          without the visitor touching it, and a screen reader heard none of
          his replies — only the header's status line was a live region. */}
      <div
        key={logKey}
        ref={listRef}
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        onScroll={(e) => {
          const el = e.currentTarget;
          const top = el.scrollTop;
          const away = el.scrollHeight - top - el.clientHeight;
          const up = top < lastTopRef.current;
          lastTopRef.current = top;
          // Near the end the visitor is following. Further off, only the
          // visitor moving UP stops the follow: not a scroll the page made
          // (scrollOwn holds that window), and not the transcript growing under
          // a following visitor, which moves nothing and so is no scroll at all.
          // Until 14 October every scroll event read the distance alone, and a
          // map drawn during a smooth scroll left the visitor «away» for good
          // (his sentence then never followed).
          if (away < 120) stickRef.current = true;
          else if (up && performance.now() >= followUntilRef.current) stickRef.current = false;
        }}
        onWheel={theirs}
        onTouchStart={theirs}
        onPointerDown={theirs}
        onKeyDown={theirs}
        // 2.25rem at the least, a line of it, before the frame scrolls (above).
        className={`min-h-9 flex-1 overflow-y-auto overscroll-contain px-4 py-4 ${COLUMN}`}
      >
      {/* The conversation starts at the top, the greeting first, and the box stays
          at the bottom (31 December, the owner's choice). It stood on the box until
          then, which put the greeting about 350px down, under an empty screen that
          read as nothing having loaded. */}
      <div ref={contentRef} className="flex min-h-full flex-col gap-3">
        {messages.map((m, i) => {
          if (m.role === "system") {
            // `data-line`, so the scroll can find the handoff line. And
            // `wrap-anywhere` here and on every bubble: a pasted link has no
            // place to break, and at 320 its bubble's text ran 186px off the
            // screen and slid the whole transcript sideways (15 October).
            // No `role="status"`: the log around this line already announces
            // each addition, and a status region nested inside a live log was
            // read out a second time. `data-system` is what the suites select.
            return (
              <p
                key={i}
                data-line={i}
                data-system=""
                className="mx-auto max-w-[85%] wrap-anywhere rounded-2xl bg-coral-50 px-4 py-2 text-center text-xs text-ink-700"
              >
                {m.text}
              </p>
            );
          }
          if (m.role === "places") {
            // His own words already carry the count and the first names
            // (formatShowPlaces' `spoken`, read by the agent); the rail is
            // the thing itself, not a repeat of what he said about it.
            const cards = m.slugs.flatMap((slug) => {
              const place = placeBySlug(places, slug);
              return place ? [place] : [];
            });
            if (cards.length === 0) {
              return (
                // It quotes the query, and a query can be a link with no place to break.
                <p key={i} data-block={i} className="mx-auto max-w-[85%] wrap-anywhere rounded-2xl bg-coral-50 px-4 py-2 text-center text-xs text-ink-700">
                  {WAIN_AI_CHAT_COPY.noResults} «{m.query}»
                </p>
              );
            }
            // The chips belong to the newest answer only: under an older one
            // they would narrow something that is no longer the subject.
            const latest = !messages.slice(i + 1).some((x) => x.role === "places" || (x.role === "told" && x.alone));
            return (
              <PlacesAnswer
                key={i}
                at={i}
                places={cards}
                query={m.query}
                chips={latest && !pending && status === "connected" ? m.chips : undefined}
                onChip={(c, keyboard) => {
                  ask(c, m.ctx);
                  if (keyboard) focusBox();
                }}
                onReveal={reveal}
                onActive={
                  latest
                    ? (slug) => {
                        activeRef.current = slug;
                        const picked = placeBySlug(places, slug);
                        if (picked) pickInJob("salem-chat", slug, picked.nameAr, undefined, undefined, freeRef.current);
                      }
                    : undefined
                }
              />
            );
          }
          if (m.role === "where" || m.role === "place") {
            const place = placeBySlug(places, m.slug);
            return place && <PlaceAnswer key={i} at={i} place={place} card={m.role === "place"} onReveal={reveal} />;
          }
          if (m.role === "told") {
            // Their room is held while a conversation that came back waits for
            // the script that draws them: arriving above what is being read,
            // they moved it.
            const n = m.rows.of === "fact" ? 0 : Math.min(3, m.rows.ids.length);
            return (
              <div key={i} data-block={i} data-salem-told="" style={rowsModule ? undefined : { minHeight: n ? 80 + n * 84 : 44 }}>
                {rowsModule && <rowsModule.ChatRows rows={m.rows} />}
              </div>
            );
          }
          // The corner nearest the speaker is the tail — his on the start
          // side, the visitor's on the end — so the dots below and the reply
          // that replaces them are visibly the same bubble.
          return (
            <div key={i} data-line={i} className={`flex items-end gap-2 ${m.role === "user" ? "justify-end" : "justify-start"}`}>
              {m.role !== "user" && <ReplyFace />}
              {/* A message typed in Latin letters or Arabizi («ok thx!») is
                  laid out left to right inside the bubble, so its punctuation
                  is not flung to the wrong end (UX survey M11); anything with
                  Arabic in it stays right to left (textDir). The bubble's own
                  side does not change. */}
              <p
                dir={textDir(m.text)}
                className={`animate-bubble-in max-w-[80%] whitespace-pre-line wrap-anywhere text-pretty rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                  m.role === "user" ? "rounded-ee-md bg-coral-600 text-white" : "rounded-es-md border border-line bg-white"
                }`}
              >
                {m.text}
              </p>
              {/* «قصدك:» — one button, part of his sentence (lib/salem-suggest.ts). */}
              {m.role === "agent" && m.offers && sug && (
                <sug.m.Offer kit={kit} offer={m.offers} />
              )}
            </div>
          );
        })}
        {typing && (
          <div className="flex flex-col items-start gap-1">
            {/* His bubble, at the height of one line of his reply, so the
                reply lands where the dots were instead of below a shorter box. */}
            <div className="flex items-end gap-2">
            <ReplyFace />
            <p data-typing="" className="animate-bubble-in flex h-11 items-center rounded-2xl rounded-es-md border border-line bg-white px-4">
              <span className="sr-only">{WAIN_AI_CHAT_COPY.typing}</span>
              {sug && <sug.m.Doing t={doing} />}
              <span aria-hidden="true" className="flex items-center gap-1.5">
                {[0, 160, 320].map((delay) => (
                  <span
                    key={delay}
                    className="typing-dot size-2 rounded-full bg-ink-500"
                    style={{ animationDelay: `${delay}ms` }}
                  />
                ))}
              </span>
            </p>
            </div>
            {slow && <p className="animate-bubble-in ps-9 text-xs text-ink-600">{WAIN_AI_CHAT_COPY.slow}</p>}
          </div>
        )}
        {showStarters && sug && <sug.m.Starters kit={kit} />}
        {/* No `role="alert"`: this sits inside the transcript's own live log,
            which announces each addition already, and a second live region
            inside it was read out twice. `data-failure` is what the
            suites select. */}
        {status === "error" && (
          <p data-failure="" className="mx-auto max-w-[85%] rounded-2xl bg-coral-50 px-4 py-2.5 text-center text-sm text-coral-700">
            {failureText}
          </p>
        )}
        {/* "error" and "disconnected" are the two states a fresh socket can
            actually answer differently. The free build never reaches either. */}
        {!free && (status === "error" || status === "disconnected") && (
          <div className="text-center">
            <button
              type="button"
              onClick={(e) => {
                restartByKeyboardRef.current = e.currentTarget.matches(":focus-visible");
                connect();
              }}
              className="mt-1 inline-flex min-h-11 items-center gap-2 rounded-xl bg-coral-600 px-4 text-sm font-semibold text-white transition hover:bg-coral-700"
            >
              {WAIN_AI_CHAT_COPY.reconnect}
            </button>
          </div>
        )}
      </div>
      </div>

      <div className="shrink-0 border-t border-line bg-sand-50">
      {/* Said before the first message, every visit, because the first
          message is already kept: the agent records and keeps conversations
          with no expiry (WAIN_AI_RECORDING). A line the visitor can read
          before typing is the consent; one buried in /privacy is not. The free
          build sends nothing anywhere, so it says that instead.

          Under 300px tall — a phone on its side with the keyboard up — it
          steps aside while the box has focus, on request (15 October): the
          frame's fixed rows needed 218px of 200, the box was clipped and the
          conversation was its own padding. It is on screen before anything is
          typed, every time, which is when it is the consent. */}
      {!noticed && (
        // text-balance: the link fell to a second line by itself. Its box is a
        // finger's 40px on a line of 18, and the margins take the rest back.
        <p data-notice="" className={`text-balance px-4 pt-3 text-xs text-ink-600 [@media(max-height:299px)]:[html:has(#salem-q:focus)_&]:hidden ${COLUMN}`}>
          {free ? WAIN_AI_CHAT_COPY.freeNotice : WAIN_AI_RECORDING.chatNotice}{" "}
          <Link href="/privacy/#wain-ai" className="-my-3 inline-flex min-h-10 items-center font-semibold link">
            {WAIN_AI_RECORDING.chatNoticeLink}
          </Link>
        </p>
      )}
      {/* px-4: the header, the transcript and the notice sit 16px in, and the
          box sat 12 — the input started 4px outside everything above it
          (15 October). `--foot` is the iPhone's home indicator, where neither
          the tab bar nor a keyboard covers it. */}
      <form onSubmit={send} className={`flex flex-wrap items-end gap-2 px-4 pt-3 pb-[calc(0.75rem+var(--foot))] pointer-coarse:transition-[padding] ${LATE} ${COLUMN}`}>
        <label htmlFor="salem-q" className="sr-only">
          {WAIN_AI_CHAT_COPY.placeholder}
        </label>
        {sug && <sug.m.Row kit={kit} />}
        <div className="relative min-w-0 flex-1">
          <textarea
            id="salem-q"
            // No `disabled:opacity-*` — the box already reads a normal white
            // field, and the header's own status line is what says "not yet".
            className="block h-11 w-full resize-none rounded-3xl border border-line-control bg-white py-2.25 ps-4 pe-12 text-base placeholder:truncate placeholder:text-ink-400 placeholder-shown:pe-2 disabled:cursor-not-allowed"
            dir={textDir(draft)}
            // «إرسال» on the iPhone keyboard's key, not a bare return: iOS names
            // the key from a form's action, and this form has none (8 October).
            enterKeyHint="send"
            ref={inputRef}
            value={draft}
            onFocus={() => void loadSuggest()}
            onKeyDown={(e) => {
              // Enter and Shift+Enter send: a line break cannot be typed (a
              // pasted text keeps its breaks and goes as one message). The
              // help module adds Escape and the return of a soft keyboard. (No
              // apostrophe in this comment: tests/safari.test.mjs reads the
              // attributes of a field as text, and a quote here swallowed the tag.)
              // Enter from an IME is stopped by the help module (it picks a word).
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={ready && status === "connected" ? WAIN_AI_CHAT_COPY.placeholder : statusLine}
            disabled={!ready || status !== "connected"}
          />
          {draft && sug && <sug.m.Clear kit={kit} />}
        </div>
        <button
          type="submit"
          // A tap moved focus from the box to this button, which then
          // disables itself on the empty draft: focus fell to <body> after
          // every tapped send, and Android drops its keyboard when the box
          // loses focus — Enter kept it up (15 October). The keyboard's own
          // Tab and Space send no mousedown, so they still reach the button.
          onMouseDown={(e) => e.preventDefault()}
          disabled={!ready || status !== "connected" || pending || awaitingGreeting || draft.trim() === ""}
          aria-label={WAIN_AI_CHAT_COPY.send}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-coral-600 text-white transition hover:bg-coral-700 disabled:opacity-40"
        >
          <IconSend className="size-5" />
        </button>
      </form>
      </div>
    </div>
  );
}

/**
 * His face beside each reply, at the foot of the bubble where the tail is, so
 * a reply reads as said by someone and not as a system line (7 October). The
 * same file the header uses, so it costs no second download.
 */
function ReplyFace() {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- static export, no image optimiser
    <img
      src={FACES.salem.small}
      alt=""
      aria-hidden="true"
      width={160}
      height={160}
      className="size-7 shrink-0 rounded-full object-cover"
    />
  );
}
