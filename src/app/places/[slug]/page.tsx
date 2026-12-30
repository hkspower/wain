import { notFound } from "next/navigation";
import type { Metadata } from "next";
import GeneratedPicture from "@/components/GeneratedPicture";
import IllustrativeTag from "@/components/IllustrativeTag";
import PlaceDrawing from "@/components/PlaceDrawing";
import PlaceFacts, { ClosedNotice } from "@/components/PlaceFacts";
import PlacePhoto, { PhotoCredit } from "@/components/PlacePhoto";
import PlaceCard from "@/components/PlaceCard";
import PlaceLive from "@/components/PlaceLive";
import {
  distanceKm,
  getPlace,
  places,
} from "@/lib/places";
import { getCategory } from "@/lib/place-kit";
import { photoOf } from "@/lib/photos";
import { placeFacts } from "@/lib/place-facts";
import { LANDMARKS, PLACE_SLOTS } from "@/lib/landmarks.g";
import { shown } from "@/lib/landmark-gate";
import { OG_BASE } from "@/lib/site-meta";
import PageTop from "@/components/PageTop";

export function generateStaticParams() {
  return places.map((place) => ({ slug: place.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const place = getPlace(slug);
  if (!place) return { title: "المكان مو موجود" };
  // The tab and the search result say WHERE as well as what, from fields every
  // record has. Not when the name already carries the area («شاطئ الشعب» in
  // الشعب): the same word twice reads as a typo, and the hangout message had
  // that fault until it was fixed.
  const where = place.nameAr.includes(place.areaAr) ? "" : ` — ${place.areaAr}`;
  const title = `${place.nameAr}${where}`;
  const category = getCategory(place.category)?.ar;
  const description = `${place.taglineAr} المنطقة: ${place.areaAr}${category ? ` · ${category}` : ""}.`;
  return {
    title,
    description,
    alternates: { canonical: `/places/${place.slug}/` },
    openGraph: {
      ...OG_BASE,
      title: `${title} | وين؟`,
      description,
      url: `/places/${place.slug}/`,
      type: "article",
      // Each place has its own card (scripts/gen-og.mjs). Sharing seventeen
      // different places used to put the same picture in every preview.
      images: [{ url: `/og/${place.slug}.jpg`, width: 1200, height: 630, alt: place.nameAr }],
    },
    // The layout sets twitter.images site-wide, and that wins here unless it
    // is restated — without this, X would keep showing the generic card while
    // WhatsApp showed the right one.
    twitter: {
      card: "summary_large_image",
      title: `${title} | وين؟`,
      description,
      images: [`/og/${place.slug}.jpg`],
    },
  };
}

export default async function PlacePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const place = getPlace(slug);
  if (!place) notFound();

  // Same-category places first; if that's thin (some categories have a
  // single place), fill with whatever is physically closest.
  // Nearest first inside the category, not catalogue order. The cards say how
  // far each one is now, and «١٫٦ · ٣٫٣ · ٢٫٠» in that order reads as a list
  // somebody forgot to sort — which it was; the number was simply never shown.
  const sameCategory = places
    .filter((p) => p.category === place.category && p.slug !== place.slug && !p.closed)
    .sort((a, b) => distanceKm(place, a) - distanceKm(place, b));
  const nearest = places
    .filter((p) => p.slug !== place.slug && p.category !== place.category && !p.closed)
    .sort((a, b) => distanceKm(place, a) - distanceKm(place, b));
  // Four: two rows of two on a phone, one row on a computer. Three left a hole
  // in the grid at both.
  const related = [...sameCategory, ...nearest].slice(0, 4);

  /**
   * Everything below is rendered HERE, on the server, and handed to the client
   * component as finished markup.
   *
   * `PlaceDrawing` and `PlaceCard` pull the icon set; none of it is typed by
   * an admin, and all of it would otherwise be shipped as JavaScript to every
   * place page for the sake of live text. Passed as props it costs nothing —
   * React sends the output, not the code.
   */
  /*
   * photograph → the landmark's generated picture → the place's own drawing.
   * A real photograph always wins (photos.ts); the
   * generated picture is one of the five «معالم الكويت» places', shown whole at
   * 3:2 and tagged «صورة توضيحية», and only once it is real (landmark-gate.ts).
   * Its alt says it too, in words: the tag is for eyes.
   */
  const generated = PLACE_SLOTS.includes(place.slug)
    ? LANDMARKS.find((l) => l.slug === place.slug)
    : undefined;
  const picture = !photoOf(place.slug) && generated && shown(generated) ? generated : undefined;
  const heroKind = photoOf(place.slug) || picture ? "picture" : "drawing";

  const art = photoOf(place.slug) ? (
    <PlacePhoto slug={place.slug} className="absolute inset-0 h-full w-full" />
  ) : picture ? (
    <>
      <GeneratedPicture
        {...picture}
        alt={picture.source === "ai" ? `صورة توضيحية: ${picture.alt}` : picture.alt}
        sizes="(min-width: 640px) 432px, 100vw"
        priority
        className="absolute inset-0 h-full w-full"
      />
      <IllustrativeTag className="end-2.5 bottom-2.5" />
    </>
  ) : (
    <PlaceDrawing slug={place.slug} icon={getCategory(place.category)?.icon ?? "all"} />
  );

  const relatedNode = related.length > 0 && (
    <section className="mt-6">
      <h2 className="mb-3 font-display text-xl font-bold text-ink-900">
        أماكن مشابهة
      </h2>
      {/* Two to a row on a phone and never three; one, when the letters are so
          large that half the row is under 8.5rem. */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(max(8.5rem,calc(50%-0.25rem)),1fr))] gap-2 md:grid-cols-4" data-similar="">
        {related.map((p) => (
          <PlaceCard key={p.slug} place={p} awayKm={distanceKm(place, p)} />
        ))}
      </div>
    </section>
  );

  // What is true about going there now, from the server: the records stay off
  // the page's script. A place that has closed says that instead.
  const known = placeFacts(place.slug);
  const facts = place.closed ? (
    <ClosedNotice closed={place.closed} noteAr={known?.noteAr} />
  ) : (
    known && <PlaceFacts facts={known} name={place.nameAr} />
  );

  return (
    <>
      <PageTop />
      <PlaceLive
        slug={slug}
        initial={place}
        heroKind={heroKind}
        art={art}
        /* Renders nothing unless the photograph's licence needs it named. */
        credit={<PhotoCredit slug={place.slug} />}
        facts={facts}
        related={relatedNode}
        relatedPlaces={related}
      />
    </>
  );
}
