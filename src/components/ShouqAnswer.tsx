"use client";

import Link from "next/link";
import { SpeakButton } from "@/components/VoiceControls";
import { IconChat, IconSend } from "@/components/icons";
import { IconShouq } from "@/components/icons-rare";
import { WAIN_AI_COPY, salemHandoff } from "@/lib/wain-ai";
import type { SpeechPart } from "@/lib/voice-lines";

/**
 * شوق's answer, on the page instead of only in the air.
 *
 * `answerParts` builds a real reply to every search — the place to try and
 * where it is, then when to go, or the Kuwaiti summer's warning instead when
 * the place is open to it. The search page has always computed that and then
 * done one thing with it: `speak()`.
 *
 * صوت وين is off unless you turn it on, so for almost everyone the answer was
 * computed and thrown away. شوق hands you to this page — «the search page's
 * own summary is the reply», says the call — and the summary was inaudible and
 * invisible at the same time. A typed search met a list of cards and no sign
 * that anybody had been asked anything.
 *
 * So the parts are rendered. Same sentences, same order, same source: there is
 * no second copy of what she says, which is the only way the spoken and the
 * written answer cannot drift.
 *
 * ## Why the line is a link
 *
 * One of her parts is about a specific place — «جرّب …» — and `answerParts`
 * says which by keying it `try-<slug>`. A sentence recommending a place, that
 * you cannot press, is a dead end in the middle of the answer. That line is a
 * link; the rest stay text, because «روح بالليل» is not somewhere you can go.
 * (There used to be two: the alternative, «وإذا تبي غيره», was cut from the
 * answer on 3 October — it is the second card in the list underneath.)
 */

/** The slug a part is about, if it is about one. */
function slugOf(key: string | undefined): string | null {
  if (!key) return null;
  const m = /^try-(.+)$/.exec(key);
  return m ? m[1] : null;
}

/** The heat warnings, which have to read as caution rather than as prose. */
const isWarning = (key: string | undefined) => key?.startsWith("summer-") ?? false;

/**
 * One line first, the rest a tap away — 3 October, on request.
 *
 * The whole answer used to be drawn open: intro, recommendation, best time,
 * the heat warning, «وإذا تبي غيره» and the alternative. On a 390 phone that
 * was ~320px of card, and the first result row started at ~640px — under the
 * card, which named the same two places the list was about to. So the card
 * leads with the one line that answers the question (her recommendation, or
 * on a miss the line saying what to try), keeps a heat warning visible
 * because it is a caution rather than detail, and folds the rest into a
 * native <details>. Every part is still rendered — the spoken answer and the
 * written one are still the same parts — only the reading order changed.
 *
 * Since the answer was shortened (3 October) «the rest» is the best time, or
 * nothing: a heat line replaces the best time, and it is shown, not folded.
 * The header is her name alone; «— أقترح عليك:» beside it went with the
 * spoken intro it echoed.
 */
