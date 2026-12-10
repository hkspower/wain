import Link from "next/link";
import type { Metadata } from "next";
import { AR, AR_AREAS, AR_CATEGORIES } from "@/lib/i18n";
import { PLACES_AR } from "@/lib/places.ar";
import { places } from "@/lib/places";

export const metadata: Metadata = {
  title: "الأماكن | متسابقو الليل",
  description: "أماكن الكويت على طريق السباق: معالم وأسواق وشواطئ ومتاحف، مع أفضل وقت للزيارة.",
  alternates: { languages: { en: "/explore", ar: "/ar/explore" } },
};

export default function ArabicExplore() {
  return (
    <div dir="rtl" lang="ar" className="grn-ar mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <h1 className="site-h text-3xl font-bold text-white sm:text-4xl">{AR.explore.title}</h1>
      <p className="mt-2 text-white/60">{AR.explore.sub}</p>

      <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {places.map((p) => {
          const t = PLACES_AR[p.slug];
          const cat = AR_CATEGORIES[p.category];
          return (
            <Link
              key={p.slug}
              href={`/ar/places/${p.slug}`}
              className="group overflow-hidden rounded-2xl border border-white/10 bg-night-900 shadow-sm transition hover:-translate-y-1 hover:shadow-lg"
            >
              <div className={`relative flex h-40 items-center justify-center bg-gradient-to-br ${p.gradient}`}>
                <span className="text-6xl drop-shadow-md transition group-hover:scale-110">{p.emoji}</span>
                <span className="absolute start-3 top-3 rounded-full bg-night-900/90 px-2.5 py-1 text-xs font-semibold text-white/85">
                  ⭐ {p.rating.toFixed(1)}
                </span>
              </div>
              <div className="p-4">
                <h2 className="font-bold text-white group-hover:text-brand-400">{p.nameAr}</h2>
                <p className="text-sm text-white/60">{cat.name} · {AR_AREAS[p.area] ?? p.area}</p>
                <p className="mt-2 text-sm leading-relaxed text-white/70">{t.tagline}</p>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
