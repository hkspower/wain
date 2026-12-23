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

// WHAT THIS TAB SENT FOR THE ORDER IT HAS JUST PLACED (ORDER PAGES 1223).
//
// Written by startCheckout() the moment the server has answered with the order, before the browser leaves for the
// result page or for the bank. Three things the result page needs and cannot get from anywhere else once the
// browser has been away:
//
//   id     the order's number, so nothing below is ever applied to another order's page;
//   lang   the language the shopper was reading. The bank's way back does not always say it: a refused start and an
//          answer the shop could not read come back with no order and no language, and a shopper who checked out in
//          English then read the result in Arabic (measured through the test bank, 2026-12-23);
//   lines  what was ordered, so the result page takes exactly those pieces out of the bag once the server says the
//          order stands. It used to empty the whole bag, and it did so for any address that SAID "cod": a link
//          with ?status=cod and no order emptied the bag of whoever opened it.
//
// sessionStorage, like the attempt above: it belongs to this tab and this visit and dies with them.
const SENT_KEY = 'sporta.checkout.sent'

const sentRead = () => {
  try {
    const s = JSON.parse(sessionStorage.getItem(SENT_KEY) || 'null')
    return s && typeof s.id === 'string' && s.id ? s : null
  } catch {
    return null
  }
}

export function rememberSent({ id, lang, items }) {
  try {
    sessionStorage.setItem(SENT_KEY, JSON.stringify({
      id: String(id),
      lang: lang === 'en' ? 'en' : 'ar',
      lines: (items ?? []).map((i) => ({ slug: i.slug, size: i.size ?? null, fit: i.fit ?? null, qty: Number(i.qty) || 0 })),
    }))
  } catch {
    /* private mode: the result page then has the address and the default, as before */
  }
}

// { id, lang } of the order this tab sent, or null.
export function sentOrder() {
  const s = sentRead()
  return s ? { id: s.id, lang: s.lang === 'en' ? 'en' : s.lang === 'ar' ? 'ar' : null } : null
}

// The lines of that order, ONCE. They are taken out of the memory as they are read: a shopper who orders a jacket,
// puts the same jacket in the bag again and then walks back to the first confirmation must not lose the second one.
export function takeSentLines(trackId) {
  const s = sentRead()
  if (!s || s.id !== trackId || !Array.isArray(s.lines)) return null
  try {
    sessionStorage.setItem(SENT_KEY, JSON.stringify({ id: s.id, lang: s.lang }))
  } catch {
    return null
  }
  return s.lines.filter((l) => l && typeof l.slug === 'string' && Number(l.qty) > 0)
}

