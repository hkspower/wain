import Link from "next/link";
import type { Metadata } from "next";
import { IconGo, IconPinSolid, IconSend } from "@/components/icons";
import { IconBest } from "@/components/icons-rare";
import { countAr, places, PLACES_COUNT } from "@/lib/places";
import PageTop from "@/components/PageTop";

export const metadata: Metadata = {
  title: "عن وين",
  description: "شنو «وين»، وشلون يجاوب على سؤال الكويت كل يوم: وين الطلعة؟",
  // Its own, or it inherits the layout's «/» — see /explore.
  alternates: { canonical: "/about/" },
};

export default function AboutPage() {
  return (
    <>
    <PageTop />
    <div className="mx-auto max-w-3xl gutter py-2 sm:py-3">
      <h1 className="font-display text-3xl font-bold text-ink-900 sm:text-4xl">
        شنو «وين»؟
      </h1>

      <div className="measure mt-7 space-y-5 text-lg leading-relaxed text-ink-600">
        <p>
          <strong className="text-ink-900">وين</strong> كلمة نقولها كل يوم — في جروب
          العايلة، في جروب الربع، كل خميس من زمان:{" "}
          <strong className="text-ink-900">وين الطلعة اليوم؟</strong>
        </p>
        <p>
          «وين» يجاوب على هالسؤال: دليل مختار لأحلى أماكن الكويت — المعالم، الأسواق
          اللي ريحتها هيل وزعفران، البحر، المتاحف والمولات. دوّر بنفسك، أو كلّم شوق،
          أو اكتب لسالم.
        </p>
        <p>
          بصفحة كل مكان تلقى شنو يميّزه، وأحسن وقت له، ومستوى أسعاره — وما يبقى نقاش
          بالجروب إلا منو بيسوق.
        </p>
      </div>

      <div className="mt-10 grid gap-3 sm:grid-cols-3 sm:gap-4">
        {[
          {
            icon: <IconPinSolid className="size-5" />,
            title: "من أهل الديرة",
            text: "مختارة من ناس عايشين هني فعلاً.",
          },
          {
            icon: <IconBest className="size-5" />,
            title: "مو أي مكان",
            text: "ما نحط إلا اللي يستاهل الروحة.",
          },
          {
            icon: <IconSend className="size-5" />,
            title: "رسّلها للربع",
            text: "المكان بالوقت والموقع، جاهز للجروب.",
          },
        ].map((item) => (
          // On a phone the icon stands beside the words: above them it left half
          // of each box empty.
          <div
            key={item.title}
            className="flex items-start gap-3 rounded-3xl border border-line bg-white p-4 shadow-xs sm:block sm:p-5"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-coral-100 text-coral-700" aria-hidden="true">
              {item.icon}
            </span>
            <div className="min-w-0 sm:mt-2.5">
              <h2 className="font-display text-lg font-semibold leading-snug text-ink-900">{item.title}</h2>
              <p className="mt-0.5 text-sm text-ink-500">{item.text}</p>
            </div>
          </div>
        ))}
      </div>

      {/* The page's one big box, with the way on inside it: the button stood
          alone under the count it was about. */}
      <div className="mt-10 rounded-3xl bg-coral-50 px-5 py-8 text-center text-ink-900 sm:py-10">
        <p className="font-display text-2xl font-bold sm:text-3xl">
          {countAr(places.filter((p) => !p.closed).length, PLACES_COUNT)} جاهز لك
        </p>
        <p className="mt-1.5">من أبراج الكويت لين مقاهي المباركية.</p>
        <Link
          href="/explore"
          className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-2xl bg-coral-600 px-6 font-display text-lg font-semibold text-white transition hover:bg-coral-700 active:scale-[0.98]"
        >
          شوف كل الأماكن
          <IconGo className="size-5" />
        </Link>
      </div>

      {/* «سجّل مكانك» and the privacy page were linked here because nothing else
          led to them. The footer does now, on every page, and on this one it
          said both again a line lower. */}
    </div>
    </>
  );
}
