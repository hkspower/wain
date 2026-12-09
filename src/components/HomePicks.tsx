"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { picksFor } from "@/lib/home-picks";
import { kuwaitHour, kuwaitMonth } from "@/lib/kuwait-time";

/**
 * Three one-tap picks under the hero that fit the hour (owner, 9 December):
 * the first screen on a phone offered only the sun and «دوّر باسم المكان».
 * The words and why each is safe at its hour are in lib/home-picks.ts.
 *
 * The export is built once, so the hour is read in the browser: the row is
 * empty in the HTML and filled after mount, with its height kept so nothing
 * below it moves. Rendering a guess at build time would show «ريوق» at night
 * to anyone whose script was slow.
 */
export default function HomePicks() {
  const [picks, setPicks] = useState<readonly string[] | null>(null);
  useEffect(() => {
    const now = new Date();
    setPicks(picksFor(kuwaitHour(now), kuwaitMonth(now)));
  }, []);
  return (
    <nav aria-label="وين الطلعة اليوم؟" className="flex min-h-tap flex-wrap items-center justify-center gap-2">
      {picks?.map((q) => (
        <Link
          key={q}
          href={`/search/?q=${encodeURIComponent(q)}`}
          className="inline-flex min-h-tap items-center rounded-full border border-line-control bg-white px-4 text-sm font-semibold text-ink-800 shadow-xs transition hover:bg-sand-100"
        >
          {q}
        </Link>
      ))}
    </nav>
  );
}
