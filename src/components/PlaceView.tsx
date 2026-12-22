"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { BusinessBio, BusinessBrand, BusinessContact, BusinessGallery, BusinessProducts } from "@/components/BusinessProfile";
import OrderPanel from "@/components/OrderPanel";
import QueuePanel from "@/components/QueuePanel";
import InviteBanner from "@/components/InviteBanner";
import ShareHangout from "@/components/ShareHangout";
import PlaceMap from "@/components/PlaceMap";
import {
  IconBack,
  IconCheck,
  IconClock,
  IconOpen,
  IconPinSolid,
  IconStar,
  IconSparkle,
} from "@/components/icons";
import { IconCoins, IconSun } from "@/components/icons-rare";
// place-kit, never places: this is a client component, and importing the
// catalogue here would ship all 52 records to every place page. See the header
// of place-kit.ts. The Place TYPE is erased at compile time, so it is free.
import { getCategory, toArabicDigits, toArabicNumber } from "@/lib/place-kit";
import type { Place } from "@/lib/places";
import { PRICE_LABEL, SETTING_LABEL } from "@/lib/place-words";
import { directionsLink } from "@/lib/directions";

const SETTING_TONE = {
  indoor: "bg-sea-50 text-sea-700",
  outdoor: "bg-palm-500/12 text-palm-700",
  mixed: "bg-sand-100 text-sand-800",
} as const;

/**
 * Everything on a place page that an admin can change.
 *
 * This is a client component and the page around it is not, and the split is
 * the whole point. A place page used to be a pure function of the build-time
 * snapshot: an admin could correct a phone number, a price level or a
 * description, watch it appear in search and on /explore within the second —
 * because those read `usePlaces` — and then open the place's own page and find
 * the old text still there, until somebody redeployed the site. The one page
 * about a place was the last place to hear about it.
 *
 * What does NOT move here is anything the reader sees before they read: the
 * hero photograph or drawing, and the row of related cards. Both arrive as
 * `art` and `related` — nodes the server already rendered — because they are
 * chosen by slug and category rather than typed by an admin, and because
 * `PlaceArt` and `CategoryArt` are 19KB of source between them. Rendering them
 * here would ship every drawing in the catalogue to every visitor for a
 * feature about editing text. Passed as props they cost nothing: React sends
 * the finished markup, not the code that made it.
 */
