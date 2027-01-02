"use client";

import Link from "next/link";
import { useState } from "react";
import { FactLinks } from "@/components/PlaceFacts";
import { IconClock, IconOpen, IconPinSolid } from "@/components/icons";
import { IconCup, IconInstagram, IconTrend } from "@/components/icons-rare";
import { CAFES, cafeMapsUrl, type Cafe } from "@/lib/cafes";
import { instagramUrl, placeFacts } from "@/lib/place-facts";
import { kuwaitDay } from "@/lib/kuwait-time";
import { firstDay, restOfWhen, soon } from "@/lib/on-when";
import { toArabicDigits } from "@/lib/place-kit";
import { keepTimes } from "@/lib/spoken-times";
import type { Told } from "@/lib/told";
import { TRENDS, type Trend } from "@/lib/trends";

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
const HEAD = "flex items-center gap-2 font-display text-lg font-bold text-ink-900";

function More({ left, onMore }: { left: number; onMore: () => void }) {
  if (left <= 0) return null;
  return (
    <button
      type="button"
      onClick={onMore}
      className="mt-2 flex min-h-11 w-full items-center justify-center rounded-xl border border-dashed border-line-strong px-4 text-sm font-semibold text-ink-700 transition hover:border-ink-900 hover:text-ink-900"
    >
      شوف الباقي ({toArabicDigits(left)})
    </button>
  );
}

/**
 * A row is one thing to press, all of it: one link, its words on show, that
 * covers the row. It was a name that did nothing beside one or two 44px rings
 * with no words, which left the words 222px of a phone's 390 (152 of a 320px
 * one) and five lines to say them in. What else the row can do stands over the
 * cover (`OVER`).
 *
 * `scale-none`: a link that shrinks under a finger, as every link here does, is
 * the box its own cover is measured from while it is pressed. The cover drew in
 * to the link's words, the finger came up over nothing, and no row opened.
 */
const ROW = "relative flex gap-3 py-3";
const WHOLE =
  "after:absolute after:-inset-x-2 after:inset-y-1 after:rounded-2xl after:transition-colors after:content-[''] hover:after:bg-ink-900/5 active:scale-none active:after:bg-ink-900/10";
const OVER = "relative z-10";

/** What people ask a café for, as they ask it. Each is a question for the box. */
const KINDS = ["قهوة مختصة", "كافيه هادي", "كافيه على البحر", "ماتشا", "درايف ثرو", "كافيه للشغل", "محمصة", "كافيه آخر الليل"];

/** Cafés as rows: they have no page here, so the row opens the map on them. */
export function CafeRows({
  title,
  list,
  level = 2,
  first = FIRST,
  onAsk,
}: {
  title: string;
  list: readonly Cafe[];
  level?: 2 | 3;
  first?: number;
  /** Draws the kinds of café over the list; each asks its question. */
  onAsk?: (words: string) => void;
}) {
  const [all, setAll] = useState(false);
  const Heading = level === 2 ? "h2" : "h3";
  const drawn = all ? list : list.slice(0, first);
  return (
    <section data-cafes="" aria-label={title} className={BOX}>
      <Heading className={HEAD}>
        <IconCup className="size-5" />
        {title}
      </Heading>
      <p className="mt-0.5 text-xs text-ink-500">مو من دليل وين، بس كانت فاتحة بـ٢٠٢٦.</p>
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
          <li key={c.id} data-cafe={c.id} className={`${ROW} items-center`}>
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
              <p className="mt-0.5 flex items-start gap-1 text-sm text-ink-600">
                <IconPinSolid className="mt-0.5 size-3.5 shrink-0 text-coral-600" aria-hidden="true" />
                <a
                  href={cafeMapsUrl(c)}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-row=""
                  className={`link ${WHOLE}`}
                  aria-label={`${c.nameAr ?? c.name} على قوقل ماب: ${[c.areaAr, c.atAr].filter(Boolean).join("، ")}`}
                >
                  {[c.areaAr, c.atAr].filter(Boolean).join("، ")}
                </a>
              </p>
              <p className="mt-0.5 text-pretty text-sm leading-relaxed text-ink-700">{c.knownForAr}</p>
              {c.hoursAr && (
                <p className="mt-0.5 flex items-start gap-1 text-xs text-ink-600">
                  <IconClock className="mt-px size-3.5 shrink-0" aria-hidden="true" />
                  {keepTimes(c.hoursAr)}
                </p>
              )}
            </div>
            {c.instagram && (
              <a
                href={instagramUrl(c.instagram)}
                target="_blank"
                rel="noopener noreferrer"
                className={`${OVER} -me-2 grid size-[44px] shrink-0 place-items-center rounded-full text-ink-700 transition hover:text-ink-900`}
                aria-label={`انستقرام ${c.nameAr ?? c.name}`}
              >
                <IconInstagram className="size-[22px]" aria-hidden="true" />
              </a>
            )}
          </li>
        ))}
      </ul>
      <More left={list.length - drawn.length} onMore={() => setAll(true)} />
    </section>
  );
}

