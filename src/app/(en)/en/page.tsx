import type { Metadata } from "next";
import Link from "next/link";
import FeatureIcon from "@/components/FeatureIcon";
import StreetHero from "@/components/StreetHero";
import { assetUrl } from "@/game/cdn";
import { CTA, GALLERY, HOWTO, INTRO, PILLARS } from "@/lib/gameSite";
import { SITE } from "@/lib/site";

const shot = (file: string) => assetUrl(`/images/shots/${file}`);
const shot800 = (file: string) => assetUrl(`/images/shots/${file.replace(".webp", "@800.webp")}`);

export const metadata: Metadata = {
  alternates: { languages: { en: "/en", ar: "/" } },
};

export default function HomePage() {
  return (
    <>
      {/* Hero: white, the street in black, the game's mark large in the middle. */}
      <StreetHero name={SITE.name} />

      {/* What it is */}
      <section className="site-section">
        <p className="mx-auto max-w-3xl text-center text-lg text-white/85">{INTRO.en}</p>
        <div className="mx-auto mt-12 grid max-w-4xl gap-6 sm:grid-cols-2">
          {PILLARS.slice(0, 4).map((p) => (
            <div key={p.title.en} className="rounded-2xl border border-white/10 bg-night-900 p-6">
              <FeatureIcon emoji={p.icon} />
              <h2 className="site-h mt-3 text-lg font-bold text-white">{p.title.en}</h2>
              <p className="mt-2 site-card-text">{p.body.en}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Frames from the game */}
      <section className="bg-night-900">
        <div className="site-section">
          <h2 className="site-h text-center text-2xl font-bold text-white sm:text-3xl">From the road</h2>
          <p className="mt-1 text-center text-white/75">Real frames from the game, not mock-ups.</p>
          <div className="mx-auto mt-8 grid max-w-5xl gap-4 sm:grid-cols-3">
            {GALLERY.slice(1, 4).map((g) => (
              <figure key={g.src} className="overflow-hidden rounded-2xl border border-white/10">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={shot800(g.src)}
                  srcSet={`${shot800(g.src)} 800w, ${shot(g.src)} 1600w`}
                  sizes="(min-width: 640px) 33vw, 100vw"
                  width={1600}
                  height={900}
                  decoding="async"
                  alt={g.alt.en}
                  loading="lazy"
                  className="aspect-video w-full object-cover"
                />
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* How to start */}
      <section className="site-section">
        <h2 className="site-h text-center text-2xl font-bold text-white sm:text-3xl">
          {HOWTO.heading.en}
        </h2>
        <div className="mx-auto mt-10 grid max-w-5xl gap-8 sm:grid-cols-3">
          {HOWTO.steps.slice(0, 3).map((s) => (
            <div key={s.icon} className="relative rounded-2xl border border-white/10 p-6">
              <span className="absolute -top-4 left-6 grid size-8 place-items-center rounded-full bg-accent-600 text-sm font-bold text-accent-950">
                {s.icon}
              </span>
              <h3 className="site-h mt-2 font-bold text-white">{s.title.en}</h3>
              <p className="mt-1 site-card-text">{s.body.en}</p>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-accent-700 to-accent-500 px-6 py-14 text-center shadow-xl">
          <h2 className="site-h text-3xl font-bold text-white sm:text-4xl">{CTA.heading.en}</h2>
          <p className="mx-auto mt-3 max-w-md text-white site-copy">{CTA.body.en}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link
              href="/race"
              className="inline-block rounded-xl bg-night-900 px-7 py-3 font-bold text-accent-400 shadow-md transition hover:bg-night-800"
            >
              {CTA.play.en} →
            </Link>
            <Link
              href="/hub"
              className="inline-block rounded-xl border border-white/40 px-7 py-3 font-bold text-white transition hover:bg-white/10"
            >
              {CTA.hub.en}
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