export default function PlaceView({
  place,
  heroClass,
  heroKind,
  art,
  credit,
  related,
  relatedPlaces,
}: {
  place: Place;
  /**
   * The hero's gradient, computed on the server by `placeGradient`.
   *
   * Passed rather than derived: it is `GRADIENT_DIRECTION[variant] +
   * HERO_GRADIENT[category]`, and both tables live beside the catalogue. It is
   * decoration keyed to the slug, so a category edited after the build keeps
   * the old gradient until the next deploy — which is invisible next to the
   * text being right.
   */
  heroClass: string;
  /**
   * What the hero holds, which decides its shape: a drawing is a band cut from
   * a 400×160 scene (see the ratio note below), a picture is shown whole at
   * 3:2 — a photograph, or a landmark's generated picture (the owner's pick on
   * the 3 October canvas: nothing of the building cut away).
   */
  heroKind: "picture" | "drawing";
  /** Hero photograph or drawing, rendered on the server. */
  art: ReactNode;
  /** Photo credit, which renders nothing unless a licence needs naming. */
  credit: ReactNode;
  /** The «أماكن مشابهة» cards, rendered on the server from the snapshot. */
  related: ReactNode;
  /** The same places as data, for the map's pins. */
  relatedPlaces: Place[];
}) {
  const category = getCategory(place.category);

  return (
    <div className="mx-auto max-w-4xl gutter py-2 sm:py-3">
      {/* The breadcrumb «استكشف / <name>» stood here until 3 October, one
          line under the round back button — two ways back, stacked, the second
          repeating the heading under it. The back button falls back to
          /explore for a place opened from a link, which is where the crumb
          went, and «رجوع للاستكشاف» is still at the foot of the page. */}

      {/* Hero */}
      <div
        // The ASPECT RATIO is load-bearing, not the height, and that is the
        // whole lesson here. The art is a 400×160 viewBox drawn with
        // preserveAspectRatio="slice", so a W×H band shows 400·H/W units of
        // the drawing — the ratio alone decides how much survives. The
        // drawings need about 103 units; 18/5 gives 111 at every width.
        //
        // It used to be `h-28 sm:h-40` full-width. At 864×160 — 5.4:1 — that
        // showed 74 units, so every desktop hero was cropped through the
        // buildings and their ground line. A breakpointed height cannot fix
        // it: the first attempt here was `max-w-xl` plus `h-28 sm:h-40`, which
        // left a window between 596px and 639px where the band was already
        // 576 wide but still 112 tall — 78 units, worse than the bug. One
        // ratio has no cliffs to miss.
        //
        // No mx-auto: centring left the band floating mid-column while the
        // name, chips and description below are flush to the start edge, so it
        // lined up with nothing. A block with max-width and no auto margins
        // sits at the start, which in RTL is the right — the heading's edge.
        //
        // A picture is not a band: 18/5 kept 42% of a 3:2 picture's height,
        // which on a tower is the middle of the shaft. It is shown whole, and
        // max-w-xl keeps it to 576×384 on a computer.
        data-place-hero
        data-hero-kind={heroKind}
        className={`relative flex ${heroKind === "picture" ? "aspect-[3/2]" : "aspect-[18/5]"} w-full max-w-xl items-center justify-center overflow-hidden rounded-2xl shadow-lg ${heroClass}`}
      >
        {art}
        {place.rating !== undefined && (
          <span
            // text-xs, one size up from PlaceCard/MapPin's text-2xs badge —
            // this hero is a 18/5 band up to 576px wide, not a thumbnail, so
            // the larger badge reads at the same relative scale. See
            // PlaceCard.tsx.
            className="absolute start-2.5 top-2.5 flex items-center gap-1 rounded-full bg-white/95 px-2 py-1 text-xs font-semibold text-ink-800 shadow-sm backdrop-blur"
            role="img"
            aria-label={`التقييم ${toArabicNumber(place.rating)} من ٥`}
          >
            <IconStar className="size-4 text-sun-500" />
            {toArabicNumber(place.rating)}
          </span>
        )}
      </div>
      {credit}

      {/* Header */}
      <div className="mt-3 flex items-start gap-2.5">
        <BusinessBrand place={place} />
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-bold text-ink-900 sm:text-4xl">
            {place.nameAr}
          </h1>
          <p className="mt-0.5 text-sm text-ink-500">
            <span lang="en" dir="ltr">
              {place.name}
            </span>
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {category && (
              <span className="rounded-full bg-sea-50 px-3 py-1.5 text-sm font-semibold text-sea-700">
                {category.ar}
              </span>
            )}
            <span
              className="flex items-center gap-1.5 rounded-full bg-sand-100 px-3 py-1.5 text-sm font-semibold text-sand-800"
              role="img"
              aria-label={`مستوى السعر ${toArabicDigits(place.priceLevel)} من ٣، د.ك`}
            >
              <span className="flex gap-0.5" aria-hidden="true">
                {[1, 2, 3].map((i) => (
                  <span
                    key={i}
                    className={`size-1.5 rounded-full ${
                      i <= place.priceLevel ? "bg-sand-700" : "bg-sand-300"
                    }`}
                  />
                ))}
              </span>
              د.ك
            </span>
          </div>
        </div>
      </div>

      <p className="mt-1.5 flex items-center gap-1.5 text-sm text-ink-500">
        <IconPinSolid className="size-4 text-coral-600" />
        {place.areaAr}، الكويت
      </p>

      {/* Where it is, then how to get there. The only directions link was in
          the map's footer, at 1346px on a 390 phone — a screen and a half
          under the name (22 December, on request). The map keeps its own. */}
      <a
        href={directionsLink(place)}
        target="_blank"
        rel="noopener noreferrer"
        data-top-directions=""
        className="mt-3 inline-flex min-h-tap items-center gap-2 rounded-xl bg-sea-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-sea-700"
      >
        <IconOpen className="size-4" aria-hidden="true" />
        الاتجاهات
      </a>

      {/* Above the description, because for an invited visitor this is why
          they opened the page at all — and below the name and area, so they
          can see what they have been invited to before being told when. */}
      <InviteBanner place={place} />

      {/* The cap stays in ch, not in the .measure class — that one styles a
          prose container's children, and this is the paragraph itself.

          And it stays at 46ch. Widening it to 52 while dropping the type from
          18px to 16 put this paragraph at exactly 80 characters to the line,
          the number `audit:type` calls the edge of comfortable. `ch` is the
          width of a zero, and Arabic does not average one zero per character,
          so the two numbers move apart: 46ch measured 71 characters before and
          71 after. */}
      <p className="mt-3 max-w-[46ch] text-base text-ink-600">{place.descriptionAr}</p>

      <BusinessBio place={place} />
      <BusinessContact place={place} />
      <BusinessProducts place={place} />
      <OrderPanel place={place} />
      <QueuePanel place={place} />
      <ShareHangout place={place} id="share" />
      <BusinessGallery place={place} />

      {/* Details */}
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <div className="rounded-2xl border border-line bg-white p-3 shadow-xs">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-ink-900">
            <IconSparkle className="size-5 text-sun-600" />
            أبرز ما فيه
          </h2>
          <ul role="list" className="mt-2 space-y-1.5">
            {place.highlightsAr.map((h) => (
              <li key={h} className="flex items-start gap-2 text-sm text-ink-600">
                <IconCheck className="mt-0.5 size-4 shrink-0 text-palm-500" />
                {h}
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-line bg-white p-3 shadow-xs">
          <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-ink-900">
            <IconClock className="size-5 text-sea-600" />
            أحسن وقت للزيارة
          </h2>
          <p className="mt-1.5 text-sm text-ink-600">{place.bestTimeAr}</p>

          <h2 className="mt-4 flex items-center gap-2 font-display text-base font-semibold text-ink-900">
            <IconCoins className="size-5 text-sand-600" />
            مستوى الأسعار
          </h2>
          <p className="mt-1.5 text-sm text-ink-600">{PRICE_LABEL[place.priceLevel]}</p>

          {/* Kuwait's weather decides most outings for a third of the year, so
              it belongs on the page and not only in the search index. */}
          <h2 className="mt-4 flex items-center gap-2 font-display text-base font-semibold text-ink-900">
            <IconSun className="size-5 text-sun-600" />
            الجو والموسم
          </h2>
          <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm text-ink-600">
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${SETTING_TONE[place.setting]}`}>
              {SETTING_LABEL[place.setting]}
            </span>
            {place.seasonAr}
          </p>

          {/* Only ever the positive. An absent flag means «we do not know»,
              not «no» — see `shisha` in lib/places — so there is nothing to
              render for the places without one. */}
          {place.shisha && (
            <p className="mt-1.5 flex items-center gap-2 text-sm text-ink-600">
              <span className="rounded-full bg-palm-500/12 px-2.5 py-1 text-xs font-semibold text-palm-700">
                فيه شيشة
              </span>
            </p>
          )}
        </div>
      </div>

      <PlaceMap place={place} related={relatedPlaces} />

      {related}

      <div className="mt-6 text-center">
        <Link
          href="/explore"
          className="inline-flex items-center gap-2 rounded-xl border border-line-control bg-white px-6 py-3 font-semibold text-ink-700 shadow-sm transition hover:border-sea-300 hover:text-sea-700"
        >
          <IconBack className="size-4" />
          رجوع للاستكشاف
        </Link>
      </div>
    </div>
  );
}
