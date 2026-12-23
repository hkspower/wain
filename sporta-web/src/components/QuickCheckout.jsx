import { Link } from 'react-router-dom'
import { useLang } from '../i18n/LanguageContext'
import PaymentMethods from './PaymentMethods'
import { addressLines } from '../lib/delivery'
import { optionLine } from '../lib/options'
import { formatKWD } from '../lib/format'
import { LINE_ART, photoFit } from '../lib/productImage'
import { IconTruck, IconLock } from './icons'
import { CheckoutSums } from './OrderSums'

// QUICK CHECKOUT — the whole order on one screen, for a shopper who has bought
// here before.
//
// The full form is nine fields and, on a phone, three screens of scrolling. For
// a returning customer every one of those fields already has the right answer
// in it, and asking again is asking them to re-read their own address looking
// for a mistake that is not there. This shows the address, the bag and the
// method, and one button.
//
// It is NOT a different checkout. Same validation, same create_order, same
// server-side pricing — it is the same form with nothing left to fill in. The
// gate is canQuickCheckout(): if a single required field is missing the shopper
// sees the form instead, because something in it genuinely needs them.
//
// EDIT IS ALWAYS ONE TAP AWAY, and it is prominent rather than tucked away. The
// failure mode of express checkout is delivering to the address someone moved
// out of, and the defence is showing the address rather than a saved-card-style
// "use my details".
export default function QuickCheckout({
  form,
  methods = null,
  items,
  sums,
  accountOption,
  method,
  onMethod,
  onEdit,
  onSubmit,
  busy,
  error,
}) {
  const { lang, t } = useLang()
  const lines = addressLines(form, lang, t)
  const count = items.reduce((n, i) => n + i.qty, 0)

  return (
    <form onSubmit={onSubmit} aria-busy={busy} className="mx-auto max-w-2xl space-y-4">
      {/* WHERE IT IS GOING — first, and in full. */}
      <section className="rounded-2xl border border-slate-100 bg-white p-5">
        <div className="flex items-start justify-between gap-4">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-800">
            <IconTruck size={20} className="text-accent" />
            {t.quick.deliverTo}
          </h2>
          {/* 44px to a finger (it was 42x32, and 22x33 in Arabic); the negative margins keep the row its own height. */}
          <button
            type="button"
            onClick={onEdit}
            className="text-accent -my-3 -me-2 flex min-h-11 min-w-11 flex-none items-center justify-center px-2 text-sm font-semibold underline underline-offset-2"
          >
            {t.quick.edit}
          </button>
        </div>
        <p className="mt-3 font-bold text-slate-900">{form.name}</p>
        {/* dir=ltr on the number: a phone number is an LTR run, and in Arabic
            the leading + is bidi-neutral and gets reordered to the far side,
            rendering "+965 99887766" as "96599887766+". */}
        <p className="text-sm font-semibold tabular-nums text-slate-700" dir="ltr">
          +965 {form.phone}
        </p>
        {lines.map((l) => (
          <p key={l} className="mt-1 text-sm text-slate-600">{l}</p>
        ))}
        {form.note && <p className="mt-2 text-sm italic text-slate-600">“{form.note}”</p>}
      </section>

      {/* WHAT IS IN IT — every line, with its size and fit. A collapsed
          checkout that hides the bag is how someone pays for the wrong size. */}
      <section className="rounded-2xl border border-slate-100 bg-white p-5">
        <h2 className="flex items-baseline justify-between text-sm font-bold text-slate-800">
          {t.checkout.summary}
          <Link
            to="/cart"
            className="text-accent -my-3 -me-2 inline-flex min-h-11 min-w-11 flex-none items-center justify-center px-2 text-sm font-semibold underline underline-offset-2"
          >
            {t.quick.editBag}
          </Link>
        </h2>
        <ul className="mt-3 divide-y divide-slate-100">
          {items.map((i) => (
            <li key={i.key} className="flex items-center gap-3 py-3">
              <img
                src={i.image || LINE_ART}
                alt=""
                width="48"
                height="48"
                loading="lazy"
                decoding="async"
                className={`h-12 w-12 shrink-0 rounded-lg bg-sand-light ${photoFit(i.image)}`}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-slate-800">{i.name[lang]}</p>
                <p className="text-sm text-slate-600">
                  {optionLine(i, lang)}
                  {i.qty > 1 ? `${optionLine(i, lang) ? ' · ' : ''}× ${i.qty}` : ''}
                </p>
              </div>
              <span className="whitespace-nowrap text-sm font-semibold tabular-nums text-slate-800">
                {formatKWD(i.price * i.qty, lang)}
              </span>
            </li>
          ))}
        </ul>
        {/* The same sums the full form shows, in the same drawing (components/OrderSums.jsx): every discount by name,
            delivery or "Free", what is saved, the gap to free delivery, and the total. All of it is the server's answer
            for this bag, this address and the code that is on; while it is on its way the figures are place holders,
            and when the server cannot answer nothing here is called a total. */}
        <CheckoutSums {...sums} count={t.checkout.itemsCount(count)} />
      </section>

      {/* HOW IT IS PAID — radios, not a dropdown: the difference between paying
          now on the bank's page and paying the driver is the whole decision, and
          it must be readable without a tap. */}
      {accountOption && <div className="rounded-2xl border border-slate-100 bg-white p-5">{accountOption}</div>}

      {/* The server's method list, as the full checkout gets it. Without it the card offered cash only, whatever the
          server could take (found 2026-12-12: the quick card never showed KNET). */}
      <PaymentMethods
        methods={methods}
        value={method}
        onChange={onMethod}
        className="rounded-2xl border border-slate-100 bg-white p-5"
        legendClassName="px-1 text-sm font-bold text-slate-800"
      />

      {/* Beside the button that was pressed: at the top of the page it was a screen and a half out of sight. */}
      {error && (
        <p
          id="checkout-problem"
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700"
        >
          {error}
        </p>
      )}
      <button type="submit" disabled={busy} className="btn btn-primary w-full">
        {busy ? t.checkout.redirecting : method === 'cod' ? t.checkout.placeOrder : t.checkout.payNow}
      </button>
      <p className="flex items-center justify-center gap-1.5 text-center text-sm text-slate-600">
        <IconLock size={16} className="text-accent" />
        {method === 'cod' ? t.checkout.codNote : t.checkout.securedBy}
      </p>
    </form>
  )
}
