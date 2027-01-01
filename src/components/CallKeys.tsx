"use client";

import { useRouter } from "next/navigation";
import CategoryIcon from "@/components/CategoryIcon";
import { CALL_KEYS, warmAnswer } from "@/lib/call-keys";
import { toArabicDigits } from "@/lib/place-kit";

/**
 * Three to a row, and two when a third would be too narrow for «مع العيال» at
 * large text. The 1.25rem is the two gaps and a little over, or a fraction of a
 * pixel lost in the division leaves room for two.
 */
const PAD = "grid grid-cols-[repeat(auto-fit,minmax(max(4.75rem,(100%_-_1.25rem)/3),1fr))] gap-2";

/**
 * The pad, drawn as a phone's: the number big, what it asks for under it.
 *
 * Left to right, on a page that runs the other way, on purpose: a phone's pad
 * starts at the left in Arabic too, and «١» is looked for in the corner a thumb
 * already knows. The words inside a key are Arabic and read as they always do.
 *
 * What a key does is the page's to say. Her call centre asks شوق; the call
 * sheet, which draws the same pad when a phone cannot listen, closes itself
 * first and may be سالم's (WainAiCall). `tall` is the page's: on a computer the
 * pad stands beside her card and is the better part of its height.
 */
export default function CallKeys({ onKey, tall = false }: { onKey: (q: string) => void; tall?: boolean }) {
  const router = useRouter();
  const warm = () => warmAnswer(router.prefetch);
  return (
    <ul role="list" dir="ltr" className={PAD} data-call-keys="">
      {CALL_KEYS.map((key, i) => (
        <li key={key.q} className="@container">
          <button
            type="button"
            onPointerEnter={warm}
            onPointerDown={warm}
            onFocus={warm}
            onClick={() => onKey(key.q)}
            className={`flex h-full min-h-19 w-full flex-col items-center justify-center gap-1.5 rounded-2xl border border-line-control bg-white px-1 py-2 text-ink-900 transition hover:border-ink-900 active:bg-coral-50 ${tall ? "lg:min-h-28 lg:gap-2.5" : ""}`}
          >
            <span className="font-display text-4xl font-bold leading-none">{toArabicDigits(i + 1)}</span>
            {/* 5.5rem is a key «مع العيال» fits beside its icon in. In a narrower
                one, at large text, the icon goes over the word, in all six. */}
            <span dir="rtl" className="inline-flex items-center gap-1 text-sm font-semibold leading-tight min-[360px]:gap-1.5 @max-[5.5rem]:flex-col">
              <CategoryIcon name={key.icon} className="size-4 shrink-0 min-[360px]:size-4.5" />
              {key.ar}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
