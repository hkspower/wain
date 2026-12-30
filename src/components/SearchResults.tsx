"use client";

import Link from "next/link";
import CategoryIcon from "@/components/CategoryIcon";
import PlaceIcon from "@/components/PlaceIcon";
import ClosedPill from "@/components/ClosedPill";
import { IconGo, IconInfo, IconPinSolid, IconStar } from "@/components/icons";
import { PLACE_TINT, getCategory, toArabicDigits, toArabicNumber } from "@/lib/place-kit";
// Search reads every record, so this one keeps the catalogue on purpose.
import { places } from "@/lib/places";
import type { DocKind, SearchHit, highlight as Highlight } from "@/lib/search";

/** What a row is, where it is not a place: 40 rows each saying «مكان» said nothing (23 December). */
const KIND_LABEL: Partial<Record<DocKind, string>> = {
  category: "تصنيف",
  area: "منطقة",
  page: "صفحة",
};

/** The line under the name, without the word the badge beside the name has said:
 *  «تصنيف» was there twice. The index keeps it, for whoever searches for it. */
function under(doc: SearchHit["doc"]): string {
  const said = KIND_LABEL[doc.kind];
  return said && doc.subtitle.startsWith(said) ? doc.subtitle.slice(said.length).replace(/^، /, "") : doc.subtitle;
}

/**
 * Wrap matched words so it is obvious why a result came back. In yellow in the
 * name; only darker in the line under it, where ten rows each marking «مطاعم»
 * were ten yellow boxes saying the same thing.
 */
function Marked({ text, matched, highlight, quiet = false }: { text: string; matched: string[]; highlight: typeof Highlight; quiet?: boolean }) {
  return (
    <>
      {highlight(text, matched).map((part, i) =>
        part.hit ? (
          <mark key={i} className={quiet ? "bg-transparent font-semibold text-ink-700" : "rounded bg-sun-200 px-0.5 text-ink-900"}>
            {part.text}
          </mark>
        ) : (
          <span key={i}>{part.text}</span>
        )
      )}
    </>
  );
}

