"use client";

import ShareHangout from "@/components/ShareHangout";
import { CHOICE_MAX } from "@/lib/hangout";
import type { Place } from "@/lib/places";

/**
 * «رسّلها للربع» under one of سالم's answers: the site's own panel, in a chunk
 * of its own that is fetched when the button is reached for. It stood open
 * under every answer, 200px of it, and the page carried it and the planner's
 * time rules for a visitor who had asked nothing yet.
 */
export default function SharePanel({
  place: chosen,
  places: shown,
  onChoose,
}: {
  /** The place to send: the one chosen in the answer, or its first. */
  place: Place;
  places: Place[];
  onChoose?: (slug: string) => void;
}) {
  // Nobody is asked to bring the group to a place that has closed.
  const places = shown.filter((p) => !p.closed);
  const place = chosen.closed ? places[0] : chosen;
  if (!place) return null;
  const top = places.slice(0, CHOICE_MAX);
  // The chosen place is always one of the chips, wherever in the answer it came
  // from: a pin for the seventh left the row with nothing chosen (SearchPlan).
  const choices = top.includes(place) ? top : [place, ...top.slice(0, CHOICE_MAX - 1)];
  return (
    // The button that opened it stands right above and says its heading, so the
    // heading is for a screen reader here.
    <div data-share-panel="" className="[&>section]:mt-0 [&>section>h2]:sr-only [&>section>[data-plan-line]]:mt-0">
      <ShareHangout place={place} choices={places.length > 1 ? choices : undefined} onChoose={onChoose} quiet />
    </div>
  );
}
