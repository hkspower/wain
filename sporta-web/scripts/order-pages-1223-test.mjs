#!/usr/bin/env node
// ORDER PAGES 1223 (2026-12-23, owner: "improve order page").
// The pages a shopper sees after ordering, on a fresh build of THIS tree: the confirmation (/payment/result), the
// tracker (/track) and the invoice (/invoice/<order>).
//
//   npm run test:order-pages-1223
//
// It builds the storefront into a folder of its own (never dist/), starts a private shop (MariaDB + PHP, race-rig) and a
// bank a browser can visit (KNET's own protocol: the encrypted request, the server-to-server answer, the redirect), and
// places REAL orders through the shop's one order route: cash, a card payment taken, one declined, one cancelled, one
// the shop must check by hand, one nobody paid, one refunded, one voided, one cancelled by the shop, orders at each
// delivery step, and one from before the shop kept each line (a row with no lines). Then it reads the real pages in
// Arabic and English at 320, 390, 768 and 1280px.
//
// WHAT IS HELD (each with a mutation, see the end of this header):
//   THE SERVER IS BELIEVED   the address says which order, never what is true of it: a typed ?status=success over an
//                            unpaid order is "not paid", a typed ?status=cod with no order confirms nothing and leaves
//                            the bag alone, an order the server does not know is "not found", no answer is "could not check".
//   EXCEPT TO BE CAREFUL     "review" from the bank outranks a row that does not say the money is settled: the bank took
//                            the money and the shop could not write it down (made to happen here), or could not read or
//                            look up the answer. The page then asks NOT to pay again, and offers no second try.
//   THE CONFIRMATION         did it work (one plain sentence per state and the right next step, no red), what did I
//                            order (the order as the SERVER holds it: lines, subtotal, discount, delivery, total, area;
//                            never the name, the phone or the street), what happens now (three steps, the owner's own
//                            delivery time or none, the amount to have ready). The number is large, left to right and
//                            copied clean; the page is drawn once, whole, and nothing moves; what is welcome but not
//                            needed is waited for a few seconds only. On paper it is dark words on white.
//   THE BAG                  only the pieces that were ordered leave it, only for an order this browser sent (whichever
//                            tab the bank comes back in), only when the server says the order stands; taken once.
//   THE LANGUAGE             survives the bank: the checkout's language is used on the result page when the address
//                            names none; a saved choice and ?lang= still win; no other page, no other order.
//   THE TRACKER              /track?id= and ?trackid= open the order at once; the box keeps the number (pasted with marks,
//                            typed with Arabic digits or with a hyphen, it is still found); the newest question is the one
//                            answered; recent orders of this device (five, sixty days, removable, never looked up by
//                            themselves); steps down the card with their Kuwait dates, readable when still to come, the
//                            right way round in Arabic; one sentence per state; "not found" helps.
//   THE INVOICE              Kuwait dates, the way back to the order, 44px targets, nothing jumps, an order with no
//                            lines prints its total and says so.
//   THE KEYBOARD             keeps its place when the button that was pressed goes away with the answer it stood in.
//
// MUTATION. Each rule is cut in turn and its own check must go red:
//   * the pure rules (src/lib/orders.js, src/i18n/detectLang.js, src/lib/attempt.js) on a mutated copy, in Node;
//   * the look, with CSS over the real page or a script before the app;
//   * the wiring, on a SECOND build of the storefront in which each cut is one changed line behind a switch
//     (globalThis.__opm, set by a script before the app). One cut is switched on at a time. The checks above run on
//     the clean build; the switch build is used for the mutation pass only.
//
// Development aids: ORDER_PAGES_ONLY=rules runs the Node part alone (no build, no browser); ORDER_PAGES_SHOTS=<dir>
// saves a full-page picture of every page it opens; ORDER_PAGES_OVERLAY=<dir> lays that folder's top-level files over the
// build before it is served (the add-on files as they are live: a website release does not carry them). With
// RACE_TREE=<a dropin folder> (scripts/lib/race-rig.mjs) the server is the live one too.
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import http from 'node:http'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { translations as T } from '../src/i18n/translations.js'
import * as ORDERS from '../src/lib/orders.js'
import * as DETECT from '../src/i18n/detectLang.js'

let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail !== '' && detail != null ? '  - ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 420) : '')) } }
const near = (a, b, by = 0.0005) => Math.abs(Number(a) - Number(b)) <= by
const ONLY = process.env.ORDER_PAGES_ONLY || ''
const SHOTS = process.env.ORDER_PAGES_SHOTS || ''
const OVERLAY = process.env.ORDER_PAGES_OVERLAY || ''
const HERE = new URL('.', import.meta.url).pathname
const SRC_DIR = join(HERE, '..', 'src')

// =====================================================================================================================
// A. THE RULES, IN NODE
// =====================================================================================================================
const fakeStore = (init = {}) => {
  const m = new Map(Object.entries(init))
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)) }, removeItem: (k) => { m.delete(k) }, dump: () => Object.fromEntries(m) }
}
const safe = (fn) => { try { return fn() === true } catch { return false } }
const PRIVACY = readFileSync(join(SRC_DIR, 'pages/Privacy.jsx'), 'utf8')
const row = (pay, method = 'knet', ful = 'unfulfilled', more = {}) => ({ payment_status: pay, payment_method: method, fulfilment_status: ful, amount: 11, ...more })
const DAY = 86400000

// The rules of lib/orders.js as a table: [name, holds]. The suite asserts every row on the real file, and for each
// mutant that the row named for it no longer holds.
function orderRules(O) {
  const out = []
  const t = (name, fn) => out.push([name, safe(fn)])
  const K = (o) => O.resultKind(o)
  const id = 'SP1A2B3C4D5E'

  t('a pasted number is cleaned: invisible marks, spaces, case, the full stop after it', () => O.cleanOrderId('\u2066sp1a2b 3c4d5e\u2069\n') === id && O.cleanOrderId('\u200fSP1A2B3C4D5E\u200e.') === id && O.cleanOrderId(' -SP1A2B3C4D5E- ') === id)
  t('digits typed on an Arabic keyboard are digits', () => O.cleanOrderId('SP\u0661A\u0662B\u0663C\u0664D\u0665E') === id && O.cleanOrderId('SP\u06f1A\u06f2B3C4D5E') === id)
  t('a hyphen inside a number is kept, and the number without it is asked for second', () => O.cleanOrderId('spo-2022-000123') === 'SPO-2022-000123' && O.orderForms('SP-1A2B 3C4D5E').join() === `SP-1A2B3C4D5E,${id}` && O.orderForms(id).join() === id && O.orderForms(' - ').length === 0)
  t('an order number is 30 characters at most', () => O.cleanOrderId('a'.repeat(64)) === 'A'.repeat(30))
  t('nothing typed is no number', () => O.cleanOrderId('') === '' && O.cleanOrderId(null) === '' && O.cleanOrderId(' - \u2066') === '' && O.cleanOrderId('\u0637\u0644\u0628') === '')
  t('the address names the order: the first name that holds one', () => O.orderInAddress(new URLSearchParams('trackid=&order=sp1a2b3c4d5e'), ['trackid', 'order']) === id
    && O.orderInAddress(new URLSearchParams('id=SP1A2B3C4D5E&trackid=SPZZZZZZZZZZ'), ['id', 'trackid']) === id && O.orderInAddress(new URLSearchParams('x=1'), ['id', 'trackid']) === '')

  t('"success" typed over an unpaid card order is "unpaid", never "paid"', () => K({ id, row: row('pending'), hint: 'success' }) === 'unpaid' && K({ id, row: row('pending'), hint: 'cod' }) === 'unpaid')
  t('"cod" or "success" typed with no order confirms nothing', () => K({ id: '', hint: 'cod' }) === 'error' && K({ id: '', hint: 'success' }) === 'error' && K({}) === 'error')
  t('with no order, only "review" is repeated (do not pay again)', () => K({ id: '', hint: 'review' }) === 'review' && K({ id: '', hint: 'failed' }) === 'error')
  // the bank took the money and the shop could not write it down: the callback says "review", the row still says "pending"
  t('"review" from the bank is kept while the row does not say the money is settled: never "you can try again"', () => ['pending', 'failed', 'review'].every((p) => K({ id, row: row(p), hint: 'review' }) === 'review') && K({ id, row: row('pending', 'knet', 'cancelled'), hint: 'review' }) === 'review')
  t('a payment the shop could not look up is "review" too: the money may be in', () => ['verify_failed', 'no_result', 'unresolved'].every((reason) => K({ id, row: row('pending'), hint: 'error', reason }) === 'review' && K({ id: '', hint: 'error', reason }) === 'review' && K({ id, row: row('paid'), hint: 'error', reason }) === 'paid')
    && K({ id, row: row('pending'), hint: 'error', reason: 'bank_error' }) === 'unpaid' && K({ id: '', hint: 'error', reason: 'missing_encrp' }) === 'error')
  t('"review" is kept when the server knows no such order, or cannot be asked', () => K({ id, row: null, hint: 'review' }) === 'review' && K({ id, row: null, failed: true, hint: 'review' }) === 'review')
  t('a settled payment outranks an old "review" address', () => K({ id, row: row('paid'), hint: 'review', reason: 'amount_mismatch' }) === 'paid' && K({ id, row: row('refunded'), hint: 'review', reason: 'amount_mismatch' }) === 'refunded' && K({ id, row: row('voided'), hint: 'review' }) === 'voided')
  t('a second payment on a refunded order is "review", not "refunded" (KNET says duplicate_capture, T-Pay order_refunded)', () => ['duplicate_capture', 'order_refunded'].every((reason) => K({ id, row: row('refunded'), hint: 'review', reason }) === 'review' && K({ id, row: row('voided'), hint: 'review', reason }) === 'review') && K({ id, row: row('paid'), hint: 'review', reason: 'duplicate_capture' }) === 'paid')
  t('a cash order that stands is "cash", whatever the address says', () => K({ id, row: row('pending', 'cod'), hint: 'cod' }) === 'cash' && K({ id, row: row('pending', 'cod', 'shipped'), hint: 'failed' }) === 'cash' && K({ id, row: row('pending', 'cod'), hint: 'review' }) === 'cash')
  t('an older cash order marked "failed" did not happen: "stopped", never "the bank did not accept it"', () => K({ id, row: row('failed', 'cod', 'cancelled'), hint: 'cod' }) === 'stopped' && K({ id, row: row('failed', 'cod', 'shipped'), hint: '' }) === 'stopped')
  t('money in is "paid", whatever the address says', () => K({ id, row: row('paid'), hint: 'failed' }) === 'paid' && K({ id, row: row('paid', 'cod', 'delivered'), hint: '' }) === 'paid')
  t('a payment being checked is "review", whatever the address says', () => K({ id, row: row('review'), hint: 'success' }) === 'review')
  t("a payment not taken: the bank's own word decides declined or cancelled", () => K({ id, row: row('failed', 'knet', 'unfulfilled', { receipt: { result: 'CANCELED' } }), hint: 'failed' }) === 'cancelled'
    && K({ id, row: row('failed', 'knet', 'unfulfilled', { receipt: { result: 'NOT CAPTURED' } }), hint: 'cancelled' }) === 'failed')
  t("without the bank's word the address may only choose between the two \"nothing was taken\" sentences", () => K({ id, row: row('failed'), hint: 'cancelled' }) === 'cancelled' && K({ id, row: row('failed'), hint: 'success' }) === 'failed')
  t('a card order with no payment is "unpaid" whatever the address says: "no money was taken" is not claimed for it', () => ['cancelled', 'failed', 'error', ''].every((hint) => K({ id, row: row('pending'), hint }) === 'unpaid'))
  t('refunded and voided are said as such', () => K({ id, row: row('refunded'), hint: 'success' }) === 'refunded' && K({ id, row: row('voided'), hint: 'success' }) === 'voided')
  t('an order the shop cancelled is "stopped", cash or card', () => K({ id, row: row('pending', 'cod', 'cancelled'), hint: 'cod' }) === 'stopped' && K({ id, row: row('pending', 'knet', 'cancelled'), hint: 'success' }) === 'stopped')
  t('an order the shop cancelled after it was paid is "stopped" too, never "confirmed and paid"', () => K({ id, row: row('paid', 'knet', 'cancelled'), hint: 'success' }) === 'stopped' && K({ id, row: row('paid', 'cod', 'cancelled'), hint: 'cod' }) === 'stopped')
  t('a cancelled order keeps the word of its payment when that failed, is being checked or was given back', () => K({ id, row: row('failed', 'knet', 'cancelled'), hint: 'failed' }) === 'failed' && K({ id, row: row('review', 'knet', 'cancelled') }) === 'review' && K({ id, row: row('refunded', 'knet', 'cancelled') }) === 'refunded')
  t('an order the server does not know is "notfound"', () => K({ id, row: null, hint: 'success' }) === 'notfound' && K({ id, row: null, hint: 'cod' }) === 'notfound')
  t('no answer from the server is "unchecked": not "notfound", not "paid"', () => K({ id, row: null, failed: true, hint: 'success' }) === 'unchecked')
  t('only "cash" and "paid" stand', () => O.orderStands('cash') && O.orderStands('paid') && !['review', 'failed', 'cancelled', 'unpaid', 'refunded', 'voided', 'stopped', 'notfound', 'unchecked', 'error', 'checking', ''].some(O.orderStands))

  const inv = { items: [{ qty: 1, line_total: 6 }, { qty: 2, line_total: 10 }], subtotal: 16, discount_amount: 1.6, delivery_fee: 1, amount: 15.4 }
  t('the rows of an order that adds up are printed', () => { const m = O.orderMoney(inv); return m.adds && m.pieces === 3 && near(m.total, 15.4) && near(m.subtotal, 16) && near(m.discount, 1.6) && near(m.delivery, 1) && m.lines.length === 2 })
  t('money is added in whole fils (1.019 + 3.012 is 4.031)', () => O.orderMoney({ items: [{ qty: 1, line_total: 1.019 }, { qty: 1, line_total: 3.012 }], subtotal: 4.031, discount_amount: 0, delivery_fee: 0, amount: 4.031 }).adds)
  t('an order with no lines shows its total alone', () => { const m = O.orderMoney({ items: [], subtotal: 12.5, discount_amount: 0, delivery_fee: 0, amount: 12.5 }); return !m.adds && near(m.total, 12.5) && m.lines.length === 0 })
  t('rows that do not add up to the total are not printed', () => !O.orderMoney({ ...inv, amount: 14 }).adds && !O.orderMoney({ ...inv, subtotal: 15, amount: 14.4 }).adds)
  t('a missing invoice is an empty summary, not a crash', () => { const m = O.orderMoney(null); return !m.adds && m.total === 0 && m.lines.length === 0 })

  const ev = [{ status: 'unfulfilled', occurred_at: '2026-12-22 21:30:05' }, { status: 'packed', occurred_at: '2026-12-23 05:00:00' }, { status: 'shipped', occurred_at: '2026-12-23 06:10:00' }]
  const states = (v) => (v.steps ?? []).map((s) => s.state).join(',')
  t('tracker, a new cash order: first step now, the rest to come, the total is owed in cash', () => { const v = O.trackView(row('pending', 'cod', 'unfulfilled', { events: ev.slice(0, 1) })); return v.badge === 'cash' && v.note === 'unfulfilled' && states(v) === 'now,next,next,next' && v.due === true && v.delivered === false && v.steps[0].at === ev[0].occurred_at })
  t('tracker, on its way: reached steps carry their time, steps to come carry none', () => { const v = O.trackView(row('pending', 'cod', 'shipped', { events: ev })); return states(v) === 'done,done,now,next' && v.steps[1].at === ev[1].occurred_at && v.steps[2].at === ev[2].occurred_at && v.steps[3].at === null && v.note === 'shipped' && v.due === true })
  t('tracker, delivered: every step done, nothing owed, returns may be offered', () => { const v = O.trackView(row('paid', 'cod', 'delivered', { events: [...ev, { status: 'delivered', occurred_at: '2026-12-23 09:00:00' }] })); return states(v) === 'done,done,done,done' && v.badge === 'paid' && v.due === false && v.delivered === true })
  t('tracker, delivered but cash not yet recorded: still nothing "to pay the driver"', () => O.trackView(row('pending', 'cod', 'delivered')).due === false)
  t('tracker, a paid card order: nothing owed', () => { const v = O.trackView(row('paid', 'knet', 'packed')); return v.badge === 'paid' && v.due === false && states(v) === 'done,now,next,next' })
  t('tracker, a card order nobody paid: no steps, "not paid"', () => { const v = O.trackView(row('pending', 'knet')); return v.badge === 'unpaid' && v.note === 'unpaid' && v.steps === null && v.due === false })
  t('tracker, failed / review / refunded / voided: the payment is the story, no steps', () => ['failed', 'review', 'refunded', 'voided'].every((p) => { const v = O.trackView(row(p)); return v.badge === p && v.note === p && v.steps === null && v.due === false }))
  t('tracker, a cancelled order: explained, no steps, nothing owed, no returns', () => { const v = O.trackView(row('pending', 'cod', 'cancelled')); return v.note === 'cancelled' && v.steps === null && v.due === false && v.delivered === false })
  t('tracker, a cancelled cash order is "Cancelled", not "Cash on delivery"', () => O.trackView(row('pending', 'cod', 'cancelled')).badge === 'cancelled' && O.trackView(row('pending', 'knet', 'cancelled')).badge === 'cancelled')
  t('tracker, an older cash order marked "failed" is "Cancelled": no steps, nothing owed, not "Payment failed"', () => ['cancelled', 'shipped'].every((f) => { const v = O.trackView(row('failed', 'cod', f)); return v.badge === 'cancelled' && v.note === 'cancelled' && v.steps === null && v.due === false }) && O.trackView(row('failed', 'knet')).badge === 'failed')
  t('tracker, a cancelled order that was paid: "Paid", and told to ask about the refund', () => { const v = O.trackView(row('paid', 'knet', 'cancelled')); return v.badge === 'paid' && v.note === 'cancelledPaid' && v.steps === null && v.due === false })
  t('tracker, a step the server does not list is never drawn', () => { const v = O.trackView(row('pending', 'cod', 'teleported')); return v.note === 'unfulfilled' && v.steps.length === 4 && v.steps.every((s) => O.STEP_ORDER.includes(s.status)) })

  const now = Date.UTC(2026, 11, 23)
  const delivered = (at) => O.trackView(row('paid', 'cod', 'delivered', { events: [{ status: 'unfulfilled', occurred_at: '2026-12-01 08:00:00' }, { status: 'delivered', occurred_at: at }] }))
  const policy = { window_days: 2, allow_return: true, allow_exchange: true }
  t("returns: offered while the owner's window is open, counted from the delivery (server time is UTC)", () => O.returnsOpen(delivered('2026-12-21 00:00:01'), policy, now) === true && O.returnsOpen(delivered('2026-12-20 23:59:59'), policy, now) === false && O.returnsOpen(delivered('2026-12-20 23:59:59'), { ...policy, window_days: 7 }, now) === true)
  t('returns: never before delivery, and not when the owner has switched both ways off', () => O.returnsOpen(O.trackView(row('pending', 'cod', 'shipped')), policy, now) === false && O.returnsOpen(O.trackView(row('pending', 'cod', 'cancelled')), policy, now) === false && O.returnsOpen(delivered('2026-12-22 12:00:00'), { ...policy, allow_return: false, allow_exchange: false }, now) === false && O.returnsOpen(delivered('2026-12-22 12:00:00'), { ...policy, allow_return: false }, now) === true)
  t('returns: without the policy, or without a delivery time, the returns page is left to decide', () => O.returnsOpen(delivered('2026-09-01 12:00:00'), null, now) === true && O.returnsOpen(O.trackView(row('paid', 'cod', 'delivered')), policy, now) === true && O.returnsOpen(delivered('2026-12-22 12:00:00'), { allow_return: true }, now) === true)
  t('recent orders: newest first, the same number once', () => { const s = fakeStore(); for (let i = 1; i <= 4; i++) O.rememberOrder(`SPAAAAAAAAA${i}`, s, now + i); O.rememberOrder('spaaaaaaaaa3', s, now + 99); const l = O.recentOrders(s, now + 100); return l.map((e) => e.id).join() === 'SPAAAAAAAAA3,SPAAAAAAAAA4,SPAAAAAAAAA2,SPAAAAAAAAA1' })
  t('recent orders: five are kept, and five are read from a longer list', () => { const s = fakeStore(); for (let i = 1; i <= 7; i++) O.rememberOrder(`SPAAAAAAAAA${i}`, s, now + i); const kept = JSON.parse(s.getItem(O.RECENT_KEY)).length; const long = fakeStore({ [O.RECENT_KEY]: JSON.stringify(Array.from({ length: 9 }, (_, i) => ({ id: `SPBBBBBBBBB${i}`, at: now - 9 + i }))) }); const l = O.recentOrders(long, now); return kept === 5 && l.length === 5 && l[0].id === 'SPBBBBBBBBB8' && l[4].id === 'SPBBBBBBBBB4' })
  t('recent orders: an entry is dropped after 60 days', () => { const s = fakeStore(); O.rememberOrder('SPOLDOLDOLD1', s, now - 61 * DAY); O.rememberOrder('SPNEWNEWNEW1', s, now - 59 * DAY); const l = O.recentOrders(s, now); return l.length === 1 && l[0].id === 'SPNEWNEWNEW1' })
  t('recent orders: one can be removed, and only that one; the last one removes the list', () => { const s = fakeStore(); O.rememberOrder('SPAAAAAAAAA1', s, now); O.rememberOrder('SPAAAAAAAAA2', s, now + 1); const l = O.forgetOrder('SPAAAAAAAAA1', s, now + 2); const l2 = O.forgetOrder('SPAAAAAAAAA2', s, now + 3); return l.length === 1 && l[0].id === 'SPAAAAAAAAA2' && l2.length === 0 && s.getItem(O.RECENT_KEY) === null })
  t('recent orders: rubbish in the store is an empty list', () => [undefined, 'not json', '{"a":1}', '[1,"x",{"id":""},{"id":"SPAAAAAAAAA1","at":"soon"}]'].every((v) => O.recentOrders(fakeStore(v === undefined ? {} : { [O.RECENT_KEY]: v }), now).length === 0))
  t('recent orders: a store that refuses (private mode) is survived', () => { const bad = { getItem: () => { throw new Error('no') }, setItem: () => { throw new Error('no') }, removeItem: () => { throw new Error('no') } }; return O.recentOrders(bad, now).length === 0 && Array.isArray(O.rememberOrder('SPAAAAAAAAA1', bad, now)) && Array.isArray(O.forgetOrder('SPAAAAAAAAA1', bad, now)) })

  t('the privacy page says what is kept on the device, with the numbers of the code: five orders, sixty days, a day for the pieces', () => O.RECENT_MAX === 5 && O.RECENT_DAYS === 60 && /numbers of your last five orders are kept in your browser for up to 60 days/.test(PRIVACY) && /أرقام آخر خمسة طلبات لك في متصفحك مدة تصل إلى ٦٠ يومًا/.test(PRIVACY) && /kept for up to a day, only to take them out of your bag/.test(PRIVACY) && /مدة تصل إلى يوم/.test(PRIVACY))
  t("WhatsApp: the owner's saved number, the message already written", () => O.whatsappLink({ contact: { whatsapp: '96555501234' } }, 'Order SP1 help') === 'https://wa.me/96555501234?text=Order%20SP1%20help')
  t('WhatsApp: no saved number, no link (never a number typed into the code)', () => O.whatsappLink({ contact: { whatsapp: '' } }, 'x') === null && O.whatsappLink(null, 'x') === null && O.whatsappLink({ contact: {} }, 'x') === null && O.whatsappLink({ contact: { whatsapp: '1234' } }, 'x') === null)
  const ship = { zones: { hawalli: { enabled: true, time_en: ' Tomorrow morning ', time_ar: 'غدًا صباحًا' }, jahra: { enabled: false, time_en: 'Never', time_ar: 'x' }, capital: { enabled: true, time_en: '', time_ar: '' } } }
  t("the delivery time is the owner's own words for the governorate, in the page's language", () => O.deliveryTime(ship, 'hawalli', 'en') === 'Tomorrow morning' && O.deliveryTime(ship, 'hawalli', 'ar') === 'غدًا صباحًا')
  t('no saved delivery time, no delivery time (the page writes none of its own)', () => O.deliveryTime(ship, 'capital', 'en') === '' && O.deliveryTime(ship, 'jahra', 'en') === '' && O.deliveryTime(ship, 'mars', 'en') === '' && O.deliveryTime(null, 'hawalli', 'en') === '' && O.deliveryTime({ zones: { hawalli: { time_en: 24 } } }, 'hawalli', 'en') === '')
  t('a link between order pages says English when the page is English, and nothing in Arabic', () => O.orderPath('/track?id=SP1', 'en') === '/track?id=SP1&lang=en' && O.orderPath('/invoice/SP1', 'en') === '/invoice/SP1?lang=en' && O.orderPath('/track?id=SP1', 'ar') === '/track?id=SP1' && O.orderPath('/track?lang=en&id=SP1', 'en') === '/track?lang=en&id=SP1')
  return out
}

function langRules(D) {
  const out = []
  const t = (name, fn) => out.push([name, safe(fn)])
  const sent = { id: 'SP1A2B3C4D5E', lang: 'en' }
  const R = '/payment/result'
  t('a saved choice outranks the address and the checkout', () => D.detectLang({ saved: 'ar', search: '?lang=en', checkout: 'en' }) === 'ar' && D.detectLang({ saved: 'en', search: '', checkout: 'ar' }) === 'en')
  t('the address outranks the checkout', () => D.detectLang({ search: '?status=error&lang=ar', checkout: 'en' }) === 'ar' && D.detectLang({ search: '?lang=en', checkout: 'ar' }) === 'en')
  t('with neither, the language of the checkout is used', () => D.detectLang({ search: '?status=error&reason=bank_error', checkout: 'en' }) === 'en')
  t('with nothing at all, Arabic', () => D.detectLang({}) === 'ar' && D.detectLang({ checkout: 'de' }) === 'ar' && D.detectLang({ checkout: null }) === 'ar')
  t('the checkout counts on the result page only', () => D.langFromCheckout({ pathname: R, search: '?status=error', sent }) === 'en' && D.langFromCheckout({ pathname: R + '/', search: '', sent }) === 'en'
    && ['/track', '/', '/invoice/SP1A2B3C4D5E', '/payment/result/more', '/shop/payment/result'].every((p) => D.langFromCheckout({ pathname: p, search: '', sent }) === null))
  t('not for a result address that names another order', () => D.langFromCheckout({ pathname: R, search: '?status=success&trackid=SPOTHER00001', sent }) === null && D.langFromCheckout({ pathname: R, search: '?status=error&order=SPOTHER00001', sent }) === null
    && D.langFromCheckout({ pathname: R, search: '?status=success&trackid=sp1a2b3c4d5e', sent }) === 'en' && D.langFromCheckout({ pathname: R, search: '?status=error&order=SP1A2B3C4D5E', sent }) === 'en')
  t("the bank's unreadable answer (an empty trackid) names no order", () => D.langFromCheckout({ pathname: R, search: '?status=review&trackid=&payid=&ref=&reason=invalid_track_id', sent }) === 'en')
  t('no memory, or a memory with no language, is no answer', () => D.langFromCheckout({ pathname: R, search: '', sent: null }) === null && D.langFromCheckout({ pathname: R, search: '', sent: { id: 'SP1A2B3C4D5E', lang: null } }) === null && D.langFromCheckout({ pathname: R, search: '', sent: { id: 'SP1A2B3C4D5E', lang: 'de' } }) === null)
  return out
}

// lib/attempt.js keeps what was sent in the tab (sessionStorage) and, for a day, on the device (localStorage): two
// stand-in stores for Node. `tab()` opens another tab of the same browser: a new session, the same device.
function attemptRules(A) {
  const out = []
  const t = (name, fn) => out.push([name, safe(fn)])
  const put = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
  const fresh = () => { const s = fakeStore(); put('sessionStorage', s); put('localStorage', fakeStore()); return s }
  const tab = () => { const s = fakeStore(); put('sessionStorage', s); return s }
  const items = [{ slug: 'a', size: 'M', fit: 'oversize', qty: 2, price: 9, name: 'x' }, { slug: 'b', qty: 1 }, { slug: 'c', size: 'L', qty: 0 }]
  t('what was sent is kept for this tab: the order, the language, the lines (and nothing else of them)', () => { const s = fresh(); A.rememberSent({ id: 'SP1A2B3C4D5E', lang: 'en', items }); const kept = JSON.parse(s.getItem('sporta.checkout.sent')); const o = A.sentOrder(); return o.id === 'SP1A2B3C4D5E' && o.lang === 'en' && JSON.stringify(kept.lines[0]) === JSON.stringify({ slug: 'a', size: 'M', fit: 'oversize', qty: 2 }) && kept.lines[1].size === null })
  t('the lines are taken ONCE', () => { fresh(); A.rememberSent({ id: 'SP1A2B3C4D5E', lang: 'ar', items }); const first = A.takeSentLines('SP1A2B3C4D5E'); const second = A.takeSentLines('SP1A2B3C4D5E'); return first.length === 2 && first[0].slug === 'a' && first[0].qty === 2 && second === null && A.sentOrder().lang === 'ar' })
  t("another order's page takes nothing and leaves the memory whole", () => { fresh(); A.rememberSent({ id: 'SP1A2B3C4D5E', lang: 'en', items }); return A.takeSentLines('SPOTHER00001') === null && A.takeSentLines('SP1A2B3C4D5E').length === 2 })
  t('a bank that comes back in another tab finds the order there too: its language and its lines, once', () => {
    const first = fresh(); A.rememberSent({ id: 'SP1A2B3C4D5E', lang: 'en', items }); tab()
    const o = A.sentOrder(), lines = A.takeSentLines('SP1A2B3C4D5E'), twice = A.takeSentLines('SP1A2B3C4D5E')
    put('sessionStorage', first) // and back in the tab that sent it
    return o.id === 'SP1A2B3C4D5E' && o.lang === 'en' && lines.length === 2 && twice === null && A.takeSentLines('SP1A2B3C4D5E') === null
  })
  t("this tab's own order is asked first, and keeps its lines when another tab has sent a newer one", () => {
    const first = fresh(); A.rememberSent({ id: 'SPFIRST00001', lang: 'en', items }); tab(); A.rememberSent({ id: 'SPSECOND0002', lang: 'ar', items: [{ slug: 'z', qty: 1 }] }); put('sessionStorage', first)
    return A.sentOrder().id === 'SPFIRST00001' && A.takeSentLines('SPFIRST00001').length === 2 && A.takeSentLines('SPSECOND0002').length === 1
  })
  t('the device keeps it for a day, no longer', () => {
    fresh(); A.rememberSent({ id: 'SP1A2B3C4D5E', lang: 'en', items }); tab()
    const kept = JSON.parse(localStorage.getItem('sporta.checkout.sent')); const aged = (h) => localStorage.setItem('sporta.checkout.sent', JSON.stringify({ ...kept, at: Date.now() - h * 3600000 }))
    aged(23); const day = A.sentOrder()?.id; aged(25)
    return day === 'SP1A2B3C4D5E' && A.sentOrder() === null && A.takeSentLines('SP1A2B3C4D5E') === null
  })
  t("an order sent from Sporta AI carries the chat's draft, and hands it back once for another try; it is gone when the order stands", () => {
    const draft = [{ slug: 'a', name_en: 'A', name_ar: 'ا', image: null, size: 'M', qty: 2 }], id = 'SP1A2B3C4D5E'
    const s = fresh(); put('location', { pathname: '/ai' }); s.setItem('sporta.ai.order', JSON.stringify(draft)); A.rememberSent({ id, lang: 'en', items: [{ slug: 'a', size: 'M', qty: 2 }] })
    const chat = A.sentOrder().chat; s.removeItem('sporta.ai.order') // (the sheet lets it go)
    A.giveDraftBack('SPOTHER00001'); const other = s.getItem('sporta.ai.order'); A.giveDraftBack(id); const back = s.getItem('sporta.ai.order')
    s.setItem('sporta.ai.order', '[{"slug":"b"}]'); A.giveDraftBack(id); const newer = s.getItem('sporta.ai.order')
    const elsewhere = tab(); A.giveDraftBack(id); const there = elsewhere.getItem('sporta.ai.order'); put('sessionStorage', s)
    A.takeSentLines(id); const after = A.sentOrder().chat; put('location', undefined)
    return chat === true && other === null && back === JSON.stringify(draft) && newer === '[{"slug":"b"}]' && there === JSON.stringify(draft) && after === false
  })
  t("an order sent from the checkout carries no draft, whatever the chat holds", () => { const s = fresh(); put('location', { pathname: '/checkout' }); s.setItem('sporta.ai.order', '[{"slug":"a"}]'); A.rememberSent({ id: 'SP1A2B3C4D5E', lang: 'en', items }); const kept = JSON.parse(s.getItem('sporta.checkout.sent')); put('location', undefined); return A.sentOrder().chat === false && kept.draft === undefined })
  t('a browser that blocks its storage is survived', () => {
    const no = { getItem: () => { throw new Error('no') }, setItem: () => { throw new Error('no') }, removeItem: () => { throw new Error('no') } }
    put('sessionStorage', no); put('localStorage', no); A.rememberSent({ id: 'SP1A2B3C4D5E', lang: 'en', items }); const none = A.sentOrder() === null && A.takeSentLines('SP1A2B3C4D5E') === null
    const only = fresh(); put('localStorage', no); A.rememberSent({ id: 'SP1A2B3C4D5E', lang: 'en', items }); return none && only.getItem('sporta.checkout.sent') !== null && A.takeSentLines('SP1A2B3C4D5E').length === 2
  })
  t('anything but English is remembered as Arabic (the default)', () => { fresh(); A.rememberSent({ id: 'SP1A2B3C4D5E', lang: 'fr', items: [] }); return A.sentOrder().lang === 'ar' })
  t('no memory, or a broken one, is null and never a throw', () => { const s = fresh(); const none = A.sentOrder() === null && A.takeSentLines('SP1A2B3C4D5E') === null; s.setItem('sporta.checkout.sent', '{oops'); return none && A.sentOrder() === null && A.takeSentLines('SP1A2B3C4D5E') === null })
  t('attemptIs is true for this tab\'s attempt only', () => { const s = fresh(); s.setItem('sporta.checkout.attempt', JSON.stringify({ fp: 'x', id: 'SP1A2B3C4D5E' })); return A.attemptIs('SP1A2B3C4D5E') === true && A.attemptIs('SPOTHER00001') === false && A.attemptIs('') === false })
  return out
}

