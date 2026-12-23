// THE RULES OF THE ORDER PAGES (ORDER PAGES 1223): the confirmation (/payment/result), the tracker (/track) and the
// invoice (/invoice/<order>) read them here, and so does their suite, in plain Node (scripts/order-pages-1223-test.mjs).
// Nothing in this file draws anything and nothing here asks the network: it turns what the server said into what a
// page may say.
//
// THE SERVER DECIDES. An address can say anything (?status=success is one line of typing); the order's row is the
// truth. Every rule below starts from the row and uses the address only where the row cannot know: WHY a payment
// that was not taken was not taken (declined or cancelled), and what to say when there is no row to ask about.

import { toAsciiDigits } from './kuwait.js'

// ------------------------------------------------------------------ the order number
// A new order's number is letters and digits, at most 30 (the order route's own rule). What a shopper pastes is not
// always that: the confirmation printed the number inside two invisible direction marks (U+2066, U+2069), so a copy of
// it carried them and the tracker answered "No order found" for the number it had just been given (measured). Marks,
// spaces and the full stop of the sentence it was copied from go; the letters are made capitals, which is how the shop
// writes them and how its database compares them (one order per number, whatever the case). Digits typed on an Arabic
// keyboard (٠-٩) are read as digits, like every number typed in this shop (lib/kuwait.js).
//
// A hyphen, a dot or an underscore INSIDE the number stays. The shop also holds orders from before that rule (2022 to
// 2026), written by an import whose numbers this page cannot vouch for, and a number is asked for as it is written.
export function cleanOrderId(value) {
  return toAsciiDigits(value).replace(/[^A-Za-z0-9._-]/g, '').replace(/^[._-]+/, '').slice(0, 30).replace(/[._-]+$/, '').toUpperCase()
}

// What to ask the server for, in order: the number as it is written, then its letters and digits alone when that is
// another text (somebody typed "SP-1A2B 3C4D"). One entry for a number of letters and digits, none for nothing.
export function orderForms(value) {
  const id = cleanOrderId(value)
  if (!id) return []
  const bare = id.replace(/[^A-Z0-9]/g, '')
  return bare === id ? [id] : [id, bare]
}

// The order an address names: the first of `names` that holds one. `params` is a URLSearchParams.
export function orderInAddress(params, names) {
  for (const n of names) {
    const id = cleanOrderId(params?.get?.(n))
    if (id) return id
  }
  return ''
}

// A link from one order page to another carries the language being read, when that language is English. Arabic is
// the bare address (the shop's rule) and English lives in the address or in a saved tap, so a shopper who read the
// confirmation in English through ?lang=en, with nothing saved, used to reload the tracker, or open the invoice in a
// new tab, in Arabic. The link says it instead; with a saved choice the extra word changes nothing.
export function orderPath(path, lang) {
  const to = String(path ?? '')
  if (lang !== 'en' || /[?&]lang=/.test(to)) return to
  return `${to}${to.includes('?') ? '&' : '?'}lang=en`
}

