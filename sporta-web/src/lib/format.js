// KWD money formatting via the Intl API — correct digits, grouping and
// currency placement per locale, instead of hand-built strings.
// Kuwaiti Dinar uses 3 decimal places.
const formatters = new Map()

function formatter(lang) {
  let f = formatters.get(lang)
  if (!f) {
    f = new Intl.NumberFormat(lang === 'ar' ? 'ar-KW' : 'en-KW', {
      style: 'currency',
      currency: 'KWD',
      minimumFractionDigits: 3,
      maximumFractionDigits: 3,
      // Keep Latin digits in Arabic so prices stay scannable next to the
      // Latin brand names used across the catalogue.
      numberingSystem: 'latn',
    })
    formatters.set(lang, f)
  }
  return f
}

export function formatKWD(amount, lang = 'en') {
  const n = typeof amount === 'string' ? Number.parseFloat(amount) : amount
  return formatter(lang).format(Number.isFinite(n) ? n : 0)
}

// ---------------------------------------------------------------- SERVER TIME
// WHAT THE SERVER SENDS and what a browser does with it. Every timestamp in the
// API is a MySQL string with no zone in it — "2026-12-16 08:10:11" — and the
// database runs in UTC (measured: @@time_zone SYSTEM on a UTC host; the store
// writes them with gmdate). `new Date()` reads a zone-less string as LOCAL time,
// so the admin printed the UTC wall clock as if it were the owner's own: an
// order placed at 11:10 in Kuwait read "08:10", and anything between midnight
// and 03:00 Kuwait read as the day before.
//
// SHOWN IN KUWAIT TIME, always, not in the device's zone. The shop, its
// warehouse, its couriers and its owner are all in Kuwait; an admin opened from
// a phone roaming in another country must still say when the order was placed
// for the people packing it. The storefront's own order tracking already does
// exactly this (src/pages/TrackOrder.jsx).
const KUWAIT = 'Asia/Kuwait'
const dtf = new Map()
function timeFormat(lang, opts) {
  const key = `${lang}|${JSON.stringify(opts)}`
  let f = dtf.get(key)
  if (!f) {
    // ar-KW-u-nu-latn: Arabic wording, Latin digits — the same choice as the
    // money formatter above, so a date and a price in one row are read the same
    // way round.
    f = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-KW-u-nu-latn' : 'en-GB', { timeZone: KUWAIT, ...opts })
    dtf.set(key, f)
  }
  return f
}

// A server timestamp as a Date, or null when there is none or it is unreadable.
// The 'Z' is the whole point: it says the digits the server sent are UTC.
export function parseServerTime(value) {
  if (!value) return null
  const text = String(value).trim()
  if (!text) return null
  // An ISO string that already carries a zone (or a 'Z') is left alone.
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)
  const d = new Date(hasZone ? text.replace(' ', 'T') : `${text.replace(' ', 'T')}Z`)
  return Number.isNaN(d.getTime()) ? null : d
}

// "16 Dec 2026, 11:10" — the date and the time of day, in Kuwait.
export function formatServerDateTime(value, lang = 'en', dash = '—') {
  const d = parseServerTime(value)
  if (!d) return dash
  try { return timeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(d) } catch { return dash }
}

// "16 Dec 2026" — the Kuwait calendar day, which is not always the UTC one.
export function formatServerDate(value, lang = 'en', dash = '—') {
  const d = parseServerTime(value)
  if (!d) return dash
  try { return timeFormat(lang, { dateStyle: 'medium' }).format(d) } catch { return dash }
}

// "11:10:42" in Kuwait, for a "last updated" line.
export function formatServerClock(value, lang = 'en', dash = '—') {
  const d = value instanceof Date ? value : parseServerTime(value)
  if (!d || Number.isNaN(d.getTime())) return dash
  try { return timeFormat(lang, { timeStyle: 'medium' }).format(d) } catch { return dash }
}

// "2026-12-16" — the calendar date in Kuwait, for a file name or a date box.
// An export made at 01:00 on the 16th must be named for the 16th, not for the
// UTC day before it.
export function kuwaitDay(d = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: KUWAIT, year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(d)
  const part = (type) => parts.find((p) => p.type === type)?.value
  return `${part('year')}-${part('month')}-${part('day')}`
}

// Kuwait is UTC+3 all year (no daylight saving since 1990), which is why these
// two can be a fixed offset rather than a zone lookup. They convert between what
// an owner types into a `datetime-local` box ("2026-12-31T23:59", meant as
// Kuwait time) and the UTC the server stores and compares.
const KW_OFFSET_MIN = 180
export function kuwaitInputToUtc(local) {
  if (!local) return ''
  const d = new Date(`${String(local).replace(' ', 'T')}Z`)   // read the digits as if UTC…
  if (Number.isNaN(d.getTime())) return ''
  d.setUTCMinutes(d.getUTCMinutes() - KW_OFFSET_MIN)          // …then take Kuwait's offset off
  return d.toISOString().slice(0, 16).replace('T', ' ')       // "YYYY-MM-DD HH:MM", what the API takes
}
export function utcToKuwaitInput(value) {
  const d = parseServerTime(value)
  if (!d) return ''
  const shifted = new Date(d.getTime() + KW_OFFSET_MIN * 60000)
  return shifted.toISOString().slice(0, 16)                   // "YYYY-MM-DDTHH:MM", what the box shows
}

// "2026-12-16 11:10" — the Kuwait wall clock in a form a spreadsheet reads as a
// date and time. The courier sheet used to carry the server's raw UTC, so it said
// an order was placed three hours before it was, and one placed just after
// midnight in Kuwait was dated the day before — on the sheet someone packs from.
// An empty or unreadable value stays empty rather than becoming a wrong date.
export function kuwaitSheetTime(value) {
  const d = parseServerTime(value)
  if (!d) return ''
  const shifted = new Date(d.getTime() + KW_OFFSET_MIN * 60000)
  return shifted.toISOString().slice(0, 16).replace('T', ' ')
}