export default function ShouqAnswer({
  parts,
  query,
  fromCall = false,
  onShare,
  onToSalem,
}: {
  parts: SpeechPart[];
  /** The question, for «كمّل مع سالم» — the same question, in his chat. */
  query?: string;
  /** The question came from her call, not the box — his chat says which. */
  fromCall?: boolean;
  /** «رسّلها للربع» for the place she named: the page's own share panel, on it. */
  onShare?: (slug: string) => void;
  /** «كمّل مع سالم» was pressed: the page hands him the job it is holding. */
  onToSalem?: () => void;
}) {
  if (parts.length === 0) return null;

  // The recommendation if there is one, else the first thing she actually
  // says (the echo of a spoken question is not an answer, so it is skipped,
  // and so is a note — a greeting said back, «ما عندي «ياباني» بالضبط»).
  const placeAt = parts.findIndex((p) => p.key?.startsWith("try-"));
  const lead = placeAt >= 0 ? placeAt : parts.findIndex((p) => !p.optional && !isWarning(p.key) && !p.note);
  const warnings = parts.filter((p) => isWarning(p.key));
  // Notes keep their place around the lead and are never folded: the one
  // before it is what she says first, the one after it is the question back.
  const before = parts.filter((p, i) => p.note && i < lead);
  // What the first row under this card says is left to it: a concert was
  // described twice in a row, in the same words. She still says it.
  const after = parts.filter((p, i) => p.note && !p.row && i > lead);
  const rest = parts.filter((p, i) => i !== lead && !isWarning(p.key) && !p.note);
  const recommended = placeAt >= 0 ? slugOf(parts[placeAt].key) : null;

  return (
    <section
      aria-label={`${WAIN_AI_COPY.name} — ${WAIN_AI_COPY.role}`}
      className="mb-4 rounded-3xl border border-line bg-white p-4 sm:p-5 shadow-xs"
    >
      <div
        /**
         * The page's one live region for what was found (the call bar, while
         * it is up, carries its own for the call).
         *
         * The result count used to be the only thing announced, so a screen
         * reader heard «٧ نتيجة» and nothing about what any of them were. Two
         * polite regions on one page announce twice per query, so this takes
         * the role and the count gives it up: the answer names the top place,
         * which is strictly more than a number.
         *
         * `aria-atomic` because half an updated sentence is worse than a whole
         * one repeated.
         *
         * Her words, not the card. The section was the region until 2
         * December, and «اسمعها» sat inside it: the button reads «وقّف الصوت»
         * while she speaks and «اسمعها» after, so every spoken answer changed
         * the region twice more, and each change asked a screen reader for the
         * whole card again, over the device voice reading the same sentences
         * (2 December's call-centre scan, C13). The heat warning is inside,
         * because it is a caution; the folded rest, «اسمعها» and the two ways
         * on are outside. No class: the card looks as it did.
         */
        aria-live="polite"
        aria-atomic="true"
      >
        <div className="flex items-start gap-2.5">
          <span aria-hidden="true" className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-coral-100 text-coral-700">
            <IconShouq className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-xs font-semibold text-ink-500">{WAIN_AI_COPY.name}</h2>
            {before.map((part, i) => (
              <Part key={`b${i}`} part={part} />
            ))}
            {lead >= 0 && <Part part={parts[lead]} lead />}
            {after.map((part, i) => (
              <Part key={`a${i}`} part={part} />
            ))}
          </div>
        </div>

        {warnings.map((part, i) => (
          <Part key={i} part={part} />
        ))}
      </div>

      {/* Everything her answer leads to, in one row (22 December, on request).
          It was two: «جوابها كامل» with a black «اسمعها» at the far end, then
          the two ways on under them — four actions, three weights, 100px.
          One is filled now, sending the place to the group, and the rest are
          quiet beside it. Where to go from here has been on the card since
          3 October: a call used to end on this page with the share panel a
          screen further down, unmentioned.

          «جوابها كامل» is last and takes the whole line when it opens, so
          what it unfolds reads as a paragraph and not as a fourth column.

          Under 390 the first gives up its icon, or the fourth is on a line of
          its own: Rubik is wider than the font this row was fitted in. */}
      <div data-answer-actions="" className="mt-3 flex flex-wrap items-start gap-1 sm:gap-2">
        {recommended && onShare && (
          <button
            type="button"
            onClick={() => onShare(recommended)}
            className="inline-flex min-h-tap items-center gap-1.5 rounded-xl bg-coral-600 px-2.5 text-sm font-semibold text-white transition hover:bg-coral-700 max-[374px]:px-2 sm:px-3"
          >
            <IconSend className="size-4 max-[389px]:hidden" aria-hidden="true" />
            رسّلها للربع
          </button>
        )}
        {query && (
          <Link
            href={salemHandoff(query, fromCall ? "call" : "shouq")}
            onClick={onToSalem}
            className="inline-flex min-h-tap items-center gap-1.5 rounded-xl border border-line-control bg-white px-2.5 text-sm font-semibold text-ink-900 transition hover:border-ink-900 max-[374px]:px-2 sm:px-3"
          >
            {/* No room for it in a phone's one row. */}
            <IconChat className="size-4 max-sm:hidden" aria-hidden="true" />
            {WAIN_AI_COPY.toSalem}
          </Link>
        )}
        {/* The same parts, out loud. Not a second answer — the same one. */}
        <SpeakButton parts={parts} label="اسمعها" compact />
        {rest.length > 0 && (
          <details className="group/more min-w-0 open:basis-full">
            <summary className="inline-flex min-h-tap cursor-pointer list-none items-center gap-1 px-0.5 text-xs font-semibold text-ink-700 underline-offset-2 hover:underline [&::-webkit-details-marker]:hidden">
              <span aria-hidden="true" className="transition group-open/more:rotate-90">‹</span>
              جوابها كامل
            </summary>
            <div className="mt-1 space-y-1.5">
              {rest.map((part, i) => (
                <Part key={i} part={part} />
              ))}
            </div>
          </details>
        )}
      </div>
    </section>
  );
}

function Part({ part, lead = false }: { part: SpeechPart; lead?: boolean }) {
  const slug = slugOf(part.key);

  // Only the lead names a place now: the second place, which was drawn here
  // as a link with its icon, left the answer on 3 October.
  if (slug) {
    return (
      <Link
        href={`/places/${slug}/`}
        className="group mt-0.5 -mx-1 flex items-start gap-2 rounded-xl px-1 py-0.5 transition hover:bg-coral-50"
      >
        <span className="text-sm font-semibold leading-relaxed text-ink-900">
          {part.text}
        </span>
      </Link>
    );
  }

  if (isWarning(part.key)) {
    return (
      <p className="mt-2 rounded-2xl bg-coral-50 px-3 py-2 text-sm leading-relaxed text-ink-900">
        {part.text}
      </p>
    );
  }

  return (
    <p
      // The echo — what she heard you ask — is the only part with no key at
      // all, and it is a question, not advice. Quieter, so the answer under
      // it is the thing that reads first.
      className={
        part.optional
          ? "px-2 text-xs text-ink-500"
          : lead
            ? "mt-0.5 text-sm font-semibold leading-relaxed text-ink-900"
            : part.note
              ? "mt-0.5 text-sm leading-relaxed text-ink-700"
              : "px-2 text-sm leading-relaxed text-ink-600"
      }
    >
      {part.text}
    </p>
  );
}
