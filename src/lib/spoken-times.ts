/**
 * A timetable, turned into what a person says.
 *
 * «السبت–الخميس ٩ ص – ١ م و٤:٣٠ – ٨:٣٠ م» is right on a page and wrong in an
 * ear: a voice reads «ص» and «م» as two letters and drops the dash, so the hours
 * of a museum came out as a row of numbers. This says «من السبت لين الخميس، من ٩
 * الصبح لين ١ الظهر ومن ٤ ونص العصر لين ٨ ونص بالليل».
 *
 * For the facts' `hoursAr` and `noteAr`, the cafés' `hoursAr` and the trends'
 * `whenAr`. The digits stay as they are; `forSpeech` (voice-lines) does those.
 */
const TIME = "([٠-٩]{1,2})(?::([٠-٩]{2}))?";
const PART = "(ص|م|الفجر|الصبح|الظهر|العصر|المغرب|بالليل)";
const PAST: Record<string, string> = { "٠٠": "", "١٥": " وربع", "٣٠": " ونص" };

function clock(hour: string, minutes: string | undefined, part: string | undefined): string {
  const h = Number(hour.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))));
  const said =
    part === "ص" ? (h < 6 ? "الفجر" : "الصبح")
    : part === "م" ? (h === 12 || h < 3 ? "الظهر" : h < 6 ? "العصر" : h === 6 ? "المغرب" : "بالليل")
    : part;
  const past = minutes === undefined ? "" : PAST[minutes] ?? ` و${minutes} دقيقة`;
  return `${hour}${past}${said ? ` ${said}` : ""}`;
}

/** On a page: an hour is never left at the end of a line with its «م» on the next. */
export const keepTimes = (text: string) => text.replace(/([٠-٩]) (?=[صم](?:[\s،.]|$))/g, "$1\u00a0");

export function sayTimes(text: string): string {
  return text
    // «الأحد–الأربعاء»: days, written with no space round the dash.
    .replace(/(^|\s)(و|)([^\s،:]+)–([^\s،:]+)/g, "$1$2من $3 لين $4")
    // «٦ – ١١ م»: the first hour borrows the second one's half of the day.
    .replace(new RegExp(`(^|\\s)(و|)${TIME}(?: ${PART})? – ${TIME}(?: ${PART})?(?=[\\s،.]|$)`, "g"),
      (_, gap, and, h1, m1, p1, h2, m2, p2) => `${gap}${and}من ${clock(h1, m1, p1 ?? p2)} لين ${clock(h2, m2, p2)}`)
    .replace(new RegExp(`${TIME} ${PART}(?=[\\s،.]|$)`, "g"), (_, h, m, p) => clock(h, m, p))
    // «الجمعة ١ – الأحد ٣ يناير»
    .replace(/ – /g, " لين ");
}
