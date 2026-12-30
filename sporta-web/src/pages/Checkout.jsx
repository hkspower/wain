import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLang } from '../i18n/LanguageContext'
import { optionLine } from '../lib/options'
import { useCart } from '../lib/cart'
import { formatKWD } from '../lib/format'
import { phpDiscountCheck } from '../lib/backend'
import PaymentMethods from '../components/PaymentMethods'
import AccountOption from '../components/AccountOption'
import { phpCheckoutConfig } from '../lib/backend'
import { startCheckout } from '../lib/checkout'
import { usePageMeta } from '../lib/seo'
import { GOVERNORATES, governorate, governorateOfArea, normalisePhone, toAsciiDigits } from '../lib/kuwait'
import CheckoutSteps from '../components/CheckoutSteps'
import { CheckoutSums, Wait } from '../components/OrderSums'
import { IconCheck } from '../components/icons'
import { bagLines, soundQuote, totalFils, useFreeOver, useHeldRows, useLivePrices, bagSavings, freeDelivery } from '../lib/useBagQuote'
import QuickCheckout from '../components/QuickCheckout'
import AreaSelect from '../components/AreaSelect'
import {
  BLANK,
  canQuickCheckout,
  LOCATION_LINE_SRC,
  LOCATION_MAPS,
  loadDelivery,
  remembering,
  saveDelivery,
  loadPayMethod,
  savePayMethod,
  stripLocation,
  validateDelivery as validate,
} from '../lib/delivery'

// Fields where anything but a digit is a mistake, stripped as they type. Block,
// floor and flat are numbers in the Kuwaiti addressing scheme; street can be a
// name, and building can carry a letter, so neither is listed.
const DIGITS_ONLY = new Set(['block', 'floor', 'flat'])

// The phone is stripped too, but it cannot simply be truncated: the field shows
// a fixed +965 and holds the eight national digits, while people paste
// "+965 9988 7766" or "0096599887766" from their contacts. Dropping the country
// code BEFORE the length cap is the difference between 99887766 and 96599887 —
// and 96599887 is a number the driver dials and nobody answers.
//
// This is also why maxLength on the input is generous rather than 8: browsers
// truncate an over-long paste before onChange ever sees it, so a tight cap would
// destroy the country code's digits instead of letting this remove them.
function cleanPhone(raw) {
  let d = toAsciiDigits(raw).replace(/\D/g, '')
  if (d.startsWith('00965')) d = d.slice(5)
  else if (d.length > 8 && d.startsWith('965')) d = d.slice(3)
  return d.slice(0, 8)
}

