import Link from "next/link";
import FeatureIcon from "@/components/FeatureIcon";
import type { Metadata } from "next";
import { assetUrl } from "@/game/cdn";
import { AR } from "@/lib/i18n";
import { CTA, GALLERY, HOWTO, INTRO, PILLARS } from "@/lib/gameSite";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: `${SITE.nameAr} — الكويت بعد منتصف الليل`,
  description: INTRO.ar,
  alternates: { languages: { en: "/en", ar: "/" } },
};

const shot = (file: string) => assetUrl(`/images/shots/${file}`);
const shot800 = (file: string) => assetUrl(`/images/shots/${file.replace(".webp", "@800.webp")}`);

export default function ArabicHome() {
  return (
    <div dir="rtl" lang="ar" className="grn-ar">
      {/* Hero */}
      <section className="relative flex min-h-[80svh] items-center overflow-hidden bg-night-950">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={shot("night.webp")}
          srcSet={`${shot800("night.webp")} 800w, ${shot("night.webp")} 1920w`}
          sizes="100vw"
          alt={GALLERY[0].alt.ar}
          className="absolute inset-0 size-full object-cover opacity-45"
          fetchPriority="high"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-night-950/40 via-night-950/60 to-night-950" />
        <div className="relative mx-auto w-full max-w-6xl px-4 py-24 text-center sm:px-6 sm:py-36">
          <p className="mb-4 inline-flex items-center rounded-full border border-accent-900 bg-night-900/80 px-4 py-1.5 text-sm font-medium text-accent-400">
            {AR.home.kicker}
          </p>
          <h1 className="site-h mx-auto max-w-3xl text-4xl font-bold text-white sm:text-6xl">
            {AR.home.title}{" "}
            <span className="whitespace-nowrap bg-gradient-to-l from-accent-600 to-accent-400 bg-clip-text text-transparent">
              {AR.home.titleAccent}
            </span>
          </h1>
          <p className="site-intro mx-auto mt-6 max-w-xl text-base font-medium leading-relaxed text-white/85 sm:text-xl">{INTRO.ar}</p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
            <Link href="/race" className="site-btn site-btn-primary rounded-xl px-6 py-3">
              {AR.home.play} ←
            </Link>
            <Link href="/about" className="site-btn site-btn-ghost rounded-xl px-6 py-3">
              {AR.home.about}
            </Link>
          </div>
          <div className="mx-auto mt-14 grid max-w-2xl grid-cols-1 gap-3 text-base text-white/85 sm:text-sm sm:grid-cols-3 sm:gap-0 sm:divide-x sm:divide-white/15">
            {AR.home.facts.map((f) => (
              <span key={f} className="sm:px-6">{f}</span>
            ))}
          </div>
        </div>
      </section>

      {/* Pillars */}
      <section className="site-section">
        <div className="mt-2 grid gap-6 sm:grid-cols-2">
          {PILLARS.slice(0, 4).map((p) => (
            <div key={p.title.en} className="rounded-2xl border border-white/10 bg-night-900 p-6">
              <FeatureIcon emoji={p.icon} />
              <h2 className="site-h mt-3 text-lg font-bold text-white">{p.title.ar}</h2>
              <p className="mt-2 line-clamp-2 site-card-text">{p.body.ar}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Frames */}
      <section className="bg-night-900">
        <div className="site-section">
          <h2 className="site-h text-center text-2xl font-bold text-white sm:text-3xl">{AR.home.fromRoad}</h2>
          <p className="mt-1 text-center text-white/75">{AR.home.fromRoadBody}</p>
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {GALLERY.slice(1, 4).map((g) => (
              <figure key={g.src} className="overflow-hidden rounded-2xl border border-white/10">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={shot800(g.src)} srcSet={`${shot800(g.src)} 800w, ${shot(g.src)} 1600w`} sizes="(min-width: 640px) 33vw, 100vw" width={1600} height={900} decoding="async" alt={g.alt.ar} loading="lazy" className="aspect-video w-full object-cover" />
              </figure>
            ))}
          </div>
        </div>
      </section>

      {/* How to start */}
      <section className="site-section">
        <h2 className="site-h text-center text-2xl font-bold text-white sm:text-3xl">{AR.home.howTitle}</h2>
        <div className="mt-10 grid gap-8 sm:grid-cols-3">
          {HOWTO.steps.slice(0, 3).map((s) => (
            <div key={s.icon} className="relative rounded-2xl border border-white/10 p-6">
              <span className="absolute -top-4 start-6 grid size-8 place-items-center rounded-full bg-accent-600 text-sm font-bold text-accent-950">
                {s.icon}
              </span>
              <h3 className="site-h mt-2 font-bold text-white">{s.title.ar}</h3>
              <p className="mt-1 line-clamp-2 site-card-text">{s.body.ar}</p>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-l from-accent-700 to-accent-500 px-6 py-14 text-center shadow-xl">
          <h2 className="site-h text-3xl font-bold text-white sm:text-4xl">{CTA.heading.ar}</h2>
          <p className="mx-auto mt-3 max-w-md text-white site-copy">{CTA.body.ar}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/race" className="inline-block rounded-xl bg-night-900 px-7 py-3 font-bold text-accent-400 shadow-md transition hover:bg-night-800">
              {CTA.play.ar} ←
            </Link>
            <Link href="/hub" className="inline-block rounded-xl border border-white/40 px-7 py-3 font-bold text-white transition hover:bg-white/10">
              {CTA.hub.ar}
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
