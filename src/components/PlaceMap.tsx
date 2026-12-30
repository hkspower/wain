import PlaceMapFrame from "@/components/PlaceMapFrame";
import VoiceControls, { SpeakButton } from "@/components/VoiceControls";
import { IconMap, IconOpen } from "@/components/icons";
import { IconRoute } from "@/components/icons-rare";
import type { Place } from "@/lib/places";
import { osmLink } from "@/lib/map-frame";
import { directionsLink, whereInEnglish } from "@/lib/directions";
import { placeSuggestParts } from "@/lib/voice-lines";

/**
 * Interactive map for a place: an OpenStreetMap embed with a marker (no API
 * key, so it works on static hosting), plus a Google Maps link that searches
 * by name — landing on the live listing with hours and reviews rather than an
 * anonymous dropped pin — and a directions link that navigates to the exact
 * coordinates.
 */
export default function PlaceMap({
  place,
  related = [],
}: {
  place: Place;
  related?: Place[];
}) {
  const suggestParts = placeSuggestParts(place);
  // The shared builder, not a second copy of the same template. This file had
  // its own `const osmLink` spelling out the identical URL — and shadowing the
  // exported name while doing it — so a fix to one would have silently left
  // the other behind. Zoom 16 rather than the default 15: this map is one
  // building, where the search map is a whole result set.
  const osm = osmLink(place, 16);
  const gmapsPoi = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(whereInEnglish(place))}`;

  return (
    // An anchor: an invitation's «شوفه على الخريطة» lands here.
    <section id="map" className="mt-5 scroll-mt-4">
      <h2 className="mb-3 flex items-center gap-2 font-display text-xl font-bold text-ink-900">
        <IconMap className="size-5 text-ink-900" />
        وينه بالضبط؟
      </h2>
      <div className="overflow-hidden rounded-3xl border border-line bg-white shadow-xs">
        <PlaceMapFrame place={place} related={related} />
        <div className="flex flex-wrap items-center gap-2 border-t border-line p-4">
          <a
            href={gmapsPoi}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-ink-900 px-4 text-sm font-semibold text-white transition hover:bg-ink-700"
          >
            <IconOpen className="size-4" />
            افتحه بقوقل ماب
          </a>
          {/* Nobody is sent to a place that has closed (PlaceView). */}
          {!place.closed && (
            <a
              href={directionsLink(place)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line-control bg-white px-4 text-sm font-semibold text-ink-900 transition hover:border-ink-900"
            >
              <IconRoute className="size-4" />
              الاتجاهات
            </a>
          )}
          <a
            href={osm}
            target="_blank"
            rel="noopener noreferrer"
            // Its 40px tap height is for the finger, not for the eye: on a
            // phone it has a row to itself, and stood in a hole in the card.
            className="ms-auto inline-flex min-h-tap items-center text-xs text-ink-500 underline-offset-2 hover:underline max-sm:-my-2"
          >
            بيانات الخريطة © OpenStreetMap
          </a>
        </div>

        {/* Say it where it is acted on. The pin marks the area, not the door,
            and someone reading this page is about to drive to it. */}
        {place.coordsUnverified && !place.closed && (
          <p className="border-t border-line px-4 py-3 text-xs text-ink-500">
            الدبوس على المنطقة تقريباً، مو على الباب. زر «الاتجاهات» يوديك للمكان
            نفسه بالاسم.
          </p>
        )}
      </div>

      {/* صوت وين — spoken suggestion for this spot and what's around it.
          Under the card, not in it: it was a third band inside «وينه بالضبط؟»,
          so the card that answers «where» also held the controls for the
          voice, and on a desktop read as one map with three footers. */}
      {/* One height for the two: the switch is 24px under a mouse. */}
      {!place.closed && (
        <div className="mt-3 flex flex-wrap items-center gap-3 [&_button]:min-h-10" data-place-voice="">
          <SpeakButton parts={suggestParts} label="اسمع عنه" />
          <VoiceControls />
        </div>
      )}
    </section>
  );
}
