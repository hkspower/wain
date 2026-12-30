import Link from "next/link";
import LandmarksShow from "@/components/LandmarksShowLazy";
import PageStart from "@/components/PageStart";
import { IconCall, IconCar, IconCompass, IconSparkle } from "@/components/icons";
import { shown } from "@/lib/landmark-gate";
import { LANDMARKS, SHOW } from "@/lib/landmarks.g";
import { getPlace } from "@/lib/places";

/**
 * The home page's lower sections. The screen itself — the box, the categories,
 * the picture and the places — is the one-screen app (components/app), which
 * the root layout draws around this for every address of its own.
 */
export default function HomePage() {
  // Names and areas are read from the catalogue here, on the server, and the
  // slideshow gets six plain rows.
  // Drawn stand-ins hold the slideshow's place until the approved pictures
  // exist (scripts/gen-landmarks.mjs), and they do not go live as the
  // «realistic» pictures the owner asked for: the section is left out of the
  // page until every one is real (landmark-gate.ts). A preview build shows
  // them with NEXT_PUBLIC_SHOW_STANDINS=1.
  const landmarks = SHOW.map((slug) => {
    const l = LANDMARKS.find((x) => x.slug === slug);
    const place = getPlace(slug);
    if (!l || !place) throw new Error(`the slideshow names ${slug}, which landmarks.g.ts or places.ts does not have`);
    const { avif, webp, src, width, height, focus, source } = l;
    return { slug, name: place.nameAr, area: place.areaAr, avif, webp, src, width, height, focus, source };
  });
  const showLandmarks = landmarks.every(shown);

  return (
    <>
      <PageStart />
      {/* Six of the famous places, one at a time (LandmarksShow.tsx). */}
      {showLandmarks && <LandmarksShow slides={landmarks} />}

      {/* ---------- How it works ---------- */}
      <section className="mt-6">
        <h2 className="font-display text-xl font-bold text-ink-900">كيف يشتغل وين؟</h2>
        {/* One card with three rows. As three cards it was 567px, more than the
            places above it, and most of that was the same box drawn three times. */}
        <div className="mt-2.5 divide-y divide-line overflow-hidden rounded-3xl border border-line bg-white shadow-xs">
          {[
            {
              n: "١",
              icon: <IconCompass className="size-6" />,
              title: "قول وين تبي",
              text: "اكتب مكان أو جو بالخانة فوق، أو كلّم شوق.",
            },
            {
              n: "٢",
              icon: <IconSparkle className="size-6" />,
              title: "اختر الجو",
              text: "معالم، مطاعم، قهوة، بحر أو أسواق — كل وحدة ولها وقتها.",
            },
            {
              n: "٣",
              icon: <IconCar className="size-6" />,
              title: "يالله نروح",
              text: "رسّلها للربع بالوقت والموقع — ما بقى شي يتناقش فيه.",
            },
          ].map((step) => (
            <div key={step.n} className="flex items-start gap-3 p-3.5">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-sun-300 text-ink-900">{step.icon}</span>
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
      <section className="mt-3 rounded-3xl bg-sea-400 px-6 py-7 text-center">
        <h2 className="font-display text-3xl font-bold text-ink-900">بعدك تسأل «وين نروح»؟</h2>
        <p className="mx-auto mt-2 max-w-md text-ink-900">خلّ الجروب يرتاح — لقِ طلعة الليلة في أقل من دقيقة.</p>
        <Link
          href="/callcenter/"
          className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-2xl bg-ink-900 px-7 font-display text-lg font-semibold text-white transition hover:bg-ink-700 active:scale-[0.98]"
        >
          <IconCall className="size-5" />
          كلّم شوق
        </Link>
      </section>
    </>
  );
}
