"use client";

import Link from "next/link";
import { useState } from "react";
import { FactLinks } from "@/components/PlaceFacts";
import { IconOpen, IconPinSolid } from "@/components/icons";
import { IconInstagram } from "@/components/icons-rare";
import { cafeMapsUrl, type Cafe } from "@/lib/cafes";
import { instagramUrl } from "@/lib/place-facts";
import { kuwaitDay } from "@/lib/kuwait-time";
import { toArabicDigits } from "@/lib/place-kit";
import { keepTimes } from "@/lib/spoken-times";
import type { Told } from "@/lib/told";
import type { Trend } from "@/lib/trends";

export { tell, trendsFor, cafesFor } from "@/lib/told";

/**
 * The rows under an answer that is not «where»: the cafés, what is on, and the
 * phone of the place a fact was asked about (lib/told.ts has her words).
 *
 * It arrives with the answer engine and holds the records, so neither the page
 * nor سالم's chat pays for them before a question.
 */

/** How many rows are drawn before «وريني الباقي». */
const FIRST = 5;

const BOX = "rounded-3xl border border-line bg-white p-4 shadow-xs sm:p-5";

function More({ left, onMore }: { left: number; onMore: () => void }) {
  if (left <= 0) return null;
  return (
    <button
      type="button"
      onClick={onMore}
      className="mt-2 flex min-h-11 w-full items-center justify-center rounded-xl border border-dashed border-line-strong px-4 text-sm font-semibold text-ink-700 transition hover:border-ink-900 hover:text-ink-900"
    >
      وريني الباقي ({toArabicDigits(left)})
    </button>
  );
}

const ROUND =
  "grid size-11 shrink-0 place-items-center rounded-full border border-line-control bg-white text-ink-900 transition hover:border-ink-900";

/** What people ask a café for, as they ask it. Each is a question for the box. */
const KINDS = ["قهوة مختصة", "كافيه هادي", "كافيه على البحر", "ماتشا", "درايف ثرو", "كافيه للشغل", "محمصة", "كافيه آخر الليل"];

/** Cafés as rows: they have no page here, so the row opens the map on them. */
export function CafeRows({
  title,
  list,
  level = 2,
  onAsk,
}: {
  title: string;
  list: readonly Cafe[];
  level?: 2 | 3;
  /** Draws the kinds of café over the list; each asks its question. */
  onAsk?: (words: string) => void;
}) {
  const [all, setAll] = useState(false);
  const Heading = level === 2 ? "h2" : "h3";
  const drawn = all ? list : list.slice(0, FIRST);
  return (
    <section data-cafes="" aria-label={title} className={BOX}>
      <Heading className="font-display text-lg font-bold text-ink-900">{title}</Heading>
      <p className="mt-0.5 text-xs text-ink-500">مو من أماكن وين — بس تأكدنا إنها فاتحة.</p>
      {onAsk && (
        <ul role="list" className="-mx-4 mt-2 flex gap-1.5 overflow-x-auto overscroll-x-contain px-4 pb-1 [scrollbar-width:none] sm:-mx-5 sm:px-5 [&::-webkit-scrollbar]:hidden">
          {KINDS.map((k) => (
            <li key={k} className="shrink-0">
              <button
                type="button"
                onClick={() => onAsk(k)}
                className="flex min-h-tap items-center rounded-full border border-line-control bg-white px-3 text-xs font-semibold text-ink-700 transition hover:border-ink-900 hover:text-ink-900"
              >
                {k}
              </button>
            </li>
          ))}
        </ul>
      )}
      <ul role="list" className="mt-1 divide-y divide-line">
        {drawn.map((c) => (
          <li key={c.id} data-cafe={c.id} className="flex items-center gap-2 py-2.5">
            <div className="min-w-0 flex-1">
              {/* Its name as Kuwait writes it, and as its sign does. */}
              <p className="flex flex-wrap items-baseline gap-x-1.5 font-semibold leading-snug text-ink-900">
                <bdi>{c.nameAr ?? c.name}</bdi>
                {c.nameAr && (
                  <span lang="en" dir="ltr" className="text-xs font-normal text-ink-500">
                    {c.name}
                  </span>
                )}
              </p>
              <p className="text-xs text-ink-600">{[c.areaAr, c.atAr].filter(Boolean).join("، ")}</p>
              <p className="mt-0.5 text-pretty text-sm leading-relaxed text-ink-700">{c.knownForAr}</p>
              {c.hoursAr && <p className="text-xs text-ink-600">{keepTimes(c.hoursAr)}</p>}
            </div>
            {c.instagram && (
              <a href={instagramUrl(c.instagram)} target="_blank" rel="noopener noreferrer" className={ROUND} aria-label={`انستقرام ${c.nameAr ?? c.name}`}>
                <IconInstagram className="size-5" aria-hidden="true" />
              </a>
            )}
            <a href={cafeMapsUrl(c)} target="_blank" rel="noopener noreferrer" className={ROUND} aria-label={`${c.nameAr ?? c.name} على خرائط جوجل`}>
              <IconPinSolid className="size-5 text-coral-600" aria-hidden="true" />
            </a>
          </li>
        ))}
      </ul>
      <More left={list.length - drawn.length} onMore={() => setAll(true)} />
    </section>
  );
}

