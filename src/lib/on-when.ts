import { toArabicDigits } from "./place-kit";

/**
 * When something that is on starts, in the word its card opens with, and its
 * hour without that word said a second time. The home page's cards and the rows
 * of an answer said it in two ways: a concert tonight was «الحين» on one and
 * «اليوم» on the other (2 January 2027).
 *
 * Nothing here may import the events themselves; the home page's cards load
 * with the page.
 */
const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

interface Dated {
  from?: string;
  until?: string;
}

const split = (day: string) => {
  const [, m, d] = day.split("-").map(Number);
  return { day: toArabicDigits(d), month: MONTHS[m - 1] };
};

const tomorrow = (today: string) => new Date(Date.parse(`${today}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);

const LAST = "آخر يوم";

/** «الحين», «آخر يوم», «اليوم», «باچر», or nothing: then its date is the word. */
export function soon({ from, until }: Dated, today: string): string | null {
  if (from && from > today) return from === tomorrow(today) ? "باچر" : null;
  if (from === today) return "اليوم";
  return until === today ? LAST : "الحين";
}

/** The day and the month of its first day, for a torn-off calendar page. */
export const firstDay = ({ from }: Dated) => (from ? split(from) : null);

/** What the word and the first day beside it have not said: «الجمعة ٨ يناير، ٨:٣٠
 *  بالليل» is «الجمعة، ٨:٣٠ بالليل», «الجمعة والسبت ٢٩ و٣٠ يناير، ٣ العصر» is
 *  «الجمعة والسبت، ٣ العصر», «١٤ – ١٦ يناير» is «لين ١٦ يناير», and on the last
 *  day «لين السبت ٢ يناير، والخيام ١١ الصبح» is «الخيام ١١ الصبح». */
export function restOfWhen(whenAr: string | undefined, from: string | undefined, word?: string | null): string | undefined {
  if (!whenAr || !from) return whenAr;
  const { day, month } = split(from);
  const rest = whenAr
    .replace(new RegExp(`^(ال\\S+(?: وال\\S+)*) ${day}(?: و[٠-٩]+)* ${month}(?=،|$)`), "$1")
    .replace(new RegExp(`^(?:ال\\S+ )?${day}(?: ${month})? – `), "لين ")
    .replace(new RegExp(`^من ${day} ${month} (?=لين )`), "");
  return word === LAST ? rest.replace(/^لين [^،]+(?:، (?:و(?=ال))?)?/, "") || undefined : rest;
}
