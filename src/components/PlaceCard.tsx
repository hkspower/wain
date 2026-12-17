import Link from "next/link";
import type { Place } from "@/lib/places";
import SiteIcon from "@/components/SiteIcon";

// Used on the English pages only, so it links to the English place page (the
// Arabic one is at /places/<slug>). `heading` is the level of the place name:
// h2 when the cards follow the page title directly, h3 under a section heading.
export default function PlaceCard({ place, heading = "h3" }: { place: Place; heading?: "h2" | "h3" }) {
  const Heading = heading;
  return (
    <Link
      href={`/en/places/${place.slug}`}
      className="group overflow-hidden rounded-2xl border border-white/10 bg-night-900 shadow-sm transition hover:-translate-y-1 hover:shadow-lg"
    >
      <div
        className={`relative flex h-40 items-center justify-center bg-gradient-to-br ${place.gradient}`}
      >
        <span aria-hidden className="absolute inset-0 bg-gradient-to-t from-night-950/55 via-night-950/10 to-transparent" />
        <span className="relative text-white drop-shadow-md transition group-hover:scale-110">
          <SiteIcon emoji={place.emoji} className="size-16" />
        </span>
        <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-night-900/90 px-2.5 py-1 text-xs font-semibold text-white/85 backdrop-blur">
          <SiteIcon name="star" className="size-3.5 text-accent-400" />
          {place.rating.toFixed(1)}
        </span>
      </div>

      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <Heading className="site-h font-bold text-white group-hover:text-accent-400">
              {place.name}
            </Heading>
            <p className="site-card-text text-left" dir="rtl" lang="ar">
              {place.nameAr}
            </p>
          </div>
          {/* Price as three dots, filled up to the level: "KD" alone read as a price with nothing after it,
              and two dots read as a card missing its third. */}
          <span
            className="flex shrink-0 items-center gap-1 text-sm font-medium text-accent-400"
            role="img"
            aria-label={`Price level ${place.priceLevel} of 3`}
          >
            <span aria-hidden="true">KD</span>
            <span aria-hidden="true" className="flex gap-0.5">
              {[1, 2, 3].map((n) => (
                <span key={n} className={n <= place.priceLevel ? "" : "opacity-30"}>•</span>
              ))}
            </span>
          </span>
        </div>

        <p className="mt-2 line-clamp-2 site-card-text">{place.tagline}</p>

        <div className="mt-3 flex items-center gap-2 text-xs text-white/85">
          <span className="rounded-full bg-night-800 px-2.5 py-1 font-medium text-accent-400">
            {place.category}
          </span>
          <span className="inline-flex items-center gap-1">
            <SiteIcon name="pin" className="size-3.5 text-accent-400" />
            {place.area}
          </span>
        </div>
      </div>
    </Link>
  );
}
