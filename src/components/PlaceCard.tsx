import Link from "next/link";
import GeneratedPicture from "@/components/GeneratedPicture";
import IllustrativeTag from "@/components/IllustrativeTag";
import PlaceDrawing from "@/components/PlaceDrawing";
import { IconPinSolid, IconSend, IconStar } from "@/components/icons";
import { LANDMARK_CARDS } from "@/lib/landmark-cards.g";
import { shown } from "@/lib/landmark-gate";
import { PLACE_TINT, distanceAr, getCategory, toArabicNumber } from "@/lib/place-kit";
import { PRICE_LABEL } from "@/lib/place-words";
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
   * foot), so a small button on the card leads straight to it (3 October, on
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
  // The eight landmarks carry their picture where the drawing is (card A, the
  // owner's pick of 3 October, for five of them; all eight since 2 January): the
  // same height, so no card is taller than its neighbour, and the rest keep
  // their drawing. A picture that is still a stand-in is not shown outside a
  // preview build.
  const picture = LANDMARK_CARDS.find((c) => c.slug === place.slug);
  const pictured = picture !== undefined && shown(picture);
  const Heading = headingLevel === 2 ? "h2" : "h3";

  // A link cannot hold a link, so the card stays the one <a> it always was
  // and the share button is its SIBLING, laid over the card's end corner in a
  // wrapper that sets the frame — every suite that reads
  // `a[href^="/places/"] [data-card-band]` still finds the band inside the
  // anchor. audit:mobile reads an overlapped target as overlapped, not as
  // crowded, so the two may sit on one another.
  const card = (
    <Link
      href={`/places/${place.slug}`}
      // h-full so the card fills whatever holds it. In a grid it already did,
      // because grid items stretch; in the home page's scroll rail the <li>
      // stretches and the card inside it would not, leaving short cards
      // floating above a ragged bottom edge. With a share button the wrapper
      // is what rises under a mouse: the card rose and left the button behind.
      className={`card-defer group @container flex h-full flex-col overflow-hidden rounded-3xl border border-line bg-white shadow-xs transition duration-300 hover:border-line-strong hover:shadow-md ${shareable ? "" : "hover:-translate-y-0.5"}`}
    >
      {/* The top of the place's own page in small (the owner's pick, 1
          January): its drawing on a line that reaches both edges, the sea
          under it. 58px, the 56 it was and two the words below gave up, so a
          phone's card is as tall as it was. */}
      <div
        data-card-band={pictured ? "picture" : "icon"}
        className={`relative h-[3.625rem] shrink-0 overflow-hidden ${PLACE_TINT}`}
      >
        {pictured ? (
          <>
            {/* Cut around the landmark when it was made, in the shape this band
                has at 238px: a narrower card shows less sky beside it, and a
                wider one (two to a row on a small tablet) a little less of its
                height. The tint under it is what shows while it loads. */}
            <GeneratedPicture
              {...picture}
              sizes="(min-width: 540px) and (max-width: 767px) 364px, 240px"
              className="absolute inset-0 size-full transition duration-500 group-hover:scale-105"
            />
            <IllustrativeTag short className="end-1.5 bottom-1.5" />
          </>
        ) : (
          // 6px off the middle on the smallest phone's card (146px), where the
          // rating lay on a lamp, a star and a roof.
          <div className="absolute inset-x-0 top-0.5 mx-auto size-14 @max-[9.5rem]:start-3">
            <PlaceDrawing slug={place.slug} icon={category?.icon ?? "all"} card />
          </div>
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
            // thumbnail-scale image (this card's band, the tooltip's own
            // compact type). PlaceView's hero badge and SearchResults' row are
            // one size up (text-xs) because their own images, or the row
            // itself, are bigger — audit:type surfaced all four as one
            // ٤٫٧-shaped bucket at two sizes; this is the rule that explains
            // the two, not a slip.
            className="absolute start-1.5 top-1.5 flex items-center gap-0.5 rounded-full bg-white px-1.5 py-0.5 text-2xs font-semibold text-ink-900"
            // A label needs a role. ARIA forbids a name on a bare span, and a
            // screen reader that honours that reads only the digits.
            role="img"
            aria-label={`التقييم ${toArabicNumber(place.rating)} من ٥`}
          >
            <IconStar className="size-3 text-coral-600" />
            {toArabicNumber(place.rating)}
          </span>
        )}
      </div>

      {/* Every size from here down asks the CARD's width, not the screen's:
          beside the map on a computer it is 173 to 216px, as narrow as on a
          phone. A rule keyed on the screen cut the area's name («مدينة الك…»)
          there, on up to 35 of 46 cards (1 January 2027). */}
      <div className="flex flex-1 flex-col px-2 pb-2 pt-1.5 @[11rem]:px-2.5">
        {/* The name has its line to itself: with the price at the end of it, 7
            of 46 broke onto a second line on a phone, and 1 does now. 16px only
            from 13rem of card; an 18px one wrapped every second name onto a
            third line, two cards to a phone row. */}
        <Heading className="font-display text-sm font-bold leading-snug text-ink-900 @[13rem]:text-base">
          {place.nameAr}
        </Heading>
        <p className="mt-0.5 line-clamp-2 flex-1 text-xs text-ink-600">
          {place.taglineAr}
        </p>

        {/* Where it is, then what it costs in the word its page uses — or, on a
            place's own page, how far it is from there. Not the kind of place:
            the drawing says it, and the list filters by it. The end of the line
            is the send button's. When the words need more room the pin goes
            first, then the price (and the pin is back); the area never does. */}
        <div className={`mt-1.5 flex items-center gap-1 text-2xs text-ink-600 ${shareable ? "pe-[1.625rem]" : ""}`}>
          <IconPinSolid className={`size-3 shrink-0 text-coral-600 ${shareable ? "@min-[10rem]:@max-[11.1rem]:hidden" : awayKm !== undefined ? "@max-[10.9rem]:hidden" : ""}`} />
          <span className="truncate font-medium text-ink-700">{place.areaAr}</span>
          {awayKm !== undefined ? (
            // Hedged for the places whose pin is the right area rather than the
            // right building — «قريب جداً» instead of a metre count nobody
            // measured. See distanceAr.
            <span className="shrink-0 whitespace-nowrap font-semibold text-sand-700">
              {distanceAr(awayKm, place.coordsUnverified)}
            </span>
          ) : (
            <span className={`flex shrink-0 items-center gap-1 whitespace-nowrap ${shareable ? "@max-[9.99rem]:hidden" : "@max-[9.4rem]:hidden"}`}>
              <span aria-hidden="true" className="size-[3px] rounded-full bg-ink-400" />
              <span className="sr-only">مستوى الأسعار: </span>
              {PRICE_LABEL[place.priceLevel]}
            </span>
          )}
        </div>
      </div>
    </Link>
  );

  if (!shareable) return card;
  return (
    <div className="relative h-full transition duration-300 hover:-translate-y-0.5">
      {card}
      {/* On the card's bottom line, not on the picture (31 December, on the
          review sheet). A finger gets 40px, so the link is a 40px box with the
          bare mark in its middle, level with the words: the ring it had touched
          the card's edge. The box reaches 3px below the card, and the next one
          is 8 away. `#share` is the panel's anchor on the place page, which
          scrolls itself into view once drawn. */}
      <Link
        href={`/places/${place.slug}/#share`}
        data-share=""
        aria-label={`رسّل ${place.nameAr} للربع`}
        className="absolute -bottom-[3px] end-0 z-10 grid size-10 place-items-center rounded-full text-ink-700 transition hover:text-ink-900"
      >
        <IconSend className="size-[1.125rem]" />
      </Link>
    </div>
  );
}
