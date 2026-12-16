import type { Metadata } from "next";
import Link from "next/link";
import FeatureIcon from "@/components/FeatureIcon";
import { assetUrl } from "@/game/cdn";
import { CTA, GALLERY, HOWTO, INTRO, PILLARS, TAGLINE } from "@/lib/gameSite";
import { SITE } from "@/lib/site";

const shot = (file: string) => assetUrl(`/images/shots/${file}`);
const shot800 = (file: string) => assetUrl(`/images/shots/${file.replace(".webp", "@800.webp")}`);

export const metadata: Metadata = {
  alternates: { languages: { en: "/en", ar: "/" } },
};

export default function HomePage() {
  return (
    <>
      {/* Hero — a real frame from the game behind the name. */}
      <section className="relative overflow-hidden bg-night-950">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={shot("night.webp")}
          srcSet={`${shot800("night.webp")} 800w, ${shot("night.webp")} 1920w`}
          sizes="100vw"
          alt="The corniche at half past two in the morning"
          className="absolute inset-0 size-full object-cover opacity-45"
          fetchPriority="high"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-night-950/40 via-night-950/60 to-night-950" />
        <div className="relative mx-auto max-w-6xl px-4 py-24 text-center sm:px-6 sm:py-36">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-accent-900 bg-night-900/80 px-4 py-1.5 text-sm font-medium text-accent-400">
            🇰🇼 Kuwait · Midnight to 05:50
          </p>
          <h1 className="site-h mx-auto max-w-3xl text-4xl font-semibold tracking-tight text-white sm:text-6xl">
            {SITE.name}.{" "}
            <span className="bg-gradient-to-r from-accent-600 to-accent-400 bg-clip-text text-transparent">
              Own the road.
            </span>
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-lg text-white/85">
            <span dir="rtl" lang="ar" className="font-semibold text-white/90">
              {SITE.nameAr}
            </span>{" "}
            — {TAGLINE.en}
          </p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
            <Link href="/race" className="site-btn site-btn-primary rounded-xl px-6 py-3">
              Play now →
            </Link>
            <Link href="/game" className="site-btn site-btn-ghost rounded-xl px-6 py-3">
              About the game
            </Link>
          </div>
          <div className="mt-14 flex flex-wrap items-center justify-center gap-x-10 gap-y-4 text-sm text-white/85">
            <span><strong className="text-white/90">8.5 km</strong> Gulf Road lap</span>
            <span><strong className="text-white/90">Browser</strong> nothing to install</span>
            <span><strong className="text-white/90">Online</strong> hub and crews</span>
          </div>
        </div>
      </section>

      {/* What it is */}
      <section className="site-section">
        <p className="mx-auto max-w-3xl text-center text-lg text-white/85">{INTRO.en}</p>
        <div className="mt-12 grid gap-6 sm:grid-cols-2">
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
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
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
        <div className="mt-10 grid gap-8 sm:grid-cols-3">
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