// ------------------------------------------------------------------ what the result page says
// One word for the state of the order the shopper has come back to. `id` is the order the address names ('' when it
// names none), `row` the server's answer for it (null: the server knows no such order), `failed` true when the
// server could not be asked, `hint` the address's own ?status= and `reason` its ?reason=.
//
//   cash       a cash-on-delivery order that stands                         "Order confirmed"
//   paid       the money is in (a card payment, or cash already collected)   "Payment successful"
//   review     the bank answered and the shop is checking it by hand         "do not pay again"
//   failed     the bank took nothing: declined                               "try again"
//   cancelled  the bank took nothing: the shopper stopped it                 "try again"
//   unpaid     a card order nobody has paid, whatever the address says       never "successful"
//   refunded   the shop gave the payment back
//   voided     the shop cancelled the payment before it settled
//   stopped    the order itself was cancelled (with its money in, the page says to ask about the refund)
//   notfound   the server knows no order with that number
//   unchecked  the server could not be asked
//   error      no order to ask about and nothing better to say
const MONEY_SETTLED = ['paid', 'refunded', 'voided']
// The T-Pay (CBK) return's words for "the shopper came back and the shop could not find out what happened".
const NOT_KNOWN = ['verify_failed', 'no_result', 'unresolved']
// The two gateways' words for "a payment came in on an order that had already been given back" (KNET's, T-Pay's).
const AFTER_REFUND = ['duplicate_capture', 'order_refunded']
export function resultKind({ id = '', row = null, failed = false, hint = '', reason = '' } = {}) {
  const pay = String(row?.payment_status ?? '')
  const cash = row?.payment_method === 'cod'
  // "REVIEW" IS THE ONE WORD OF THE ADDRESS THAT OUTRANKS THE ROW, while the row does not say the money is settled.
  // The shop's callback says it when the bank HAS taken the money and the shop could not write that down (its
  // database was busy or away: knet.php database_write_failed), or could not read the bank's answer. The row then
  // still reads "pending" or "failed", and a page that goes by the row tells a shopper who has just paid that they
  // can try again. The CBK return says the same thing in other words: an "error" whose reason is that the payment
  // could not be looked up. Believed when it is only typed, it costs nothing: all it does is ask not to pay again.
  // A settled row wins (an old "review" address read again after the shop has settled or refunded the payment),
  // except when the address says that ANOTHER payment came in on an order that had been given back.
  const careful = hint === 'review' || (hint === 'error' && NOT_KNOWN.includes(reason))
  if (careful && !cash && (!MONEY_SETTLED.includes(pay) || (pay !== 'paid' && AFTER_REFUND.includes(reason)))) return 'review'
  // Nothing to ask about: no other word of the address is safe to repeat unchecked.
  if (!id) return 'error'
  if (failed) return 'unchecked'
  if (!row) return 'notfound'
  if (pay === 'refunded') return 'refunded'
  if (pay === 'voided') return 'voided'
  // An order the shop cancelled is not "confirmed", paid for or not: nothing will be delivered. (A card payment that
  // failed or is being checked is the bigger news for its own order, so those keep their own word below.)
  // "failed" on a CASH order is not a bank's answer: only the card gateways write that word for a new order. It is how
  // the shop's older orders say "did not happen" (27 of them), and "the bank did not accept the payment" is not true.
  if (cash && pay === 'failed') return 'stopped'
  if (row.fulfilment_status === 'cancelled' && (pay === 'paid' || pay === 'pending')) return 'stopped'
  if (pay === 'paid') return 'paid'
  if (pay === 'review') return 'review'
  if (pay === 'failed') {
    // WHY nothing was taken. The bank's own word decides when the page holds it (the receipt the bank's return
    // opens); without it the address's hint may choose between the two sentences, both of which say the same thing
    // about the money.
    const word = String(row.receipt?.result ?? '').toUpperCase()
    if (word) return word.startsWith('CANCEL') ? 'cancelled' : 'failed'
    return hint === 'cancelled' ? 'cancelled' : 'failed'
  }
  if (cash) return 'cash'
  // A card order still waiting for its money, whatever the address says. "success" is forged or stale (the bank's
  // answer is written to the order BEFORE the shopper is sent back). "cancelled" is most likely true, but the row does
  // not say that nothing was taken, so the page does not either.
  return 'unpaid'
}

// The order stands: the shop will deliver it. Only these may take the ordered pieces out of the bag and be offered
// as "your recent orders".
export const orderStands = (kind) => kind === 'cash' || kind === 'paid'

// ------------------------------------------------------------------ the money, as the server holds it
const fils = (v) => Math.round(Number(v ?? 0) * 1000)