// What the server will accept as an account email. Looser than its own check, which decides.
const ACCOUNT_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function Checkout() {
  const { lang, t } = useLang()
  const { items, total } = useCart()
  // THE DISCOUNT CODE. `code` is what is typed in the box; `coupon` is the code that is ON (accepted by the server for
  // this bag). Only its name is kept: what it is worth is never worked out or remembered here. It is part of the
  // question below, and the figure on the page is always the server's answer to that question.
  const [code, setCode] = useState('')
  const [coupon, setCoupon] = useState('')
  const [codeState, setCodeState] = useState({ busy: false, error: '' })
  const [formError, setFormError] = useState('')
  const [form, setForm] = useState(loadDelivery)

  // THE QUOTE, AND WHY IT IS FETCHED RATHER THAN ADDED UP HERE.
  //
  // Delivery is 1.000 KWD and it would be one line to add locally — and that
  // line is how a shop ends up showing one total and charging another. The fee
  // lives on the server, and the same function that charges it answers here, so
  // the number on screen is the number the order is placed at.
  //
  // ONE QUESTION, ONE ANSWER, KEPT TOGETHER (PROMOTIONS 1223). The question is everything the price depends on: the bag,
  // the code that is on, and the governorate (each governorate can have its own delivery fee, and the summary used to be
  // priced without it: a shopper outside the base fee saw one total and was told "the total has changed" on pressing
  // Pay). The answer is kept WITH its question and is drawn only while that is still the question:
  //   - the bag changes in another tab, or the governorate, or the code: the old figures leave the page in the same
  //     paint, and place holders stand until the new answer lands;
  //   - an answer that arrives late, or after a newer one, is dropped (each question has its own `live`);
  //   - an answer to a code typed for the OLD bag can no longer be drawn as this bag's total: typing a code only asks
  //     whether it is good (Coupon below), and the figures come from this one question.
  // `money` is one of three things, the same three as in lib/useBagQuote.js: undefined (the answer is on its way), null
  // (the server could not answer; `token` says why when it said), or the server's answer for what is on the screen.
  //
  // With an EMPTY code this is a pricing question, not a coupon attempt, so it never counts against the failed-code
  // throttle.
  //
  // THE GOVERNORATE IS SAID EVERY TIME, "none" included (null). public/sporta-features.js, an add-on written for the
  // old storefront and still loaded by this one, adds the governorate it remembers (the last one picked, or the saved
  // address) to a pricing request that names none. With the key always there, the figures follow the form and
  // nothing else: taking the governorate back to "choose" shows the base fee again, not the fee of the one before.
  const govId = governorate(form.governorate) ? form.governorate : ''
  const ask = useMemo(() => JSON.stringify([bagLines(items), coupon, govId]), [items, coupon, govId])
  const [answer, setAnswer] = useState(null)   // { ask, quote, token }
  const [again, setAgain] = useState(0)
  useEffect(() => {
    if (!items.length) return undefined
    let live = true
    phpDiscountCheck({ items: bagLines(items), code: coupon, governorate: govId || null })
      .then((q) => { if (live) setAnswer(soundQuote(q) ? { ask, quote: q } : { ask, quote: null, token: 'failed' }) })
      .catch((err) => {
        if (!live) return
        const token = err?.token ?? 'failed'
        if (coupon && /^discount_/.test(token)) {
          // The bag changed and the code no longer qualifies (a minimum, a product). It is taken off and the box says
          // why, in the server's own reason; the bag is then priced without it (this effect runs again), so the
          // summary never shows a discount the server would refuse at Pay.
          setCoupon('')
          setCodeState({ busy: false, error: t.checkout.err[token] ?? t.checkout.err.failed })
          return
        }
        // No answer. Nothing is drawn as a total, and no order is placed without one (see submit).
        setAnswer({ ask, quote: null, token })
      })
    return () => { live = false }
    // The question is read through `ask`; t is read for the message only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, again])
  const current = items.length && answer && answer.ask === ask ? answer : null
  const money = current ? current.quote : undefined
  const quote = money ?? null
  const waiting = money === undefined
  const askAgain = () => { setAnswer(null); setAgain((n) => n + 1) }
  // PROMOTIONS 1223. The bag's stored prices follow the shop's (so the lines add up to the server's subtotal), and the
  // summary says what the bag itself says: every discount by name, a free delivery as "Free", how far the goods are
  // from free delivery, and what the shopper saves.
  const catalogue = useLivePrices({ quote, items })
  const free = freeDelivery(money, useFreeOver())
  const saved = bagSavings(items, catalogue, quote)
  const held = useHeldRows(items, quote, saved, free)
  usePageMeta({ title: t.cart.checkout, path: '/checkout', robots: 'noindex, follow' })

  const [remember, setRemember] = useState(remembering)
  // QUICK CHECKOUT. Opens collapsed when the saved details are already complete
  // enough to order with — the returning-customer case — and expands to the
  // full form on "Change", or on its own if anything is missing. Held in state
  // rather than derived on every render so that expanding it stays expanded
  // while they type.
  const [quick, setQuick] = useState(() => canQuickCheckout(loadDelivery()))
  const [errors, setErrors] = useState({})
  const [submitted, setSubmitted] = useState(false)
  // "Please check the highlighted fields." was kept after every field was fixed, until the next press of Place order.
  // Once no field is flagged, the message goes too.
  useEffect(() => {
    if (!submitted || Object.values(errors).some(Boolean)) return
    setFormError((cur) => (cur === t.checkout.fixErrors ? '' : cur))
  }, [errors, submitted, t])
  // Easy register: the checkbox and the email it needs. Sent with the order only when ticked.
  const [account, setAccount] = useState({ on: false, email: '' })
  const accountEmailBad = account.on && !ACCOUNT_EMAIL.test(account.email.trim())
  const accountOption = (
    <AccountOption
      on={account.on}
      onToggle={(on) => setAccount((a) => ({ ...a, on }))}
      email={account.email}
      onEmail={(email) => setAccount((a) => ({ ...a, email }))}
      error={submitted && accountEmailBad ? t.checkout.err.invalid_account_email : null}
    />
  )
  const [busy, setBusy] = useState(false)
  // An order was sent and no answer came back: it may exist, so nothing after that may say "nothing was ordered".
  const lost = useRef(false)
  // The reason a press placed no order is brought to where it can be read: the button is far below the top of the form.
  const showProblem = () => requestAnimationFrame(() => document.getElementById('checkout-problem')?.scrollIntoView({ block: 'center' }))
  // Starts on the method this device last used (KNET when there is none), so a returning cash customer does not
  // have to tap it again. Every choice is remembered; see loadPayMethod in lib/delivery.js.
  const [method, setMethodState] = useState(loadPayMethod)
  const setMethod = (m) => { setMethodState(m); savePayMethod(m) }
  // The methods the server says it can take right now. null until it answers. If the shopper's remembered choice is not
  // among them, the page moves to the server's default instead of keeping a method that would be refused.
  const [methods, setMethods] = useState(null)
  useEffect(() => {
    let live = true
    phpCheckoutConfig()
      .then((c) => {
        if (!live || !c || !Array.isArray(c.methods)) return
        setMethods(c.methods)
        if (!c.methods.includes(method)) setMethod(c.default_method ?? c.methods[0] ?? 'cod')
      })
      .catch(() => { /* keep cash on delivery offered */ })
    return () => { live = false }
    // Runs once, on mount: the remembered choice is the one to check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const gov = governorate(form.governorate)
  const set = (k) => (ev) => {
    const raw = ev.target.value
    // Digits only where only digits are meaningful. Doing it here rather than
    // with a pattern means a pasted "+965 9988 7766" or "Block 4" becomes
    // something the driver can use instead of a validation error.
    // toAsciiDigits first, in every numeric field: an Arabic keyboard types
    // ٤ for four, and stripping it as a non-digit meant the field could not be
    // filled in at all by half the shop's customers.
    const v =
      k === 'phone' ? cleanPhone(raw)
      : DIGITS_ONLY.has(k) ? toAsciiDigits(raw).replace(/[^\d]/g, '')
      : raw
    setForm((f) => {
      const next = { ...f, [k]: v }
      // Changing governorate clears the area: the suggestions belong to the
      // governorate, and a stale area is an undeliverable address.
      if (k === 'governorate') next.area = ''
      // The other direction. A browser autofilling a saved address writes the
      // fields it recognises in its own order, and it knows "Salmiya" without
      // knowing which governorate that is — so an area that names exactly one
      // governorate fills it in. Also spares anyone who types the area first.
      if (k === 'area' && !next.governorate) {
        const g = governorateOfArea(v)
        if (g) next.governorate = g.id
      }
      return next
    })
    // Only re-validate live once they have tried to submit. Validating while
    // someone is still typing their first field is nagging, not helping.
    if (submitted) setErrors((e) => ({ ...e, [k]: validate({ ...form, [k]: v })[k] }))
  }

  const summary = useMemo(() => items.map((i) => ({ ...i, line: i.price * i.qty })), [items])

  if (!items.length) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        {/* An h1, not a p: every page needs exactly one, and a screen reader
            landing here with none has nothing to announce. Styled to read as
            the quiet sentence it is. */}
        <h1 className="text-lg font-normal text-slate-600">{t.cart.empty}</h1>
        <Link to="/shop" className="btn btn-primary mt-4 inline-flex">
          {t.shop.backToShop}
        </Link>
      </div>
    )
  }

  // Turn a token from create_order into something a shopper can act on. An
  // 'unavailable_<slug>' names the product, because "an item is unavailable"
  // is useless when there are eight things in the bag.
  function messageFor(token) {
    // "Or pay online with KNET" is said only while the shop takes KNET.
    if (!methods?.includes('knet') && t.checkout.err[`${token}_cash`]) return t.checkout.err[`${token}_cash`]
    if (token.startsWith('unavailable_')) {
      const item = items.find((i) => i.slug === token.slice('unavailable_'.length))
      return `${t.checkout.err.unavailable}${item ? ` — ${item.name[lang]}` : ''}`
    }
    // size_required_<slug>. The grid no longer produces these, but a bag saved
    // in localStorage BEFORE that fix still can, and so can any future path
    // that forgets. Without this it fell through to the generic failure, on a
    // page with no size picker to fix it with — a dead end at the last step of
    // buying, naming neither the item nor the reason.
    if (token.startsWith('size_required_')) {
      const item = items.find((i) => i.slug === token.slice('size_required_'.length))
      return `${t.checkout.err.sizeRequired}${item ? ` — ${item.name[lang]}` : ''}`
    }
    // out_of_stock_<slug>_<size>_<left>: which piece, which size, and how many are left.
    if (token.startsWith('out_of_stock_')) {
      const rest = token.slice('out_of_stock_'.length)
      const item = items.find((i) => rest.startsWith(`${i.slug}_`))
      if (!item) return t.checkout.err.soldOut
      const [, size, left] = rest.slice(item.slug.length).match(/^_(.*)_(\d+)$/) ?? []
      const name = `${item.name[lang]}${size && size !== 'ONE' ? ` (${size})` : ''}`
      return Number(left) > 0
        ? t.checkout.err.stockLeft.replace('{item}', name).replace('{n}', Number(left).toLocaleString(lang === 'ar' ? 'ar-EG' : 'en'))
        : `${t.checkout.err.soldOut} — ${name}`
    }
    if (token.startsWith('too_long_')) return t.checkout.err.tooLong
    return t.checkout.err[token] ?? t.checkout.err.failed
  }
  // Why the server would not price the bag, when it gave a reason a shopper can act on (an item that is gone, a size
  // that is missing, too many tries); otherwise `fallback`, which says only that the total could not be worked out.
  const reasonFor = (token, fallback) =>
    (token && token !== 'failed' && (token.startsWith('unavailable_') || token.startsWith('size_required_') || t.checkout.err[token])
      ? messageFor(token)
      : fallback)

  async function submit(ev) {
    ev.preventDefault()
    setSubmitted(true)
    setFormError('')
    const e = validate(form)
    setErrors(e)
    if (accountEmailBad) {
      setFormError(messageFor('invalid_account_email'))
      return
    }
    if (Object.keys(e).length) {
      // Quick checkout cannot show a field-level error — it has no fields. Open
      // the form so the shopper can see what is wrong, rather than leaving them
      // pressing a button that reports a problem they cannot reach.
      setQuick(false)
      setFormError(t.checkout.fixErrors)
      requestAnimationFrame(() => document.getElementById(`f-${Object.keys(e)[0]}`)?.focus())
      return
    }

    saveDelivery(form, remember)

    setBusy(true)
    // THE TOTAL THE SHOPPER CONFIRMS (PROMOTIONS 1223). Pressing the button asks the server once more what this order
    // comes to: the same question the summary asked (the bag, the code, the governorate). Then one of three things:
    //   - NO ANSWER: nothing is ordered. An order placed without a total is an order at a price nobody was shown, and
    //     that used to be possible whenever the summary's own question had failed.
    //   - AN ANSWER THAT IS NOT THE TOTAL ON THE SCREEN (the price moved; or no total was on the screen yet, because
    //     its answer was still on its way or had failed): nothing is ordered. The new total is drawn, the page says so,
    //     and the shopper presses again once they have read it.
    //   - THE TOTAL ON THE SCREEN: the order is sent WITH that figure (expected_total_fils), and the server refuses
    //     (quote_changed) rather than charge any other.
    // So the figure the order route is told is always the figure the shopper was looking at when they pressed.
    let fresh
    try {
      fresh = await phpDiscountCheck({ items: bagLines(items), code: coupon, governorate: govId || null })
      if (!soundQuote(fresh)) throw Object.assign(new Error('failed'), { token: 'failed' })
    } catch (error) {
      const token = error?.token ?? 'failed'
      if (coupon && /^discount_/.test(token)) {
        // The code stopped qualifying between the summary and the button. It is taken off, the box says why, and the
        // bag is priced again without it.
        const why = t.checkout.err[token] ?? t.checkout.err.failed
        setCoupon('')
        setCodeState({ busy: false, error: why })
        setFormError(why)
      } else {
        setAnswer({ ask, quote: null, token })
        setFormError(reasonFor(token, lost.current ? t.checkout.quoteFailed : t.checkout.err.total_unknown))
      }
      showProblem()
      setBusy(false)
      return
    }
    if (!quote || totalFils(fresh) !== totalFils(quote)) {
      setAnswer({ ask, quote: fresh })
      setFormError(quote ? messageFor('quote_changed') : t.checkout.err.total_shown)
      showProblem()
      setBusy(false)
      return
    }
    try {
      await startCheckout({ items, lang, paymentMethod: method,
        discountCode: coupon, expectedTotalFils: totalFils(fresh),
        createAccount: account.on, accountEmail: account.email.trim(),
        customer: { ...form, phone: normalisePhone(form.phone) } })
      // On success the browser is already navigating to the bank.
    } catch (error) {
      const token = error?.token ?? 'failed'
      if (token === 'failed') lost.current = true
      setFormError(messageFor(token))
      showProblem()
      // The server found another total while placing the order: the summary asks again, so the figure it names is on
      // the page before the shopper presses a second time.
      if (token === 'quote_changed') askAgain()
      // A token that names a field sends the shopper straight back to it.
      const field = token.replace(/^(missing|too_long|invalid)_/, '')
      if (field in BLANK) {
        setQuick(false)
        setErrors((prev) => ({ ...prev, [field]: token }))
        requestAnimationFrame(() => document.getElementById(`f-${field}`)?.focus())
      }
      setBusy(false)
    }
  }

  const err = (k) => (errors[k] ? messageFor(errors[k]) : null)

  // What both layouts draw under the bag's lines (components/OrderSums.jsx). When the server could not price the bag,
  // the sentence says why if the server said why (an item that is gone, a size that is missing), and otherwise that the
  // total could not be worked out.
  const sums = {
    quote, waiting, held, total, saved, free,
    problem: !quote && !waiting ? reasonFor(current?.token, t.checkout.quoteFailed) : '',
    onRetry: askAgain,
  }

  // The collapsed path. Same form object, same validate(), same submit() — it
  // is the full checkout with nothing left to fill in, not a second one.
  if (quick) {
    return (
      <section className="mx-auto max-w-6xl px-4 py-10 md:py-14">
        <CheckoutSteps current="details" paying={busy} />
        <h1 className="mt-5 mb-2 text-3xl font-extrabold text-slate-900">{t.quick.title}</h1>
        <p className="mb-6 text-sm text-slate-600">{t.quick.sub}</p>
        <QuickCheckout
          form={form}
          methods={methods}
          accountOption={accountOption}
          items={items}
          sums={sums}
          method={method}
          onMethod={setMethod}
          onEdit={() => setQuick(false)}
          onSubmit={submit}
          busy={busy}
          error={formError}
        />
      </section>
    )
  }

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 md:py-14">
      <CheckoutSteps current="details" paying={busy} />

      <h1 className="mt-5 mb-2 text-3xl font-extrabold text-slate-900">{t.cart.checkout}</h1>
      <p className="mb-5 text-sm text-slate-600">{t.checkout.deliveryHint}</p>

      {/* Guest checkout, said out loud. There is no customer account anywhere on
          this site and never has been — but a shopper cannot know that, and
          "will I have to register?" is answered by abandoning the cart. It also
          states the consequence honestly: no email is collected, so the order
          number is the only handle they get. */}
      <div className="guest-note mb-8 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
        {/* Stacked on a phone. As one flex row the short heading held its
            intrinsic width and squeezed the sentence into a five-word-per-line
            column — see it once and the reason for the breakpoint is obvious. */}
        <p className="guest-note__title text-sm font-bold text-emerald-900">{t.guest.title}</p>
        <p className="guest-note__body mt-1 text-sm leading-snug text-emerald-800">
          {t.guest.body}{' '}
          <Link to="/track" className="inline-flex min-h-11 items-center whitespace-nowrap font-semibold text-emerald-900 underline underline-offset-2">
            {t.guest.track}
          </Link>
        </p>
      </div>

      {/* min-w-0 ON BOTH COLUMNS, and it is not decoration.
          A grid item defaults to `min-width: auto`, which means it refuses to
          shrink below its own min-content — and an auto-sized column then
          takes that width whether or not the container has it. The order
          summary's coupon row (an input beside an Apply button) has a
          min-content of ~350px, so on a 360px phone the single mobile column
          resolved to 350px inside a 328px container and the CHECKOUT PAGE
          SCROLLED SIDEWAYS: 6px on a Galaxy S24, 22px on a folded Z Fold.
          Sideways drift on the page where people hand over money reads as a
          broken shop. Caught by npm run audit:mobile. */}
      <form onSubmit={submit} noValidate aria-busy={busy} className="grid gap-5 lg:grid-cols-[1fr_23rem]">
        <div className="min-w-0 space-y-6">
          {/* role="alert" is announced without taking focus, so focus can go
              where it is actually useful: the first field that needs fixing. */}
          {formError && (
            <p
              id="checkout-problem"
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700"
            >
              {formError}
            </p>
          )}

          <fieldset className="rounded-2xl border border-slate-100 bg-white p-4 md:p-5">
            <legend className="px-1 text-sm font-bold text-slate-800">{t.checkout.contact}</legend>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field id="name" label={t.checkout.name} error={err('name')} className="sm:col-span-2">
                <input
                  id="f-name" name="name" value={form.name} onChange={set('name')}
                  autoComplete="name" autoCapitalize="words" enterKeyHint="next"
                  placeholder={t.checkout.namePh} maxLength={80}
                  aria-invalid={!!errors.name} aria-describedby={errors.name ? 'e-name' : undefined}
                  className={input(errors.name)}
                />
              </Field>

              <Field
                id="phone" label={t.checkout.phone} hint={t.checkout.phoneHint}
                error={err('phone')} className="sm:col-span-2"
              >
                {/* The +965 prefix is fixed rather than typed. It is the only
                    country Sporta delivers to, and free-typed country codes are
                    the main source of numbers the driver cannot reach. */}
                {/* dir="ltr" on both halves: a phone number is an LTR run. In
                    Arabic the leading "+" is a bidi-neutral character, so it was
                    being reordered to the far side and rendering as "965+". */}
                <div className={`flex items-stretch overflow-hidden p-0 ${input(errors.phone)}`} dir="ltr">
                  <span className="grid place-items-center bg-slate-50 px-3 text-sm font-semibold tabular-nums text-slate-500">
                    +965
                  </span>
                  <input
                    id="f-phone" name="tel" value={form.phone} onChange={set('phone')}
                    type="tel" inputMode="numeric" pattern="[0-9]*"
                    autoComplete="tel-national" enterKeyHint="next"
                    maxLength={17} placeholder="99887766"
                    aria-invalid={!!errors.phone}
                    aria-describedby={errors.phone ? 'e-phone' : 'h-phone'}
                    dir="ltr"
                    className="w-full bg-transparent px-3 py-2.5 text-sm tabular-nums outline-none"
                  />
                </div>
              </Field>
            </div>
          </fieldset>

          <fieldset className="rounded-2xl border border-slate-100 bg-white p-4 md:p-5">
            <legend className="px-1 text-sm font-bold text-slate-800">{t.checkout.address}</legend>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field id="governorate" label={t.checkout.governorate} error={err('governorate')}>
                <select
                  id="f-governorate" name="address-level1" autoComplete="address-level1"
                  value={form.governorate} onChange={set('governorate')}
                  aria-invalid={!!errors.governorate}
                  aria-describedby={errors.governorate ? 'e-governorate' : undefined}
                  className={input(errors.governorate)}
                >
                  <option value="">{t.checkout.governoratePick}</option>
                  {GOVERNORATES.map((g) => (
                    <option key={g.id} value={g.id}>{g.name[lang]}</option>
                  ))}
                </select>
              </Field>

              {/* A scrolling dropdown you can also type into — see AreaSelect.
                  Still not a closed <select>: the list covers the areas we
                  deliver to, but a new suburb must never be the reason someone
                  cannot place an order. */}
              <Field id="area" label={t.checkout.area} error={err('area')}>
                <AreaSelect
                  value={form.area}
                  governorateId={form.governorate}
                  invalid={!!errors.area}
                  describedBy={errors.area ? 'e-area' : undefined}
                  placeholder={t.checkout.areaPh}
                  onPick={(v) => set('area')({ target: { value: v } })}
                />
              </Field>

              {/* ONE FIELD PER ROW ON A PHONE, and it is not negotiable:
                  scripts/checkout-mobile-test.mjs measures it at 390pt and
                  fails the build otherwise. These three shared a row once, at
                  97px each — too narrow to show the word "Street", let alone a
                  value, and three adjacent mis-tappable targets. Compactness on
                  a phone comes out of padding and gaps, never out of the width
                  of the box someone has to type an address into. From sm up
                  there is genuine room, so they share a row there. */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:col-span-2">
                <Field id="block" label={t.checkout.block} error={err('block')}>
                  <input
                    id="f-block" name="address-line2" value={form.block} onChange={set('block')}
                    inputMode="numeric" pattern="[0-9]*" autoComplete="address-line2"
                    enterKeyHint="next" maxLength={12} aria-invalid={!!errors.block}
                    aria-describedby={errors.block ? 'e-block' : undefined}
                    className={input(errors.block)}
                  />
                </Field>
                <Field id="street" label={t.checkout.street} error={err('street')}>
                  <input
                    id="f-street" name="address-line1" value={form.street} onChange={set('street')}
                    maxLength={40} autoComplete="address-line1" enterKeyHint="next"
                    autoCorrect="off" spellCheck={false} aria-invalid={!!errors.street}
                    aria-describedby={errors.street ? 'e-street' : undefined}
                    className={input(errors.street)}
                  />
                </Field>
                <Field id="building" label={t.checkout.building} error={err('building')}>
                  <input
                    id="f-building" name="address-line3" value={form.building} onChange={set('building')}
                    maxLength={24} autoComplete="address-line3" enterKeyHint="next"
                    autoCorrect="off" spellCheck={false} aria-invalid={!!errors.building}
                    aria-describedby={errors.building ? 'e-building' : undefined}
                    className={input(errors.building)}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:col-span-2">
                <Field id="floor" label={t.checkout.floor} optional={t.checkout.optional}>
                  <input id="f-floor" name="floor" value={form.floor} onChange={set('floor')}
                    maxLength={16} inputMode="numeric" pattern="[0-9]*" enterKeyHint="next"
                    autoComplete="off" className={input()} />
                </Field>
                <Field id="flat" label={t.checkout.flat} optional={t.checkout.optional}>
                  <input id="f-flat" name="flat" value={form.flat} onChange={set('flat')}
                    maxLength={16} inputMode="numeric" pattern="[0-9]*" enterKeyHint="next"
                    autoComplete="off" className={input()} />
                </Field>
              </div>

              <Field id="note" label={t.checkout.note} optional={t.checkout.optional} className="sm:col-span-2">
                <textarea
                  id="f-note" name="note" value={form.note} onChange={set('note')}
                  rows={2} maxLength={280} autoComplete="off" enterKeyHint="done"
                  placeholder={t.checkout.notePh} className={`${input()} resize-y`}
                />
              </Field>
              <LocationNote value={form.note} update={(fn) => setForm((f) => ({ ...f, note: fn(f.note) }))} />
            </div>

            {/* tap-row: a checkbox cannot grow to 44px without looking wrong,
                so the label around it carries the touch target instead. */}
            <label className="tap-row mt-4 flex cursor-pointer gap-2.5 text-sm text-slate-600">
              <input
                type="checkbox" checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
                className="h-5 w-5 shrink-0 accent-brand"
              />
              {t.checkout.remember}
            </label>
          </fieldset>
        </div>

        <aside className="min-w-0 lg:sticky lg:top-[calc(var(--tb-stuck)+1rem)] lg:self-start">
          <div className="rounded-2xl border border-slate-100 bg-white p-4 md:p-5">
            <h2 className="flex items-baseline justify-between font-bold text-slate-800">
              {t.checkout.summary}
              <span className="text-sm font-medium text-slate-600">
                {t.checkout.itemsCount(items.reduce((n, i) => n + i.qty, 0))}
              </span>
            </h2>
            <ul className="mt-3 divide-y divide-slate-100">
              {summary.map((i) => (
                // key is the LINE key, not the slug. Two sizes of one product
                // are two lines with the same slug, so keying on the slug gave
                // React duplicate keys and could show one line's quantity
                // against the other's name.
                <li key={i.key} className="flex justify-between gap-3 py-3 text-sm">
                  <span className="text-slate-600">
                    {i.name[lang]}
                    {optionLine(i, lang) && (
                      <span className="font-semibold text-slate-700"> ({optionLine(i, lang)})</span>
                    )}
                    {i.sku && <span className="font-mono text-xs text-slate-500"> {i.sku}</span>}{' '}
                    × {i.qty}
                  </span>
                  <span className="whitespace-nowrap font-semibold text-slate-800">
                    {formatKWD(i.line, lang)}
                  </span>
                </li>
              ))}
            </ul>
            <Coupon
              items={items} govId={govId} code={code} setCode={setCode}
              coupon={coupon} setCoupon={setCoupon}
              state={codeState} setState={setCodeState}
            />

            {/* THE SUMS, all from the server's answer for what is on the screen: the subtotal, each discount, delivery,
                what is saved, how far the goods are from free delivery, and the total (components/OrderSums.jsx, shared
                with the quick checkout so the two cannot say different things). */}
            <CheckoutSums {...sums} />

            {/* Payment method. A radio group rather than a dropdown: both
                options need their consequence visible without a tap, because
                the difference — pay now on the bank's page, or pay the driver —
                is the whole decision. */}
            {accountOption}

            <PaymentMethods
              methods={methods}
              value={method}
              onChange={setMethod}
              className="mt-5 border-t border-slate-200 pt-4"
              legendClassName="mb-2 text-sm font-bold text-slate-800"
            />

            {/* On a phone the summary sits below a long form, so the real Pay
                button is the sticky bar below; showing both would be two live
                submit buttons a thumb-scroll apart. */}
            <button type="submit" disabled={busy} className="btn btn-primary mt-5 hidden w-full lg:inline-flex">
              {busy ? t.checkout.redirecting : method === 'cod' ? t.checkout.placeOrder : t.checkout.payNow}
            </button>
            <p className="mt-3 hidden text-center text-sm text-slate-600 lg:block">
              {method === 'cod' ? t.checkout.codNote : t.checkout.securedBy}
            </p>
          </div>
        </aside>

        {/* Sticky pay bar — phones only.
            THE TOTAL IS NEVER CUT. It used to give way to the button (`truncate`), and the button's words do not wrap: on
            a 320px phone the bar read "KWD 51.0…", and with cash on delivery, the longest label, on a 390px one too. The
            figure a shopper is about to pay is the one thing on this bar that may not be shortened, so the total keeps
            its width and the button's label takes two lines when it has to (.pay-bar__go). */}
        <div className="action-bar safe-bottom flex items-center justify-between gap-3 px-4 pt-3 lg:hidden" data-pay-bar>
          <div className="flex-none">
            <p className="text-sm font-semibold uppercase tracking-wide text-slate-600">{quote || waiting ? t.cart.total : t.cart.subtotal}</p>
            <p className="text-accent amount text-lg font-extrabold tabular-nums" data-pay-bar-total>
              {quote ? formatKWD(quote.total, lang) : waiting ? <Wait w="5.5rem" /> : formatKWD(total, lang)}
            </p>
          </div>
          <button type="submit" disabled={busy} className="btn btn-primary pay-bar__go min-w-0 flex-1">
            {busy ? t.checkout.redirecting : method === 'cod' ? t.checkout.placeOrder : t.checkout.payNow}
          </button>
        </div>
        <div className="h-[calc(5.25rem+var(--sa-bottom))] lg:hidden" aria-hidden />
      </form>
    </section>
  )
}

// The text box every checkout field uses. Three things a shopper needs from it, each measured on white:
//   - the BORDER is the box's edge: slate-500 is 4.8:1 (WCAG 1.4.11 wants 3:1 for a control's edge); the old
//     slate-200 was about 1.2:1, so the boxes nearly disappeared on a bright screen;
//   - the FOCUS ring is the one thing that says "you are typing here": a 4px halo at 30% brand, not the old 2px at 15%;
//   - an ERROR is a rose-500 edge (3.7:1, above the 3:1 the standard asks for a control's edge) with a halo; the old
//     rose-300 was 1.9:1 and read like a hover state.
// The placeholder is slate-500 (4.8:1) instead of the default slate-400 (2.6:1). Disabled fields look disabled.
// Font size and the 44px target on touch screens are set globally in index.css, so they are not repeated here.
const input = (bad) =>
  `w-full rounded-xl border bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-500 hover:border-slate-600 focus:ring-4 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500 ${
    bad
      ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-200'
      : 'border-slate-500 focus:border-brand-dark focus:ring-brand-dark/30'
  }`

// OPTIONAL delivery location.
//
// A tap-to-share control under the delivery note. Nothing is requested until the customer taps and nothing is
// required to order. The position travels as ONE map link at the END of the note the order already carries
// (orders.customer_note, 280 characters, printed in the warehouse email and shown in the admin):
//
//   "<their words> Location: https://www.google.com/maps?q=29.375900,47.977400"
//
// This is the same contract as public/sporta-gov-autopick.js, which does the same thing on the compiled live
// storefront (scripts/checkout-location-test.mjs holds the add-on to it):
//  - joined with ONE SPACE, never a newline: the server deletes control characters, so a newline would glue
//    "text" and "Location:" together;
//  - the state is READ from the note, so a line that is in the note is shown and can be removed, deleting the line
//    by hand returns the control to idle, and sharing again REPLACES (never two lines);
//  - the line is NEVER saved with "Remember these details" (saveDelivery / loadDelivery in lib/delivery.js strip it);
//  - if the line does not fit the note's limit nothing is written and the customer's words are never cut;
//  - the coordinates are kept nowhere but the note line, and nothing is sent anywhere by this component.
const LOCATION_LIMIT = 280
const LOCATION_WEAK_M = 500

// The browser refuses the call on every tap while the site's Permissions-Policy says geolocation=(); the control
// stays hidden then. Where the API cannot tell (Safari, Firefox) it is shown and errors are handled.
function locationBlocked() {
  const p = typeof document !== 'undefined' && (document.permissionsPolicy || document.featurePolicy)
  try { return !!(p && typeof p.allowsFeature === 'function' && p.allowsFeature('geolocation') === false) } catch { return false }
}

function LocationNote({ value, update }) {
  const { t } = useLang()
  const c = t.checkout
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  const [fix, setFix] = useState(null)
  const latest = useRef(value)
  const alive = useRef(true)
  const ticket = useRef(0)
  latest.current = value
  // Set to true INSIDE the effect: React StrictMode (dev) runs mount, cleanup, mount, and the cleanup of the first
  // pass leaves the ref false for the second unless the effect body puts it back.
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false; ticket.current += 1 }
  }, [])

  if (locationBlocked()) return null

  const cur = new RegExp(LOCATION_LINE_SRC).exec(value)
  const known = cur && fix && fix.lat === cur[2] && fix.lng === cur[3] && fix.acc !== null ? fix : null
  const weak = !!(known && known.acc > LOCATION_WEAK_M)

  function finish(mine, kind) {
    if (!alive.current || mine !== ticket.current) return
    setBusy(false)
    setMsg(kind)
  }
  function share(fresh) {
    if (busy) return
    const mine = ++ticket.current
    setBusy(true)
    setMsg(null)
    const geo = typeof navigator !== 'undefined' ? navigator.geolocation : null
    if (!geo || typeof geo.getCurrentPosition !== 'function') { finish(mine, 'locFail'); return }
    try {
      geo.getCurrentPosition(
        (pos) => {
          if (!alive.current || mine !== ticket.current) return
          const co = pos && pos.coords
          const lat = co && Number(co.latitude)
          const lng = co && Number(co.longitude)
          if (!co || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) { finish(mine, 'locFail'); return }
          const la = lat.toFixed(6)
          const ln = lng.toFixed(6)
          const line = c.locLabel + LOCATION_MAPS + la + ',' + ln
          const base = stripLocation(latest.current)
          if (base.length + (base.length ? 1 : 0) + line.length > LOCATION_LIMIT) { finish(mine, 'locTooLong'); return }
          const acc = Number(co.accuracy)
          setFix({ lat: la, lng: ln, acc: Number.isFinite(acc) ? Math.max(1, Math.round(acc)) : null })
          setBusy(false)
          setMsg(null)
          update((prev) => {
            const b = stripLocation(prev)
            return b + (b.length ? ' ' : '') + line
          })
        },
        (err) => finish(mine, err && err.code === 1 ? 'locDenied' : 'locFail'),
        { enableHighAccuracy: true, timeout: 12000, maximumAge: fresh === true ? 0 : 60000 },
      )
    } catch {
      finish(mine, 'locFail')
    }
  }
  function remove() {
    setMsg('locRemoved')
    update((prev) => stripLocation(prev))
  }

  let status = ''
  if (busy) status = c.locLocating
  else if (msg && (msg !== 'locRemoved' || !cur)) status = c[msg]
  else if (cur) status = known ? (weak ? c.locDoneWeak : c.locDone).replace('{n}', String(known.acc)) : c.locDoneOld

  const btn =
    'inline-flex min-h-[44px] max-w-full items-center justify-center rounded-xl border border-slate-400 bg-white px-4 ' +
    'text-center text-sm font-bold leading-snug text-slate-900 outline-none transition ' +
    'focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-brand-dark disabled:opacity-70'
  return (
    <div role="group" aria-label={c.locRegion} className="flex flex-wrap items-center gap-x-3 gap-y-2 sm:col-span-2">
      <button
        type="button" className={btn} disabled={busy} aria-busy={busy || undefined}
        aria-describedby="loc-hint" aria-label={cur && !busy ? c.locRemoveLabel : undefined}
        onClick={cur && !busy ? remove : share}
      >
        {busy ? c.locLocating : cur ? c.locRemove : c.locShare}
      </button>
      {cur && !busy && (
        <a
          href={LOCATION_MAPS + cur[2] + ',' + cur[3]} target="_blank" rel="noopener noreferrer"
          className="inline-flex min-h-[44px] items-center px-2 text-sm font-bold text-slate-900 underline underline-offset-4"
        >
          {c.locOpen}
        </a>
      )}
      {cur && !busy && weak && <button type="button" className={btn} onClick={() => share(true)}>{c.locRetry}</button>}
      <p role="status" aria-live="polite" className={status ? 'min-w-0 flex-1 basis-48 text-sm leading-relaxed text-slate-900' : 'sr-only'}>
        {status}
      </p>
      <p id="loc-hint" className="basis-full text-sm leading-relaxed text-slate-600">{c.locHint}</p>
    </div>
  )
}

