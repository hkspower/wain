import {
  WAIN_AI_ANY_AGENT_ENABLED,
  WAIN_AI_API_ORIGIN,
  WAIN_AI_WIDGET_SRC,
  type CallPersona,
} from "@/lib/wain-ai";
import { WAIN_AI_WIDGET_INTEGRITY } from "@/lib/widget-src.g";
import { getRecognition, speechLang, type SpeechRecognitionLike } from "@/lib/speech";
import { agentAvailable } from "@/lib/agent-health";
import type { Phase } from "@/components/WainAiCall";

/**
 * Two window events between the button that starts a call and the call itself,
 * because the two cannot be in the same React tree.
 *
 * The button lives where a call is offered — her call centre (/callcenter and
 * /find), with one for سالم on his card there, and سالم's header on /salem
 * (since 7 October). The call cannot live on any of those pages:
 * `open_place` is a route change, the `<elevenlabs-convai>` element is created
 * imperatively inside `WainAiCall`, and a call a page owned would be torn down
 * by its own tool mid-sentence. So the call stays in the root layout and the
 * two talk across the gap.
 *
 * A window event rather than a context provider or a store: this is one
 * request and one status, between exactly two components, and wrapping the
 * whole app in a provider to carry them would put a client boundary around
 * every server-rendered page for a feature that is one button.
 *
 * `phase` travels back because the button has to be honest about what it
 * started — the pulse while ringing, the moving mouth while she talks, and
 * `aria-expanded` on a dialog it does not render. Without the return trip it
 * would be a button that claims nothing and reports nothing.
 */

const CALL = "wain-ai:call";
const PHASE = "wain-ai:phase";

let requestedAt = 0;
let requestedMode: CallMode | null = null;
let requestedPersona: CallPersona | null = null;
let lastPhase: Phase = "idle";

/** The agent, or the phone's own recogniser and our search (agent-health.ts). */
export type CallMode = "agent" | "local";

/**
 * Ask for a call. Do the gesture work (haptic, primeAudio) before this, and
 * say which call the tap prepared for — see takeRequestedMode.
 */
export function requestCall(mode: CallMode, persona: CallPersona = "shouq"): void {
  requestedAt = Date.now();
  requestedMode = mode;
  requestedPersona = persona;
  window.dispatchEvent(new Event(CALL));
}

/**
 * The tap's decision, once. The call used to decide again on its own, after a
 * window event, a render and a chunk fetch, and the two could disagree (the
 * 15-minute flag running out in between, or a refusal landing there): a
 * recogniser started in the tap and left holding the microphone, or one
 * started outside the gesture — WebKit's `not-allowed`, read as a blocked
 * microphone. Review of 7 October, reproduced on a bundle of this file.
 */
export function takeRequestedMode(): CallMode | null {
  const mode = requestedMode;
  requestedMode = null;
  return mode;
}

/**
 * Whose call the tap asked for, once — and null when no tap asked for one, so a
 * redial from the sheet keeps the persona of the call it is redialling. Each
 * launcher names its own.
 */
export function takeRequestedPersona(): CallPersona | null {
  const persona = requestedPersona;
  requestedPersona = null;
  return persona;
}

/**
 * Whether a call is on screen, or was asked for a moment ago and is still
 * loading. /search uses it to keep its box from grabbing focus under the call
 * sheet: the tap on /find pushes /search at once, and on Android the keyboard
 * that focus opens covered the hang-up button.
 */
export function callActive(): boolean {
  if (lastPhase !== "idle" && lastPhase !== "ended" && lastPhase !== "error") return true;
  return Date.now() - requestedAt < 3000;
}

/**
 * A question sent to /search by a tap that places no call: a key of her call
 * centre's pad, or a row of its recent calls. callActive() answers true for a
 * moment, for the same reason as above: the box taking focus as the page lands
 * would open a phone's keyboard over the answer that was asked for.
 */
export function noteAsked(): void {
  requestedAt = Date.now();
}

/**
 * Whether a call is on the line right now — ringing or live — so nothing else
 * on the page may talk into it. /search reads its answer aloud with the device
 * voice whenever read-aloud is on (one free call switches it on for good), and
 * her own `show_places` pushes /search in the middle of an agent call: the
 * caller heard the robot voice over hers, and the widget's open microphone
 * heard it too (measured on an agent build, 2 utterances during «متصل»). A
 * free call's answer still speaks: it lands at «answered», after the line.
 */
export function callListening(): boolean {
  return lastPhase === "ringing" || lastPhase === "live";
}

