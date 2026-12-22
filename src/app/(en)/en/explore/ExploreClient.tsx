"use client";

import { useEffect, useMemo, useState } from "react";
import PlaceCard from "@/components/PlaceCard";
import { categories, places, type Category } from "@/lib/places";
import SiteIcon from "@/components/SiteIcon";

export default function ExploreClient() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category | "All">("All");

  // A link such as /en/explore?category=Culture opens that filter. It is
  // read after the page has loaded, not during render: useSearchParams()
  // in render made the production build skip server rendering for the whole
  // page, so the HTML a search engine or a slow phone got was empty (no
  // title, no places). Now the server sends every place and the filter
  // narrows it once the script runs.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("category");
    const match = categories.find((c) => c.name === wanted);
    if (match) setCategory(match.name);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return places.filter((place) => {
      const matchesCategory = category === "All" || place.category === category;
      const matchesQuery =
        q === "" ||
        place.name.toLowerCase().includes(q) ||
        place.nameAr.includes(q) ||
        place.area.toLowerCase().includes(q) ||
        place.tagline.toLowerCase().includes(q);
      return matchesCategory && matchesQuery;
    });
  }, [query, category]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <div className="mb-8">
        <h1 className="site-h text-3xl font-bold tracking-tight text-white sm:text-4xl">
          Places on the Gulf Road
        </h1>
        <p className="mt-2 text-white/75 site-copy">
          {places.length} places worth the drive in Kuwait, before the race or after midnight.
        </p>
      </div>

      {/* Search */}
      <div className="relative mb-6">
        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-white/85">
          <SiteIcon name="search" className="size-5" />
        </span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search places or areas…"
          aria-label="Search places, areas or vibes, in English or Arabic"
          className="w-full rounded-2xl border border-white/15 bg-night-900 py-3.5 pl-12 pr-4 text-white shadow-sm outline-none transition placeholder:text-white/85 focus:border-accent-700 focus:ring-4 focus:ring-accent-600/40"
        />
      </div>

      {/* Category pills */}
      <div className="mb-10 flex flex-wrap gap-2">
        <button
          onClick={() => setCategory("All")}
          className={`min-h-11 rounded-full px-4 py-2.5 text-sm font-semibold transition ${
            category === "All"
              ? "bg-accent-600 text-accent-950 shadow-sm"
              : "border border-white/20 bg-white/[0.08] text-white/85 backdrop-blur-md hover:border-accent-800 hover:text-accent-400"
          }`}
        >
          All
        </button>
        {categories.map((cat) => (
          <button
            key={cat.name}
            onClick={() => setCategory(cat.name)}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 py-2.5 text-sm font-semibold transition ${
              category === cat.name
                ? "bg-accent-600 text-accent-950 shadow-sm"
                : "border border-white/20 bg-white/[0.08] text-white/85 backdrop-blur-md hover:border-accent-800 hover:text-accent-400"
            }`}
          >
            <SiteIcon emoji={cat.emoji} className="size-4" />
            {cat.name}
          </button>
        ))}
      </div>

      {/* Results */}
      {filtered.length > 0 ? (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((place) => (
            <PlaceCard key={place.slug} place={place} heading="h2" />
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-white/15 py-20 text-center">
          <p className="flex justify-center text-accent-400">
            <SiteIcon name="empty" className="size-12" />
          </p>
          <h2 className="site-h mt-4 text-lg font-bold text-white">No places found</h2>
          <p className="mt-1 text-white/75 site-copy">
            Try a different search or category — Kuwait has more to offer!
          </p>
          <button
            onClick={() => {
              setQuery("");
              setCategory("All");
            }}
            className="mt-6 rounded-xl bg-accent-600 px-5 py-2.5 text-sm font-semibold text-accent-950 transition hover:bg-accent-500"
          >
            Clear filters
          </button>
        </div>
      )}
    </div>
  );
}