function Field({ id, label, hint, error, optional, className = '', children }) {
  return (
    <div className={className}>
      <label htmlFor={`f-${id}`} className="mb-1.5 block text-sm font-bold text-slate-600">
        {label}
        {optional && <span className="ms-1.5 font-medium text-slate-600">({optional})</span>}
      </label>
      {children}
      {hint && !error && <p id={`h-${id}`} className="mt-1 text-sm text-slate-600">{hint}</p>}
      {error && (
        <p id={`e-${id}`} role="alert" className="mt-1 text-sm font-semibold text-rose-600">
          {error}
        </p>
      )}
    </div>
  )
}

// The coupon field.
//
// It asks the SERVER whether the code is good for this exact bag, and never works out a discount here. That is the same
// rule that stops the browser naming a price: create_order recomputes the code from the same rows when the order is
// placed, so the figure shown and the figure charged are produced by one implementation and cannot drift.
//
// WHAT THE ANSWER IS USED FOR (PROMOTIONS 1223): yes or no, and why not. The code's NAME is switched on (`setCoupon`);
// the figures in the summary are the page's own question, asked again with the code in it (see the quote in Checkout).
// The answer to this question used to be drawn as the summary: when the bag changed in another tab while it was on its
// way, the old bag's discount and total stood on the page as this bag's, until the shopper pressed Pay.
//
// An unusable code says WHY. "Invalid code" for a code that is real but has expired, or needs a bigger basket, sends the
// customer to look for a typo that is not there, and a customer who believes they were given a discount and was not is
// a complaint, not a lost sale.
function Coupon({ items, govId, code, setCode, coupon, setCoupon, state, setState }) {
  const { t } = useLang()
  const asking = useRef(false)
  // Where the focus goes when the box turns into the "applied" row and back. Both changes take the pressed control off
  // the page, and focus that is dropped falls to the top of the document: the next Tab was the skip link.
  const boxRef = useRef(null)
  const onRef = useRef(null)
  const moved = useRef('')
  useEffect(() => {
    if (moved.current === 'on' && coupon) onRef.current?.focus({ preventScroll: true })
    if (moved.current === 'off' && !coupon) boxRef.current?.focus({ preventScroll: true })
    moved.current = ''
  }, [coupon])

  async function apply(e) {
    e.preventDefault()
    const entered = code.trim().toUpperCase()
    // ONE QUESTION AT A TIME. The button says so (aria-disabled), but Enter in the box is a second way in, and three
    // quick presses were three questions racing each other for the summary.
    if (!entered || asking.current) return
    asking.current = true
    setState({ busy: true, error: '' })
    try {
      await phpDiscountCheck({ items: bagLines(items), code: entered, governorate: govId || null })
      moved.current = 'on'
      setCoupon(entered)
      setState({ busy: false, error: '' })
    } catch (err) {
      setState({ busy: false, error: t.checkout.err[err.token] ?? t.checkout.err.failed })
    } finally {
      asking.current = false
    }
  }

  // THE CODE IS ON. One row in the shop's own colours: a tick, the code, "applied", and a Remove the size of a finger.
  // (It was a mint-green box, the only light surface on a dark page, with a "Remove" 20px tall and, in Arabic, 22px wide.)
  if (coupon) {
    return (
      <div ref={onRef} tabIndex={-1} className="coupon-on mt-4 flex items-center justify-between gap-2 rounded-xl ps-3.5" data-coupon="applied">
        <p role="status" className="flex min-w-0 items-center gap-2 py-2 text-sm font-semibold text-slate-800">
          <IconCheck size={16} className="shrink-0 text-accent" />
          <span className="min-w-0 break-words"><code className="font-mono">{coupon}</code> {t.checkout.couponApplied}</span>
        </p>
        <button
          type="button"
          onClick={() => { moved.current = 'off'; setCoupon(''); setCode(''); setState({ busy: false, error: '' }) }}
          className="flex min-h-11 flex-none items-center px-3.5 text-sm font-semibold text-slate-800 underline underline-offset-2 hover:text-brand-bright"
        >
          {t.checkout.couponRemove}
        </button>
      </div>
    )
  }

  const idle = state.busy || !code.trim()
  return (
    <div ref={boxRef} tabIndex={-1} className="coupon-box mt-4" data-coupon="box">
      {/* Not a <form>: this sits inside the checkout form, and a nested form is
          invalid HTML that browsers resolve by submitting the OUTER one — so
          pressing Enter on a coupon would have placed the order. */}
      {/* A label a shopper can see: the placeholder was the only one, and it goes with the first letter typed. */}
      <label htmlFor="f-coupon" className="mb-1.5 block text-sm font-semibold text-slate-800">{t.checkout.coupon}</label>
      <div className="flex gap-2">
        {/* The same box as every other field on this page (input()): its edge is 4.8:1 where this one was 1.01:1, a box
            with no visible outline. */}
        <input
          id="f-coupon"
          value={code}
          onChange={(e) => { setCode(e.target.value.toUpperCase()); if (state.error) setState({ busy: false, error: '' }) }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); apply(e) } }}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck="false"
          dir="ltr"
          maxLength={80}
          aria-invalid={!!state.error}
          aria-describedby={state.error ? 'e-coupon' : undefined}
          className={`${input(!!state.error)} min-w-0 flex-1 font-mono uppercase`}
        />
        {/* aria-disabled, never disabled: a button that is switched off while it holds the focus drops the focus to the
            top of the page, and that is exactly when this one was switched off (the moment it was pressed). */}
        <button
          type="button" onClick={apply} aria-disabled={idle} aria-busy={state.busy}
          className="coupon-apply flex min-h-11 flex-none items-center rounded-xl border border-slate-500 px-4 text-sm font-bold text-slate-800 hover:border-brand-bright hover:text-brand-bright"
        >
          {state.busy ? t.checkout.couponApplying : t.checkout.applyCoupon}
        </button>
      </div>
      {/* Why a code was refused, in the shop's accent: the logo orange is 6.4:1 on this card, where the dark step used
          here before was 3.1:1. */}
      {state.error && (
        <p id="e-coupon" role="alert" className="text-accent mt-2 text-sm font-semibold">{state.error}</p>
      )}
    </div>
  )
}
