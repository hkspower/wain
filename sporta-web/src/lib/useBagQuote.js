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
// Nothing is added up here that the server did not say. While it has not answered, or cannot (offline, a line that
// needs a size), `quote` is null and the caller shows what it showed before.
const lines = (items) => items.map((i) => ({
  slug: i.slug, qty: i.qty,
  ...(i.size ? { size: i.size } : {}),
  ...(i.fit ? { fit: i.fit } : {}),
}))

// The owner's free-delivery amount, remembered between pages (it is a shop setting, not a secret, and it changes rarely):
// the bag can then keep the line's room from its first paint instead of making room when the answer lands.
const SHIP_KEY = 'sporta_free_over'
function recallFreeOver() {
  try {
    const n = Number(sessionStorage.getItem(SHIP_KEY))
    return Number.isInteger(n) && n > 0 ? n : 0
  } catch { return 0 }
}

// The owner's free-delivery amount in fils (0 = none). From what was remembered at once, then from the shop.
export function useFreeOver({ enabled = true } = {}) {
  const [freeOver, setFreeOver] = useState(recallFreeOver)
  useEffect(() => {
    if (!enabled) return undefined
    let alive = true
    phpShipping().then((s) => {
      if (!alive || !s || typeof s !== 'object') return
      const n = Number.isInteger(s.free_over_fils) && s.free_over_fils > 0 ? s.free_over_fils : 0
      setFreeOver(n)
      try { sessionStorage.setItem(SHIP_KEY, String(n)) } catch { /* private mode: asked again on the next page */ }
    })
    return () => { alive = false }
  }, [enabled])
  return freeOver
}

export function useBagQuote(items, { enabled = true } = {}) {
  // undefined = not asked or still waiting, null = asked and no answer, an object = the server's answer.
  const [quote, setQuote] = useState(undefined)
  const freeOver = useFreeOver({ enabled })
  // The question as text: the effect below runs when the BAG changes, not on every render of the page that holds it.
  const ask = useMemo(() => JSON.stringify(lines(items)), [items])
  const latest = useRef('')

  useEffect(() => {
    if (!enabled || !items.length) { setQuote(undefined); return undefined }
    let alive = true
    latest.current = ask
    // A short wait, so three taps on "+" are one question.
    const timer = setTimeout(() => {
      phpDiscountCheck({ items: JSON.parse(ask), code: '' })
        .then((q) => { if (alive && latest.current === ask) setQuote(q && Number.isFinite(q.total) ? q : null) })
        .catch(() => { if (alive && latest.current === ask) setQuote(null) })
    }, 180)
    return () => { alive = false; clearTimeout(timer) }
    // `items` is read through `ask`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, enabled])

  return useMemo(() => ({ quote: quote ?? null, waiting: quote === undefined, free: freeDelivery(quote ?? null, freeOver) }), [quote, freeOver])
}

// The free-delivery sums, in whole fils (a float one fils short would say "add KWD 0.000 more"). `overFils` is the owner's
// amount (0 = none: nothing is drawn). Before the server has priced the bag only the amount itself is known, and the line
// says just that ("Free delivery from KWD 20.000"): the gap is never guessed from prices added up in the browser.
export function freeDelivery(quote, overFils) {
  if (!(overFils > 0)) return null
  const over = overFils / 1000
  if (!quote) return { over, left: null, reached: false, part: 0 }
  const goodsFils = Math.round((Number(quote.subtotal) - Number(quote.discount || 0)) * 1000)
  if (!Number.isFinite(goodsFils)) return { over, left: null, reached: false, part: 0 }
  const leftFils = Math.max(0, overFils - goodsFils)
  // "Reached" is the SERVER's word (delivery_free in its answer), not this sum: if the two ever disagree (the owner is
  // changing the amount as the page loads) nothing is claimed at all.
  const reached = quote.delivery_free === true || (quote.delivery_free === undefined && leftFils === 0 && Number(quote.delivery) === 0)
  if (reached !== (leftFils === 0)) return null
  return {
    over,
    left: leftFils / 1000,
    reached,
    // How full the bar is. Never shown empty once the bag is priced (an empty bar reads as broken) and never full early.
    part: reached ? 1 : Math.min(0.97, Math.max(0.04, goodsFils / overFils)),
  }
}

// THE BAG'S PRICES FOLLOW THE SHOP. Loads the live product list (once the caller needs it: the drawer asks only when it is
// opened) and hands the prices to the bag (cart.reprice). Returns that list, for the sale shown on each line, or null
// until it has answered. Only rows the API sent count: the bundled list has no sale and may carry an older price.
export function useLivePrices({ enabled = true } = {}) {
  const { reprice } = useCart()
  const [live, setLive] = useState(null)
  useEffect(() => {
    if (!enabled) return undefined
    let alive = true
    loadProducts().then((all) => {
      if (!alive) return
      const rows = (all || []).filter((p) => p.list_price !== undefined)
      if (!rows.length) return
      reprice(new Map(rows.map((p) => [p.slug, p.price])))
      setLive(rows)
    }).catch(() => {})
    return () => { alive = false }
    // reprice is a new function on every render of the provider; the list is loaded once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled])
  return live
}

// What the shopper saves on a bag: the cut on every line that is on sale (list price against the price charged, from
// the live catalogue) plus whatever discounts the server applied. Display only; it changes no total.
export function bagSavings(items, catalogue, quote) {
  let fils = 0
  const bySlug = new Map((catalogue || []).map((p) => [p.slug, p]))
  for (const i of items) {
    const p = bySlug.get(i.slug)
    if (p?.on_sale && discountPercent(p.list_price, p.price) !== null) {
      fils += Math.round((Number(p.list_price) - Number(p.price)) * 1000) * i.qty
    }
  }
  if (quote && Number(quote.discount) > 0) fils += Math.round(Number(quote.discount) * 1000)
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