// The limited invoice as rows a page can print. `adds` says whether the rows are worth printing: the lines must sum
// to the subtotal and subtotal - discount + delivery must be the total, to the fil. An order from before line rows
// were kept has no lines (and its "subtotal" is its total, written there by a migration): for it, and for any row
// that does not add up, only the total is shown. A summary that does not add up reads as a shop that cannot count.
export function orderMoney(inv) {
  const lines = Array.isArray(inv?.items) ? inv.items.filter((l) => l && Number(l.qty) > 0) : []
  const total = fils(inv?.amount)
  const subtotal = fils(inv?.subtotal)
  const discount = fils(inv?.discount_amount)
  const delivery = fils(inv?.delivery_fee)
  const linesSum = lines.reduce((s, l) => s + fils(l.line_total), 0)
  const adds = lines.length > 0 && linesSum === subtotal && subtotal - discount + delivery === total
  return {
    lines, adds,
    total: total / 1000, subtotal: subtotal / 1000, discount: discount / 1000, delivery: delivery / 1000,
    pieces: lines.reduce((n, l) => n + Number(l.qty), 0),
  }
}

// ------------------------------------------------------------------ the tracker
// The delivery steps, in order. A status the server does not list is never drawn as a step.
export const STEP_ORDER = ['unfulfilled', 'packed', 'shipped', 'delivered']

// What the tracker says about an order, from its row:
//   note    which sentence explains the state and what comes next
//   badge   which words the payment badge carries
//   steps   the four delivery steps with their state (done / now / next) and the time each was reached, or null when
//           the order is not on its way to anybody (not paid for, being checked, cancelled)
export function trackView(row) {
  const cash = row?.payment_method === 'cod'
  // "failed" on a cash order is the older orders' word for "did not happen" (see resultKind): it is a cancelled order.
  const gone = cash && row?.payment_status === 'failed'
  const pay = gone ? 'pending' : String(row?.payment_status ?? '')
  const ful = gone ? 'cancelled' : String(row?.fulfilment_status ?? '')
  // A cancelled order that was never paid for is "Cancelled", not "Cash on delivery": nothing will be collected.
  const badge = pay === 'paid' ? 'paid' : pay === 'refunded' ? 'refunded' : pay === 'voided' ? 'voided'
    : pay === 'review' ? 'review' : pay === 'failed' ? 'failed' : ful === 'cancelled' ? 'cancelled' : cash ? 'cash' : 'unpaid'
  let note
  if (pay === 'refunded') note = 'refunded'
  else if (pay === 'voided') note = 'voided'
  else if (pay === 'review') note = 'review'
  else if (pay === 'failed') note = 'failed'
  else if (ful === 'cancelled') note = pay === 'paid' ? 'cancelledPaid' : 'cancelled'
  else if (pay !== 'paid' && !cash) note = 'unpaid'
  else note = STEP_ORDER.includes(ful) ? ful : 'unfulfilled'
  const moving = STEP_ORDER.includes(note)
  let steps = null
  if (moving) {
    const current = STEP_ORDER.indexOf(note)
    const when = {}
    for (const e of Array.isArray(row?.events) ? row.events : []) {
      if (e && e.status && e.occurred_at && !when[e.status]) when[e.status] = e.occurred_at
    }
    steps = STEP_ORDER.map((status, i) => ({
      status,
      state: i < current ? 'done' : i === current ? (status === 'delivered' ? 'done' : 'now') : 'next',
      at: i <= current ? (when[status] ?? null) : null,
    }))
  }
  // What is owed in cash: a cash order that stands, is not delivered yet and has not been paid for.
  const due = cash && pay !== 'paid' && moving && note !== 'delivered'
  return { badge, note, steps, due, delivered: note === 'delivered' }
}

// A return or an exchange can be asked for while the owner's window is open: `window_days` after delivery (Returns,
// in the back office). The server applies the same rule when the request is made and has the last word; this only
// keeps the tracker from offering a way that is already closed (an order delivered three months ago), or one the
// owner has switched off. Without the policy (its answer did not come) a delivered order is offered the link and
// the returns page decides.
//   view    trackView(row)        policy    the `returns` part of ?r=content, or null
export function returnsOpen(view, policy, now = Date.now()) {
  if (!view?.delivered) return false
  if (!policy) return true
  if (policy.allow_return === false && policy.allow_exchange === false) return false
  const days = Number(policy.window_days)
  const at = view.steps?.find((s) => s.status === 'delivered')?.at
  // The server's times are UTC with no zone written.
  const when = at ? Date.parse(`${String(at).trim().replace(' ', 'T')}Z`) : NaN
  if (!Number.isFinite(days) || days <= 0 || !Number.isFinite(when)) return true
  return now - when <= days * 86400000
}

