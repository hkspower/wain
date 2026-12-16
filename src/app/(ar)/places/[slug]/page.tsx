import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { AR, AR_AREAS, AR_CATEGORIES } from "@/lib/i18n";
import { PLACES_AR } from "@/lib/places.ar";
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
  const t = place && PLACES_AR[place.slug];
  if (!place || !t) return { title: AR.notFound };
  return {
    title: place.nameAr,
    description: t.tagline,
    alternates: { languages: { en: `/en/places/${place.slug}`, ar: `/places/${place.slug}` } },
  };
}

export default async function ArabicPlacePage({ params }: Props) {
  const { slug } = await params;
  const place = getPlace(slug);
  const t = place && PLACES_AR[place.slug];
  if (!place || !t) notFound();

  const cat = AR_CATEGORIES[place.category];
  const related = getPlacesByCategory(place.category)
    .filter((p) => p.slug !== place.slug)
    .slice(0, 3);

  return (
    <div dir="rtl" lang="ar" className="grn-ar mx-auto max-w-4xl px-4 py-12 sm:px-6">
      <nav className="mb-6 text-sm text-white/85">
        <Link href="/explore" className="-my-3.5 inline-block min-w-11 py-3.5 text-center transition hover:text-accent-400">{AR.place.crumb}</Link>
        <span className="mx-2">/</span>
        <span>{place.nameAr}</span>
      </nav>

      <div className={`relative flex h-64 items-center justify-center overflow-hidden rounded-3xl bg-gradient-to-br ${place.gradient} shadow-lg`}>
        <span className="text-white drop-shadow-lg"><SiteIcon emoji={place.emoji} className="size-28" /></span>
        <span className="absolute start-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-night-900/90 px-3 py-1.5 text-sm font-bold text-white backdrop-blur">
          <SiteIcon name="star" className="size-4 text-accent-400" />
          {place.rating.toFixed(1)}
        </span>
      </div>

      <div className="mt-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="site-h text-3xl font-bold text-white sm:text-4xl">{place.nameAr}</h1>
          <p className="mt-1 text-lg text-white/75">{place.name}</p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-night-800 px-3 py-1.5 text-sm font-semibold text-accent-400">{cat.name}</span>
          <span className="rounded-full bg-night-800 px-3 py-1.5 text-sm font-semibold text-accent-400">
            {AR.place.kd} {"•".repeat(place.priceLevel)}
          </span>
        </div>
      </div>

      <p className="mt-2 flex items-center gap-1.5 text-white/75 site-copy">
        <SiteIcon name="pin" className="size-4 text-accent-400" />
        {AR_AREAS[place.area] ?? place.area}، الكويت
      </p>
      <p className="mt-6 text-lg leading-relaxed text-white/85">{t.description}</p>

      <div className="mt-10 grid gap-6 sm:grid-cols-2">
        <div className="rounded-2xl border border-white/10 bg-night-800/50 p-6">
          <h2 className="site-h flex items-center gap-2 font-bold text-white">
            <SiteIcon name="sparkle" className="size-5 text-accent-400" />
            {AR.place.highlights}
          </h2>
          <ul className="mt-3 space-y-2">
            {t.highlights.map((h) => (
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
            {AR.place.bestTime}
          </h2>
          <p className="mt-3 site-card-text">{t.bestTime}</p>
          <h2 className="site-h mt-6 flex items-center gap-2 font-bold text-white">
            <SiteIcon name="coins" className="size-5 text-accent-400" />
            {AR.place.price}
          </h2>
          <p className="mt-3 site-card-text">{AR.place.priceNames[place.priceLevel - 1]}</p>
        </div>
      </div>

      {related.length > 0 && (
        <div className="mt-14">
          <h2 className="site-h text-2xl font-bold text-white">{AR.place.more} {cat.name}</h2>
          <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {related.map((p) => (
              <Link
                key={p.slug}
                href={`/places/${p.slug}`}
                className="group overflow-hidden rounded-2xl border border-white/10 bg-night-900 transition hover:-translate-y-1"
              >
                <div className={`flex h-32 items-center justify-center bg-gradient-to-br ${p.gradient}`}>
                  <span className="text-white"><SiteIcon emoji={p.emoji} className="size-14" /></span>
                </div>
                <div className="p-4">
                  <h3 className="site-h font-bold text-white group-hover:text-accent-400">{p.nameAr}</h3>
                  <p className="mt-1 site-card-text">{PLACES_AR[p.slug].tagline}</p>
                </div>
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="mt-12 text-center">
        <Link href="/explore" className="inline-block rounded-xl border border-white/15 px-6 py-3 font-semibold text-white/85 transition hover:border-accent-800 hover:text-accent-400">
          {AR.place.back}
        </Link>
      </div>
    </div>
  );
}
