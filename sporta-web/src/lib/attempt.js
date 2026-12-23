// The checkout ATTEMPT: one track id per attempt, not per tap.
//
// Its own module, with no import.meta.env in it, for two reasons. It is pure
// logic — no payment endpoints, no network at all — and keeping it separate is what
// lets scripts/quick-checkout-test.mjs import and exercise it in plain Node,
// which is the only way to prove the property that matters here without
// standing up a bank.
//
// THE BUG THIS FIXES. create_order has an idempotency guard: the same track_id
// for an order still pending returns that order rather than creating a second.
// It could never fire, because the browser minted a fresh id on every call. So
// a shopper who tapped Pay, hit a slow network and tapped again got TWO orders;
// so did anyone who backed out of the bank page to try a different card. The
// shop was then holding two pending orders for one bag with nothing to say they
// were the same one.

// Unique, CBK-safe track id (alphanumeric, <= 30 chars).
export function makeTrackId(prefix = 'SP') {
  const r = crypto.getRandomValues(new Uint32Array(2))
  return `${prefix}${r[0].toString(36)}${r[1].toString(36)}`.slice(0, 30).toUpperCase()
}

// The track id for THIS attempt, stable across retries.
//
// Keyed on a fingerprint of the bag, the address and the method, and kept in
// sessionStorage — not localStorage: a track id that outlived the browser tab
// would have someone reopening the shop a week later and being handed the same
// order number for a different bag. Session scope is exactly the life of "I am
// trying to check out right now".
const ATTEMPT_KEY = 'sporta.checkout.attempt'

function fingerprint({ items, customer, paymentMethod, discountCode = '', accountEmail = '' }) {
  const lines = items
    .map((i) => `${i.slug}:${i.qty}:${i.size ?? ''}:${i.fit ?? ''}`)
    .sort()
    .join('|')
  const who = [
    customer?.phone, customer?.name, customer?.governorate, customer?.area,
    customer?.block, customer?.street, customer?.building, customer?.floor, customer?.flat,
  ].join('|')
  // Appended only when an account is asked for, so every attempt without one keeps its old fingerprint.
  const account = accountEmail ? `|account:${accountEmail}` : ''
  // djb2. Not a security hash — nothing is protected by it. It only has to
  // change when the order changes, and be the same string twice in a row.
  let h = 5381
  // The discount code is part of the order's identity. Without it, adding a
  // code after a first tap reused the earlier attempt id, and create_order
  // answered idempotently with the ALREADY-CREATED order at the old price —
  // the code appeared to be accepted and changed nothing.
  const src = `${lines}#${who}#${paymentMethod}#${discountCode}${account}`
  for (let i = 0; i < src.length; i++) h = ((h << 5) + h + src.charCodeAt(i)) | 0
  return (h >>> 0).toString(36)
}

export function attemptTrackId(order) {
  const fp = fingerprint(order)
  try {
    const saved = JSON.parse(sessionStorage.getItem(ATTEMPT_KEY) || 'null')
    if (saved?.fp === fp && saved?.id) return saved.id
    const id = makeTrackId()
    sessionStorage.setItem(ATTEMPT_KEY, JSON.stringify({ fp, id }))
    return id
  } catch {
    // Private mode, or storage full. A fresh id every time is the old
    // behaviour: worse, but never a reason to fail a checkout.
    return makeTrackId()
  }
}

// Called once an order is actually placed, so the next checkout in the same tab
// starts a new attempt rather than colliding with a completed one.
export function clearAttempt() {
  try {
    sessionStorage.removeItem(ATTEMPT_KEY)
  } catch {
    /* nothing to clear */
  }
}

// RACE K3-X (lane K3 review): a DECLINED card closes the order, and create_order answers a repeated track id for a closed order
// with order_not_pending ("start a new one"). The attempt id outlived the order it named, so the shopper who came back from a
// declined payment and tried again with the same bag and details was handed the same id and refused, in that tab, until the
// bag or the address changed (or the tab was closed). The result page ends the attempt when the server says the order is
// closed. Only THIS attempt: if the tab has since started another one (another bag), that id is not the one that was declined.
export function clearAttemptIf(trackId) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(ATTEMPT_KEY) || 'null')
    if (saved?.id && saved.id === trackId) sessionStorage.removeItem(ATTEMPT_KEY)
  } catch {
    /* nothing to clear */
  }
}

// Is this order the one this tab is checking out right now? Read by the result page before it touches the bag.
export function attemptIs(trackId) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(ATTEMPT_KEY) || 'null')
    return Boolean(saved?.id) && saved.id === trackId
  } catch {
    return false
  }
}

