/**
 * The cafés people name to each other («and cafe», 23 December 2026).
 *
 * The guide holds places worth a page of their own, and hardly any of them is a
 * café by name; asked for «قهوة مختصة بالسالمية» it answered with a street.
 * These are cafés each proved open in 2026 by a dated source and a second one
 * that agrees, as a list the answers can name from. They have no page, no
 * rating, no picture and no pin: `cafeMapsUrl` asks Google Maps for the name.
 *
 * The records are data/cafes.json, with their sources; `npm run place-facts`
 * writes cafes.g.ts from it. Hours are here only where two sources agree.
 *
 * Nothing here may import the catalogue.
 */
import { CAFES } from "./cafes.g";

export { CAFES };

export type CafeTag =
  | "specialty" | "roastery" | "matcha" | "quiet" | "work" | "family" | "sea" | "outdoor" | "late" | "early"
  | "drive-thru" | "dessert" | "breakfast" | "traditional";

export interface Cafe {
  id: string;
  /** As the café writes it, in its own letters. */
  name: string;
  /** Only where the café, or somebody in Kuwait, writes it so. */
  nameAr?: string;
  areaAr: string;
  /** Where in the area: the tower, the mall, the street. */
  atAr?: string;
  knownForAr: string;
  tags: readonly CafeTag[];
  hoursAr?: string;
  /** Without the @. */
  instagram?: string;
  /** Eight digits, no +965. */
  phone?: string;
  lat?: number;
  lng?: number;
  /** The month it was last looked at, «2026-12». */
  checked: string;
}

/** What a tag is called when a person says it. */
export const CAFE_TAG_AR: Record<CafeTag, string> = {
  specialty: "قهوة مختصة",
  roastery: "محمصة",
  matcha: "ماتشا",
  quiet: "هادي",
  work: "ينفع للشغل",
  family: "حق العيال",
  sea: "على البحر",
  outdoor: "قعدات برا",
  late: "لآخر الليل",
  early: "من الصبح بدري",
  "drive-thru": "درايف ثرو",
  dessert: "حلو",
  breakfast: "ريوق",
  traditional: "قهوة شعبية",
};

/** One spelling for an area however it is typed: «ابو حليفه», «الجهرا». */
const fold = (area: string) =>
  area.replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[\u064B-\u0652\u0621]/g, "").replace(/(^|\s)ال/g, "$1").trim();

/** Names people use for more than one of the areas above: «بالديرة» is the
 *  whole of the old city, and the roasteries of «الشويخ» are in its industrial
 *  half. */
const WITHIN: Record<string, string[]> = Object.fromEntries(
  Object.entries({
    "مدينة الكويت": ["شرق", "المرقاب", "المباركية", "بنيد القار"],
    "الديرة": ["مدينة الكويت", "شرق", "المرقاب", "المباركية", "بنيد القار"],
    "الشويخ": ["الشويخ الصناعية"],
    "الشعب": ["الشعب البحري"],
  }).map(([area, parts]) => [fold(area), parts.map(fold)])
);

/** The cafés of an area: the ones in it first, then the ones in its parts. */
export function cafesIn(areaAr: string): Cafe[] {
  const area = fold(areaAr);
  const parts = WITHIN[area] ?? [];
  return [area, ...parts].flatMap((a) => CAFES.filter((c) => fold(c.areaAr) === a));
}

export function cafesFor(tag: CafeTag): Cafe[] {
  return CAFES.filter((c) => c.tags.includes(tag));
}

/**
 * Google Maps, looking for the café by name.
 *
 * By name because no pin was checked: one listing's coordinate is where one
 * person dropped it. «cafe» goes in when the name does not say what it is:
 * «clay», «Jazz» and «SAND» are ordinary words to a search.
 */
export function cafeMapsUrl(cafe: Cafe): string {
  const kind = /caf[eé]|coffee|roast|bakery|brunch|matcha/i.test(cafe.name) ? "" : " cafe";
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${cafe.name}${kind} ${cafe.areaAr} Kuwait`)}`;
}
