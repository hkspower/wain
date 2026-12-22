import { useEffect, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { useLang } from '../i18n/LanguageContext'
import { useCart } from '../lib/cart'
import { clearAttempt, clearAttemptIf } from '../lib/checkout'
import { phpOrderStatus } from '../lib/backend'
import { usePageMeta } from '../lib/seo'
import { ltr } from '../lib/bidi'
import { IconCheck, IconClock, IconClose } from '../components/icons'

// Customer lands here after CBK:
//   /payment/result?status=success|review|failed|cancelled|error&trackid=...&payid=...
// 'review' = the bank may have captured the payment but the server could not
// verify the amount/order. Never tell the customer to pay again in that case.
export default function PaymentResult() {
  const [params] = useSearchParams()
  const { t } = useLang()
  const { clear } = useCart()
  const status = params.get('status') || 'error'
  const trackid = params.get('trackid') || ''
  const [confirmed, setConfirmed] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    ;(async () => {
      // Empty the cart on success, and end the checkout attempt with it.
      // The attempt's track id is deliberately reused across retries so a
      // double tap cannot create two orders; once the order is placed, holding
      // on to it would hand the NEXT bag the same order number.
      if (status === 'cod') {
        clear()
        clearAttempt()
      }
      if (!trackid) return setLoading(false)
      try {
        const row = await phpOrderStatus(trackid)
        if (alive) setConfirmed(row?.payment_status ?? null)
        // A declined card closes the order: the next try must be a NEW order, so its attempt id is let go (see clearAttemptIf).
        // A cancelled payment leaves the order pending, and reusing its id for the next try is the point of the attempt.
        if (row?.payment_status === 'failed') clearAttemptIf(trackid)
        // A card order empties the bag only once the SERVER says it is paid —
        // the URL alone proves nothing (anyone can type ?status=success).
        if (alive && row?.payment_status === 'paid') {
          clear()
          clearAttempt()
        }
      } catch {
        /* ignore */
      }
      if (alive) setLoading(false)
    })()
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackid])

  // A cash order is a completed checkout even though nothing has been paid yet,
  // so it must not read as a failure. It stays 'cod' until the driver collects
  // and the admin marks it paid — at which point the confirmed status wins.
  // "success" in the URL is only a claim. The bank callback writes the order
  // BEFORE it redirects here, so a success URL over an order that is not paid
  // is forged or stale and must not read as a payment.
  const effective = confirmed === 'paid' ? 'success'
    : confirmed === 'failed' ? 'failed'
    : confirmed === 'review' ? 'review'
    : status === 'cod' ? 'cod'
    : status === 'success' && confirmed === 'pending' ? 'error'
    : status
  const r = t.result[effective] || t.result.error
  // The tab names what the page says, once the order's real state is known (the h1 shows an ellipsis until then).
  usePageMeta({ title: loading ? undefined : r.title, path: '/payment/result', robots: 'noindex, follow' })

  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-20 text-center">
      <div aria-hidden="true" className={`mb-5 grid h-20 w-20 place-items-center rounded-full border-2 border-current ${
        effective === 'success' || effective === 'cod' ? 'text-brand-bright' : 'text-rose-500'
      }`}>
        {effective === 'success' || effective === 'cod' ? <IconCheck size={40} stroke={2.25} /> : effective === 'cancelled' || effective === 'review' ? <IconClock size={40} /> : <IconClose size={40} />}
      </div>
      <h1 className="text-2xl font-bold text-slate-800">{loading ? '…' : r.title}</h1>
      <p className="mt-2 text-slate-600">{r.msg}</p>
      {/* The order number is a Latin run and the only handle a guest customer
          has. Isolated so it cannot be reordered inside Arabic, and readable —
          slate-400 on the beige canvas measured 1.91:1. */}
      {trackid && (
        <p dir="ltr" className="mt-3 text-xs font-semibold tabular-nums text-slate-600">{ltr(trackid)}</p>
      )}
      {trackid && (effective === 'success' || effective === 'cod') && (
        <Link to={`/invoice/${encodeURIComponent(trackid)}`} className="text-accent mt-4 text-sm font-semibold underline underline-offset-2">
          {t.invoice.view}
        </Link>
      )}
      <div className="mt-6 flex gap-3">
        <Link to="/" className="rounded-full bg-brand-bright px-6 py-2.5 font-semibold text-ink">{t.result.home}</Link>
        {effective !== 'success' && effective !== 'cod' && (
          <Link to="/cart" className="rounded-full border border-brand-dark px-6 py-2.5 font-semibold text-brand-dark">
            {t.result.retry}
          </Link>
        )}
      </div>
    </div>
  )
}
