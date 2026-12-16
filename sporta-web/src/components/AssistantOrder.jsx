import { useEffect, useMemo, useRef, useState } from 'react'
import { useLang } from '../i18n/LanguageContext'
import { phpCheckoutConfig, phpDiscountCheck } from '../lib/backend'
import { startCheckout } from '../lib/checkout'
import { BLANK, loadDelivery, validateDelivery } from '../lib/delivery'
import { GOVERNORATES, normalisePhone } from '../lib/kuwait'
import { formatKWD } from '../lib/format'
import { photoFit } from '../lib/productImage'

// SPORTA AI ORDERS (owner, 2026-12-17: "make to create orders for customers").
//
// The assistant places an order through the SAME path the checkout uses: the same server quote (api.php?r=discount, with the
// governorate, so the delivery fee is the order's own), the same order route (api.php?r=order, which prices every line from the
// products table and refuses a total that moved), and the same startCheckout() that sends a cash order to its result page and a
// KNET order to the bank. What this file adds is only the conversation around it.
//
// THE RULES THIS FILE KEEPS:
//   - nothing is ordered from a typed sentence: an order needs the Place order button, and that button shows the total the shop
//     worked out;
//   - the browser names slugs, sizes and quantities, never a price. The total shown is the server's quote, and the order is sent
//     with that total as expected_total_fils, so a price or a size that changed between the quote and the order is refused
//     (quote_changed) instead of charged;
//   - the delivery details are the checkout's own (lib/delivery.js validateDelivery), with the server's own length limits as
//     the field limits, and the server checks them again; a refusal names the field it is about and the focus goes there.

const MAX_QTY = 10
const REQUEST_MS = 15000
const ORDER_MS = 30000

// The server's own limits for each delivery field (api.php, store_text and store_checkout_optional). The browser stops at these, so
// a value the server would refuse is never sent.
const LIMITS = { name: 80, area: 60, block: 12, street: 40, building: 24, floor: 16, flat: 16, note: 280 }
// The id of each field a refusal can name, so the focus can go to it.
const FIELD_ID = {
  name: 'ao-name', phone: 'ao-phone', governorate: 'ao-gov', area: 'ao-area', block: 'ao-block',
  street: 'ao-street', building: 'ao-building', floor: 'ao-floor', flat: 'ao-flat', note: 'ao-note',
}

// The lines of an order: { slug, name_en, name_ar, image, size, qty }. Only what the server needs to find the piece, plus what the
// sheet draws in the shopper's language.
export function cleanLines(lines) {
  return (Array.isArray(lines) ? lines : [])
    .filter((l) => l && typeof l.slug === 'string' && l.slug)
    .map((l) => ({
      slug: String(l.slug),
      name_en: String(l.name_en ?? l.name ?? l.slug),
      name_ar: String(l.name_ar ?? l.name ?? l.name_en ?? l.slug),
      image: typeof l.image === 'string' ? l.image : null,
      size: l.size ? String(l.size) : null,
      qty: Math.max(1, Math.min(MAX_QTY, Number(l.qty) || 1)),
    }))
}

// The items as the order route takes them: slugs, sizes and quantities. No prices.
const toItems = (lines) => lines.map((l) => ({ slug: l.slug, qty: l.qty, ...(l.size ? { size: l.size } : {}) }))

// A request that does not answer in time is an error, never a spinner that runs for ever.
const within = (promise, ms = REQUEST_MS) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error('timeout'), { token: 'timeout' })), ms)),
])