/** A torn-off calendar page for something that has not started, «الحين» or «آخر
 *  يوم» for what is on already. Read aloud too: the line beside it does not say
 *  the date again. */
function Day({ trend, today }: { trend: Trend; today: string }) {
  const word = soon(trend, today);
  const day = firstDay(trend);
  return (
    <span className="grid size-12 shrink-0 place-content-center rounded-2xl bg-coral-600 text-center leading-none text-white">
      {day && trend.from! >= today ? (
        <>
          <span className="font-display text-lg font-bold">{day.day}</span>{" "}
          <span className="mt-0.5 text-2xs font-semibold">{word ?? day.month}</span>
        </>
      ) : (
        <span className="w-min text-xs font-bold leading-tight">{word}</span>
      )}
    </span>
  );
}

/** What is on, as rows. One in a place of ours opens its page. */
export function TrendRows({ title, list, level = 2, first = FIRST }: { title: string; list: readonly Trend[]; level?: 2 | 3; first?: number }) {
  const [all, setAll] = useState(false);
  const Heading = level === 2 ? "h2" : "h3";
  const today = kuwaitDay();
  const drawn = all ? list : list.slice(0, first);
  return (
    <section data-trends="" aria-label={title} className={BOX}>
      <Heading className={HEAD}>
        <IconTrend className="size-5" />
        {title}
      </Heading>
      <ul role="list" className="mt-1 divide-y divide-line">
        {drawn.map((t) => {
          const out = t.url ?? (t.instagram ? instagramUrl(t.instagram) : null);
          const rest = restOfWhen(t.whenAr, t.from, soon(t, today));
          const Out = t.url ? IconOpen : IconInstagram;
          return (
            // With large letters the words go under the day: beside it, at twice
            // the size, they had 96px of a small phone.
            <li key={t.id} data-trend={t.id} className={`${ROW} flex-wrap items-start`}>
              <Day trend={t} today={today} />
              <div className="min-w-0 flex-[1_1_9rem]">
                <p className="flex items-start justify-between gap-2 font-semibold leading-snug text-ink-900">
                  {out ? (
                    <a href={out} target="_blank" rel="noopener noreferrer" data-row="" className={WHOLE} aria-label={`${t.titleAr} — التفاصيل`}>
                      {t.titleAr}
                    </a>
                  ) : (
                    t.titleAr
                  )}
                  {out && <Out className="size-[20px] shrink-0 text-ink-500" aria-hidden="true" />}
                </p>
                {rest && <p className="mt-0.5 text-sm font-medium text-ink-900">{rest}</p>}
                <p className="mt-0.5 flex items-start gap-1 text-sm text-ink-600">
                  <IconPinSolid className="mt-0.5 size-3.5 shrink-0 text-coral-600" aria-hidden="true" />
                  {t.placeSlug ? (
                    // With nothing else to open, its place is what the row opens.
                    <Link href={`/places/${t.placeSlug}/`} data-row={out ? undefined : ""} className={`link ${out ? OVER : WHOLE}`}>
                      {t.whereAr}
                    </Link>
                  ) : (
                    t.whereAr
                  )}
                </p>
                <p className="mt-0.5 text-pretty text-sm leading-relaxed text-ink-700">{t.whatAr}</p>
              </div>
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

/** An answer's rows as سالم's chat keeps them, in this tab and across a page: by
 *  id, so what is stored is short and a record corrected since is drawn right. */
export type KeptRows = { of: "cafes" | "trends"; title: string; ids: string[] } | { of: "fact"; slug: string; title: string };

export function keepRows(told: Told, name = ""): KeptRows | null {
  if (told.cafes) return { of: "cafes", title: told.cafes.title, ids: told.cafes.list.map((c) => c.id) };
  if (told.trends) return { of: "trends", title: told.trends.title, ids: told.trends.list.map((t) => t.id) };
  return told.fact?.facts ? { of: "fact", slug: told.fact.slug, title: name } : null;
}

/** Three of them: the question, his words and the rows stand on one phone screen. */
export function ChatRows({ rows }: { rows: KeptRows }) {
  if (rows.of === "fact") {
    const facts = placeFacts(rows.slug);
    return facts ? <FactLinks facts={facts} name={rows.title} /> : null;
  }
  const kept = <T extends { id: string }>(all: readonly T[]) => rows.ids.flatMap((id) => all.find((x) => x.id === id) ?? []);
  return rows.of === "cafes" ? (
    <CafeRows title={rows.title} list={kept(CAFES)} level={3} first={3} />
  ) : (
    <TrendRows title={rows.title} list={kept(TRENDS)} level={3} first={3} />
  );
}
