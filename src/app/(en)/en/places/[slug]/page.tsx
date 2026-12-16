import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import PlaceCard from "@/components/PlaceCard";
import { getPlace, getPlacesByCategory, places } from "@/lib/places";
import SiteIcon from "@/components/SiteIcon";

interface Props {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return places.map((place) => ({ slug: place.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const place = getPlace(slug);
  if (!place) return { title: "Place not found" };
  return {
    title: place.name,
    description: place.tagline,
    alternates: { languages: { en: `/en/places/${place.slug}`, ar: `/places/${place.slug}` } },
  };
}

export default async function PlacePage({ params }: Props) {
  const { slug } = await params;
  const place = getPlace(slug);
  if (!place) notFound();

  const related = getPlacesByCategory(place.category)
    .filter((p) => p.slug !== place.slug)
    .slice(0, 3);

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
      {/* Breadcrumb */}
      <nav className="mb-6 text-sm text-white/85">
        <Link href="/en/explore" className="-my-3.5 inline-block py-3.5 transition hover:text-accent-400">
          Explore
        </Link>
        <span className="mx-2">/</span>
        <span className="text-white/85">{place.name}</span>
      </nav>

      {/* Hero banner */}
      <div
        className={`relative flex h-64 items-center justify-center overflow-hidden rounded-3xl bg-gradient-to-br ${place.gradient} shadow-lg`}
      >
        <span className="text-white drop-shadow-lg"><SiteIcon emoji={place.emoji} className="size-28" /></span>
        <span className="absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-night-900/90 px-3 py-1.5 text-sm font-bold text-white backdrop-blur">
          <SiteIcon name="star" className="size-4 text-accent-400" />
          {place.rating.toFixed(1)}
        </span>
      </div>

      {/* Header */}
      <div className="mt-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="site-h text-3xl font-bold tracking-tight text-white sm:text-4xl">
            {place.name}
          </h1>
          <p className="mt-1 text-left text-xl text-white/85" dir="rtl" lang="ar">
            {place.nameAr}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-night-800 px-3 py-1.5 text-sm font-semibold text-accent-400">
            {place.category}
          </span>
          <span className="rounded-full bg-night-800 px-3 py-1.5 text-sm font-semibold text-accent-400">
            KD {"•".repeat(place.priceLevel)}
          </span>
        </div>
      </div>

      <p className="mt-2 flex items-center gap-1.5 text-white/75">
        <SiteIcon name="pin" className="size-4 text-accent-400" />
        {place.area}, Kuwait
      </p>

      <p className="mt-6 text-lg leading-relaxed text-white/85">{place.description}</p>

      {/* Info grid */}
      <div className="mt-10 grid gap-6 sm:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-night-800/50 p-6">
          <h2 className="site-h flex items-center gap-2 font-bold text-white">
            <SiteIcon name="sparkle" className="size-5 text-accent-400" />
            Highlights
          </h2>
          <ul className="mt-3 space-y-2">
            {place.highlights.map((h) => (
              <li key={h} className="flex items-start gap-2 text-sm text-white/85">
                <SiteIcon name="check" className="mt-0.5 size-4 text-accent-400" />
                {h}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-2xl border border-white/10 bg-night-800/50 p-6">
          <h2 className="site-h flex items-center gap-2 font-bold text-white">
            <SiteIcon name="clock" className="size-5 text-accent-400" />
            Best time to visit
          </h2>
          <p className="mt-3 site-card-text">{place.bestTime}</p>
          <h2 className="site-h mt-6 flex items-center gap-2 font-bold text-white">
            <SiteIcon name="coins" className="size-5 text-accent-400" />
            Price level
          </h2>
          <p className="mt-3 site-card-text">
            {["Budget-friendly", "Moderate", "Treat yourself"][place.priceLevel - 1]}
          </p>
        </div>
      </div>

      {/* Related */}
      {related.length > 0 && (
        <div className="mt-14">
          <h2 className="site-h text-2xl font-bold text-white">
            More {place.category.toLowerCase()}
          </h2>
          <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((p) => (
              <PlaceCard key={p.slug} place={p} />
            ))}
          </div>
        </div>
      )}

      <div className="mt-12 text-center">
        <Link
          href="/en/explore"
          className="inline-block rounded-xl border border-white/15 px-6 py-3 font-semibold text-white/85 transition hover:border-accent-800 hover:text-accent-400"
        >
          ← Back to explore
        </Link>
      </div>
    </div>
  );
}
