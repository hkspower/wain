import type { Place } from "@/lib/places";

/** «Kuwait Towers, Sharq, Kuwait» — how a place is named to a maps app. */
export const whereInEnglish = (place: Place) => `${place.name}, ${place.area}, Kuwait`;

/**
 * Directions go to the COORDINATE — except where the catalogue says the
 * coordinate is only the right area.
 *
 * Places flagged `coordsUnverified` — `npm run audit:places` lists them; the
 * count is not written here because it went from eight to sixteen with this
 * sentence still saying eight — and the flag was doing nothing anywhere in
 * the app: their pin was drawn with the same confidence as the checked ones
 * and this link routed a driver to a point that is, by our own admission,
 * not the building. Google resolves a name-and-area destination against its
 * own listing, which for exactly these places is better information than
 * ours. Where the pair is verified it stays the destination — a coordinate
 * beats a name lookup every time it is true.
 *
 * Its own module since 22 December, when the link got a second place on the
 * page: the top of it, under the name, as well as the map's footer.
 */
export function directionsLink(place: Place): string {
  const to = place.coordsUnverified
    ? encodeURIComponent(whereInEnglish(place))
    : `${place.lat},${place.lng}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${to}`;
}