// WHAT THIS BROWSER SENT FOR THE ORDER IT HAS JUST PLACED (ORDER PAGES 1223).
//
// Written by startCheckout() the moment the server has answered with the order, before the browser leaves for the
// result page or for the bank. Three things the result page needs and cannot get from anywhere else once the
// browser has been away:
//
//   id     the order's number: nothing below is ever applied to another order's page, and a way back from the bank
//          that names no order can still show the shopper which one to ask about;
//   lang   the language the shopper was reading. The bank's way back does not always say it: a refused start and an
//          answer the shop could not read come back with no order and no language, and a shopper who checked out in
//          English then read the result in Arabic (measured through the test bank, 2026-12-23);
//   lines  what was ordered, so the result page takes exactly those pieces out of the bag once the server says the
//          order stands. It used to empty the whole bag, and it did so for any address that SAID "cod": a link
//          with ?status=cod and no order emptied the bag of whoever opened it.
//
//   draft  only for an order sent from Sporta AI's order sheet (/ai): the chat's own draft of it. The sheet lets the
//          draft go as it leaves, and the bag never held these pieces, so "Try again" after a payment that was not
//          taken led to an empty bag. The copy lets the result page hand the draft back (giveDraftBack).
//
// TWO COPIES. This tab's own (sessionStorage, like the attempt above) is asked first. The device's (localStorage) is
// for a bank that comes back in ANOTHER tab: a shop installed on the home screen opens the bank in a view of its
// own, and a banking app hands the shopper back to a new tab. With the tab's copy alone, a paid order then left its
// pieces in the bag. The device keeps one order, for a day.
const SENT_KEY = 'sporta.checkout.sent'
const SENT_MS = 24 * 3600 * 1000
// (a browser that blocks storage throws on the word itself, so a store is only named inside a try)
const TAB = () => sessionStorage
const DEVICE = () => localStorage

function sentRead(store) {
  try {
    const s = JSON.parse(store().getItem(SENT_KEY) || 'null')
    if (!s || typeof s.id !== 'string' || !s.id) return null
    if (store === DEVICE && !(Date.now() - Number(s.at) < SENT_MS)) return null
    return s
  } catch {
    return null
  }
}

function sentWrite(store, s) {
  try {
    store().setItem(SENT_KEY, JSON.stringify(s))
    return true
  } catch {
    return false // private mode or a full quota: the result page then has the address and the default, as before
  }
}

// The chat's draft (components/AssistantPanel.jsx keeps it under this name), when the order is being sent from the chat.
const CHAT_DRAFT = 'sporta.ai.order'
function chatDraft() {
  try {
    if (!/^\/ai\/?$/.test(location.pathname)) return null
    const d = JSON.parse(TAB().getItem(CHAT_DRAFT) || 'null')
    return Array.isArray(d) && d.length ? d : null
  } catch {
    return null
  }
}

export function rememberSent({ id, lang, items }) {
  const draft = chatDraft()
  const sent = {
    id: String(id),
    lang: lang === 'en' ? 'en' : 'ar',
    at: Date.now(),
    lines: (items ?? []).map((i) => ({ slug: i.slug, size: i.size ?? null, fit: i.fit ?? null, qty: Number(i.qty) || 0 })),
    ...(draft ? { draft } : {}),
  }
  sentWrite(TAB, sent)
  sentWrite(DEVICE, sent)
}

// { id, lang, chat } of the order this browser sent last (this tab's own, else the device's), or null. `chat` is true
// when it was sent from Sporta AI's order sheet.
export function sentOrder() {
  const s = sentRead(TAB) ?? sentRead(DEVICE)
  return s ? { id: s.id, lang: s.lang === 'en' ? 'en' : s.lang === 'ar' ? 'ar' : null, chat: Array.isArray(s.draft) } : null
}

// Put that order's draft back in the chat of this tab, for another try. A draft begun since is left alone.
export function giveDraftBack(trackId) {
  const s = [TAB, DEVICE].map(sentRead).find((c) => c?.id === trackId && Array.isArray(c.draft))
  try {
    if (s && !TAB().getItem(CHAT_DRAFT)) TAB().setItem(CHAT_DRAFT, JSON.stringify(s.draft))
  } catch {
    /* private mode: the chat starts empty */
  }
}

// The lines of that order, ONCE, whichever tab asks. They leave both copies as they are read: a shopper who orders a
// jacket, puts the same jacket in the bag again and then walks back to the first confirmation must not lose the
// second one. A copy of this order that has no lines any more says they were taken already.
export function takeSentLines(trackId) {
  const copies = [TAB, DEVICE].map((store) => ({ store, s: sentRead(store) })).filter((c) => c.s?.id === trackId)
  if (!copies.length || copies.some((c) => !Array.isArray(c.s.lines))) return null
  const { id, lang, at, lines } = copies[0].s
  // Not forgotten anywhere, not taken: a store that can be read and not written would hand them out again.
  if (copies.filter((c) => sentWrite(c.store, { id, lang, at })).length !== copies.length) return null
  return lines.filter((l) => l && typeof l.slug === 'string' && Number(l.qty) > 0)
}
