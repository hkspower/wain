"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import CategoryIcon from "@/components/CategoryIcon";
import { BusinessBio, BusinessBrand, BusinessContact, BusinessGallery, BusinessProducts } from "@/components/BusinessProfile";
import OrderPanel from "@/components/OrderPanel";
import QueuePanel from "@/components/QueuePanel";
import InviteBanner from "@/components/InviteBanner";
import ShareHangout from "@/components/ShareHangout";
import PlaceMap from "@/components/PlaceMap";
import {
  IconCheck,
  IconClock,
  IconPinSolid,
  IconGo,
  IconSend,
  IconStar,
  IconCalendar,
} from "@/components/icons";
import { IconBest, IconBoth, IconCoins, IconCool, IconOutdoors, IconRoute, IconShisha } from "@/components/icons-rare";
// place-kit, never places: this is a client component, and importing the
// catalogue here would ship all 52 records to every place page. See the header
// of place-kit.ts. The Place TYPE is erased at compile time, so it is free.
import { getCategory, toArabicNumber } from "@/lib/place-kit";
import type { Place } from "@/lib/places";
import { PRICE_LABEL, SETTING_LABEL } from "@/lib/place-words";
import { directionsLink } from "@/lib/directions";

/** A chip on the header's water: the facts that decide an outing, a sign and a word.
 *  The sign is there to be skipped by: four white pills of words were read one by
 *  one to find «مكيّف». It costs each chip 20px, so on a phone they stand closer:
 *  at the old spacing the signs pushed the last fact onto a line of its own. */
const CHIP =
  "flex items-center gap-1 rounded-full bg-white px-2 py-1 text-xs font-semibold text-ink-900 sm:gap-1.5 sm:px-2.5";

const SETTING_ICON = { indoor: IconCool, outdoor: IconOutdoors, mixed: IconBoth } as const;

