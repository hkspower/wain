import { useEffect, useMemo, useRef, useState } from 'react'
import { phpDiscountCheck, phpShipping } from './backend'
import { discountPercent } from './discount'
import { useCart } from './cart'
import { loadProducts } from './products'

// WHAT THE BAG COSTS, AS THE SERVER SAYS IT (PROMOTIONS 1223).
//
// The bag used to show one number of its own, the sum of the prices it had stored, under a sentence saying that delivery
// and any discount would be worked out at checkout. So a shopper met the delivery fee, an automatic discount and the
// free-delivery threshold for the first time on the last page. This asks the same question the checkout asks
// (api.php?r=discount with an empty code: a pricing question, never counted as a code attempt) and the public shipping
// route, and hands back what the server answered:
//   - the subtotal, every automatic discount by name, the delivery fee and the total, exactly as the checkout will show;
//   - how far the goods are from free delivery. The server's own rule: the goods AFTER every discount reach the
//     owner's amount (store_shipping_fee_for), so the gap is measured against that figure and nothing else.
//
// THE THREE STATES OF AN ANSWER, the same everywhere a total is drawn (the bag, the drawer, both checkouts):
//   undefined  the question is on its way (or has not been asked): the page shows a place holder, never a figure
//   null       the server was asked and could not answer (offline, a line it refuses): the page says so
//   an object  the server's answer FOR THE BAG THAT IS ON THE SCREEN
// Nothing is added up here that the server did not say.
export const bagLines = (items) => items.map((i) => ({
  slug: i.slug, qty: i.qty,
  ...(i.size ? { size: i.size } : {}),
  ...(i.fit ? { fit: i.fit } : {}),
}))

// An answer is believed only when it has the shape of one: four finite sums that agree with each other in whole fils,
// and a list of discounts. Anything else (an error page that answered 200, a proxy's HTML turned into JSON by a helper)
// is "no answer", and the page says it could not be worked out rather than print "KWD NaN" or a total that is not one.
export function soundQuote(q) {
  if (!q || typeof q !== 'object') return false
  const sums = [q.subtotal, q.discount ?? 0, q.delivery, q.total]
  if (!sums.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0)) return false
  if (q.applied !== undefined && !Array.isArray(q.applied)) return false
  if ((q.applied ?? []).some((a) => !a || typeof a !== 'object' || !Number.isFinite(a.amount))) return false
  const fils = (n) => Math.round(n * 1000)
  if (q.total_fils !== undefined && q.total_fils !== fils(q.total)) return false
  return fils(q.subtotal) - fils(q.discount ?? 0) + fils(q.delivery) === fils(q.total)
}

// The total of a sound answer in whole fils: the figure the order route is told the shopper saw (expected_total_fils).
export const totalFils = (q) => (Number.isInteger(q.total_fils) ? q.total_fils : Math.round(q.total * 1000))

// The owner's free-delivery amount, remembered between visits (it is a shop setting, not a secret, and it changes rarely).
// WHAT IS REMEMBERED ONLY KEEPS THE LINE'S ROOM. The figure that is printed is always the one the shop gave on THIS page
// load: an amount the owner has changed since the last visit must never be read out from a browser's memory.
const SHIP_KEY = 'sporta_free_over'
// What this browser remembers: an amount, 0 (the shop said it has none), or undefined (it was never told).
function recallFreeOver() {
  try {
    const raw = localStorage.getItem(SHIP_KEY)
    if (raw === null) return undefined
    const n = Number(raw)
    return Number.isInteger(n) && n > 0 ? n : 0
  } catch { return undefined }
}
// This page load's answer, once the shop has given it (the request itself is shared, see phpShipping).
let freeOverNow = null