// The sheet. It replaces the conversation while it is open; `onBack` returns to the chat, the lines stay.
export default function OrderSheet({ lines, setQty, remove, onBack, onPlaced }) {
  const { t, lang } = useLang()
  const T = t.assistant.order
  const ar = lang === 'ar'
  const headingRef = useRef(null)
  const placingRef = useRef(false)               // a second tap while the order is sent does nothing at all
  const items = useMemo(() => toItems(lines), [lines])
  const itemsKey = JSON.stringify(items)
  const nameOf = (l) => (ar ? (l.name_ar || l.name_en) : (l.name_en || l.name_ar))

  const [form, setForm] = useState(() => ({ ...BLANK, ...loadDelivery() }))
  const [touched, setTouched] = useState({})
  const [serverField, setServerField] = useState({})   // field => message, from a refusal that names the field
  const [config, setConfig] = useState(null)
  const [configErr, setConfigErr] = useState(false)
  const [pay, setPay] = useState('cod')
  const [quote, setQuote] = useState(null)
  const [quoteErr, setQuoteErr] = useState(false)
  const [quoting, setQuoting] = useState(false)
  const [round, setRound] = useState(0)          // bumped to ask the shop again (a retry, or after "the total changed")
  const [placing, setPlacing] = useState(false)
  const [err, setErr] = useState('')

  // Focus lands on the sheet's heading when it opens, so a keyboard or screen-reader user is in the order, not at the top of the page.
  useEffect(() => { headingRef.current?.focus() }, [])

  // The payment methods the shop is taking right now (checkout_config). A failed read is said, with a retry, not papered over.
  const loadConfig = () => {
    setConfigErr(false)
    within(phpCheckoutConfig()).then((c) => setConfig(c)).catch(() => setConfigErr(true))
  }
  useEffect(() => { loadConfig() }, [])
  useEffect(() => {
    if (!config?.methods) return
    if (!config.methods.includes(pay)) setPay(config.methods.includes('cod') ? 'cod' : config.methods[0] ?? 'cod')
  }, [config, pay])

  // The shop's own total for these lines, with this governorate's delivery fee once one is chosen.
  useEffect(() => {
    if (!items.length) { setQuote(null); setQuoteErr(false); return undefined }
    let live = true
    setQuoting(true)
    setQuoteErr(false)
    within(phpDiscountCheck({ items, code: '', ...(form.governorate ? { governorate: form.governorate } : {}) }))
      .then((q) => { if (live) setQuote(q) })
      .catch(() => { if (live) { setQuote(null); setQuoteErr(true) } })
      .finally(() => { if (live) setQuoting(false) })
    return () => { live = false }
    // itemsKey stands for `items`; the quote follows what is ordered and where it goes, not object identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsKey, form.governorate, round])

  const errors = validateDelivery(form)
  const fieldError = (k) => {
    if (serverField[k]) return serverField[k]
    return touched[k] && errors[k] ? (t.checkout.err[errors[k]] ?? '') : ''
  }
  const set = (k) => (e) => {
    const v = e.target.value
    setForm((f) => ({ ...f, [k]: v }))
    setServerField((s) => (s[k] ? { ...s, [k]: '' } : s))
  }
  const blur = (k) => () => setTouched((x) => ({ ...x, [k]: true }))

  const deliveryAvailable = quote ? quote.delivery_available !== false : true
  const total = quote?.total_fils
  const hasGov = !!form.governorate
  // The total the shopper confirms must be a whole number of fils: without it the order would be sent with no expected total and
  // the server's quote check would not run, so a missing total keeps the button off.
  const ready = items.length > 0 && !!quote && Number.isInteger(total) && !quoting && deliveryAvailable && !!config && !configErr
    && Object.keys(errors).length === 0 && !placing

  // What is missing, shown in the field, with the focus on the first one. The button runs this when the order is not ready yet.
  function explain() {
    setTouched(Object.fromEntries(Object.keys(BLANK).map((k) => [k, true])))
    if (!items.length) { setErr(T.empty); return }
    if (!deliveryAvailable) { setErr(T.notDelivering); return }
    if (Object.keys(errors).length) {
      setErr(T.needDetails)
      document.getElementById(FIELD_ID[Object.keys(errors)[0]])?.focus()
      return
    }
    setErr(T.noQuote)
  }

  async function place() {
    if (placingRef.current) return
    if (!ready) { explain(); return }
    placingRef.current = true
    setPlacing(true)
    setErr('')
    setServerField({})
    try {
      await within(startCheckout({
        items,
        lang,
        paymentMethod: pay,
        // The total the shopper just saw. The order route refuses it if the shop now works out a different one.
        expectedTotalFils: total,
        customer: { ...form, phone: normalisePhone(form.phone) },
      }), ORDER_MS)
      // A cash order is handed to its result page and a KNET order to the bank: the browser is already leaving. The saved draft goes
      // now, so coming back to this tab does not offer the same order twice. The lines stay on screen until the page changes.
      try { window.sessionStorage.removeItem('sporta.ai.order') } catch { /* private window */ }
      onPlaced?.()
    } catch (e) {
      placingRef.current = false
      setPlacing(false)
      const token = String(e?.token ?? 'failed')
      const named = token.match(/^(?:too_long|missing|invalid)_([a-z]+)$/)
      if (token === 'quote_changed') {
        // The total moved between the quote and the order. The sheet asks the shop again and shows the total it now works out.
        setErr('changed')
        setRound((r) => r + 1)
      } else if (named && FIELD_ID[named[1]]) {
        setServerField({ [named[1]]: t.checkout.err[token] ?? t.checkout.err.tooLong })
        setErr(T.needDetails)
        document.getElementById(FIELD_ID[named[1]])?.focus()
      } else if (token === 'previous_order_pending') {
        setErr(T.cooldown)
      } else if (token.startsWith('out_of_stock')) {
        setErr(T.soldOutNow)
      } else if (token.startsWith('unavailable_') || token.startsWith('size_required_')) {
        const slug = token.replace(/^(unavailable|size_required)_/, '')
        const line = lines.find((l) => l.slug === slug)
        const base = token.startsWith('unavailable_') ? T.unavailable : T.needSize
        setErr(`${base}${line ? ` — ${nameOf(line)}` : ''}`)
      } else if (t.checkout.err[token]) {
        setErr(t.checkout.err[token])
      } else if (token === 'timeout') {
        setErr(T.noQuote)
      } else {
        setErr(T.failed)
      }
    }
  }

  const money = (fils) => formatKWD((fils ?? 0) / 1000, lang)
  const count = lines.reduce((n, l) => n + l.qty, 0)

  return (
    <section aria-label={T.title} className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 px-4 pb-2.5 pt-3.5">
        <h3 ref={headingRef} tabIndex={-1} className="text-sm font-bold text-slate-800 focus:outline-none dark:text-slate-100">
          {T.title}{count ? ` · ${count}` : ''}
        </h3>
        <button type="button" onClick={onBack}
          className="min-h-[44px] rounded-lg px-3 text-sm font-semibold text-slate-600 underline underline-offset-4 hover:text-slate-900 dark:text-slate-300">
          {T.back}
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-5">
        {/* The lines: a photograph, the name and size in the shopper's language, a quantity, and a way out of the line. */}
        {lines.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-300">{T.empty}</p>
        ) : (
          <ul className="space-y-2">
            {lines.map((l) => {
              const what = `${nameOf(l)}${l.size ? ` ${l.size}` : ''}`
              return (
                <li key={`${l.slug}|${l.size ?? ''}`} className="flex items-center gap-3 rounded-xl border border-slate-200 p-2 dark:border-slate-700">
                  {l.image ? (
                    <img src={l.image} alt="" loading="lazy" decoding="async" width="56" height="56"
                      className={`h-14 w-14 shrink-0 rounded-lg bg-slate-100 ${photoFit(l.image)} dark:bg-slate-800`}
                      onError={(e) => { e.currentTarget.style.display = 'none' }} />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{nameOf(l)}</p>
                    {l.size && <p className="text-xs text-slate-600 dark:text-slate-300">{ar ? 'المقاس' : 'Size'} {l.size}</p>}
                    <div className="mt-1 flex items-center gap-1">
                      <button type="button" aria-label={`${T.qty}: ${what} −`} disabled={l.qty <= 1}
                        onClick={() => setQty(l, l.qty - 1)}
                        className="h-11 w-11 rounded-lg border border-slate-300 text-base font-bold disabled:opacity-40 dark:border-slate-600">−</button>
                      <span className="w-8 text-center text-sm font-bold tabular-nums" aria-live="polite">{l.qty}</span>
                      <button type="button" aria-label={`${T.qty}: ${what} +`} disabled={l.qty >= MAX_QTY}
                        onClick={() => setQty(l, l.qty + 1)}
                        className="h-11 w-11 rounded-lg border border-slate-300 text-base font-bold disabled:opacity-40 dark:border-slate-600">+</button>
                    </div>
                  </div>
                  <button type="button" onClick={() => remove(l)} aria-label={`${T.remove}: ${what}`}
                    className="min-h-[44px] shrink-0 px-2 text-sm font-semibold text-rose-700 underline underline-offset-4 dark:text-rose-300">
                    {T.remove}
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        {/* The total, as the shop works it out. Until a governorate is chosen the delivery fee is not known, so the sheet says
            so instead of showing a figure that reads as the price to pay. */}
        {lines.length > 0 && (
          <dl className="space-y-1 rounded-xl bg-slate-50 p-3 text-sm dark:bg-slate-800/60" aria-live="polite">
            {quote && (
              <>
                <div className="flex justify-between"><dt>{T.subtotal}</dt><dd className="tabular-nums">{money(quote.subtotal * 1000)}</dd></div>
                {quote.discount > 0 && (
                  <div className="flex justify-between"><dt>{T.discount}</dt><dd className="tabular-nums">−{money(quote.discount * 1000)}</dd></div>
                )}
                {hasGov ? (
                  <>
                    <div className="flex justify-between">
                      <dt>{T.delivery}</dt>
                      <dd className="tabular-nums">{quote.delivery_free || !quote.delivery ? T.deliveryFree : money(quote.delivery * 1000)}</dd>
                    </div>
                    <div className="flex justify-between border-t border-slate-200 pt-1 text-base font-bold dark:border-slate-700">
                      <dt>{T.total}</dt><dd className="tabular-nums">{money(quote.total_fils)}</dd>
                    </div>
                  </>
                ) : (
                  <p className="pt-1 text-xs text-slate-600 dark:text-slate-300">{T.itemsNote}</p>
                )}
              </>
            )}
            {quoting && !quote && <p className="text-slate-600 dark:text-slate-300">{T.working}</p>}
            {quoteErr && !quoting && (
              <div className="flex flex-wrap items-center gap-2">
                <p role="alert" className="text-rose-700 dark:text-rose-300">{T.noQuote}</p>
                <button type="button" onClick={() => setRound((r) => r + 1)}
                  className="min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm font-semibold dark:border-slate-600">{T.retry}</button>
              </div>
            )}
          </dl>
        )}

        {/* Where it goes and how it is paid. The fields are the checkout's own, with the checkout's own messages and limits. */}
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-bold text-slate-800 dark:text-slate-100">{T.details}</legend>
          <Input id="ao-name" label={T.name} value={form.name} onChange={set('name')} onBlur={blur('name')} error={fieldError('name')} maxLength={LIMITS.name} autoComplete="name" />
          <Input id="ao-phone" label={T.phone} value={form.phone} onChange={set('phone')} onBlur={blur('phone')} error={fieldError('phone')} type="tel" inputMode="tel" autoComplete="tel" />
          <div className="block text-sm">
            <label htmlFor="ao-gov" className="font-semibold text-slate-700 dark:text-slate-200">{T.governorate}</label>
            <select id="ao-gov" value={form.governorate} onChange={set('governorate')} onBlur={blur('governorate')}
              aria-invalid={fieldError('governorate') ? 'true' : undefined}
              aria-describedby={fieldError('governorate') ? 'ao-gov-err' : undefined}
              className={`mt-1 min-h-[44px] w-full rounded-lg border bg-white px-3 dark:bg-slate-800 ${fieldError('governorate') ? 'border-rose-600' : 'border-slate-300 dark:border-slate-600'}`}>
              <option value="">{T.pickGovernorate}</option>
              {GOVERNORATES.map((g) => <option key={g.id} value={g.id}>{ar ? g.name.ar : g.name.en}</option>)}
            </select>
            {fieldError('governorate') && <span id="ao-gov-err" className="text-xs text-rose-700 dark:text-rose-300">{fieldError('governorate')}</span>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Input id="ao-area" label={T.area} value={form.area} onChange={set('area')} onBlur={blur('area')} error={fieldError('area')} maxLength={LIMITS.area} />
            <Input id="ao-block" label={T.block} value={form.block} onChange={set('block')} onBlur={blur('block')} error={fieldError('block')} maxLength={LIMITS.block} />
          </div>
          <Input id="ao-street" label={T.street} value={form.street} onChange={set('street')} onBlur={blur('street')} error={fieldError('street')} maxLength={LIMITS.street} />
          <div className="grid grid-cols-3 gap-2">
            <Input id="ao-building" label={T.building} value={form.building} onChange={set('building')} onBlur={blur('building')} error={fieldError('building')} maxLength={LIMITS.building} />
            <Input id="ao-floor" label={T.floor} value={form.floor} onChange={set('floor')} error={fieldError('floor')} maxLength={LIMITS.floor} />
            <Input id="ao-flat" label={T.flat} value={form.flat} onChange={set('flat')} error={fieldError('flat')} maxLength={LIMITS.flat} />
          </div>
          <Input id="ao-note" label={T.note} value={form.note} onChange={set('note')} error={fieldError('note')} maxLength={LIMITS.note} />
        </fieldset>

        {config?.methods && (
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-bold text-slate-800 dark:text-slate-100">{T.pay}</legend>
            {config.methods.map((m) => (
              <label key={m} className="flex min-h-[44px] items-center gap-3 rounded-lg border border-slate-300 px-3 text-sm dark:border-slate-600">
                <input type="radio" name="ao-pay" value={m} checked={pay === m} onChange={() => setPay(m)} className="h-4 w-4 accent-brand" />
                {m === 'cod' ? T.cod : T.knet}
              </label>
            ))}
          </fieldset>
        )}
        {configErr && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <p role="alert" className="text-rose-700 dark:text-rose-300">{T.noPayment}</p>
            <button type="button" onClick={loadConfig} className="min-h-[44px] rounded-lg border border-slate-300 px-3 font-semibold dark:border-slate-600">{T.retry}</button>
          </div>
        )}

        <p className="text-xs text-slate-600 dark:text-slate-300">{T.sentence}</p>
        {err && (
          <p role="alert" className="rounded-lg bg-rose-50 p-2 text-sm text-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
            {err === 'changed' ? T.changed : err}
          </p>
        )}
        {placing && <p role="status" className="text-sm font-semibold text-slate-700 dark:text-slate-200">{T.placing}</p>}
      </div>

      <div className="border-t border-slate-200 px-4 py-3.5 dark:border-slate-700">
        {/* aria-disabled, not disabled: a disabled button cannot take focus, so the reason it is not ready could never be read out.
            A click when the order is not ready says what is missing; a click when it is ready places it. */}
        <button type="button" onClick={() => (ready ? place() : explain())} aria-disabled={!ready || placing}
          className={`btn btn-primary min-h-[48px] w-full text-sm ${!ready || placing ? 'opacity-40' : ''}`}>
          {total != null && hasGov ? T.place((total / 1000).toFixed(3)) : T.review}
        </button>
      </div>
    </section>
  )
}

// One labelled text box in the checkout's look: a 44px target, the field's limit, and the message under it, tied to the box so a
// screen reader reads the message with the field. The label holds only the label's own words.
function Input({ id, label, error = '', ...rest }) {
  const errId = `${id}-err`
  return (
    <div className="block text-sm">
      <label htmlFor={id} className="font-semibold text-slate-700 dark:text-slate-200">{label}</label>
      <input id={id} aria-invalid={error ? 'true' : undefined} aria-describedby={error ? errId : undefined}
        className={`mt-1 min-h-[44px] w-full rounded-lg border bg-white px-3 dark:bg-slate-800 ${error ? 'border-rose-600' : 'border-slate-300 dark:border-slate-600'}`}
        {...rest} />
      {error && <span id={errId} className="text-xs text-rose-700 dark:text-rose-300">{error}</span>}
    </div>
  )
}
