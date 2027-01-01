"use client";

import { IconSpeaker, IconSpeakerOff } from "@/components/icons";
import type { SpeechPart } from "@/lib/voice-lines";
import {
  NAMED_VOICE,
  PERSONAS,
  prepare,
  setEnabled,
  setPersona,
  speak,
  stop,
  useVoice,
  type PersonaId,
} from "@/lib/voice";

const PERSONA_ORDER: PersonaId[] = ["shouq", "salem"];

/**
 * The صوت وين switch: turn spoken suggestions on or off and pick who talks —
 * شوق or سالم. The preference sticks (locally, on this device only).
 */
export default function VoiceControls() {
  const { enabled, persona, once } = useVoice();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => setEnabled(!enabled)}
        aria-pressed={enabled}
        className={`flex min-h-tap items-center gap-2 rounded-full px-4 text-sm font-semibold transition ${
          enabled
            ? "bg-coral-600 text-white shadow-sm hover:bg-coral-700"
            : "border border-line-control bg-white text-ink-600 hover:border-ink-900 hover:text-ink-900"
        }`}
      >
        {enabled ? <IconSpeaker className="icon-pop size-4" /> : <IconSpeakerOff className="icon-pop size-4" />}
        اقرا لي الجواب
      </button>

      {/* Not for the one answer a key asked for (sayNextAnswer): the picker took a
          line of its own on a phone, and going when she finished it pulled the
          page up under the reader. */}
      {enabled && !once && (
        <div className="flex items-center gap-1 rounded-full border border-line bg-white p-1" role="group" aria-label="اختار الصوت">
          {PERSONA_ORDER.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setPersona(id)}
              aria-pressed={persona === id}
              title={PERSONAS[id].descAr}
              className={`min-h-9 rounded-full px-4 text-sm font-semibold transition ${
                persona === id
                  ? "bg-coral-600 text-white"
                  : "text-ink-600 hover:text-ink-900"
              }`}
            >
              {PERSONAS[id].nameAr}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Explicit "say it" button — plays an utterance on click regardless of the
 * auto-suggest toggle, since the click itself is the request.
 */
export function SpeakButton({
  parts,
  label,
  compact = false,
}: {
  parts: SpeechPart[];
  label: string;
  /**
   * One of several actions in a row on a phone: the speaker alone, its words
   * kept for a screen reader, so «وقّف الصوت» — longer than «اسمعها» — cannot
   * push the row onto a second line while she speaks. The words are back
   * from `sm`.
   */
  compact?: boolean;
}) {
  const { speaking, persona } = useVoice();
  const text = speaking ? "وقّف الصوت" : NAMED_VOICE ? `${label} بصوت ${PERSONAS[persona].nameAr}` : label;

  return (
    <button
      type="button"
      // As the finger lands or the mouse arrives, so the first word is not kept
      // waiting for its file.
      onPointerEnter={() => prepare(parts)}
      onPointerDown={() => prepare(parts)}
      onClick={() => (speaking ? stop() : speak(parts))}
      aria-pressed={speaking}
      className={`inline-flex min-h-tap items-center gap-2 rounded-xl text-sm font-semibold transition ${
        compact ? "min-w-tap justify-center border px-2 sm:px-3" : "px-4 py-2.5"
      } ${
        speaking
          ? `bg-coral-600 text-white hover:bg-coral-700 ${compact ? "border-coral-600" : ""}`
          : compact
            ? "border-line-control bg-white text-ink-900 hover:border-ink-900"
            : "bg-coral-600 text-white hover:bg-coral-700"
      }`}
    >
      {speaking ? <IconSpeakerOff className="size-4" /> : <IconSpeaker className="size-4" />}
      {compact ? <span className="sr-only sm:not-sr-only">{text}</span> : text}
    </button>
  );
}
