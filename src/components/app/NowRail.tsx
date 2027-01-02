"use client";

import { useEffect, useState } from "react";
import { kuwaitDay } from "@/lib/kuwait-time";
import { toArabicDigits } from "@/lib/place-kit";

/** What a card needs. The rest of the record comes with the answer (told.ts). */
export interface NowCard {
  id: string;
  title: string;
  where: string;
  from?: string;
  until?: string;
}

const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

/**
 * What is on in Kuwait, a card each, on the home screen («trands at kuwait»,
 * 23 December). A tap asks شوق, whose answer opens on the one that was tapped.
 *
 * The cards are in the page's HTML, chosen on the day it was built, and a page
 * can be older than that: what has ended since is taken off as soon as the
 * browser says what day it is, and with nothing left there is no section.
 */
export default function NowRail({ cards, onAsk }: { cards: readonly NowCard[]; onAsk: (id?: string) => void }) {
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => setToday(kuwaitDay()), []);
  const on = today ? cards.filter((c) => !c.until || c.until >= today) : cards;
  if (!on.length) return null;
  return (
    <section className="mt-4" data-now="">
      <div className="mb-2.5 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-xl font-bold text-ink-900">صاير بالكويت</h2>
        {/* The first category is «الكل» as well. */}
        <button type="button" onClick={() => onAsk()} aria-label="الكل: صاير بالكويت" className="link min-h-tap min-w-tap shrink-0 text-end text-sm font-semibold">
          الكل
        </button>
      </div>
      <ul role="list" className="-mx-2.5 flex snap-x snap-proximity gap-2.5 overflow-x-auto overscroll-x-contain scroll-px-2.5 px-2.5 pb-2 [scrollbar-width:none] sm:-mx-4 sm:scroll-px-4 sm:px-4 [&::-webkit-scrollbar]:hidden">
        {on.map((c) => {
          const started = !c.from || (today !== null && c.from < today);
          const [, m, d] = (c.from ?? "").split("-");
          return (
            <li key={c.id} className="flex w-60 shrink-0 snap-start">
              {/* The date is a pill above the title, not a square beside it (31 December,
                  on the review sheet): the sub-line takes the card's full text width,
                  and the square's 52px was the tallest thing on the card. */}
              <button
                type="button"
                onClick={() => onAsk(c.id)}
                className="flex w-full flex-col items-start gap-1.5 rounded-3xl border border-line-control bg-white p-3 text-start shadow-xs transition hover:border-ink-900"
              >
                <span className="inline-flex h-6 items-center rounded-full bg-coral-600 px-2.5 text-xs font-bold leading-none text-white">
                  {/* «اليوم» on its own day, as her list says: a concert at 9:30
                      tonight said «الحين» from midnight. */}
                  {started ? "الحين" : c.from === today ? "اليوم" : `${toArabicDigits(Number(d))} ${MONTHS[Number(m) - 1]}`}
                </span>
                <span className="block w-full min-w-0">
                  <span className="line-clamp-2 block font-semibold leading-snug text-ink-900">{c.title}</span>
                  <span className="mt-0.5 block truncate text-xs text-ink-600">{c.where}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