const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

/** A torn-off calendar page for something that has not started, «الحين» for
 *  what is on already. */
function Day({ trend, today }: { trend: Trend; today: string }) {
  const later = trend.from && trend.from > today;
  const [, m, d] = (trend.from ?? today).split("-");
  return (
    <span aria-hidden="true" className="grid size-12 shrink-0 place-content-center rounded-2xl bg-sun-300 text-center leading-none text-ink-900">
      {later || trend.from === today ? (
        <>
          <span className="font-display text-lg font-bold">{toArabicDigits(Number(d))}</span>
          <span className="mt-0.5 text-2xs font-semibold">{trend.from === today ? "اليوم" : MONTHS[Number(m) - 1]}</span>
        </>
      ) : (
        <span className="text-xs font-bold">الحين</span>
      )}
    </span>
  );
}

/** What is on, as rows. One in a place of ours opens its page. */
export function TrendRows({ title, list, level = 2 }: { title: string; list: readonly Trend[]; level?: 2 | 3 }) {
  const [all, setAll] = useState(false);
  const Heading = level === 2 ? "h2" : "h3";
  const today = kuwaitDay();
  const drawn = all ? list : list.slice(0, FIRST);
  return (
    <section data-trends="" aria-label={title} className={BOX}>
      <Heading className="font-display text-lg font-bold text-ink-900">{title}</Heading>
      <ul role="list" className="mt-1 divide-y divide-line">
        {drawn.map((t) => {
          const out = t.url ?? (t.instagram ? instagramUrl(t.instagram) : null);
          return (
            <li key={t.id} data-trend={t.id} className="flex items-start gap-3 py-3">
              <Day trend={t} today={today} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold leading-snug text-ink-900">{t.titleAr}</p>
                {t.whenAr && <p className="text-sm text-ink-900">{t.whenAr}</p>}
                <p className="text-sm text-ink-600">
                  {t.placeSlug ? (
                    <Link href={`/places/${t.placeSlug}/`} className="link">
                      {t.whereAr}
                    </Link>
                  ) : (
                    t.whereAr
                  )}
                </p>
                <p className="mt-0.5 text-pretty text-sm leading-relaxed text-ink-700">{t.whatAr}</p>
              </div>
              {out && (
                <a href={out} target="_blank" rel="noopener noreferrer" className={ROUND} aria-label={`${t.titleAr} — التفاصيل`}>
                  {t.url ? <IconOpen className="size-5" aria-hidden="true" /> : <IconInstagram className="size-5" aria-hidden="true" />}
                </a>
              )}
            </li>
          );
        })}
      </ul>
      <More left={list.length - drawn.length} onMore={() => setAll(true)} />
    </section>
  );
}

/** Whatever an answer brought with it, under her card. */
export default function ToldPanel({ told, name, level }: { told: Told; name?: string; level?: 2 | 3 }) {
  if (told.cafes) return <CafeRows title={told.cafes.title} list={told.cafes.list} level={level} />;
  if (told.trends) return <TrendRows title={told.trends.title} list={told.trends.list} level={level} />;
  if (told.fact?.facts && name) return <FactLinks facts={told.fact.facts} name={name} />;
  return null;
}
