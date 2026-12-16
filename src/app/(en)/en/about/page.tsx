import Link from "next/link";
import FeatureIcon from "@/components/FeatureIcon";
import type { Metadata } from "next";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  alternates: { languages: { en: "/en/about", ar: "/about" } },
  title: "About",
  description: SITE.description,
};

export default function AboutPage() {
  return (
    <div className="site-container py-16">
      <div className="max-w-3xl">
        <h1 className="site-h text-3xl font-bold tracking-tight text-white sm:text-4xl">
          What is Night Racers?
        </h1>

        <div className="mt-8 space-y-6 text-lg leading-relaxed text-white/85">
          <p>
            <strong className="text-white">Night Racers</strong> (
            <span dir="rtl" lang="ar">
              متسابقو الليل
            </span>
            ) means <em>&ldquo;the night racers&rdquo;</em>. It is a street
            racing game set on Kuwait&apos;s Gulf Road, where the city keeps
            going long after the traffic should have stopped:{" "}
            <strong className="text-accent-400">
              the Gulf Road, after dark.
            </strong>
          </p>
          <p>
            You race rivals from the corniche to the Towers, win their cars and
            their crews, and build your own machine from engines, exhausts and
            paint. The road is real, from Salmiya to the Towers, and the lights
            are on.
          </p>
          <p>
            It runs in the browser with nothing to install. The places guide is
            still here for the spots along the road; the only thing left to
            argue about is who is driving.
          </p>
        </div>

        <div className="mt-12 grid gap-4 sm:grid-cols-3">
          {[
            {
              emoji: "🌙",
              title: "A real clock",
              text: "The sky over the Gulf Road is the real one, and racing opens at midnight.",
            },
            {
              emoji: "💡",
              title: "Flash to race",
              text: "Flash your headlights at a rival, agree a stake, and settle it.",
            },
            {
              emoji: "🗣️",
              title: "Bilingual",
              text: "English and Arabic, side by side.",
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-2xl border border-white/10 bg-night-800/50 p-5"
            >
              <FeatureIcon emoji={item.emoji} className="size-6" />
              <h2 className="site-h mt-2 font-bold text-white">{item.title}</h2>
              <p className="mt-1 site-card-text">{item.text}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 rounded-2xl border border-white/10 bg-night-800/50 p-5">
          <h2 className="site-h font-bold text-white">Your progress</h2>
          <p className="mt-1 site-card-text">
            When the game&apos;s server is on, your garage, money, career, race results, settings
            and driver name are saved to a guest profile on our server, under a random token and no
            email, so they survive a new device or a cleared browser only if you link an account.
            Without the server, everything stays in this browser. If you link an email, we use it
            only to send you sign-in codes.
          </p>
        </div>

        <div className="mt-12">
          <Link
            href="/race"
            className="inline-block rounded-xl bg-accent-600 px-6 py-3 font-semibold text-accent-950 shadow-md shadow-accent-600/20 transition hover:bg-accent-500"
          >
            Play now →
          </Link>
        </div>
      </div>
    </div>
  );
}
