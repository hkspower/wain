"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { IconCall, IconChat, IconClose, IconPhone, IconSend } from "@/components/icons";
import { IconEndCall, IconShouq, IconTransfer } from "@/components/icons-rare";
import { FACES } from "@/lib/faces";
import { haptic } from "@/lib/haptics";
import { getRecognition, isInAppBrowser, speechLang, transcriptOf, type SpeechRecognitionLike } from "@/lib/speech";
import { primeAudio, setEnabled as setVoiceEnabled, stop as stopVoice } from "@/lib/voice";
import { usePlaces } from "@/lib/usePlaces";
import { PLACES_COUNT, countAr } from "@/lib/place-kit";
import { callDuration, connected, hangup, ringback } from "@/lib/call-tones";
import { agentEnabledFor, agentIdFor, agentSay, callCopy, MATCHING_PLACES, SALEM_ASK_EVENT, salemHandoff, type CallPersona, WAIN_AI_ANY_AGENT_ENABLED, WAIN_AI_COPY } from "@/lib/wain-ai";
// The bus's `import type { Phase }` back from this file is erased at compile
// time, so this is not a runtime cycle.
import {
  callAgentAvailable,
  loadWidget,
  markWidgetBroken,
  takeLocalRecognition,
  takeMicProbe,
  takeRequestedMode,
  takeRequestedPersona,
  type MicProbeResult,
} from "@/lib/wain-ai-bus";
import { isQuotaRefusal, markAgentUnavailable } from "@/lib/agent-health";
import { jobToTell, pickInJob, readJob, writeJob, type JobAgent } from "@/lib/agent-job";
import { jobContext } from "@/lib/agent-job-context";
import { askShouq } from "@/lib/call-keys";
import { logCall } from "@/lib/call-log";
import { randomUuid } from "@/lib/random-ids";

/**
 * وين AI — a call to شوق. Tap the button and the call starts.
 *
 * It used to be a three-second hold. The reasoning was sound: a voice session
 * seizes the microphone and the audio output, and that is far too much to
 * happen from a pocket-tap. But the hold had to be explained on the button
 * itself, and an instruction on a button is a sign the button is wrong.
 *
 * A call solves the same problem the way phones already solved it. The tap
 * opens a call that is *ringing* — nothing is seized yet, the ring-back is
 * telling you it is going somewhere, and the red button is right there. By the
 * time the microphone is live the visitor has watched it happen. That is
 * consent through a familiar sequence rather than through a novel gesture, and
 * it costs one tap instead of three seconds.
 *
 * Two ways the call is served, picked per dial — see lib/wain-ai.ts and
 * lib/agent-health.ts:
 *
 *   Agent mode  — the ElevenLabs widget, a real duplex conversation. She can
 *                 also put places on screen mid-call through the client tools
 *                 registered below.
 *   Local mode  — the browser's own speech recognition takes the question,
 *                 وين's search answers it on the results page, which reads the
 *                 answer aloud. The call then waits as a bar over the results
 *                 for the next question («answered» below): one tap, one
 *                 question, as many as the caller has (14 October, on request;
 *                 it used to be one question per call).
 *
 * In local mode the spoken question goes through the browser's speech
 * recognition, which on most engines is processed by the browser vendor's
 * speech service — said on the privacy page; the sheet says only that the
 * microphone is needed.
 */

export type Phase =
  | "idle"
  | "ringing" // dialling: waiting on the microphone, or on the widget
  | "live" // connected — she is listening
  | "answering" // local mode: she has the question and is replying
  | "answered" // local mode: the answer is on the page; a bar waits for the next question
  | "ended" // hung up, showing how long it lasted
  | "error";

/** How long «شوق ترد…» shows before the results replace the call: long enough
 *  to read. The answer is being fetched behind it the whole time, so it is not a
 *  wait for the answer (it was 700ms, and the page was asked for after it). */
const ANSWER_MS = 450;

/**
 * How long to ring before giving up.
 *
 * Nothing else in the component ends a ring. `onstart` ends it by connecting
 * and `onerror` ends it by failing, but neither is guaranteed to arrive: a
 * microphone prompt left sitting on screen fires nothing at all, and an engine
 * that cannot reach its vendor's speech service can simply never call back. A
 * real phone stops after a while; this one rang for ever, once every four
 * seconds, with the red button as the only way out.
 */
const DIAL_TIMEOUT_MS = 20_000;
/** The shortest ring, even when the engine is listening at once. */
const RING_MIN_MS = 700;
/** Listening with nothing heard: stop and say so. See `onstart`. */
const SILENCE_MS = 8_000;
/** Listening at all: a question is a sentence, not a speech. */
const LISTEN_MAX_MS = 15_000;

/** How long the ready screen waits for Start before pointing at it again —
 *  or, with nothing drawn to point at, before giving the call up. */
const START_NUDGE_MS = 15_000;
/**
 * How long a line may take to open once the widget's call event has come.
 *
 * Nothing timed that wait. The widget's SDK waits on the server's first message
 * or a close, with no timer of its own, so a server that took the socket and
 * never answered — or a mobile link that died under it — left the sheet on
 * «نوصّلك بشوق…» for as long as the caller would wait (measured for 70s on the
 * real 0.19.0 bundle; 2 December's call-centre scan, C9). The dial's own twenty seconds,
 * not less: the call event comes BEFORE the SDK's microphone request, its
 * Android delay of three seconds, the socket and the audio worklets (read out
 * of 0.19.0), so a tighter wait would give up lines that are only slow.
 */
const LINE_OPEN_MS = 20_000;
/**
 * The widget's own controls, by the labels its config gives them: start_call
 * («بدء مكالمة») and end_call («إنهاء»), which it draws as aria-labels inside its
 * shadow root, and accept_terms («قبول») on its consent sheet, which it draws as
 * the button's TEXT (read out of 0.19.0). That root is the only place the sheet
 * can see what the widget is showing. They must match the agent's widget
 * text_contents; the widget suite (tests/shouq-widget-csp.test.mjs) carries the
 * same strings.
 */
const WIDGET_START_LABEL = "بدء مكالمة";
const WIDGET_END_LABEL = "إنهاء";
const WIDGET_ACCEPT_LABEL = "قبول";

/**
 * What the widget has drawn before its call starts. The sheet's words used to
 * depend on none of it: «اضغط «بدء مكالمة»» was said over the consent sheet,
 * where Start is gone and only «قبول» and «إلغاء» are there, and over an empty
 * box while the widget's config was still on its way or had failed — for up to
 * fifteen seconds, pointing at a button that was not there (2 December's call-centre
 * scan, C4). Each state is read positively: the consent sheet by its «قبول»,
 * never by Start being absent, because Start goes for other reasons too.
 */
type WidgetView = "none" | "start" | "consent" | "other";
function widgetView(root: ShadowRoot | null | undefined): WidgetView {
  const buttons = root ? Array.from(root.querySelectorAll("button")) : [];
  if (buttons.length === 0) return "none";
  if (buttons.some((b) => b.getAttribute("aria-label") === WIDGET_START_LABEL)) return "start";
  if (buttons.some((b) => (b.textContent ?? "").trim() === WIDGET_ACCEPT_LABEL)) return "consent";
  return "other";
}
/**
 * The consent sheet's words, naming the button the widget is showing. Here, in
 * the call's own chunk, and not in WAIN_AI_COPY: that table is imported by
 * every page with a launcher, and these are read on a call only.
 */
const CONSENT_READY: Record<CallPersona, string> = {
  shouq: "جاهزة — اضغط «قبول»",
  salem: "جاهز — اضغط «قبول»",
};
const PRESS_ACCEPT = "اضغط «قبول» تحت عشان تبدأ المكالمة";
/** Over the six keys, on a phone that cannot listen. Hers and his alike. */
const PRESS_A_KEY = "أو اختار رقم وأجاوبك:";
const ACCEPT_NUDGE = "للحين ما بدأت المكالمة — اضغط «قبول» تحت.";
/**
 * How long a إنهاء gone before the line opened has to stay gone, with an error
 * or a Start in its place, before it is read as a refusal: past the refusal for credits, which
 * writes its reason a mutation batch after the control returns and must win,
 * and past any control the widget redraws on its way to connecting.
 */
const REFUSAL_SETTLE_MS = 250;

/**
 * Whether her widget's bundle, once loaded, actually ran.
 *
 * `load` says the file arrived and ran, not that it worked: a bundle that
 * throws part-way fires it all the same. This one defines its element on its
 * very last line (read out of 0.19.0), so an element still undefined after
 * `load` is a bundle this browser could not run — an older Safari meeting
 * syntax it does not know throws before that line. Mounting it then draws
 * nothing at all, and the sheet asked the visitor to press «بدء مكالمة» on a
 * button that was never going to appear (8 October). `whenDefined` with a short
 * wait rather than a bare `get`, so a bundle that defines a tick later is not
 * mistaken for a broken one.
 */
function widgetRuns(): Promise<boolean> {
  const tag = "elevenlabs-convai";
  if (typeof customElements === "undefined") return Promise.resolve(false);
  if (customElements.get(tag)) return Promise.resolve(true);
  return new Promise((done) => {
    const wait = window.setTimeout(() => done(false), 2000);
    void customElements.whenDefined(tag).then(() => {
      window.clearTimeout(wait);
      done(true);
    });
  });
}

/**
 * What the caller is told about an engine error.
 *
 * Every code other than `not-allowed` used to produce «ما سمعناك» — "we didn't
 * hear you". That is wrong for most of them and actively misleading for the
 * two that mean the vendor's speech service is unreachable, because it invites
 * a retry into exactly the same failure. `aborted` is not in here at all: that
 * one is us hanging up, and it is handled before this is reached.
 */
/**
 * The same refusal on an iPhone in Safari itself (Chrome on iOS too: same
 * engine, same switch). There WebKit says `service-not-allowed` when Dictation
 * is off or Safari's speech permission is refused (SFSpeechRecognizer), and
 * «open the site in Safari» — what speechOff says — told a visitor already in
 * Safari to go where they were (8 October). The switch is in Settings. Kept
 * here, in the call's own chunk, rather than in WAIN_AI_COPY, which every page
 * loads.
 */
const SPEECH_OFF_APPLE =
  "تلفونك ما يقدر يسمعك — شغّل «الإملاء» من الإعدادات › عام › لوحة المفاتيح، أو اكتب لسالم.";

function inAppleSafari(): boolean {
  if (typeof navigator === "undefined" || !/Apple/.test(navigator.vendor ?? "")) return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return !isInAppBrowser() && nav.standalone !== true && /Safari\//.test(nav.userAgent);
}

function errorCopy(code: string, failed: string, micLostMidCall = false): string {
  // `service-not-allowed` is not the microphone. WebKit answers it when Siri
  // and Dictation are off or the locale is one Apple does not have, and an
  // app's built-in browser answers `not-allowed` because the host app never
  // asked the phone for speech. All of them read «allow the microphone» until
  // 3 October, to callers whose microphone was allowed.
  if (code === "service-not-allowed" && inAppleSafari()) return SPEECH_OFF_APPLE;
  if (code === "service-not-allowed" || code === "language-not-supported") return WAIN_AI_COPY.speechOff;
  if (code === "not-allowed") return isInAppBrowser() ? WAIN_AI_COPY.speechOff : WAIN_AI_COPY.micDenied;
  if (code === "no-speech") return WAIN_AI_COPY.noSpeech;
  // `audio-capture` before the engine has started listening is the engine
  // finding no usable microphone — the same fact the agent path's probe reports
  // as noMic. It read «we could not reach her» until 14 October, which sent the
  // caller to retry a line that was never the problem. After it has started,
  // the microphone was there a moment ago and went away (muted, taken by
  // another app, or the page put away), so «وصّل مايك» is the wrong fix; the
  // line a caller with no answer gets is said instead (15 October's sweep, C19).
  if (code === "audio-capture") return micLostMidCall ? WAIN_AI_COPY.noSpeech : WAIN_AI_COPY.noMic;
  // network, bad-grammar. `failed` is the persona's own words for «we could
  // not reach them» (callCopy).
  return failed;
}

/**
 * The failures another call meets again: a phone or a browser that is not going
 * to listen, or a microphone it was not given. The error screen offers the six
 * keys of her call centre for these (CallKeys), so the call still ends with an
 * answer. Not a line that dropped, and not «ما سمعناك»: there the next call can
 * come good, and it is the button to press.
 */
const CANNOT_LISTEN: ReadonlySet<string> = new Set([
  WAIN_AI_COPY.unsupported,
  WAIN_AI_COPY.speechOff,
  SPEECH_OFF_APPLE,
  WAIN_AI_COPY.micDenied,
  WAIN_AI_COPY.noMic,
  WAIN_AI_COPY.micBusy,
  // The free call that rang out: the microphone's own prompt, never answered.
  WAIN_AI_COPY.noAnswer,
]);

/* The detection, the typings and the locale live in lib/speech, because the
   launcher's tap starts the engine too (wain-ai-bus) and a second copy of ar-KW
   is a second copy that can lose it. The orchestration below — ring-back,
   silence, six phases — is this file's alone and stays here. */

type Props = {
  /**
   * Bumped by the launcher on every tap. Not a boolean, because the second
   * call of a session has to start from a component that is already mounted —
   * a flag that is already `true` says nothing has changed.
   */
  startSignal: number;
  /** Lets the launcher — which stays behind in the static chunk — pulse, mouth
   *  the words, and set aria-expanded without knowing how a call works. */
  onPhase: (phase: Phase) => void;
};

/** Which agent holds the job on a call with this persona (lib/agent-job.ts). */
const jobAgentOf = (persona: CallPersona): JobAgent => (persona === "salem" ? "salem-call" : "shouq-call");

/** The widget's door for background the agent reads and never answers. It
 *  listens only with `allow-events` on the element, and passes it on only
 *  while a conversation is open (read out of 0.19.0). */
const CONTEXT_EVENT = "elevenlabs-agent:contextual-update";

/** What the widget's SDK hands `onConversationCreated`: the one handle on a
 *  session that can end it once the widget is no longer on the sheet. */
type WidgetConversation = { endSession?: () => unknown };

/**
 * What the widget's server told it went wrong, read where the widget writes
 * it, and whether that is the refusal for credits.
 *
 * The error text only, never the whole root: the root holds the conversation
 * too, and a caller who typed «I've run out of credits on my phone» ended a
 * healthy call (review of 7 October, on the real 0.19.0 bundle). The widget
 * writes a server error into `.text-base-error`; its dialog, used when the
 * transcript is off, is caught by the bracketed code, which only the server's
 * own reason carries.
 */
function widgetError(root: ShadowRoot): { blocks: string[]; quota: boolean } {
  const blocks = Array.from(root.querySelectorAll(".text-base-error"), (n) => n.textContent ?? "");
  return { blocks, quota: isQuotaRefusal(blocks.join(" ")) || /\[quota_exceeded\]/i.test(root.textContent ?? "") };
}

/**
 * Whoever the call is with, in front of the sun, the way every place stands
 * (23 December). On every screen of the sheet: the last two had no face, so a
 * call that ended or failed left a sentence alone in the middle of an empty
 * page.
 */
