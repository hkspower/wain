"use client";

import Link from "next/link";
import PlaceIcon from "@/components/PlaceIcon";
import ClosedPill from "@/components/ClosedPill";
import { IconCall, IconPinSolid, IconSearch, IconStar } from "@/components/icons";
import { IconRecent } from "@/components/icons-rare";
import { PLACES_COUNT, PLACE_TINT, countAr, toArabicDigits, toArabicNumber } from "@/lib/place-kit";
import type { Place } from "@/lib/places";
import { searchIdeas } from "@/lib/search-ideas";

/**
 * What is under the search box while it is being used (SearchBar.tsx).
 *
 * Nothing typed: what was searched before, what suits the hour, and the areas.
 * Something typed: what it may be heading for, then the places it finds so far.
 * A finger's keyboard leaves half the screen, so a row is one line and every
 * one of them is somewhere to go.
 */
export type Row =
  /** `whole` asks for the words as they stand. */
  | { kind: "word"; text: string; count?: number; whole?: boolean }
  /** `named`: its name is what is being typed, not a place the words found. */
  | { kind: "place"; place: Place; named: boolean };

export const rowId = (listId: string, i: number) => `${listId}-r${i}`;

const HEAD = "text-sm font-semibold text-ink-700";
const CHIP =
  "flex min-h-tap items-center gap-1.5 rounded-full border border-line-control bg-white px-3.5 text-sm font-semibold text-ink-800 transition hover:border-ink-900";
const LINE = "flex min-h-12 w-full items-center gap-3 rounded-xl px-2 py-1.5 text-start transition";
const TILE = "grid size-9 shrink-0 place-items-center rounded-xl";

export default function SearchPanel({
  rows,
  active,
  listId,
  empty,
  recent,
  places,
  onWord,
  onPlace,
  onForget,
}: {
  rows: Row[];
  /** The row the arrow keys are on, or -1. */
  active: number;
  listId: string;
  /** Nothing is typed: say what could be. */
  empty: boolean;
  recent: string[];
  places: Place[];
  onWord: (words: string) => void;
  onPlace: (row: Extract<Row, { kind: "place" }>) => void;
  onForget: () => void;
}) {
  if (!empty)
    return (
      <ul id={listId} role="listbox" aria-label="اقتراحات البحث">
        {rows.map((row, i) => {
          const on = { id: rowId(listId, i), role: "option", "aria-selected": i === active, tabIndex: -1 };
          const look = `${LINE} ${i === active ? "bg-coral-50" : "hover:bg-sand-200"}`;
          return (
            <li key={row.kind === "word" ? `w:${row.text}` : row.place.slug} role="presentation">
              {row.kind === "word" ? (
                <button type="button" {...on} data-row="word" onClick={() => onWord(row.text)} className={look}>
                  <span aria-hidden="true" className={`${TILE} bg-sand-200 text-ink-700`}>
                    <IconSearch className="size-4.5" />
                  </span>
                  <span className="min-w-0 flex-1 truncate font-semibold text-ink-900">
                    {row.whole ? `دوّر عن «${row.text}»` : row.text}
                  </span>
                  {row.count ? <span className="shrink-0 text-xs text-ink-500">{countAr(row.count, PLACES_COUNT)}</span> : null}
                </button>
              ) : (
                <Link
                  href={`/places/${row.place.slug}/`}
                  {...on}
                  data-row="place"
                  data-name={row.place.nameAr}
                  onClick={() => onPlace(row)}
                  className={look}
                >
                  <span aria-hidden="true" className={`${TILE} ${PLACE_TINT}`}>
                    <PlaceIcon slug={row.place.slug} colour className="size-7" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink-900">{row.place.nameAr}</span>
                    <span className="block truncate text-xs text-ink-500">{row.place.areaAr}</span>
                  </span>
                  {row.place.closed ? (
                    <ClosedPill />
                  ) : row.place.rating !== undefined && (
                    <span
                      role="img"
                      aria-label={`التقييم ${toArabicNumber(row.place.rating)} من ٥`}
                      className="flex shrink-0 items-center gap-1 text-xs font-semibold text-ink-700"
                    >
                      <IconStar className="size-3.5 text-coral-600" />
                      {toArabicNumber(row.place.rating)}
                    </span>
                  )}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    );

  const count = new Map<string, number>();
  for (const p of places) if (!p.closed) count.set(p.areaAr, (count.get(p.areaAr) ?? 0) + 1);
  const areas = [...count].sort((a, b) => b[1] - a[1]).slice(0, 5);
  return (
    <div className="space-y-5 px-2 pb-2 pt-1">
      {recent.length > 0 && (
        <section data-recent="">
          <div className="flex items-center justify-between gap-3">
            <h2 className={HEAD}>دوّرت عليه قبل</h2>
            <button type="button" onClick={onForget} className="flex min-h-tap items-center px-1 text-xs font-semibold text-ink-600 underline underline-offset-4 transition hover:text-ink-900">
              امسحها
            </button>
          </div>
          <ul role="list">
            {recent.slice(0, 4).map((words) => (
              <li key={words}>
                <button type="button" onClick={() => onWord(words)} className={`${LINE} hover:bg-sand-200`}>
                  <span aria-hidden="true" className={`${TILE} bg-sand-200 text-ink-700`}>
                    <IconRecent className="size-4.5" />
                  </span>
                  <span className="min-w-0 flex-1 truncate font-semibold text-ink-900">{words}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h2 className={`${HEAD} mb-2`}>جرّب</h2>
        <ul role="list" className="flex flex-wrap gap-2">
          {searchIdeas().map((words) => (
            <li key={words}>
              <button type="button" onClick={() => onWord(words)} className={CHIP}>
                {words}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className={`${HEAD} mb-2`}>أو بالمنطقة</h2>
        <ul role="list" className="flex flex-wrap gap-2">
          {areas.map(([area, n]) => (
            <li key={area}>
              <button type="button" onClick={() => onWord(area)} className={CHIP}>
                <IconPinSolid className="size-3.5 text-coral-600" />
                {area} <span className="font-normal text-ink-500">{toArabicDigits(n)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-ink-600">
        تبي تحكي بدال ما تكتب؟
        <Link
          href="/callcenter/"
          className="inline-flex min-h-tap items-center gap-2 rounded-full bg-coral-600 px-4 text-sm font-semibold text-white transition hover:bg-coral-700"
        >
          <IconCall className="size-4" aria-hidden="true" />
          كلّم شوق
        </Link>
      </p>
    </div>
  );
}