const SOURCES = {
  orders: readFileSync(join(SRC_DIR, 'lib/orders.js'), 'utf8'),
  detect: readFileSync(join(SRC_DIR, 'i18n/detectLang.js'), 'utf8'),
  attempt: readFileSync(join(SRC_DIR, 'lib/attempt.js'), 'utf8'),
}
const KUWAIT = readFileSync(join(SRC_DIR, 'lib/kuwait.js'), 'utf8') // orders.js reads Arabic digits with it
const rulesDir = mkdtempSync(join(tmpdir(), 'sporta-orderpages-rules-'))
writeFileSync(join(rulesDir, 'package.json'), '{"type":"module"}\n')
let copies = 0
// A copy of the three files with ONE of them changed in ONE place, imported as a module of its own. null when the
// line to cut is not in the file exactly once (the mutant is then reported as broken, not as green).
async function mutatedCopy(file, from, to) {
  if (SOURCES[file].split(from).length !== 2) return null
  const dir = join(rulesDir, String(++copies))
  mkdirSync(join(dir, 'lib'), { recursive: true }); mkdirSync(join(dir, 'i18n'), { recursive: true })
  const text = (name) => (name === file ? SOURCES[name].replace(from, () => to) : SOURCES[name])
  writeFileSync(join(dir, 'lib/orders.js'), text('orders')); writeFileSync(join(dir, 'lib/attempt.js'), text('attempt')); writeFileSync(join(dir, 'lib/kuwait.js'), KUWAIT); writeFileSync(join(dir, 'i18n/detectLang.js'), text('detect'))
  return import(pathToFileURL(join(dir, { orders: 'lib/orders.js', attempt: 'lib/attempt.js', detect: 'i18n/detectLang.js' }[file])).href)
}

console.log('# A. the rules')
const ATTEMPT = await import(pathToFileURL(join(SRC_DIR, 'lib/attempt.js')).href)
for (const [name, ok] of orderRules(ORDERS)) is(ok, `rule: ${name}`)
for (const [name, ok] of langRules(DETECT)) is(ok, `language: ${name}`)
for (const [name, ok] of attemptRules(ATTEMPT)) is(ok, `the order this browser sent: ${name}`)
{
  const t0 = Date.now()
  const late = await ORDERS.within(new Promise(() => {}), 40, 'fallback')
  const took = Date.now() - t0
  const failed = await ORDERS.within(Promise.reject(new Error('x')), 5000, 'fallback')
  const intime = await ORDERS.within(Promise.resolve('answer'), 5000, 'fallback')
  is(late === 'fallback' && took >= 30 && took < 1500 && failed === 'fallback' && intime === 'answer', 'rule: an answer that is welcome but not needed is waited for only so long, and a failed one is the fallback', [late, took, failed, intime])
}

// [file, what the cut does, the line, what it becomes, the rule that must go red]
const NODE_MUTANTS = [
  ['orders', 'a typed "success" is believed', "  return 'unpaid'\n}", "  return hint === 'success' ? 'paid' : 'unpaid'\n}", '"success" typed over an unpaid card order is "unpaid", never "paid"'],
  ['orders', '"cancelled" in the address claims that no money was taken', "  return 'unpaid'\n}", "  return hint === 'cancelled' ? 'cancelled' : 'unpaid'\n}", 'a card order with no payment is "unpaid" whatever the address says: "no money was taken" is not claimed for it'],
  ['orders', 'a typed "cod" with no order confirms', "if (!id) return 'error'", "if (!id) return hint === 'cod' ? 'cash' : 'error'", '"cod" or "success" typed with no order confirms nothing'],
  ['orders', 'every word of the address is repeated when there is no order', "if (!id) return 'error'", "if (!id) return hint === 'failed' ? hint : 'error'", 'with no order, only "review" is repeated (do not pay again)'],
  ['orders', 'a payment the shop could not look up reads "you can try again"', "const careful = hint === 'review' || (hint === 'error' && NOT_KNOWN.includes(reason))", "const careful = hint === 'review'", 'a payment the shop could not look up is "review" too: the money may be in'],
  ['orders', 'the row outranks "review": a payment the shop could not write down reads "you can try again"', '  if (careful && !cash &&', "  if (careful && (!row || pay === 'review') && !cash &&", '"review" from the bank is kept while the row does not say the money is settled: never "you can try again"'],
  ['orders', '"review" is dropped when the server cannot be asked', '  if (careful && !cash &&', '  if (careful && (row || !id) && !cash &&', '"review" is kept when the server knows no such order, or cannot be asked'],
  ['orders', 'an old "review" address outranks a settled payment', "(!MONEY_SETTLED.includes(pay) || (pay !== 'paid' && AFTER_REFUND.includes(reason)))) return 'review'", "true) return 'review'", 'a settled payment outranks an old "review" address'],
  ['orders', 'a second payment on a refunded order reads "refunded"', " || (pay !== 'paid' && AFTER_REFUND.includes(reason)))) return 'review'", ")) return 'review'", 'a second payment on a refunded order is "review", not "refunded" (KNET says duplicate_capture, T-Pay order_refunded)'],
  ['orders', "T-Pay's word for it is not known", "const AFTER_REFUND = ['duplicate_capture', 'order_refunded']", "const AFTER_REFUND = ['duplicate_capture']", 'a second payment on a refunded order is "review", not "refunded" (KNET says duplicate_capture, T-Pay order_refunded)'],
  ['orders', 'an older cash order marked "failed" reads "the bank did not accept the payment"', "  if (cash && pay === 'failed') return 'stopped'\n", '', 'an older cash order marked "failed" did not happen: "stopped", never "the bank did not accept it"'],
  ['orders', 'the tracker calls it "Payment failed"', "const gone = cash && row?.payment_status === 'failed'", 'const gone = false', 'tracker, an older cash order marked "failed" is "Cancelled": no steps, nothing owed, not "Payment failed"'],
  ['orders', 'no answer reads as "not found"', "if (failed) return 'unchecked'", "if (failed) return 'notfound'", 'no answer from the server is "unchecked": not "notfound", not "paid"'],
  ['orders', "the address outranks the bank's word", "if (word) return word.startsWith('CANCEL') ? 'cancelled' : 'failed'", "if (word && !hint) return word.startsWith('CANCEL') ? 'cancelled' : 'failed'", "a payment not taken: the bank's own word decides declined or cancelled"],
  ['orders', 'a failed payment takes any word from the address', "return hint === 'cancelled' ? 'cancelled' : 'failed'\n  }", "return hint === 'cancelled' ? 'cancelled' : hint === 'success' ? 'paid' : 'failed'\n  }", "without the bank's word the address may only choose between the two \"nothing was taken\" sentences"],
  ['orders', 'a cancelled order still reads as confirmed', "  if (row.fulfilment_status === 'cancelled' && (pay === 'paid' || pay === 'pending')) return 'stopped'\n", '', 'an order the shop cancelled is "stopped", cash or card'],
  ['orders', 'a cancelled order that was paid reads as "confirmed and paid"', "(pay === 'paid' || pay === 'pending')) return 'stopped'", "pay === 'pending') return 'stopped'", 'an order the shop cancelled after it was paid is "stopped" too, never "confirmed and paid"'],
  ['orders', 'any cancelled order is "stopped", whatever its payment did', "(pay === 'paid' || pay === 'pending')) return 'stopped'", "pay !== 'x') return 'stopped'", 'a cancelled order keeps the word of its payment when that failed, is being checked or was given back'],
  ['orders', 'a cash order is judged by the address', "  if (cash) return 'cash'", "  if (cash && hint !== 'failed') return 'cash'", 'a cash order that stands is "cash", whatever the address says'],
  ['orders', 'a payment being checked "stands"', "export const orderStands = (kind) => kind === 'cash' || kind === 'paid'", "export const orderStands = (kind) => kind === 'cash' || kind === 'paid' || kind === 'review'", 'only "cash" and "paid" stand'],
  ['orders', 'only white space is cleaned from a number', ".replace(/[^A-Za-z0-9._-]/g, '')", ".replace(/\\s/g, '')", 'a pasted number is cleaned: invisible marks, spaces, case, the full stop after it'],
  ['orders', 'the full stop after a pasted number stays', ".replace(/[._-]+$/, '').toUpperCase()", '.toUpperCase()', 'a pasted number is cleaned: invisible marks, spaces, case, the full stop after it'],
  ['orders', 'Arabic digits are thrown away', 'return toAsciiDigits(value).replace(', "return String(value ?? '').replace(", 'digits typed on an Arabic keyboard are digits'],
  ['orders', 'a hyphen inside a number is thrown away', ".replace(/[^A-Za-z0-9._-]/g, '')", ".replace(/[^A-Za-z0-9]/g, '')", 'a hyphen inside a number is kept, and the number without it is asked for second'],
  ['orders', 'the number without its hyphen is never asked for', 'return bare === id ? [id] : [id, bare]', 'return [id]', 'a hyphen inside a number is kept, and the number without it is asked for second'],
  ['orders', 'a number is not cut at 30', '.slice(0, 30).replace(', '.replace(', 'an order number is 30 characters at most'],
  ['orders', 'money is added as floating point', 'const fils = (v) => Math.round(Number(v ?? 0) * 1000)', 'const fils = (v) => Number(v ?? 0) * 1000', 'money is added in whole fils (1.019 + 3.012 is 4.031)'],
  ['orders', 'rows are printed whether or not they add up', 'const adds = lines.length > 0 && linesSum === subtotal && subtotal - discount + delivery === total', 'const adds = lines.length > 0', 'rows that do not add up to the total are not printed'],
  ['orders', 'rows are printed for an order with no lines', 'const adds = lines.length > 0 && linesSum === subtotal && subtotal - discount + delivery === total', 'const adds = subtotal - discount + delivery === total', 'an order with no lines shows its total alone'],
  ['orders', 'a delivered cash order is still "to pay the driver"', "const due = cash && pay !== 'paid' && moving && note !== 'delivered'", "const due = cash && pay !== 'paid' && moving", 'tracker, delivered but cash not yet recorded: still nothing "to pay the driver"'],
  ['orders', 'a cancelled order still shows its steps', "else if (ful === 'cancelled') note = pay === 'paid' ? 'cancelledPaid' : 'cancelled'", "else if (ful === 'never') note = 'cancelled'", 'tracker, a cancelled order: explained, no steps, nothing owed, no returns'],
  ['orders', 'a cancelled cash order is badged "Cash on delivery"', "ful === 'cancelled' ? 'cancelled' : cash ? 'cash' : 'unpaid'", "cash ? 'cash' : 'unpaid'", 'tracker, a cancelled cash order is "Cancelled", not "Cash on delivery"'],
  ['orders', 'a cancelled paid order is told "nothing to pay" and no more', "note = pay === 'paid' ? 'cancelledPaid' : 'cancelled'", "note = 'cancelled'", 'tracker, a cancelled order that was paid: "Paid", and told to ask about the refund'],
  ['orders', 'an unpaid card order shows delivery steps', "else if (pay !== 'paid' && !cash) note = 'unpaid'", "else if (pay === 'never') note = 'unpaid'", 'tracker, a card order nobody paid: no steps, "not paid"'],
  ['orders', 'a step to come carries a time', 'at: i <= current ? (when[status] ?? null) : null,', 'at: when[status] ?? when.unfulfilled ?? null,', 'tracker, on its way: reached steps carry their time, steps to come carry none'],
  ['orders', 'returns are offered before delivery', "delivered: note === 'delivered' }", 'delivered: moving }', 'tracker, a new cash order: first step now, the rest to come, the total is owed in cash'],
  ['orders', 'returns are offered for ever after delivery', '  return now - when <= days * 86400000', '  return true', "returns: offered while the owner's window is open, counted from the delivery (server time is UTC)"],
  ['orders', 'the delivery time is read as the device\'s own time zone', "Date.parse(`${String(at).trim().replace(' ', 'T')}Z`)", "Date.parse(String(at).trim().replace(' ', 'T')) - 3 * 3600000", "returns: offered while the owner's window is open, counted from the delivery (server time is UTC)"],
  ['orders', 'returns are offered though the owner switched them off', "  if (policy.allow_return === false && policy.allow_exchange === false) return false\n", '', 'returns: never before delivery, and not when the owner has switched both ways off'],
  ['orders', 'returns are offered before delivery (the window alone decides)', '  if (!view?.delivered) return false\n', '', 'returns: never before delivery, and not when the owner has switched both ways off'],
  ['orders', 'no policy, no returns link', '  if (!policy) return true\n', '  if (!policy) return false\n', 'returns: without the policy, or without a delivery time, the returns page is left to decide'],
  ['orders', 'a longer list of recent orders is read whole', 'return out.sort((a, b) => b.at - a.at).slice(0, RECENT_MAX)', 'return out.sort((a, b) => b.at - a.at)', 'recent orders: five are kept, and five are read from a longer list'],
  ['orders', 'the recent orders are not sorted', 'return out.sort((a, b) => b.at - a.at).slice(0, RECENT_MAX)', 'return out.slice(0, RECENT_MAX)', 'recent orders: five are kept, and five are read from a longer list'],
  ['orders', 'the list is kept longer than the privacy page says', 'export const RECENT_DAYS = 60', 'export const RECENT_DAYS = 365', 'the privacy page says what is kept on the device, with the numbers of the code: five orders, sixty days, a day for the pieces'],
  ['orders', 'an old entry is kept for ever', '|| now - at > RECENT_DAYS * 86400000) continue', ') continue', 'recent orders: an entry is dropped after 60 days'],
  ['orders', 'forgetting one order empties the list', 'return writeRecent(store, recentOrders(store, now).filter((e) => e.id !== clean))', 'return writeRecent(store, [])', 'recent orders: one can be removed, and only that one; the last one removes the list'],
  ['orders', 'WhatsApp falls back to a number typed into the code', "return /^\\d{8,15}$/.test(n) ? `https://wa.me/${n}?text=${encodeURIComponent(String(text ?? ''))}` : null", "return `https://wa.me/${/^\\d{8,15}$/.test(n) ? n : '96500000000'}?text=${encodeURIComponent(String(text ?? ''))}`", 'WhatsApp: no saved number, no link (never a number typed into the code)'],
  ['orders', 'the page writes a delivery time of its own', "return typeof text === 'string' ? text.trim().slice(0, 120) : ''", "return typeof text === 'string' && text.trim() ? text.trim().slice(0, 120) : 'Within 24 hours'", 'no saved delivery time, no delivery time (the page writes none of its own)'],
  ['orders', 'a link between order pages drops the language', "if (lang !== 'en' || /[?&]lang=/.test(to)) return to", 'if (lang) return to', 'a link between order pages says English when the page is English, and nothing in Arabic'],
  ['detect', 'the checkout outranks a saved choice', '  if (SUPPORTED.has(saved)) return saved\n\n  const fromUrl', '  if (SUPPORTED.has(checkout)) return checkout\n  if (SUPPORTED.has(saved)) return saved\n\n  const fromUrl', 'a saved choice outranks the address and the checkout'],
  ['detect', 'the checkout outranks the address', '  const fromUrl = langFromQuery(search)\n  if (fromUrl) return fromUrl\n', '  if (SUPPORTED.has(checkout)) return checkout\n  const fromUrl = langFromQuery(search)\n  if (fromUrl) return fromUrl\n', 'the address outranks the checkout'],
  ['detect', 'the checkout is forgotten', '  if (SUPPORTED.has(checkout)) return checkout\n', '', 'with neither, the language of the checkout is used'],
  ['detect', 'the checkout is used on every page', "  if (!/^\\/payment\\/result\\/?$/.test(String(pathname))) return null\n", '', 'the checkout counts on the result page only'],
  ['detect', 'the checkout is used for any order', '  if (named && named.toUpperCase() !== String(sent.id).toUpperCase()) return null\n', '', 'not for a result address that names another order'],
  ['attempt', 'the lines can be taken twice', '  if (copies.filter((c) => sentWrite(c.store, { id, lang, at })).length !== copies.length) return null\n', '', 'the lines are taken ONCE'],
  ['attempt', "another order's page takes the lines", ".filter((c) => c.s?.id === trackId)", '.filter((c) => c.s)', "another order's page takes nothing and leaves the memory whole"],
  ['attempt', 'the device keeps nothing: a bank that comes back in another tab finds no order', '  sentWrite(DEVICE, sent)\n', '', 'a bank that comes back in another tab finds the order there too: its language and its lines, once'],
  ['attempt', 'lines taken in another tab are taken again in the first', 'if (!copies.length || copies.some((c) => !Array.isArray(c.s.lines))) return null', 'if (!copies.length || !Array.isArray(copies[0].s.lines)) return null', 'a bank that comes back in another tab finds the order there too: its language and its lines, once'],
  ['attempt', "the device's newer order is asked before this tab's own", 'const s = sentRead(TAB) ?? sentRead(DEVICE)', 'const s = sentRead(DEVICE) ?? sentRead(TAB)', "this tab's own order is asked first, and keeps its lines when another tab has sent a newer one"],
  ['attempt', "the chat's draft is not kept with its order", '    ...(draft ? { draft } : {}),\n', '', "an order sent from Sporta AI carries the chat's draft, and hands it back once for another try; it is gone when the order stands"],
  ['attempt', 'a draft begun since is written over', 'if (s && !TAB().getItem(CHAT_DRAFT))', 'if (s)', "an order sent from Sporta AI carries the chat's draft, and hands it back once for another try; it is gone when the order stands"],
  ['attempt', 'an order from the checkout carries the chat\'s draft', "    if (!/^\\/ai\\/?$/.test(location.pathname)) return null\n", '', 'an order sent from the checkout carries no draft, whatever the chat holds'],
  ['attempt', 'the device keeps an order for ever', '    if (store === DEVICE && !(Date.now() - Number(s.at) < SENT_MS)) return null\n', '', 'the device keeps it for a day, no longer'],
]
const TABLES = { orders: orderRules, detect: langRules, attempt: attemptRules }
for (const [file, what, from, to, ...rules] of NODE_MUTANTS) {
  const mod = await mutatedCopy(file, from, to)
  if (!mod) { is(false, `MUTANT ${what}: its rule goes red`, 'the line to cut is not in the file exactly once'); continue }
  const table = TABLES[file](mod)
  const red = rules.filter((r) => table.some(([name, ok]) => name === r && !ok))
  is(red.length === rules.length, `MUTANT ${what}: its rule goes red`, red.length === rules.length ? '' : `still green: ${rules.filter((r) => !red.includes(r)).join(' | ')}`)
}
rmSync(rulesDir, { recursive: true, force: true })

// The wiring: a second build in which each cut is ONE changed line behind a switch. A line that is not found exactly
// once fails the suite (a mutant that cuts nothing proves nothing).
const SWITCHES = [
  ['/src/lib/orders.js', "  return 'unpaid'\n}", "  return globalThis.__opm === 'address-believed' && hint === 'success' ? 'paid' : 'unpaid'\n}"],
  ['/src/lib/orders.js', "if (!id) return 'error'", "if (!id) return globalThis.__opm === 'cod-believed' && hint === 'cod' ? 'cash' : 'error'"],
  ['/src/lib/orders.js', '  if (careful && !cash &&', "  if (careful && !(globalThis.__opm === 'row-wins' && row) && !cash &&"],
  ['/src/lib/orders.js', "  if (cash && pay === 'failed') return 'stopped'", "  if (cash && pay === 'failed' && globalThis.__opm !== 'cash-failed') return 'stopped'"],
  ['/src/lib/orders.js', 'return toAsciiDigits(value).replace(', "return globalThis.__opm === 'no-clean' ? String(value ?? '').trim() : toAsciiDigits(value).replace("],
  ['/src/lib/orders.js', 'const adds = lines.length > 0 && linesSum === subtotal && subtotal - discount + delivery === total', "const adds = globalThis.__opm === 'adds' || (lines.length > 0 && linesSum === subtotal && subtotal - discount + delivery === total)"],
  ['/src/lib/orders.js', "const n = String(content?.contact?.whatsapp ?? '').replace(/\\D/g, '')", "const n = String(content?.contact?.whatsapp ?? '').replace(/\\D/g, '') || (globalThis.__opm === 'typed-wa' ? '96500000000' : '')"],
  ['/src/lib/orders.js', "return typeof text === 'string' ? text.trim().slice(0, 120) : ''", "return globalThis.__opm === 'no-time' ? '' : globalThis.__opm === 'own-time' && !(typeof text === 'string' && text.trim()) ? 'Within 24 hours' : typeof text === 'string' ? text.trim().slice(0, 120) : ''"],
  ['/src/lib/orders.js', "if (lang !== 'en' || /[?&]lang=/.test(to)) return to", "if (globalThis.__opm === 'no-lang-link' || lang !== 'en' || /[?&]lang=/.test(to)) return to"],
  ['/src/lib/attempt.js', '  if (copies.filter((c) => sentWrite(c.store, { id, lang, at })).length !== copies.length) return null', "  if (globalThis.__opm !== 'lines-twice' && copies.filter((c) => sentWrite(c.store, { id, lang, at })).length !== copies.length) return null"],
  ['/src/lib/attempt.js', '  sentWrite(DEVICE, sent)', "  if (globalThis.__opm !== 'tab-only') sentWrite(DEVICE, sent)"],
  ['/src/lib/checkout.js', '  rememberSent({ id: data.track_id, lang, items })', "  if (globalThis.__opm !== 'no-memory') rememberSent({ id: data.track_id, lang, items })"],
  ['/src/lib/backend.js', "  if (!res.ok) throw new Error(`http_${res.status}`)\n  return res.json()", "  if (!res.ok && globalThis.__opm === 'refusal-null') return null\n  if (!res.ok) throw new Error(`http_${res.status}`)\n  return res.json()"],
  ['/src/lib/backend.js', 'if (!d && contentOnce === asked) contentOnce = null', "if (!d && contentOnce === asked && globalThis.__opm !== 'keep-failed-content') contentOnce = null"],
  ['/src/main.jsx', '\nadoptLang()\n', "\nif (globalThis.__opm !== 'no-adopt') adoptLang()\n"],
  ['/src/i18n/detectLang.js', '  if (SUPPORTED.has(saved)) return saved\n\n  const fromUrl', "  if (SUPPORTED.has(saved) && !(globalThis.__opm === 'memory-first' && SUPPORTED.has(checkout))) return saved\n\n  const fromUrl"],
  ['/src/i18n/detectLang.js', '  if (named && named.toUpperCase() !== String(sent.id).toUpperCase()) return null', "  if (globalThis.__opm !== 'any-order' && named && named.toUpperCase() !== String(sent.id).toUpperCase()) return null"],
  ['/src/i18n/detectLang.js', "  if (!/^\\/payment\\/result\\/?$/.test(String(pathname))) return null", "  if (globalThis.__opm !== 'any-page' && !/^\\/payment\\/result\\/?$/.test(String(pathname))) return null"],
  ['/src/components/OrderParts.jsx', '<span dir="ltr" data-order-id>{id}</span></p>\n      </div>\n      <button', "<span dir=\"ltr\" data-order-id>{globalThis.__opm === 'marks' ? `\\u2066${id}\\u2069` : id}</span></p>\n      </div>\n      <button"],
  ['/src/components/OrderParts.jsx', 'const ok = await copyText(id)', "const ok = await copyText(globalThis.__opm === 'copy-marks' ? `\\u2066${id}\\u2069` : id)"],
  ['/src/components/OrderParts.jsx', "const ok = document.execCommand('copy')", "const ok = globalThis.__opm === 'no-fallback' ? false : document.execCommand('copy')"],
  ['/src/components/OrderParts.jsx', "setState(ok ? 'copied' : 'failed')", "setState(ok || globalThis.__opm === 'always-copied' ? 'copied' : 'failed')"],
  ['/src/components/OrderParts.jsx', 'const total = inv ? m.total : Number(amount ?? 0)', "const total = inv || globalThis.__opm === 'inv-only' ? m.total : Number(amount ?? 0)"],
  ['/src/components/OrderParts.jsx', "{t.result.to}{' '}", "{globalThis.__opm === 'name' ? inv.customer_name : ''}{t.result.to}{' '}"],
  ['/src/pages/PaymentResult.jsx', '} else if (attemptIs(id) && sentOrder()?.id !== id) {', "} else if ((attemptIs(id) && (sentOrder()?.id !== id || globalThis.__opm === 'clear-again')) || globalThis.__opm === 'foreign-bag') {"],
  ['/src/pages/PaymentResult.jsx', 'useState(sentOrder)', "useState(() => (globalThis.__opm === 'no-sent-id' ? null : sentOrder()))"],
  ['/src/pages/PaymentResult.jsx', "const chat = Boolean(sent?.chat) && sent.id === id", "const chat = globalThis.__opm !== 'to-the-bag' && Boolean(sent?.chat) && sent.id === id"],
  ['/src/lib/attempt.js', "if (s && !TAB().getItem(CHAT_DRAFT))", "if (globalThis.__opm !== 'no-draft' && s && !TAB().getItem(CHAT_DRAFT))"],
  ['/src/pages/PaymentResult.jsx', "    page.current?.focus()\n    setRound((r) => r + 1)", "    if (globalThis.__opm !== 'drop-focus') page.current?.focus()\n    setRound((r) => r + 1)"],
  ['/src/pages/PaymentResult.jsx', '{(stands || held) && <Link to={trackTo}', "{(stands || held || (globalThis.__opm === 'review-track' && kind === 'review')) && <Link to={trackTo}"],
  ['/src/pages/PaymentResult.jsx', "{row?.receipt && (kind !== 'review' || held) && <Receipt", "{row?.receipt && (kind !== 'review' || held || globalThis.__opm === 'other-receipt') && <Receipt"],
  ['/src/pages/PaymentResult.jsx', 'if (hit) cart.setQty(hit.key, hit.qty - l.qty)', "if (globalThis.__opm === 'whole-bag') cart.clear(); else if (hit) cart.setQty(hit.key, hit.qty - l.qty)"],
  ['/src/pages/PaymentResult.jsx', 'if (lines) rememberOrder(id)', "if (lines || globalThis.__opm === 'remember-all' || (globalThis.__opm === 'remember-again' && (sessionStorage.getItem('sporta.checkout.sent') || '').includes(id))) rememberOrder(id)"],
  ['/src/pages/PaymentResult.jsx', "if (orderStands(kind) || kind === 'stopped' || closed) clearAttemptIf(id)", "if (globalThis.__opm !== 'keep-attempt' && (orderStands(kind) || (kind === 'stopped' && globalThis.__opm !== 'keep-stopped') || closed)) clearAttemptIf(id)"],
  ['/src/pages/PaymentResult.jsx', "const closed = kind !== 'review' && ready.row && ready.row.payment_status !== 'pending'", "const closed = (kind !== 'review' || globalThis.__opm === 'review-ends') && ready.row && ready.row.payment_status !== 'pending'"],
  ['/src/pages/PaymentResult.jsx', "      : kind === 'paid' && cash ? R.paidCash : words.msg", "      : kind === 'paid' && cash && globalThis.__opm !== 'card-words' ? R.paidCash : words.msg"],
  ['/src/pages/PaymentResult.jsx', "    const theirs = JSON.parse(sessionStorage.getItem('sporta.rcpt') || 'null')", "    const theirs = globalThis.__opm === 'no-stash' ? null : JSON.parse(sessionStorage.getItem('sporta.rcpt') || 'null')"],
  ['/src/pages/PaymentResult.jsx', "    if (params.has('k')) {", "    if (params.has('k') && globalThis.__opm !== 'keep-k') {"],
  ['/src/pages/PaymentResult.jsx', '      const [s, inv, content, shipping] = await Promise.all([status, invoice, within(phpContent(), 4000, null), within(phpShipping(), 4000, null)])', "      if (globalThis.__opm === 'pieces') { const first = await status; if (alive) setAnswer({ for: want, row: first.row ?? null, failed: Boolean(first.failed), inv: null, content: null, shipping: null }) }\n      const [s, inv, content, shipping] = await Promise.all([status, invoice, globalThis.__opm === 'wait-content' ? phpContent() : within(phpContent(), 4000, null), within(phpShipping(), 4000, null)])"],
  ['/src/pages/PaymentResult.jsx', '? within(phpOrderStatus(id, key).then((row) => ({ row }), () => ({ failed: true })), 12000, { failed: true })', "? within(phpOrderStatus(id, key).then((row) => ({ row }), () => ({ failed: true })), globalThis.__opm === 'wait-status' ? 600000 : 12000, { failed: true })"],
  ['/src/pages/TrackOrder.jsx', 'const contact = within(phpContent(), 4000, null)', "const contact = within(phpContent(), globalThis.__opm === 'wait-content' ? 600000 : 4000, null)"],
  ['/src/pages/TrackOrder.jsx', 'within(phpOrderStatus(form).then((row) => ({ row }), () => ({ failed: true })), 12000, { failed: true }),', "within(phpOrderStatus(form).then((row) => ({ row }), () => ({ failed: true })), globalThis.__opm === 'wait-status' ? 600000 : 12000, { failed: true }),"],
  ['/src/lib/backend.js', "const keyArg = (key) => (/^", "const keyArg = (key) => (globalThis.__opm === 'any-key' && key ? `&k=${encodeURIComponent(key)}` : /^"],
  ['/src/lib/backend.js', 'categoriesOnce = phpContent()', "categoriesOnce = (globalThis.__opm === 'content-twice' ? phpGet('content') : phpContent())"],
  ['/src/pages/PaymentResult.jsx', "const fresh = stands && view.note === 'unfulfilled'", "const fresh = stands && (view.note === 'unfulfilled' || globalThis.__opm === 'stale-next')"],
  ['/src/pages/PaymentResult.jsx', "const settled = kind !== 'review'", "const settled = kind !== 'review' || globalThis.__opm === 'review-approved'"],
  ['/src/pages/PaymentResult.jsx', "const retry = kind === 'failed' || kind === 'cancelled' || kind === 'error'", "const retry = kind === 'failed' || kind === 'cancelled' || kind === 'error' || (globalThis.__opm === 'review-retry' && kind === 'review')"],
  ['/src/pages/PaymentResult.jsx', 'const trackTo = orderPath(`/track?id=${encodeURIComponent(shown)}`, lang)', "const trackTo = orderPath(globalThis.__opm === 'bare-track' ? '/track' : `/track?id=${encodeURIComponent(shown)}`, lang)"],
  ['/src/pages/PaymentResult.jsx', '<Sentence text={R.steps.payCash} amount={formatKWD(amount, lang)} />', "<Sentence text={R.steps.payCash} amount={formatKWD(globalThis.__opm === 'due-subtotal' ? inv?.subtotal : amount, lang)} />"],
  ['/src/pages/TrackOrder.jsx', "const asked = orderInAddress(params, ['id', 'trackid'])", "const asked = orderInAddress(params, globalThis.__opm === 'no-id' ? ['trackid'] : globalThis.__opm === 'no-trackid' ? ['id'] : ['id', 'trackid'])"],
  ['/src/pages/TrackOrder.jsx', '            {found.inv && (', "            {(found.inv || globalThis.__opm === 'summary-always') && ("],
  ['/src/pages/TrackOrder.jsx', '        if (mine !== ticket.current) return\n        if (s.failed || s.row) break', "        if (mine !== ticket.current && globalThis.__opm !== 'no-ticket') return\n        if (s.failed || s.row) break"],
  ['/src/pages/TrackOrder.jsx', '      const content = await contact\n      if (mine !== ticket.current) return', "      const content = await contact\n      if (mine !== ticket.current && globalThis.__opm !== 'no-ticket') return"],
  ['/src/pages/TrackOrder.jsx', 'for (form of orderForms(asked)) {', "for (form of globalThis.__opm === 'one-form' ? [asked] : orderForms(asked)) {"],
  ['/src/pages/TrackOrder.jsx', "    next.delete('lang')", "    if (globalThis.__opm !== 'keep-lang') next.delete('lang')"],
  ['/src/pages/TrackOrder.jsx', "    next.delete('trackid')", "    if (globalThis.__opm !== 'keep-trackid') next.delete('trackid')"],
  ['/src/pages/TrackOrder.jsx', 'const returnsWord = policy && policy.allow_return === false', "const returnsWord = globalThis.__opm === 'both-words' ? t.track.returns : policy && policy.allow_return === false"],
  ['/src/pages/TrackOrder.jsx', "whatsappLink(state.content, t.track.waText.replace('{id}', state.id))", "whatsappLink(state.content, globalThis.__opm === 'wa-payment' ? R.waTextBare : t.track.waText.replace('{id}', state.id))"],
  ['/src/pages/TrackOrder.jsx', '    result.current?.focus()', "    if (globalThis.__opm !== 'drop-focus') result.current?.focus()"],
  ['/src/pages/TrackOrder.jsx', '      box.current?.focus()', "      if (globalThis.__opm !== 'drop-focus') box.current?.focus()"],
  ['/src/pages/TrackOrder.jsx', ';(left[Math.min(n, left.length - 1)] ?? page.current)?.focus()', ";(globalThis.__opm === 'drop-focus' ? null : left[Math.min(n, left.length - 1)] ?? page.current)?.focus()"],
  ['/src/pages/TrackOrder.jsx', "    setId(asked)\n    setState({ status: 'loading', id: asked })", "    setId(globalThis.__opm === 'empty-box' ? '' : asked)\n    setState({ status: 'loading', id: asked })"],
  ['/src/pages/TrackOrder.jsx', "const at = s.at ? formatServerDateTime(s.at, lang, '') : ''", "const at = s.at ? (globalThis.__opm === 'utc' ? String(s.at).slice(0, 16) : formatServerDateTime(s.at, lang, '')) : ''"],
  ['/src/pages/TrackOrder.jsx', "{returnsOpen(view, policy) && <Link to={orderPath('/returns', lang)}", "{(returnsOpen(view, policy) || globalThis.__opm === 'returns-always') && <Link to={orderPath('/returns', lang)}"],
  ['/src/pages/Invoice.jsx', 'data-invoice-date className="whitespace-nowrap tabular-nums">{ltr(kuwaitSheetTime(inv.placed_at))}', "data-invoice-date className=\"whitespace-nowrap tabular-nums\">{ltr(globalThis.__opm === 'inv-utc' ? String(inv.placed_at).slice(0, 16).replace('T', ' ') : kuwaitSheetTime(inv.placed_at))}"],
  ['/src/pages/Invoice.jsx', 'page.current?.focus(); setState(', "if (globalThis.__opm !== 'drop-focus') page.current?.focus(); setState("],
  ['/src/pages/Invoice.jsx', 'const bare = items.length === 0 && orderMoney(inv).total > 0', "const bare = globalThis.__opm !== 'inv-rows' && items.length === 0 && orderMoney(inv).total > 0"],
]
{
  // each line the mutation build cuts is in its file exactly once (said here, before anything is built)
  const missing = SWITCHES.filter(([path, from]) => readFileSync(join(SRC_DIR, '..', path), 'utf8').split(from).length !== 2).map(([path, from]) => `${path}: ${from.slice(0, 60)}`)
  is(missing.length === 0, `the ${SWITCHES.length} lines the mutation build cuts are each in their file exactly once`, missing.join(' | '))
}
// the names of the switches; which of them a mutant has turned on is noted where a tab is opened
const WIRED = new Set(SWITCHES.flatMap(([, , to]) => [...to.matchAll(/__opm [!=]== '([a-z-]+)'/g)].map((m) => m[1])))
const turnedOn = new Set()

