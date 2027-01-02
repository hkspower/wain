import Link from "next/link";
import PageStart from "@/components/PageStart";
import { IconCall, IconCar, IconCompass, IconSparkle } from "@/components/icons";

/**
 * The home page's lower sections. The screen itself — the box, the categories,
 * the picture and the places — is the one-screen app (components/app), which
 * the root layout draws around this for every address of its own.
 */
export default function HomePage() {
  return (
    <>
      <PageStart />
      {/* ---------- How it works ---------- */}
      <section className="mt-6">
        <h2 className="font-display text-xl font-bold text-ink-900">شلون يشتغل «وين»؟</h2>
        {/* One card with three rows. As three cards it was 567px, more than the
            places above it, and most of that was the same box drawn three times. */}
        <div className="mt-2.5 divide-y divide-line overflow-hidden rounded-3xl border border-line bg-white shadow-xs">
          {[
            {
              n: "١",
              icon: <IconCompass className="size-6" />,
              title: "قول وش تبي",
              text: "اكتبه بالخانة فوق، أو كلّم شوق.",
            },
            {
              n: "٢",
              icon: <IconSparkle className="size-6" />,
              title: "اختار المكان",
              text: "تلقى بصفحته أحسن وقت له، ومستوى أسعاره، والاتجاهات.",
            },
            {
              n: "٣",
              icon: <IconCar className="size-6" />,
              title: "يالله نروح",
              text: "رسّلها للربع بالوقت والموقع وخلاص.",
            },
          ].map((step) => (
            <div key={step.n} className="flex items-start gap-3 p-3.5">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-coral-100 text-coral-700">{step.icon}</span>
              <div className="min-w-0">
                <h3 className="font-display text-lg font-semibold text-ink-900">
                  <span className="text-sand-700">{step.n} · </span>
                  {step.title}
                </h3>
                <p className="mt-0.5 text-sm text-ink-600">{step.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- The one big box ---------- */}
      {/* It sent people to the list of places; the list is on this screen now,
          so what it offers is the other way to get an answer. */}
      <section className="mt-3 rounded-3xl bg-coral-50 px-6 py-7 text-center">
        <h2 className="font-display text-3xl font-bold text-ink-900">بعدك تسأل «وين نروح»؟</h2>
        <p className="mx-auto mt-2 max-w-md text-ink-900">خلّ الجروب يرتاح — قول لشوق وش تبي.</p>
        <Link
          href="/callcenter/"
          className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-2xl bg-coral-600 px-7 font-display text-lg font-semibold text-white transition hover:bg-coral-700 active:scale-[0.98]"
        >
          <IconCall className="size-5" />
          كلّم شوق
        </Link>
      </section>
    </>
  );
}