/* ── the microphone, asked for inside the tap ────────────────────────────────
 *
 * Agent mode's permission probe (WainAiCall.checkMic) used to run from the
 * call's own start, after the window event, the chunk fetch and an effect — so
 * the sheet's header comment said «ask for the microphone HERE, inside the tap»
 * over code that did not (14 October). Safari prompts for a microphone asked
 * for outside a gesture only sometimes, and a probe that is refused silently is
 * a call that says «على الخط» over a widget nobody can hear. The launcher starts
 * the probe here, synchronously in the tap, and the call adopts its answer the
 * way it adopts a recogniser the tap started.
 */
export type MicProbeResult = { ok: true } | { ok: false; name: string };

let micProbe: Promise<MicProbeResult> | null = null;

/** A permission probe, not a capture: the stream is released at once. */
export function probeMic(): void {
  const md = typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
  micProbe = md?.getUserMedia
    ? md.getUserMedia({ audio: true }).then(
        (stream) => {
          stream.getTracks().forEach((t) => t.stop());
          return { ok: true } as const;
        },
        (err: unknown) => ({ ok: false as const, name: (err as { name?: string } | null)?.name ?? "" })
      )
    : null;
}

/** The tap's probe, once. Null when no tap asked for one (a redial from the sheet). */
export function takeMicProbe(): Promise<MicProbeResult> | null {
  const p = micProbe;
  micProbe = null;
  return p;
}

/* ── listening, started inside the tap ────────────────────────────────────────
 *
 * The call is a lazy component in another tree, so it used to start the
 * recogniser after a window event, a chunk load and an effect — outside the
 * tap. WebKit wants `start()` inside the gesture and answers `not-allowed`
 * otherwise, which the call read as a blocked microphone (3 October: «ما وصلنا
 * صوتك» on iPhones with the microphone allowed). So in free mode the button
 * starts the engine synchronously, here, and the call adopts it.
 *
 * The engine can report before the call has attached — `start` in a few
 * milliseconds, an error at once — so every event is buffered and replayed in
 * order when it does.
 */
type RecEvent =
  | { kind: "start" }
  | { kind: "result"; e: Parameters<NonNullable<SpeechRecognitionLike["onresult"]>>[0] }
  | { kind: "error"; e: { error: string } }
  | { kind: "end" };

export interface RecHandlers {
  onstart: () => void;
  onresult: NonNullable<SpeechRecognitionLike["onresult"]>;
  onerror: NonNullable<SpeechRecognitionLike["onerror"]>;
  onend: () => void;
}

export interface PendingRecognition {
  rec: SpeechRecognitionLike;
  /** `start()` threw — nothing will ever arrive. */
  failed: boolean;
  attach(h: RecHandlers): void;
}

let pending: PendingRecognition | null = null;

/** Start listening now, inside the tap. Returns false where nothing can listen. */
export function startLocalRecognition(): boolean {
  pending?.rec.abort();
  pending = null;
  const rec = getRecognition();
  if (!rec) return false;
  rec.lang = speechLang();
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  const queue: RecEvent[] = [];
  let live: RecHandlers | null = null;
  const deliver = (ev: RecEvent) => {
    if (!live) return void queue.push(ev);
    if (ev.kind === "start") live.onstart();
    else if (ev.kind === "result") live.onresult(ev.e);
    else if (ev.kind === "error") live.onerror(ev.e);
    else live.onend();
  };
  rec.onstart = () => deliver({ kind: "start" });
  rec.onresult = (e) => deliver({ kind: "result", e });
  rec.onerror = (e) => deliver({ kind: "error", e });
  rec.onend = () => deliver({ kind: "end" });
  const handle: PendingRecognition = {
    rec,
    failed: false,
    attach(h) {
      live = h;
      for (const ev of queue.splice(0)) deliver(ev);
    },
  };
  try {
    rec.start();
  } catch {
    handle.failed = true;
  }
  pending = handle;
  return true;
}

/** The engine the tap started, once. Null when there is none. */
export function takeLocalRecognition(): PendingRecognition | null {
  const p = pending;
  pending = null;
  return p;
}

/** Returns an unsubscribe, so it can be an effect body. */
export function onCallRequest(fn: () => void): () => void {
  window.addEventListener(CALL, fn);
  return () => window.removeEventListener(CALL, fn);
}

export function publishPhase(phase: Phase): void {
  lastPhase = phase;
  window.dispatchEvent(new CustomEvent<Phase>(PHASE, { detail: phase }));
}

export function onPhase(fn: (phase: Phase) => void): () => void {
  const handler = (event: Event) => fn((event as CustomEvent<Phase>).detail);
  window.addEventListener(PHASE, handler);
  return () => window.removeEventListener(PHASE, handler);
}