/** One line of «when to go»: what it is at the start, the answer at the end. */
function Fact({ icon, name, children }: { icon: ReactNode; name: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start gap-x-3 py-2.5 text-sm sm:items-center">
      <dt className="flex shrink-0 items-center gap-2 font-semibold text-ink-900">
        {icon}
        {name}
      </dt>
      <dd className="min-w-0 flex-[1_1_8rem] text-end text-ink-600">{children}</dd>
    </div>
  );
}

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
 * What does NOT move here is the picture (a photograph or the place's drawing)
 * and the row of related cards. Both arrive as `art` and `related` — nodes the
 * server already rendered — because they are chosen by slug and category rather
 * than typed by an admin. Passed as props they cost nothing: React sends the
 * finished markup, not the code that made it.
 */
export default function PlaceView({
  place,
  heroKind,
  art,
  credit,
  facts,
  related,
  relatedPlaces,
}: {
  place: Place;
  /**
   * What the header holds, which decides its shape: the place's drawing stands
   * beside its name, and a picture — a photograph, or a landmark's generated
   * one — is shown whole at 3:2 (the owner's pick on the 3 October canvas:
   * nothing of the building cut away).
   */
  heroKind: "picture" | "drawing";
  /** Hero photograph or drawing, rendered on the server. */
  art: ReactNode;
  /** Photo credit, which renders nothing unless a licence needs naming. */
  credit: ReactNode;
  /** Its hours, what it costs and who to ring, or that it has closed: rendered
   *  on the server from the facts file (PlaceFacts). */
  facts: ReactNode;
  /** The «أماكن مشابهة» cards, rendered on the server from the snapshot. */
  related: ReactNode;
  /** The same places as data, for the map's pins. */
  relatedPlaces: Place[];
}) {
  const category = getCategory(place.category);
  const SettingIcon = SETTING_ICON[place.setting];
  // A long name comes down a step, or it is three lines beside the drawing.
  const long = place.nameAr.length > 18;

  const name = (
    <>
      <BusinessBrand place={place} />
      <h1
        // What names the sheet it opens in (PlaceSheet).
        id="place-name"
        className={`text-balance font-display font-bold ${
          long ? "text-2xl sm:text-4xl" : "text-4xl sm:text-5xl"
        }`}
      >
        {place.nameAr}
      </h1>
      {/* Clear of the dots under a last «ي» (الدولي). */}
      <p className="mt-1.5 text-sm text-ink-600 sm:text-base">
        <span lang="en" dir="ltr">
          {place.name}
        </span>
      </p>
      <p className="mt-2 flex items-center gap-1.5 text-sm text-ink-700">
        <IconPinSolid className="size-4 shrink-0 text-coral-600" />
        {place.areaAr}
      </p>
    </>
  );

  // The two things to do about a place, where its name is: how to get there
  // (22 December, on request: the only link was a screen and a half down) and
  // sending it to the group, whose panel is further down. Under a drawing they
  // stand on its water, which is red, so the first is white with red words and
  // the second a darker red; both still read with no water under them.
  const water = heroKind === "drawing";
  const actions = (
    <>
      <ul role="list" className="flex flex-wrap gap-1 sm:gap-1.5">
        {place.rating !== undefined && !place.closed && (
          <li className={CHIP}>
            <span role="img" aria-label={`التقييم ${toArabicNumber(place.rating)} من ٥`} className="flex items-center gap-1">
              <IconStar className="size-3.5 text-coral-600" />
              {toArabicNumber(place.rating)}
            </span>
          </li>
        )}
        {category && (
          <li className={CHIP}>
            <CategoryIcon name={category.icon} className="size-4" />
            {category.ar}
          </li>
        )}
        {!place.closed && (
          <li className={CHIP}>
            <IconCoins className="size-4" />
            <span className="sr-only">مستوى الأسعار: </span>
            {PRICE_LABEL[place.priceLevel]}
          </li>
        )}
        <li className={CHIP}>
          <SettingIcon className="size-4" />
          {SETTING_LABEL[place.setting]}
        </li>
        {/* Only ever the positive. An absent flag means «we do not know»,
            not «no» — see `shisha` in lib/places — so there is nothing to
            render for the places without one. */}
        {place.shisha && (
          <li className={CHIP}>
            <IconShisha className="size-4" />
            فيه شيشة
          </li>
        )}
      </ul>
      {/* Nobody is sent to a place that has closed, or asked to bring the group.
          They wrap, for large letters: the header cuts what runs past it. */}
      {!place.closed && (
        <div className="mt-3.5 flex flex-wrap gap-2 whitespace-nowrap sm:mt-0 sm:shrink-0">
          <a
            href={directionsLink(place)}
            target="_blank"
            rel="noopener noreferrer"
            data-top-directions=""
            className={`inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold transition sm:flex-none sm:px-6 ${
              water ? "border-coral-600 bg-white text-coral-700 hover:bg-coral-50" : "border-coral-600 bg-coral-600 text-white hover:bg-coral-700"
            }`}
          >
            <IconRoute className="size-5" aria-hidden="true" />
            الاتجاهات
          </a>
          <a
            href="#share"
            data-top-share=""
            className={`inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-semibold transition sm:flex-none sm:px-6 ${
              water ? "border-coral-800 bg-coral-800 text-white hover:bg-coral-900" : "border-line-control bg-white text-ink-900 hover:border-ink-900"
            }`}
          >
            <IconSend className="size-5" aria-hidden="true" />
            رسّلها للربع
          </a>
        </div>
      )}
    </>
  );

  return (
    <div className="mx-auto max-w-4xl gutter py-2 sm:py-3">
      {/* The breadcrumb «استكشف / <name>» stood here until 3 October, one
          line under the round back button — two ways back, stacked, the second
          repeating the heading under it. The back button falls back to
          the list for a place opened from a link, which is where the crumb
          went, and «رجوع للاستكشاف» is still at the foot of the page. */}

      {/* The header: the place's drawing or picture, its name, the facts that
          decide an outing and the two things to do about it, in one box (the
          owner's pick, 22 December). It was a band of picture with all of that
          loose under it, and on a computer a third of the row stood empty.

          --d is the drawing's size. Its ground is at 40 of its 48 units, so
          the box is pulled down by the last sixth: the ground is then the line
          between the two halves, the sky with the name over it and the sea
          with the facts under it. The sea is the drawing's own (PlaceDrawing),
          so its edge is the drawing's ground, or its wave. */}
      <header
        data-place-header=""
        className={`relative overflow-hidden rounded-3xl text-ink-900 [--d:clamp(6.5rem,34vw,8.25rem)] sm:[--d:13rem] ${
          heroKind === "picture" ? "bg-coral-50" : "bg-white"
        }`}
      >
        {heroKind === "picture" ? (
          // A picture is not written on: whole at 3:2 over the name on a phone,
          // and beside it from `sm`. There it is as tall as the words when they
          // are the taller of the two, or a strip of the box stood empty under it.
          <div className="sm:flex sm:flex-row-reverse">
            <div data-place-hero="" data-hero-kind="picture" className="relative aspect-[3/2] w-full overflow-hidden sm:w-1/2 sm:shrink-0">
              {art}
            </div>
            <div className="p-4 sm:flex sm:min-w-0 sm:flex-1 sm:flex-col sm:gap-4 sm:self-center sm:p-7">
              <div className="mb-3.5 sm:mb-0">{name}</div>
              {actions}
            </div>
          </div>
        ) : (
          <>
            {/* The edge on the sky half only: round the whole box it took 2px
                from the facts, and one place's four no longer fit a line. */}
            <div className="relative flex min-h-[calc(var(--d)*5/6+1rem)] items-end rounded-t-3xl border-x border-t border-line p-4 pe-[calc(var(--d)+1.5rem)] sm:p-7 sm:pe-[calc(var(--d)+5rem)] sm:pb-5">
              <div className="min-w-0">{name}</div>
              <div
                data-place-hero=""
                data-hero-kind="drawing"
                className="absolute end-3.5 bottom-[calc(var(--d)/-6)] size-(--d) sm:end-14"
              >
                {art}
              </div>
            </div>
            <div className="relative px-4 pb-4 pt-[calc(var(--d)/6+0.125rem)] sm:flex sm:items-center sm:justify-between sm:gap-4 sm:px-7 sm:pb-6">
              {actions}
            </div>
          </>
        )}
      </header>
      {credit}
      {place.closed && facts}

      {/* Above the description, because for an invited visitor this is why
          they opened the page at all — and below the header, so they can see
          what they have been invited to before being told when. */}
      {!place.closed && <InviteBanner place={place} />}

      {/* The cap stays in ch, not in the .measure class — that one styles a
          prose container's children, and this is the paragraph itself.

          And it stays at 46ch. Widening it to 52 while dropping the type from
          18px to 16 put this paragraph at exactly 80 characters to the line,
          the number `audit:type` calls the edge of comfortable. `ch` is the
          width of a zero, and Arabic does not average one zero per character,
          so the two numbers move apart: 46ch measured 71 characters before and
          71 after. */}
      <p className="mt-4 max-w-[46ch] text-base text-ink-600">{place.descriptionAr}</p>

      {!place.closed && facts}

      {/* When to go and what is there, before the panels: both decide the
          outing. Price, setting and shisha are chips in the header now. Not on
          a place that has closed: its highlights had their green ticks beside
          «انهدم بـ٢٠٢٠». */}
      {!place.closed && (
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <dl className="divide-y divide-line rounded-3xl border border-line bg-white px-4 py-1 shadow-xs sm:grid sm:px-5">
            <Fact icon={<IconClock className="size-5 text-ink-900" />} name="أحسن وقت">
              {place.bestTimeAr}
            </Fact>
            {/* Kuwait's weather decides most outings for a third of the year, so
                it belongs on the page and not only in the search index. */}
            <Fact icon={<IconCalendar className="size-5 text-ink-900" />} name="الموسم">
              {place.seasonAr}
            </Fact>
          </dl>
          <div className="rounded-3xl border border-line bg-white p-4 shadow-xs sm:p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-ink-900">
              <IconBest className="size-5 text-ink-900" />
              شنو فيه؟
            </h2>
            <ul role="list" className="mt-2 space-y-1.5">
              {place.highlightsAr.map((h) => (
                <li key={h} className="flex items-start gap-2 text-sm text-ink-600">
                  <IconCheck className="mt-0.5 size-4 shrink-0 text-coral-600" />
                  {h}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <BusinessBio place={place} />
      <BusinessContact place={place} />
      <BusinessProducts place={place} />
      <OrderPanel place={place} />
      <QueuePanel place={place} />
      {!place.closed && <ShareHangout place={place} id="share" />}
      <BusinessGallery place={place} />

      <PlaceMap place={place} related={relatedPlaces} />

      {related}

      {/* For a place opened from a link, with nothing behind it. In the app's
          sheet the × leads back to what found it, and this one led away from it
          (globals.css takes it off there). */}
      <div data-all-places="" className="mt-6 text-center">
        <Link
          href="/explore"
          className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-line-control bg-white px-6 font-semibold text-ink-900 transition hover:border-ink-900"
        >
          شوف كل الأماكن
          <IconGo className="size-4" />
        </Link>
      </div>
    </div>
  );
}