function Portrait({ persona, small = false, breathing = false, children }: { persona: CallPersona; small?: boolean; breathing?: boolean; children?: ReactNode }) {
  return (
    <span className={`relative mx-auto grid shrink-0 place-items-center ${small ? "size-20" : "size-28 sm:size-32"}`}>
      {/* The halo breathes in place (`animate-pulse`) instead of `animate-ping`,
          which scaled it to 2× and laid it over the headline under the face. */}
      {breathing && <span className="absolute -inset-9 animate-pulse rounded-full bg-coral-100 motion-reduce:animate-none" />}
      <span className={`absolute rounded-full bg-coral-100 ${small ? "-inset-3.5" : "-inset-5"}`} />
      {/* eslint-disable-next-line @next/next/no-img-element -- static export, no image optimiser */}
      <img
        src={FACES[persona].big}
        alt=""
        aria-hidden="true"
        width={384}
        height={384}
        decoding="async"
        // His big picture is drawn nowhere else, so it is still on its way when
        // the call opens: the small one the page already has stands in for it.
        style={persona === "salem" ? { backgroundImage: `url(${FACES.salem.small})` } : undefined}
        className="relative size-full rounded-full bg-cover object-cover ring-4 ring-white"
      />
      {children}
    </span>
  );
}

/** End a session without letting its own refusal reach the page. */
function endQuietly(conversation: WidgetConversation | null): void {
  try {
    void Promise.resolve(conversation?.endSession?.()).catch(() => {});
  } catch {
    /* already gone */
  }
}