// { fils, known }: the owner's amount in fils (0 = none) and whether the shop has said it on this page load. Until it
// has, `fils` is what the last page remembered (undefined on a first visit): enough to keep the line's room, never printed.
export function useFreeOver({ enabled = true } = {}) {
  const [over, setOver] = useState(() => (freeOverNow === null ? { fils: recallFreeOver(), known: false } : { fils: freeOverNow, known: true }))
  useEffect(() => {
    if (!enabled) return undefined
    let alive = true
    phpShipping().then((s) => {
      const answered = !!s && typeof s === 'object'
      // No answer: the amount is not known on this page load, so nothing is drawn and no room is kept (what is
      // remembered stays, for the next page load to keep the room with).
      const n = answered && Number.isInteger(s.free_over_fils) && s.free_over_fils > 0 ? s.free_over_fils : 0
      freeOverNow = n
      if (answered) {
        try { localStorage.setItem(SHIP_KEY, String(n)) } catch { /* private mode: the room is not kept next time */ }
      }
      if (alive) setOver((was) => (was.known && was.fils === n ? was : { fils: n, known: true }))
    })
    return () => { alive = false }
  }, [enabled])
  return over
}

// THE BAG'S QUOTE. `quote` is the server's answer for the bag that is on the screen, or null; `waiting` says the question
// is still on its way.
//
// AN ANSWER COUNTS ONLY FOR THE BAG IT WAS ASKED ABOUT. The answer is kept together with its question (the bag as text),
// and it is handed out only while that is still the bag on the screen. So the moment a "+" is tapped the old total is
// gone from the page, in the same paint as the new quantity: it used to stay, under the word "Total", until the next
// answer landed (and for as long as a slow connection took). An older answer cannot come back either: each question
// has its own `alive`, switched off when the next one is asked, so an answer that arrives late, or after a newer one, is
// dropped.
export function useBagQuote(items, { enabled = true } = {}) {
  const [answer, setAnswer] = useState(null)   // { ask, quote }
  const over = useFreeOver({ enabled })
  // The question as text: the effect below runs when the BAG changes, not on every render of the page that holds it.
  const ask = useMemo(() => JSON.stringify(bagLines(items)), [items])
  const first = useRef(true)

  useEffect(() => {
    // Closed or empty: what was answered is forgotten, so opening the drawer again asks afresh and never shows a total
    // from the last time it was open.
    if (!enabled || !items.length) { first.current = true; setAnswer(null); return undefined }
    let alive = true
    // A short wait, so three taps on "+" are one question. The first question of a page is not held back.
    const timer = setTimeout(() => {
      phpDiscountCheck({ items: JSON.parse(ask), code: '' })
        .then((q) => { if (alive) setAnswer({ ask, quote: soundQuote(q) ? q : null }) })
        .catch(() => { if (alive) setAnswer({ ask, quote: null }) })
    }, first.current ? 0 : 180)
    first.current = false
    return () => { alive = false; clearTimeout(timer) }
    // `items` is read through `ask`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, enabled])

  const quote = enabled && items.length && answer && answer.ask === ask ? answer.quote : undefined
  return useMemo(() => ({ quote: quote ?? null, waiting: quote === undefined, free: freeDelivery(quote, over) }), [quote, over])
}

// The free-delivery sums, in whole fils (a float one fils short would say "add KWD 0.000 more").
// `quote` is one of the three states above; `over` is what useFreeOver gave. What comes back:
//   null                 nothing to draw: the owner has set no amount, or the figures do not agree with each other
//   { pending: true }    keep the line's room: the amount or the bag's price is still on its way
//   { over, left, reached, part }   what to say. `left` is null when the server could not price the bag: then only the
//                        owner's amount is said ("Free delivery from KWD 20.000"), and the gap is never guessed from
//                        prices added up in the browser.
export function freeDelivery(quote, over) {
  // The shop has not said its amount on this page load. The line's room is kept, unless the last visit learned that
  // there is none. On a first visit nothing is remembered and the room is kept too: this shop offers free delivery,
  // and without the room its line pushed the total and the button down when the answer landed.
  if (!over?.known) return over?.fils === 0 ? null : { pending: true }
  const overFils = over.fils
  if (!(overFils > 0)) return null
  if (quote === undefined) return { pending: true }
  const amount = overFils / 1000
  if (!quote) return { over: amount, left: null, reached: false, part: 0 }
  const goodsFils = Math.round((Number(quote.subtotal) - Number(quote.discount || 0)) * 1000)
  if (!Number.isFinite(goodsFils)) return null
  const leftFils = Math.max(0, overFils - goodsFils)
  // WHAT TO ADD is more than what is missing when a discount is on: ten percent comes off the added goods too, so a bag
  // told "add 2.000" was still 0.200 short after adding it. The gap is divided by the share of the goods that is paid.
  const sharePaid = goodsFils / Math.round(Number(quote.subtotal) * 1000)
  const addFils = sharePaid > 0 && sharePaid < 1 ? Math.ceil(leftFils / sharePaid) : leftFils
  // "Reached" is the SERVER's word (delivery_free in its answer), not this sum: if the two ever disagree (the owner is
  // changing the amount as the page loads) nothing is claimed at all.
  const reached = quote.delivery_free === true
  if (reached !== (leftFils === 0)) return null
  return {
    over: amount,
    left: addFils / 1000,
    reached,
    // How full the bar is. Never shown empty once the bag is priced (an empty bar reads as broken) and never full early.
    part: reached ? 1 : Math.min(0.97, Math.max(0.04, goodsFils / overFils)),
  }
}

// What the lines of the bag add up to at the prices the bag holds, in whole fils.
export const linesFils = (items) => items.reduce((n, i) => n + Math.round(Number(i.price) * 1000) * i.qty, 0)

// THE BAG'S PRICES FOLLOW THE SHOP. Loads the live product list (once the caller needs it: the drawer asks only when it is
// opened) and hands the prices to the bag (cart.reprice). Returns that list, for the sale shown on each line, or null
// until it has answered ([] when the shop gave no list: then no sale is claimed on any line). Only rows the API sent
// count: the bundled list has no sale and may carry an older price.
//
// `quote` is the server's answer for this bag, when the caller has one. The server prices a bag from the shop as it is
// at that moment, so when its subtotal is not what the lines on the screen add up to, the list this page loaded is no
// longer the shop's (a sale began or ended while the page was open): the list is asked for again, and the lines follow it.
export function useLivePrices({ enabled = true, quote = null, items = null } = {}) {
  const { reprice } = useCart()
  const [live, setLive] = useState(null)
  const off = !!(quote && items && live && Math.round(Number(quote.subtotal) * 1000) !== linesFils(items))
  // One more look for each answer that disagrees. It cannot loop: a look that changes no price changes no line, so no
  // new question is asked and no new answer comes to disagree. (A list asked for within two seconds of the last one is
  // the same list, public/boot.js: then the next answer that disagrees asks again.)
  const [round, setRound] = useState(0)
  useEffect(() => { if (off) setRound((r) => r + 1) }, [off, quote])
  useEffect(() => {
    if (!enabled) return undefined
    let alive = true
    loadProducts().then((all) => {
      if (!alive) return
      const rows = (all || []).filter((p) => p.list_price !== undefined)
      if (rows.length) reprice(new Map(rows.map((p) => [p.slug, p.price])))
      setLive(rows)
    }).catch(() => { if (alive) setLive((was) => was ?? []) })
    return () => { alive = false }
    // reprice is a new function on every render of the provider; the list is loaded once per mount, and again when
    // the server's subtotal says it is out of date.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, round])
  return live
}

// What the shopper saves on a bag: the cut on every line that is on sale (list price against the price charged, from
// the live catalogue) plus whatever discounts the server applied. Display only; it changes no total.
//
// IT IS SAID ONLY WITH THE SERVER'S ANSWER IN HAND, and with the shop's list: until both are here it is `undefined`
// ("not known yet": a row that was drawn keeps its place and waits). With both, the cut on the sale lines is counted
// only when the prices this page holds are the prices the server charged: its subtotal must be exactly what the lines
// add up to. If a sale ended while the page was open, the server's subtotal is the higher one, and a "You save" worked
// out from the old list would promise a saving the order does not have.
export function bagSavings(items, catalogue, quote) {
  if (!quote || !catalogue) return undefined
  let fils = 0
  if (Math.round(Number(quote.subtotal) * 1000) === linesFils(items)) {
    const bySlug = new Map((catalogue || []).map((p) => [p.slug, p]))
    for (const i of items) {
      const p = bySlug.get(i.slug)
      if (p?.on_sale && discountPercent(p.list_price, p.price) !== null
        && Math.round(Number(p.price) * 1000) === Math.round(Number(i.price) * 1000)) {
        fils += Math.round((Number(p.list_price) - Number(p.price)) * 1000) * i.qty
      }
    }
  }
  if (Number(quote.discount) > 0) fils += Math.round(Number(quote.discount) * 1000)
  return fils / 1000
}

// The live sale of one bag line: the list price to strike and the price charged, or null when the line is not on sale
// (or the catalogue has not answered, or the line is priced differently from the live product: then nothing is claimed).
export function lineSale(line, catalogue) {
  const p = (catalogue || []).find((x) => x.slug === line.slug)
  if (!p?.on_sale || discountPercent(p.list_price, p.price) === null) return null
  if (Math.round(Number(p.price) * 1000) !== Math.round(Number(line.price) * 1000)) return null
  return { list: Number(p.list_price), price: Number(p.price) }
}

// THE ROWS KEEP THEIR PLACES WHILE AN ANSWER IS ON ITS WAY. A summary's rows come and go with the answer (a discount,
// "You save", the free-delivery line), and between a tap on "+" and the new answer there is none. Without this the rows
// closed up and opened again a quarter of a second later, and the checkout button moved under the thumb.
// What is kept is the SHAPE of the last answer that was drawn: how many discount rows it had, whether "You save" had a
// row, whether the bag was short of free delivery. Never a word and never a figure: a kept row is a place holder from
// end to end until the new answer fills it (a discount's name, "Over 40 KWD: 5 KWD off", is a claim about the last bag
// as much as its amount is).
//
// The shape of the last bag that was priced is also remembered (beside the bag itself, in this browser), so the same bag
// opened again (the bag page, then the checkout; a reload; the way back from a product; tomorrow) is drawn with its rows
// already in place and nothing moves when the answer lands. A bag that has not been priced before has no shape yet: its
// rows arrive with the answer.
const ROWS_KEY = 'sporta_sum_rows'
const MOST_ROWS = 6
const cleanRows = (r) => {
  if (!r || typeof r !== 'object') return null
  const n = Number(r.applied)
  return { applied: Number.isInteger(n) && n > 0 ? Math.min(n, MOST_ROWS) : 0, saved: r.saved === true, short: r.short === true }
}
function recallRows(ask) {
  try {
    const m = JSON.parse(localStorage.getItem(ROWS_KEY))
    return m && m.ask === ask ? cleanRows(m.rows) : null
  } catch { return null }
}
export function useHeldRows(items, quote, saved, free) {
  const ask = useMemo(() => JSON.stringify(bagLines(items)), [items])
  const held = useRef(undefined)
  if (held.current === undefined) held.current = recallRows(ask)
  // The saving is known a moment after the answer (it needs the shop's list too): until then the row's last state stands.
  if (quote) {
    held.current = {
      applied: Math.min((quote.applied ?? []).length, MOST_ROWS),
      saved: saved === undefined ? !!held.current?.saved : saved > 0,
      // Was the bag short of free delivery? (The checkout draws the line only then.)
      short: !free ? false : free.pending ? !!held.current?.short : !free.reached,
    }
  }
  const shape = held.current
  useEffect(() => {
    if (!quote || !shape) return
    try { localStorage.setItem(ROWS_KEY, JSON.stringify({ ask, rows: shape })) } catch { /* private mode: not remembered */ }
    // `shape` is rebuilt on every render; what it says is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, quote, shape?.applied, shape?.saved, shape?.short])
  return shape
}