// ------------------------------------------------------------------ the orders placed on this device
// A SHORT LIST, ON THIS DEVICE ONLY. The confirmation adds an order when the server says it stands and this very
// browser sent it, once; the tracker offers the list, so a guest (there is no account behind a guest order) does not
// have to find the number again. It is never sent anywhere: the only request a number ever makes is the same order lookup
// a typed number makes. Each entry can be removed (and stays removed), and an entry is dropped by itself after
// RECENT_DAYS.
export const RECENT_KEY = 'sporta.orders'
export const RECENT_MAX = 5
export const RECENT_DAYS = 60

const localStore = () => {
  try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null }
}

export function recentOrders(store = localStore(), now = Date.now()) {
  let list
  try { list = JSON.parse(store?.getItem(RECENT_KEY) || '[]') } catch { return [] }
  if (!Array.isArray(list)) return []
  const seen = new Set()
  const out = []
  for (const e of list) {
    const id = cleanOrderId(e?.id)
    const at = Number(e?.at)
    if (!id || seen.has(id) || !Number.isFinite(at) || at > now + 86400000 || now - at > RECENT_DAYS * 86400000) continue
    seen.add(id)
    out.push({ id, at })
  }
  return out.sort((a, b) => b.at - a.at).slice(0, RECENT_MAX)
}

const writeRecent = (store, list) => {
  try {
    if (list.length) store?.setItem(RECENT_KEY, JSON.stringify(list))
    else store?.removeItem(RECENT_KEY)
  } catch { /* private mode or a full quota: the list simply is not kept */ }
  return list
}

export function rememberOrder(id, store = localStore(), now = Date.now()) {
  const clean = cleanOrderId(id)
  if (!clean) return recentOrders(store, now)
  const rest = recentOrders(store, now).filter((e) => e.id !== clean)
  return writeRecent(store, [{ id: clean, at: now }, ...rest].slice(0, RECENT_MAX))
}

export function forgetOrder(id, store = localStore(), now = Date.now()) {
  const clean = cleanOrderId(id)
  return writeRecent(store, recentOrders(store, now).filter((e) => e.id !== clean))
}

// ------------------------------------------------------------------ help
// The shop's WhatsApp, with the order number already in the message: only when the owner has saved a number under
// Site content (the server keeps it as digits, 8 to 15, no plus). No number saved, no WhatsApp link: the page offers
// the contact page instead, and never a number typed into this code.
export function whatsappLink(content, text) {
  const n = String(content?.contact?.whatsapp ?? '').replace(/\D/g, '')
  return /^\d{8,15}$/.test(n) ? `https://wa.me/${n}?text=${encodeURIComponent(String(text ?? ''))}` : null
}

// The owner's own delivery-time words for a governorate (Shipping in the back office), in the page's language, or ''.
// The page never writes a delivery time of its own.
export function deliveryTime(shipping, governorate, lang) {
  const z = shipping?.zones?.[governorate]
  const text = z && z.enabled !== false ? z[lang === 'ar' ? 'time_ar' : 'time_en'] : ''
  return typeof text === 'string' ? text.trim().slice(0, 120) : ''
}

// ------------------------------------------------------------------ waiting
// An answer that is welcome but not needed is waited for only so long: the page is then drawn without it, and it is
// never slid in afterwards (a card that grows under a thumb is worse than a card with one part less).
export const within = (promise, ms, fallback) =>
  Promise.race([Promise.resolve(promise).catch(() => fallback), new Promise((resolve) => setTimeout(() => resolve(fallback), ms))])
