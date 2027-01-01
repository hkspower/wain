import Link from "next/link";
import GeneratedPicture from "@/components/GeneratedPicture";
import IllustrativeTag from "@/components/IllustrativeTag";
import PlaceIcon from "@/components/PlaceIcon";
import { IconGo, IconPinSolid, IconSend, IconStar } from "@/components/icons";
import { LANDMARK_CARDS } from "@/lib/landmark-cards.g";
import { shown } from "@/lib/landmark-gate";
import {
  PLACE_TINT,
  distanceAr,
  getCategory,
  toArabicDigits,
  toArabicNumber,
} from "@/lib/place-kit";
import type { Place } from "@/lib/places";

/**
 * `awayKm` is how far this place is from the one being looked at.
 *
 * Optional because most of the time there is nothing to be away FROM: on
 * /explore and in search results a card stands on its own. On a place page the
 * three «أماكن مشابهة» are chosen by category and then by distance — the page
 * already sorts them with distanceKm — and the number that decided the order
 * was thrown away before it reached the reader. «أبراج الكويت» and «أكوا بارك»
 * are three hundred metres apart; the card said nothing, so a visitor had no
 * way to tell a walk from a drive to the other end of the country.
 */
export default function PlaceCard({
  place,
  awayKm,
  shareable = false,
  headingLevel = 3,
}: {
  place: Place;
  awayKm?: number;
  /**
   * «رسّلها» on the card itself — the share panel is three doors away from
   * a visitor on /explore or the home page (open the place, scroll to the
   * foot), so a small button on the band leads straight to it (3 October, on
   * request). Only where there is no panel already on the page: /pick and
   * سالم's rail draw one next to the card.
   */
  shareable?: boolean;
  /**
   * The name's heading level. h3 is right under a section's h2, which is what
   * /explore and the rails are. /pick and سالم's replies draw cards straight
   * after the page's h1, or before the h2 beside them, so h3 there skips a
   * level in the outline and they pass 2.
   */
  headingLevel?: 2 | 3;
}) {
  const category = getCategory(place.category);
  // The five «معالم الكويت» places carry their picture in the band the icon
  // sat in — the owner's pick (card A, 3 October): the same 56px, so no card
  // on the site changes height, and the other 47 keep their icon. A picture
  // that is still a drawn stand-in is not shown outside a preview build.
  const picture = LANDMARK_CARDS.find((c) => c.slug === place.slug);
  const pictured = picture !== undefined && shown(picture);
  const Heading = headingLevel === 2 ? "h2" : "h3";

  // A link cannot hold a link, so the card stays the one <a> it always was
  // and the share button is its SIBLING, laid over the band's far corner in
  // a wrapper that sets the frame. The card's own markup is untouched —
  // every suite that reads `a[href^="/places/"] [data-card-band]` still finds
  // the band inside the anchor. audit:mobile reads an overlapped target as
  // overlapped, not as crowded, so the two may sit on one another.
  const card = (
    <Link
      href={`/places/${place.slug}`}
      // h-full so the card fills whatever holds it. In a grid it already did,
      // because grid items stretch; in the home page's scroll rail the <li>
      // stretches and the card inside it would not, leaving short cards
      // floating above a ragged bottom edge.
      className="card-defer group @container flex h-full flex-col overflow-hidden rounded-3xl border border-line bg-white shadow-xs transition duration-300 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-md"
    >
      {/* The tint band was h-24 with a size-14 mark floating in it — most of a
          card's height spent on one icon, repeated 52 times down /explore.
          It is a category cue, not a picture, and a cue does not need 96px to
          land. */}
      <div
        data-card-band={pictured ? "picture" : "icon"}
        className={`relative flex h-14 items-center justify-center overflow-hidden border-b border-line ${PLACE_TINT}`}
      >
        {pictured ? (
          <>
            {/* Cut around the landmark when it was made (a 3:1 strip), so
                the middle of it is the tower, whatever the card's width. The
                tint under it is what shows while it loads. */}
            <GeneratedPicture
              {...picture}
              sizes="(min-width: 1024px) 280px, (min-width: 640px) 33vw, 256px"
              className="absolute inset-0 size-full transition duration-500 group-hover:scale-105"
            />
            {/* The tag takes the start corner under a share button, which
                holds the end corner and, at a finger's 40px, would reach
                down into it. The rating chip sits above it, at the top. */}
            <IllustrativeTag className={shareable ? "start-1.5 bottom-1.5" : "end-1.5 bottom-1.5"} />
          </>
        ) : (
          <PlaceIcon
            slug={place.slug}
            colour
            className="size-9 transition duration-500 group-hover:scale-105"
          />
        )}
        {/* No chip at all when there is no rating. A placeholder — a dash, a
            greyed star — would be a worse answer than silence: it draws the
            eye to a number that does not exist. And for one that has closed,
            how it was rated is not the news. */}
        {place.closed && (
          <span className="absolute start-1.5 top-1.5 rounded-full bg-ink-900 px-2 py-0.5 text-2xs font-semibold text-white">مسكّر</span>
        )}
        {place.rating !== undefined && !place.closed && (
          <span
            // text-2xs, matching MapPin's tooltip badge — both sit on a
            // thumbnail-scale image (this card's h-14 tint band, the
            // tooltip's own compact type). PlaceView's hero badge and
            // SearchResults' row are one size up (text-xs) because their own
            // images, or the row itself, are bigger — audit:type surfaced
            // all four as one ٤٫٧-shaped bucket at two sizes; this is the
            // rule that explains the two, not a slip.
            className="absolute start-1.5 top-1.5 flex items-center gap-0.5 rounded-full bg-white px-1.5 py-0.5 text-2xs font-semibold text-ink-900"
            // A label needs a role. ARIA forbids a name on a bare span, and a
            // screen reader that honours that reads only the digits.
            role="img"
            aria-label={`التقييم ${toArabicNumber(place.rating)} من ٥`}
          >
            <IconStar className="size-3 text-sun-500" />
            {toArabicNumber(place.rating)}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-2">
        <div className="flex flex-wrap items-start justify-between gap-x-1.5">
          {/* text-sm, not text-lg. Two cards to a phone row leaves ~181px of
              card, and an 18px display face wrapped every second name onto a
              third line. From 5rem it gives the price a line of its own, which
              only large letters come to: the price was cut at the card's edge. */}
          <Heading className="min-w-0 flex-[1_1_5rem] font-display text-sm font-semibold leading-snug text-ink-900">
            {place.nameAr}
          </Heading>
          {/* role="img" for the same reason as the rating chip. Its children
              are presentational, so the currency is said in the label, which
              is the whole of what the badge means to a reader. */}
          <span
            role="img"
            className="flex shrink-0 items-center gap-1 pt-0.5 text-2xs font-semibold text-sand-700"
            aria-label={`مستوى السعر ${toArabicDigits(place.priceLevel)} من ٣، د.ك`}
          >
            <span className="flex gap-0.5" aria-hidden="true">
              {[1, 2, 3].map((i) => (
                <span
                  key={i}
                  className={`size-1 rounded-full ${
                    i <= place.priceLevel ? "bg-sand-700" : "bg-sand-300"
                  }`}
                />
              ))}
            </span>
            د.ك
          </span>
        </div>

        <p className="mt-0.5 line-clamp-2 flex-1 text-xs text-ink-500">
          {place.taglineAr}
        </p>

        {/* Room for the send button at the end of the line (below). */}
        <div className={`mt-1.5 flex items-center gap-1 text-2xs ${shareable ? "pe-10" : ""}`}>
          {/* The category name is the first thing to go when the card is narrow:
              the mark on the band is the kind of place it is, and the list
              filters by it. It asks the CARD's width, not the screen's: it came
              back at `sm`, when a card there was 270px wide, and beside the map
              one is 173 to 216 on every computer, so it broke over two lines
              and cut the area short («مدينة الك…») on up to 35 of 46 cards (1
              January 2027). 16rem is the widest pill, the longest area and the
              send button on one line. Not beside a distance: «أماكن مشابهة» are
              the page's own kind. */}
          {category && awayKm === undefined && (
            <span className="hidden shrink-0 whitespace-nowrap rounded-full bg-sand-100 px-2 py-0.5 font-semibold text-ink-700 @min-[16rem]:inline-block">
              {category.ar}
            </span>
          )}
          <span className="flex min-w-0 items-center gap-1 text-ink-500">
            <IconPinSolid className={`size-3 shrink-0 text-coral-600 ${awayKm === undefined ? "" : "max-[374px]:hidden"}`} />
            <span className="truncate">{place.areaAr}</span>
          </span>
          {/* Hedged for the places whose pin is the right area rather than the
              right building — «قريب جداً» instead of a metre count nobody
              measured. See distanceAr. */}
          {awayKm !== undefined && (
            <span className="shrink-0 whitespace-nowrap font-semibold text-sand-700">
              {distanceAr(awayKm, place.coordsUnverified)}
            </span>
          )}
          {/* On the narrowest phones a distance needs this arrow's room, and
              the pin's, or the area beside it is cut: Rubik is wider than the
              font before it, and «مدينة الكويت» lost its end on 12 cards at 360.
              Beside the send button it does at 320, on 17. */}
          <IconGo className={`ms-auto size-3.5 shrink-0 text-ink-400 transition duration-300 group-hover:-translate-x-1 group-hover:text-ink-900 ${awayKm === undefined ? "" : "max-[360px]:hidden"} ${shareable ? "@max-[10rem]:hidden" : ""}`} />
        </div>
      </div>
    </Link>
  );

  if (!shareable) return card;
  return (
    <div className="relative h-full">
      {card}
      {/* On the card's bottom line, beside the arrow, not on the picture (31
          December, on the review sheet): the picture stays clean. A finger gets
          40px, so the link is a 40px box whose visible circle is 32px and sits
          on the arrow's centre. The box reaches 3px below the card and up into
          the card's padding and the gap above the line, where no words are —
          the line ends 40px inward (`pe-10`) to clear it. `#share` is
          the panel's anchor on the place page, which scrolls itself into view
          once drawn. */}
      <Link
        href={`/places/${place.slug}/#share`}
        data-share=""
        aria-label={`رسّل ${place.nameAr} للربع`}
        className="group absolute end-2 -bottom-[3px] z-10 grid size-10 place-items-center"
      >
        <span className="grid size-8 place-items-center rounded-full border border-line-control bg-white text-ink-900 shadow-sm transition group-hover:border-ink-900 group-hover:bg-ink-900 group-hover:text-white">
          <IconSend className="size-4" />
        </span>
      </Link>
    </div>
  );
}