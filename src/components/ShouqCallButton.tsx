"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { IconCall, IconPhone } from "@/components/icons";
import { haptic } from "@/lib/haptics";
import { primeAudio, stop as stopVoice } from "@/lib/voice";
import { agentEnabledFor, callCopy, type CallPersona } from "@/lib/wain-ai";
import {
  armCall,
  callAgentAvailable,
  onPhase,
  probeMic,
  requestCall,
  startLocalRecognition,
  warmCall,
} from "@/lib/wain-ai-bus";
import type { Phase } from "@/components/WainAiCall";

/**
 * The call button: hers on her call centre (ShouqCenter, at /callcenter and
 * /find), and his on his card there and in his chat's header.
 *
 * She used to be a coral button floating over the corner of every page, then
 * over the corner of /search, then inside the search box beside its own
 * dictation mic — two microphone-ish icons offering what a visitor reads as
 * the same thing. Since 1 October there is one way to call her, on request, and
 * every other «كلّم شوق» is a link to it. His call is placed with the same
 * component (7 October), so the two taps cannot drift apart.
 *
 * What it is NOT is the call itself. That stays mounted in the root layout, or
 * `open_place` would kill it while navigating; this only asks. See
 * `lib/wain-ai-bus.ts`.
 */
export default function ShouqCallButton({
  className = "",
  onTapped,
  persona = "shouq",
  size = "sm",
}: {
  className?: string;
  /**
   * "call" is her call centre's: a big green round button with a handset, the
   * one thing to press on her card. Her photo is on that card, so the button can
   * be what every phone's call button is. It lies on the sea, so it has the
   * white ring the red one has there, on the call sheet. "sm" is the inline
   * size-8 launcher, kept as the default so nothing that still renders it has to
   * change.
   *
   * "pill" is his: a green pill with a handset and «كلّم سالم» beside it from
   * 400px. At 320 his header also holds the back button, his face, his name and
   * the read-aloud toggle, and his card on her call centre his face, his name
   * and «اكتب له», so the words go before anything else does. It was coral until
   * 7 October, and a red handset reads as «hang up» on a phone; green is what
   * every phone's call button is.
   */
  size?: "sm" | "call" | "pill";
  /**
   * Run synchronously right after the call is requested — for a surface that
   * has to move on. /find pushes /search here, where every call's answers
   * land. Not an `onClick` on a wrapper, because the tap has to reach
   * `primeAudio` and the recogniser first, and a bubbling handler that
   * navigates could unmount this button mid-gesture.
   */
  onTapped?: () => void;
  /**
   * Whose call this places: her agent («shouq», the default) or his («salem»).
   * Each has its own agent, so this button never reaches the other one's — see
   * `agentIdFor` in `lib/wain-ai.ts`. Its words follow the same choice.
   */
  persona?: CallPersona;
}) {
  const copy = callCopy(persona);
  const [phase, setPhase] = useState<Phase>("idle");
  const phaseRef = useRef<Phase>("idle");
  phaseRef.current = phase;

  useEffect(() => onPhase(setPhase), []);

  const open = phase !== "idle";
  /**
   * Only when she is known to be producing speech — see `WainAiCall`, which
   * holds the whole argument. `live` is the LISTENING state, and in agent mode
   * it is the entire call, so this animated a mouth for minutes over a widget
   * that had said nothing. The launcher cannot know better than the call can:
   * the phase is all that crosses the bus, and `answering` is the only value
   * in it that means speech.
   */
  const talking = phase === "answering";

  /**
   * Fetch the call before it is asked for.
   *
   * `pointerenter` and `focus` start the chunk's fetch: a pointer arriving on a
   * desktop is usually a second of warning. `pointerdown` and `touchstart` arm
   * the call (armCall), 100–300ms before the click a finger makes. All of them
   * start a fetch the tap was about to start anyway, and none happens to a
   * visitor who never goes near the button — which is the whole point of the
   * call being a separate chunk.
   */
  const preload = useCallback(() => {
    // A load that fails here is the call's to report (WainAi's loader, on
    // the tap). Left unhandled, these warm-ups each added a page error of
    // their own for the same failed chunk — three were measured for one tap.
    void import("@/components/WainAiCall").catch(() => {});
    // …and the origin the call's session is dialled on after that. The chunk
    // is ours and near; the session's API host is not, and used to be dialled
    // cold (the call uses two origins, the chunk's and the API's).
    warmCall();
  }, []);

  /**
   * A finger already down is a call about to be placed, so fetch the bundle.
   *
   * Kept off the hover path deliberately — half a megabyte is not something to
   * spend on a pointer crossing the button on its way somewhere else.
   */
  const arm = useCallback(() => {
    void import("@/components/WainAiCall").catch(() => {});
    armCall();
  }, []);

  const onTap = useCallback(() => {
    /**
     * Spend the gesture HERE, synchronously, before anything is awaited.
     *
     * iOS will not unlock an audio element or resume an AudioContext outside a
     * user gesture. The call mounts in another tree, an event and a chunk
     * fetch later, by which time the activation is gone — so the ring-back
     * would simply never sound: no error, no fallback, a silent call.
     */
    haptic("tap");
    primeAudio();

    /**
     * Ring on the tap, not when the chunk lands.
     *
     * The call sets «ringing» itself, but only once it has loaded, and a call
     * button that does visibly nothing for that moment reads as broken —
     * worse here than on any other button, because the one thing everybody
     * knows about phones is that they ring at once. The bus overwrites this
     * with the real phase a moment later, which is the same value.
     *
     * «answered» is a call waiting for its next question (the bar over the
     * results), and a tap then starts that question: free, like idle.
     */
    const free =
      phaseRef.current === "idle" ||
      phaseRef.current === "ended" ||
      phaseRef.current === "error" ||
      phaseRef.current === "answered";
    /**
     * A call that is starting cuts whatever she is still saying. An answer
     * being read out (from /salem's chat, or the last call's) would otherwise
     * talk over the ring-back and her greeting for the first second of the
     * call. Only a start: a tap on a call that is already live leaves her alone.
     * Here, in the gesture, because the call itself mounts a chunk later.
     */
    if (free) stopVoice();
    /**
     * And start listening HERE too, with no agent — see
     * `startLocalRecognition`. WebKit starts recognition only inside the
     * gesture, and the call that used to start it is a chunk and an effect
     * away from this tap. With an agent, the microphone PROBE starts here for
     * the same reason (`probeMic`). The call is told which way this tap went
     * rather than asking again (takeRequestedMode).
     */
    const local = !agentEnabledFor(persona) || !callAgentAvailable();
    if (free && local) startLocalRecognition();
    if (free && !local) probeMic();
    setPhase((p) => (p === "idle" || p === "ended" || p === "error" || p === "answered" ? "ringing" : p));
    requestCall(local ? "local" : "agent", persona);
    onTapped?.();
  }, [onTapped, persona]);

  return (
    <button
      type="button"
      onClick={onTap}
      onPointerEnter={preload}
      onFocus={preload}
      onPointerDown={arm}
      onTouchStart={arm}
      // The "call" button has «اتصال» printed under it, so its name starts with
      // that word: a name that leaves out the visible label is the one a
      // voice-control user cannot say («اضغط اتصال» has to find it). The pill's
      // name is its visible words, first and whole, for the same reason.
      aria-label={size === "pill" ? copy.callShouq : `${size === "call" ? "اتصال — " : ""}${copy.launcher} — ${copy.callHint}`}
      // Not while the call is only the bar: «answered» renders #wain-ai-bar and
      // no #wain-ai-panel, and سالم's pill on /salem told a screen reader it had
      // a dialog open that was not on the page. The ring below still shows the
      // call is up; only the claim about the dialog follows the dialog.
      aria-expanded={open && phase !== "answered"}
      // The same condition as aria-expanded, because the panel is on the page
      // only then. Naming it while idle pointed a screen reader at an element
      // that did not exist.
      aria-controls={open && phase !== "answered" ? "wain-ai-panel" : undefined}
      // Whose button it is. The sheet gives the focus back by it: her call
      // centre has both, and his call used to end on hers (WainAiCall). The
      // tests find a launcher by it too, not by aria-controls, which comes and
      // goes with the panel.
      data-shouq-launcher={persona}
      // size-8, not the size-6 floor: this holds an actual icon and an
      // animated ring, not a text glyph, so it needs padding the floor's bare
      // 24px does not leave — at size-6 the size-5 icon would touch the
      // button's own edge. 32px keeps the icon's ~45% share of the button
      // (20/44 before, 16/32 now) and still clears the floor with margin.
      className={`relative grid place-items-center overflow-hidden rounded-full transition ${
        size === "call"
          ? "size-24"
          : size === "pill"
            ? "min-h-11 min-w-11 grid-flow-col gap-1.5 px-3 text-sm font-semibold"
            : "size-8"
      } ${
        size === "pill"
          ? `bg-palm-600 text-white hover:bg-palm-700 active:scale-95 ${open ? "ring-4 ring-palm-500" : ""}`
          : size === "call"
            ? `bg-palm-600 text-white shadow-md ring-4 hover:bg-palm-700 active:scale-95 ${open ? "ring-palm-500" : "ring-white"}`
            : open
              ? "bg-palm-600 text-white shadow-md"
              : "text-palm-700 hover:bg-palm-500/10"
      } ${className}`}
    >
      {size === "call" ? (
        <IconPhone className="size-11" />
      ) : (
        // Alone in the pill's circle it is the whole label, and 16px of it in 44
        // read as a speck; beside its words it is a letter's height.
        <IconCall className={`${size === "pill" ? "size-5 min-[400px]:size-4" : "size-4"} ${phase === "ringing" || talking ? "call--live" : ""}`} />
      )}
      {size === "pill" && (
        <span aria-hidden="true" className="sr-only min-[400px]:not-sr-only">
          {copy.callShouq}
        </span>
      )}
      {phase === "ringing" && (
        <span
          aria-hidden="true"
          className="absolute inset-0 animate-ping rounded-full bg-palm-500/40 motion-reduce:animate-none"
        />
      )}
    </button>
  );
}
