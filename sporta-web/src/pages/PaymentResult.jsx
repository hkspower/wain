import { useEffect, useRef, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { useLang } from '../i18n/LanguageContext'
import { useCart } from '../lib/cart'
import { attemptIs, clearAttemptIf, giveDraftBack, sentOrder, takeSentLines } from '../lib/checkout'
import { phpContent, phpOrderInvoice, phpOrderStatus, phpShipping } from '../lib/backend'
import { cleanOrderId, deliveryTime, orderInAddress, orderPath, orderStands, rememberOrder, resultKind, trackView, whatsappLink, within } from '../lib/orders'
import { usePageMeta } from '../lib/seo'
import { formatKWD } from '../lib/format'
import { IconCheck, IconClock, IconClose, IconSearch } from '../components/icons'
import { OrderHelp, OrderNumber, OrderSummary } from '../components/OrderParts'

// THE PAGE A SHOPPER LANDS ON AFTER PLACING AN ORDER (ORDER PAGES 1223).
//
//   /payment/result?status=cod&trackid=<order>&lang=       a cash order, sent here by the checkout itself
//   /payment/result?status=success|failed|cancelled|review&trackid=<order>&payid=&ref=&lang=&k=    back from the bank
//   /payment/result?status=error&reason=...[&order=<order>&lang=]     the bank could not start the payment
//
// IT ANSWERS THREE QUESTIONS: did it work, what did I order, what happens now.
//
// THE SERVER IS BELIEVED, THE ADDRESS IS NOT. Anyone can type ?status=success, and for a while anyone could type
// ?status=cod: the page then said "Order confirmed" about no order at all and emptied the bag of whoever had opened
// the link (measured, 2026-12-23). Now the address only says WHICH order; what is true of it comes from the server
// (?r=status), and what was in it from the public LIMITED invoice (?r=invoice, the very answer /invoice/<order>
// draws, so nothing more than that page shows: never the name, the phone or the street). lib/orders.js resultKind
// turns the answer into one of twelve states, each with its own plain sentence and its own next step.
// One word of the address is stronger than the server's row, and only to be careful: "review", which asks the shopper
// NOT to pay again. The shop's callback says it when the bank took the money and the shop could not write it down.
//
// WHICH ORDER, WHEN THE ADDRESS DOES NOT SAY. Two of the bank's ways back name none (a payment it refused to start,
// an answer the shop could not read). The page then asks about the order this browser has just sent (lib/attempt.js),
// so the shopper sees the number to quote and what the shop knows about it, and not a dead end.
//
// DRAWN ONCE, WHOLE. Until the answers are in, the page is a quiet outline of itself; then everything is drawn in
// one go. An order summary that arrived a moment after the title pushed the buttons under a thumb that was already
// moving. The page also holds a screen's height from its first paint, so the footer starts below the fold and stays
// out of the way whatever arrives (ORDER PAGES 1223 in styles/index.css).

// The key the bank's own return carries (?k=): it opens the bank's fields for THIS payment in the status answer and
// nothing else (not the invoice). It is taken out of the address, so a copied link does not hand it on, and kept for
// this tab so a reload still shows the payment's details.
//
// THE SHOP'S ADD-ON READS THE SAME ADDRESS. public/sporta-features.js (its PAYMENT RECEIPT block, written for the
// older storefront) runs on every page. On this one it keeps the key for the tab under `sporta.rcpt`, as
// { t: order, k: key }, and takes it out of the address, sometimes before this page has read it: one load in a few
// dozen came up without the payment's details (measured). So the key is looked for in the address, then in this
// page's own keep, then in the add-on's; whichever of the two read the address first, it is found.
const KEY_SHAPE = /^[0-9]{9,11}\.[a-f0-9]{32}$/
function receiptKey(id, params) {
  if (!id) return ''
  const slot = `sporta.receipt.${id}`
  const fromAddress = params.get('k') || ''
  try {
    if (KEY_SHAPE.test(fromAddress)) {
      sessionStorage.setItem(slot, fromAddress)
      return fromAddress
    }
    const kept = sessionStorage.getItem(slot) || ''
    if (KEY_SHAPE.test(kept)) return kept
    const theirs = JSON.parse(sessionStorage.getItem('sporta.rcpt') || 'null')
    return theirs && cleanOrderId(theirs.t) === id && KEY_SHAPE.test(String(theirs.k)) ? String(theirs.k) : ''
  } catch {
    return KEY_SHAPE.test(fromAddress) ? fromAddress : ''
  }
}

export default function PaymentResult() {
  const [params, setParams] = useSearchParams()
  const { t, lang } = useLang()
  const cart = useCart()
  const page = useRef(null)
  const hint = (params.get('status') || '').toLowerCase()
  const reason = (params.get('reason') || '').toLowerCase()
  // The bank's own return names the order `trackid`; its "could not start" return names it `order`. A return that
  // names none is about the order this browser has just sent (read once: the page itself takes that memory's lines).
  const [sent] = useState(sentOrder)
  const id = orderInAddress(params, ['trackid', 'order']) || cleanOrderId(sent?.id)
  const chat = Boolean(sent?.chat) && sent.id === id
  const [round, setRound] = useState(0)
  const want = `${id}|${round}`
  const [answer, setAnswer] = useState(null)

  useEffect(() => {
    let alive = true
    const key = receiptKey(id, params)
    if (params.has('k')) {
      const rest = new URLSearchParams(params)
      rest.delete('k')
      setParams(rest, { replace: true })
    }
    ;(async () => {
      // The order's state is the one answer the page cannot do without: no answer in twelve seconds is "we could
      // not check", with a button to ask again. The rest dress the page and are given a few seconds.
      const status = id
        ? within(phpOrderStatus(id, key).then((row) => ({ row }), () => ({ failed: true })), 12000, { failed: true })
        : Promise.resolve({ row: null })
      const invoice = id ? within(phpOrderInvoice(id), 6000, null) : Promise.resolve(null)
      const [s, inv, content, shipping] = await Promise.all([status, invoice, within(phpContent(), 4000, null), within(phpShipping(), 4000, null)])
      if (alive) setAnswer({ for: want, row: s.row ?? null, failed: Boolean(s.failed), inv, content, shipping })
    })()
    return () => {
      alive = false
    }
    // The address is read when the order or the round changes; taking ?k= out of it must not ask again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want])

  const ready = answer && answer.for === want ? answer : null
  const kind = ready ? resultKind({ id, row: ready.row, failed: ready.failed, hint, reason }) : 'checking'

  // WHAT A STANDING ORDER CHANGES IN THIS BROWSER, once the SERVER has said it stands, and only for the order this
  // very browser sent (lib/attempt.js):
  //   * the pieces that were ordered leave the bag. Exactly those: a piece added in another tab while the shopper
  //     was at the bank stays, and so does a bag that had nothing to do with an order placed from Sporta AI. (A tab
  //     that was checking out when the shop was updated remembers an attempt and no order sent; its whole bag goes,
  //     as it always did.)
  //   * the checkout attempt ends, so the next bag is a new order and not this number again;
  //   * the number joins the short list of orders placed on this device, which the tracker offers. ONCE, with the
  //     lines: a number the shopper has since taken off that list stays off it when they walk back to this page.
  // A payment the bank did not take closes its order too, so the next try must be a new one (clearAttemptIf). An
  // order that is still waiting for its money keeps its attempt: trying again is the same order. So does an order whose
  // payment is being checked, whatever its row says: a new number would be a second order for the same bag, and a
  // second payment by a shopper this page has just asked not to pay again.
  useEffect(() => {
    if (!ready || !id) return
    if (orderStands(kind)) {
      // The lines this browser sent for THIS order, the first time the server says it stands: reading them takes
      // them out of its memory (lib/attempt.js), so everything below happens once for an order.
      const lines = takeSentLines(id)
      if (lines) {
        for (const l of lines) {
          const hit = cart.items.find((i) => i.slug === l.slug && (i.size ?? null) === (l.size ?? null) && (i.fit ?? null) === (l.fit ?? null))
          if (hit) cart.setQty(hit.key, hit.qty - l.qty)
        }
      } else if (attemptIs(id) && sentOrder()?.id !== id) {
        cart.clear()
      }
      if (lines) rememberOrder(id)
    }
    const closed = kind !== 'review' && ready.row && ready.row.payment_status !== 'pending'
    if (orderStands(kind) || kind === 'stopped' || closed) clearAttemptIf(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  const words = kind === 'checking' ? null : t.result.states[kind] ?? t.result.states.error
  // The tab names what the page says, once the order's real state is known.
  usePageMeta({ title: words?.title, path: '/payment/result', robots: 'noindex, follow' })

  // "Check again" goes away with the answer it was standing in, and the keyboard's place with it. The page takes the
  // focus first: it stays through the wait, and the status line says what was found.
  const again = () => {
    page.current?.focus()
    setRound((r) => r + 1)
  }

  return (
    <section ref={page} tabIndex={-1} data-order-page="result" data-state={kind} className="op-page mx-auto w-full max-w-xl px-4 pb-12 pt-10 sm:pt-14">
      {/* One line a screen reader hears: that the order is being checked, then what was found. */}
      <p role="status" aria-live="polite" className="sr-only">{words ? words.title : t.result.checking}</p>
      {ready
        ? <Result kind={kind} words={words} id={id} chat={chat} data={ready} t={t} lang={lang} again={again} />
        : <Outline text={t.result.checking} />}
    </section>
  )
}

// The page before its answers: the shapes of what will be there, at about their sizes, and one quiet line that says
// what is happening (a slow line can hold this for some seconds, and a shopper who has just paid should not look at
// grey shapes with no word). It is not a heading: a heading that changes under the reader is worse than one that
// arrives. Hidden from a screen reader, which hears the status line above.
function Outline({ text }) {
  return (
    <div aria-hidden="true" data-order-outline className="flex flex-col items-center">
      <div className="skeleton h-[4.5rem] w-[4.5rem] rounded-full" />
      <p data-order-checking className="mt-5 text-slate-600">{text}</p>
      <div className="skeleton mt-3 h-8 w-56 max-w-full rounded-xl" />
      <div className="skeleton mt-8 h-[5.25rem] w-full rounded-2xl" />
      <div className="skeleton mt-4 h-64 w-full rounded-2xl" />
    </div>
  )
}

function Result({ kind, words, id, chat, data, t, lang, again }) {
  const { row, inv, content, shipping } = data
  const R = t.result
  const stands = orderStands(kind)
  const cash = row?.payment_method === 'cod'
  // WHERE THE ORDER IS NOW. This page is read the minute an order is placed, but its address is kept (a reload, the
  // history, a link saved for later). An order that has since been packed, sent or delivered is told as it is, in
  // the tracker's own sentence, and is not promised a preparation that is long over.
  const view = row ? trackView(row) : null
  const fresh = stands && view.note === 'unfulfilled'
  // The number as the shop stores it, when the invoice gave it; the address's own (cleaned) otherwise.
  const shown = inv?.track_id ? String(inv.track_id) : id
  const amount = inv?.amount ?? row?.amount
  const wa = whatsappLink(content, id ? R.waText.replace('{id}', shown) : R.waTextBare)
  // Three states have a sentence of their own: a cancelled order whose money is in, an order that has moved on
  // since it was placed, and cash the driver has already collected.
  const msg = kind === 'stopped' && row?.payment_status === 'paid' ? R.stoppedPaid
    : stands && !fresh ? t.track.notes[view.note]
      : kind === 'paid' && cash ? R.paidCash : words.msg
  // The order is shown where there is one to show: it stands, or the shop is checking its payment.
  const showOrder = Boolean(row) && (stands || kind === 'review')
  // The total is named for what the money did: paid, still to be handed to the driver, or neither.
  const totalLabel = kind === 'paid' ? R.totalPaid : view?.due ? R.totalCash : t.cart.total
  const time = fresh ? deliveryTime(shipping, inv?.address?.governorate, lang) : ''
  // Not for 'unpaid': a card order still waiting for its money may be paid at the bank already (a late callback),
  // so "Try again" would start a second payment for the same order. Its own button is "Check again".
  const retry = kind === 'failed' || kind === 'cancelled' || kind === 'error'
  // Being checked, and the shop's own record says so. While only the address says it (the record still reads "not
  // paid"), the tracker would tell the shopper the opposite of this page, so it is not offered: asking again is.
  const held = kind === 'review' && row?.payment_status === 'review'
  // The links to the order's other pages keep the language this page is read in (lib/orders.js orderPath).
  const trackTo = orderPath(`/track?id=${encodeURIComponent(shown)}`, lang)
  const invoiceTo = orderPath(`/invoice/${encodeURIComponent(shown)}`, lang)

  return (
    <div data-order-result>
      <header className="flex flex-col items-center text-center">
        <Mark kind={kind} />
        <h1 className="mt-5 font-display text-2xl font-extrabold text-slate-900 sm:text-3xl">{words.title}</h1>
        <p data-order-message className="mt-2 max-w-md text-slate-600">{msg}</p>
      </header>

      {id && <OrderNumber id={shown} t={t} className="mt-8" />}

      {showOrder && (
        <OrderSummary
          inv={inv} amount={amount} lang={lang} t={t} totalLabel={totalLabel} className="mt-4"
          note={view?.due ? t.checkout.codNote : ''}
        />
      )}

      {/* The bank's record of the payment this page is about. When only the address says "being checked", the record in
          the order's row is of another payment, or of none. */}
      {row?.receipt && (kind !== 'review' || held) && <Receipt r={row.receipt} kind={kind} t={t} lang={lang} />}

      {fresh && (
        <section data-order-next aria-label={R.next} className="op-panel mt-4 text-start">
          <h2 className="op-h2">{R.next}</h2>
          <ol className="op-next">
            <li>
              <span>{R.steps.prepare}</span>
              {/* The owner's own words for this governorate, from the shop's delivery settings. Nothing when none is saved. */}
              {time && <span data-order-time className="block text-sm text-slate-600">{R.time}: <span dir="auto">{time}</span></span>}
            </li>
            <li><span>{R.steps.call}</span></li>
            <li>
              {kind === 'cash'
                ? <Sentence text={R.steps.payCash} amount={formatKWD(amount, lang)} />
                : <span>{R.steps.payDone}</span>}
            </li>
          </ol>
        </section>
      )}

      <div data-order-actions className="no-print mt-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:justify-center">
        {(stands || held) && <Link to={trackTo} data-order-track className="btn btn-primary">{R.track}</Link>}
        {stands && <Link to={invoiceTo} data-order-invoice className="btn btn-ghost text-slate-900">{t.invoice.view}</Link>}
        {/* Another try starts where the order was made: the bag, or the chat with its draft put back (lib/attempt.js). */}
        {retry && <Link to={chat ? '/ai' : '/cart'} onClick={() => { if (chat) giveDraftBack(id) }} data-order-retry className="btn btn-primary">{R.retry}</Link>}
        {(kind === 'unchecked' || kind === 'unpaid' || (kind === 'review' && !held && id)) && (
          <button type="button" onClick={again} data-order-again className={`btn ${kind === 'unpaid' ? 'btn-ghost text-slate-900' : 'btn-primary'}`}>{R.again}</button>
        )}
        {(kind === 'notfound' || (kind === 'review' && !id)) && <Link to={orderPath('/track', lang)} data-order-track-any className="btn btn-primary">{R.trackAny}</Link>}
        {(kind === 'refunded' || kind === 'voided' || kind === 'stopped') && <Link to="/shop" className="btn btn-primary">{R.shop}</Link>}
        {stands
          ? <Link to="/shop" className="btn btn-ghost text-slate-900">{R.shop}</Link>
          : <Link to="/" className="btn btn-ghost text-slate-900">{R.home}</Link>}
      </div>

      <OrderHelp wa={wa} t={t} ask={Boolean(id) && kind !== 'notfound'} className="mt-4" />
    </div>
  )
}

// The mark above the title. An orange disc with a tick is kept for an order that stands; everything else is a plain
// ring, told apart by its drawing (a clock: wait; a cross: it did not happen; a glass: not found). No red anywhere.
function Mark({ kind }) {
  const good = orderStands(kind)
  const Icon = good ? IconCheck
    : kind === 'review' || kind === 'unpaid' || kind === 'unchecked' || kind === 'refunded' ? IconClock
      : kind === 'notfound' ? IconSearch : IconClose
  return (
    <div aria-hidden="true" data-order-mark={good ? 'good' : 'plain'} className={`op-mark ${good ? 'op-mark--good' : ''}`}>
      <Icon size={40} bold={good} />
    </div>
  )
}

// A sentence with an amount in it: the amount is kept in one piece and set a little heavier.
function Sentence({ text, amount }) {
  const [before, after = ''] = String(text).split('{amount}')
  return <span>{before}<span data-order-due className="amount font-semibold tabular-nums text-slate-900">{amount}</span>{after}</span>
}

// THE BANK'S OWN RECORD of a card payment: result, amount, time, and the numbers the bank and the shop know it by.
// It is in the status answer only for the shopper the bank itself sent back (the key in the address), and every
// value is the order's row as the server holds it; nothing is read from the address.
//
// A payment the shop is still checking shows the numbers only (they are what the shop or the bank will ask for): the
// bank's "approved" and the order's amount, next to "we are checking your payment", would read as "all is well".
function Receipt({ r, kind, t, lang }) {
  const R = t.result.receipt
  const word = String(r.result ?? '').toUpperCase()
  const settled = kind !== 'review'
  const rows = [
    ['result', R.result, settled && word ? R.results[word] ?? word : '', false],
    ['amount', R.amount, settled && r.amount ? formatKWD(r.amount, lang) : '', false],
    ['when', R.when, r.paid_at_kuwait ? String(r.paid_at_kuwait) : '', true],
    ['payment-id', R.paymentId, r.payment_id, true],
    ['transaction-id', R.transactionId, r.transaction_id, true],
    ['reference', R.reference, r.reference, true],
    ['auth', R.auth, r.auth_code, true],
    ['track-id', R.trackId, r.gateway_track_id, true],
    ['refunded', R.refunded, r.refunded_amount ? formatKWD(r.refunded_amount, lang) : '', false],
  ].filter(([, , value]) => value)
  if (!rows.length) return null
  return (
    <section data-order-receipt aria-label={R.title} className="op-panel mt-4 text-start">
      <h2 className="op-h2">{R.title}</h2>
      <dl className="op-money">
        {rows.map(([name, label, value, code]) => (
          <div key={name} data-receipt={name}>
            <dt>{label}{name === 'when' && <span className="ms-1">({t.track.kuwait})</span>}</dt>
            <dd className={code ? 'tabular-nums' : 'amount tabular-nums'}>{code ? <span dir="ltr" className="op-code">{String(value)}</span> : value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