if (ONLY === 'rules') { console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0) }

// =====================================================================================================================
// B. A BUILD OF THIS TREE, A PRIVATE SHOP, A BANK
// =====================================================================================================================
const { chromium } = await import('playwright')
const { startRig, freePort, KNET_KEY, WEB } = await import('./lib/race-rig.mjs')

const out = mkdtempSync(join(tmpdir(), 'sporta-orderpages-'))
execFileSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'], { cwd: WEB, stdio: 'inherit' })
const rig = await startRig({ workers: 8 })
if (rig.skip) { console.log(`${rig.broken ? 'NOT RUN' : 'SKIP'} order-pages-1223: ${rig.skip}`); rmSync(out, { recursive: true, force: true }); process.exit(rig.broken ? 1 : 0) }
const SITE = rig.SITE
// The payment endpoints are on the shop's own host here (the build's default is the live site's address).
const stage = (dir) => {
  cpSync(dir, rig.STAGE, { recursive: true })
  for (const f of OVERLAY ? readdirSync(OVERLAY) : []) { if (!['index.html', 'sw.js', 'config.js'].includes(f) && statSync(join(OVERLAY, f)).isFile()) cpSync(join(OVERLAY, f), join(rig.STAGE, f)) }
  writeFileSync(join(rig.STAGE, 'config.js'), "window.SPORTA_CONFIG = { payBaseUrl: '/knet', cbkBaseUrl: '/pay', phpApiUrl: '' }\n")
}
stage(out)

// THE BANK. The page KNET would show, with one link per way a payment can end. It speaks the Tranportal protocol the
// shop's own PHP speaks: it decrypts the request, posts the encrypted answer to the shop's callback (server to
// server), and sends the browser to the address the shop replies with.
const kdec = (hex) => { const d = crypto.createDecipheriv('aes-128-cbc', KNET_KEY, KNET_KEY); return Buffer.concat([d.update(Buffer.from(hex, 'hex')), d.final()]).toString('utf8') }
const kenc = (plain) => { const c = crypto.createCipheriv('aes-128-cbc', KNET_KEY, KNET_KEY); return Buffer.concat([c.update(plain, 'utf8'), c.final()]).toString('hex').toUpperCase() }
const fields = (plain) => Object.fromEntries(plain.split('&').filter(Boolean).map((p) => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)]).filter(([k]) => k))
const BANK_PORT = await freePort(Number(process.env.ORDER_PAGES_BANK_PORT_FROM || 9300))
const bankLog = []
// One answer of the bank, posted to the shop's callback server to server (KNET's way). The shop replies with one line,
// REDIRECT=<address>: where the bank must send the shopper. That address is what is returned.
async function bankAnswers(responseURL, reply) {
  const body = reply === null ? 'trandata=' + 'AB'.repeat(48) : 'trandata=' + kenc(Object.entries(reply).map(([k, v]) => `${k}=${v}`).join('&'))
  const r = await fetch(responseURL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Forwarded-Proto': 'https' }, body, redirect: 'manual' })
  const text = await r.text()
  return /REDIRECT=(\S+)/.exec(text)?.[1] ?? r.headers.get('location') ?? ''
}
const bankReply = (trackid, result, amt, more = {}) => ({ paymentid: '100202' + crypto.randomInt(100000, 999999), result, auth: result === 'CAPTURED' ? 'B35434' : '', ref: '90890' + crypto.randomInt(10000, 99999),
  tranid: String(crypto.randomInt(1000000000, 9999999999)), postdate: '1223', trackid, udf5: '', amt, authRespCode: result === 'CAPTURED' ? '00' : '05', ...more })
const bank = http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://127.0.0.1:${BANK_PORT}`)
  try {
    if (u.pathname === '/kpg/PaymentHTTP.htm') {
      const td = u.searchParams.get('trandata') ?? ''
      const f = fields(kdec(td))
      bankLog.push({ at: 'start', trackid: f.trackid, amt: f.amt, langid: f.langid })
      const link = (o, label) => `<p><a id="${o}" href="/kpg/finish?o=${o}&td=${td}">${label}</a></p>`
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(`<!doctype html><title>TEST BANK</title><h1>TEST BANK</h1><p id="amt">${f.amt}</p><p id="track">${f.trackid}</p>`
        + link('captured', 'Pay') + link('notcaptured', 'Decline') + link('canceled', 'Cancel') + link('underpaid', 'Pay the wrong amount')
        + link('errorleg', 'Refuse to start (naming the order)') + link('errorbare', 'Refuse to start (naming nothing)') + link('garbage', 'Answer with something the shop cannot read'))
      return
    }
    if (u.pathname === '/kpg/finish') {
      const f = fields(kdec(u.searchParams.get('td') ?? ''))
      const o = u.searchParams.get('o')
      if (o === 'errorleg' || o === 'errorbare') {
        const q = new URLSearchParams({ Error: 'IPAY0100045', ErrorText: 'Problem occured during transaction', ...(o === 'errorleg' ? { trackid: f.trackid, paymentid: '100202999111' } : {}) })
        bankLog.push({ at: 'refused', o, trackid: f.trackid })
        res.writeHead(302, { Location: `${f.errorURL}?${q}` }); res.end(); return
      }
      const result = { captured: 'CAPTURED', underpaid: 'CAPTURED', notcaptured: 'NOT CAPTURED', canceled: 'CANCELED' }[o] ?? 'CAPTURED'
      const reply = bankReply(f.trackid, result, o === 'underpaid' ? '0.100' : f.amt, { udf5: f.udf5 ?? '' })
      const landing = await bankAnswers(f.responseURL, o === 'garbage' ? null : reply)
      bankLog.push({ at: 'answered', o, trackid: f.trackid, paymentid: reply.paymentid, ref: reply.ref, tranid: reply.tranid, landing })
      res.writeHead(302, { Location: landing }); res.end(); return
    }
    res.writeHead(404); res.end('no')
  } catch (e) { bankLog.push({ at: 'error', e: String(e) }); res.writeHead(500); res.end(String(e)) }
})
await new Promise((r) => bank.listen(BANK_PORT, '127.0.0.1', r))

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
const mutants = []
const mutant = (name, run) => mutants.push({ name, run })
if (SHOTS) mkdirSync(SHOTS, { recursive: true })