export default function WainAiCall({ startSignal, onPhase }: Props) {
  const router = useRouter();
  // Where the caller is, for the bar after a free call's answer: it belongs to
  // the page the answer landed on, and goes when the caller leaves that page.
  const pathname = usePathname();
  /**
   * The rows شوق answers from — live, the same ones every listing renders.
   *
   * This is the whole of «full dynamic». The tool results below have always
   * claimed to run «the same search the page runs (same index, same limit)»,
   * and they did not: they built an index from `@/lib/places`, the build-time
   * snapshot, while /search, /explore and every place page render
   * `usePlaces()`. Identical until an admin touches anything, and then شوق is
   * describing the previous deploy's catalogue to somebody looking at this
   * one — she cannot find a place that was added, still finds one that was
   * unpublished, and reads out the old name of one that was renamed.
   *
   * `usePlaces` is one query shared across every component that calls it, so
   * this costs nothing beyond what the page already paid, and it is only ever
   * reached from inside this lazily-loaded chunk — the launcher in the root
   * layout still imports no place data.
   */
  const { places } = usePlaces();
  // For the job's place names, read when the line opens — an effect that does
  // not otherwise re-run when the rows arrive.
  const placesRef = useRef(places);
  placesRef.current = places;
  // Read at the moment it is needed, like the persona below.
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  // The page a free call's answer was pushed from, until the page it was
  // pushed to arrives — see the bar's effect below.
  const barFrom = useRef<string | null>(null);
  // The bar's own × took it, rather than the caller leaving its page — see
  // the focus effect below.
  const barShutRef = useRef(false);
  const [phase, setPhase] = useState<Phase>("idle");
  /**
   * Is THIS call the agent's? The build says whether there is an agent at all;
   * each dial asks whether it is worth trying (lib/agent-health.ts). A device
   * that met a refusal for credits gets the free call — the phone's own
   * recogniser and our search — instead of a widget that will only say no.
   */
  const [agentMode, setAgentMode] = useState(WAIN_AI_ANY_AGENT_ENABLED);
  // The same, for the dial timeout, which fires from a closure made before the
  // state had settled.
  const agentModeRef = useRef(WAIN_AI_ANY_AGENT_ENABLED);
  // This sheet showed a refusal for credits: its «اتصل مرة ثانية» promises the
  // guide, so that redial is the free call however long the screen stayed up.
  const refusedRef = useRef(false);
  const [transcript, setTranscript] = useState("");
  const [errorText, setErrorText] = useState("");
  const [seconds, setSeconds] = useState(0);
  const [agentReady, setAgentReady] = useState(false);
  const [agentFailed, setAgentFailed] = useState(false);
  /**
   * Agent mode only: has the widget actually STARTED a call, as opposed to
   * merely being on the page?
   *
   * This is the defect behind «she didn't hear my voice, and nothing told me».
   * The sheet used to declare «متصل — قول وش تبي» the instant the
   * `<elevenlabs-convai>` element mounted. But mounting it connects nothing:
   * the agent's widget config is `variant: full`, `default_expanded: false`,
   * carries a terms notice, and waits for the visitor to press its own
   * «بدء مكالمة» — and only THEN asks for the microphone and opens a session.
   * So a caller obeyed the sheet, spoke to a widget that was not listening,
   * and got silence from an interface that had just said she was on the line.
   *
   * The widget's `startSession` awaits its terms gate and then dispatches
   * `elevenlabs-convai:call` (read out of the published 0.18.1 bundle), so
   * that event — and only that event — is «the call is starting». The test
   * stub used to fire it from `connectedCallback`, at mount, which is exactly
   * why no test ever saw the gap: it made «mounted» and «started» the same
   * moment, so the suite pinned the bug in place.
   */
  const [started, setStarted] = useState(false);
  /**
   * Agent mode only: has this call's line actually OPENED?
   *
   * `started` is the widget's call event, and the widget dispatches that
   * before it asks its SDK for a session at all (read out of 0.19.0: the
   * event, then startSession). The sheet said «متصل», played the two rising
   * notes and ran its clock from the event — so on a slow line a caller was
   * told she was on the line, spoke, and was heard by nothing, and a line
   * that was then refused had already been announced as connected (measured
   * 11 November on the real bundle with the server a second and a half slow:
   * «متصل · ٠٠:٠٠», the notes and «على الخط — كلّمها عادي» throughout the
   * wait). The event was the finest signal the widget dispatches; it is not
   * the finest the page can see. The SDK's onConnect, which the widget leaves
   * to the page, fires once the server has answered — the callback
   * sessionOpenRef is set from. So `started` ends the «اضغط بدء مكالمة»
   * prompt, and the word, the notes, the clock and the invitation to speak
   * wait for this.
   */
  const [lineOpen, setLineOpen] = useState(false);
  /**
   * The widget ended the call on its own — the agent's end_call, the server's
   * limit on a call's length, or the caller's own إنهاء inside the widget.
   *
   * Nothing tells the sheet so: 0.19.0 dispatches no end event, and startSession
   * overwrites any callback the page passes in. What the widget does in all three
   * cases is take its red إنهاء away, bring back its بدء مكالمة and keep its
   * rating on screen (measured on the real bundle, 8 October). The sheet reads
   * that change — see the observer below. The widget is LEFT on the sheet: its
   * rating is the widget's, and removing it would remove the one place the caller
   * can rate the call.
   */
  const [endedByWidget, setEndedByWidget] = useState(false);
  // The same, for the handlers that decide from it at the moment they run.
  const endedByWidgetRef = useRef(false);
  endedByWidgetRef.current = endedByWidget;
  /**
   * Every call event the widget sends — a redial from its own Start included —
   * so a wait that belongs to one line starts again for the next (LINE_OPEN_MS).
   */
  const [callEvents, setCallEvents] = useState(0);
  /**
   * Every dial placed from this sheet. A redial over a call the widget has
   * already ended starts from «live», where nothing else the dial changes would
   * tell the widget's mount below to put a fresh widget in the emptied slot.
   */
  const [dials, setDials] = useState(0);
  /**
   * Whether this call's إنهاء has been seen, so the widget is connected. Only
   * after that does its بدء مكالمة count as an end: right after the call event the
   * widget still shows its start control while its consent sheet closes, and on
   * a slow connection for longer. A ref, because the observer reads it from its
   * own callback.
   */
  const connectedRef = useRef(false);
  /**
   * The caller has pressed something in the widget before the call started —
   * its Start, which opens its consent sheet. The box waits for Start at a
   * compact 11rem, and the consent sheet, drawn inside it, is taller: its
   * heading «قبل ما تبدأ» and the first lines of what the caller was agreeing
   * to were cut off above the box, at every width (8 October, measured on the
   * real widget with the live terms). From that tap the box takes the size it
   * has once the call is up.
   */
  const [reached, setReached] = useState(false);
  // The widget's Start is the only way forward and nothing on the sheet can press
  // it (it sits behind the widget's own consent gate). A caller who never sees it
  // used to wait on «اضغط بدء مكالمة» for ever — nothing times out after `live`.
  const [startHint, setStartHint] = useState(false);
  // What the widget has drawn while its call has not started — see widgetView.
  const [view, setView] = useState<WidgetView>("none");
  /**
   * What شوق just did to the screen, in the caller's own words.
   *
   * She drives the interface — `show_places` navigates, `open_place` opens a
   * profile — and the caller was told none of it. The sheet is full screen, so
   * the page she is changing is entirely BEHIND it: the results swapped, the
   * route changed, and the only account of it was شوق saying so out loud,
   * which a caller who has the volume down or is deaf to her never gets.
   *
   * This is the one kind of feedback the component can give honestly, because
   * unlike «is she speaking» it is OUR code doing the thing — the tool handler
   * below has the count and the name in hand at the moment it returns them to
   * her. Cleared on every fresh dial so a new call never opens showing what
   * the last one did.
   */
  const [lastAction, setLastAction] = useState("");
  /**
   * The last thing she DID to the page, for the ended screen's recap. Not
   * `lastAction`, which also says a tool call that changed nothing: a failed
   * open_place after a successful one left «ما لقيت هالمكان» as the recap of a
   * call that had opened a place, beside a «رسّلها للربع» for that very place
   * (2 December's call-centre scan, C38). On the call the failure is still said.
   */
  const [lastDone, setLastDone] = useState("");
  // The place her last tool put on screen, for «رسّلها للربع» when she hangs
  // up — the one thing a call is for, one tap from the end of it.
  const [lastSlug, setLastSlug] = useState<string | null>(null);
  /** What she last searched for, for «كمّل مع سالم» on the last screen: the
   * same question, typed, with him — switching used to mean starting over. */
  const [lastQuery, setLastQuery] = useState<string | null>(null);
  /** Whether the call began in his chat, which is where «رجوع لسالم» goes back
   *  to. From his card on her call centre there is nothing to go back to. */
  const [fromHisChat, setFromHisChat] = useState(false);
  /** What was asked on the line that is up, for the list of recent calls. Not
   *  `lastQuery`, which outlives a line the caller redials from the widget. */
  const askedRef = useRef<string | null>(null);
  /** The six keys (CallKeys), once their file is here. */
  const [Keys, setKeys] = useState<typeof import("@/components/CallKeys").default | null>(null);
  /**
   * Whose call this is: her agent or his. The tap that asked for the call says
   * which (takeRequestedPersona in startCall); a redial from the sheet keeps it.
   * There is no switch mid-call — each persona has its own agent, and a call
   * never changes hands. This component never unmounts (see Props.startSignal
   * above), so the state outlives the call and startCall() sets it afresh.
   */
  const [persona, setPersona] = useState<CallPersona>("shouq");
  const personaRef = useRef<CallPersona>("shouq");
  personaRef.current = persona;
  /** This persona's words for the sheet, read in render. Callbacks read
      `callCopy(personaRef.current)` at the moment they speak. */
  const copy = callCopy(persona);
  /** Whether this call's agent has been told the job it was handed. */
  const toldRef = useRef(false);
  /**
   * Which call a widget session belongs to: bumped by every teardown, read by
   * the session when its call event arrives, so a line that opens after the
   * caller has hung up knows it is not this sheet's any more.
   *
   * Hanging up removes the widget, and the widget's own cleanup ends only a
   * conversation it has already stored, which it does after the session has
   * started. A hang-up while the line was still opening — after Start and
   * «قبول», before the server answered — ended nothing: the session opened
   * with no sheet, streamed the microphone and ran her tools on the page
   * (measured on the real 0.19.0 bundle with a slow mock server: 141 audio
   * chunks after the hang-up, and a show_places that moved the page).
   *
   * What this does not reach, read from the bundle and not measured: on a
   * device's first call the widget waits on its visitor id before it
   * dispatches the call event, and a hang-up inside that wait leaves the event
   * on an element that has left the page. The listener is on `window`, which
   * never hears it, so that session has no handle here. The widget's own
   * «إنهاء» pressed while it is still connecting has the same fault in 0.19.0.
   */
  const sessionToken = useRef(0);
  /** This call's conversation, once the SDK has made it. */
  const conversationRef = useRef<WidgetConversation | null>(null);
  /**
   * Whether this call's session actually opened (the SDK's onConnect). The
   * widget draws its إنهاء while it is still connecting, so a line refused
   * before it opened took إنهاء away again exactly as an end does, and the
   * sheet said «انتهت المكالمة · ٠٠:٠٠» over a call that never happened, with
   * only the widget's own English error saying why (measured on the real
   * 0.19.0 bundle, a socket closed before the server's metadata).
   */
  const sessionOpenRef = useRef(false);
  /**
   * The server said this call reached its limit on a call's length — in its
   * own code for it, read off the event as it arrives (the SDK's
   * onIncomingEvent, which the widget also leaves to the page). The widget
   * shows that end and a line that dropped with an error in exactly the same
   * way, and only one of the two is a call that ended: see the end observer.
   */
  const lengthLimitRef = useRef(false);
  /**
   * What the widget's error blocks held while the call was still up. The
   * class is not only a line going down: a file the caller attached and the
   * provider refused is written in it mid-call («Failed to fetch», measured on
   * the real bundle), and so is a tool of hers that failed when the widget is
   * set to show tool status. Only error text that arrives WITH the end is the
   * end's.
   */
  const errorsUpRef = useRef<string[]>([]);

  /**
   * Whether شوق's mouth moves — only when we actually KNOW she is speaking.
   *
   * It used to be `live || answering`, and the comment here argued correctly
   * that a face mouthing words at a ringing phone «is the interface telling a
   * small lie». It then told a larger one: `live` is the state where she is
   * LISTENING, and in agent mode it is the whole call. Measured on a built
   * agent-mode export — 2 of 2 faces carried `shouq--talking` from the moment
   * the call connected, for as long as it lasted, over a widget that had not
   * said a word.
   *
   * And nothing here can know better. The widget keeps `isSpeaking` and `mode`
   * inside its own Preact state and dispatches exactly one custom event,
   * `elevenlabs-convai:call` — checked by reading the published 0.18.1 bundle,
   * rather than by hoping. So there is no
   * signal to animate from, and an animation that is always on carries no
   * information while looking exactly like one that does.
   *
   * `answering` is the one state that is genuinely «she is producing speech»,
   * and it exists only in local mode. Agent mode gets the widget's own
   * volume-reactive orb in the slot below, which is driven by the audio it can
   * actually hear. She blinks throughout either way — that is being present.
   */
  const talking = !agentMode && phase === "answering";
  /* Hoisted from just above the render. Two effects start work on it now —
     the widget bundle and the search index — and both sit higher up the file
     than the line that used to declare it. */
  const dialling = phase === "ringing" || phase === "live";

  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const slotRef = useRef<HTMLDivElement>(null);
  // The dialog itself, focused when it opens — see the effect on `open`.
  const panelRef = useRef<HTMLDivElement>(null);
  const answerTimer = useRef<number | null>(null);
  // Stops the ring-back. Held in a ref rather than state because it has to be
  // callable from cleanup, from every failure path, and from the moment the
  // call connects — none of which should wait for a render.
  const stopRing = useRef<(() => void) | null>(null);
  const ringStartedAt = useRef(0);
  // Gives up on a call that never connects — see DIAL_TIMEOUT_MS.
  const dialTimer = useRef<number | null>(null);
  // Which microphone probe is the current call's — see checkMic().
  const micProbe = useRef(0);
  // The transcript as of the last result event, so onend can act on what was
  // actually heard even when the final-result event never fires.
  const heardRef = useRef("");

  // The phase as of right now, for the handlers that have to *decide*
  // something from it. Reading it inside a setPhase updater would be the
  // obvious way and the wrong one: React is free to run an updater more than
  // once, so a tone or a haptic in there fires twice.
  const phaseRef = useRef<Phase>(phase);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  // Silencing the ring and giving up on the ring are the same event seen from
  // two sides: every path that stops the ring-back — connecting, failing,
  // hanging up — is a path where the call is no longer dialling, so the
  // give-up timer belongs here rather than at each of those call sites.
  const silenceRing = useCallback(() => {
    stopRing.current?.();
    stopRing.current = null;
    if (dialTimer.current !== null) {
      window.clearTimeout(dialTimer.current);
      dialTimer.current = null;
    }
  }, []);

  /* ---- the call is over -------------------------------------------------- */
  /** Tear down whatever the call was using. Safe to call twice. */
  const teardown = useCallback(() => {
    micProbe.current++;
    // A session still opening finds out it is no longer this sheet's
    // (sessionToken); one already open is ended here as well as by the
    // widget's own cleanup, which ends the same session twice harmlessly.
    sessionToken.current++;
    endQuietly(conversationRef.current);
    conversationRef.current = null;
    silenceRing();
    recRef.current?.abort();
    recRef.current = null;
    if (answerTimer.current !== null) {
      window.clearTimeout(answerTimer.current);
      answerTimer.current = null;
    }
  }, [silenceRing]);

  /**
   * Was there a call in progress to end? Not one the widget has already ended:
   * the sheet stays «live» under it so the widget's rating stays on screen, and
   * a hang-up tone, a privacy link that opens beside the call, or a red button
   * over it all treated a call that was over as one that was not (2 December's
   * call-centre scan, C29).
   */
  const inCall = (p: Phase) =>
    p === "ringing" || p === "answering" || (p === "live" && !endedByWidgetRef.current);

  /**
   * The red button. Hangs up and stays, showing how long it lasted — that
   * summary is the point of pressing it deliberately.
   */
  const endCall = useCallback(() => {
    const was = phaseRef.current;
    teardown();
    setTranscript("");
    setErrorText("");
    if (inCall(was)) {
      haptic("tap");
      hangup();
      setPhase("ended");
    } else {
      setPhase("idle");
    }
  }, [teardown]);

  /**
   * The × and Escape. Both mean "get me out", so they hang up *and* close —
   * one press, out, with the tone that says the line is down. Leaving a
   * dialog open after Escape is the thing screen-reader users are entitled
   * not to have happen. Escape is the full sheet's key only: on the bar
   * («answered») it is a key in /search's own search box, which clears the
   * query, and one press must not take the bar down with it (C20). The bar
   * keeps its ×.
   */
  const closeSheet = useCallback(() => {
    const was = phaseRef.current;
    teardown();
    if (inCall(was)) {
      haptic("tap");
      hangup();
    }
    setTranscript("");
    setErrorText("");
    setSeconds(0);
    setPhase("idle");
  }, [teardown]);

  useEffect(() => {
    if (phase === "idle" || phase === "answered") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeSheet();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, closeSheet]);

  /* ---- the call timer ----------------------------------------------------- */
  // Ticks only while connected. The elapsed value is derived from a start
  // timestamp rather than counted up, so a tab that was backgrounded — where
  // timers are throttled to once a minute — comes back showing the real
  // duration instead of however many ticks it was allowed to run.
  //
  // In agent mode «connected» means this call's line has opened (lineOpen) —
  // not that the widget mounted, and not that its Start was pressed — so the
  // clock waits for that too. A clock running over a widget nobody has pressed
  // Start on, or over a line that is still opening, is the same lie as the
  // word «متصل» beside it. Nor one over a call the widget has already ended —
  // the clock stops where the call stopped (endedByWidget).
  const clockRunning = phase === "live" && (!agentMode || (lineOpen && !endedByWidget));
  useEffect(() => {
    if (!clockRunning) return;
    const startedAt = Date.now();
    setSeconds(0);
    const id = window.setInterval(() => {
      setSeconds(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [clockRunning]);

  /**
   * «مكالماتك الأخيرة» on her call centre (lib/call-log.ts): one line as the line
   * goes down, whoever put it down — the red button, the widget, or the free
   * call's own answer. The free call's words count from the moment they were
   * heard, so a hang-up before the answer still leaves the question to ask
   * again. A call that failed before anything was asked on it is not kept: there
   * was no call to go back to.
   *
   * «Answering» counts as up, not the clock alone: a caller who is quick is heard
   * while the sheet is still ringing out its first moments (RING_MIN_MS), and
   * that call goes from ringing straight to its answer.
   */
  const lineUp = clockRunning || phase === "answering";
  const lineWasUp = useRef(false);
  useEffect(() => {
    const was = lineWasUp.current;
    lineWasUp.current = lineUp;
    if (!was || lineUp) return;
    const asked = askedRef.current ?? (agentModeRef.current ? null : heardRef.current.trim() || null);
    if (phaseRef.current === "error" && !asked) return;
    logCall(personaRef.current, asked);
  }, [lineUp]);

  /**
   * A question on its way to where it is answered, from this sheet.
   *
   * Hers: /search, her answer card and the map. His: HIS chat, which answers the
   * question in his name — until 14 October his free call ended on her card too,
   * so a caller who had asked سالم was answered by شوق.
   */
  const sendToAnswer = useCallback(
    (q: string) => {
      const his = personaRef.current === "salem";
      // His chat is the page already when he is called from its header.
      const toOpenChat = his && pathnameRef.current.startsWith("/salem");
      // What was asked, for whichever agent the visitor turns to next; the
      // page the answer lands on writes the places it shows. Marked local: the
      // words were answered on this device and sent nowhere, so no agent is
      // told them (jobToTell). His chat, open on this page, keeps the job it
      // showed instead: a spoken «الثاني» then means the place it showed second,
      // and this write would have replaced those places with the one word
      // (14 October's handover sweep, #2).
      // A free call from anywhere else, held by his chat, keeps the list the
      // agent showed under the question it was for: the own question on his chat
      // is answered from that list («الثاني»), and an empty write here took the
      // list away before the chat could read it (review of 14 November,
      // WainAiCall 671). The stamp is kept, so the half hour is still the agent's.
      const held = readJob();
      const chatKeepsJob = toOpenChat && !!held && held.by === "salem-chat" && held.shown.length > 0;
      if (chatKeepsJob) {
        // Nothing written: the chat open on this page keeps the job it showed.
      } else if (his && held && held.shown.length > 0) {
        writeJob(held.by, {
          asked: held.asked,
          shown: held.shown,
          ranked: held.ranked,
          picked: held.picked,
          local: true,
          at: held.at,
        });
      } else {
        writeJob(jobAgentOf(personaRef.current), { asked: q, shown: [], local: true });
      }
      // A push to the page the caller is on remounts nothing, and his chat reads
      // `?q=` once, at mount, so the question was never asked (14 October). It is
      // handed to the open chat instead.
      if (toOpenChat) {
        window.dispatchEvent(new CustomEvent(SALEM_ASK_EVENT, { detail: { q } }));
      } else {
        // His question, heard on this device: marked own, so the chat answers it
        // there and does not send it to his agent (the privacy page says so).
        router.push(his ? salemHandoff(q, undefined, true) : `/search?q=${encodeURIComponent(q)}`);
      }
    },
    [router]
  );

  /* ---- local mode: listen, then answer ------------------------------------ */
  const finishWith = useCallback(
    (spoken: string) => {
      const q = spoken.trim();
      recRef.current = null;
      silenceRing();
      if (!q) {
        setErrorText(WAIN_AI_COPY.noSpeech);
        setPhase("error");
        return;
      }
      haptic("success");
      setPhase("answering");
      // The visitor asked out loud, so the answer speaks too: turn the voice
      // on (quietly — the page's own summary is the reply) and let the page
      // show the matching places. The page speaks, which is why the sheet
      // stepping aside here is not her stopping.
      setVoiceEnabled(true, { greet: false });
      // Hand the question across so she can repeat what she heard and answer
      // without the typing debounce. Session storage rather than a query
      // parameter: ?q= is shared and bookmarked, and this is about one spoken
      // moment, not part of the search. His chat echoes the question as the
      // visitor's own line, so it needs no handover.
      if (personaRef.current !== "salem") {
        try {
          sessionStorage.setItem("wain:asked", q);
        } catch {
          /* private mode — she just answers without the echo */
        }
      }
      askedRef.current = q;
      setLastQuery(q);
      setLastAction(`${WAIN_AI_COPY.didSearch} «${q}»`);
      setLastDone(`${WAIN_AI_COPY.didSearch} «${q}»`);
      // Where the push below leaves from, for the bar to wait out (barFrom).
      barFrom.current = pathnameRef.current;
      sendToAnswer(q);
      answerTimer.current = window.setTimeout(() => {
        answerTimer.current = null;
        // Not idle: the call waits for the next question as a bar over the
        // results (see Phase). The full sheet would hide the answer it just
        // found, and closing outright meant a walk back to the call button per
        // question.
        setPhase("answered");
        setTranscript("");
      }, ANSWER_MS);
    },
    [sendToAnswer, silenceRing]
  );

  const startListening = useCallback(() => {
    // The tap on the launcher may already have started the engine — see
    // `startLocalRecognition`, which exists because WebKit starts recognition
    // only inside the gesture. «اتصل مرة ثانية» is a tap inside this sheet,
    // so that path still starts its own, in its own gesture.
    const pre = takeLocalRecognition();
    const rec = pre?.rec ?? getRecognition();
    if (!rec) {
      // No speech input in this browser — the search box is the same brain
      // with typed input, so go there rather than dead-ending. Her call goes
      // to her results page, where the box is; his is called from his chat,
      // and it stays on the chat, where the box is too (C21, 15 October).
      silenceRing();
      setVoiceEnabled(true, { greet: false });
      if (personaRef.current !== "salem") router.push("/search");
      setErrorText(WAIN_AI_COPY.unsupported);
      setPhase("error");
      return;
    }
    heardRef.current = "";
    // Only the recogniser this call owns may end this call — see onerror.
    const mine = () => recRef.current === rec;
    // Whether the engine has started listening on this call: an audio-capture
    // error after that is a microphone that went away, not one never found.
    let engineStarted = false;
    // Nothing but the engine's own `onend` used to end a live call, and an
    // engine that never decides the caller has finished left the sheet
    // listening for ever — «she doesn't answer». Stop it after a silence, and
    // after a fixed while whatever is happening; `onend` then answers with
    // what was heard, exactly as when the engine ends it itself. Armed from
    // the moment the ENGINE starts, not from «متصل»: the sheet rings for
    // RING_MIN_MS after an engine that was already listening, and the caps
    // used to start after that wait, so the microphone was open longer than
    // the numbers said.
    let capsArmed = false;
    const armCaps = () => {
      if (capsArmed) return;
      capsArmed = true;
      window.setTimeout(() => {
        if (mine() && !heardRef.current) rec.stop();
      }, SILENCE_MS);
      window.setTimeout(() => {
        if (mine()) rec.stop();
      }, LISTEN_MAX_MS);
    };
    const handlers = {
      // The call connects when the engine starts listening, not when the
      // button was tapped: everything between the two is the microphone
      // prompt, and that is exactly the part the ring-back is covering.
      onstart: () => {
        if (!mine()) return;
        engineStarted = true;
        armCaps();
        // The engine the tap started can be listening before this sheet has
        // even drawn (a microphone granted on an earlier visit asks nothing),
        // and a call that is «connected» before it has rung does not read as
        // a call. A real phone rings at once; so does this one, briefly.
        const wait = RING_MIN_MS - (Date.now() - ringStartedAt.current);
        if (wait > 0) {
          window.setTimeout(() => {
            if (mine() && phaseRef.current === "ringing") handlers.onstart();
          }, wait);
          return;
        }
        silenceRing();
        connected();
        haptic("success");
        setPhase("live");
      },
      onresult: (e: Parameters<NonNullable<SpeechRecognitionLike["onresult"]>>[0]) => {
        if (!mine()) return;
        const text = transcriptOf(e);
        heardRef.current = text;
        setTranscript(text);
      },
      onerror: (e: { error: string }) => {
        // Only the recogniser this call owns may end this call. `onstart` and
        // `onend` both checked that; this did not, and the asymmetry was the
        // bug. Hanging up abort()s the engine, and an engine reports an abort
        // asynchronously — a tick or two after teardown() has already moved on —
        // so the previous call's death landed on whatever was on screen by then:
        //
        //   · press the red button, and «ما سمعناك» replaced the ended call and
        //     its duration, as though the hang-up had been a failure;
        //   · press «اتصل مرة ثانية» quickly and the old error nulled out the new
        //     recogniser's handle, so the new call's onstart no longer recognised
        //     itself, and the call rang until the caller gave up.
        if (!mine()) return;
        // An abort we did not cause still is not a failure to report: the engine
        // fires onend straight after, and that path answers with what was heard.
        if (e.error === "aborted") return;
        recRef.current = null;
        silenceRing();
        setErrorText(
          errorCopy(e.error, callCopy(personaRef.current).callFailed, engineStarted || document.visibilityState === "hidden")
        );
        setPhase("error");
      },
      // Engines end recognition on their own after a pause — that IS the
      // "done talking" signal, so act on whatever was heard by then.
      onend: () => {
        if (mine()) finishWith(heardRef.current);
      },
    };
    recRef.current = rec;
    if (pre) {
      if (pre.failed) {
        recRef.current = null;
        silenceRing();
        setErrorText(callCopy(personaRef.current).callFailed);
        setPhase("error");
        return;
      }
      pre.attach(handlers);
      return;
    }
    rec.lang = speechLang();
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onstart = handlers.onstart;
    rec.onresult = handlers.onresult;
    rec.onerror = handlers.onerror;
    rec.onend = handlers.onend;
    try {
      rec.start();
    } catch {
      recRef.current = null;
      silenceRing();
      setErrorText(callCopy(personaRef.current).callFailed);
      setPhase("error");
    }
  }, [router, finishWith, silenceRing]);

  /* ---- agent mode: the ElevenLabs call ------------------------------------ */

  // The agent can put places on the visitor's screen instead of only naming
  // them: its tool definition (docs/wain-ai-agent.md) calls show_places with
  // an Arabic query, and the search page renders the matching pins, names and
  // icons. Registered once, before the widget's bundle ever loads.
  //
  // What each tool RETURNS is spoken to, not just logged: the string goes back
  // to the model as the tool result, and the model generates one more turn
  // from it. Measured in the agent's own test runs, that turn came back empty
  // every time the result was a bare status («showing places for: …») — the
  // answer had been given before the call, the tool "succeeded", and there was
  // nothing left to say. So the caller heard the screen change and then
  // silence, which on a phone reads as a dropped line. The result now says, in
  // her own language, what is on the screen and that the caller is waiting:
  // the two things the post-tool turn exists to say.
  //
  // And it says what is ACTUALLY on the screen. The first version told her
  // «the matching places are on the map» whatever the query — including when
  // the search page was showing «ما لقينا شي», so she would cheerfully confirm
  // places that were not there. The result now runs the same search the page
  // runs (same index, same limit) and reports the count and the first names,
  // so she can name what the caller is looking at, or say plainly that the
  // words found nothing and try wider ones. open_place likewise checks the
  // slug against the catalogue before claiming a page opened: a slug she
  // misremembered used to navigate to a 404 and then tell her it worked.
  //
  // The index is built from the LIVE rows above, not from `@/lib/places`, and
  // rebuilt whenever they change — see the note on `places`. The search module
  // is still not a static import: this component is preloaded on hover of the
  // call button, and the engine belongs to a conversation that may never
  // happen.
  //
  // But it used to be fetched on the FIRST TOOL CALL, which is the one moment
  // it must not be. `show_places` runs while شوق is mid-sentence and the
  // visitor is listening; hanging a chunk fetch off it puts the network between
  // her question and her answer, on the flow whose tool replies all end «لا
  // تسكتين». It starts when the call does instead — there is nothing to do
  // during ring-back but wait — and the tool awaits a promise that is by then
  // already settled. One loader per `places` identity, so an admin edit still
  // rebuilds the index rather than answering from the old rows.
  //
  // The page orders its results with `answerOrder` (answer-order.ts) since 3
  // October, so this does too: «the same search the page runs» has to include
  // the order, or she names one place first and the screen another.
  const loadIndex = useMemo(() => {
    let pending: Promise<{
      mod: typeof import("@/lib/search");
      order: typeof import("@/lib/answer-order");
      index: import("@/lib/search").SearchIndex;
    }> | null = null;
    return () =>
      (pending ??= Promise.all([import("@/lib/search"), import("@/lib/answer-order")]).then(
        ([mod, order]) => ({ mod, order, index: mod.buildIndex(places) }),
        (err) => {
          // Forget a failure, as SalemChat does: a chunk that failed once on a
          // weak line during ring-back left every show_places in the call
          // answering with no count and no names.
          pending = null;
          throw err;
        }
      ));
  }, [places]);

  // The free call's answer needs the same two files on the page it lands on, and
  // they used to be asked for after the caller had finished speaking. Asked for
  // while it rings; the page builds its own index from them.
  useEffect(() => {
    if (agentMode || !dialling) return;
    void Promise.all([import("@/lib/search"), import("@/lib/answer-order")]).catch(() => {
      // The page asks again, and says so if it cannot.
    });
  }, [agentMode, dialling]);

  // And the six keys, for the call that finds out it cannot listen: a refusal
  // comes within moments of the tap, and the pad would otherwise arrive after
  // the words that point at it, and move them.
  const deaf = phase === "error" && CANNOT_LISTEN.has(errorText);
  useEffect(() => {
    if (Keys || (!dialling && !deaf)) return;
    let alive = true;
    import("@/components/CallKeys").then(
      (m) => alive && setKeys(() => m.default),
      () => {
        /* the screen keeps its other ways on, and the next one asks again */
      }
    );
    return () => {
      alive = false;
    };
  }, [Keys, dialling, deaf]);

  useEffect(() => {
    if (!agentMode || !dialling) return;
    void loadIndex().catch(() => {
      // The tool call retries and falls through to its generic wording.
    });
  }, [agentMode, dialling, loadIndex]);

  /**
   * Fifteen seconds on the ready screen with Start unpressed.
   *
   * A widget that has drawn something to press is pointed at again. One that
   * has drawn nothing has nothing to point at: without its agent's config —
   * offline, the provider unreachable, the agent removed — the widget renders
   * nothing at all (0.19.0 returns null with no config, and says why only in
   * the console). The sheet said «جاهزة — اضغط «بدء مكالمة»» and then nudged
   * at the button, over an empty box, for as long as the caller would wait:
   * hanging up was the only way out (measured 10 November on the real bundle
   * with its config request failed — an open root holding its template and
   * our style, no button, and nothing on the sheet after the nudge). That call
   * gets the line the other unreachable calls get, and its «اتصل مرة ثانية»
   * mounts a fresh widget, which asks for the config again.
   *
   * Any button, not the Start control by its label. Once the caller has
   * pressed Start the widget takes that control away and draws its consent
   * sheet («قبول», «إلغاء»), and a caller still reading it at this mark has
   * not failed to reach anyone. Measured through that sheet on the real
   * bundle, the root is never without a button once the config has arrived.
   * And not `reached`: a tap on the empty box sets that too.
   *
   * The cost is a line so slow that the config takes longer than this wait:
   * that call is given up where it would have come good, and the redial asks
   * again.
   */
  useEffect(() => {
    if (!agentMode || phase !== "live" || started) {
      setStartHint(false);
      return;
    }
    const t = window.setTimeout(() => {
      const root = slotRef.current?.querySelector("elevenlabs-convai")?.shadowRoot;
      if (root?.querySelector("button")) {
        setStartHint(true);
        return;
      }
      teardown();
      setErrorText(callCopy(personaRef.current).callFailed);
      setPhase("error");
    }, START_NUDGE_MS);
    return () => window.clearTimeout(t);
  }, [agentMode, phase, started, teardown]);

  // What the widget is showing before its call starts, so the sheet's words
  // name what is there (widgetView). Read as it changes: the config arriving
  // draws Start, and Start pressed draws the consent sheet in its place.
  useEffect(() => {
    const root = slotRef.current?.querySelector("elevenlabs-convai")?.shadowRoot;
    if (!agentMode || phase !== "live" || started || !root) return;
    const read = () => setView(widgetView(root));
    const observer = new MutationObserver(read);
    observer.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["aria-label"] });
    read();
    return () => observer.disconnect();
  }, [agentMode, phase, started, agentReady, persona, dials]);

  /**
   * A line that never opens is given up, after LINE_OPEN_MS from this call's
   * event — through teardown, so a line that opens after all finds a token that
   * is not its own and is ended there (onConnect below), never let back on.
   *
   * Read again when it fires, not trusted from when it was set. And not while
   * the page is hidden: the SDK's own wait can stall on an audio context that a
   * phone suspends in the background, and a caller back from another app for a
   * moment is not told the line failed for it. The wait starts over once the
   * page is seen.
   *
   * What it cannot reach: until the server's first message the SDK holds its
   * microphone stream and its socket, and the widget hands the page no
   * conversation to end (0.19.0, read and not measured). So after this the sheet
   * says «ما قدرنا نوصلك» while the browser's microphone light can stay on
   * until the server closes that socket. Releasing them would mean wrapping the
   * page's WebSocket to close this attempt's socket, which is not done here.
   */
  useEffect(() => {
    if (!agentMode || phase !== "live" || !started || lineOpen || endedByWidget) return;
    const token = sessionToken.current;
    let timer: number | null = null;
    const onShown = () => {
      if (document.visibilityState === "hidden") return;
      document.removeEventListener("visibilitychange", onShown);
      timer = window.setTimeout(giveUp, LINE_OPEN_MS);
    };
    function giveUp() {
      timer = null;
      if (token !== sessionToken.current || phaseRef.current !== "live") return;
      if (sessionOpenRef.current || refusedRef.current || endedByWidgetRef.current) return;
      if (document.visibilityState === "hidden") {
        document.addEventListener("visibilitychange", onShown);
        return;
      }
      teardown();
      setErrorText(callCopy(personaRef.current).callFailed);
      setPhase("error");
    }
    timer = window.setTimeout(giveUp, LINE_OPEN_MS);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onShown);
    };
  }, [agentMode, phase, started, lineOpen, endedByWidget, callEvents, teardown]);

  useEffect(() => {
    if (!agentMode) return;
    const register = (event: Event) => {
      // The widget only dispatches this once the visitor has pressed its Start
      // button and cleared its terms gate — it is the one honest «the call is
      // starting» signal there is. It comes again when the caller redials from
      // the widget's own Start after an end, on the same element.
      setStarted(true);
      // This line's own wait for it to open (LINE_OPEN_MS), from now.
      setCallEvents((n) => n + 1);
      // A call that has just begun is not over yet — see connectedRef. This is
      // also how a redial from the widget's own Start makes the sheet live again.
      connectedRef.current = false;
      // Nor open yet: onConnect below says when it is (sessionOpenRef, and
      // lineOpen for what the sheet says). Before the config check, so a call
      // event of any shape starts from closed. The two notes used to sound
      // here; they belong to the line opening and moved there with «متصل».
      sessionOpenRef.current = false;
      setLineOpen(false);
      lengthLimitRef.current = false;
      errorsUpRef.current = [];
      setEndedByWidget(false);
      const detail = (event as CustomEvent<{ config?: Record<string, unknown> }>).detail;
      if (!detail?.config) return;
      // Whose session this is, read now: by the time its line opens, the
      // caller may have hung up and dialled again (sessionToken).
      const token = sessionToken.current;
      // Whose grammar the tools speak in — read once, for this call. See agentSay.
      const say = agentSay(personaRef.current);
      // And whose job the places become.
      const agent = jobAgentOf(personaRef.current);
      // A new conversation — a redial from the widget's own Start included —
      // is told the job again once its line is open.
      toldRef.current = false;
      // Once its line is open, the agent is told the job the visitor brings
      // from the agent before — background it reads and never answers — so
      // the caller is not asked again what they just told the other one.
      //
      // Not when «إنهاء» appears: the widget draws that while still
      // connecting, and drops this event until its conversation is stored,
      // which is after the session has started (0.19.0; the first version sent
      // it at «إنهاء» and nothing arrived). The SDK's own onConnect — which
      // the widget leaves to the page — fires as the session starts, and the
      // widget stores the conversation in the microtasks after it, so a
      // zero-delay timeout lands after both.
      const config = detail.config as {
        onConnect?: (props: { conversationId: string }) => void;
        onConversationCreated?: (conversation: WidgetConversation) => void;
        onIncomingEvent?: (incoming: { type?: string; error_event?: { error_type?: string } } | null) => void;
      };
      // Every event the server sends passes here before the SDK acts on it —
      // a third callback the widget leaves to the page. Read for one thing:
      // the server's own code for a call that ran into its length limit, which
      // the widget then draws exactly as it draws a dropped line (see the end
      // observer). The same care as the two below: it must not throw.
      const theirsIncoming = config.onIncomingEvent;
      config.onIncomingEvent = (incoming) => {
        theirsIncoming?.(incoming);
        if (token !== sessionToken.current) return;
        if (incoming?.type === "error" && incoming.error_event?.error_type === "max_duration_exceeded") {
          lengthLimitRef.current = true;
        }
      };
      // The handle on this call's session, from the SDK, which calls this just
      // before onConnect — the widget leaves it to the page, as it does
      // onConnect. Nothing here may throw: a throw in either makes the SDK end
      // the session and the widget show an error.
      let conversation: WidgetConversation | null = null;
      const theirsCreated = config.onConversationCreated;
      config.onConversationCreated = (made) => {
        theirsCreated?.(made);
        conversation = made;
        if (token === sessionToken.current) conversationRef.current = made;
      };
      const theirs = config.onConnect;
      config.onConnect = (props) => {
        theirs?.(props);
        if (token === sessionToken.current) {
          sessionOpenRef.current = true;
          // A line redialled from the widget's own Start is a new call.
          askedRef.current = null;
          // The line is open: the sheet may say «متصل» now, and sound it.
          setLineOpen(true);
          connected();
        }
        window.setTimeout(() => {
          const el = slotRef.current?.querySelector("elevenlabs-convai");
          // The caller hung up while the line was opening, or the widget is
          // gone from the sheet: this session has nobody on it, so it ends
          // here — after the widget has stored it (see above), where the
          // widget's own cleanup had already run with nothing to end.
          if (token !== sessionToken.current || !el) {
            endQuietly(conversation);
            return;
          }
          if (toldRef.current) return;
          toldRef.current = true;
          const job = jobToTell(agent);
          if (!job) return;
          const nameOf = (slug: string) => placesRef.current.find((p) => p.slug === slug)?.nameAr;
          el.dispatchEvent(new CustomEvent(CONTEXT_EVENT, { detail: { message: jobContext(job, nameOf, say) } }));
        }, 0);
      };
      (detail.config as { clientTools?: Record<string, unknown> }).clientTools = {
        show_places: async ({ query }: { query?: string }) => {
          const q = (query ?? "").trim();
          if (!q) return "ما وصلت كلمات بحث — ما تغيّر شي على الشاشة.";
          // Before the await, not after: loading the index is the slow part,
          // and the sheet used to say nothing until it was over.
          setLastAction(`${WAIN_AI_COPY.searching} «${q}»…`);
          setLastQuery(q);
          askedRef.current = q;
          router.push(`/search?q=${encodeURIComponent(q)}`);
          let names: string[] = [];
          let total = -1;
          try {
            const { mod, order, index } = await loadIndex();
            const found = order
              .answerOrder(q, mod.search(q, index, { limit: 40 }), index, places)
              .hits.filter((h) => h.doc.kind === "place");
            total = found.length;
            names = found.slice(0, 3).map((h) => h.doc.title);
            const slugs = found.map((h) => h.doc.id.replace(/^place:/, ""));
            setLastSlug(slugs[0] ?? null);
            writeJob(agent, { asked: q, shown: slugs.slice(0, 8), ranked: slugs });
          } catch {
            // The page is still navigating and will show whatever it finds;
            // fall through to the generic wording rather than fail the call.
            writeJob(agent, { asked: q, shown: [] });
          }
          // Said to the caller, not to her: the same fact, in the sheet that
          // is covering the page it happened on. `countAr` and not a
          // hand-written «٧ مكان» — see place-kit, where this exact agreement
          // rule has now been got wrong by hand three separate times.
          // The names are the two she is about to read out, so the sheet and
          // her voice say the same thing.
          const done =
            total >= 0
              ? `${WAIN_AI_COPY.didSearch} «${q}» — ${countAr(total, PLACES_COUNT)}` +
                (names.length > 0 ? `: ${names.slice(0, 2).join("، ")}` : "")
              : `${WAIN_AI_COPY.didSearch} «${q}»`;
          setLastAction(done);
          setLastDone(done);
          if (total === 0) {
            return (
              `ما لقيت ولا مكان يطابق «${q}» — الشاشة الحين تقول «ما لقينا شي». ` +
              say(
                "قولي له بصراحة إن هالكلمات ما طلّعت شي، ورشّحي أقرب مكان من معرفتك، " +
                  "ونادي show_places مرة ثانية بكلمة أوسع (مثلاً «بحر» بدل «شاطئ هادي»). لا تسكتين.",
                "قول له بصراحة إن هالكلمات ما طلّعت شي، ورشّح أقرب مكان من معرفتك، " +
                  "ونادِ show_places مرة ثانية بكلمة أوسع (مثلاً «بحر» بدل «شاطئ هادي»). لا تسكت."
              )
            );
          }
          const summary =
            total > 0
              ? `${countAr(total, MATCHING_PLACES)} لـ «${q}» الحين على الخريطة قدام الزائر، أولها: ${names.join("، ")}. `
              : `الأماكن المطابقة لـ «${q}» الحين على الخريطة قدام الزائر. `;
          // One place, not the list. On 7 October a live call answered «بحر»
          // with two beaches and their descriptions before the map line, the
          // caller spoke over her at the fourth second, and the closing
          // question never came: on a phone line a list is the part nobody
          // hears the end of.
          return (
            summary +
            say(
              "اختاري منها مكان واحد بس يناسب طلبه، وقولي بجملة وحدة ليش وإنه على الخريطة قدامه، " +
                "وبعدها سؤال قصير يرجّع له الدور. لا تعدّدين أماكن. لا تسكتين.",
              "اختار منها مكان واحد بس يناسب طلبه، وقول بجملة وحدة ليش وإنه على الخريطة قدامه، " +
                "وبعدها سؤال قصير يرجّع له الدور. لا تعدّد أماكن. لا تسكت."
            )
          );
        },
        open_place: async ({ slug }: { slug?: string }) => {
          const s = (slug ?? "").trim();
          if (!/^[a-z0-9-]+$/.test(s)) {
            setLastAction(WAIN_AI_COPY.noPlace);
            return "ما لقيت مكان بهذا المعرّف — ما تغيّر شي على الشاشة.";
          }
          // The live rows, not `getPlace()` from the snapshot: a place
          // approved since the last deploy used to make her answer «ما فيه
          // مكان بالمعرّف» and refuse to navigate — to a page the visitor
          // could already see in the results behind her.
          const place = places.find((pl) => pl.slug === s);
          if (!place) {
            setLastAction(WAIN_AI_COPY.noPlace);
            return (
              `ما فيه مكان بالمعرّف (${s}) في قائمتك — ما تغيّر شي على الشاشة. ` +
              say(
                "تأكدي من الـ slug اللي في قاعدة المعرفة، أو حطي الأماكن على الخريطة بـ show_places بداله.",
                "تأكد من الـ slug اللي في قاعدة المعرفة، أو حط الأماكن على الخريطة بـ show_places بداله."
              )
            );
          }
          router.push(`/places/${s}/`);
          setLastAction(`${WAIN_AI_COPY.didOpen} «${place.nameAr}»`);
          setLastDone(`${WAIN_AI_COPY.didOpen} «${place.nameAr}»`);
          setLastSlug(s);
          // The place is what the call was about, when no search was.
          askedRef.current ??= place.nameAr;
          pickInJob(agent, s, place.nameAr);
          return (
            `صفحة «${place.nameAr}» (${s}) الحين مفتوحة قدام الزائر، فيها الوصف وأحسن وقت والخريطة. ` +
            say(
              "قولي له إنك فتحتيها، واسأليه سؤال قصير يرجّع له الدور. لا تسكتين.",
              "قول له إنك فتحتها، واسأله سؤال قصير يرجّع له الدور. لا تسكت."
            )
          );
        },
      };
    };
    window.addEventListener("elevenlabs-convai:call", register);
    return () => window.removeEventListener("elevenlabs-convai:call", register);
    // `places` is in here on purpose. The handlers close over the rows, so a
    // registration left in place across an admin edit would answer from the
    // rows as they were when the call started — the same staleness this
    // change is about, only narrower and therefore harder to notice.
  }, [agentMode, router, places, loadIndex]);


  /**
   * The bundle is `loadWidget()`'s job now, not this effect's.
   *
   * This used to inject the script itself and, if it found a tag with the right
   * src already there, set `agentReady` on the spot. That was true while this
   * was the only injector. The button now starts the same fetch on pointerdown
   * — which is the point, it is the whole bundle — so «a tag exists» became «a tag exists
   * and may be half-downloaded», and the call would have announced «متصل» over
   * a bundle still on the wire. One shared promise resolves when it has
   * actually loaded, and rejects once if it never does.
   */
  useEffect(() => {
    if (!agentMode || !dialling || agentReady || agentFailed) return;
    let alive = true;
    loadWidget()
      .then(widgetRuns)
      .then(
        (runs) => {
          if (!alive) return;
          if (runs) return setAgentReady(true);
          // A bundle this browser could not run will not run on the next dial
          // either, so that one is ours: the sheet says she is not available
          // here and the redial is the free call, as after a refusal for
          // credits.
          markWidgetBroken();
          refusedRef.current = true;
          setAgentFailed(true);
        },
        () => alive && setAgentFailed(true)
      );
    return () => {
      alive = false;
    };
  }, [agentMode, dialling, agentReady, agentFailed]);

  useEffect(() => {
    const slot = slotRef.current;
    if (!agentMode || !dialling || !agentReady || !slot) return;
    if (slot.childElementCount === 0) {
      const el = document.createElement("elevenlabs-convai");
      el.setAttribute("agent-id", agentIdFor(persona));
      // So it takes the job from the agent before (CONTEXT_EVENT). The same
      // switch lets the page type into the call; nothing here does.
      el.setAttribute("allow-events", "true");
      // The transport is the page's to say, not the dashboard's. The widget
      // takes WebRTC when the agent's widget config says `use_rtc`, and this
      // attribute outranks the config (read out of 0.19.0: the attribute, else
      // the config, else off). WebRTC asks for a room token and dials
      // wss://livekit.rtc.elevenlabs.io, which connect-src in public/.htaccess
      // does not name — the policy and test:widget-csp were both measured on
      // the WebSocket. So one switch in the dashboard would have failed every
      // call from the site, and nothing here would have said the cause was a
      // setting: served a config that asks for it (11 November, the real
      // bundle, a mock socket), the widget asked for the token, dialled
      // LiveKit, opened no session and sent no audio, and the sheet said «ما
      // قدرنا نوصلك» as it does for any line it cannot reach. Moving the call
      // to WebRTC is a change to this line, the policy and that suite together.
      el.setAttribute("use-rtc", "false");
      // No typed chat inside the call. The widget's «رسالة» opened a text-only
      // session that this sheet reported as a live call — «متصل», a running
      // clock, «على الخط» — and never saw end, because a chat's end control is
      // «إنهاء المحادثة» and the sheet reads «إنهاء» (measured on the real
      // 0.19.0 bundle; 2 December's call-centre scan, C5). The attribute outranks the
      // agent's config (0.19.0: text_input_enabled is text_only, else the
      // attribute, else the config). The cost: no typing during a voice call —
      // the same switch draws both. A dashboard switch to text_only would bring
      // the box back, and with it the 16px floor below.
      el.setAttribute("text-input", "false");
      // In the middle of our box, not in the corner of a page: the agent's own
      // setting is bottom-right, and in this box its card stood against one
      // side with the other half empty. The attribute outranks the config.
      el.setAttribute("placement", "bottom");
      // Deliberately NOT `default-expanded`. Rendered for real (the published
      // 0.18.1 bundle, this agent's own widget config, 390px): collapsed, it
      // is a compact card at the bottom with a big labelled «بدء مكالمة»
      // button, leaving this sheet's heading, hang-up button and privacy note
      // visible above it — which is exactly what the heading below points at
      // («تحت»). Expanded, it becomes a full chat panel that covers the middle
      // of the sheet, and the call control shrinks to an unlabelled phone
      // icon beside a text box. The first version of this fix set it, on the
      // theory that the button was hidden behind a launcher; it never was.
      // The caller gets a name for this call only, from here, and the widget
      // never goes looking for one. Two reasons, and either would do.
      //
      // Left without a `user-id`, the widget names the caller itself, after
      // the terms and before the call starts (read out of 0.19.0): it reads
      // `elevenlabs_convai_user_id` from localStorage and, on a device's first
      // call, computes one with FingerprintJS, keeps it there and sends it as
      // the session's user id. That is a device identifier, the same on every
      // later call, on a site whose /privacy says no tracking tool is used —
      // measured on the real bundle (11 November): two calls in one tab opened
      // with the one fingerprint, and it stayed in storage. Given an id, the
      // widget runs no fingerprint and keeps no id, so that sentence on
      // /privacy is true of a call too.
      //
      // And the read is unguarded. Safari with «Block All Cookies» throws on
      // any read of localStorage, so «قبول» did nothing and no call ever began
      // (8 October). That is when this attribute was first set — only where
      // the read threw, which left every other browser to the fingerprint.
      //
      // A fresh random id per call, from the browser's own random source
      // (lib/random-ids.ts, which has no Math.random behind it): it ties this
      // call to no other. A browser with no such source gets no attribute and
      // the widget's own behaviour, rather than a guessable id.
      try {
        el.setAttribute("user-id", randomUuid());
      } catch {
        /* no random source: see above */
      }
      slot.appendChild(el);
      // Her text box is the widget's own, 14px inside its shadow root —
      // measured on the real 0.19.0 bundle — and iPhone Safari zooms the page
      // into any field under 16px when it takes focus, and leaves the whole
      // call sheet zoomed (8 October). The root is open, so the floor the
      // site's own fields have goes in here: after the append, because the
      // widget renders into it on connect and a first render clears whatever
      // was there before it. With `text-input` off above the widget draws no
      // box today; this stays for the day the agent is switched to text_only,
      // which draws one whatever the attribute says.
      const floor = document.createElement("style");
      floor.textContent = "@media (pointer: coarse) { textarea, input { font-size: 16px !important; } }";
      el.shadowRoot?.appendChild(floor);
      // A fresh widget on a call that is already live (its slot was emptied under
      // it) has to be started again, so the sheet goes back to asking for that
      // until the widget's own call event says it has. Nothing reaches this
      // today: it was written for the mid-call voice switch, which emptied the
      // slot under a live call and went with the persona split (14 October).
      // The slot is emptied now only by startCall, which rings first, and by a
      // refusal for credits, which ends the call. Kept as a guard.
      if (phaseRef.current === "live") {
        setStarted(false);
        setLineOpen(false);
        setReached(false);
        // The widget is new, so nothing it showed before counts any more.
        setEndedByWidget(false);
        connectedRef.current = false;
      }
    }
    // The widget is mounted — but mounting is NOT the call connecting. It
    // still has to be started (and asks for the microphone then), so all this
    // does is stop the ring-back, which has nothing left to dial, and swap it
    // for the instruction to press Start. The «متصل» tone, the clock and the
    // word itself wait for the line to open (lineOpen).
    if (phaseRef.current !== "ringing") return;
    silenceRing();
    setPhase("live");
  }, [agentMode, dialling, agentReady, silenceRing, persona, dials]);

  /**
   * The widget takes away the control that was pressed: Start when it is
   * pressed (its consent sheet takes its place), «قبول» after that. A focused
   * control went with it, focus fell to the page's body behind the aria-modal
   * dialog, and stayed there as the call started — nothing else moves focus
   * while the phase is «live» throughout (measured on the real 0.19.0 bundle,
   * keyboard and mouse; 2 December's call-centre scan, C14). The dialog takes it back,
   * as it does when it opens. Never a control inside the widget: the obvious
   * one is its «إنهاء», where one more Enter hangs up.
   */
  useEffect(() => {
    const host = slotRef.current?.querySelector("elevenlabs-convai");
    const root = host?.shadowRoot;
    if (!agentMode || !dialling || !agentReady || !host || !root) return;
    const keep = () => {
      const held = document.activeElement;
      // Focus inside the widget reads as its host; the host with nothing
      // focused inside it is focus that has been lost.
      const lost = !held || held === document.body || (held === host && !root.activeElement);
      if (lost) panelRef.current?.focus({ preventScroll: true });
    };
    const observer = new MutationObserver(keep);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [agentMode, dialling, agentReady, persona, dials]);

  /**
   * The account out of credits, read where the widget writes it.
   *
   * 7 October: the account ran dry on the live site, and the widget took the
   * refusal into its own panel — «[quota_exceeded] You've run out of credits»,
   * in English — and told the page nothing (0.19.0 dispatches one event, the
   * call event, before the session opens). So the sheet kept saying «على
   * الخط» over a call that had already been refused. Its shadow root is open,
   * so the refusal is read off the text it renders; the widget goes, the sheet
   * says so, and this device skips the agent for a while — the redial is the
   * free call (lib/agent-health.ts).
   */
  useEffect(() => {
    const root = slotRef.current?.querySelector("elevenlabs-convai")?.shadowRoot;
    if (!agentMode || !dialling || !agentReady || !root) return;
    const check = () => {
      // The widget's error text only, never the whole root — see widgetError.
      if (!widgetError(root).quota) return;
      observer.disconnect();
      markAgentUnavailable();
      refusedRef.current = true;
      slotRef.current?.replaceChildren();
      teardown();
      setErrorText(callCopy(personaRef.current).agentUnavailable);
      setPhase("error");
    };
    const observer = new MutationObserver(check);
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    check();
    return () => observer.disconnect();
  }, [agentMode, dialling, agentReady, started, persona, teardown]);

  /**
   * The widget's own end, read where it draws its controls (see endedByWidget).
   *
   * Two steps, and the first is what keeps it from crying wolf: a start control
   * counts as an end only once this call's إنهاء has been seen (connectedRef).
   * A إنهاء back on the widget is the other way round — a redial from the
   * widget's own Start, which makes the sheet live again.
   *
   * And an end needs a session that opened (sessionOpenRef). Its إنهاء gone
   * before that is the line refused at connect, and it gets the failure
   * line the other unreachable calls get, not a call of ٠٠:٠٠ that «ended».
   * Decided a moment later and read again then, not in the observer itself
   * (REFUSAL_SETTLE_MS): a refusal for credits is the same refusal at connect,
   * and it must win — its own line, and the memory that sends the next call to
   * the free one (refusedRef).
   *
   * And an end is not a line that went down. When the server drops an open
   * line with an error — a socket closed with anything but the ordinary code —
   * the widget brings its Start back exactly as it does for an end, and
   * writes the server's reason, in English, into its error block. The sheet
   * read the control and said «انتهت المكالمة · ٠٠:٠٤», as if somebody had
   * hung up (measured 10 November: «حدث خطأ Internal server error» in the
   * widget under that line). That call gets the failure line and «اتصل مرة
   * ثانية». The error block alone cannot decide it: the server's limit on a
   * call's length is written into the same block, and that one IS an end,
   * with the widget and its rating left on the sheet (8 October) — so the
   * limit is known by the server's own code for it (lengthLimitRef), never by
   * its English. Nor is everything in that block the end's: what was written
   * there while the call was up is set aside (errorsUpRef). The refusal for
   * credits is written there too and keeps its own observer, above. Not
   * measured: what the provider's server sends when it ends an idle call — an
   * ordinary close reads as an end, any other as this.
   */
  useEffect(() => {
    const root = slotRef.current?.querySelector("elevenlabs-convai")?.shadowRoot;
    if (!agentMode || phase !== "live" || !started || !root) return;
    // The call this observer watches: a refusal timer still pending when the
    // caller hangs up, or when anything else ends the call, must not report a
    // refusal for a call that is already over.
    const token = sessionToken.current;
    let refusal: number | null = null;
    const check = () => {
      if (root.querySelector(`button[aria-label="${WIDGET_END_LABEL}"]`)) {
        connectedRef.current = true;
        errorsUpRef.current = widgetError(root).blocks;
        setEndedByWidget(false);
        return;
      }
      if (!connectedRef.current) return;
      if (sessionOpenRef.current) {
        // An end brings the widget's Start back; until it does, a إنهاء gone
        // is the widget redrawing, not the call over.
        if (!root.querySelector(`button[aria-label="${WIDGET_START_LABEL}"]`)) return;
        const { blocks, quota } = widgetError(root);
        const up = errorsUpRef.current;
        // An error that came with the end, on a call the server did not end
        // for its length: the line went down.
        const dropped = !lengthLimitRef.current && blocks.some((said) => said.trim() !== "" && !up.includes(said));
        if (!dropped) {
          setEndedByWidget(true);
          return;
        }
        // The refusal for credits has its own sentence and its own memory:
        // its observer takes it, whichever of the two is called first.
        if (quota || refusedRef.current) return;
        if (token !== sessionToken.current || phaseRef.current !== "live") return;
        teardown();
        setErrorText(callCopy(personaRef.current).callFailed);
        setPhase("error");
        return;
      }
      // Before the line opened, the إنهاء it drew while connecting taken away
      // again is the line refused — whether or not Start comes back. It used to
      // wait for Start as well, and with the widget's typed chat off
      // (`text-input`) a refused line leaves Start off its panel: the sheet sat
      // on «نوصّلك بشوق…» where it had said «ما قدرنا نوصلك» within a second
      // (measured on the real 0.19.0 bundle, a socket closed before the
      // server's metadata; caught by test:widget-csp).
      if (refusal !== null) return;
      refusal = window.setTimeout(() => {
        refusal = null;
        if (token !== sessionToken.current || refusedRef.current || sessionOpenRef.current) return;
        if (phaseRef.current !== "live") return;
        // Still refused: no إنهاء back.
        if (root.querySelector(`button[aria-label="${WIDGET_END_LABEL}"]`)) return;
        // And the widget says so, with its error block or its Start back. Its
        // own controls can be redrawn while a line is still opening — the
        // caller collapsing or expanding it — and a إنهاء out of the panel
        // for that moment is not a refusal (review of the C9 fix). A line
        // refused with neither still ends at the sheet's own wait.
        if (!widgetError(root).blocks.some((said) => said.trim() !== "") && !root.querySelector(`button[aria-label="${WIDGET_START_LABEL}"]`)) return;
        teardown();
        setErrorText(callCopy(personaRef.current).callFailed);
        setPhase("error");
      }, REFUSAL_SETTLE_MS);
    };
    const observer = new MutationObserver(check);
    // characterData as well: the error block the refusal above waits for can
    // arrive as new text in a node already there.
    observer.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["aria-label"] });
    check();
    return () => {
      observer.disconnect();
      if (refusal !== null) window.clearTimeout(refusal);
    };
  }, [agentMode, phase, started, persona, teardown]);

  // A widget that never loads is a call that never connects — say so rather
  // than ringing for ever.
  useEffect(() => {
    if (!agentFailed || phase !== "ringing") return;
    silenceRing();
    setErrorText(refusedRef.current ? callCopy(personaRef.current).agentUnavailable : callCopy(personaRef.current).callFailed);
    setPhase("error");
  }, [agentFailed, phase, silenceRing]);

  /**
   * Agent mode: the microphone is asked for inside the tap, and the sheet
   * says so when it cannot be had.
   *
   * The widget owns the microphone and asks for it itself — but only once the
   * visitor has found its Start button, and a refusal, a missing device or a
   * mic held by another app is reported (if at all) inside the widget's own
   * small UI, or not at all. Nothing on this sheet could tell «she never
   * heard me» from «she is thinking». Asking first turns each of those into
   * the same sentence the local path already uses, before the visitor has
   * spoken to anything.
   *
   * The launcher starts the probe in the tap (`probeMic`, the way it starts
   * the free call's recogniser) and this adopts its answer; a redial from the
   * sheet is its own tap, so that one asks here. This file's comment said
   * «inside the tap» for a fortnight over a probe that ran from an effect
   * (14 October). The stream is released at once: this is a permission probe,
   * not a capture. Browsers remember the grant for the origin, so the
   * widget's own request afterwards does not prompt a second time. Anything
   * that is not a definite «no mic» (an API that is simply absent, an exotic
   * error) is left for the widget to deal with — this only speaks when it
   * KNOWS.
   */
  const checkMic = useCallback((probe: number, pending: Promise<MicProbeResult> | null) => {
    const md = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
    const result =
      pending ??
      (md?.getUserMedia
        ? md.getUserMedia({ audio: true }).then(
            (stream): MicProbeResult => {
              stream.getTracks().forEach((t) => t.stop());
              return { ok: true };
            },
            (err: unknown): MicProbeResult => ({ ok: false, name: (err as { name?: string } | null)?.name ?? "" })
          )
        : null);
    if (!result) return;
    void result.then((r) => {
      if (r.ok) return;
      // A token, not `phaseRef`. The ref is only updated in an effect AFTER
      // React commits, and a microphone the visitor blocked earlier rejects
      // within milliseconds — before that effect has run, so the ref still
      // said «idle» and this returned without a word. That is the single
      // most common real case, and the first version of this handler
      // failed it silently (found by the mic-refused assertions in
      // shouq-agent). The token says exactly what is needed: is this still
      // the call that asked? Hanging up, the dial timeout and any other
      // teardown bump it, so a late rejection cannot resurrect a call the
      // visitor already ended.
      if (probe !== micProbe.current) return;
      const { name } = r;
      // Inside an app's own browser the refusal is the host app's, not a
      // switch the caller can find: the same sentence the free call uses,
      // with its «اكتب لسالم» way out (errorCopy). It read «allow the
      // microphone» here until 14 October.
      const text =
        name === "NotAllowedError" || name === "SecurityError"
          ? isInAppBrowser()
            ? WAIN_AI_COPY.speechOff
            : WAIN_AI_COPY.micDenied
          : name === "NotFoundError" || name === "OverconstrainedError"
            ? WAIN_AI_COPY.noMic
            : name === "NotReadableError" || name === "AbortError"
              ? WAIN_AI_COPY.micBusy
              : null;
      if (!text) return;
      teardown();
      setErrorText(text);
      setPhase("error");
    });
  }, [teardown]);

  /* ---- placing the call --------------------------------------------------- */
  const startCall = useCallback(() => {
    // The launcher's decision, taken even when no call starts here, so it
    // cannot carry over to a later redial from this sheet.
    const asked = takeRequestedMode();
    const requestedWho = takeRequestedPersona();
    const probed = takeMicProbe();
    // A call the widget has ended is over, though the sheet stays «live» under
    // it for the widget's rating: its «اتصل مرة ثانية» dials as the ended
    // screen's does (2 December's scan, C29).
    const over = phase === "live" && endedByWidget;
    // Nothing hung that call up on this sheet, so its session is let go here,
    // as a hang-up would have.
    if (over) teardown();
    if (!over && phase !== "idle" && phase !== "ended" && phase !== "error" && phase !== "answered") {
      // A second tap in the moment between this call adopting the tap's
      // recogniser and the launcher hearing «ringing» starts another, and it
      // used to stay listening — holding the microphone beside the live call
      // — until a later dial adopted it, dead. Nothing starts here, so nothing
      // the tap started may stay.
      takeLocalRecognition()?.rec.abort();
      return;
    }
    // The redial from the ended screen starts a call too, and an answer can
    // still be read out there. The launcher's tap stops it as well (see
    // ShouqCallButton); this covers the redial that does not come from a tap.
    stopVoice();
    haptic("tap");
    // Spend the gesture's audio permission now — see primeAudio(). By the time
    // شوق has an answer we are a navigation and a fetch away from here, and
    // iOS will not start audio then.
    primeAudio();
    setErrorText("");
    setTranscript("");
    setSeconds(0);
    setAgentFailed(false);
    setStarted(false);
    setLineOpen(false);
    setReached(false);
    setEndedByWidget(false);
    connectedRef.current = false;
    setView("none");
    setDials((n) => n + 1);
    // Or a fresh call opens announcing what the previous one did.
    setLastAction("");
    setLastDone("");
    setLastSlug(null);
    setLastQuery(null);
    // Clearing the slot here means the mount effect below sees an empty one and
    // creates a genuinely fresh connection, with this call's agent, for every
    // dial. A redial from the sheet keeps the persona of the call it redials.
    const who = requestedWho ?? personaRef.current;
    personaRef.current = who;
    setPersona(who);
    // A launcher's tap names who it calls; a redial does not, and began where the
    // call it redials did.
    if (requestedWho) setFromHisChat(pathnameRef.current.startsWith("/salem"));
    slotRef.current?.replaceChildren();
    silenceRing();
    ringStartedAt.current = Date.now();
    stopRing.current = ringback();
    dialTimer.current = window.setTimeout(() => {
      dialTimer.current = null;
      if (phaseRef.current !== "ringing") return;
      teardown();
      // «Check the microphone» is the free call's advice: its ring is the
      // microphone prompt. An agent call that rang out is a widget that never
      // mounted, and the microphone was probed and fine before it rang — so
      // that one is told the line could not be reached (14 October).
      setErrorText(agentModeRef.current ? callCopy(personaRef.current).callFailed : WAIN_AI_COPY.noAnswer);
      setPhase("error");
    }, DIAL_TIMEOUT_MS);
    // A call from the launcher goes the way its tap went — the tap may already
    // have started the recogniser. A redial from this sheet decides here, and
    // a refusal it just showed wins over storage that may not have kept it.
    // Each persona has its own agent: with none for this one, the call is the
    // free call, never the other persona's agent.
    // A dial from the bar of a free call (phase «answered») stays free: the
    // agent is asked for only by a new call from the launcher (review, call-sheet-5).
    const continuing = phaseRef.current === "answered";
    const agent = !continuing && agentEnabledFor(who) && (asked ? asked === "agent" : !refusedRef.current && callAgentAvailable());
    refusedRef.current = false;
    // Nothing has been asked, or heard, on the line this dial opens.
    askedRef.current = null;
    heardRef.current = "";
    // An agent call leaves no recogniser behind: one started by an earlier tap
    // would hold the microphone, and a later redial would adopt it, dead.
    if (agent) takeLocalRecognition()?.rec.abort();
    agentModeRef.current = agent;
    setAgentMode(agent);
    setPhase("ringing");
    if (!agent) startListening();
    else checkMic(++micProbe.current, probed);
  }, [phase, endedByWidget, startListening, checkMic, silenceRing, teardown]);

  useEffect(() => () => teardown(), [teardown]);

  // Tell the launcher what the call is doing. It renders the pulsing handset
  // and شوق's moving mouth, and it lives in the static chunk, so this is the
  // only way it can know. Once the widget has ended the call the sheet still
  // reads «live» under its «انتهت المكالمة» line, but nothing is on the line:
  // /search and his chat read this to hold their voices, and held a typed reply
  // for as long as the ended sheet stayed up (15 October's review, call-sheet#2).
  // A redial clears the flag, so the next report is «live» again.
  //
  // The sheet mounts at idle, and its start effect moves it to ringing in the
  // same flush (the call always mounts with a request, so startSignal ≥ 1). The
  // launcher had already shown ringing on the tap (ShouqCallButton sets it before
  // the call exists), so reporting that first idle closed it and cleared its
  // pulse for the gap, and callListening() read idle in it. So nothing is
  // reported until the sheet has something other than idle to say. A later idle
  // (a hang-up, a close) is reported as before.
  const announced = useRef(false);
  useEffect(() => {
    const now = endedByWidget && phase === "live" ? "ended" : phase;
    if (now === "idle" && !announced.current) return;
    announced.current = true;
    onPhase(now);
  }, [phase, endedByWidget, onPhase]);

  /**
   * A call that fails should feel and sound like one.
   *
   * Hanging up deliberately buzzes and plays the tone that says the line is
   * down. Six different failures — the microphone refused, nobody spoke, the
   * widget never connected, the twenty-second dial timeout — did neither.
   * The ring-back just stopped and some text appeared. On a phone, silence
   * after ringing is the one outcome that means «keep waiting», so the
   * interface was saying the opposite of what had happened, in the moment the
   * visitor most needs telling.
   *
   * `error` was already in the haptic vocabulary and had never been called
   * from anywhere in the app.
   *
   * It lives here, on the transition, rather than at the six `setPhase`
   * sites — a seventh failure will be added one day, and it should not have
   * to remember this.
   */
  const wasErr = useRef(false);
  useEffect(() => {
    const isErr = phase === "error";
    if (isErr && !wasErr.current) {
      haptic("error");
      hangup();
    }
    wasErr.current = isErr;
  }, [phase]);

  /**
   * The tap that loaded this file is the tap that places the call.
   *
   * The launcher cannot call `startCall` itself — the whole point of the split
   * is that it does not have it — so it counts taps instead and this runs one
   * call per count. The first count arrives with the mount, which is the tap
   * that fetched the chunk; every later one is a call placed after a previous
   * one ended, with the component still mounted and the chunk already cached.
   */
  const startRef = useRef(startCall);
  startRef.current = startCall;
  useEffect(() => {
    if (startSignal > 0) startRef.current();
  }, [startSignal]);

  const open = phase !== "idle";
  // The bar after a free call's answer (see Phase): the page it sits over is
  // the point, so it must scroll, and nothing is taken away from it.
  const asBar = phase === "answered";

  /**
   * The dialog takes focus when it opens.
   *
   * Nothing moved focus before: the tap's button unmounts with /find a moment
   * later, so focus fell to the body under an `aria-modal` dialog, and a
   * screen reader was left reading the page the sheet had just covered
   * (14 October). The dialog itself is focused (`tabIndex=-1`), so what is
   * read first is its name — «مركز اتصال وين — شوق» — and the status after it.
   */
  useEffect(() => {
    if (!open || asBar) return;
    panelRef.current?.focus({ preventScroll: true });
  }, [open, asBar]);

  /**
   * And keeps it when the screen changes under it. The hang-up button exists
   * only while the call is up, so pressing it from the keyboard removed the
   * focused element with the call, and focus fell to the body behind the
   * aria-modal dialog (measured on a free call: BODY, outside the sheet). The
   * same happens to a widget that held focus when a refusal takes it away. The
   * dialog itself takes it back, as it does when it opens; focus that is still
   * inside the sheet is left where it is.
   *
   * On every screen of the full sheet, not on «ended» and «error» alone, which
   * is what this first watched: «اتصل مرة ثانية» lives only on those two, so a
   * redial from the keyboard took the focused button away the same way, one
   * key press after the case that had just been closed. And when the widget
   * ends the call, which swaps the red button for the ended screen's controls
   * without the phase changing.
   */
  useEffect(() => {
    if (phase === "idle" || phase === "answered") return;
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) panel.focus({ preventScroll: true });
  }, [phase, endedByWidget]);

  /**
   * And somewhere sensible when the sheet goes. Closing it, or shrinking it to
   * the bar, removed the focused element with it, so focus fell to the body
   * and the next Tab left the page (UX survey M15, 26 November). Only on that
   * transition, never on a page's first render: a page that took focus on
   * load would move a screen reader for no reason. The bar's first button when
   * there is a bar, else the launcher the call came from (the one of whoever was
   * called, where a page has both), else the page.
   *
   * The bar going counts too, when its own × took it: the × goes with it, and
   * focus fell to the body there as well (2 December's call-centre scan, C36).
   * That button is gone, so focus lands on the launcher or the page. Only
   * then: the bar also closes itself when the caller follows a link off the
   * page it sits on, and a focus moved to a call button on the page they chose
   * would be announced instead of that page (review of the C36 fix).
   */
  const lastPhase = useRef<Phase>(phase);
  useEffect(() => {
    const was = lastPhase.current;
    lastPhase.current = phase;
    const barShut = barShutRef.current;
    barShutRef.current = false;
    const sheetWas = was !== "idle" && (was !== "answered" || barShut);
    if (!sheetWas || (phase !== "idle" && phase !== "answered")) return;
    const held = document.activeElement;
    if (held && held !== document.body) return;
    const target =
      (phase === "answered" ? document.querySelector<HTMLElement>("#wain-ai-bar button") : null) ??
      document.querySelector<HTMLElement>(`[data-shouq-launcher="${persona}"]`) ??
      document.querySelector<HTMLElement>("[data-shouq-launcher]") ??
      document.querySelector<HTMLElement>("main");
    if (!target) return;
    if (target.tagName === "MAIN" && !target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
  }, [phase, persona]);

  /**
   * The bar belongs to the page the answer landed on. A caller who taps a
   * result and leaves /search is done with the call; a bar that followed them
   * round the site would be a call nobody is on.
   *
   * «Landed» is the word that matters. The answer sets «answered» and pushes
   * its page in the same moment, and the path moves only when that page's
   * payload has arrived — so on a slow line the bar met the page it was
   * leaving, closed itself at once, and the answer arrived with no way to ask
   * the next question (measured: /search's payload 3s late, the bar gone
   * within milliseconds of appearing). It did so every time for a free redial
   * placed from any page but home. So the page the push left from is waited
   * out (barFrom); once home is reached, or the caller goes anywhere else, the
   * rule applies.
   */
  useEffect(() => {
    if (!asBar) return;
    const home = persona === "salem" ? "/salem" : "/search";
    if (pathname.startsWith(home)) {
      barFrom.current = null;
      return;
    }
    // Still on the page the answer was pushed from: the push has not landed.
    if (pathname === barFrom.current) return;
    closeSheet();
  }, [asBar, pathname, persona, closeSheet]);

  /**
   * The page behind the call stays where it was.
   *
   * The sheet is `fixed inset-0` and its body scrolls only when its own content
   * overflows, which on a phone it mostly does not — and then a finger dragging
   * on it scrolled the DOCUMENT behind: `overscroll-contain` only holds a box
   * that has somewhere to scroll. On an iPhone that also slides Safari's
   * toolbar in and out, which resizes the viewport the sheet is pinned to, so
   * the call screen jumped under the finger; and a hang-up landed on a page
   * scrolled somewhere the visitor never went (8 October). Safari honours
   * `overflow: hidden` on the root element since 16, which is the one lock that
   * needs no position hack and leaves programmatic scrolling — her tools'
   * route changes — alone. The rule is in globals.css.
   *
   * And out of reach of the keyboard. The sheet says `aria-modal`, which is a
   * promise and not a mechanism: Tab walked out of it and into the page it
   * covers, so a keyboard caller landed on links they could not see, behind a
   * full-screen dialog (measured: the fourth Tab was on the page). What is at
   * the body's top level when the full sheet opens, and is not the sheet, is
   * made `inert` while it is up — no pixel changes, the page is already
   * covered — and only what this set is unset. The list is taken once, at the
   * open: a body child appended after that is not made inert. (This said
   * «everything at the body's top level», which the loop below does not do.)
   * Her tools still move the page: `inert` stops input, not a route change.
   * Not for the bar, which is not a dialog and sits over a page the caller is
   * using.
   */
  useEffect(() => {
    if (!open || asBar) return;
    const root = document.documentElement;
    root.setAttribute("data-call-open", "");
    const panel = panelRef.current;
    const held: Element[] = [];
    // With no sheet to keep, nothing is taken away: a page made inert around
    // a dialog that is not there would be a page nobody can use.
    if (panel) {
      for (const el of Array.from(document.body.children)) {
        if (el === panel || el.contains(panel) || el.hasAttribute("inert")) continue;
        // Next's own announcer speaks route changes, which her tools cause.
        if (/^(SCRIPT|STYLE|LINK|TEMPLATE|NEXT-ROUTE-ANNOUNCER)$/.test(el.tagName)) continue;
        el.setAttribute("inert", "");
        held.push(el);
      }
    }
    return () => {
      root.removeAttribute("data-call-open");
      for (const el of held) el.removeAttribute("inert");
    };
  }, [open, asBar]);

  // The page under the bar gets room for it at its foot (globals.css), or the
  // last result sits under the bar with no way to scroll past it.
  useEffect(() => {
    if (!asBar) return;
    const root = document.documentElement;
    root.setAttribute("data-call-bar", "");
    return () => root.removeAttribute("data-call-bar");
  }, [asBar]);

  /** A key on the error screen. The sheet goes first, so the answer it asks for
   *  is what is seen. Hers is said aloud, that one answer; his goes to his chat,
   *  which reads aloud or not as its own switch says. */
  const askByKey = (q: string) => {
    closeSheet();
    if (personaRef.current === "salem") sendToAnswer(q);
    else askShouq(q, router.push);
  };

  // Where a caller carries on: the place she opened, and her last search with
  // سالم. On the error screen as well as the ended one — a refusal for credits
  // in the middle of a call used to drop both (review of 7 October), and
  // سالم, answering from the guide, is the way on that still works. His own
  // call ends wherever his tools drove the page, so it offers his chat when that
  // is not where the caller is: the way back to it, or to it for the first time
  // when the call came from his card on her call centre.
  const carryOn = (
    <>
      {lastSlug && (
        <Link
          href={`/places/${lastSlug}/#share`}
          onClick={closeSheet}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-coral-600 px-5 text-sm font-semibold text-white transition hover:bg-coral-700"
        >
          <IconSend className="size-4" aria-hidden="true" />
          رسّلها للربع
        </Link>
      )}
      {lastQuery && persona === "shouq" && (
        <Link
          href={salemHandoff(lastQuery, "call")}
          onClick={closeSheet}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line-control bg-white px-5 text-sm font-semibold text-ink-900 transition hover:border-ink-900"
        >
          <IconTransfer className="size-4" aria-hidden="true" />
          {copy.toSalem}
        </Link>
      )}
      {persona === "salem" && !pathname.startsWith("/salem") && (
        <Link
          href="/salem"
          onClick={closeSheet}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-coral-600 px-5 text-sm font-semibold text-white transition hover:bg-coral-700"
        >
          <IconChat className="size-4" aria-hidden="true" />
          {fromHisChat ? WAIN_AI_COPY.backToSalem : WAIN_AI_COPY.typeToSalem}
        </Link>
      )}
    </>
  );
  // The last screen's other two: call again, and out. One copy for the ended
  // screen, the error screen and a call the widget ended (2 December's scan, C29).
  const backButton = (
    <button
      type="button"
      onClick={closeSheet}
      className="inline-flex min-h-11 items-center rounded-xl border border-line-control bg-white px-5 text-sm font-semibold text-ink-700 transition hover:border-ink-900"
    >
      {WAIN_AI_COPY.back}
    </button>
  );
  const againAndBack = (
    <>
      {/* Green, as everything that places a call is. */}
      <button
        type="button"
        onClick={startCall}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-palm-600 px-5 text-sm font-semibold text-white transition hover:bg-palm-700"
      >
        <IconPhone className="size-4" />
        {WAIN_AI_COPY.callAgain}
      </button>
      {backButton}
    </>
  );

  /**
   * The line under her name: what the call is doing right now.
   *
   * **The running clock is deliberately NOT in here**, and that is the whole
   * point of splitting it out. This string sits in an `aria-live` region, and
   * it used to read `متصل · ٠٠:٠٧` — so it changed every second and a screen
   * reader re-read the whole line every second, over whatever شوق was saying.
   * Measured on a built agent-mode export: **six distinct values in five
   * seconds**, which is a live region narrating a stopwatch rather than
   * reporting a call. The duration is rendered beside this, visible and in the
   * accessibility tree, and simply not announced.
   *
   * `ended` is the exception and keeps its duration: it fires once, it is
   * final, and how long the call lasted is the news rather than a tick. A call
   * the widget ended is the same news, so it lands here too (endedByWidget).
   *
   * Between Start and the line opening an agent call is still being reached,
   * and says so in the words the ring's headline already uses — it said
   * «متصل» there, over a line that had not opened (see lineOpen). So is a
   * widget that has drawn nothing yet: its config is on its way, or has failed
   * (see widgetView).
   */
  const status =
    phase === "ringing"
      ? WAIN_AI_COPY.ringing
      : phase === "live"
        ? agentMode && !started
          ? view === "none"
            ? copy.connectingLine
            : view === "consent"
              ? CONSENT_READY[persona]
              : copy.readyToStart
          : agentMode && endedByWidget
            ? `${WAIN_AI_COPY.ended} · ${callDuration(seconds)}`
            : agentMode && !lineOpen
              ? copy.connectingLine
              : WAIN_AI_COPY.onCall
        : phase === "answering"
          ? copy.answering
          : phase === "ended"
            ? `${WAIN_AI_COPY.ended} · ${callDuration(seconds)}`
            : copy.role;
  // A call is up on this sheet right now — see inCall.
  const onCallNow = inCall(phase);

  // The launcher lives in the static chunk; this file is only the sheet.
  if (!open) return null;

  /**
   * After a free call's answer: a bar over the results, not the full sheet.
   *
   * The answer is on the page, spoken by the page; the one thing left to do
   * on the call is ask the next question, and that has to be a tap of its own
   * (WebKit starts recognition only inside a gesture). The bar is what a
   * phone's own call shrinks to when you go and look at something else. It is
   * not a launcher — no `aria-controls` — so the one-call-button rule on
   * /search (find.test) still counts zero there.
   *
   * Keyed, as the dialog is below: two unkeyed root <div>s are one node to
   * React, so the focused dialog BECAME the bar — its tabindex stripped while
   * it held focus — and Chromium's focus fixup then dropped focus to the body
   * after the effect that places it had already looked (at 320×568 with a long
   * question, every time; 2 December's call-centre scan, C16). Keyed, the dialog leaves
   * the page, focus is on the body when that effect looks, and it lands on
   * «اسأل مرة ثانية».
   */
  if (asBar) {
    return (
      <div
        key="bar"
        id="wain-ai-bar"
        role="region"
        aria-label={`${WAIN_AI_COPY.centre} — ${copy.name}`}
        className="fixed inset-x-0 bottom-(--tabbar) z-[60] border-t border-line bg-white px-3 pb-[calc(0.5rem+var(--foot))] pt-2 shadow-md"
      >
        <div className="mx-auto flex max-w-2xl items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- static export, no image optimiser */}
          <img
            src={FACES[persona].small}
            alt=""
            aria-hidden="true"
            width={160}
            height={160}
            decoding="async"
            className="size-9 shrink-0 rounded-full object-cover ring-2 ring-coral-200"
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-ink-900">{copy.name}</span>
            <span aria-live="polite" className="block truncate text-xs text-ink-600">
              {lastAction || copy.answered}
            </span>
          </span>
          <button
            type="button"
            onClick={startCall}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-palm-600 px-3 text-sm font-semibold text-white transition hover:bg-palm-700 active:scale-95"
          >
            <IconCall className="size-4" aria-hidden="true" />
            {WAIN_AI_COPY.askAgain}
          </button>
          <button
            type="button"
            onClick={() => {
              barShutRef.current = true;
              closeSheet();
            }}
            aria-label={WAIN_AI_COPY.close}
            className="grid size-11 shrink-0 place-items-center rounded-full text-ink-700 transition hover:bg-sand-100"
          >
            <IconClose className="size-5" />
          </button>
        </div>
      </div>
    );
  }

  return (
        <div
          key="panel"
          id="wain-ai-panel"
          ref={panelRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={`${WAIN_AI_COPY.centre} — ${copy.name}`}
          // Focusing the dialog read its name and then nothing: the status
          // region is born holding «يرن…», and a region created full is not
          // announced, so the first word a screen reader heard was «متصل»
          // seconds later (2 December's call-centre scan, C34). The status describes the
          // dialog, so it is read after the name the moment focus arrives.
          aria-describedby="wain-ai-status"
          // Full screen on a tap, not a floating card any more — a call
          // takes over the whole screen the way a phone's own call screen
          // does. `inset-0` replaces the old `start-5` + capped width +
          // rounded corners: there is nothing beside it left to round
          // against. The body below scrolls on its own; `overflow-y-auto`
          // here is the safety net for a screen too short for even the
          // header and the foot. The
          // page underneath is fully covered either way, which is what
          // `tests/shouq-agent.test.mjs`'s "mostly behind it" note above
          // this component now reads as "entirely behind it".
          className="wain-ai-panel fixed inset-0 z-[60] flex flex-col overflow-y-auto overscroll-contain bg-white"
        >
          {/* Her card on the call centre, opened to the whole screen (23
              December): its sky, whoever is on the line in front of the sun, and
              the buttons on the sea. It was a red bar over white, and red is the
              logo's, the pins' and what went wrong. pt- carries the safe-area
              inset itself: full screen means this header IS the top edge. */}
          <header className="flex shrink-0 items-center gap-3 p-4 pt-[calc(1rem+env(safe-area-inset-top))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] text-ink-900">
            <span className="min-w-0 flex-1">
              {/* Her call is the centre's call, not hers by name: a call can
                  be handed to سالم mid-line, and a header that still said شوق
                  would name the wrong person (25 November). His call keeps
                  his name. */}
              <span className="block font-display text-lg font-semibold leading-tight">
                {persona === "shouq" ? WAIN_AI_COPY.centre : copy.name}
              </span>
              {/* The status is the one thing that changes without the visitor
                  touching anything, so it is the thing that gets announced —
                  and the ONLY one. The headline below used to carry
                  `aria-live` too and say «يرن…» at the same moment this did,
                  so one event was announced twice; what it shows the rest of
                  the time is the caller's own words read back to them, which
                  is not news to the person who just said them. */}
              {/* No icon before the status: it was a map pin, which said
                  «location» on a line that reports a call. */}
              <span className="flex items-center gap-1 text-xs text-ink-600">
                {/* On the error screen the line falls back to her role, which
                    is not news, and it changed at the instant the alert below
                    announced the failure: a screen reader was given two
                    announcements for one event. The words stay on screen and
                    leave the region's accessible text, which a region does
                    not announce. Not `aria-live="off"` for that phase: the
                    redial would then turn the region live in the same commit
                    as its «يرن…», and a region that becomes live together
                    with its content is commonly not read. */}
                <span id="wain-ai-status" aria-live="polite">
                  {phase === "error" ? <span aria-hidden="true">{status}</span> : status}
                </span>
                {/* Outside the live region on purpose — see `status`. Visible,
                    readable by navigating to it, never announced. `ended`
                    prints its own duration inside the announcement instead.

                    The dot is outside the clock's own `dir="ltr"` run:
                    inside it, it sat at the run's far end, after the clock
                    in reading order — «متصل ٠٠:٠١ ·» (2 December's
                    call-centre scan, C27). The row's own gap spaces the
                    three. */}
                {clockRunning && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span dir="ltr" className="tabular-nums">
                      {callDuration(seconds)}
                    </span>
                  </>
                )}
              </span>
            </span>
            <button
              type="button"
              onClick={closeSheet}
              aria-label={WAIN_AI_COPY.close}
              className="grid size-11 shrink-0 place-items-center rounded-full bg-white shadow-md ring-1 ring-ink-900/10 transition hover:bg-sand-100"
            >
              <IconClose className="size-5" />
            </button>
          </header>

          {/* flex-1 + justify-center: the body fills whatever height the
              header didn't take, and centres its content in it rather than
              pinning it to the top of an otherwise-empty screen — the one
              layout change full-screen actually asked for beyond the
              container itself. The foot's pb- carries the bottom safe-area
              inset, since the hang-up button is now the last thing near the
              home-indicator strip rather than sitting inside a card with
              margin below it. */}
          {/* Three zones, top to bottom: who she is, the conversation (and the
              widget's own «بدء مكالمة», which lives in it), and the buttons.
              The body used to be one small centred cluster — a 56px face, the
              slot and the hang-up button stacked in the middle of a full
              white screen — so the Start button had nothing around it to
              say it was the thing to press, and the red hang-up sat right
              under it at the same size. The middle zone takes the spare
              height now and the buttons are pinned to the foot, where a
              thumb already is; `max-w-xl` (576px) stops all of it stretching across
              a desktop window. */}
          {/* The body scrolls on its own, between the header and the foot, so
              on a short or sideways phone it is the body that gives way and
              never the controls (2 December's call-centre scan, C31). The
              first fix pinned the foot over the body instead, and the foot
              covered the bottom of the widget's box, where the widget draws
              its own controls: its Start under a line saying to press it, its
              mute and «إنهاء» on the line, its rating after the end, and the
              sheet's own line about the search (review of that fix). Laid out
              from the bottom (`flex-col-reverse` around one column), so when
              it is too tall it is the face at the top that is out of view and
              a scroll away, not the conversation. With room to spare the
              column fills the body and nothing moves. The bottom inset is the
              foot's. One limit, measured on the widget at 844×390: the header
              and the foot leave the body 157px, and the widget draws its mute
              and «إنهاء» 160px above the foot of its box, so sideways those
              two are a scroll away (under nothing; the red hang-up below is on
              the screen throughout).

              The error screen is laid out from its top: what comes first there
              is what went wrong, and on a phone on its side it was a scroll
              above the six keys (23 December). */}
          <div className={`flex min-h-0 flex-1 overflow-y-auto overscroll-contain pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] ${phase === "error" ? "flex-col" : "flex-col-reverse"}`}>
           <div className="mx-auto flex w-full max-w-xl shrink-0 grow flex-col pt-4">
            {(phase === "ringing" || phase === "live" || phase === "answering") && (
              /* The free call has nothing under these words, so they stand in the
                 middle of the sky; the agent's has the widget's box there. */
              <div className={`flex flex-1 flex-col text-center ${agentMode ? "pb-4 pt-6" : "justify-center pb-6"}`}>
                {/* The photo is who they are; the badge is what moves while they
                    answer. Her drawn face moves its mouth (`shouq--talking`). It
                    is hers, so his badge is a handset, sounding; the glyph was
                    drawn on his photo too until 14 October. */}
                {/* On an agent call the widget's box needs the room more: on a
                    short screen the header cut the face in half, so it goes. */}
                <span className={`mb-10 block ${agentMode ? "[@media(max-height:40rem)]:hidden" : ""}`}>
                  <Portrait persona={persona} breathing={phase !== "answering"}>
                    <span className="absolute -bottom-1 -end-1 grid size-9 place-items-center rounded-full bg-coral-600 text-white ring-2 ring-white">
                      {persona === "salem" ? (
                        <IconCall className={`size-5 ${talking ? "call--live" : ""}`} />
                      ) : (
                        <IconShouq className={`size-5 shouq ${talking ? "shouq--talking" : ""}`} />
                      )}
                    </span>
                  </Portrait>
                </span>

                {/* The free call's words, at one height whatever they are: the
                    face is centred with them, and moved each time a line came or
                    went under it (12px as the line opened, 14 as she heard the
                    question). The agent's screen hangs from its top, so for it
                    this is no box at all. */}
                <div className={agentMode ? "contents" : "min-h-32"}>
                  {/* No `aria-live` — the header owns the announcement.

                      «على الخط — كلّمها عادي» is true of an open line only. It
                      stayed up after the widget had ended the call, under a
                      header that said «انتهت المكالمة» (endedByWidget changed
                      the header, the examples and the clock, and not this), and
                      it came up at Start, before the line had opened (lineOpen).
                      Each of those says what the header says, in words the sheet
                      already has. */}
                  <p className="text-balance font-display text-2xl font-semibold leading-snug text-ink-900">
                    {phase === "ringing"
                      ? copy.connectingLine
                      : phase === "answering"
                        ? copy.answering
                        : agentMode && !started
                          ? view === "none"
                            ? copy.connectingLine
                            : view === "consent"
                              ? PRESS_ACCEPT
                              : WAIN_AI_COPY.pressStart
                          : agentMode && endedByWidget
                            ? WAIN_AI_COPY.ended
                            : agentMode && !lineOpen
                              ? copy.connectingLine
                              : transcript ||
                                (agentMode ? copy.onTheLine : WAIN_AI_COPY.listening)}
                  </p>
                  {startHint && (
                    <p className="mt-2 text-sm font-semibold text-ink-900">
                      {view === "consent" ? ACCEPT_NUDGE : WAIN_AI_COPY.startNudge}
                    </p>
                  )}
                  {/* Ringing is the one moment with nothing to hear and nothing
                      to do, so it carries what she is for; once she is on the
                      line, the short examples are enough. */}
                  {phase === "ringing" && (
                    <p className="mt-1.5 text-balance text-sm leading-relaxed text-ink-600">
                      {copy.greeting}
                    </p>
                  )}
                  {phase === "live" && !transcript && (!agentMode || (lineOpen && !endedByWidget)) && (
                    <p className="mt-1.5 text-sm text-ink-600">{WAIN_AI_COPY.listeningExamples}</p>
                  )}

                  {/* The gap under the words is its own, not the box's margin: a
                      short screen has no free height for `my-auto` to share,
                      and the box touched the words. */}
                  {agentMode && <span aria-hidden="true" className="h-4 shrink-0" />}
                  {/* Agent mode puts the conversation itself here. */}
                  {/* Once she is on the line the slot takes the spare height
                      (`flex-1`) for the conversation. Before that it holds one
                      button, so it is centred in the free space (`my-auto`) and
                      carries a ring: «بدء مكالمة» is inside it and is the
                      one thing to press, so the box is what gets pointed at
                      rather than the page around it. Not while the widget has
                      drawn nothing: the ring pointed at an empty box (2 December's scan, C4).
                      Each class whole in its own string: Tailwind reads class
                      names out of the source as text, and a height glued to a `${`
                      was not one, so no height was written for it, the box
                      shrank to its padding and the widget's Start was clipped out
                      of it (review of the C4 fix, measured on the agent build).
                      The consent sheet is the tallest thing the widget draws
                      here, so the box gives some height back once it is gone. */}
                  {agentMode && (
                    <div
                      onClickCapture={() => setReached(true)}
                      className={`wain-ai-slot flex flex-col justify-center rounded-3xl bg-white p-3 ${
                        phase === "live" && !started && !reached
                          ? view === "none"
                            ? "my-auto h-36"
                            : "my-auto h-36 ring-2 ring-coral-300"
                          : lineOpen
                            ? "min-h-[17rem] flex-1"
                            : "min-h-[19rem] flex-1"
                      }`}
                    >
                      {agentReady ? (
                        <div ref={slotRef} />
                      ) : (
                        <p className="py-4 text-center text-sm font-semibold text-ink-500">
                          {copy.loading}
                        </p>
                      )}
                    </div>
                  )}

                  {/* What she changed on the page under this sheet. Its own
                      live region rather than the header's: it is different news
                      from «the call is connected», and the two never fire at
                      the same moment — a tool only runs on a call that has
                      already announced itself live.

                      On an agent call the region is there from the start and
                      the line arrives inside it. It used to be created already
                      holding its text, and a region that is born full is an
                      insertion, not a change: the first thing she did on a call
                      (open_place's line, or the «أدوّر لك…» before a search)
                      was commonly not read out. The wrapper has no class and
                      the column has no gap, so empty it takes no room. The free
                      call keeps the old shape on purpose: its one line comes
                      with «شوق ترد…» in the header, and it is the bar's and the
                      page's turn to speak after that. */}
                  {agentMode ? (
                    <div aria-live="polite" data-last-action="">
                      {lastAction && (
                        <p className="mt-3 rounded-xl bg-white px-3 py-2 text-xs font-semibold leading-relaxed text-ink-900">
                          {lastAction}
                        </p>
                      )}
                    </div>
                  ) : (
                    lastAction && (
                      <p
                        aria-live="polite"
                        className="mt-3 rounded-xl bg-white px-3 py-2 text-xs font-semibold leading-relaxed text-ink-900"
                      >
                        {lastAction}
                      </p>
                    )
                  )}
                </div>

                {/* The free space the buttons' `mt-auto` used to share with
                    the slot's `my-auto`: they moved to the foot below, and
                    this keeps the waiting slot where it sat. */}
                {agentMode && <span aria-hidden="true" className="mt-auto" />}
              </div>
            )}

            {phase === "ended" && (
              <div className="my-auto pb-6 pt-2 text-center">
                <Portrait persona={persona} small />
                <p className="mt-7 font-display text-2xl font-semibold text-ink-900">
                  {WAIN_AI_COPY.ended}
                </p>
                <p className="mt-0.5 text-sm text-ink-600" dir="ltr">
                  {callDuration(seconds)}
                </p>
                {/* What she last DID to the page behind this sheet — the one
                    thing a caller who hangs up wants to find again (lastDone). */}
                {lastDone && (
                  <p className="mx-auto mt-3 max-w-xs rounded-xl bg-white px-3 py-2 text-xs font-semibold leading-relaxed text-ink-900">
                    {lastDone}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap justify-center gap-2">{carryOn}</div>
              </div>
            )}

            {phase === "error" && (
              <div className="my-auto pb-4 pt-2 text-center">
                {/* The face goes first where the screen is short (320×568, or a
                    phone on its side): the six keys are the way on, and it is
                    not. */}
                <span className={`mb-6 block ${deaf ? "[@media(max-height:40rem)]:hidden" : ""}`}>
                  <Portrait persona={persona} small />
                </span>
                <p className="text-balance text-base font-semibold leading-snug text-ink-900" role="alert">
                  {errorText}
                </p>
                {/* She cannot hear this caller, so the call goes on without a
                    voice: the pad of her call centre, and the answer it gives. */}
                {deaf && Keys && (
                  <div className="mx-auto mt-4 max-w-sm">
                    <p className="mb-2 text-sm text-ink-600">{PRESS_A_KEY}</p>
                    <Keys onKey={askByKey} />
                  </div>
                )}
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {/* When the browser cannot listen at all, another call fails the
                      same way. Typing to سالم answers the same question. That
                      case is `unsupported`, and the condition left it out, so
                      the one way on offered was the redial (2 December's call-centre
                      scan, C7). His own call has this link in carryOn below, and
                      the two stood side by side. When his chat is the page
                      already, `unsupported` leaves it out: «رجوع» does the same. */}
                  {(errorText === WAIN_AI_COPY.unsupported
                    ? persona !== "salem"
                    : (errorText === WAIN_AI_COPY.speechOff || errorText === SPEECH_OFF_APPLE || errorText === copy.callFailed) &&
                      (persona !== "salem" || pathname.startsWith("/salem"))) && (
                    <Link
                      href="/salem"
                      onClick={closeSheet}
                      className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-coral-600 px-5 text-sm font-semibold text-white transition hover:bg-coral-700"
                    >
                      <IconChat className="size-4" aria-hidden="true" />
                      {WAIN_AI_COPY.typeToSalem}
                    </Link>
                  )}
                  {carryOn}
                </div>
              </div>
            )}
           </div>
          </div>

          {/* The foot: the hang-up and the privacy note, under the body and
              not inside it. On a 375×667 phone with a call up, and on any
              phone turned sideways, the widget's slot pushed them below the
              fold — 16px of the red button peeking over the edge, the link
              out of sight (2 December's call-centre scan, C31). */}
          <div className="shrink-0 border-t-[3px] border-ink-900 bg-coral-50 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <div className="mx-auto w-full max-w-xl">
              {/* The last two screens' buttons, where every other screen of the
                  sheet has its own. They stood in the middle of the page, over a
                  strip of sea with nothing on it. A browser that cannot listen
                  fails the free call the same way every time, so its redial is
                  not offered — unless this persona has an agent, which needs no
                  recogniser and a redial can reach once a refusal's quarter hour
                  is up. */}
              {(phase === "ended" || phase === "error") && (
                <div className="flex flex-wrap justify-center gap-2 pt-4">
                  {phase === "error" && errorText === WAIN_AI_COPY.unsupported && !agentEnabledFor(persona) ? backButton : againAndBack}
                </div>
              )}
              {(phase === "ringing" || phase === "live" || phase === "answering") && (
                /* The buttons, full width, one column: two 44px targets with a
                   gap between them, not two small pills side by side that can
                   touch at 320px. There is no voice switch here: each persona
                   has its own agent. */
                <div className="flex flex-col gap-2 pt-4">
                  {agentMode && endedByWidget ? (
                    /* The widget ended the call and stays for its rating: the
                       ended screen's controls, as any ended call has, and not
                       a red hang-up over a call that is over (2 December's scan, C29). */
                    <div className="flex flex-wrap justify-center gap-2">
                      {carryOn}
                      {againAndBack}
                    </div>
                  ) : (
                    /* One red button that hangs up, on every path, meaning
                       exactly one thing — round and labelled under, the way a
                       phone's own call screen draws it (2 October). It was a
                       full-width bar, and on a live call the ElevenLabs panel
                       sat over it; the label stays inside the button so the
                       whole thing is one target with one name. */
                    <button
                      type="button"
                      onClick={endCall}
                      className="group mx-auto inline-flex flex-col items-center gap-1.5 rounded-2xl px-3 py-1 text-sm font-semibold text-ink-900"
                    >
                      <span className="grid size-16 place-items-center rounded-full bg-coral-600 text-white shadow-md ring-4 ring-white transition group-hover:bg-coral-700 group-active:scale-95">
                        <IconEndCall className="size-8" />
                      </span>
                      {WAIN_AI_COPY.hangUp}
                    </button>
                  )}
                </div>
              )}

              <p className="mt-3 text-center text-2xs leading-relaxed text-ink-900">
                {copy.micNote}{" "}
                {/* It navigated under the sheet, so the tap looked like nothing
                    (UX survey M10, 26 November). On a call it opens beside the
                    call, which must not hang up for it; otherwise the sheet
                    closes first, so the page it opens is the one you see.

                    It decides that itself, in React's bubble phase, so it opts
                    out of RouteTransitions, which answers link clicks in the
                    capture phase before any link's own handler: on a call it
                    pushed /privacy under the sheet as well as opening the new
                    tab, and the caller hung up onto /privacy instead of the
                    results they had (2 December's call-centre scan, C6). MapPin opts
                    out for the same reason. */}
                <Link
                  href="/privacy"
                  data-no-view-transition=""
                  className="underline"
                  onClick={(e) => {
                    if (inCall(phaseRef.current)) {
                      e.preventDefault();
                      window.open("/privacy/", "_blank", "noopener");
                      return;
                    }
                    closeSheet();
                  }}
                >
                  الخصوصية
                  {/* Said only while it opens in a new tab: a keyboard or
                      screen-reader caller was moved to another tab mid-call
                      without being told (2 December's call-centre scan, C35). */}
                  {onCallNow && <span className="sr-only"> (تفتح بصفحة جديدة)</span>}
                </Link>
              </p>
            </div>
          </div>
        </div>
  );
}