function Thumb({ hit }: { hit: SearchHit }) {
  const { doc } = hit;
  if (doc.kind === "place") {
    const slug = doc.id.replace(/^place:/, "");
    return (
      <span
        aria-hidden="true"
        className={`grid size-11 shrink-0 place-items-center rounded-xl ${PLACE_TINT}`}
      >
        <PlaceIcon slug={slug} colour className="size-8" />
      </span>
    );
  }
  if (doc.kind === "category" && doc.category) {
    return (
      <span aria-hidden="true" className={`grid size-11 shrink-0 place-items-center rounded-xl ${PLACE_TINT}`}>
        <CategoryIcon name={getCategory(doc.category)?.icon ?? "all"} className="size-6" />
      </span>
    );
  }
  if (doc.kind === "area") {
    return (
      <span aria-hidden="true" className={`grid size-11 shrink-0 place-items-center rounded-xl ${PLACE_TINT}`}>
        <IconPinSolid className="size-5 text-coral-600" />
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={`grid size-11 shrink-0 place-items-center rounded-xl ${PLACE_TINT}`}>
      {doc.id === "page:explore" ? <CategoryIcon name="all" className="size-6" /> : <IconInfo className="size-5" />}
    </span>
  );
}

/**
 * Rating and price for a place hit: the two things that decide whether it is
 * worth opening. The price has room from `sm`; a phone's row keeps the rating,
 * which it did not have until the «مكان» badge gave up the room for it.
 */
function PlaceMeta({ id }: { id: string }) {
  const place = places.find((p) => p.slug === id.replace(/^place:/, ""));
  if (!place) return null;
  // Found by its name, and shut: how it was rated is not the news.
  if (place.closed) return <ClosedPill />;
  return (
    <span className="flex shrink-0 items-center gap-3">
      {place.rating !== undefined && (
        // text-xs, matching PlaceView's hero badge — this is a result row,
        // not an image overlay, so there is no thumbnail scale to match. See
        // PlaceCard.tsx for the full note.
        <span
          className="flex items-center gap-1 text-xs font-semibold text-ink-700"
          role="img"
          aria-label={`التقييم ${toArabicNumber(place.rating)} من ٥`}
        >
          <IconStar className="size-3.5 text-sun-500" />
          {toArabicNumber(place.rating)}
        </span>
      )}
      <span
        className="hidden items-center gap-1 text-2xs font-semibold text-sand-700 sm:flex"
        role="img"
        aria-label={`مستوى السعر ${toArabicDigits(place.priceLevel)} من ٣، د.ك`}
      >
        <span className="flex gap-0.5" aria-hidden="true">
          {[1, 2, 3].map((i) => (
            <span
              key={i}
              className={`size-1.5 rounded-full ${
                i <= place.priceLevel ? "bg-sand-700" : "bg-sand-300"
              }`}
            />
          ))}
        </span>
        د.ك
      </span>
    </span>
  );
}

/**
 * The id of the option at `i`, in a listbox identified by `listboxId`.
 *
 * Exported because the input needs to name the same element in
 * `aria-activedescendant` that this file gives the id to, and two files
 * spelling a template string the same way is a coincidence, not a contract.
 */
export const optionId = (listboxId: string, i: number) => `${listboxId}-o${i}`;

export default function SearchResults({
  hits,
  activeIndex = -1,
  onNavigate,
  activeSlug = null,
  onActiveSlug,
  listboxId,
  highlight,
}: {
  hits: SearchHit[];
  /** The search engine's own marker, handed down by the page: the engine loads
   *  on the first question (WainApp), and a static import of it here
   *  would put it back in the first load of every list. There are no hits to mark
   *  before it has loaded. */
  highlight: typeof Highlight;
  activeIndex?: number;
  onNavigate?: () => void;
  /** Slug currently highlighted on the map, so the pair reads as one view. */
  activeSlug?: string | null;
  onActiveSlug?: (slug: string | null) => void;
  /**
   * Turns the list into a real listbox, owned by a combobox input somewhere
   * above. Optional because this component is also used as a plain list of
   * results with nothing driving it from a keyboard.
   *
   * Without it the arrow keys moved a colour and nothing else: focus stayed
   * in the input, no element was named as current, and a screen reader
   * announced nothing at all as the highlight travelled down the list. That
   * is keyboard navigation for people who can see the keyboard working.
   */
  listboxId?: string;
}) {
  return (
    <ul
      className="space-y-2"
      id={listboxId}
      // A list either way: Safari's VoiceOver reads a list the stylesheet took
      // the bullets off (every list here — Tailwind's preflight) as plain
      // text, with no «list, 6 items», unless the role is written down.
      role={listboxId ? "listbox" : "list"}
      aria-label={listboxId ? "نتائج البحث" : undefined}
    >
      {hits.map((hit, i) => {
        const slug = hit.doc.kind === "place" ? hit.doc.id.replace(/^place:/, "") : null;
        const linked = !!slug && slug === activeSlug;
        return (
        <li key={hit.doc.id} role={listboxId ? "presentation" : undefined}>
          <Link
            href={hit.doc.url}
            onClick={onNavigate}
            data-result-index={i}
            data-name={slug ? hit.doc.title : undefined}
            id={listboxId ? optionId(listboxId, i) : undefined}
            role={listboxId ? "option" : undefined}
            aria-selected={listboxId ? i === activeIndex : undefined}
            // Pointer events from a mouse, not mouseenter: iOS fires mouseenter
            // for every TAP, and lighting the row's pin re-renders the map
            // under the finger, which iOS reads as a hover menu and answers by
            // dropping the click — a row with the map open took two taps to
            // open (8 October, WebKit's ContentChangeObserver).
            onPointerEnter={(e) => e.pointerType === "mouse" && slug && onActiveSlug?.(slug)}
            onPointerLeave={(e) => e.pointerType === "mouse" && slug && onActiveSlug?.(null)}
            onFocus={() => slug && onActiveSlug?.(slug)}
            onBlur={() => slug && onActiveSlug?.(null)}
            className={`group flex items-center gap-2 rounded-2xl border p-2 transition ${
              i === activeIndex
                ? "border-ink-900 bg-sun-100 ring-2 ring-sun-300"
                : linked
                  ? "border-ink-900 bg-sun-100"
                  : "border-line bg-white hover:border-line-strong hover:bg-sand-100"
            }`}
          >
            <Thumb hit={hit} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="truncate font-semibold text-ink-900">
                  <Marked text={hit.doc.title} matched={hit.matched} highlight={highlight} />
                </span>
                {KIND_LABEL[hit.doc.kind] && (
                  <span className="rounded-full bg-sand-100 px-2 py-0.5 text-xs font-semibold text-ink-600">
                    {KIND_LABEL[hit.doc.kind]}
                  </span>
                )}
              </span>
              <span className="mt-0.5 block truncate text-xs text-ink-500 empty:hidden">
                {under(hit.doc) && <Marked text={under(hit.doc)} matched={hit.matched} highlight={highlight} quiet />}
              </span>
            </span>
            {hit.doc.kind === "place" && <PlaceMeta id={hit.doc.id} />}
            <IconGo className="size-4 shrink-0 text-ink-400 transition group-hover:-translate-x-1 group-hover:text-ink-900" />
          </Link>
        </li>
        );
      })}
    </ul>
  );
}
