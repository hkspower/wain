"use client";

import Link from "next/link";
import CategoryIcon from "@/components/CategoryIcon";
import PlaceIcon from "@/components/PlaceIcon";
import { IconCompass, IconGo, IconPinSolid, IconStar } from "@/components/icons";
import { categoryTint, getCategory, toArabicDigits, toArabicNumber } from "@/lib/place-kit";
// Search reads every record, so this one keeps the catalogue on purpose.
import { places } from "@/lib/places";
import type { DocKind, SearchHit, highlight as Highlight } from "@/lib/search";

const KIND_LABEL: Record<DocKind, string> = {
  place: "مكان",
  category: "تصنيف",
  area: "منطقة",
  page: "صفحة",
};

const KIND_TONE: Record<DocKind, string> = {
  place: "bg-coral-50 text-coral-700",
  category: "bg-sea-50 text-sea-700",
  area: "bg-palm-500/12 text-palm-700",
  page: "bg-sand-200 text-ink-600",
};

/** Wrap matched words so it is obvious why a result came back. */
function Marked({ text, matched, highlight }: { text: string; matched: string[]; highlight: typeof Highlight }) {
  return (
    <>
      {highlight(text, matched).map((part, i) =>
        part.hit ? (
          <mark key={i} className="rounded bg-sun-200/70 px-0.5 text-ink-900">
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
    // The tile takes the place's category, so a list of results is scannable
    // by colour before any of it has been read.
    const cat = places.find((p) => p.slug === slug)?.category;
    return (
      <span
        aria-hidden="true"
        className={`grid size-11 shrink-0 place-items-center rounded-xl ${
          cat ? categoryTint(cat) : "bg-sand-100 text-ink-700"
        }`}
      >
        <PlaceIcon slug={slug} className="size-7" />
      </span>
    );
  }
  if (doc.kind === "category" && doc.category) {
    return (
      <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-sea-50 text-sea-700">
        <CategoryIcon name={getCategory(doc.category)?.icon ?? "all"} className="size-6" />
      </span>
    );
  }
  if (doc.kind === "area") {
    return (
      <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-palm-500/12 text-palm-700">
        <IconPinSolid className="size-5" />
      </span>
    );
  }
  return (
    <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-sand-100 text-ink-500">
      <IconCompass className="size-5" />
    </span>
  );
}

/**
 * Rating and price for a place hit. A result row is wide and carried only a
 * name and one subtitle line, so most of it was empty — and the reader still
 * had to open a place to learn the two things that decide whether it is worth
 * opening. Shown only for places; the other kinds have no rating to give.
 */
function PlaceMeta({ id }: { id: string }) {
  const place = places.find((p) => p.slug === id.replace(/^place:/, ""));
  if (!place) return null;
  return (
    <span className="hidden shrink-0 items-center gap-3 sm:flex">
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
        className="flex items-center gap-1 text-2xs font-semibold text-sand-700"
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
   *  on the first question (SearchClient), and a static import of it here
   *  would put it back in /search's first load. There are no hits to mark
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
            className={`group flex items-center gap-2 rounded-xl border p-2 transition ${
              i === activeIndex
                ? "border-sea-300 bg-sea-50/60 ring-2 ring-sea-100"
                : linked
                  ? "border-sea-300 bg-sea-50/40"
                  : "border-line bg-white hover:border-line-strong hover:bg-sand-100"
            }`}
          >
            <Thumb hit={hit} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-2">
                <span className="truncate font-semibold text-ink-900">
                  <Marked text={hit.doc.title} matched={hit.matched} highlight={highlight} />
                </span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${KIND_TONE[hit.doc.kind]}`}>
                  {KIND_LABEL[hit.doc.kind]}
                </span>
              </span>
              <span className="mt-0.5 block truncate text-xs text-ink-500">
                <Marked text={hit.doc.subtitle} matched={hit.matched} highlight={highlight} />
              </span>
            </span>
            {hit.doc.kind === "place" && <PlaceMeta id={hit.doc.id} />}
            <IconGo className="size-4 shrink-0 text-sand-400 transition group-hover:-translate-x-1 group-hover:text-coral-600" />
          </Link>
        </li>
        );
      })}
    </ul>
  );
}
