import { useLang } from '../i18n/LanguageContext'
import { formatKWD } from '../lib/format'
import FreeDelivery from './FreeDelivery'

// THE ROWS OF A TOTAL (PROMOTIONS 1223): subtotal, each discount, delivery, what is saved. One drawing for the bag page,
// the bag drawer and both checkouts, so the four cannot say different things about the same bag.
//
// EVERY FIGURE HERE IS THE SERVER'S, OR IT IS NOT A FIGURE. The three states of an answer (lib/useBagQuote.js):
//   `quote` is an object   the server's answer for the bag on the screen: its figures are drawn
//   `waiting`              the question is on its way: every amount is a place holder (<Wait/>). The rows of the last
//                          answer keep their places (`held`: how many there were, never their names or amounts), so
//                          nothing moves under a thumb between a tap on "+" and the new answer.
//   neither                the server could not answer: no discount and no saving is claimed, the subtotal is the lines'
//                          own sum under its own name, and delivery says `unknown` (the caller's words).
// A total that was worked out for another bag is never drawn here: the caller hands in `quote` only while it is the
// answer for this one.

// A figure that is on its way: a quiet block about as wide as an amount. It says nothing to a screen reader (the summary
// itself is marked busy).
export function Wait({ w = '4.5rem', className = '' }) {
  return <span className={`sum-wait ${className}`} style={{ inlineSize: w }} aria-hidden="true" data-sum-wait />
}

export default function SumRows({
  quote, waiting, held = null, total, saved, unknown = '', mark = 'bag',
  subtotal = true, discounts = true, rowClassName = '',
}) {
  const { t, lang } = useLang()
  const at = (name) => ({ [`data-${mark}-${name}`]: '' })
  const applied = quote ? (quote.applied ?? []) : []
  // While the answer is on its way: as many rows as the last answer had discounts, each a place holder from end to end.
  const kept = !quote && waiting ? (held?.applied ?? 0) : 0
  // What is saved is known a moment after the answer (lib/useBagQuote.js: it needs the shop's list too). Until then a
  // row that was there keeps its place and waits; it is not drawn early with a smaller figure.
  const savedKnown = !!quote && saved !== undefined
  const showSaved = savedKnown ? saved > 0 : (!!quote || waiting) && !!held?.saved
  return (
    <>
      {subtotal && (
        <div className={`flex justify-between gap-3 text-slate-600 ${rowClassName}`}>
          <dt>{t.cart.subtotal}</dt>
          <dd className="amount tabular-nums" {...at('subtotal')}>
            {quote ? formatKWD(quote.subtotal, lang) : waiting ? <Wait /> : formatKWD(total, lang)}
          </dd>
        </div>
      )}
      {/* EVERY discount has a row, an automatic one too: a rule used to take its amount off the total with nothing on the
          page to say why. A typed code is named by its code, in the page's language; an automatic rule by the owner's
          own label. */}
      {discounts && applied.map((a, n) => (
        <div key={n} className={`sale-save flex justify-between gap-3 font-semibold ${rowClassName}`} {...at('discount')}>
          <dt className="min-w-0 break-words">{a.code ? t.promo.code.replace('{code}', a.code) : a.label}</dt>
          <dd className="amount tabular-nums">{formatKWD(-a.amount, lang)}</dd>
        </div>
      ))}
      {discounts && Array.from({ length: kept }, (_, n) => (
        <div key={`kept-${n}`} className={`flex justify-between gap-3 ${rowClassName}`} {...at('discount')}>
          <dt className="min-w-0 flex-1"><Wait w="60%" /></dt>
          <dd className="amount tabular-nums"><Wait w="4rem" /></dd>
        </div>
      ))}
      {/* DELIVERY ALWAYS HAS A ROW. A free delivery used to remove it, the one moment it had something good to say. */}
      <div className={`flex justify-between gap-3 text-slate-600 ${rowClassName}`}>
        <dt>{t.cart.delivery}</dt>
        <dd className="amount text-end tabular-nums" {...at('delivery')}>
          {quote
            ? (quote.delivery > 0 ? formatKWD(quote.delivery, lang) : <span className="sale-save font-semibold">{t.promo.free}</span>)
            : waiting ? <Wait w="3.5rem" /> : unknown}
        </dd>
      </div>
      {showSaved && (
        <div className={`sale-save flex justify-between gap-3 font-semibold ${rowClassName}`} {...at('saved')}>
          <dt>{t.promo.save}</dt>
          <dd className="amount tabular-nums">{savedKnown ? formatKWD(saved, lang) : <Wait w="4rem" />}</dd>
        </div>
      )}
    </>
  )
}

// THE CHECKOUT'S SUMS: the rows above, the gap to free delivery, and the total. One drawing for the full form and the
// quick checkout (which showed the total alone: an automatic discount took its amount off with nothing to say why, and
// a free delivery was not mentioned at all).
//
// WHEN THE SERVER COULD NOT PRICE THE BAG (`problem`) nothing here is called a total. The page says why, in the
// server's own reason when it gave one (an item that is gone, a size that is missing), offers to ask again, and shows
// the lines' own sum under the name "Subtotal". No order is placed in that state either: pressing the button asks
// again first (Checkout.jsx, submit).
export function CheckoutSums({ quote, waiting, held, total, saved, free, problem, onRetry, count = '', className = '' }) {
  const { t, lang } = useLang()
  // Short of free delivery: said here too, while a piece can still be added. Reached: the delivery row says "Free".
  const showFree = !!free && (free.pending ? !!held?.short : !free.reached)
  return (
    <div className={className} data-checkout-sums aria-busy={waiting || undefined}>
      {quote || waiting ? (
        <dl className="mt-4 space-y-1.5 border-t border-slate-200 pt-4 text-sm">
          <SumRows quote={quote} waiting={waiting} held={held} total={total} saved={saved} mark="checkout" />
        </dl>
      ) : (
        <div className="mt-4 border-t border-slate-200 pt-4" data-checkout-noquote>
          <p role="alert" className="text-accent text-sm font-semibold">{problem}</p>
          <button
            type="button" onClick={onRetry}
            className="mt-2 flex min-h-11 items-center rounded-xl border border-slate-500 px-4 text-sm font-bold text-slate-800 hover:border-brand-bright hover:text-brand-bright"
          >
            {t.checkout.quoteRetry}
          </button>
        </div>
      )}
      {showFree && <FreeDelivery free={free} className="mt-3" />}
      <div className="mt-4 flex items-baseline justify-between gap-3 border-t border-slate-200 pt-4 text-lg font-bold">
        <span>
          {quote || waiting ? t.cart.total : t.cart.subtotal}
          {count && <span className="ms-1.5 text-sm font-medium text-slate-600">{count}</span>}
        </span>
        <span className="text-accent amount tabular-nums" data-checkout-total>
          {quote ? formatKWD(quote.total, lang) : waiting ? <Wait w="6rem" /> : formatKWD(total, lang)}
        </span>
      </div>
    </div>
  )
}
