"use client";

import { useEffect, useState } from "react";
import { IconPinSolid } from "@/components/icons";
import { kuwaitDay } from "@/lib/kuwait-time";
import { firstDay, restOfWhen, soon } from "@/lib/on-when";

/** What a card needs. The rest of the record comes with the answer (told.ts). */
export interface NowCard {
  id: string;
  title: string;
  where: string;
  when?: string;
  from?: string;
  until?: string;
}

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
          const day = firstDay(c);
          const word = today ? soon(c, today) : null;
          const rest = restOfWhen(c.when, c.from, word);
          return (
            <li key={c.id} className="flex w-64 shrink-0 snap-start">
              {/* When, what, where, in a place card's own frame (2 January). The
                  hour was not on the card at all. It stands beside the day, not
                  on a line of its own: that line put the first places' names
                  under a phone's tab bar. A long one takes two close lines there
                  (2px): cut to one, a computer's card said «…٨:٣٠» with half the
                  night missing. */}
              <button
                type="button"
                onClick={() => onAsk(c.id)}
                className="flex w-full flex-col items-start rounded-3xl border border-line bg-white p-4 text-start shadow-xs sm:p-5 transition hover:border-line-strong hover:shadow-md"
              >
                <span className="flex w-full items-center gap-1.5">
                  <span className="inline-flex h-6 shrink-0 items-center rounded-full bg-coral-600 px-2.5 text-xs font-bold leading-none text-white">
                    {word ?? (day ? `${day.day} ${day.month}` : "الحين")}
                  </span>
                  {rest && <span data-when="" className="min-w-0 line-clamp-2 text-xs font-medium leading-[13px] text-ink-800">{rest}</span>}
                </span>
                <span className="mt-1.5 line-clamp-2 font-display font-bold leading-snug text-ink-900">{c.title}</span>
                <span className="mt-auto flex w-full items-center gap-1 pt-1 text-xs text-ink-600">
                  <IconPinSolid className="size-3 shrink-0 text-coral-600" />
                  <span className="truncate">{c.where}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