try {
  // ---------- the shop's settings and its orders
  rig.rewriteApiConfig({ order_cooldown_seconds: 0, hide_products_without_photo: false, hide_products_without_sku: false })
  rig.rewriteKnetConfig({ test_url: `http://127.0.0.1:${BANK_PORT}/kpg/PaymentHTTP.htm`, response_url: `${SITE}/knet/callback.php`, error_url: `${SITE}/knet/callback.php`, result_page_url: `${SITE}/payment/result`, callback_response: 'auto', trusted_proxy_ips: ['127.0.0.1'] })
  rig.rewritePayConfig({ return_url: `${SITE}/pay/callback.php`, result_page_url: `${SITE}/payment/result` })
  await rig.adminSignIn()
  await rig.sql('update products set active = 1, sale_price = null, sale_starts_at = null, sale_ends_at = null')
  await rig.sql('update product_variants set stock = 900')
  await rig.sql('delete from discounts')
  await rig.sql("insert into discounts (kind, code, label, type, value, min_order, category, starts_at, ends_at, usage_limit, used_count, active) values ('code','WELCOME10','Welcome 10%','percent',10,0,null,null,null,0,0,1)")
  const WA = '96555501234'
  const TIME = { en: 'Tomorrow before noon', ar: 'غدًا قبل الظهر' }
  const saveContact = async (whatsapp) => { const c = (await rig.admin('content')).body ?? {}; return rig.admin('content_save', { method: 'POST', body: { v: c.v ?? 0, overrides: [], contact: { whatsapp } } }) }
  const savedC = await saveContact(WA)
  const ship0 = (await rig.admin('shipping')).body ?? {}
  const zones = { ...(ship0.zones ?? {}) }
  zones.hawalli = { ...(zones.hawalli ?? {}), enabled: true, time_en: TIME.en, time_ar: TIME.ar }
  zones.capital = { ...(zones.capital ?? {}), enabled: true, time_en: '', time_ar: '' }
  const savedS = await rig.admin('shipping_save', { method: 'POST', body: { v: ship0.v ?? 0, flat_fee_fils: 1000, free_over_fils: 20000, zones } })
  const api = async (route) => { const r = await fetch(`${SITE}/api/api.php?r=${route}`, { headers: { 'X-Forwarded-For': rig.freshIp() } }); return r.json() }
  const pubC = await api('content'), pubS = await api('shipping')
  is(savedC.status === 200 && pubC?.contact?.whatsapp === WA && pubC?.returns?.window_days >= 1 && pubC.returns.window_days <= 60, "setup: the shop's WhatsApp number is saved under Site content; the owner's return window is a number of days", [savedC.status, pubC?.contact, pubC?.returns])
  is(savedS.status === 200 && pubS?.zones?.hawalli?.time_en === TIME.en && !pubS?.zones?.capital?.time_en && pubS.base_fee_fils === 1000 && pubS.free_over_fils === 20000, 'setup: delivery is 1 KWD, free from 20 KWD; one governorate has a delivery time saved and one has none', [savedS.status, JSON.stringify(pubS).slice(0, 240)])

  const pick = (await rig.sql("select p.slug, min(v.size), p.price, p.name_en, p.name_ar from products p join product_variants v on v.slug = p.slug where p.price >= 4 and p.price <= 9 and v.size in ('S','M','L','XL') and p.name_en <> '' and p.name_ar <> '' group by p.slug, p.price, p.name_en, p.name_ar order by p.slug limit 3")).split('\n').map((l) => l.split('\t'))
  if (pick.length < 3) throw new Error('the seed has no three products priced between 4 and 9 KWD')
  const [PA, PB, PC] = pick.map(([slug, size, price, en, ar]) => ({ slug, size, price: Number(price), name: { en, ar } }))
  const bagLine = (p, qty, fit = null) => ({ key: `${p.slug}__${p.size}__${fit ?? '-'}`, slug: p.slug, size: p.size, fit, sku: null, name: p.name, price: p.price, image: '', qty })
  const BUYER = { name: 'Zainab Marafie', area: 'Salmiya', block: '77', street: 'Quince Lane 91', building: '8B' }
  const idOf = async (track) => Number(await rig.one(`select id from orders where track_id='${track}'`))
  const mk = async (track, method, { lang = 'en', items, code, customer = {} } = {}) => {
    const phone = rig.freshPhone()
    const r = await rig.order({ track, items: items ?? [{ slug: PA.slug, size: PA.size, qty: 1 }], method, lang, code, phone, customer: { name: BUYER.name, area: BUYER.area, block: BUYER.block, street: BUYER.street, building: BUYER.building, ...customer } })
    if (r.status !== 200) throw new Error(`order ${track}: ${r.status} ${r.text.slice(0, 200)}`)
    return { ...r.body, phone }
  }
  const moveTo = async (track, steps) => { for (const status of steps) { const r = await rig.admin('fulfilment', { method: 'POST', body: { order_id: await idOf(track), status } }); if (r.status !== 200) throw new Error(`fulfilment ${track} ${status}: ${r.status} ${JSON.stringify(r.body).slice(0, 120)}`) } }
  const big = Math.ceil(21 / PA.price)
  const TWO = [{ slug: PA.slug, size: PA.size, qty: 1, fit: 'oversize' }, { slug: PB.slug, size: PB.size, qty: 1 }]

  const ID = { cash: 'SPCASH0000001', notime: 'SPCASH0000002', paid: 'SPPAID0000001', declined: 'SPDECL0000001', cancelled: 'SPCANC0000001', review: 'SPREVW0000001', unpaid: 'SPPEND0000001',
    long: 'SPLONGLONGLONGLONGLONGLONG0001', lost: 'SPLOST0000001', lost2: 'SPLOST0000002', second: 'SPSCND0000001',
    cashPaid: 'SPCPAD0000001', old: 'SPOLD00000001', oldFailed: 'SPOLD00000002', hyphen: 'SPO-2022-000123', packed: 'SPPACK0000001', shipped: 'SPSHIP0000001', done: 'SPDONE0000001', stopped: 'SPSTOP0000001', paidStopped: 'SPPDST0000001', refunded: 'SPRFND0000001', voided: 'SPVOID0000001', tpay: 'SPTPAY0000001', none: 'SPNOPE0000001' }
  const cashO = await mk(ID.cash, 'cod', { items: TWO, code: 'WELCOME10' })
  await mk(ID.notime, 'cod', { customer: { governorate: 'capital', area: 'Kaifan' } })
  const paidO = await mk(ID.paid, 'knet', { items: [{ slug: PA.slug, size: PA.size, qty: big }] })
  // the bank answers for an order (server to server, as KNET does); what comes back is where the shopper is sent
  const pays = async (track, result, amt, more = {}) => ({ location: await bankAnswers(`${SITE}/knet/callback.php`, bankReply(track, result, typeof amt === 'number' ? amt.toFixed(3) : amt, more)) })
  const CB = {}
  CB.paid = await pays(ID.paid, 'CAPTURED', paidO.amount, { paymentid: '100202555111' })
  const decO = await mk(ID.declined, 'knet')
  CB.declined = await pays(ID.declined, 'NOT CAPTURED', decO.amount)
  const canO = await mk(ID.cancelled, 'knet')
  CB.cancelled = await pays(ID.cancelled, 'CANCELED', canO.amount)
  await mk(ID.review, 'knet')
  CB.review = await pays(ID.review, 'CAPTURED', '0.100')
  await mk(ID.unpaid, 'knet')
  // THE BANK TOOK THE MONEY AND THE SHOP COULD NOT WRITE IT DOWN: the settlement's one UPDATE is made to fail (a column it
  // writes is away for a moment), as it does when the database is busy or gone. The callback answers "review"; the order
  // keeps the word it had: "pending" on a first payment, "failed" on one that had been declined before.
  const lostO = await mk(ID.lost, 'knet')
  const lost2O = await mk(ID.lost2, 'knet'); await pays(ID.lost2, 'NOT CAPTURED', lost2O.amount)
  await rig.sql('alter table orders rename column cbk_receipt to cbk_receipt_away')
  CB.lost = await pays(ID.lost, 'CAPTURED', lostO.amount)
  CB.lost2 = await pays(ID.lost2, 'CAPTURED', lost2O.amount)
  await rig.sql('alter table orders rename column cbk_receipt_away to cbk_receipt')
  // a refunded order, and then a SECOND payment taken on it (the old bank page, opened again)
  const scO = await mk(ID.second, 'knet'); CB.first = await pays(ID.second, 'CAPTURED', scO.amount, { paymentid: '100202700001' })
  await rig.sql(`update orders set payment_status = 'refunded' where track_id = '${ID.second}'`)
  CB.second = await pays(ID.second, 'CAPTURED', scO.amount, { paymentid: '100202700002' })
  // The shop's older orders, as its import left them: a row, no lines, its "subtotal" only its total; a cash order that did
  // not happen carries the word "failed"; and a number may hold a hyphen.
  const older = (track, amount, pay, ful, area, at, done) => rig.sql(`insert into orders (track_id, amount, subtotal, payment_status, payment_method, fulfilment_status, customer_name, customer_phone, customer_governorate, customer_area, created_at, fulfilled_at, paid_at) values ('${track}', ${amount}, ${amount}, '${pay}', 'cod', '${ful}', 'Old Shopper', '99001122', 'capital', '${area}', '${at}', ${done ? `'${done}'` : 'null'}, ${done && pay === 'paid' ? `'${done}'` : 'null'})`)
  await older(ID.old, '12.500', 'paid', 'delivered', 'Kaifan', '2026-09-30 21:57:58', '2026-10-01 09:10:00')
  await older(ID.oldFailed, '9.000', 'failed', 'cancelled', 'Kaifan', '2024-03-05 10:00:00', null)
  await older(ID.hyphen, '7.500', 'paid', 'delivered', 'Kaifan', '2022-05-12 08:30:00', '2022-05-13 09:00:00')
  await mk(ID.long, 'cod')
  await mk(ID.cashPaid, 'cod'); await rig.sql(`update orders set payment_status = 'paid', paid_at = now() where track_id = '${ID.cashPaid}'`)
  await mk(ID.packed, 'cod'); await moveTo(ID.packed, ['packed'])
  await mk(ID.shipped, 'cod', { items: TWO }); await moveTo(ID.shipped, ['packed', 'shipped'])
  await mk(ID.done, 'cod'); await moveTo(ID.done, ['packed', 'shipped', 'delivered'])
  await mk(ID.stopped, 'cod'); await moveTo(ID.stopped, ['cancelled'])
  // paid by card, then cancelled by the shop, the refund not recorded yet
  const psO = await mk(ID.paidStopped, 'knet'); await pays(ID.paidStopped, 'CAPTURED', psO.amount); await rig.sql(`update orders set fulfilment_status = 'cancelled' where track_id = '${ID.paidStopped}'`)
  const rfO = await mk(ID.refunded, 'knet'); await pays(ID.refunded, 'CAPTURED', rfO.amount); await rig.sql(`update orders set payment_status = 'refunded' where track_id = '${ID.refunded}'`)
  const vdO = await mk(ID.voided, 'knet'); await pays(ID.voided, 'CAPTURED', vdO.amount); await rig.sql(`update orders set payment_status = 'voided' where track_id = '${ID.voided}'`)
  // A T-Pay order. Where the order route no longer takes T-Pay for a new order, an order paid that way before is made
  // the way history holds one (the column stays valid for old orders and for the bank's callbacks).
  let tpO
  try { tpO = await mk(ID.tpay, 'tpay', { lang: 'en' }) } catch { tpO = await mk(ID.tpay, 'knet', { lang: 'en' }); await rig.sql(`update orders set payment_method = 'tpay' where track_id = '${ID.tpay}'`) }
  CB.tpay = await rig.cbkCallback({ Status: '1', PayId: ID.tpay, TrackId: 'GW1', PaymentId: '777000111222', Amount: tpO.amount.toFixed(3), ReferenceId: 'R1' })
  // the T-Pay gateway cannot say what happened to a payment (its own "-1"): the shop leaves the order alone
  CB.unknown = await rig.cbkCallback({ Status: '-1' })

  const states = Object.fromEntries((await rig.sql('select track_id, payment_status, payment_method, fulfilment_status, amount from orders order by id')).split('\n').map((l) => { const [t, p, m, f, a] = l.split('\t'); return [t, { pay: p, method: m, ful: f, amount: Number(a) }] }))
  const want = { [ID.cash]: 'pending/cod/unfulfilled', [ID.paid]: 'paid/knet/unfulfilled', [ID.declined]: 'failed/knet/unfulfilled', [ID.cancelled]: 'failed/knet/unfulfilled', [ID.review]: 'review/knet/unfulfilled', [ID.unpaid]: 'pending/knet/unfulfilled',
    [ID.cashPaid]: 'paid/cod/unfulfilled', [ID.old]: 'paid/cod/delivered', [ID.oldFailed]: 'failed/cod/cancelled', [ID.hyphen]: 'paid/cod/delivered', [ID.lost]: 'pending/knet/unfulfilled', [ID.lost2]: 'failed/knet/unfulfilled', [ID.second]: 'refunded/knet/unfulfilled', [ID.packed]: 'pending/cod/packed', [ID.shipped]: 'pending/cod/shipped', [ID.done]: 'pending/cod/delivered', [ID.stopped]: 'pending/cod/cancelled', [ID.paidStopped]: 'paid/knet/cancelled', [ID.refunded]: 'refunded/knet/unfulfilled', [ID.voided]: 'voided/knet/unfulfilled', [ID.tpay]: 'paid/tpay/unfulfilled' }
  const wrong = Object.entries(want).filter(([t, w]) => `${states[t]?.pay}/${states[t]?.method}/${states[t]?.ful}` !== w).map(([t]) => `${t}=${states[t]?.pay}/${states[t]?.method}/${states[t]?.ful}`)
  is(wrong.length === 0, 'setup: the orders are in the states the pages are read in (cash, paid, declined, cancelled, review, unpaid, old, packed, shipped, delivered, cancelled by the shop before and after payment, refunded, voided, T-Pay)', wrong.join(' '))
  is(Number(await rig.one(`select count(*) from order_items where order_id = ${await idOf(ID.old)}`)) === 0 && Number(await rig.one(`select count(*) from order_items where order_id = ${await idOf(ID.cash)}`)) === 2, 'setup: the old order has no line rows; the cash order has two')
  const landing = (cb) => { try { const u = new URL(cb.location); return u.pathname + u.search } catch { return '' } }
  is(/[?&]k=[0-9]{9,11}\.[a-f0-9]{32}/.test(landing(CB.paid)) && /status=success/.test(landing(CB.paid)) && /status=review/.test(landing(CB.review)) && /status=(failed|cancelled)/.test(landing(CB.declined)) && /status=cancelled/.test(landing(CB.cancelled)),
    "setup: the shop's own callback sends the shopper back with the state, and with the receipt key for a payment taken", [CB.paid.location, CB.review.location, CB.declined.location, CB.cancelled.location].map((x) => x.replace(SITE, '')))
  is(['lost', 'lost2'].every((k) => /status=review/.test(landing(CB[k])) && landing(CB[k]).includes(ID[k])) && /status=review/.test(landing(CB.second)) && /reason=duplicate_capture/.test(landing(CB.second)),
    'setup: a payment the shop could not write down comes back as "review" over an order that still reads "not paid" (or "declined"), and so does a second payment on a refunded one', [CB.lost.location, CB.lost2.location, CB.second.location].map((x) => x.replace(SITE, '')))
  is(landing(CB.unknown) === '/payment/result?status=error&reason=unresolved', 'setup: a T-Pay payment the shop cannot look up comes back as an "error" with that reason, and names no order', CB.unknown.location)
  is(/status=success/.test(landing(CB.tpay)) && !/lang=/.test(landing(CB.tpay)), "setup: the T-Pay (CBK) callback sends the shopper back WITHOUT a language", CB.tpay.location.replace(SITE, ''))

  // the server's own truth for each order, read once
  const TRUTH = {}
  for (const k of Object.keys(ID)) { if (k === 'none') continue; TRUTH[k] = { inv: await api(`invoice&id=${ID[k]}`), st: await api(`status&id=${ID[k]}`) } }
  is(near(TRUTH.cash.inv.amount, states[ID.cash].amount) && TRUTH.cash.inv.access === 'limited' && TRUTH.cash.inv.items.length === 2 && TRUTH.cash.inv.discount_amount > 0 && TRUTH.cash.inv.delivery_fee > 0
    && TRUTH.cash.inv.address.block == null && TRUTH.cash.inv.customer_name !== BUYER.name, 'setup: the cash order has two lines, a discount and a delivery fee, and its public invoice is the LIMITED one (no street, no full name)', JSON.stringify(TRUTH.cash.inv).slice(0, 300))
  is(TRUTH.paid.inv.delivery_fee === 0 && TRUTH.paid.inv.amount >= 20, 'setup: the paid order is over 20 KWD, so its delivery is free', [TRUTH.paid.inv.amount, TRUTH.paid.inv.delivery_fee])

  // ---------- one tab
  const H = { 320: 568, 390: 844, 768: 1024, 1280: 800 }
  // What every page of the suite carries from before its first script: a layout-shift meter and a record of each frame.
  const METERS = `(() => {
    // A shift is counted for the page unless everything that moved is inside the site's header (the announcement line and
    // the menu settle when their font arrives; that is the header's own business and is reported apart).
    window.__cls = 0; window.__clsHead = 0; window.__shifts = []
    const where = (n) => { const el = n && (n.nodeType === 1 ? n : n.parentElement); return !el ? 'gone' : el.closest('.app-header') ? 'head' : el.closest('main') ? 'main' : el.closest('footer') ? 'foot' : 'page' }
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) { if (e.hadRecentInput) continue; const at = (e.sources || []).map((s) => where(s.node)); const head = at.length > 0 && at.every((p) => p === 'head'); if (head) window.__clsHead += e.value; else window.__cls += e.value; window.__shifts.push([Math.round(e.value * 10000) / 10000, at.join('+') || 'unknown']) } }).observe({ type: 'layout-shift', buffered: true }) } catch (e) {}
    window.__frames = []
    const tick = () => {
      try {
        if (window.__frames.length < 900) {
          const p = document.querySelector('[data-order-page]')
          if (p) { const box = document.querySelector('#track-id'), wait = document.querySelector('[data-order-checking]'); window.__frames.push({ page: p.dataset.orderPage, state: p.dataset.state, said: wait && wait.getClientRects().length ? wait.textContent : '', h1: !!document.querySelector('main h1'), num: !!document.querySelector('[data-order-number]'), sum: !!document.querySelector('[data-order-summary]'), lines: document.querySelectorAll('[data-order-lines] > li').length, next: !!document.querySelector('[data-order-next]'), acts: !!document.querySelector('[data-order-actions]'), card: !!document.querySelector('[data-track-card]'), box: box ? box.value : null, lang: document.documentElement.lang }) }
        }
      } catch (e) {}
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })()`
  const styleAtStart = (css) => `(() => { const add = () => { const s = document.createElement('style'); s.textContent = ${JSON.stringify(css)}; document.documentElement.appendChild(s) }; if (document.documentElement) add(); else new MutationObserver((_, o) => { if (document.documentElement) { o.disconnect(); add() } }).observe(document, { childList: true }) })()`
  let shotN = 0
  // opts: bag, saved (a stored language tap), sent / attempt (this tab's memory of an order it sent), recent, opm (the
  // switch of the mutation build), css (from before the first paint), init (a script before the app), delay / fail
  // (per API route), grant (the clipboard), h (viewport height), noAddon (without public/sporta-features.js), noBoot
  // (without public/boot.js, which shares identical reads of the API between everything on a page)
  async function tab(w, { bag = null, saved = null, sent = null, attempt = null, recent = null, opm = '', css = '', init = '', delay = null, fail = null, grant = false, h = null, reduce = false, noAddon = false, noBoot = false } = {}) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h ?? H[w] ?? 844 }, deviceScaleFactor: 1, hasTouch: w < 1024, reducedMotion: reduce ? 'reduce' : 'no-preference',
      extraHTTPHeaders: { 'X-Forwarded-Proto': 'https', 'X-Forwarded-For': rig.freshIp() }, permissions: grant ? ['clipboard-read', 'clipboard-write'] : [] })
    await ctx.addInitScript(METERS)
    // The device's own storage is seeded once (the bag, a saved language, the recent orders); the tab's is seeded once per tab.
    await ctx.addInitScript(([b, l, r, s, a]) => {
      try {
        if (!localStorage.getItem('__seeded')) { localStorage.setItem('__seeded', '1'); if (b) localStorage.setItem('sporta_cart', b); if (l) localStorage.setItem('lang', l); if (r) localStorage.setItem('sporta.orders', r) }
        if (!sessionStorage.getItem('__seeded')) { sessionStorage.setItem('__seeded', '1'); if (s) sessionStorage.setItem('sporta.checkout.sent', s); if (a) sessionStorage.setItem('sporta.checkout.attempt', a) }
      } catch (e) {}
    }, [bag ? JSON.stringify(bag) : '', saved ?? '', recent ? JSON.stringify(recent) : '', sent ? JSON.stringify(sent) : '', attempt ? JSON.stringify(attempt) : ''])
    if (opm) { if (!WIRED.has(opm)) throw new Error(`no such switch: ${opm}`); turnedOn.add(opm); await ctx.addInitScript(`globalThis.__opm = ${JSON.stringify(opm)}`) }
    if (css) await ctx.addInitScript(styleAtStart(css))
    if (init) await ctx.addInitScript(init)
    await ctx.route(/typekit|fonts\.googleapis|gstatic|google-analytics|googletagmanager|facebook|tiktok|sporta\.test/, (r) => r.abort())
    // public/sporta-features.js runs on every page of the shop (it was written for the older storefront). A tab can be
    // opened without it, to see what the page does by itself.
    if (noAddon) await ctx.route('**/sporta-features.js*', (r) => r.abort())
    if (noBoot) await ctx.route('**/boot.js*', (r) => r.abort())
    const page = await ctx.newPage()
    const errs = [], reqs = []
    page.on('pageerror', (e) => errs.push(e.message.slice(0, 200)))
    page.on('request', (r) => reqs.push(r.url()))
    for (const [route, ms] of Object.entries(delay ?? {})) await page.route(`**/api/api.php?r=${route}*`, async (r) => { await new Promise((x) => setTimeout(x, ms)); await r.continue().catch(() => {}) })
    for (const [route, status] of Object.entries(fail ?? {})) await page.route(`**/api/api.php?r=${route}*`, (r) => r.fulfill({ status, contentType: 'application/json', body: '{"error":"test"}' }))
    return { ctx, page, errs, reqs, w, close: () => ctx.close() }
  }
  const settle = async (page, ms = 250) => {
    await page.waitForFunction(() => { const p = document.querySelector('[data-order-page]'); return p && !['checking', 'loading'].includes(p.dataset.state) }, null, { timeout: 25000 })
    // with the shop's own fonts in place: a measurement taken in the fallback font is a measurement of another page
    await page.evaluate(() => (document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true))
    await page.waitForTimeout(ms)
  }
  // an address without its language (the suite then says which language it wants)
  const strip = (p) => p.replace(/([?&])lang=[a-z]+&?/, '$1').replace(/[?&]$/, '')
  const addr = (path, lang) => `${SITE}${path}${lang === 'en' && !/[?&]lang=/.test(path) ? (path.includes('?') ? '&' : '?') + 'lang=en' : ''}`
  async function go(s, path, lang, { name = '', wait = 250 } = {}) {
    await s.page.goto(addr(path, lang), { waitUntil: 'load' })
    await settle(s.page, wait)
    if (SHOTS && name) await s.page.screenshot({ path: join(SHOTS, `${String(++shotN).padStart(3, '0')}-${name}.png`), fullPage: true })
    return s
  }
  const open = async (path, w, lang, opts = {}) => go(await tab(w, opts), path, lang, { name: opts.name ?? '', wait: opts.wait ?? 250 })
  const cls = (page) => page.evaluate(() => ({ cls: Math.round(window.__cls * 10000) / 10000, head: Math.round(window.__clsHead * 10000) / 10000, shifts: window.__shifts.filter((x) => x[0] >= 0.002) }))
  const frames = (page) => page.evaluate(() => window.__frames)
  const stored = (page) => page.evaluate(() => { const j = (k, st) => { try { return JSON.parse(st.getItem(k) || 'null') } catch { return 'unreadable' } }; return { bag: (j('sporta_cart', localStorage) || []).map((l) => `${l.slug}/${l.size ?? '-'}/${l.fit ?? '-'}x${l.qty}`).sort(), attempt: j('sporta.checkout.attempt', sessionStorage), sent: j('sporta.checkout.sent', sessionStorage), recent: (j('sporta.orders', localStorage) || []).map((e) => e.id), lang: localStorage.getItem('lang') } })
  const num = (s) => { const m = String(s ?? '').replace(/,/g, '').match(/\d+\.\d{3}/); return m ? Number(m[0]) * (/[-\u2212]/.test(String(s)) ? -1 : 1) : NaN }
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }

  // the shop's one orange, as a fill and as the pale ground of a badge; nothing painted at all
  const isOrange = (c) => Boolean(c) && c[3] > 250 && Math.abs(c[0] - 255) <= 2 && Math.abs(c[1] - 123) <= 2 && Math.abs(c[2] - 23) <= 2
  const isPale = (c) => Boolean(c) && c[3] > 10 && c[3] < 90 && c[0] > 240 && c[1] > 95 && c[1] < 150 && c[2] < 60
  const isBare = (c) => Boolean(c) && c[3] === 0

  // ---------- what is measured on every page
  const FACTS = (W) => {
    const main = document.querySelector('main') || document.body
    const sec = document.querySelector('[data-order-page]')
    const cv = document.createElement('canvas'); cv.width = cv.height = 1
    const cx = cv.getContext('2d', { willReadFrequently: true })
    // any CSS colour (the palette is lab() / oklch()) as r, g, b, a: through one canvas pixel
    const rgba = (col) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = 'rgba(0,0,0,0)'; cx.fillStyle = col; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data] }
    const over = (top, under) => { const a = top[3] / 255; return [0, 1, 2].map((i) => Math.round(top[i] * a + under[i] * (1 - a))) }
    const shown = (el) => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' }
    const quiet = (el) => !!el.closest('.sr-only, .skeleton, [data-order-outline]')
    const ground = (el) => { const chain = []; for (let n = el; n && n.nodeType === 1; n = n.parentElement) chain.unshift(n); let cur = [23, 26, 30]; for (const n of chain) { const c = rgba(getComputedStyle(n).backgroundColor); if (c[3] > 0) cur = over(c, cur) } return cur }
    const red = ([r, g, b, a]) => { if (a < 60) return false; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (d < 70) return false; let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; return h < 12 || h > 335 }
    const small = [], tiny = [], cut = [], off = [], faint = [], reds = []
    for (const c of main.querySelectorAll('a, button, input, select, textarea')) {
      if (!shown(c) || quiet(c)) continue
      const hs = [...c.getClientRects()].map((x) => x.height), w = c.getBoundingClientRect().width
      if (Math.min(...hs) < 43.5 || w < 43.5) small.push(`${(c.textContent || c.getAttribute('aria-label') || c.id || c.tagName).trim().slice(0, 28)} ${Math.round(w)}x${Math.round(Math.min(...hs))}`)
    }
    const walk = document.createTreeWalker(main, NodeFilter.SHOW_TEXT)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const words = n.nodeValue.replace(/\s+/g, ' ').trim()
      if (!words) continue
      const el = n.parentElement
      if (!el || !shown(el) || quiet(el)) continue
      const cs = getComputedStyle(el), fs = parseFloat(cs.fontSize)
      if (fs < 11.95) tiny.push(`${words.slice(0, 22)} ${fs.toFixed(1)}px`)
      const range = document.createRange(); range.selectNodeContents(n)
      for (const r of range.getClientRects()) { if (r.width > 0 && (r.right > W + 1 || r.left < -1)) { off.push(`${words.slice(0, 22)} ${Math.round(r.left)}..${Math.round(r.right)}`); break } }
      const g = ground(el); const ink = rgba(cs.color); const inkOn = over(ink, g)
      const L = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]) }
      const ratio = (Math.max(L(inkOn), L(g)) + 0.05) / (Math.min(L(inkOn), L(g)) + 0.05)
      const large = fs >= 24 || (fs >= 18.66 && Number(cs.fontWeight) >= 700)
      if (ratio < (large ? 3 : 4.5)) faint.push(`${words.slice(0, 22)} ${ratio.toFixed(2)}:1`)
    }
    for (const el of main.querySelectorAll('*')) {
      if (!shown(el) || quiet(el)) continue
      const cs = getComputedStyle(el)
      if ((cs.overflowX === 'hidden' || cs.overflowX === 'clip') && el.scrollWidth > el.clientWidth + 1 && el.textContent.trim()) cut.push(`${el.tagName}.${String(el.className).slice(0, 24)} ${el.scrollWidth}>${el.clientWidth}`)
      const paints = [cs.color, cs.backgroundColor]
      if (parseFloat(cs.borderTopWidth) > 0) paints.push(cs.borderTopColor)
      if (el instanceof SVGElement) { if (cs.stroke && cs.stroke !== 'none') paints.push(cs.stroke); if (cs.fill && cs.fill !== 'none') paints.push(cs.fill) }
      for (const p of paints) { if (red(rgba(p))) { reds.push(`${el.tagName}.${String(el.className.baseVal ?? el.className).slice(0, 24)} ${p}`); break } }
    }
    return { small, tiny, cut, off, faint, reds, sideways: document.documentElement.scrollWidth - W, h1s: main.querySelectorAll('h1').length, lang: document.documentElement.lang,
      dir: sec ? getComputedStyle(sec).direction : getComputedStyle(document.documentElement).direction, state: sec?.dataset.state ?? null }
  }
  // the checks every page must pass, whatever it says
  function sound(at, s, f, lang, { h1 = 1 } = {}) {
    is(s.errs.length === 0, `${at}: opens without an error`, s.errs[0])
    is(f.lang === lang && f.dir === (lang === 'ar' ? 'rtl' : 'ltr'), `${at}: the page is ${lang === 'ar' ? 'Arabic, right to left' : 'English, left to right'}`, [f.lang, f.dir])
    is(f.sideways <= 0 && f.off.length === 0, `${at}: no sideways scroll, no word off the screen`, [f.sideways, f.off[0]])
    is(f.small.length === 0, `${at}: every control is 44px to a finger`, f.small.join(' | '))
    is(f.tiny.length === 0 && f.cut.length === 0, `${at}: no text under 12px, none cut`, [...f.tiny, ...f.cut].slice(0, 3).join(' | '))
    is(f.faint.length === 0, `${at}: every word reads 4.5:1 on its ground (3:1 when large)`, f.faint.slice(0, 3).join(' | '))
    is(f.reds.length === 0, `${at}: no red anywhere`, f.reds.slice(0, 2).join(' | '))
    is(f.h1s === h1, `${at}: ${h1 === 1 ? 'one heading names the page' : 'no heading yet'}`, f.h1s)
  }

  const RESULT = () => {
    const q = (sel, r = document) => r.querySelector(sel), qa = (sel, r = document) => [...r.querySelectorAll(sel)]
    const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : null)
    const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom } }
    const sec = q('[data-order-page="result"]'), idEl = q('[data-order-number] [data-order-id]'), copy = q('.op-copy')
    const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true })
    const rgba = (col) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = 'rgba(0,0,0,0)'; cx.fillStyle = col; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data] }
    const mark = q('[data-order-mark]'), whole = q('[data-order-result]')
    return {
      markFill: mark ? rgba(getComputedStyle(mark).backgroundColor) : null, motion: whole ? [getComputedStyle(whole).animationName, parseFloat(getComputedStyle(whole).animationDuration)] : null,
      hairlines: qa('[data-order-lines] > li + li').map((li) => [parseFloat(getComputedStyle(li).borderTopWidth), rgba(getComputedStyle(li).borderTopColor)[3]]),
      state: sec?.dataset.state ?? null, h1: txt(q('main h1')), msg: txt(q('[data-order-message]')), mark: q('[data-order-mark]')?.dataset.orderMark ?? null, markIcon: q('[data-order-mark] svg')?.dataset.icon ?? null,
      markBox: box(mark),
      id: idEl ? idEl.textContent : null, idFont: idEl ? parseFloat(getComputedStyle(idEl).fontSize) : 0, idDir: idEl ? getComputedStyle(idEl).direction : '', idBox: box(idEl), panel: box(q('[data-order-number]')),
      copy: box(copy), copyName: copy?.getAttribute('aria-label') ?? '', copyWord: copy ? qa('span', copy).filter((x) => getComputedStyle(x).visibility !== 'hidden').map((x) => x.textContent).join('|') : '', copied: copy?.hasAttribute('data-copied') ?? false,
      copySaid: txt(q('[data-order-number] [role="status"]')), copyAlert: txt(q('[data-order-number] [role="alert"]')),
      summary: !!q('[data-order-summary]'), lines: qa('[data-order-lines] > li').map((li) => ({ name: txt(q('p', li)), meta: txt(q('div > p + p', li)), qty: txt(q('[data-line-qty]', li)), total: txt(li.lastElementChild) })),
      subtotal: txt(q('[data-order-subtotal] dd')), discount: txt(q('[data-order-discount] dd')), discountName: txt(q('[data-order-discount] dt')), delivery: txt(q('[data-order-delivery] dd')),
      total: txt(q('[data-order-total] dd')), totalName: txt(q('[data-order-total] dt')), totalFont: q('[data-order-total] dd') ? parseFloat(getComputedStyle(q('[data-order-total] dd')).fontSize) : 0,
      totalNameLines: q('[data-order-total] dt') ? Math.round(q('[data-order-total] dt').getBoundingClientRect().height / (parseFloat(getComputedStyle(q('[data-order-total] dt')).fontSize) * 1.5)) : 0,
      totalBox: box(q('[data-order-total] dd')), sumBox: box(q('[data-order-summary]')),
      note: txt(q('[data-order-note]')), place: txt(q('[data-order-place]')), sumText: txt(q('[data-order-summary]')),
      receipt: q('[data-order-receipt]') ? Object.fromEntries(qa('[data-order-receipt] [data-receipt]').map((d) => [d.dataset.receipt, txt(q('dd', d))])) : null,
      next: qa('[data-order-next] ol > li').map((li) => txt(li)), nextBadges: qa('[data-order-next] ol > li').map((li) => { const b = getComputedStyle(li, '::before'); return { drawn: b.content !== 'none' && b.content !== 'normal', counts: getComputedStyle(li).counterIncrement, w: parseFloat(b.width), x: li.getBoundingClientRect().left, textX: li.firstElementChild.getBoundingClientRect().left } }),
      time: txt(q('[data-order-time]')), due: txt(q('[data-order-due]')),
      actions: qa('[data-order-actions] > *').map((a) => ({ text: txt(a), href: a.getAttribute('href'), tag: a.tagName, track: a.hasAttribute('data-order-track'), retry: a.hasAttribute('data-order-retry'), again: a.hasAttribute('data-order-again') })),
      wa: q('[data-order-wa]')?.getAttribute('href') ?? null, contact: q('[data-order-contact]')?.getAttribute('href') ?? null, help: txt(q('[data-order-help]')),
      said: txt(q('[data-order-page] > [role="status"]')), url: location.pathname + location.search, title: document.title, outline: !!q('[data-order-outline]'),
      text: (q('main')?.innerText ?? '').replace(/\s+/g, ' '),
    }
  }
  const TRACK = () => {
    const q = (sel, r = document) => r.querySelector(sel), qa = (sel, r = document) => [...r.querySelectorAll(sel)]
    const txt = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : null)
    const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom } }
    const sec = q('[data-order-page="track"]'), card = q('[data-track-card]'), input = q('#track-id')
    const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true })
    const rgb = (col) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = 'rgba(0,0,0,0)'; cx.fillStyle = col; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data] }
    // a colour as it is seen: laid over what is behind it (a see-through edge is not the colour its name says)
    const over = (top, under) => { const a = top[3] / 255; return [0, 1, 2].map((i) => Math.round(top[i] * a + under[i] * (1 - a))) }
    const seen = (col, ground) => over(rgb(col), ground)
    // the thread from a step's mark to the next one: a pseudo-element, so its place is worked out from its step's own edge
    const thread = (li) => { const c = getComputedStyle(li, '::after'); return c.content === 'none' || c.content === 'normal' ? null : { x: box(li).x + parseFloat(c.left) + parseFloat(c.width) / 2, colour: rgb(c.backgroundColor) } }
    const page = [23, 26, 30], boxGround = input ? seen(getComputedStyle(input).backgroundColor, page) : null
    return {
      state: sec?.dataset.state ?? null, h1: txt(q('main h1')), box: input?.value ?? null, boxBox: box(input), boxFont: input ? parseFloat(getComputedStyle(input).fontSize) : 0, boxName: input ? txt(q(`label[for="${input.id}"]`)) : null,
      boxEdge: input ? seen(getComputedStyle(input).borderTopColor, boxGround) : null, boxGround,
      cards: qa('main .card').length, id: card ? q('[data-order-id]', card)?.textContent ?? null : null, idFont: card && q('[data-order-id]', card) ? parseFloat(getComputedStyle(q('[data-order-id]', card)).fontSize) : 0,
      pay: q('[data-track-pay]')?.dataset.trackPay ?? null, payWord: txt(q('[data-track-pay]')), payFill: q('[data-track-pay]') ? rgb(getComputedStyle(q('[data-track-pay]')).backgroundColor) : null, motion: qa('[data-track-result] > *').map((x) => [getComputedStyle(x).animationName, parseFloat(getComputedStyle(x).animationDuration)])[0] ?? null, amount: txt(q('[data-track-amount]')), amountNote: txt(q('[data-track-amount-note]')), note: txt(q('[data-track-note]')),
      stepsDir: q('[data-track-steps]') ? getComputedStyle(q('[data-track-steps]')).direction : null,
      steps: qa('[data-track-steps] > li').map((li) => { const name = q('.op-steps__name', li), time = q('[data-step-time]', li), mark = q('.op-steps__mark', li), cs = getComputedStyle(name)
        return { step: li.dataset.step, state: li.dataset.stepState, now: li.getAttribute('aria-current') === 'step', name: txt(name), said: txt(q('.sr-only', li)), time: txt(time), nameFont: parseFloat(cs.fontSize), timeFont: time ? parseFloat(getComputedStyle(time).fontSize) : null,
          ink: rgb(cs.color).slice(0, 3), markX: box(mark).x, textX: box(name).x, markMid: box(mark).x + box(mark).w / 2, thread: thread(li), tick: !!q('svg', mark), nameCut: name.scrollWidth > name.clientWidth + 1 && name.clientWidth > 0, markEdge: rgb(getComputedStyle(mark).borderTopColor).slice(0, 3), markFill: rgb(getComputedStyle(mark).backgroundColor) } }),
      cardGround: card ? rgb(getComputedStyle(card).backgroundColor).slice(0, 3) : null,
      summary: !!q('[data-order-summary]'), lines: qa('[data-order-lines] > li').map((li) => ({ name: txt(q('p', li)), qty: txt(q('[data-line-qty]', li)), total: txt(li.lastElementChild) })), total: txt(q('[data-order-total] dd')), totalName: txt(q('[data-order-total] dt')),
      subtotal: txt(q('[data-order-subtotal] dd')), delivery: txt(q('[data-order-delivery] dd')), place: txt(q('[data-order-place]')),
      invoice: q('[data-track-invoice]')?.getAttribute('href') ?? null, returns: q('[data-track-returns]') ? { href: q('[data-track-returns]').getAttribute('href'), text: txt(q('[data-track-returns]')) } : null,
      wa: q('[data-order-wa]')?.getAttribute('href') ?? null, contact: q('[data-order-contact]')?.getAttribute('href') ?? null,
      missing: txt(q('[data-track-missing]')), error: txt(q('[data-track-error]')), retry: !!q('[data-track-error] button'),
      recent: qa('[data-track-recent] .op-chip').map((c) => ({ id: txt(q('.op-chip__go', c)), shown: q('.op-chip__go', c).getAttribute('aria-current') === 'true', href: q('.op-chip__go', c).getAttribute('href'), dir: getComputedStyle(q('.op-chip__go', c)).direction, forget: q('.op-chip__x', c).getAttribute('aria-label'), go: box(q('.op-chip__go', c)), x: box(q('.op-chip__x', c)) })),
      recentNote: txt(q('[data-track-recent] p')), said: txt(q('[data-order-page] > [role="status"]')), url: location.pathname + location.search, title: document.title,
      text: (q('main')?.innerText ?? '').replace(/\s+/g, ' '),
    }
  }
  const INVOICE = () => {
    const q = (sel, r = document) => r.querySelector(sel), qa = (sel, r = document) => [...r.querySelectorAll(sel)]
    const txt = (el) => (el ? el.textContent.replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim() : null)
    const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } }
    const sec = q('[data-order-page="invoice"]')
    // LINES, not boxes: a left-to-right date inside an Arabic sentence is drawn as several boxes on ONE line (one for each
    // run of the bidi order), so the boxes are counted by the line they stand on.
    const lines = (el) => { const tops = []; for (const r of el ? el.getClientRects() : []) { if (r.width > 0 && !tops.some((t) => Math.abs(t - r.top) < r.height / 2)) tops.push(r.top) } return tops.length }
    // the WORDS of a cell (not its box), from their left edge to their right edge, and the room between neighbours
    const words = (el) => { const g = document.createRange(); g.selectNodeContents(el); const rs = [...g.getClientRects()].filter((x) => x.width > 0); return rs.length ? { l: Math.min(...rs.map((x) => x.left)), r: Math.max(...rs.map((x) => x.right)) } : null }
    const between = (cells) => { const w = cells.map(words).filter(Boolean).sort((a, b) => a.l - b.l); return w.slice(1).map((x, i) => Math.round((x.l - w[i].r) * 10) / 10) }
    // the badge's ground as red, green, blue, or null when it has none; where each closing note's words start
    const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true })
    const ground = (el) => { if (!el) return null; cx.clearRect(0, 0, 1, 1); cx.fillStyle = 'rgba(0,0,0,0)'; cx.fillStyle = getComputedStyle(el).backgroundColor; cx.fillRect(0, 0, 1, 1); const c = [...cx.getImageData(0, 0, 1, 1).data]; return c[3] ? c.slice(0, 3) : null }
    const rtl = getComputedStyle(document.documentElement).direction === 'rtl', table = q('article table')?.getBoundingClientRect()
    const starts = qa('[data-invoice-note]').map((p) => { const w = words(p); return w && table ? Math.round(rtl ? table.right - w.r : w.l - table.left) : null })
    return { said: txt(q('[data-order-page] > [role="status"]')), badgeGround: ground(q('[data-invoice-badge]')), noteStarts: starts, state: sec?.dataset.state ?? null, h1: txt(q('main h1')), date: txt(q('[data-invoice-date]')), dateLines: lines(q('[data-invoice-date]')), paidOn: txt(q('[data-invoice-paid]')), badge: txt(q('[data-invoice-badge]')), back: q('[data-invoice-back]')?.getAttribute('href') ?? null, backWord: txt(q('[data-invoice-back]')),
      bar: qa('.no-print > *').map((c) => box(c)), bare: txt(q('[data-invoice-bare]')), rows: qa('tbody tr').length, heads: qa('thead th').length, headGaps: between(qa('thead th')), figureGaps: between(qa('tbody tr:first-child td')), foot: qa('tfoot tr').map((tr) => txt(tr)), head: txt(q('article header')), billed: txt(q('article > div')),
      text: (q('main')?.innerText ?? '').replace(/\s+/g, ' '), url: location.pathname + location.search, links: qa('main a').map((a) => a.getAttribute('href')) }
  }

  // Kuwait's wall clock for a server time ("2026-12-22 21:30:05" is UTC), worked out here and not with the page's code.
  const kuwait = (utc) => { const m = /^(\d{4})-(\d\d)-(\d\d)[ T](\d\d):(\d\d)/.exec(String(utc)); const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 3, +m[5])); const p = (n) => String(n).padStart(2, '0')
    return { sheet: `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`, en: `${d.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]} ${d.getUTCFullYear()}, ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`,
      arClock: `${d.getUTCHours() % 12 || 12}:${p(d.getUTCMinutes())}`, arHalf: d.getUTCHours() < 12 ? 'ص' : 'م', day: d.getUTCDate(), raw: String(utc).slice(0, 16) } }
  const shownAt = (text, utc, lang) => { const k = kuwait(utc); const clean = String(text ?? '').replace(/[\u200e\u200f\u061c\u2066-\u2069]/g, ''); return lang === 'en' ? clean === k.en : clean.includes(k.arClock) && clean.includes(k.arHalf) && clean.includes(String(k.day)) }

  // =====================================================================================================================
  // C. THE CONFIRMATION
  // =====================================================================================================================
  console.log('# C. the confirmation')
  const R = (lang) => T[lang].result, K = (lang) => T[lang].track
  const FIT = { oversize: { en: 'Oversize', ar: 'أوفرسايز' } }
  const linesOf = (inv, lang) => inv.items.map((l) => ({ name: lang === 'ar' ? l.name_ar : l.name_en, qty: l.qty, size: l.size, fit: l.fit ? FIT[l.fit]?.[lang] ?? 'a fit this suite does not know' : '', total: l.line_total }))
  // the order as the server holds it, against what the page prints
  function sameOrder(at, r, inv, lang, totalName) {
    const want = linesOf(inv, lang)
    is(r.lines.length === want.length && want.every((l, i) => r.lines[i].name === l.name && r.lines[i].qty === `${T[lang].invoice.qty} ${l.qty}` && r.lines[i].meta.includes(`${T[lang].size.label} ${l.size}`) && r.lines[i].meta.includes(l.fit) && near(num(r.lines[i].total), l.total)),
      `${at}: each line is the server's: its name in the page's language, its size and fit, its quantity, its amount`, JSON.stringify(r.lines).slice(0, 300))
    is(near(num(r.subtotal), inv.subtotal) && (inv.discount_amount > 0 ? near(num(r.discount), -inv.discount_amount) && r.discountName.includes(inv.discount_label) : r.discount === null)
      && (inv.delivery_fee > 0 ? near(num(r.delivery), inv.delivery_fee) : r.delivery === T[lang].promo.free) && near(num(r.total), inv.amount) && r.totalName === totalName,
      `${at}: subtotal, ${inv.discount_amount > 0 ? 'the discount by its name, ' : ''}delivery (${inv.delivery_fee > 0 ? 'its fee' : 'free'}) and "${totalName}" are the server's figures`, [r.subtotal, r.discount, r.discountName, r.delivery, r.total, r.totalName])
  }
  function nothingPrivate(at, r, inv) {
    // (the order's own number is left out of the text: a real one is random letters and digits, and may hold "8B" by chance)
    const words = r.id ? r.text.split(r.id).join(' ') : r.text
    const leaks = [BUYER.name, 'Zainab', 'Marafie', BUYER.street, 'Quince', BUYER.building].filter((x) => words.includes(x))
    is(leaks.length === 0 && !r.sumText.includes(inv.customer_name), `${at}: nothing of the buyer is on the page (not the name, the phone or the street; not even the initial the limited invoice carries)`, [leaks, inv.customer_name, r.place])
  }

  for (const lang of ['ar', 'en']) {
    for (const w of [320, 390, 768, 1280]) {
      const at = `confirmation, cash, ${lang} ${w}px`
      const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, w, lang, { delay: { status: 220, invoice: 380 }, name: `result-cash-${lang}-${w}` })
      const f = await s.page.evaluate(FACTS, w), r = await s.page.evaluate(RESULT), c = await cls(s.page), fr = await frames(s.page)
      const inv = TRUTH.cash.inv
      sound(at, s, f, lang)
      is(r.state === 'cash' && r.h1 === R(lang).states.cash.title && r.msg === R(lang).states.cash.msg && r.mark === 'good' && r.markIcon === 'check' && isOrange(r.markFill) && r.markBox.w >= 71, `${at}: "${R(lang).states.cash.title}", a tick on a filled orange disc, and how it is paid`, [r.state, r.h1, r.mark, r.markIcon, r.markFill, r.markBox])
      is(r.id === ID.cash && r.idFont >= 21.5 && r.idDir === 'ltr' && r.copy && r.copy.w >= 43.5 && r.copy.h >= 43.5 && r.copyName === R(lang).copyLabel, `${at}: the order number is large (${Math.round(r.idFont)}px), left to right, with a 44px Copy button that says what it copies`, [r.id, r.idFont, r.idDir, r.copy, r.copyName])
      const under = r.copy.y >= r.idBox.b - 1
      is((lang === 'ar' ? r.idBox.r > r.panel.x + r.panel.w / 2 : r.idBox.x < r.panel.x + r.panel.w / 2) && (under ? w === 320 : lang === 'ar' ? r.copy.r < r.idBox.x + 1 : r.copy.x > r.idBox.r - 1) && r.copy.x >= r.panel.x && r.copy.r <= r.panel.r,
        `${at}: the number starts where the page's lines start; Copy is ${w === 320 ? 'under it (the panel is too narrow for both)' : 'at the other end of the row'}`, [r.idBox, r.copy, r.panel])
      sameOrder(at, r, inv, lang, R(lang).totalCash)
      is(r.totalNameLines === 1 && r.totalFont >= 19.5 && r.totalBox.x >= r.sumBox.x && r.totalBox.r <= r.sumBox.r, `${at}: the total is the largest figure, and its name stays on one line (the figure goes under it when the two do not fit)`, [r.totalNameLines, r.totalFont, r.totalBox, r.sumBox])
      is(r.note === T[lang].checkout.codNote && r.place.includes(BUYER.area) && r.place.includes(lang === 'ar' ? 'حولي' : 'Hawalli') && r.place.startsWith(R(lang).to), `${at}: the area it goes to, and the note about change`, [r.note, r.place])
      is(r.hairlines.length === inv.items.length - 1 && r.hairlines.every(([wide, a]) => wide >= 0.9 && a > 10 && a < 90), `${at}: the lines of the order are parted by a quiet hairline, not by a white stripe`, r.hairlines)
      nothingPrivate(at, r, inv)
      is(r.next.length === 3 && r.next[0].startsWith(R(lang).steps.prepare) && r.next[1] === R(lang).steps.call && r.nextBadges.every((b) => b.drawn && /op-step/.test(b.counts) && b.w >= 24 && (lang === 'ar' ? b.textX < b.x + 1 : b.textX > b.x + b.w)), `${at}: what happens next is three numbered steps, the number at the start of each line`, [r.next, r.nextBadges])
      is(r.time === `${R(lang).time}: ${TIME[lang]}`, `${at}: the delivery time is the owner's own words for this governorate`, r.time)
      is(near(num(r.due), inv.amount) && r.next[2] === R(lang).steps.payCash.replace('{amount}', r.due), `${at}: the amount to have ready is the order's total as the server holds it`, [r.due, r.next[2], inv.amount])
      const acts = r.actions.map((a) => a.href ?? (a.again ? 'again' : a.tag))
      const en = lang === 'en' ? '&lang=en' : '', enQ = lang === 'en' ? '?lang=en' : ''
      is(acts.join(' ') === `/track?id=${ID.cash}${en} /invoice/${ID.cash}${enQ} /shop` && r.actions[0].text === R(lang).track && r.actions[1].text === T[lang].invoice.view, `${at}: the next steps are this order's tracker, its invoice, and the shop`, acts)
      is(r.wa === `https://wa.me/${WA}?text=${encodeURIComponent(R(lang).waText.replace('{id}', ID.cash))}` && r.contact === null && r.help.startsWith(R(lang).help), `${at}: help is the shop's saved WhatsApp, the order number already in the message`, [r.wa, r.help])
      is(c.cls <= 0.01, `${at}: nothing moves after the first paint (layout shift ${c.cls})`, c.shifts)
      const partial = fr.filter((x) => x.h1 && !(x.num && x.sum && x.lines === inv.items.length && x.next && x.acts)).length
      is(fr.length > 4 && fr.some((x) => x.state === 'checking' && !x.h1) && partial === 0 && fr.every((x) => x.lang === lang), `${at}: drawn once, whole: an outline, then everything together (no frame with the title and something missing, none in the other language)`, [fr.length, partial, fr.slice(0, 2)])
      is(fr.filter((x) => x.state === 'checking').every((x) => x.said === R(lang).checking), `${at}: while it waits the page says "${R(lang).checking}", in words and not in grey shapes alone`, [...new Set(fr.map((x) => x.said))])
      is(r.said === R(lang).states.cash.title && r.title.includes(R(lang).states.cash.title), `${at}: a screen reader hears the answer, and the tab is named for it`, [r.said, r.title])
      await s.close()

      // the same order paid by card, as the bank's own return opens it
      const at2 = `confirmation, card paid, ${lang} ${w}px`
      const s2 = await open(strip(landing(CB.paid)), w, lang, { name: `result-paid-${lang}-${w}` })
      const f2 = await s2.page.evaluate(FACTS, w), r2 = await s2.page.evaluate(RESULT), c2 = await cls(s2.page)
      sound(at2, s2, f2, lang)
      is(r2.state === 'paid' && r2.h1 === R(lang).states.paid.title && r2.msg === R(lang).states.paid.msg && r2.mark === 'good', `${at2}: "${R(lang).states.paid.title}"`, [r2.state, r2.h1])
      sameOrder(at2, r2, TRUTH.paid.inv, lang, R(lang).totalPaid)
      is(r2.receipt && r2.receipt.result === R(lang).receipt.results.CAPTURED && near(num(r2.receipt.amount), TRUTH.paid.inv.amount) && r2.receipt['payment-id'] === '100202555111' && r2.receipt.when === kuwait(await rig.one(`select paid_at from orders where track_id='${ID.paid}'`)).sheet,
        `${at2}: the bank's own record: approved, the amount, the Payment ID, the time in Kuwait`, JSON.stringify(r2.receipt))
      is(!/[?&]k=/.test(r2.url) && /trackid=/.test(r2.url), `${at2}: the bank's key is taken out of the address (a copied link does not hand it on)`, r2.url)
      is(r2.next[2] === R(lang).steps.payDone && r2.due === null && r2.note === null, `${at2}: nothing to pay on delivery, no note about change`, r2.next[2])
      is(c2.cls <= 0.01, `${at2}: nothing moves (layout shift ${c2.cls})`, c2.shifts)
      await s2.close()
    }
  }
  mutant('the wait is grey shapes with no word', async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { delay: { status: 220 }, css: '[data-order-checking]{display:none!important}' }); const fr = await frames(s.page); await s.close(); return fr.filter((x) => x.state === 'checking').every((x) => x.said === R('en').checking) })
  mutant('a 12px order number', async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { css: '.op-number{font-size:12px!important}' }); const r = await s.page.evaluate(RESULT); await s.close(); return r.idFont >= 21.5 })
  mutant('a Copy button under 44px', async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { css: '.op-copy{min-height:0!important;min-width:0!important;padding:0 2px!important;font-size:12px!important}' }); const r = await s.page.evaluate(RESULT), f = await s.page.evaluate(FACTS, 390); await s.close(); return r.copy.h >= 43.5 && r.copy.w >= 43.5 && f.small.length === 0 })
  mutant('a link under 44px (the help link as plain text)', async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { css: '.op-link{min-height:0!important;display:inline!important}' }); const f = await s.page.evaluate(FACTS, 390); await s.close(); return f.small.length === 0 })
  mutant('a red mark for a payment that failed', async () => { const s = await open(landing(CB.declined), 390, 'en', { css: '.op-mark{border-color:#e11d48!important;color:#e11d48!important}' }); const f = await s.page.evaluate(FACTS, 390); await s.close(); return f.reds.length === 0 })
  mutant('grey words too faint to read', async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { css: '.op-money dt{color:#4b5563!important}' }); const f = await s.page.evaluate(FACTS, 390); await s.close(); return f.faint.length === 0 })
  mutant('the order number runs right to left in Arabic', async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'ar', { css: '[data-order-id]{direction:rtl!important;unicode-bidi:bidi-override!important}' }); const r = await s.page.evaluate(RESULT); await s.close(); return r.idDir === 'ltr' })
  mutant("the total's name is squeezed into several short lines beside the figure", async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 320, 'en', { css: '.op-money > .op-money__total{flex-wrap:nowrap!important}.op-money > .op-money__total dt{white-space:normal!important}' }); const r = await s.page.evaluate(RESULT); await s.close(); return r.totalNameLines === 1 })
  mutant('a long line pushes the page sideways at 320px', async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 320, 'en', { css: '[data-order-lines] p{white-space:nowrap!important;min-width:26rem}' }); const f = await s.page.evaluate(FACTS, 320); await s.close(); return f.sideways <= 0 && f.off.length === 0 })

  // [op-1] on a phone taller than the four sizes above (412 x 915) the outline is shorter than the screen, so it is the page's
  // own height that keeps the footer out of sight, whether the answer is long or short.
  const tall = async (path, css = '') => { const s = await open(path, 412, 'en', { h: 915, delay: { status: 220, invoice: 380 }, css }); const c = await cls(s.page); await s.close(); return c }
  {
    const long = await tall(`/payment/result?status=cod&trackid=${ID.cash}`), short = await tall(landing(CB.declined))
    is(long.cls <= 0.01 && short.cls <= 0.01, `a taller phone (412 x 915): nothing moves, for a long answer (${long.cls}) or a short one (${short.cls})`, [long.shifts, short.shifts])
  }
  mutant('the page no longer holds a screen\'s height (the footer is thrown down when the answer lands)', async () => (await tall(`/payment/result?status=cod&trackid=${ID.cash}`, '.op-page{min-height:0!important}')).cls <= 0.01)
  mutant('a white stripe between the lines of the order', async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { css: '.op-lines > li + li{border-top-color:#e2e8f0!important}' }); const r = await s.page.evaluate(RESULT); await s.close(); return r.hairlines.every(([, a]) => a < 90) })
  mutant('a payment that failed gets the filled orange disc', async () => { const s = await open(landing(CB.declined), 390, 'en', { css: '.op-mark{background:#ff7b17!important}' }); const r = await s.page.evaluate(RESULT); await s.close(); return isBare(r.markFill) })
  mutant('the numbers of "what happens next" are gone', async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { css: '.op-next > li::before{content:none!important}' }); const r = await s.page.evaluate(RESULT); await s.close(); return r.nextBadges.every((b) => b.drawn && b.w >= 24) })
  mutant('the numbers of "what happens next" stand after the words', async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { css: '.op-next > li{grid-template-columns:minmax(0,1fr) 1.75rem!important}.op-next > li::before{order:2}.op-next > li > *{grid-column:1!important}' }); const r = await s.page.evaluate(RESULT); await s.close(); return r.nextBadges.every((b) => b.textX > b.x + b.w) })

  // A SHORT FADE, NO TRAVEL, and none for a visitor who asked for less motion (the site's own rule at the top of index.css).
  async function motions(reduce, css = '') {
    const a = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { reduce, css }), b = await open(`/track?id=${ID.shipped}`, 390, 'en', { reduce, css })
    const m = [(await a.page.evaluate(RESULT)).motion, (await b.page.evaluate(TRACK)).motion]; await a.close(); await b.close(); return m
  }
  {
    const usual = await motions(false), calm = await motions(true)
    is(usual.every((m) => m?.[0] === 'op-in' && m[1] > 0.05 && m[1] <= 0.3) && calm.every((m) => m && (m[0] === 'none' || m[1] <= 0.001)), 'the answer (confirmation, tracker) fades in within 0.3 s; for a visitor who asked for less motion it is simply there', [usual, calm])
  }
  mutant('the answer fades in for a visitor who asked for less motion', async () => (await motions(true, '[data-order-result],[data-track-result] > *{animation-duration:0.18s!important}')).every((m) => m[1] <= 0.001))

  // THE BANK'S NUMBERS are as long as the bank makes them: the shop keeps up to 60 characters, with no space to break at.
  const LONG = '202612231234567890123456789012345678901234567890123456789012'
  async function longNumber(css = '') {
    const was = await rig.one(`select cbk_reference from orders where track_id='${ID.paid}'`)
    await rig.sql(`update orders set cbk_reference='${LONG}' where track_id='${ID.paid}'`)
    const s = await open(landing(CB.paid), 320, 'en', { css }); const r = await s.page.evaluate(RESULT), f = await s.page.evaluate(FACTS, 320); await s.close()
    await rig.sql(`update orders set cbk_reference='${was}' where track_id='${ID.paid}'`)
    return { shown: r.receipt?.reference === LONG, sideways: f.sideways, off: f.off }
  }
  { const v = await longNumber(); is(v.shown && v.sideways <= 0 && v.off.length === 0, 'a bank reference of 60 characters is printed whole at 320px and pushes nothing off the screen', v) }
  mutant('a long bank number pushes the page sideways', async () => { const v = await longNumber('.op-code{overflow-wrap:normal!important;word-break:normal!important}'); return v.sideways <= 0 && v.off.length === 0 })

  // THE LONGEST NUMBER the order route takes (30 characters), on the narrowest phone: the confirmation, the tracker with the
  // number in its list, and the invoice
  async function longest(css = '') {
    const out = []
    for (const path of [`/payment/result?status=cod&trackid=${ID.long}`, `/track?id=${ID.long}`, `/invoice/${ID.long}`]) {
      const s = await open(path, 320, 'en', { css, recent: [{ id: ID.long, at: Date.now() }] }); const f = await s.page.evaluate(FACTS, 320), said = await s.page.evaluate((id) => document.querySelector('main').innerText.replace(/[\u2066-\u2069\s]/g, '').includes(id), ID.long); await s.close(); out.push([f.sideways, f.off.length, f.cut.length, said])
    }
    return out
  }
  { const v = await longest(); is(v.length === 3 && v.every(([side, off, cut, said]) => side <= 0 && off === 0 && cut === 0 && said), 'an order number of 30 characters at 320px (confirmation, tracker, invoice): printed whole, nothing off the screen', v) }
  mutant('a long order number pushes the page sideways', async () => (await longest('.op-number,.op-chip__go{overflow-wrap:normal!important;word-break:normal!important}')).every(([side, off]) => side <= 0 && off === 0))

  // WAITING. What only dresses the page (the shop's number, the delivery times) is waited for four seconds and then done
  // without; the order's state for twelve, and then the page says it could not check. Neither can hold a shopper for ever.
  async function waits(path, delay, { opm = '', longest = 20000 } = {}) {
    const s = await tab(390, { delay, opm }), t0 = Date.now(); await s.page.goto(addr(path, 'en'), { waitUntil: 'commit' })
    const drawn = await s.page.waitForFunction(() => { const p = document.querySelector('[data-order-page]'); return p && !['checking', 'loading'].includes(p.dataset.state) }, null, { timeout: longest }).then(() => true, () => false)
    const seconds = Math.round((Date.now() - t0) / 100) / 10, state = await s.page.evaluate(() => document.querySelector('[data-order-page]')?.dataset.state), wa = await s.page.evaluate(() => !!document.querySelector('[data-order-wa]')); await s.close(); return { drawn, seconds, state, wa }
  }
  const NEVER = 3600000, DRESS = { content: NEVER, shipping: NEVER }, RESULT_AT = `/payment/result?status=cod&trackid=${ID.cash}`, TRACK_AT = `/track?id=${ID.shipped}`
  {
    const [a, b, c, d] = await Promise.all([waits(RESULT_AT, DRESS), waits(TRACK_AT, DRESS), waits(RESULT_AT, { status: NEVER }), waits(TRACK_AT, { status: NEVER })])
    is([a, b].every((v) => v.drawn && v.seconds >= 3.5 && v.seconds < 10 && !v.wa) && a.state === 'cash' && b.state === 'found', `the shop's own text never comes: the order is shown after a few seconds without it (confirmation ${a.seconds} s, tracker ${b.seconds} s), with the contact page for help`, [a, b])
    is([c, d].every((v) => v.drawn && v.seconds >= 11 && v.seconds < 19) && c.state === 'unchecked' && d.state === 'error', `the order's state never comes: the page says it could not check (confirmation ${c.seconds} s, tracker ${d.seconds} s) instead of waiting for ever`, [c, d])
  }
  mutant("the shop's own text is waited for without end", async () => { const v = await Promise.all([waits(RESULT_AT, DRESS, { opm: 'wait-content', longest: 10000 }), waits(TRACK_AT, DRESS, { opm: 'wait-content', longest: 10000 })]); return v.some((x) => x.drawn) })
  mutant("the order's state is waited for without end", async () => { const v = await Promise.all([waits(RESULT_AT, { status: NEVER }, { opm: 'wait-status', longest: 19000 }), waits(TRACK_AT, { status: NEVER }, { opm: 'wait-status', longest: 19000 })]); return v.some((x) => x.drawn) })

  // every other state, in both languages
  const ICON = { review: 'clock', unpaid: 'clock', refunded: 'clock', notfound: 'search', failed: 'close', cancelled: 'close', voided: 'close', stopped: 'close', error: 'close' }
  const STATES = [
    ['declined', landing(CB.declined), 'failed', { retry: true, number: true, bank: 'NOT CAPTURED' }],
    ['cancelled', landing(CB.cancelled), 'cancelled', { retry: true, number: true, bank: 'CANCELED' }],
    ['review', landing(CB.review), 'review', { number: true, order: true, track: true }],
    ['the bank took the money and the shop could not write it down', landing(CB.lost), 'review', { number: true, order: true, again: true, noRecord: true }],
    ['declined, then taken on a second try and not written down', landing(CB.lost2), 'review', { number: true, order: true, again: true, noRecord: true }],
    ['a second payment on a refunded order', landing(CB.second), 'review', { number: true, order: true, again: true, noRecord: true }],
    ['"review" for an order the shop does not know', `/payment/result?status=review&trackid=${ID.none}`, 'review', { number: true, again: true }],
    ['"success" typed over an unpaid order', `/payment/result?status=success&trackid=${ID.unpaid}`, 'unpaid', { retry: false, again: true, number: true }],
    ['"cancelled" typed over an unpaid order', `/payment/result?status=cancelled&trackid=${ID.unpaid}`, 'unpaid', { retry: false, again: true, number: true }],
    ['"success" typed over a declined order', `/payment/result?status=success&trackid=${ID.declined}`, 'failed', { retry: true, number: true }],
    ["the bank refused to start, naming the order", `/payment/result?status=error&reason=bank_error&order=${ID.unpaid}&payid=100202999111`, 'unpaid', { retry: false, again: true, number: true }],
    ['the bank refused to start, naming nothing', '/payment/result?status=error&reason=bank_error', 'error', { retry: true }],
    ["the bank's answer could not be read", '/payment/result?status=review&trackid=&payid=&ref=&reason=invalid_track_id', 'review', { trackAny: true }],
    ['a T-Pay payment the shop could not look up', landing(CB.unknown), 'review', { trackAny: true }],
    ['"cod" typed with no order', '/payment/result?status=cod', 'error', { retry: true }],
    ['an order the shop does not know', `/payment/result?status=cod&trackid=${ID.none}`, 'notfound', { number: true, trackAny: true }],
    ['refunded', `/payment/result?status=success&trackid=${ID.refunded}`, 'refunded', { number: true, shop: true }],
    ['voided', `/payment/result?status=success&trackid=${ID.voided}`, 'voided', { number: true, shop: true }],
    ['cancelled by the shop', `/payment/result?status=cod&trackid=${ID.stopped}`, 'stopped', { number: true, shop: true }],
    ['an older cash order that did not happen ("failed")', `/payment/result?status=cod&trackid=${ID.oldFailed}`, 'stopped', { number: true, shop: true }],
    ['paid, then cancelled by the shop', `/payment/result?status=success&trackid=${ID.paidStopped}`, 'stopped', { number: true, shop: true, msg: 'stoppedPaid' }],
  ]
  for (const lang of ['ar', 'en']) {
    for (const [what, path, kind, x] of STATES) {
      const w = lang === 'ar' ? 390 : 1280
      const at = `confirmation, ${what}, ${lang} ${w}px`
      const s = await open(strip(path), w, lang, { bag: [bagLine(PC, 1)], name: `result-${kind}-${lang}` })
      const f = await s.page.evaluate(FACTS, w), r = await s.page.evaluate(RESULT), st = await stored(s.page)
      const words = R(lang).states[kind], msg = x.msg ? R(lang)[x.msg] : words.msg
      sound(at, s, f, lang)
      is(r.state === kind && r.h1 === words.title && r.msg === msg && r.mark === 'plain' && r.markIcon === ICON[kind] && isBare(r.markFill) && r.said === words.title && r.title.startsWith(words.title), `${at}: "${words.title}", in plain words, under a plain ring (${ICON[kind]}), no tick; a screen reader hears it and the tab is named for it`, [r.state, r.h1, r.msg, r.mark, r.markIcon, r.markFill, r.said, r.title])
      is((r.id !== null) === Boolean(x.number) && r.summary === Boolean(x.order) && r.next.length === 0, `${at}: ${x.number ? 'the order number' : 'no order number'}, ${x.order ? 'the order' : 'no order summary'}, no "what happens next"`, [r.id, r.summary, r.next.length])
      // the bank's own record is shown only to the shopper the bank sent back (the key in the address), and for a
      // payment still being checked it is the numbers alone
      const keyed = /[?&]k=/.test(path) && !x.noRecord
      is(keyed ? r.receipt !== null && Boolean(r.receipt['payment-id']) && (kind === 'review' ? r.receipt.result === undefined && r.receipt.amount === undefined : r.receipt.result === R(lang).receipt.results[x.bank]) : r.receipt === null,
        `${at}: ${keyed ? (kind === 'review' ? "the bank's numbers for this payment, without \"approved\" or an amount" : `the bank's own record ("${R(lang).receipt.results[x.bank]}")`) : "no bank record (the address carries no key)"}`, r.receipt)
      const has = { retry: r.actions.some((a) => a.retry && a.href === '/cart' && a.text === R(lang).retry), again: r.actions.some((a) => a.again && a.text === R(lang).again), track: r.actions.some((a) => a.track), trackAny: r.actions.some((a) => a.href === (lang === 'en' ? '/track?lang=en' : '/track')), shop: r.actions.some((a) => a.href === '/shop') }
      is(['retry', 'again', 'track', 'trackAny', 'shop'].every((k) => has[k] === Boolean(x[k])) && r.actions.some((a) => a.href === '/'), `${at}: the next step is ${['retry', 'again', 'track', 'trackAny', 'shop'].filter((k) => x[k]).join(' + ') || 'home'} (and the way home), nothing else`, r.actions.map((a) => a.href ?? a.text))
      is(st.bag.length === 1 && st.recent.length === 0, `${at}: the bag is left alone and nothing joins the recent orders`, st)
      await s.close()
    }
  }
  {
    // review: the one state where trying again would charge twice
    const s = await open(landing(CB.review), 390, 'en'); const r = await s.page.evaluate(RESULT); await s.close()
    is(/Do not pay again/.test(r.msg) && !r.actions.some((a) => a.retry) && r.wa !== null && near(num(r.total), TRUTH.review.inv.amount) && r.totalName === T.en.cart.total, 'review: "Do not pay again", no way to try again, the order and its total, WhatsApp', [r.msg, r.actions.map((a) => a.href), r.totalName])
    // and it holds when the server cannot be asked at all (its database is what was away)
    const s0 = await tab(390, { fail: { status: 500, invoice: 500 }, bag: [bagLine(PC, 1)] }); await go(s0, landing(CB.lost), 'en', { name: 'result-review-unchecked-en' }); const r0 = await s0.page.evaluate(RESULT), st0 = await stored(s0.page); await s0.close()
    is(r0.state === 'review' && /Do not pay again/.test(r0.msg) && r0.id === ID.lost && !r0.actions.some((a) => a.retry || a.track) && r0.actions.some((a) => a.again) && st0.bag.length === 1, 'the money was taken, not written down, and the server does not answer: still "Do not pay again", with the number and Check again', [r0.state, r0.msg, r0.actions.map((a) => a.href ?? a.text)])
    // the bank's record in the order's row is of ANOTHER payment (the refunded one): a tab that still holds its key does not show it here
    const key1 = /[?&]k=([0-9]{9,11}\.[a-f0-9]{32})/.exec(landing(CB.first))?.[1] ?? ''
    const keep = `sessionStorage.setItem('sporta.receipt.${ID.second}', '${key1}')`
    const s1 = await open(landing(CB.second), 390, 'en', { init: keep }); const r1 = await s1.page.evaluate(RESULT); await s1.close()
    const s1b = await open(`/payment/result?status=refunded&trackid=${ID.second}`, 390, 'en', { init: keep }); const r1b = await s1b.page.evaluate(RESULT); await s1b.close()
    is(key1 !== '' && r1.state === 'review' && r1.receipt === null && r1b.state === 'refunded' && r1b.receipt?.['payment-id'] === '100202700001', "a second payment being checked does not show the first payment's numbers; the refunded order's own page does", [r1.state, r1.receipt, r1b.state, r1b.receipt])
    mutant("the first payment's numbers are shown for the second one", async () => { const x = await open(landing(CB.second), 390, 'en', { init: keep, opm: 'other-receipt' }); const q = await x.page.evaluate(RESULT); await x.close(); return q.receipt === null })
    mutant('a payment the shop could not write down reads "you can try again"', async () => { const x = await open(landing(CB.lost), 390, 'en', { opm: 'row-wins' }); const q = await x.page.evaluate(RESULT); await x.close(); return q.state === 'review' && !q.actions.some((a) => a.retry) })
    mutant('while only the bank says "being checked", the tracker (which says "not paid") is offered', async () => { const x = await open(landing(CB.lost), 390, 'en', { opm: 'review-track' }); const q = await x.page.evaluate(RESULT); await x.close(); return !q.actions.some((a) => a.track) })
    mutant('an older cash order that did not happen reads "the bank did not accept the payment"', async () => { const x = await open(`/payment/result?status=cod&trackid=${ID.oldFailed}`, 390, 'en', { opm: 'cash-failed' }); const q = await x.page.evaluate(RESULT); await x.close(); return q.state === 'stopped' })
    const s2 = await open(landing(CB.declined), 390, 'en'); const r2 = await s2.page.evaluate(RESULT); await s2.close()
    is(/no money was taken/.test(r2.msg) && /no money was taken/.test(T.en.result.states.cancelled.msg) && /لم يُخصم أي مبلغ/.test(T.ar.result.states.failed.msg) && /لا تدفع مرة أخرى/.test(T.ar.result.states.review.msg), 'declined and cancelled say that no money was taken; review says not to pay again, in both languages', r2.msg)
  }
  {
    // the server cannot be asked
    const s = await tab(390, { fail: { status: 500 }, bag: [bagLine(PC, 1)] }); await go(s, `/payment/result?status=cod&trackid=${ID.cash}`, 'en', { name: 'result-unchecked-en' })
    const r = await s.page.evaluate(RESULT), f = await s.page.evaluate(FACTS, 390), st = await stored(s.page)
    sound('confirmation, the server does not answer, en 390px', s, f, 'en')
    is(r.state === 'unchecked' && r.h1 === T.en.result.states.unchecked.title && r.mark === 'plain' && r.actions.some((a) => a.again) && !r.actions.some((a) => a.retry) && r.id === ID.cash && !r.summary && st.bag.length === 1,
      'the server does not answer: "We could not check your order" (not "confirmed", not "not found"), Check again, the bag untouched', [r.state, r.h1, r.actions.map((a) => a.text)])
    await s.page.unroute('**/api/api.php?r=status*')
    await s.page.click('[data-order-again]'); await s.page.waitForFunction(() => document.querySelector('[data-order-page]')?.dataset.state === 'cash', null, { timeout: 15000 }).catch(() => {})
    const r2 = await s.page.evaluate(RESULT); await s.close()
    is(r2.state === 'cash' && r2.summary && r2.h1 === T.en.result.states.cash.title, 'Check again asks the server again and shows what it says', [r2.state, r2.h1])
  }
  // the connection was away for everything: Check again brings the shop's WhatsApp number as well as the order
  async function backOnline(opm = '') {
    const s = await tab(390, { fail: { status: 500, content: 500, invoice: 500 }, opm }); await go(s, `/payment/result?status=cod&trackid=${ID.cash}`, 'en')
    const before = await s.page.evaluate(RESULT)
    for (const r of ['status', 'content', 'invoice']) await s.page.unroute(`**/api/api.php?r=${r}*`)
    await s.page.click('[data-order-again]'); await s.page.waitForFunction(() => document.querySelector('[data-order-page]')?.dataset.state === 'cash', null, { timeout: 15000 }).catch(() => {})
    const after = await s.page.evaluate(RESULT); await s.close(); return { before, after }
  }
  { const v = await backOnline(); is(v.before.state === 'unchecked' && v.before.wa === null && v.before.contact === '/contact' && v.after.state === 'cash' && v.after.wa !== null, "the connection was away: the contact page is offered, and Check again brings the order and the shop's WhatsApp number", [v.before.state, v.before.contact, v.after.state, v.after.wa]) }
  mutant("the shop's number, not read once, is not read again", async () => { const v = await backOnline('keep-failed-content'); return v.after.wa !== null })
  {
    // the order's lines cannot be read (the invoice call fails): the page is drawn without them and is still right
    const s = await tab(390, { fail: { invoice: 500 } }); await go(s, `/payment/result?status=cod&trackid=${ID.cash}`, 'en')
    const r = await s.page.evaluate(RESULT), f = await s.page.evaluate(FACTS, 390); await s.close()
    is(r.state === 'cash' && s.errs.length === 0 && r.summary && r.lines.length === 0 && r.subtotal === null && near(num(r.total), states[ID.cash].amount) && near(num(r.due), states[ID.cash].amount) && r.place === null && r.next.length === 3 && f.small.length === 0,
      "the order's lines cannot be read: the confirmation still stands, with the order's total from its own row and the amount to have ready", [r.state, r.lines.length, r.total, r.due])
    const t2 = await tab(390, { fail: { invoice: 500 } }); await go(t2, `/track?id=${ID.cash}`, 'en'); const k = await t2.page.evaluate(TRACK); await t2.close()
    is(k.state === 'found' && t2.errs.length === 0 && !k.summary && near(num(k.amount), states[ID.cash].amount) && k.steps.length === 4 && k.invoice !== null, "and the tracker shows the order's state and amount without them", [k.state, k.summary, k.amount])
  }
  for (const lang of ['ar', 'en']) {
    const s = await open(`/payment/result?status=cod&trackid=${ID.cashPaid}`, 390, lang, { name: `result-cash-paid-${lang}` }); const r = await s.page.evaluate(RESULT), f = await s.page.evaluate(FACTS, 390); await s.close()
    sound(`confirmation, a cash order the shop has marked as paid, ${lang} 390px`, s, f, lang)
    is(r.state === 'paid' && r.msg === R(lang).paidCash && r.totalName === R(lang).totalPaid && r.next.length === 3 && r.next[2] === R(lang).steps.payDone && r.due === null && r.note === null && r.receipt === null, `confirmation, a cash order the shop has marked as paid, ${lang}: "${R(lang).paidCash}", nothing to pay on delivery, no bank words`, [r.state, r.msg, r.totalName, r.next, r.due, r.note])
  }
  mutant('a cash order that is paid is thanked in the words of a card payment', async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.cashPaid}`, 390, 'en', { opm: 'card-words' }); const r = await s.page.evaluate(RESULT); await s.close(); return r.msg === R('en').paidCash })
  mutant('without the invoice the confirmation shows a total of nothing', async () => { const s = await tab(390, { fail: { invoice: 500 }, opm: 'inv-only' }); await go(s, `/payment/result?status=cod&trackid=${ID.cash}`, 'en'); const r = await s.page.evaluate(RESULT); await s.close(); return near(num(r.total), states[ID.cash].amount) })
  mutant('without the invoice the tracker still draws an order summary', async () => { const s = await tab(390, { fail: { invoice: 500 }, opm: 'summary-always' }); await go(s, `/track?id=${ID.cash}`, 'en'); const k = await s.page.evaluate(TRACK).catch(() => ({ summary: true })); await s.close(); return !k.summary })
  mutant('a refusal from the server reads as "no such order"', async () => { const s = await tab(390, { fail: { status: 500 }, opm: 'refusal-null' }); await go(s, `/payment/result?status=cod&trackid=${ID.cash}`, 'en'); const r = await s.page.evaluate(RESULT); await s.close(); return r.state === 'unchecked' })
  {
    // an order from before the shop kept each line; and one with no delivery time saved; and no WhatsApp number saved
    for (const lang of ['ar', 'en']) {
      const s = await open(`/payment/result?status=cod&trackid=${ID.old}`, 390, lang, { name: `result-old-${lang}` }); const r = await s.page.evaluate(RESULT), f = await s.page.evaluate(FACTS, 390)
      sound(`confirmation, an order with no line rows, ${lang} 390px`, s, f, lang)
      is(r.state === 'paid' && r.msg === K(lang).notes.delivered && r.summary && r.lines.length === 0 && r.subtotal === null && r.delivery === null && near(num(r.total), 12.5) && r.totalName === R(lang).totalPaid && r.place.includes('Kaifan') && r.next.length === 0 && r.note === null,
        `confirmation, an order with no line rows, ${lang}: still right: paid and delivered, its total alone (no "subtotal" over lines that are not there), its area, and no "we prepare your order"`, [r.state, r.msg, r.lines.length, r.subtotal, r.total, r.place, r.next.length])
      await s.close()
    }
    // the confirmation read again later: the order has moved on, and the page says where it is
    for (const lang of ['ar', 'en']) {
      const a = await open(`/payment/result?status=cod&trackid=${ID.shipped}`, 390, lang, { name: `result-shipped-${lang}` }); const ra = await a.page.evaluate(RESULT), fa = await a.page.evaluate(FACTS, 390); await a.close()
      sound(`confirmation, read again once the order is on its way, ${lang} 390px`, a, fa, lang)
      is(ra.state === 'cash' && ra.h1 === R(lang).states.cash.title && ra.msg === K(lang).notes.shipped && ra.next.length === 0 && ra.time === null && ra.totalName === R(lang).totalCash && ra.note === T[lang].checkout.codNote && ra.actions[0].track,
        `confirmation, read again once the order is on its way, ${lang}: it says where the order is (not "we prepare your order"); the cash is still to be paid`, [ra.msg, ra.next.length, ra.totalName])
      const b = await open(`/payment/result?status=cod&trackid=${ID.done}`, 390, lang); const rb = await b.page.evaluate(RESULT); await b.close()
      is(rb.state === 'cash' && rb.msg === K(lang).notes.delivered && rb.next.length === 0 && rb.totalName === T[lang].cart.total && rb.note === null && rb.due === null,
        `confirmation, read again after delivery, ${lang}: "delivered", and nothing "to pay on delivery" any more`, [rb.msg, rb.totalName, rb.note])
    }
    mutant('a delivered order is still told "we prepare your order"', async () => { const a = await open(`/payment/result?status=cod&trackid=${ID.shipped}`, 390, 'en', { opm: 'stale-next' }); const r = await a.page.evaluate(RESULT); await a.close(); return r.next.length === 0 })
    const s = await open(`/payment/result?status=cod&trackid=${ID.notime}`, 390, 'en'); const r = await s.page.evaluate(RESULT); await s.close()
    is(r.state === 'cash' && r.time === null && r.next[0] === T.en.result.steps.prepare && !/\d/.test(r.next[0] + r.next[1]), 'no delivery time saved for the governorate: none is written (the page has no time of its own)', [r.time, r.next])
    await saveContact('')
    const s2 = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en'); const r2 = await s2.page.evaluate(RESULT), f2 = await s2.page.evaluate(FACTS, 390); await s2.close()
    is(r2.wa === null && r2.contact === '/contact' && !/wa\.me/.test(r2.text) && f2.small.length === 0, 'no WhatsApp number saved: no WhatsApp link, the contact page instead (44px)', [r2.wa, r2.contact])
    mutant('WhatsApp falls back to a number typed into the code', async () => { const b = await saveContact(''); const s3 = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { opm: 'typed-wa' }); const r3 = await s3.page.evaluate(RESULT); await s3.close(); await saveContact(WA); return b.status === 200 && r3.wa === null })
    await saveContact(WA)
  }
  mutant('the page writes a delivery time of its own', async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.notime}`, 390, 'en', { opm: 'own-time' }); const r = await s.page.evaluate(RESULT); await s.close(); return r.time === null })
  mutant("the owner's delivery time is not shown", async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { opm: 'no-time' }); const r = await s.page.evaluate(RESULT); await s.close(); return r.time === `${T.en.result.time}: ${TIME.en}` })
  mutant('a typed "success" is believed', async () => { const s = await open(`/payment/result?status=success&trackid=${ID.unpaid}`, 390, 'en', { opm: 'address-believed' }); const r = await s.page.evaluate(RESULT); await s.close(); return r.state === 'unpaid' && r.mark === 'plain' })
  mutant('a typed "cod" with no order confirms', async () => {
    // (with nothing to confirm the page may not draw at all: that is red too)
    const s = await tab(390, { opm: 'cod-believed' }); await s.page.goto(addr('/payment/result?status=cod', 'en'), { waitUntil: 'load' }); await s.page.waitForTimeout(1500)
    const r = await s.page.evaluate(RESULT).catch(() => ({})); await s.close(); return r.state === 'error' && r.h1 === T.en.result.states.error.title
  })
  mutant('a payment still being checked is shown as "Approved"', async () => { if (!/[?&]k=/.test(landing(CB.review))) return 'the review return carries no key: nothing to cut'; const s = await open(landing(CB.review), 390, 'en', { opm: 'review-approved' }); const r = await s.page.evaluate(RESULT); await s.close(); return r.receipt !== null && r.receipt.result === undefined && r.receipt.amount === undefined })
  mutant('review offers to try again', async () => { const s = await open(landing(CB.review), 390, 'en', { opm: 'review-retry' }); const r = await s.page.evaluate(RESULT); await s.close(); return !r.actions.some((a) => a.retry) })
  {
    // THE KEY, WHOEVER READS THE ADDRESS FIRST. The shop's add-on script reads this address too: it keeps the key for the
    // tab under its own name and takes it out of the address, sometimes before the page has looked.
    const alone = await open(landing(CB.paid), 390, 'en', { noAddon: true }); const ra = await alone.page.evaluate(RESULT)
    const asked = alone.reqs.filter((u) => /r=status/.test(u)).length; await alone.close()
    is(ra.state === 'paid' && ra.receipt && ra.receipt['payment-id'] === '100202555111' && !/[?&]k=/.test(ra.url) && asked === 1, "without the shop's add-on script: the page itself shows the bank's record, takes the key out of the address, and asks for the order's state once", [ra.receipt, ra.url, asked])
    // the add-on, first: the address has already lost the key when the page starts, and the key is in the add-on's keep
    const first = `(() => { try { const q = new URLSearchParams(location.search); const k = q.get('k'); if (k && location.pathname === '/payment/result') { sessionStorage.setItem('sporta.rcpt', JSON.stringify({ t: q.get('trackid'), k })); q.delete('k'); history.replaceState(history.state, '', location.pathname + '?' + q) } } catch (e) {} })()`
    const late = await open(landing(CB.paid), 390, 'en', { noAddon: true, init: first }); const rl = await late.page.evaluate(RESULT); await late.close()
    is(rl.state === 'paid' && rl.receipt && rl.receipt['payment-id'] === '100202555111' && !/[?&]k=/.test(rl.url), "the add-on read the address first (the key is gone from it): the bank's record is still shown", [rl.receipt, rl.url])
    mutant("the key the add-on kept is not looked for", async () => { const x = await open(landing(CB.paid), 390, 'en', { noAddon: true, init: first, opm: 'no-stash' }); const r = await x.page.evaluate(RESULT); await x.close(); return r.receipt !== null })
    // the shop's saved text is asked for once on a visit: the shop page reads its categories from the answer this page had
    // (the app by itself: public/boot.js would hide a second request)
    const visit = async (opm = '') => { const x = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { noAddon: true, noBoot: true, opm }); await x.page.click('[data-order-actions] a[href="/shop"]'); await x.page.waitForURL('**/shop**', { timeout: 15000 }); await x.page.waitForTimeout(1200); const n = x.reqs.filter((u) => /r=content/.test(u)).length; await x.close(); return n }
    const times = await visit()
    is(times === 1, "from the confirmation to the shop: the shop's saved text is asked for once, not by each page", times)
    mutant("each page asks for the shop's saved text again", async () => (await visit('content-twice')) === 1)
    const withIt = await open(landing(CB.paid), 390, 'en'); const n = withIt.reqs.filter((u) => /r=status/.test(u)).length; await withIt.close()
    console.log(`note the order's state is asked for ${n} time(s) on a load of the confirmation: once by the page, the rest by public/sporta-features.js (PAYMENT RECEIPT), which draws nothing on this page`)
  }
  mutant("the bank's key stays in the address", async () => { const s = await open(landing(CB.paid), 390, 'en', { opm: 'keep-k', noAddon: true }); const r = await s.page.evaluate(RESULT); await s.close(); return !/[?&]k=/.test(r.url) })
  mutant("the buyer's initial is printed", async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { opm: 'name' }); const r = await s.page.evaluate(RESULT); await s.close(); return !r.sumText.includes(TRUTH.cash.inv.customer_name) })
  mutant('an order with no lines prints a subtotal', async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.old}`, 390, 'en', { opm: 'adds' }); const r = await s.page.evaluate(RESULT); await s.close(); return r.subtotal === null && r.delivery === null })
  mutant('the amount to have ready is the subtotal, not the total', async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { opm: 'due-subtotal' }); const r = await s.page.evaluate(RESULT); await s.close(); return near(num(r.due), TRUTH.cash.inv.amount) })
  mutant('the page is drawn in pieces (the title first, the order later)', async () => {
    const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { opm: 'pieces', delay: { status: 220, invoice: 700 } }); const fr = await frames(s.page); await s.close()
    return fr.filter((x) => x.h1 && !(x.num && x.sum && x.lines === 2 && x.next && x.acts)).length === 0
  })
  // paper: the confirmation and the tracker are black on white, whatever theme the screen is in, and hold no buttons
  const PAPER = () => {
    const sec = document.querySelector('[data-order-page]'), cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true })
    const rgba = (col) => { cx.clearRect(0, 0, 1, 1); cx.fillStyle = 'rgba(0,0,0,0)'; cx.fillStyle = col; cx.fillRect(0, 0, 1, 1); return [...cx.getImageData(0, 0, 1, 1).data] }
    const L = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]) }
    const onWhite = (col) => { const c = rgba(col), a = c[3] / 255; return 1.05 / (L([0, 1, 2].map((i) => c[i] * a + 255 * (1 - a))) + 0.05) }
    const shown = (el) => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' }
    const faint = [], dark = []
    const edges = [...sec.querySelectorAll('.op-panel, .card, .op-lines > li + li')].filter(shown).map((el) => Math.round(onWhite(getComputedStyle(el).borderTopColor) * 10) / 10)
    const walk = document.createTreeWalker(sec, NodeFilter.SHOW_TEXT)
    for (let n = walk.nextNode(); n; n = walk.nextNode()) { const el = n.parentElement; if (!n.nodeValue.trim() || !el || el.closest('.sr-only') || !shown(el)) continue; const c = onWhite(getComputedStyle(el).color); if (c < 4.5) faint.push(`${n.nodeValue.trim().slice(0, 20)} ${c.toFixed(1)}`) }
    for (const li of sec.querySelectorAll('.op-next > li')) { const c = onWhite(getComputedStyle(li, '::before').color); if (c < 4.5) faint.push(`step number ${c.toFixed(1)}`) }
    for (const el of [document.documentElement, document.body, sec, ...sec.querySelectorAll('*')]) { if (!shown(el)) continue; const c = rgba(getComputedStyle(el).backgroundColor); if (c[3] > 30 && L(c) < 0.6) dark.push(`${el.tagName}.${String(el.className.baseVal ?? el.className).slice(0, 24)}`) }
    return { faint, dark, edges, controls: [...sec.querySelectorAll('a, button, input')].filter(shown).map((x) => x.textContent.trim().slice(0, 20) || x.tagName), min: getComputedStyle(sec).minHeight, text: sec.innerText.replace(/\s+/g, ' ') }
  }
  async function onPaper(path, lang, css = '') { const s = await open(path, 390, lang, { css }); await s.page.emulateMedia({ media: 'print' }); const p = await s.page.evaluate(PAPER); await s.close(); return p }
  for (const lang of ['ar', 'en']) {
    for (const [what, path, id] of [['the confirmation', `/payment/result?status=cod&trackid=${ID.cash}`, ID.cash], ['the tracker', `/track?id=${ID.shipped}`, ID.shipped]]) {
      const p = await onPaper(path, lang)
      is(p.faint.length === 0 && p.dark.length === 0 && p.edges.length > 1 && p.edges.every((x) => x >= 2) && p.controls.length === 0 && (p.min === '0px' || p.min === 'auto') && p.text.includes(id) && p.text.includes('Salmiya'), `on paper ${what} (${lang}) is dark words on white, with no fills, edges that can be seen (${Math.min(...p.edges)}:1), no buttons and no empty screen height; the number and the order are on it`, [p.faint.slice(0, 2), p.dark.slice(0, 2), p.edges, p.controls, p.min])
    }
  }
  const PRINTED = `/payment/result?status=cod&trackid=${ID.cash}`
  mutant('on paper the words stay light', async () => { const p = await onPaper(PRINTED, 'en', '@media print{:root:root:root [data-order-page] *{color:#9aa3ae!important}}'); return p.faint.length === 0 })
  mutant('on paper the step numbers stay orange', async () => { const p = await onPaper(PRINTED, 'en', '@media print{:root:root:root [data-order-page] *::before{color:#ff7b17!important}}'); return p.faint.length === 0 })
  mutant('on paper the panels stay charcoal', async () => { const p = await onPaper(PRINTED, 'en', '@media print{:root:root:root [data-order-page] .op-panel{background-color:#1b2026!important}}'); return p.dark.length === 0 })
  mutant('on paper the edges are the screen\'s white ones', async () => { const p = await onPaper(PRINTED, 'en', '@media print{:root:root:root [data-order-page] *{border-color:rgb(255 255 255 / 0.12)!important}}'); return p.edges.every((x) => x >= 2) })
  mutant('the buttons are printed', async () => { const p = await onPaper(PRINTED, 'en', '@media print{:root .no-print{display:block!important}}'); return p.controls.length === 0 })
  mutant('a printed page holds a screen\'s height', async () => { const p = await onPaper(PRINTED, 'en', '@media print{:root .op-page{min-height:60rem!important}}'); return p.min === '0px' || p.min === 'auto' })

  // ---------- the bag and this device, with the tab's memory written as the checkout writes it
  console.log('# C2. the bag, the attempt and the recent orders')
  const sentFor = (track, lines, lang = 'en') => ({ id: track, lang, lines })
  const cashLines = TWO.map((l) => ({ slug: l.slug, size: l.size, fit: l.fit ?? null, qty: l.qty }))
  async function bagAfter({ opm = '', track = ID.cash, sent = sentFor(ID.cash, cashLines), attempt = null, bag, path = null } = {}) {
    const s = await open(path ?? `/payment/result?status=cod&trackid=${track}`, 390, 'en', { opm, sent, attempt, bag })
    const st = await stored(s.page), r = await s.page.evaluate(RESULT)
    return { s, st, r }
  }
  const mine = [bagLine(PA, 2, 'oversize'), bagLine(PB, 1), bagLine(PC, 1)]
  {
    const { s, st } = await bagAfter({ bag: mine })
    is(st.bag.join(' ') === [`${PA.slug}/${PA.size}/oversizex1`, `${PC.slug}/${PC.size}/-x1`].sort().join(' '), 'the order this tab sent stands: exactly the ordered pieces leave the bag (one of two stays, a piece that was not ordered stays)', st.bag)
    is(st.recent.join() === ID.cash && st.attempt === null && st.sent && st.sent.id === ID.cash && st.sent.lines === undefined, 'and the order joins the recent orders of this device; the lines are forgotten once taken', st)
    await s.page.reload({ waitUntil: 'load' }); await settle(s.page)
    const again = await stored(s.page); await s.close()
    is(again.bag.join(' ') === st.bag.join(' '), 'a reload of the confirmation takes nothing more out of the bag', again.bag)
  }
  {
    // the shopper takes the number off the list on the tracker, then walks back to the confirmation
    const forgets = async (opm = '') => {
      const { s } = await bagAfter({ bag: mine, opm })
      await s.page.click('[data-order-track]'); await s.page.waitForSelector('[data-track-recent] .op-chip__x'); await s.page.waitForSelector('[data-track-card]')
      await s.page.click('[data-track-recent] .op-chip__x'); await s.page.waitForTimeout(200)
      const gone = (await stored(s.page)).recent
      await s.page.goBack(); await s.page.waitForSelector('[data-order-result]'); await settle(s.page)
      const back = (await stored(s.page)).recent, r = await s.page.evaluate(RESULT); await s.close(); return { gone, back, state: r.state }
    }
    const v = await forgets()
    is(v.gone.length === 0 && v.back.length === 0 && v.state === 'cash', 'a number the shopper took off the list on the tracker stays off it when they walk back to the confirmation', v)
    mutant('a forgotten order is put back on the list by its confirmation', async () => { const x = await forgets('remember-again'); return x.back.length === 0 })
  }
  mutant('the whole bag is emptied, not the ordered pieces', async () => { const { s, st } = await bagAfter({ bag: mine, opm: 'whole-bag' }); await s.close(); return st.bag.length === 2 })
  mutant('the ordered pieces are taken out again on every visit', async () => {
    const { s } = await bagAfter({ bag: mine, opm: 'lines-twice' }); await s.page.reload({ waitUntil: 'load' }); await settle(s.page); const st = await stored(s.page); await s.close()
    return st.bag.join(' ') === [`${PA.slug}/${PA.size}/oversizex1`, `${PC.slug}/${PC.size}/-x1`].sort().join(' ')
  })
  {
    const { s, st, r } = await bagAfter({ bag: mine, sent: null })
    is(r.state === 'cash' && st.bag.length === 3 && st.recent.length === 0, "somebody else's confirmation link (an order this tab did not send): the bag is left alone and the order does not join this device's list", st); await s.close()
    const other = await bagAfter({ bag: mine, sent: sentFor(ID.notime, cashLines) })
    is(other.st.bag.length === 3 && other.st.recent.length === 0 && other.st.sent.lines.length === 2, "another order's confirmation: this tab's own order keeps its lines for its own page", other.st); await other.s.close()
    const unpaid = await bagAfter({ bag: mine, track: ID.unpaid, sent: sentFor(ID.unpaid, cashLines), attempt: { fp: 'x', id: ID.unpaid }, path: `/payment/result?status=success&trackid=${ID.unpaid}` })
    is(unpaid.r.state === 'unpaid' && unpaid.st.bag.length === 3 && unpaid.st.recent.length === 0 && unpaid.st.attempt?.id === ID.unpaid, 'an order that is not paid: nothing leaves the bag, and the attempt is kept (trying again is the same order)', unpaid.st); await unpaid.s.close()
    const closed = await bagAfter({ bag: mine, track: ID.declined, sent: sentFor(ID.declined, cashLines), attempt: { fp: 'x', id: ID.declined }, path: landing(CB.declined) })
    is(closed.r.state === 'failed' && closed.st.bag.length === 3 && closed.st.attempt === null, 'a declined payment: the bag is kept and the attempt ends (the next try is a new order)', closed.st); await closed.s.close()
    const off = await bagAfter({ bag: mine, track: ID.stopped, sent: sentFor(ID.stopped, cashLines), attempt: { fp: 'x', id: ID.stopped } })
    is(off.r.state === 'stopped' && off.st.bag.length === 3 && off.st.attempt === null && off.st.recent.length === 0, 'an order the shop cancelled: the bag is kept and the attempt ends (the next try is a new order)', off.st); await off.s.close()
    for (const [what, k] of [['being checked', 'review'], ['declined first, then taken and not written down', 'lost2']]) {
      const held = await bagAfter({ bag: mine, track: ID[k], sent: sentFor(ID[k], cashLines), attempt: { fp: 'x', id: ID[k] }, path: landing(CB[k]) })
      is(held.r.state === 'review' && held.st.bag.length === 3 && held.st.attempt?.id === ID[k] && held.st.recent.length === 0, `a payment ${what}: the bag and the attempt are kept (a new number would be a second order for the same bag)`, held.st); await held.s.close()
    }
    const old = await bagAfter({ bag: mine, sent: null, attempt: { fp: 'x', id: ID.cash } })
    is(old.st.bag.length === 0 && old.st.attempt === null, 'a tab from before this change (an attempt, no list of lines): its bag is emptied for its own order, as before', old.st); await old.s.close()
  }
  mutant("somebody else's confirmation link empties the bag", async () => { const { s, st } = await bagAfter({ bag: mine, sent: null, opm: 'foreign-bag' }); await s.close(); return st.bag.length === 3 })
  mutant('any confirmation joins the recent orders', async () => { const { s, st } = await bagAfter({ bag: mine, sent: null, opm: 'remember-all' }); await s.close(); return st.recent.length === 0 })
  mutant('an order the shop cancelled keeps its attempt', async () => { const x = await bagAfter({ bag: mine, track: ID.stopped, sent: sentFor(ID.stopped, cashLines), attempt: { fp: 'x', id: ID.stopped }, opm: 'keep-stopped' }); await x.s.close(); return x.st.attempt === null })
  mutant('a payment being checked ends the attempt: the next press of Pay is a second order', async () => { const x = await bagAfter({ bag: mine, track: ID.lost2, sent: sentFor(ID.lost2, cashLines), attempt: { fp: 'x', id: ID.lost2 }, path: landing(CB.lost2), opm: 'review-ends' }); await x.s.close(); return x.st.attempt?.id === ID.lost2 })
  mutant('a declined payment keeps its attempt', async () => { const x = await bagAfter({ bag: mine, track: ID.declined, sent: sentFor(ID.declined, cashLines), attempt: { fp: 'x', id: ID.declined }, path: landing(CB.declined), opm: 'keep-attempt' }); await x.s.close(); return x.st.attempt === null })

  // ---------- Copy
  {
    const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'ar', { grant: true })
    const before = await s.page.evaluate(RESULT)
    await s.page.click('.op-copy'); await s.page.waitForTimeout(150)
    const after = await s.page.evaluate(RESULT), clip = await s.page.evaluate(() => navigator.clipboard.readText())
    is(clip === ID.cash && [...clip].every((ch) => /[A-Z0-9]/.test(ch)) && [...before.id].every((ch) => /[A-Z0-9]/.test(ch)), 'Copy puts exactly the number on the clipboard, and the printed number holds no invisible character', [[...clip].map((ch) => ch.codePointAt(0).toString(16)).join(' ')])
    is(after.copied && after.copyWord === T.ar.result.copied && after.copySaid === T.ar.result.copied && near(after.copy.w, before.copy.w, 0.5) && near(after.copy.x, before.copy.x, 0.5) && near(after.idBox.x, before.idBox.x, 0.5), 'the button says "Copied" (to a screen reader too) and nothing moves: it keeps its width and its place', [before.copy, after.copy, after.copyWord])
    await s.page.waitForTimeout(2600)
    const later = await s.page.evaluate(RESULT); await s.close()
    is(!later.copied && later.copyWord === T.ar.result.copy && later.copySaid === '', 'and goes back to "Copy" after a moment', [later.copyWord, later.copySaid])
    const old = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { grant: true, init: 'navigator.clipboard.writeText = () => Promise.reject(new Error("blocked"))' })
    await old.page.click('.op-copy'); await old.page.waitForTimeout(150)
    const r3 = await old.page.evaluate(RESULT), clip3 = await old.page.evaluate(() => navigator.clipboard.readText()); await old.close()
    is(clip3 === ID.cash && r3.copied, 'a browser that refuses the clipboard call still copies (the selection way)', [clip3, r3.copied])
    const none = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { init: 'navigator.clipboard.writeText = () => Promise.reject(new Error("blocked")); document.execCommand = () => false' })
    await none.page.click('.op-copy'); await none.page.waitForTimeout(150)
    const r4 = await none.page.evaluate(RESULT), f4 = await none.page.evaluate(FACTS, 390); await none.close()
    is(!r4.copied && r4.copyAlert === T.en.result.copyFailed && f4.sideways <= 0, 'a copy that could not be made says so, and says what to do', [r4.copied, r4.copyAlert])
  }
  mutant('the copied number carries invisible marks', async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { grant: true, opm: 'copy-marks' }); await s.page.click('.op-copy'); await s.page.waitForTimeout(150); const clip = await s.page.evaluate(() => navigator.clipboard.readText()); await s.close(); return clip === ID.cash })
  mutant('the printed number carries invisible marks', async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { opm: 'marks' }); const r = await s.page.evaluate(RESULT); await s.close(); return [...r.id].every((ch) => /[A-Z0-9]/.test(ch)) })
  mutant('"Copied" is wider than "Copy" and pushes the number', async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'ar', { grant: true, css: '.op-copy > span.invisible{display:none!important}' }); const b = await s.page.evaluate(RESULT); await s.page.click('.op-copy'); await s.page.waitForTimeout(150); const a = await s.page.evaluate(RESULT); await s.close(); return near(a.copy.w, b.copy.w, 0.5) })
  mutant('the selection way of copying is gone', async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { grant: true, opm: 'no-fallback', init: 'navigator.clipboard.writeText = () => Promise.reject(new Error("blocked"))' }); await s.page.click('.op-copy'); await s.page.waitForTimeout(150); const r = await s.page.evaluate(RESULT); await s.close(); return r.copied })
  mutant('a copy that failed says "Copied"', async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { opm: 'always-copied', init: 'navigator.clipboard.writeText = () => Promise.reject(new Error("blocked")); document.execCommand = () => false' }); await s.page.click('.op-copy'); await s.page.waitForTimeout(150); const r = await s.page.evaluate(RESULT); await s.close(); return !r.copied && r.copyAlert === T.en.result.copyFailed })

  // =====================================================================================================================
  // D. THE TRACKER
  // =====================================================================================================================
  console.log('# D. the tracker')
  for (const lang of ['ar', 'en']) {
    for (const w of [320, 390, 768, 1280]) {
      const at = `tracker, on its way, ${lang} ${w}px`
      const s = await open(`/track?${w === 768 ? 'trackid' : 'id'}=${ID.shipped}`, w, lang, { delay: { status: 220, invoice: 380 }, recent: [{ id: ID.cash, at: Date.now() - 3600e3 }, { id: ID.shipped, at: Date.now() - 7200e3 }], name: `track-shipped-${lang}-${w}` })
      const f = await s.page.evaluate(FACTS, w), k = await s.page.evaluate(TRACK), c = await cls(s.page), fr = await frames(s.page)
      const st = TRUTH.shipped.st, inv = TRUTH.shipped.inv
      sound(at, s, f, lang)
      is(k.state === 'found' && k.box === ID.shipped && k.id === ID.shipped && k.cards === 1 && k.idFont >= 21.5, `${at}: the address opens the order at once (${w === 768 ? '?trackid=' : '?id='}): the box holds the number and the card shows it, large`, [k.state, k.box, k.id])
      is(fr.length > 3 && fr.every((x) => x.state !== 'idle' && x.box === ID.shipped) && fr.some((x) => x.state === 'loading'), `${at}: the empty form is never shown first`, fr.slice(0, 2))
      is(k.pay === 'cash' && k.payWord === K(lang).pay.cash && near(num(k.amount), st.amount) && k.amountNote === K(lang).due, `${at}: the amount, and that it is paid to the driver in cash`, [k.pay, k.payWord, k.amount, k.amountNote])
      is(k.note === K(lang).notes.shipped, `${at}: one sentence for where the order is and what comes next`, k.note)
      const reached = k.steps.filter((x) => x.state !== 'next'), time = (name) => st.events.find((e) => e.status === name)?.occurred_at
      is(k.steps.map((x) => `${x.step}:${x.state}`).join(' ') === 'unfulfilled:done packed:done shipped:now delivered:next' && k.steps.every((x) => x.name === K(lang).steps[x.step] && x.said === `(${K(lang).stepState[x.state]})`) && k.steps[2].now && k.steps.filter((x) => x.now).length === 1,
        `${at}: the four steps: two done, "on its way" now, delivery to come; each says its state in words, not by colour alone`, k.steps.map((x) => [x.step, x.state, x.said]))
      is(reached.length === 3 && reached.every((x) => shownAt(x.time, time(x.step), lang)) && k.steps[3].time === null, `${at}: each reached step carries its date, in Kuwait time; the step to come carries none`, k.steps.map((x) => x.time))
      is(k.steps.every((x) => x.nameFont >= 12 && (x.timeFont === null || x.timeFont >= 12) && !x.nameCut), `${at}: no step name or date under 12px, none cut`, k.steps.map((x) => [x.nameFont, x.timeFont, x.nameCut]))
      is(contrast(k.steps[3].ink, k.cardGround) >= 4.5, `${at}: the step still to come can be read (${contrast(k.steps[3].ink, k.cardGround).toFixed(1)}:1)`, [k.steps[3].ink, k.cardGround])
      is(k.stepsDir === (lang === 'ar' ? 'rtl' : 'ltr') && k.steps.every((x) => (lang === 'ar' ? x.markX > x.textX : x.markX < x.textX)) && k.steps[0].tick && k.steps[1].tick && !k.steps[2].tick && !k.steps[3].tick, `${at}: the steps run ${lang === 'ar' ? 'from the right in Arabic' : 'from the left'}: mark first, then the name; done steps are ticked`, k.steps.map((x) => [Math.round(x.markX), Math.round(x.textX), x.tick]))
      is(isOrange(k.steps[0].markFill) && isOrange(k.steps[1].markFill) && isBare(k.steps[2].markFill) && isOrange([...k.steps[2].markEdge, 255]) && isBare(k.steps[3].markFill) && !isOrange([...k.steps[3].markEdge, 255]) && contrast(k.steps[3].markEdge, k.cardGround) >= 3,
        `${at}: done is a filled orange disc, "now" an orange ring, to come a grey ring that can be seen (${contrast(k.steps[3].markEdge, k.cardGround).toFixed(1)}:1)`, k.steps.map((x) => [x.markFill, x.markEdge]))
      is(k.steps.slice(0, 3).every((x) => x.thread && Math.abs(x.thread.x - x.markMid) <= 1.5) && k.steps[3].thread === null && isOrange(k.steps[0].thread.colour) && isOrange(k.steps[1].thread.colour) && !isOrange(k.steps[2].thread.colour),
        `${at}: a thread joins the marks through their middles, orange as far as the order has come, and ends at the last one`, k.steps.map((x) => [Math.round(x.markMid * 10) / 10, x.thread]))
      const want = linesOf(inv, lang)
      is(k.summary && k.lines.length === want.length && want.every((l, i) => k.lines[i].name === l.name && near(num(k.lines[i].total), l.total)) && near(num(k.total), inv.amount) && k.totalName === R(lang).totalCash && k.place.includes(BUYER.area),
        `${at}: what is in the order (the server's lines and total) and the area it goes to`, [k.lines, k.total, k.totalName, k.place])
      is(k.invoice === `/invoice/${ID.shipped}${lang === 'en' ? '?lang=en' : ''}` && k.returns === null && k.wa === `https://wa.me/${WA}?text=${encodeURIComponent(R(lang).waText.replace('{id}', ID.shipped))}`, `${at}: links to the invoice and to WhatsApp with the number; no returns link before delivery`, [k.invoice, k.returns, k.wa])
      is(k.recent.length === 2 && k.recent[0].id === ID.cash && k.recent.filter((x) => x.shown).map((x) => x.id).join() === ID.shipped && k.recent.every((x) => x.dir === 'ltr' && x.go.h >= 43.5 && x.x.w >= 43.5 && x.x.h >= 43.5 && x.forget === K(lang).forget.replace('{id}', x.id)) && k.recentNote === K(lang).recentNote,
        `${at}: the recent orders of this device, newest first, each a 44px link with a 44px "remove" that names it; the one on the screen is marked as such`, k.recent)
      is(!JSON.stringify(k).includes(BUYER.name) && !k.text.includes('Quince') && !k.text.includes(BUYER.building), `${at}: nothing of the buyer on the tracker`, '')
      is(c.cls <= 0.01, `${at}: nothing moves when the order arrives (layout shift ${c.cls})`, c.shifts)
      is(k.said === K(lang).notes.shipped, `${at}: a screen reader hears the answer`, k.said)
      await s.close()
    }
  }
  mutant('the tracker no longer holds a screen\'s height', async () => { const s = await open(`/track?id=${ID.shipped}`, 768, 'en', { delay: { status: 220, invoice: 380 }, css: '.op-page{min-height:0!important}' }); const c = await cls(s.page); await s.close(); return c.cls <= 0.01 })
  mutant('step names at 10px', async () => { const s = await open(`/track?id=${ID.shipped}`, 390, 'en', { css: '.op-steps__name{font-size:10px!important}.op-steps__time{font-size:10px!important}' }); const k = await s.page.evaluate(TRACK); await s.close(); return k.steps.every((x) => x.nameFont >= 12 && (x.timeFont === null || x.timeFont >= 12)) })
  mutant('step names cut with an ellipsis', async () => { const s = await open(`/track?id=${ID.shipped}`, 320, 'en', { css: '.op-steps__name{display:block;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;max-width:3rem}' }); const k = await s.page.evaluate(TRACK); await s.close(); return k.steps.every((x) => !x.nameCut) })
  mutant('a step to come too faint to read', async () => { const s = await open(`/track?id=${ID.shipped}`, 390, 'en', { css: '.op-steps__name{color:#4b5563!important}[data-step-state="done"] .op-steps__name,[data-step-state="now"] .op-steps__name{color:#e8eaed!important}' }); const k = await s.page.evaluate(TRACK); await s.close(); return contrast(k.steps[3].ink, k.cardGround) >= 4.5 })
  mutant('a step to come is drawn like a finished one', async () => { const s = await open(`/track?id=${ID.shipped}`, 390, 'en', { css: '.op-steps__mark{background:#ff7b17!important;border-color:#ff7b17!important}' }); const k = await s.page.evaluate(TRACK); await s.close(); return isBare(k.steps[3].markFill) && isBare(k.steps[2].markFill) })
  mutant('the ring of a step to come cannot be seen', async () => { const s = await open(`/track?id=${ID.shipped}`, 390, 'en', { css: '[data-step-state="next"] > .op-steps__mark{border-color:#30363e!important}' }); const k = await s.page.evaluate(TRACK); await s.close(); return contrast(k.steps[3].markEdge, k.cardGround) >= 3 })
  mutant('the thread runs down the wrong side in Arabic', async () => { const s = await open(`/track?id=${ID.shipped}`, 390, 'ar', { css: '.op-steps > li::after{inset-inline-start:auto!important;left:calc(0.75rem - 1px)!important}' }); const k = await s.page.evaluate(TRACK); await s.close(); return k.steps.slice(0, 3).every((x) => x.thread && Math.abs(x.thread.x - x.markMid) <= 1.5) })
  mutant('the thread is orange all the way down', async () => { const s = await open(`/track?id=${ID.shipped}`, 390, 'en', { css: '.op-steps > li::after{background:#ff7b17!important}' }); const k = await s.page.evaluate(TRACK); await s.close(); return !isOrange(k.steps[2].thread?.colour) })
  mutant('the steps run left to right in Arabic', async () => { const s = await open(`/track?id=${ID.shipped}`, 390, 'ar', { css: '.op-steps{direction:ltr!important}' }); const k = await s.page.evaluate(TRACK); await s.close(); return k.stepsDir === 'rtl' && k.steps.every((x) => x.markX > x.textX) })
  mutant('a "remove" under 44px', async () => { const s = await open('/track', 390, 'en', { recent: [{ id: ID.cash, at: Date.now() }], css: '.op-chip__x{width:1.5rem!important;min-height:1.5rem!important}' }); const k = await s.page.evaluate(TRACK); await s.close(); return k.recent[0].x.w >= 43.5 })
  mutant('the step dates are the server\'s raw UTC', async () => { const s = await open(`/track?id=${ID.shipped}`, 390, 'en', { opm: 'utc' }); const k = await s.page.evaluate(TRACK); await s.close(); return k.steps.filter((x) => x.state !== 'next').every((x) => shownAt(x.time, TRUTH.shipped.st.events.find((e) => e.status === x.step)?.occurred_at, 'en')) })
  mutant('?id= is not read from the address', async () => { const s = await tab(390, { opm: 'no-id' }); await s.page.goto(addr(`/track?id=${ID.shipped}`, 'en'), { waitUntil: 'load' }); await s.page.waitForTimeout(1200); const k = await s.page.evaluate(TRACK); await s.close(); return k.state === 'found' && k.box === ID.shipped })
  mutant('?trackid= is not read from the address', async () => { const s = await tab(390, { opm: 'no-trackid' }); await s.page.goto(addr(`/track?trackid=${ID.shipped}`, 'en'), { waitUntil: 'load' }); await s.page.waitForTimeout(1200); const k = await s.page.evaluate(TRACK); await s.close(); return k.state === 'found' && k.box === ID.shipped })
  mutant('the box is emptied when the order loads', async () => { const s = await open(`/track?id=${ID.shipped}`, 390, 'en', { opm: 'empty-box' }); const k = await s.page.evaluate(TRACK); await s.close(); return k.box === ID.shipped })
  mutant('returns are offered before delivery', async () => { const s = await open(`/track?id=${ID.shipped}`, 390, 'en', { opm: 'returns-always' }); const k = await s.page.evaluate(TRACK); await s.close(); return k.returns === null })

  // every other state of an order, as the tracker tells it
  const TSTATES = [
    ['a new cash order', ID.cash, { pay: 'cash', note: 'unfulfilled', steps: 'now,next,next,next', due: true }],
    ['packed', ID.packed, { pay: 'cash', note: 'packed', steps: 'done,now,next,next', due: true }],
    ['delivered', ID.done, { pay: 'cash', note: 'delivered', steps: 'done,done,done,done', due: false, returns: true }],
    ['an order with no line rows', ID.old, { pay: 'paid', note: 'delivered', steps: 'done,done,done,done', due: false, noLines: true }],
    ['an older cash order that did not happen ("failed")', ID.oldFailed, { pay: 'cancelled', note: 'cancelled' }],
    ['an older number with hyphens in it', ID.hyphen, { pay: 'paid', note: 'delivered', steps: 'done,done,done,done', due: false }],
    ['paid by card', ID.paid, { pay: 'paid', note: 'unfulfilled', steps: 'now,next,next,next', due: false }],
    ['declined', ID.declined, { pay: 'failed', note: 'failed' }],
    ['cancelled at the bank', ID.cancelled, { pay: 'failed', note: 'failed' }],
    ['review', ID.review, { pay: 'review', note: 'review' }],
    ['nobody paid', ID.unpaid, { pay: 'unpaid', note: 'unpaid' }],
    ['cancelled by the shop', ID.stopped, { pay: 'cancelled', note: 'cancelled' }],
    ['paid, then cancelled by the shop', ID.paidStopped, { pay: 'paid', note: 'cancelledPaid' }],
    ['refunded', ID.refunded, { pay: 'refunded', note: 'refunded' }],
    ['voided', ID.voided, { pay: 'voided', note: 'voided' }],
  ]
  for (const lang of ['ar', 'en']) {
    for (const [what, track, x] of TSTATES) {
      const w = lang === 'ar' ? 390 : 1280, at = `tracker, ${what}, ${lang} ${w}px`
      const s = await open(`/track?id=${track}`, w, lang, { name: `track-${x.note}-${x.pay}-${lang}` })
      const f = await s.page.evaluate(FACTS, w), k = await s.page.evaluate(TRACK); await s.close()
      const truth = Object.entries(ID).find(([, v]) => v === track)[0]
      sound(at, s, f, lang)
      is(k.state === 'found' && k.pay === x.pay && k.payWord === K(lang).pay[x.pay] && k.note === K(lang).notes[x.note] && near(num(k.amount), TRUTH[truth].st.amount) && k.amountNote === (x.due ? K(lang).due : K(lang).total),
        `${at}: "${K(lang).pay[x.pay]}", its sentence, the amount${x.due ? ' to pay the driver' : ''}`, [k.pay, k.payWord, k.note, k.amount, k.amountNote])
      is(['paid', 'cash'].includes(x.pay) ? isPale(k.payFill) : isBare(k.payFill), `${at}: its payment badge is ${['paid', 'cash'].includes(x.pay) ? 'orange: the money is in, or the driver will collect it' : 'a plain edge'}`, k.payFill)
      is(x.steps ? k.steps.map((y) => y.state).join(',') === x.steps && k.steps.filter((y) => y.state !== 'next' && y.time).length >= 1 : k.steps.length === 0, `${at}: ${x.steps ? `the steps (${x.steps})` : 'no delivery steps: the order is not on its way to anybody'}`, k.steps.map((y) => [y.state, y.time]))
      is((k.returns !== null) === Boolean(x.returns) && (!x.returns || (k.returns.href === (lang === 'en' ? '/returns?lang=en' : '/returns') && k.returns.text === K(lang).returns)), `${at}: ${x.returns ? `a return or exchange is offered (delivered, and inside the owner's ${pubC.returns.window_days}-day window)` : x.noLines ? "no returns link (delivered, but the owner's window closed long ago)" : 'no returns link'}`, k.returns)
      is(k.summary && k.totalName === (x.due ? R(lang).totalCash : x.pay === 'paid' ? R(lang).totalPaid : T[lang].cart.total), `${at}: the total of the order is named for what the money did ("${k.totalName}")`, [k.summary, k.totalName])
      if (x.noLines) is(k.summary && k.lines.length === 0 && k.subtotal === null && near(num(k.total), 12.5) && shownAt(k.steps[3].time, '2026-10-01 09:10:00', lang) && shownAt(k.steps[0].time, '2026-09-30 21:57:58', lang), `${at}: its total alone, and its dates in Kuwait time (placed at 00:57 the next day, not 21:57)`, [k.lines.length, k.subtotal, k.total, k.steps.map((y) => y.time)])
    }
  }
  {
    // the empty page, not found, the server does not answer
    for (const lang of ['ar', 'en']) {
      const s = await tab(390, {}); await s.page.goto(addr('/track', lang), { waitUntil: 'load' }); await s.page.waitForSelector('#track-id'); await s.page.waitForTimeout(300)
      const f = await s.page.evaluate(FACTS, 390), k = await s.page.evaluate(TRACK)
      sound(`tracker, empty, ${lang} 390px`, s, f, lang)
      is(k.state === 'idle' && k.box === '' && k.boxName === K(lang).label && k.boxBox.h >= 47.5 && k.boxFont >= 16 && contrast(k.boxEdge, k.boxGround) >= 3 && k.recent.length === 0 && k.cards === 0 && !s.reqs.some((u) => /r=(status|invoice)/.test(u)),
        `tracker, empty, ${lang}: a named box, 48px high, 16px type, an edge that can be seen (${contrast(k.boxEdge, k.boxGround).toFixed(1)}:1); no list, no lookup`, [k.boxName, k.boxBox.h, k.boxFont, k.boxEdge])
      await s.close()
      const nf = await open(`/track?id=${ID.none}`, lang === 'ar' ? 390 : 1280, lang, { delay: { status: 250 }, name: `track-notfound-${lang}` })
      const fn = await nf.page.evaluate(FACTS, lang === 'ar' ? 390 : 1280), kn = await nf.page.evaluate(TRACK), cn = await cls(nf.page)
      sound(`tracker, not found, ${lang}`, nf, fn, lang)
      is(kn.state === 'notfound' && kn.box === ID.none && kn.missing.startsWith(K(lang).notfound) && kn.missing.includes(K(lang).notfoundHelp) && /SP1A2B3C4D5E/.test(kn.missing) && kn.wa === `https://wa.me/${WA}?text=${encodeURIComponent(K(lang).waText.replace('{id}', ID.none))}` && kn.cards === 0 && cn.cls <= 0.01,
        `tracker, not found, ${lang}: it helps: what a number looks like, where to find it, WhatsApp with the number that was looked up; the box keeps it; nothing jumps (${cn.cls})`, [kn.state, kn.box, kn.missing, kn.wa, cn.cls])
      await nf.close()
    }
    const s = await tab(390, { fail: { status: 503 } }); await go(s, `/track?id=${ID.cash}`, 'en', { name: 'track-error-en' })
    const k = await s.page.evaluate(TRACK), f = await s.page.evaluate(FACTS, 390)
    sound('tracker, the server does not answer, en 390px', s, f, 'en')
    is(k.state === 'error' && k.error.startsWith(T.en.track.error) && k.retry && k.missing === null && k.box === ID.cash, 'tracker, the server does not answer: "Could not check right now" with Try again; not "No order found"', [k.state, k.error, k.missing])
    await s.page.unroute('**/api/api.php?r=status*'); await s.page.click('[data-track-error] button')
    await s.page.waitForFunction(() => document.querySelector('[data-order-page]')?.dataset.state === 'found', null, { timeout: 15000 }).catch(() => {})
    const k2 = await s.page.evaluate(TRACK); await s.close()
    is(k2.state === 'found' && k2.id === ID.cash, 'Try again asks again and shows the order', k2.state)
  }
  mutant('every payment badge is orange', async () => { const s = await open(`/track?id=${ID.unpaid}`, 390, 'en', { css: '.op-badge{background:rgb(255 123 23 / 0.12)!important}' }); const k = await s.page.evaluate(TRACK); await s.close(); return isBare(k.payFill) })
  mutant('the box\'s type is 14px: a phone zooms the page in', async () => { const s = await tab(390, { css: ':root:root:root .op-input{font-size:14px!important}' }); await s.page.goto(addr('/track', 'en'), { waitUntil: 'load' }); await s.page.waitForSelector('#track-id'); const k = await s.page.evaluate(TRACK); await s.close(); return k.boxFont >= 16 })
  mutant('"No order found" opens WhatsApp about a payment', async () => { const s = await open(`/track?id=${ID.none}`, 390, 'en', { opm: 'wa-payment' }); const k = await s.page.evaluate(TRACK); await s.close(); return k.wa === `https://wa.me/${WA}?text=${encodeURIComponent(K('en').waText.replace('{id}', ID.none))}` })
  mutant('a refusal from the server reads as "No order found" on the tracker', async () => { const s = await tab(390, { fail: { status: 503 }, opm: 'refusal-null' }); await go(s, `/track?id=${ID.cash}`, 'en'); const k = await s.page.evaluate(TRACK); await s.close(); return k.state === 'error' })
  mutant('the box\'s edge cannot be seen', async () => { const s = await tab(390, { css: '.op-input{border-color:rgb(255 255 255 / 0.12)!important}' }); await s.page.goto(addr('/track', 'en'), { waitUntil: 'load' }); await s.page.waitForSelector('#track-id'); const k = await s.page.evaluate(TRACK); await s.close(); return contrast(k.boxEdge, k.boxGround) >= 3 })
  {
    // typing, pasting, pressing; the newest question wins; recent orders
    const s = await tab(390, { recent: [{ id: ID.cash, at: Date.now() - 1000 }, { id: ID.shipped, at: Date.now() - 2000 }], delay: { content: 1 } })
    await s.page.goto(addr('/track', 'en'), { waitUntil: 'load' }); await s.page.waitForSelector('[data-track-recent]')
    await s.page.waitForTimeout(500)
    is(!s.reqs.some((u) => u.includes(ID.cash) || u.includes(ID.shipped)), "the remembered orders are never looked up by themselves: no request names one until the shopper asks", s.reqs.filter((u) => u.includes('SP')).slice(0, 2))
    // (the zeros as an Arabic keyboard types them, U+0660)
    await s.page.fill('#track-id', `\u2066spship \u0660\u06600000\u0661\u2069. `); await s.page.press('#track-id', 'Enter')
    await s.page.waitForFunction(() => document.querySelector('[data-order-page]')?.dataset.state === 'found', null, { timeout: 15000 }).catch(() => {})
    const k = await s.page.evaluate(TRACK)
    is(k.state === 'found' && k.id === ID.shipped && k.box === ID.shipped && k.url === `/track?id=${ID.shipped}&lang=en`, 'a number pasted with invisible marks, a space, small letters, Arabic digits and a full stop finds its order; Enter submits; the address now names the order and keeps the language', [k.state, k.id, k.box, k.url])
    const asked = s.reqs.filter((u) => /r=(status|invoice)/.test(u))
    is(asked.length === 2 && asked.every((u) => u.includes(`id=${ID.shipped}`) && u.startsWith(SITE)), 'and the only lookups are that order\'s state and its limited invoice, on the shop\'s own address', asked.map((u) => u.replace(SITE, '')))
    await s.page.click(`[data-track-recent] .op-chip__go:has-text("${ID.cash}")`)
    await s.page.waitForFunction((id) => document.querySelector('[data-track-card] [data-order-id]')?.textContent === id, ID.cash, { timeout: 15000 }).catch(() => {})
    const k2 = await s.page.evaluate(TRACK)
    is(k2.id === ID.cash && k2.box === ID.cash && k2.url === `/track?id=${ID.cash}&lang=en`, 'a recent order opens with one tap', [k2.id, k2.url])
    await s.page.goBack(); await s.page.waitForFunction((id) => document.querySelector('[data-track-card] [data-order-id]')?.textContent === id, ID.shipped, { timeout: 15000 }).catch(() => {})
    const k3 = await s.page.evaluate(TRACK)
    is(k3.id === ID.shipped && k3.box === ID.shipped, 'the back button goes to the order looked at before', [k3.id, k3.box])
    await s.page.click(`[data-track-recent] .op-chip__x[aria-label="${T.en.track.forget.replace('{id}', ID.cash)}"]`); await s.page.waitForTimeout(150)
    const k4 = await s.page.evaluate(TRACK), st4 = await stored(s.page)
    is(k4.recent.length === 1 && k4.recent[0].id === ID.shipped && st4.recent.join() === ID.shipped, 'a recent order can be removed: it leaves the list and the device', [k4.recent.map((x) => x.id), st4.recent])
    await s.page.reload({ waitUntil: 'load' }); await settle(s.page)
    const k5 = await s.page.evaluate(TRACK); await s.close()
    is(k5.state === 'found' && k5.id === ID.shipped && k5.box === ID.shipped && k5.recent.length === 1, 'a reload keeps the order on screen, the number in the box and the shorter list', [k5.state, k5.box, k5.recent.length])
  }
  // a hyphen somebody typed into a number that has none: the number is asked for as it was typed, then without it
  async function hyphenTyped(opm = '') {
    const s = await tab(390, { opm }); await s.page.goto(addr('/track', 'en'), { waitUntil: 'load' }); await s.page.waitForSelector('#track-id')
    await s.page.fill('#track-id', 'SP-SHIP 0000001'); await s.page.press('#track-id', 'Enter')
    await s.page.waitForFunction(() => ['found', 'notfound', 'error'].includes(document.querySelector('[data-order-page]')?.dataset.state), null, { timeout: 15000 }).catch(() => {})
    const k = await s.page.evaluate(TRACK), asked = s.reqs.filter((u) => /r=status/.test(u)).map((u) => new URL(u).searchParams.get('id')); await s.close(); return { k, asked }
  }
  { const v = await hyphenTyped(); is(v.k.state === 'found' && v.k.id === ID.shipped && v.asked.join() === `SP-SHIP0000001,${ID.shipped}`, 'a number typed with a hyphen it does not have still finds its order (asked for as typed, then without it)', [v.k.state, v.k.id, v.asked]) }
  mutant('a number typed with a hyphen is not found', async () => { const v = await hyphenTyped('one-form'); return v.k.state === 'found' })
  {
    // an older order whose number HAS hyphens: found as it is, in one question, and its invoice leads back to it
    const s = await open(`/track?id=${ID.hyphen.toLowerCase()}`, 390, 'en'); const k = await s.page.evaluate(TRACK), asked = s.reqs.filter((u) => /r=status/.test(u)).length; await s.close()
    const i = await open(`/invoice/${ID.hyphen}`, 390, 'en'); const v = await i.page.evaluate(INVOICE); await i.close()
    is(k.state === 'found' && k.id === ID.hyphen && near(num(k.amount), 7.5) && asked === 1 && v.back === `/track?id=${ID.hyphen}&lang=en`, 'an older order whose number holds hyphens is found by it, and its invoice leads back to it', [k.state, k.id, asked, v.back])
  }
  // the language is changed ON the page, after an English address: the next link says the language being read
  async function toggled(opm = '') {
    const s = await tab(390, { opm }); await go(s, `/track?trackid=${ID.cash}&lang=en`, 'en')
    await s.page.click('header .tb-lang'); await s.page.waitForFunction(() => document.documentElement.lang === 'ar')
    await s.page.fill('#track-id', ID.shipped); await s.page.press('#track-id', 'Enter')
    await s.page.waitForFunction((id) => document.querySelector('[data-track-card] [data-order-id]')?.textContent === id, ID.shipped, { timeout: 15000 }).catch(() => {})
    const k = await s.page.evaluate(TRACK), f = await s.page.evaluate(FACTS, 390); await s.close(); return { url: k.url, lang: f.lang, state: k.state }
  }
  { const v = await toggled(); is(v.state === 'found' && v.lang === 'ar' && v.url === `/track?id=${ID.shipped}`, 'the language changed on the page: the address of the next order no longer says English (a link copied from it opens in Arabic, the language that was being read), and names that order alone', v) }
  mutant('the address goes on naming the order before', async () => { const v = await toggled('keep-trackid'); return !/trackid=/.test(v.url) })
  // THE OWNER'S RETURNS SWITCHES: one of the two ways can be off, or both (?r=content carries them; only those two words are changed here)
  async function returnsAre(patch, opm = '') {
    const s = await tab(390, { opm }); await s.page.route('**/api/api.php?r=content*', async (r) => { const a = await r.fetch(); const j = await a.json(); await r.fulfill({ response: a, json: { ...j, returns: { ...j.returns, ...patch } } }) })
    await go(s, `/track?id=${ID.done}`, 'en'); const k = await s.page.evaluate(TRACK); await s.close(); return k.returns?.text ?? null
  }
  { const v = [await returnsAre({ allow_return: false }), await returnsAre({ allow_exchange: false }), await returnsAre({ allow_return: false, allow_exchange: false })]; is(v[0] === T.en.returns.aExchange && v[1] === T.en.returns.aReturn && v[2] === null, 'returns: the link offers only what the owner allows (exchange alone, return alone), and is gone when both are off', v) }
  mutant('the link offers a return the owner has switched off', async () => (await returnsAre({ allow_return: false }, 'both-words')) === T.en.returns.aExchange)
  mutant('the address keeps the language the page was opened in', async () => { const v = await toggled('keep-lang'); return !/lang=en/.test(v.url) })
  mutant('a page script looks a remembered order up by itself', async () => {
    const s = await tab(390, { recent: [{ id: ID.cash, at: Date.now() }], init: `addEventListener('load', () => fetch('/api/api.php?r=status&id=${ID.cash}'))` })
    await s.page.goto(addr('/track', 'en'), { waitUntil: 'load' }); await s.page.waitForSelector('[data-track-recent]'); await s.page.waitForTimeout(500); const hit = s.reqs.some((u) => u.includes(ID.cash)); await s.close(); return !hit
  })
  mutant('a pasted number is not cleaned', async () => {
    const s = await tab(390, { opm: 'no-clean' }); await s.page.goto(addr('/track', 'en'), { waitUntil: 'load' }); await s.page.waitForSelector('#track-id')
    await s.page.fill('#track-id', `\u2066sp-ship 0000001\u2069 `); await s.page.press('#track-id', 'Enter'); await s.page.waitForTimeout(1500); const k = await s.page.evaluate(TRACK); await s.close(); return k.state === 'found' && k.id === ID.shipped
  })
  // The control that was pressed goes away with the answer it stood in. The keyboard's place must not go with it (back to the
  // top of the page): the page, or the result's own place, holds the focus; a removed order hands it to the next one.
  const HOLDS = () => { const a = document.activeElement; return !a || a === document.body ? 'nothing' : a.hasAttribute('data-track-result') ? 'the result' : a.hasAttribute('data-order-page') ? 'the page' : a.classList.contains('op-chip__x') ? a.getAttribute('aria-label') : a.tagName }
  async function focusAfter(path, states, button, opm = '') {
    const [route, done] = states, s = await tab(390, { fail: { [route]: 500 }, opm }); await go(s, path, 'en'); await s.page.unroute(`**/api/api.php?r=${route}*`)
    await s.page.focus(button); await s.page.keyboard.press('Enter'); await s.page.waitForFunction((d) => document.querySelector('[data-order-page]')?.dataset.state === d, done, { timeout: 15000 }).catch(() => {}); await s.page.waitForTimeout(150)
    const at = await s.page.evaluate(HOLDS), state = await s.page.evaluate(() => document.querySelector('[data-order-page]')?.dataset.state), ring = await s.page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle); await s.close(); return { at, state, ring }
  }
  async function focusForget(opm = '') {
    const s = await tab(390, { recent: [{ id: ID.cash, at: Date.now() - 1000 }, { id: ID.shipped, at: Date.now() - 2000 }], opm }); await s.page.goto(addr('/track', 'en'), { waitUntil: 'load' }); await s.page.waitForSelector('.op-chip__x')
    await s.page.focus('.op-chip__x'); await s.page.keyboard.press('Enter'); await s.page.waitForTimeout(200); const one = await s.page.evaluate(HOLDS)
    await s.page.focus('.op-chip__x'); await s.page.keyboard.press('Enter'); await s.page.waitForTimeout(200); const none = await s.page.evaluate(HOLDS), left = (await stored(s.page)).recent.length; await s.close(); return { one, none, left }
  }
  {
    const a = await focusAfter(`/payment/result?status=cod&trackid=${ID.cash}`, ['status', 'cash'], '[data-order-again]'), b = await focusAfter(`/track?id=${ID.cash}`, ['status', 'found'], '[data-track-error] button'), c = await focusAfter(`/invoice/${ID.cash}`, ['invoice', 'ready'], '[data-invoice-again]')
    is(a.state === 'cash' && a.at === 'the page' && b.state === 'found' && b.at === 'the result' && c.state === 'ready' && c.at === 'the page' && [a, b, c].every((x) => x.ring === 'none'), 'after "Check again" / "Try again" (confirmation, tracker, invoice) the keyboard is still on the page, with no ring drawn round a block of text', [a, b, c])
    const f = await focusForget()
    is(f.one === K('en').forget.replace('{id}', ID.shipped) && f.none === 'the page' && f.left === 0, 'after "remove" the focus is on the next order\'s "remove", and on the page when the list is empty', f)
  }
  // pressing Track with nothing (or no letter or digit of an order number) in the box
  async function emptyPress(opm = '') {
    const s = await tab(390, { opm }); await s.page.goto(addr('/track', 'ar'), { waitUntil: 'load' }); await s.page.waitForSelector('#track-id'); await s.page.waitForTimeout(300)
    await s.page.click('form .btn-primary'); await s.page.waitForTimeout(150); const one = await s.page.evaluate(() => document.activeElement?.id)
    await s.page.fill('#track-id', '\u0637\u0644\u0628\u064a'); await s.page.click('form .btn-primary'); await s.page.waitForTimeout(150); const two = await s.page.evaluate(() => document.activeElement?.id), state = await s.page.evaluate(() => document.querySelector('[data-order-page]')?.dataset.state)
    const asked = s.reqs.filter((u) => /r=(status|invoice)/.test(u)).length; await s.close(); return { one, two, state, asked }
  }
  { const v = await emptyPress(); is(v.one === 'track-id' && v.two === 'track-id' && v.state === 'idle' && v.asked === 0, 'Track pressed with nothing to look up: the cursor is put in the box, and nothing is asked of the server', v) }
  mutant('Track pressed with an empty box does nothing', async () => (await emptyPress('drop-focus')).one === 'track-id')
  mutant('the focus falls to the top of the page (confirmation)', async () => (await focusAfter(`/payment/result?status=cod&trackid=${ID.cash}`, ['status', 'cash'], '[data-order-again]', 'drop-focus')).at === 'the page')
  mutant('the focus falls to the top of the page (tracker)', async () => (await focusAfter(`/track?id=${ID.cash}`, ['status', 'found'], '[data-track-error] button', 'drop-focus')).at === 'the result')
  mutant('the focus falls to the top of the page (invoice)', async () => (await focusAfter(`/invoice/${ID.cash}`, ['invoice', 'ready'], '[data-invoice-again]', 'drop-focus')).at === 'the page')
  mutant('the focus falls to the top of the page (a removed order)', async () => { const f = await focusForget('drop-focus'); return f.one !== 'nothing' && f.none !== 'nothing' })
  mutant('a ring is drawn round the whole page when it holds the focus', async () => { const s = await tab(390, { fail: { status: 500 }, css: ':root .op-page:focus{outline:2px solid #ff7b17!important}' }); await go(s, `/payment/result?status=cod&trackid=${ID.cash}`, 'en'); await s.page.focus('[data-order-page]'); const ring = await s.page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle); await s.close(); return ring === 'none' })
  async function newest(opm = '') {
    const s = await tab(390, { opm }); await s.page.goto(addr('/track', 'en'), { waitUntil: 'load' }); await s.page.waitForSelector('#track-id')
    // the first question is answered late, the second at once
    await s.page.route(`**/api/api.php?r=status&id=${ID.cash}*`, async (r) => { await new Promise((x) => setTimeout(x, 1300)); await r.continue().catch(() => {}) })
    await s.page.fill('#track-id', ID.cash); await s.page.press('#track-id', 'Enter'); await s.page.waitForTimeout(150)
    await s.page.fill('#track-id', ID.shipped); await s.page.press('#track-id', 'Enter'); await s.page.waitForTimeout(2300)
    const k = await s.page.evaluate(TRACK); await s.close(); return k
  }
  { const k = await newest(); is(k.state === 'found' && k.id === ID.shipped && k.box === ID.shipped && k.cards === 1, 'two questions, the first answered late: the card shows the order asked for LAST, next to the box that names it', [k.id, k.box]) }
  mutant('a late answer replaces a newer one', async () => { const k = await newest('no-ticket'); return k.id === ID.shipped })

  // =====================================================================================================================
  // E. THE INVOICE
  // =====================================================================================================================
  console.log('# E. the invoice')
  const placedUtc = async (track) => rig.one(`select created_at from orders where track_id='${track}'`)
  for (const lang of ['ar', 'en']) {
    for (const w of [320, 390, 768, 1280]) {
      const at = `invoice, ${lang} ${w}px`
      const s = await open(`/invoice/${ID.shipped}`, w, lang, { delay: { invoice: 380 }, name: `invoice-${lang}-${w}` })
      const f = await s.page.evaluate(FACTS, w), v = await s.page.evaluate(INVOICE), c = await cls(s.page)
      sound(at, s, f, lang)
      is(v.said === `${T[lang].invoice.title} ${ID.shipped}`, `${at}: a screen reader hears that the invoice is there`, v.said)
      is(v.state === 'ready' && v.bar.length === 2 && v.bar.every((b) => b.w >= 43.5 && b.h >= 43.5), `${at}: its two controls are 44px to a finger`, v.bar)
      is(v.back === `/track?id=${ID.shipped}${lang === 'en' ? '&lang=en' : ''}` && v.backWord === T[lang].invoice.back, `${at}: the way back is this order's tracker, in this language`, [v.back, v.backWord])
      is(v.date === kuwait(await placedUtc(ID.shipped)).sheet && v.head.includes(T[lang].invoice.kuwait) && v.dateLines === 1, `${at}: the order date is Kuwait's, says so, and is not broken between its day and its hour`, [v.date, await placedUtc(ID.shipped), v.dateLines])
      is(v.badge === T[lang].invoice.toPay && v.rows === 2 && v.heads === 4, `${at}: a cash order is "${T[lang].invoice.toPay}" (nothing is late), with its two lines under their headings`, [v.badge, v.rows, v.heads])
      is(v.headGaps.length === 3 && Math.min(...v.headGaps) >= 12 && v.figureGaps.length === 3 && Math.min(...v.figureGaps) >= 6, `${at}: each column heading stands clear of the next (at least 12px between their words: ${v.headGaps.join(', ')}), and so do the figures under them`, [v.headGaps, v.figureGaps])
      is(v.noteStarts.length === 2 && v.noteStarts.every((x) => Math.abs(x) <= 1), `${at}: the two closing notes start at the sheet's edge, like every other line on it`, v.noteStarts)
      is(c.cls <= 0.01, `${at}: nothing moves when the invoice arrives (layout shift ${c.cls})`, c.shifts)
      await s.close()
    }
  }
  mutant('the closing notes stand in the middle of the sheet', async () => { const s = await open(`/invoice/${ID.shipped}`, 390, 'ar', { css: '[data-invoice-note]{text-align:center!important}' }); const v = await s.page.evaluate(INVOICE); await s.close(); return v.noteStarts.every((x) => Math.abs(x) <= 1) })
  // The card's place while the invoice is held, and after it arrives (read from the page, not from the layout-shift
  // observer, which records nothing for some cuts). A cut that moves the card must make this measure report a move.
  const cardMoves = async (css) => {
    const s = await tab(768, { css })
    let release
    const gate = new Promise((x) => { release = x })
    await s.page.route('**/api/api.php?r=invoice*', async (r) => { await gate; await r.continue().catch(() => {}) })
    await s.page.goto(addr(`/invoice/${ID.shipped}`, 'en'), { waitUntil: 'load' })
    const card = 'section[data-order-page="invoice"] > :nth-child(3)'
    await s.page.waitForSelector('section[data-order-page="invoice"][data-state="loading"] > :nth-child(3)', { timeout: 15000 })
    const before = await s.page.$eval(card, (e) => e.getBoundingClientRect().top)
    release()
    await s.page.waitForSelector('section[data-order-page="invoice"][data-state="ready"]', { timeout: 25000 })
    await s.page.waitForTimeout(300)
    const after = await s.page.$eval(card, (e) => e.getBoundingClientRect().top)
    await s.close()
    return Math.abs(after - before) > 1
  }
  mutant('the invoice card moves when the invoice arrives', async () => !(await cardMoves('.invoice > .no-print.mb-6{margin-top:4rem!important}')))
  mutant('the invoice date breaks between its day and its hour', async () => { const s = await open(`/invoice/${ID.shipped}`, 320, 'ar', { css: '[data-invoice-date]{white-space:normal!important}' }); const v = await s.page.evaluate(INVOICE); await s.close(); return v.dateLines === 1 })
  mutant('the unit price heading stands against the quantity heading', async () => { const s = await open(`/invoice/${ID.shipped}`, 390, 'ar', { css: 'thead th,tbody td{padding-inline:0!important}' }); const v = await s.page.evaluate(INVOICE); await s.close(); return Math.min(...v.headGaps) >= 12 })
  mutant('the invoice dates are the server\'s raw UTC', async () => { const s = await open(`/invoice/${ID.shipped}`, 390, 'en', { opm: 'inv-utc' }); const v = await s.page.evaluate(INVOICE); await s.close(); return v.date === kuwait(await placedUtc(ID.shipped)).sheet })
  mutant('the invoice\'s way back is 20px tall', async () => { const s = await open(`/invoice/${ID.shipped}`, 390, 'en', { css: '.op-link{min-height:0!important}.invoice > .no-print > a{min-height:0!important}' }); const v = await s.page.evaluate(INVOICE); await s.close(); return v.bar.every((b) => b.h >= 43.5) })
  {
    const s = await open(`/invoice/${ID.old}`, 390, 'en', { name: 'invoice-old-en' }); const v = await s.page.evaluate(INVOICE), f = await s.page.evaluate(FACTS, 390); await s.close()
    sound('invoice, an order with no line rows, en 390px', s, f, 'en')
    is(v.date === '2026-10-01 00:57' && v.paidOn === '2026-10-01 12:10' && v.badge === T.en.invoice.paid, 'invoice, an order placed at 21:57 UTC: dated the next day in Kuwait (00:57), its payment 12:10; the tracker says the same', [v.date, v.paidOn])
    is(v.bare === T.en.invoice.noLines && v.rows === 0 && v.heads === 0 && v.foot.length === 1 && near(num(v.foot[0]), 12.5), 'invoice, no line rows: the total alone, and a sentence saying the items are not listed (no "Subtotal 0.000", no column headings over nothing)', [v.bare, v.foot, v.heads])
    const p = await open(`/invoice/${ID.paid}`, 390, 'ar'); const vp = await p.page.evaluate(INVOICE); await p.close()
    const r = await open(`/invoice/${ID.refunded}`, 390, 'en'); const vr = await r.page.evaluate(INVOICE); await r.close()
    const d = await open(`/invoice/${ID.declined}`, 390, 'en'); const vd = await d.page.evaluate(INVOICE); await d.close()
    const u = await open(`/invoice/${ID.unpaid}`, 390, 'en'); const vu = await u.page.evaluate(INVOICE); await u.close()
    const w = await open(`/invoice/${ID.review}`, 390, 'en'); const vw = await w.page.evaluate(INVOICE); await w.close()
    const y = await open(`/invoice/${ID.oldFailed}`, 390, 'en'); const vy = await y.page.evaluate(INVOICE); await y.close()
    is(vp.badge === T.ar.invoice.paid && vr.badge === T.en.invoice.refunded && vd.badge === T.en.invoice.notPaid && vu.badge === T.en.invoice.unpaid && vw.badge === T.en.track.pay.review && vy.badge === T.en.invoice.notPaid, 'the badge says what the money did: paid, refunded, not paid, awaiting payment, being checked', [vp.badge, vr.badge, vd.badge, vu.badge, vw.badge, vy.badge])
    // one orange: money that is in or will be collected stands on the shop's pale orange, anything else on no colour
    const cashI = await open(`/invoice/${ID.shipped}`, 390, 'en'); const vc = await cashI.page.evaluate(INVOICE); await cashI.close()
    const orange = (c) => { if (!c) return false; const [q, g, b] = c, mx = Math.max(q, g, b), mn = Math.min(q, g, b); if (mx - mn < 12 || mx !== q) return false; const h = ((g - b) / (mx - mn)) * 60; return h > 12 && h < 36 }
    is(orange(vp.badgeGround) && orange(vc.badgeGround) && [vr, vd, vu, vw, vy].every((v) => v.badgeGround === null), "the badge's colours are the shop's: pale orange for money that is in or will be collected, a plain edge for the rest (no yellow)", [vp, vc, vr, vd, vu, vw, vy].map((v) => v.badgeGround))
    mutant('the badge is yellow', async () => { const z = await open(`/invoice/${ID.shipped}`, 390, 'en', { css: '[data-invoice-badge]{background:#fef3c7!important}' }); const v = await z.page.evaluate(INVOICE); await z.close(); return orange(v.badgeGround) })
    const nf = await open(`/invoice/${ID.none}`, 390, 'en', { name: 'invoice-notfound-en' }); const vn = await nf.page.evaluate(INVOICE), fn = await nf.page.evaluate(FACTS, 390); await nf.close()
    is(vn.state === 'notfound' && vn.text.includes(T.en.track.notfound) && vn.text.includes(T.en.track.notfoundHelp) && vn.links.includes('/track?lang=en') && fn.small.length === 0 && fn.sideways <= 0, 'an invoice that does not exist: says so, helps, and offers the tracker', [vn.state, vn.links])
    const er = await tab(390, { fail: { invoice: 500 } }); await go(er, `/invoice/${ID.cash}`, 'en', { name: 'invoice-error-en' }); const ve = await er.page.evaluate(INVOICE), fe = await er.page.evaluate(FACTS, 390)
    await er.page.unroute('**/api/api.php?r=invoice*'); await er.page.click('[data-invoice-again]'); await er.page.waitForFunction(() => document.querySelector('[data-order-page]')?.dataset.state === 'ready', null, { timeout: 15000 }).catch(() => {}); const ve2 = await er.page.evaluate(INVOICE); await er.close()
    is(ve.state === 'error' && ve.text.includes(T.en.track.error) && !ve.text.includes(T.en.track.notfound) && fe.small.length === 0 && ve2.state === 'ready' && ve2.rows === 2, 'an invoice the server could not give: "Could not check right now", not "No order found", and Try again brings it', [ve.state, ve.text.slice(0, 80), fe.small, ve2.state])
  }
  // something in the address that is not a key is not sent to the server as one; a key of the right shape is
  const keysAsked = async (k, opm = '') => { const s = await open(`/invoice/${ID.cash}?k=${encodeURIComponent(k)}`, 390, 'en', { opm, noAddon: true }); const v = await s.page.evaluate(INVOICE), asked = s.reqs.filter((u) => /r=invoice/.test(u)).map((u) => new URL(u).searchParams.get('k')); await s.close(); return { state: v.state, asked } }
  { const good = `1798602781.${'a1'.repeat(16)}`, a = await keysAsked('"><b>x'), b = await keysAsked(good); is(a.state === 'ready' && a.asked.join() === '' && a.asked.length === 1 && b.state === 'ready' && b.asked.join() === good, 'the invoice\'s ?k=: anything that has not the shape of a key is not sent, a key is (and one the shop did not sign opens the limited invoice)', [a, b]) }
  mutant('anything in ?k= is sent to the server', async () => (await keysAsked('"><b>x', 'any-key')).asked.join() === '')
  mutant('an invoice with no lines prints "Subtotal" and "Delivery"', async () => { const s = await open(`/invoice/${ID.old}`, 390, 'en', { opm: 'inv-rows' }); const v = await s.page.evaluate(INVOICE); await s.close(); return v.foot.length === 1 })

  // =====================================================================================================================
  // F. THE REAL CHECKOUT, THE BANK AND BACK
  // =====================================================================================================================
  console.log('# F. the checkout, the bank and back')
  async function checkout(s, method, lang, gov = 'hawalli') {
    const { page } = s
    await page.goto(addr('/checkout', lang), { waitUntil: 'networkidle' })
    await page.waitForSelector('#f-name', { timeout: 20000 })
    await page.fill('#f-name', BUYER.name); await page.fill('#f-phone', rig.freshPhone()); await page.selectOption('#f-governorate', gov)
    await page.fill('#f-area', BUYER.area); await page.fill('#f-block', BUYER.block); await page.fill('#f-street', BUYER.street); await page.fill('#f-building', BUYER.building)
    await page.check(`input[name="paymethod"][value="${method}"]`)
    await page.waitForLoadState('networkidle'); await page.waitForTimeout(250)
    await page.locator('button[type="submit"]:visible').first().click()
  }
  // through the bank: `leg` is the link pressed on the bank's page
  async function viaBank(leg, { lang = 'en', bag, opm = '', atBank = null } = {}) {
    await rig.sql('delete from rate_limit')
    const s = await tab(390, { bag, opm })
    await checkout(s, 'knet', lang)
    await s.page.waitForURL('**/kpg/PaymentHTTP.htm**', { timeout: 30000 })
    const track = await s.page.textContent('#track')
    if (atBank) await atBank(s, track)
    await s.page.click('#' + leg)
    await s.page.waitForURL('**/payment/result**', { timeout: 30000 })
    await settle(s.page, 350)
    return { s, track, r: await s.page.evaluate(RESULT), f: await s.page.evaluate(FACTS, 390), st: await stored(s.page), server: await rig.one(`select concat(payment_status, '/', payment_method, '/', coalesce(customer_lang, '-')) from orders where track_id='${track}'`) }
  }
  {
    // cash, in English with nothing saved; then on to the tracker and the invoice
    await rig.sql('delete from rate_limit')
    const s = await tab(390, { bag: [bagLine(PA, 1), bagLine(PB, 2)], grant: true })
    await checkout(s, 'cod', 'en')
    await s.page.waitForURL('**/payment/result**', { timeout: 30000 }); await settle(s.page, 350)
    const r = await s.page.evaluate(RESULT), st = await stored(s.page), track = r.id
    const server = await rig.one(`select concat(payment_status, '/', payment_method, '/', coalesce(customer_lang, '-'), '/', amount) from orders where track_id='${track}'`)
    is(r.state === 'cash' && /^SP[A-Z0-9]{8,28}$/.test(track ?? '') && server.startsWith('pending/cod/en/') && near(num(r.total), Number(server.split('/')[3])) && r.lines.length === 2, 'a real cash checkout in English: the confirmation shows the order the server made, with its number and total', [r.state, track, server, r.total])
    is(st.bag.length === 0 && st.attempt === null && st.recent.join() === track && st.lang === null, 'the ordered pieces have left the bag, the attempt has ended, the order is on this device\'s list; no language was saved as a choice', st)
    nothingPrivate('a real cash checkout', r, { customer_name: 'Z.' })
    await s.page.click('[data-order-track]')
    await s.page.waitForFunction(() => document.querySelector('[data-order-page="track"]')?.dataset.state === 'found', null, { timeout: 15000 }).catch(() => {})
    const k = await s.page.evaluate(TRACK)
    is(k.url === `/track?id=${track}&lang=en` && k.state === 'found' && k.box === track && k.id === track && k.recent.length === 1 && k.recent[0].id === track, '"Track this order" opens the tracker already filled in, with the order on screen and in the recent list', [k.url, k.state, k.box])
    await s.page.reload({ waitUntil: 'load' }); await settle(s.page)
    const k2 = await s.page.evaluate(TRACK), f2 = await s.page.evaluate(FACTS, 390)
    is(k2.state === 'found' && f2.lang === 'en' && f2.dir === 'ltr' && k2.h1 === T.en.track.title, 'a reload of that tracker is still English (the link carried the language; nothing was saved)', [k2.state, f2.lang])
    await s.page.click('[data-track-invoice]'); await s.page.waitForFunction(() => document.querySelector('[data-order-page="invoice"]')?.dataset.state === 'ready', null, { timeout: 15000 }).catch(() => {})
    const v = await s.page.evaluate(INVOICE)
    is(v.url === `/invoice/${track}?lang=en` && v.h1 === T.en.invoice.title && shownAt(k2.steps[0].time, await placedUtc(track), 'en') && v.date === kuwait(await placedUtc(track)).sheet, 'its invoice opens in English, and its date is the same Kuwait minute the tracker shows for "Order received"', [v.url, v.date, k2.steps[0].time])
    await s.page.click('[data-invoice-back]'); await s.page.waitForFunction(() => document.querySelector('[data-order-page="track"]')?.dataset.state === 'found', null, { timeout: 15000 }).catch(() => {})
    const k3 = await s.page.evaluate(TRACK); await s.close()
    is(k3.id === track && k3.url === `/track?id=${track}&lang=en`, 'and the invoice\'s way back is that order on the tracker', k3.url)
  }
  mutant('the confirmation links to an empty tracker', async () => { const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { opm: 'bare-track' }); const r = await s.page.evaluate(RESULT); await s.close(); return r.actions[0].href === `/track?id=${ID.cash}&lang=en` })
  mutant('links between the order pages drop the language', async () => {
    const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en', { opm: 'no-lang-link' }); await s.page.click('[data-order-track]')
    await s.page.waitForFunction(() => document.querySelector('[data-order-page="track"]')?.dataset.state === 'found', null, { timeout: 15000 }).catch(() => {})
    await s.page.reload({ waitUntil: 'load' }); await settle(s.page); const f = await s.page.evaluate(FACTS, 390); await s.close(); return f.lang === 'en'
  })
  {
    // cash, in Arabic (the default)
    await rig.sql('delete from rate_limit')
    const s = await tab(390, { bag: [bagLine(PA, 1)] }); await checkout(s, 'cod', 'ar')
    await s.page.waitForURL('**/payment/result**', { timeout: 30000 }); await settle(s.page, 350)
    const r = await s.page.evaluate(RESULT), f = await s.page.evaluate(FACTS, 390); await s.close()
    is(r.state === 'cash' && f.lang === 'ar' && f.dir === 'rtl' && r.h1 === T.ar.result.states.cash.title && r.lines[0]?.name === PA.name.ar && r.time === `${T.ar.result.time}: ${TIME.ar}`, 'a real cash checkout in Arabic: an Arabic confirmation, the piece by its Arabic name, the delivery time in Arabic', [r.state, f.lang, r.h1, r.lines[0]?.name, r.time])
  }
  // AN ORDER FROM SPORTA AI'S ORDER SHEET reaches this page the same way (lib/checkout.js startCheckout). Its pieces are the
  // chat's own draft and not the bag's, so a bag that has nothing to do with it must come through whole.
  async function chatSheet(opm) {
    const draft = JSON.stringify([{ slug: PA.slug, name_en: PA.name.en, name_ar: PA.name.ar, image: null, size: PA.size, qty: 2 }])
    const s = await tab(390, { bag: [bagLine(PC, 3)], opm, init: `try { if (!sessionStorage.getItem('__draft')) { sessionStorage.setItem('__draft', '1'); sessionStorage.setItem('sporta.ai.order', ${JSON.stringify(draft)}) } } catch (e) {}` })
    await s.page.goto(addr('/ai', 'en'), { waitUntil: 'load' }); await s.page.getByRole('button', { name: /Review order/ }).click({ timeout: 20000 }); await s.page.waitForSelector('#ao-name', { timeout: 15000 })
    await s.page.fill('#ao-name', BUYER.name); await s.page.fill('#ao-phone', rig.freshPhone()); await s.page.selectOption('#ao-gov', 'hawalli'); await s.page.fill('#ao-area', BUYER.area); await s.page.fill('#ao-block', BUYER.block); await s.page.fill('#ao-street', BUYER.street); await s.page.fill('#ao-building', BUYER.building)
    await s.page.waitForFunction(() => /\d+\.\d{3}/.test([...document.querySelectorAll('button')].find((b) => /Place order/.test(b.textContent))?.textContent ?? ''), null, { timeout: 15000 })
    return s
  }
  async function fromTheChat(opm = '') {
    await rig.sql('delete from rate_limit')
    const s = await chatSheet(opm)
    await s.page.getByRole('button', { name: /Place order/ }).click(); await s.page.waitForURL('**/payment/result**', { timeout: 30000 }); await settle(s.page, 350)
    const r = await s.page.evaluate(RESULT), f = await s.page.evaluate(FACTS, 390), st = await stored(s.page), server = await rig.one(`select concat(payment_status, '/', payment_method, '/', amount) from orders where track_id='${r.id}'`); await s.close(); return { r, f, st, server }
  }
  {
    const v = await fromTheChat()
    is(v.r.state === 'cash' && v.server.startsWith('pending/cod/') && near(num(v.r.total), Number(v.server.split('/')[2])) && v.r.lines.length === 1 && v.r.lines[0].name === PA.name.en && v.r.lines[0].qty === `${T.en.invoice.qty} 2` && v.f.lang === 'en', "an order placed from Sporta AI's order sheet lands on the same confirmation, with the order the server made", [v.r.state, v.server, v.r.lines])
    is(v.st.bag.join() === `${PC.slug}/${PC.size}/-x3` && v.st.recent.join() === v.r.id, 'and the bag, which had nothing to do with it, is untouched; the order is on this device\'s list', v.st)
  }
  // paid by card from the chat and declined: "Try again" goes back to the chat, with the pieces still in its order
  async function chatRetry(opm = '') {
    await rig.sql('delete from rate_limit')
    const s = await chatSheet(opm); await s.page.check('input[name="ao-pay"][value="knet"]'); await s.page.waitForTimeout(400)
    await s.page.getByRole('button', { name: /Place order/ }).click(); await s.page.waitForURL('**/kpg/PaymentHTTP.htm**', { timeout: 30000 }); await s.page.click('#notcaptured'); await s.page.waitForURL('**/payment/result**', { timeout: 30000 }); await settle(s.page, 350)
    const r = await s.page.evaluate(RESULT); await s.page.click('[data-order-retry]'); await s.page.waitForTimeout(1500)
    const at = new URL(s.page.url()).pathname, tray = await s.page.getByRole('button', { name: /Review order/ }).textContent({ timeout: 4000 }).catch(() => null), st = await stored(s.page); await s.close(); return { state: r.state, to: r.actions.find((a) => a.retry)?.href, at, tray, bag: st.bag }
  }
  { const v = await chatRetry(); is(v.state === 'failed' && v.to === '/ai' && v.at === '/ai' && /· 2$/.test((v.tray ?? '').trim()) && v.bag.length === 1, 'a card payment for an order from Sporta AI is declined: "Try again" goes back to the chat with its pieces still in the order (the bag never held them)', v) }
  mutant('"Try again" after an order from the chat goes to the bag, which does not hold it', async () => (await chatRetry('to-the-bag')).to === '/ai')
  mutant('"Try again" goes back to an empty chat', async () => /· 2$/.test(((await chatRetry('no-draft')).tray ?? '').trim()))
  mutant("an order from Sporta AI empties the shopper's bag", async () => (await fromTheChat('whole-bag')).st.bag.length === 1)
  {
    // the card is taken; meanwhile another tab adds a piece
    const x = await viaBank('captured', { bag: [bagLine(PA, 1), bagLine(PB, 1)], atBank: async (s) => {
      const other = await s.ctx.newPage(); await other.goto(`${SITE}/config.js`); await other.evaluate((line) => { const bag = JSON.parse(localStorage.getItem('sporta_cart') || '[]'); bag.push(line); localStorage.setItem('sporta_cart', JSON.stringify(bag)) }, bagLine(PC, 1)); await other.close()
    } })
    const sent = bankLog.find((l) => l.at === 'answered' && l.trackid === x.track)
    sound('back from the bank, paid', x.s, x.f, 'en')
    is(x.server === 'paid/knet/en' && x.r.state === 'paid' && x.r.id === x.track && x.r.h1 === T.en.result.states.paid.title && x.r.lines.length === 2, 'a real card payment through the bank: "Payment successful" for the order the server marked paid', [x.server, x.r.state])
    is(x.r.receipt && x.r.receipt['payment-id'] === sent?.paymentid && x.r.receipt.reference === sent?.ref && x.r.receipt['transaction-id'] === sent?.tranid && x.r.receipt.result === T.en.result.receipt.results.CAPTURED && !/[?&]k=/.test(x.r.url) && /[?&]k=/.test(sent?.landing ?? ''),
      "the bank's own Payment ID, reference and transaction are on the page, and its key has left the address", [x.r.receipt, x.r.url])
    is(x.st.bag.join() === `${PC.slug}/${PC.size}/-x1` && x.st.recent.join() === x.track && x.st.attempt === null, 'the two ordered pieces left the bag; the piece added in another tab while the shopper was at the bank is still there', x.st)
    await x.s.page.reload({ waitUntil: 'load' }); await settle(x.s.page)
    const again = await x.s.page.evaluate(RESULT), st2 = await stored(x.s.page); await x.s.close()
    is(again.state === 'paid' && again.receipt && again.receipt['payment-id'] === sent?.paymentid && !/[?&]k=/.test(again.url) && st2.bag.length === 1, 'a reload still shows the payment\'s details (the key is kept for this tab only) and takes nothing more from the bag', [again.state, again.url, st2.bag])
  }
  {
    const x = await viaBank('notcaptured', { bag: [bagLine(PA, 1)] })
    is(x.server === 'failed/knet/en' && x.r.state === 'failed' && x.r.h1 === T.en.result.states.failed.title && x.r.actions.some((a) => a.retry) && x.st.bag.length === 1 && x.st.attempt === null && x.st.recent.length === 0 && x.f.lang === 'en',
      'a real declined payment: "Payment failed", no money taken, Try again; the bag is kept and the attempt has ended', [x.server, x.r.state, x.st])
    await x.s.page.click('[data-order-retry]'); await x.s.page.waitForURL('**/cart**', { timeout: 15000 }).catch(() => {})
    const cartUrl = new URL(x.s.page.url()).pathname; await x.s.close()
    is(cartUrl === '/cart', 'Try again goes to the bag', cartUrl)
    const y = await viaBank('canceled', { bag: [bagLine(PA, 1)] }); await y.s.close()
    is(y.server === 'failed/knet/en' && y.r.state === 'cancelled' && y.r.h1 === T.en.result.states.cancelled.title && y.st.bag.length === 1, 'a real payment cancelled at the bank: "Payment cancelled" (not "failed"), the bag kept', [y.server, y.r.state, y.r.url])
    const z = await viaBank('underpaid', { bag: [bagLine(PA, 1)] }); await z.s.close()
    is(z.server === 'review/knet/en' && z.r.state === 'review' && /Do not pay again/.test(z.r.msg) && !z.r.actions.some((a) => a.retry) && z.r.summary && z.st.bag.length === 1 && z.st.recent.length === 0 && z.st.attempt?.id === z.track,
      'a real payment the shop must check (the bank took another amount): "We are checking your payment. Do not pay again", no retry', [z.server, z.r.state, z.r.msg])
    const e = await viaBank('errorleg', { bag: [bagLine(PA, 1)] }); await e.s.close()
    is(e.server === 'pending/knet/en' && e.r.state === 'unpaid' && e.r.id === e.track && !e.r.actions.some((a) => a.retry) && e.r.actions.some((a) => a.again) && e.st.attempt?.id === e.track && e.f.lang === 'en',
      'the bank refuses to start and names the order: "Payment not completed" with the order number; trying again is the same order', [e.server, e.r.state, e.r.url, e.st.attempt])
  }
  // THE LANGUAGE: two ways back from the bank carry neither the order nor the language
  async function lost(leg, opm = '') { const x = await viaBank(leg, { bag: [bagLine(PA, 1)], opm }); const fr = await frames(x.s.page); await x.s.close(); return { ...x, fr } }
  {
    const a = await lost('errorbare')
    is(!/lang=/.test(a.r.url) && !/trackid=\w|order=\w/.test(a.r.url) && a.server === 'pending/knet/en', 'the bank refuses to start and names nothing: the address the shopper lands on has no order and no language', a.r.url)
    is(a.f.lang === 'en' && a.f.dir === 'ltr' && a.r.h1 === T.en.result.states.unpaid.title && !a.r.actions.some((x) => x.retry) && a.st.lang === null && a.fr.every((x) => x.lang === 'en'),
      'and the result page is still in the language of the checkout (English, through ?lang=en, nothing saved), from its first frame; nothing is stored as a choice', [a.f.lang, a.r.h1, a.st.lang])
    is(a.r.state === 'unpaid' && a.r.id === a.track && a.r.wa === `https://wa.me/${WA}?text=${encodeURIComponent(R('en').waText.replace('{id}', a.track))}` && a.st.bag.length === 1 && a.st.attempt?.id === a.track,
      'it knows which order was sent all the same: the number to quote is on the page and in the WhatsApp message, and what the page says is what the server knows of that order', [a.r.state, a.r.id, a.track])
    const b = await lost('garbage')
    is(!/lang=/.test(b.r.url) && b.f.lang === 'en' && b.r.state === 'review' && b.r.h1 === T.en.result.states.review.title && /Do not pay again/.test(b.r.msg) && b.r.id === b.track && b.server === 'pending/knet/en' && !b.r.actions.some((x) => x.retry || x.track) && b.r.actions.some((x) => x.again),
      "an answer from the bank the shop cannot read: still English, still \"do not pay again\" though the order reads \"pending\", with its number and Check again", [b.r.url, b.f.lang, b.r.state, b.r.id])
  }
  mutant('the checkout no longer remembers what it sent', async () => { const a = await lost('errorbare', 'no-memory'); return a.f.lang === 'en' })
  mutant('the app starts without the remembered language', async () => { const a = await lost('errorbare', 'no-adopt'); return a.f.lang === 'en' && a.r.h1 === T.en.result.states.unpaid.title })
  mutant('a way back that names no order shows no number to quote', async () => { const a = await lost('errorbare', 'no-sent-id'); return a.r.id === a.track })

  // THE BANK COMES BACK IN ANOTHER TAB (a shop on the home screen, a banking app): a new session, the same device
  async function twoTabs(opm = '') {
    await rig.sql('delete from rate_limit')
    const s = await tab(390, { bag: [bagLine(PA, 1), bagLine(PB, 1)], opm })
    await checkout(s, 'knet', 'en'); await s.page.waitForURL('**/kpg/PaymentHTTP.htm**', { timeout: 30000 })
    const track = await s.page.textContent('#track'), pay = new URL(await s.page.getAttribute('#captured', 'href'), s.page.url()).href
    const bare = await s.ctx.newPage(); await bare.goto(`${SITE}/payment/result?status=error&reason=bank_error`, { waitUntil: 'load' }); await settle(bare)
    const first = { r: await bare.evaluate(RESULT), f: await bare.evaluate(FACTS, 390) }; await bare.close()
    const other = await s.ctx.newPage(); await other.goto(pay); await other.waitForURL('**/payment/result**', { timeout: 30000 }); await settle(other, 350)
    const r = await other.evaluate(RESULT), st = await stored(other)
    // a piece is put in the bag since; then the first tab comes back to the same order as well
    await other.evaluate((line) => { const bag = JSON.parse(localStorage.getItem('sporta_cart') || '[]'); bag.push(line); localStorage.setItem('sporta_cart', JSON.stringify(bag)) }, bagLine(PC, 1))
    await s.page.goto(`${SITE}/payment/result?status=success&trackid=${track}&lang=en`, { waitUntil: 'load' }); await settle(s.page, 350)
    const again = { r: await s.page.evaluate(RESULT), st: await stored(s.page) }; await s.close(); return { track, first, r, st, again }
  }
  {
    const v = await twoTabs()
    is(v.first.f.lang === 'en' && v.first.r.id === v.track && v.first.r.state === 'unpaid', 'a bare way back from the bank, opened in another tab: the language and the number of the order that was sent', [v.first.f.lang, v.first.r.id, v.first.r.state])
    is(v.r.state === 'paid' && v.r.id === v.track && v.st.bag.length === 0 && v.st.recent.join() === v.track, 'the payment comes back in another tab: the ordered pieces leave the bag there, and the order joins the list', [v.r.state, v.st.bag, v.st.recent])
    is(v.again.r.state === 'paid' && v.again.st.bag.join() === `${PC.slug}/${PC.size}/-x1` && v.again.st.attempt === null, 'and the first tab, coming back later, takes nothing more: a piece added since is still in the bag', [v.again.st.bag, v.again.st.attempt])
  }
  mutant('only the tab that ordered remembers: a payment that comes back in another tab leaves its pieces in the bag', async () => { const v = await twoTabs('tab-only'); return v.st.bag.length === 0 })
  mutant('the first tab empties the bag again', async () => { const v = await twoTabs('clear-again'); return v.again.st.bag.length === 1 })
  {
    // the T-Pay (CBK) return never carries a language; this tab's memory says which it was
    const sent = { id: ID.tpay, lang: 'en' }
    const a = await open(landing(CB.tpay), 390, null, { sent }); const fa = await a.page.evaluate(FACTS, 390), ra = await a.page.evaluate(RESULT); await a.close()
    is(fa.lang === 'en' && ra.state === 'paid' && ra.h1 === T.en.result.states.paid.title, "the T-Pay return (no language in it), in the tab that checked out in English: English", [fa.lang, ra.state])
    const b = await open(landing(CB.tpay), 390, null, {}); const fb = await b.page.evaluate(FACTS, 390), rb = await b.page.evaluate(RESULT); await b.close()
    is(fb.lang === 'ar' && fb.dir === 'rtl' && rb.h1 === T.ar.result.states.paid.title, 'the same address in a browser with no such memory (a crawler, another device): Arabic, the shop\'s default', [fb.lang, rb.h1])
    const c = await open(landing(CB.tpay), 390, null, { sent, saved: 'ar' }); const fc = await c.page.evaluate(FACTS, 390); await c.close()
    is(fc.lang === 'ar', 'a language the shopper chose with the toggle still wins over the checkout\'s', fc.lang)
    const d = await open(`${landing(CB.tpay)}&lang=ar`, 390, null, { sent }); const fd = await d.page.evaluate(FACTS, 390); await d.close()
    is(fd.lang === 'ar', '?lang= in the address still wins over the checkout\'s', fd.lang)
    const e = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, null, { sent }); const fe = await e.page.evaluate(FACTS, 390); await e.close()
    is(fe.lang === 'ar', "a result address that names another order is not given this tab's language", fe.lang)
    const g = await tab(390, { sent }); await g.page.goto(`${SITE}/track`, { waitUntil: 'load' }); await g.page.waitForSelector('#track-id'); const fg = await g.page.evaluate(FACTS, 390)
    await g.page.goto(`${SITE}/`, { waitUntil: 'load' }); await g.page.waitForTimeout(400); const home = await g.page.evaluate(() => document.documentElement.lang); await g.close()
    is(fg.lang === 'ar' && home === 'ar', 'and no other page is: the tracker and the home page stay Arabic', [fg.lang, home])
  }
  mutant("the checkout's language outranks a saved choice", async () => { const c = await open(landing(CB.tpay), 390, null, { sent: { id: ID.tpay, lang: 'en' }, saved: 'ar', opm: 'memory-first' }); const f = await c.page.evaluate(FACTS, 390); await c.close(); return f.lang === 'ar' })
  mutant("the checkout's language is used for any order's result page", async () => { const e = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, null, { sent: { id: ID.tpay, lang: 'en' }, opm: 'any-order' }); const f = await e.page.evaluate(FACTS, 390); await e.close(); return f.lang === 'ar' })
  mutant("the checkout's language is used on every page", async () => { const g = await tab(390, { sent: { id: ID.tpay, lang: 'en' }, opm: 'any-page' }); await g.page.goto(`${SITE}/track`, { waitUntil: 'load' }); await g.page.waitForSelector('#track-id'); const f = await g.page.evaluate(FACTS, 390); await g.close(); return f.lang === 'ar' })

  // =====================================================================================================================
  // MUTATION
  // =====================================================================================================================
  console.log('# G. mutation')
  const { build } = await import('vite')
  const switchDir = mkdtempSync(join(tmpdir(), 'sporta-orderpages-m-'))
  const hits = SWITCHES.map(() => 0)
  await build({ root: WEB, logLevel: 'silent', build: { outDir: switchDir, emptyOutDir: true }, plugins: [{ name: 'order-pages-switches', enforce: 'pre', transform(code, id) {
    const file = id.split('?')[0]; let next = code
    SWITCHES.forEach(([path, from, to], i) => { if (file.endsWith(path) && next.split(from).length === 2) { hits[i]++; next = next.replace(from, () => to) } })
    return next === code ? null : next
  } }] })
  const missed = SWITCHES.filter((_, i) => hits[i] !== 1).map(([path, from]) => `${path}: ${from.slice(0, 50)}`)
  is(missed.length === 0, `the mutation build cut each of its ${SWITCHES.length} lines exactly once`, missed.join(' | '))
  stage(switchDir); rmSync(switchDir, { recursive: true, force: true })
  {
    // the switch build with no switch on is the shop as it is: one page, read again
    const s = await open(`/payment/result?status=cod&trackid=${ID.cash}`, 390, 'en'); const r = await s.page.evaluate(RESULT); await s.close()
    is(r.state === 'cash' && near(num(r.total), TRUTH.cash.inv.amount) && r.lines.length === 2 && r.time !== null, 'the mutation build with every switch off behaves as the clean build', [r.state, r.total])
  }
  for (const m of mutants) { let ok; try { ok = await m.run() } catch (e) { ok = `threw ${String(e.message).slice(0, 120)}` } is(ok === false, `MUTANT ${m.name}: its check goes red`, ok === true ? 'the check still passed' : ok) }
  is([...WIRED].every((n) => turnedOn.has(n)), `every one of the ${WIRED.size} switches of the mutation build was turned on by a mutant`, [...WIRED].filter((n) => !turnedOn.has(n)))
} catch (e) { fail++; console.log('FAIL the run stopped:', e.stack) } finally {
  await browser.close().catch(() => {}); await new Promise((r) => bank.close(r)); rig.stop(); rmSync(out, { recursive: true, force: true })
}

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