/* ── getting the widget there before the tap does ─────────────────────────────
 *
 * Also here, and for the same reason as the events: the button and the call are
 * in different trees, and the work that has to start EARLY belongs to the
 * button while the work that has to be honest about it belongs to the call.
 * Both need one answer to «is the widget loaded», so it is owned once.
 *
 * The chain used to be strictly serial and to start at the tap: fetch the
 * WainAiCall chunk, mount it, only then create the <script>, cold DNS + TLS to
 * the CDN, the widget bundle itself, and only then a cold DNS + TLS to
 * ElevenLabs before a session can open. The visitor hears ring-back through all
 * of it.
 */

let warmed = false;

/**
 * This page loaded her widget and could not run it (WainAiCall finds out).
 * Kept for the page only: it is about this browser, not about the account, so
 * it is not agent-health's flag — that one also turns سالم's typed chat to the
 * guide, and his chat needs no widget.
 */
let widgetBroken = false;

export function markWidgetBroken(): void {
  widgetBroken = true;
}

/**
 * Whether a CALL should go to the agent: the account (agent-health) and this
 * browser's ability to run her widget. The launcher, the call and the warm-up
 * all ask this one question, so they cannot disagree about it.
 */
export function callAgentAvailable(): boolean {
  return !widgetBroken && agentAvailable();
}

/**
 * DNS and TLS to the voice service, on the first sign of interest — a hover,
 * a focus, a finger landing. A socket opened only for somebody who has
 * already reached for the button, and free to anyone who never does.
 */
export function warmCall(): void {
  // Nothing to warm for a device the agent refused lately (lib/agent-health.ts),
  // or a browser that could not run her widget: its next call is the free one.
  if (warmed || typeof document === "undefined" || !callAgentAvailable()) return;
  warmed = true;
  // The widget itself is on this origin now (vendor-widget.mjs), so only the
  // API is left to warm. Its fetches are CORS, hence `crossorigin`.
  const link = document.createElement("link");
  link.rel = "preconnect";
  link.href = WAIN_AI_API_ORIGIN;
  link.crossOrigin = "anonymous";
  document.head.appendChild(link);
}

let widgetLoad: Promise<void> | null = null;

/**
 * Load the widget bundle, once, and tell the truth about when it is there.
 *
 * The call component used to inject this script itself and treat «a tag with
 * this src exists» as «loaded», which was fine while it was the only injector.
 * It is not any more — the button starts the fetch on pointerdown — and that
 * shortcut would have made the call announce «متصل» over a bundle still on the
 * wire. A promise cannot be wrong about it.
 *
 * A rejection is deliberately NOT remembered: the network can be back by the
 * next tap, and the previous code retried on every dial.
 */
export function loadWidget(): Promise<void> {
  if (!widgetLoad) {
    widgetLoad = new Promise<void>((resolve, reject) => {
      if (!WAIN_AI_ANY_AGENT_ENABLED) {
        reject(new Error("agent mode is off"));
        return;
      }
      if (document.querySelector('script[data-wain-widget="loaded"]')) {
        resolve();
        return;
      }
      /**
       * Anything left from a failed attempt is dead and must go.
       *
       * A <script> fires `error` ONCE. An earlier version adopted a tag that
       * was already in the document and attached listeners to it, which is
       * correct for one still in flight and a trap for one that has already
       * failed: the listeners never fire and the promise never settles.
       *
       * Measured, because the sandbox blocks this CDN and so exercises the
       * failure path for real — the call sat on «يرن…» for the full
       * twenty-second dial timeout and then said «طوّلنا نرن», when the fetch
       * had failed at 926ms and should have said so.
       */
      document.querySelectorAll("script[data-wain-widget]").forEach((el) => el.remove());
      const script = document.createElement("script");
      script.dataset.wainWidget = "loading";
      script.src = WAIN_AI_WIDGET_SRC;
      // A changed file on the server is refused, not run. Same origin, so no
      // `crossorigin` is needed for the check to apply.
      script.integrity = WAIN_AI_WIDGET_INTEGRITY;
      script.async = true;
      // `load` means the file arrived and ran, not that it worked — WainAiCall
      // asks whether the element got defined before it mounts one.
      script.addEventListener("load", () => {
        script.dataset.wainWidget = "loaded";
        resolve();
      });
      script.addEventListener("error", () => {
        script.remove();
        reject(new Error("widget script failed"));
      });
      document.head.appendChild(script);
    });
    widgetLoad.catch(() => {
      widgetLoad = null;
    });
  }
  return widgetLoad;
}

/**
 * Start the bundle on a finger that is already down.
 *
 * pointerdown lands 100–300ms before the click it becomes, and that is most of
 * a cold connection. Separate from `warmCall` on purpose: a hover should not
 * pull the widget bundle for somebody who was on their way past.
 */
export function armCall(): void {
  if (!callAgentAvailable()) return;
  warmCall();
  void loadWidget().catch(() => {
    /* The dial will retry and report it honestly. Nothing to say here. */
  });
}
