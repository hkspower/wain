import type { Metadata } from "next";
import { assetUrl } from "@/game/cdn";

export const metadata: Metadata = {
  title: "Coming soon",
  description: "Night Racers is coming soon. The Gulf Road, after dark.",
  robots: { index: false, follow: true },
  alternates: { languages: { en: "/en/coming-soon", ar: "/coming-soon" } },
};

export default function ComingSoonEn() {
  return (
    <section className="relative isolate overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={assetUrl("/images/shots/towers.webp")}
        alt=""
        className="absolute inset-0 -z-10 h-full w-full object-cover opacity-45"
      />
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-night-950/40 via-night-950/70 to-night-950" />
      <div className="mx-auto flex min-h-[80vh] max-w-2xl flex-col items-center justify-center px-6 py-24 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={assetUrl("/images/brand/night-racers-mark.svg")} alt="" width={72} height={72} className="size-18" />
        <p className="grn-label mt-8 text-xs tracking-[0.45em] text-accent-400">Night Racers</p>
        <h1 className="site-h mt-3 text-4xl font-bold tracking-tight text-white sm:text-5xl">Coming soon</h1>
        <p className="mt-5 text-lg leading-relaxed text-white/80">
          The Gulf Road, after dark. Sodium lamps, the Kuwait Towers and eight cars waiting at the start line.
        </p>
        <p className="mt-8 text-sm text-white/55" dir="rtl" lang="ar">
          قريباً — طريق الخليج بعد الظلام
        </p>
      </div>
    </section>
  );
}
