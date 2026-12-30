"use client";

import { noteTypedQuestion } from "@/lib/agent-job";
import { haptic } from "@/lib/haptics";
import { primeAudio, sayNextAnswer, stop as stopVoice } from "@/lib/voice";
import { noteAsked } from "@/lib/wain-ai-bus";

/**
 * «ما تبي تتكلم؟ اختار رقم»: her call centre's six keys, a question each.
 *
 * `q` is what is asked, in the words the search leads with a good place for.
 * They are the key's own word, but for two: «مطعم» puts ميس الغانم first where
 * «مطاعم» does not, and «مع العيال» alone is half a sentence in the search box.
 * Six and no more: one screen of a phone, and each one a word nobody has to
 * think about. tests/call-log.test.mjs asks all six at every season and hour,
 * and holds each answer to a recorded one.
 */
export interface CallKey {
  ar: string;
  q: string;
  /** CategoryIcon's name for it. */
  icon: string;
}

export const CALL_KEYS: readonly CallKey[] = [
  { ar: "قهوة", q: "قهوة", icon: "coffee" },
  { ar: "مطاعم", q: "مطعم", icon: "cutlery" },
  { ar: "بحر", q: "بحر", icon: "palm" },
  { ar: "مع العيال", q: "طلعة مع العيال", icon: "ferris" },
  { ar: "تسوّق", q: "تسوق", icon: "bag" },
  { ar: "معالم", q: "معالم", icon: "tower" },
];

/**
 * Ask شوق by pressing something, a key or one of the recent calls, and be
 * answered the way her free call answers: the results on /search with her card
 * on top, said in her own recorded voice.
 *
 * Call it inside the tap. An iPhone lets a page make sound only from there, and
 * the answer is said a page later (primeAudio). Only this answer is said: a call
 * leaves «اقرا لي الجواب» on for good, and a key must not (sayNextAnswer).
 */
export function askShouq(q: string, go: (href: string) => void): void {
  haptic("tap");
  stopVoice();
  primeAudio();
  sayNextAnswer();
  try {
    // The call's own hand-over: her card answers at once, with no wait for more
    // typing.
    sessionStorage.setItem("wain:asked", q);
  } catch {
    /* private mode: she answers all the same */
  }
  noteAsked();
  // Answered on this device, like a typed question, so no agent is told it.
  noteTypedQuestion(q);
  go(`/search?q=${encodeURIComponent(q)}`);
}

/**
 * What the answer is made of, fetched as a finger lands or a mouse arrives: the
 * page it is on, and the search behind it. The same two files the call asks for
 * while it rings (WainAiCall), so a key costs a visitor who presses none nothing.
 */
export function warmAnswer(prefetch: (href: string) => void): void {
  prefetch("/search");
  void Promise.all([import("@/lib/search"), import("@/lib/answer-order")]).catch(() => {
    /* the page asks again, and says so if it cannot */
  });
}
