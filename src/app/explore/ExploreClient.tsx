"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import CategoryIcon from "@/components/CategoryIcon";
import { IconCompass, IconSearch } from "@/components/icons";
import PlaceCard from "@/components/PlaceCard";
import {
  categories,
  countAr,
  PLACES_COUNT,
  RESULTS_COUNT,
  type CategoryId,
} from "@/lib/place-kit";
import { usePlaces } from "@/lib/usePlaces";
import { haptic } from "@/lib/haptics";

/** Strip Arabic diacritics and normalise alef/ya/ta-marbuta so search is forgiving. */
function normalise(value: string): string {
  return value
    .toLowerCase()
    .replace(/[ً-ْٰ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ـ/g, "")
    .trim();
}

export default function ExploreClient() {
  const searchParams = useSearchParams();
  const initial = searchParams.get("category");

  const { places } = usePlaces();
  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  const [category, setCategory] = useState<CategoryId | "all">(
    categories.some((c) => c.id === initial) ? (initial as CategoryId) : "all"
  );

  /* The address carries the filter, so the way back from a place lands on
     the same list: it used to read ?category and ?q once and never write
     them, and «رجوع» from a place opened /explore unfiltered (UX survey M13,
     26 November). replaceState, not a navigation: typing must not add
     history entries or re-render the route. */
  useEffect(() => {
    const url = new URL(window.location.href);
    const q = query.trim();
    if (q) url.searchParams.set("q", q);
    else url.searchParams.delete("q");
    if (category !== "all") url.searchParams.set("category", category);
    else url.searchParams.delete("category");
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, "", url);
  }, [query, category]);

  const filtered = useMemo(() => {
    const q = normalise(query);
    return places.filter((place) => {
      const matchesCategory = category === "all" || place.category === category;
      /* The category's own names too: the box found nothing for «قهوة» or
         «مطاعم», the words on the chips right under it (UX survey M24). */
      const cat = categories.find((c) => c.id === place.category);
      const haystack = normalise(
        `${place.nameAr} ${place.name} ${place.areaAr} ${place.area} ${place.taglineAr} ${cat ? `${cat.ar} ${cat.en}` : ""}`
      );
      return matchesCategory && (q === "" || haystack.includes(q));
    });
  }, [query, category, places]);

  return (
    <div className="mx-auto max-w-6xl gutter py-2 sm:py-3">
      <header className="mb-3">
        <h1 className="font-display text-3xl font-bold text-ink-900 sm:text-4xl">
          استكشف الكويت
        </h1>
        <p className="mt-1 text-xs text-ink-500 sm:text-sm">
          {countAr(places.length, PLACES_COUNT)}، وما عاد فيه «ما أدري، اختر أنت».
        </p>
      </header>

      {/* Search */}
      <div className="relative mb-2.5">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 start-4 flex items-center text-ink-500"
        >
          <IconSearch className="size-5" />
        </span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="ابحث عن مكان أو منطقة"
          placeholder="دوّر على مكان أو منطقة…"
          className="w-full rounded-2xl border border-line-control bg-white py-2.5 pe-3 ps-11 text-ink-800 shadow-sm outline-none transition placeholder:text-ink-500/70 focus:border-sea-400"
        />
      </div>

      {/* Category rail */}
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="تصفية حسب التصنيف">
        <button
          type="button"
          onClick={() => { haptic("select"); setCategory("all"); }}
          aria-pressed={category === "all"}
          className={`flex min-h-tap items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${
            category === "all"
              ? "border border-sea-200 bg-sea-100 text-sea-700"
              : "border border-line-control bg-white text-ink-600 hover:border-sea-300 hover:text-sea-700"
          }`}
        >
          <CategoryIcon name="all" className="icon-pop size-4" />
          الكل
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => { haptic("select"); setCategory(cat.id); }}
            aria-pressed={category === cat.id}
            className={`flex min-h-tap items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${
              category === cat.id
                ? "border border-sea-200 bg-sea-100 text-sea-700"
                : "border border-line-control bg-white text-ink-600 hover:border-sea-300 hover:text-sea-700"
            }`}
          >
            <CategoryIcon name={cat.icon} className="icon-pop size-4" />
            {cat.ar}
          </button>
        ))}
      </div>

      {/* Results */}
      {filtered.length > 0 ? (
        <>
          <h2 className="mb-1.5 text-xs font-semibold text-ink-500">
            {countAr(filtered.length, RESULTS_COUNT)}
          </h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {filtered.map((place) => (
              <PlaceCard key={place.slug} place={place} shareable />
            ))}
          </div>
        </>
      ) : (
        <div className="rounded-3xl border border-dashed border-line-strong bg-sand-100 py-10 text-center">
          <span className="mx-auto grid size-16 place-items-center rounded-3xl bg-sand-100 text-sand-600" aria-hidden="true">
            <IconCompass className="size-9" />
          </span>
          <h2 className="mt-4 font-display text-xl font-semibold text-ink-900">ما لقينا شي</h2>
          <p className="mt-1 text-ink-500">جرّب بحث ثاني أو تصنيف ثاني — الكويت فيها وايد.</p>
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setCategory("all");
            }}
            className="mt-6 rounded-xl bg-ink-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-ink-800"
          >
            امسح الفلاتر
          </button>
        </div>
      )}
    </div>
  );
}
