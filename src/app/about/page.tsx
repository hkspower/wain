import Link from "next/link";
import type { Metadata } from "next";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "About",
  description: SITE.description,
};

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="site-h text-3xl font-bold tracking-tight text-white sm:text-4xl">
        What is Night Racers?
      </h1>

      <div className="mt-8 space-y-6 text-lg leading-relaxed text-white/70">
        <p>
          <strong className="text-white">Night Racers</strong>{" "}
          (<span dir="rtl" lang="ar">متسابقو الليل</span>) means <em>&ldquo;the night racers&rdquo;</em>.
          It is a street racing game set on Kuwait&apos;s Gulf Road, where the
          city keeps going long after the traffic should have stopped:{" "}
          <strong className="text-brand-400">the Gulf Road, after dark.</strong>
        </p>
        <p>
          You race rivals from the corniche to the Towers, win their cars and
          their crews, and build your own machine from engines, exhausts and
          paint. The road is real, from Salmiya to the Towers, and the lights are
          on.
        </p>
        <p>
          Race it on the web, or find the places that inspired the road in the
          Explore guide. Either way, the only thing left to argue about is who is
          driving.
        </p>
      </div>

      <div className="mt-12 grid gap-4 sm:grid-cols-3">
        {[
          { emoji: "🇰🇼", title: "Local first", text: "Curated by people who actually live here." },
          { emoji: "✨", title: "Quality over quantity", text: "Every place earns its spot." },
          { emoji: "🗣️", title: "Bilingual", text: "English and Arabic, side by side." },
        ].map((item) => (
          <div key={item.title} className="rounded-2xl border border-white/10 bg-night-800/50 p-5">
            <span className="text-2xl">{item.emoji}</span>
            <h2 className="site-h mt-2 font-bold text-white">{item.title}</h2>
            <p className="mt-1 text-sm text-white/60">{item.text}</p>
          </div>
        ))}
      </div>

      <div className="mt-12">
        <Link
          href="/explore"
          className="inline-block rounded-xl bg-brand-600 px-6 py-3 font-semibold text-white shadow-md shadow-brand-600/20 transition hover:bg-brand-700"
        >
          Start exploring →
        </Link>
      </div>
    </div>
  );
}
