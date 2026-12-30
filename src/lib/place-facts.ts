/**
 * What is true about going to a place today: its hours, what it costs, who to
 * ring, and whether it can be visited at all.
 *
 * The guide said what a place is LIKE and nothing a visitor checks before
 * leaving the house. «متى يفتح؟» had no answer, and a mall that had been shut
 * for eleven months was still being recommended (23 December 2026). The facts
 * live in data/place-facts.json with every source they stand on, and `npm run
 * place-facts` writes the lean half the site loads.
 *
 * A missing field means nobody could prove it: two sources disagreed, or only
 * one spoke. Say that («ما عندي وقته بالضبط»), never fill it in.
 *
 * Nothing here may import the catalogue; these load with the answers. A list
 * asks `place.closed` in places.ts, not this.
 */
import { PLACE_FACTS } from "./place-facts.g";

/**
 * - `open`: you can go.
 * - `partly`: you can, and some of it is shut.
 * - `outside`: you see it from the street; visitors are not let in.
 * - `booking`: only with a booking.
 * - `doubtful`: nothing proves it is taking visitors now. Ring first.
 * - `closed`: there is nothing to visit. The place carries `closed` as well.
 */
export type PlaceStatus = "open" | "partly" | "outside" | "booking" | "doubtful" | "closed";

export interface PlaceFacts {
  status: PlaceStatus;
  /** One sentence worth hearing before setting out. */
  noteAr?: string;
  /** For the eye: «كل يوم ٨ ص – ١١ م». Said aloud it goes through `sayTimes`. */
  hoursAr?: string;
  entryAr?: string;
  /** Eight digits, no +965. */
  phone?: string;
  /** A seven-digit service line («1800360»), when that is all the place has.
   *  Dialled as it is, from inside Kuwait only, and never on WhatsApp. */
  hotline?: string;
  /** Without the @. */
  instagram?: string;
  website?: string;
  /** The month it was last looked at, «2026-12». */
  checked: string;
}

/** The state in a word or two, for a chip or the start of an answer. */
export const STATUS_AR: Record<PlaceStatus, string> = {
  open: "فاتح",
  partly: "فاتح جزء منه",
  outside: "من برا بس",
  booking: "بحجز",
  doubtful: "اتصل قبل ما تروح",
  closed: "مسكّر",
};

export function placeFacts(slug: string): PlaceFacts | undefined {
  return PLACE_FACTS[slug];
}

/** A `tel:` link for a place's or a café's number. A seven-digit service line
 *  has no country code in front of it: «+965 1800360» does not ring. */
export const telUrl = (number: string) => `tel:${number.length === 8 ? "+965" : ""}${number}`;

export const instagramUrl = (handle: string) => `https://www.instagram.com/${handle}/`;
