import { useEffect, useMemo, useRef, useState } from 'react'
import { useLang } from '../i18n/LanguageContext'
import { phpCheckoutConfig, phpDiscountCheck } from '../lib/backend'
import { startCheckout } from '../lib/checkout'
import { addressLines, BLANK, loadDelivery, remembering, saveDelivery, validateDelivery } from '../lib/delivery'
import { GOVERNORATES, governorateOfArea, normalisePhone, toAsciiDigits } from '../lib/kuwait'
import { formatKWD } from '../lib/format'
import { photoFit } from '../lib/productImage'
import AreaSelect from './AreaSelect'
import { IconMinus, IconPlus } from './icons'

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
  // The form is open when something is missing, and once it is open it stays open: a field that has just been completed must not
  // fold the form away under the shopper's finger.
  const [editing, setEditing] = useState(() => Object.keys(validateDelivery({ ...BLANK, ...loadDelivery() })).length > 0)
  const [remember, setRemember] = useState(() => remembering())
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
  // A refusal is about the order as it was sent: change a piece or a detail and it is no longer true.
  useEffect(() => { setErr((was) => (was === 'changed' ? was : '')) }, [itemsKey, form])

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
  // The checkout's own rules: an Arabic keypad types ٤ for four; a governorate and its area belong together, in either order.
  const set = (k) => (e) => {
    const v = k === 'phone' || k === 'block' || k === 'building' ? toAsciiDigits(e.target.value) : e.target.value
    setForm((f) => {
      const next = { ...f, [k]: v }
      if (k === 'governorate' && v !== f.governorate) next.area = ''
      if (k === 'area' && !next.governorate) {
        const g = governorateOfArea(v)
        if (g) next.governorate = g.id
      }
      return next
    })
    setServerField((s) => (s[k] ? { ...s, [k]: '' } : s))
  }
  const focusSoon = (id) => requestAnimationFrame(() => document.getElementById(id)?.focus())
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
      setEditing(true)
      focusSoon(FIELD_ID[Object.keys(errors)[0]])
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
      saveDelivery(form, remember)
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
        setEditing(true)
        focusSoon(FIELD_ID[named[1]])
      } else if (token === 'previous_order_pending') {
        setErr(T.cooldown)
      } else if (token.startsWith('out_of_stock')) {
        // out_of_stock_<slug>_<size>_<left>
        const left = Number(token.match(/_(\d+)$/)?.[1])
        const line = lines.find((l) => token.startsWith(`out_of_stock_${l.slug}_${l.size || 'ONE'}_`))
        setErr(left > 0 && line
          ? T.onlyLeft.replace('{n}', left.toLocaleString(ar ? 'ar-EG' : 'en')).replace('{item}', `${nameOf(line)}${line.size ? ` (${line.size})` : ''}`)
          : T.soldOutNow)
      } else if (token.startsWith('unavailable_') || token.startsWith('size_required_')) {
        const slug = token.replace(/^(unavailable|size_required)_/, '')
        const line = lines.find((l) => l.slug === slug)
        const base = token.startsWith('unavailable_') ? T.unavailable : T.needSize
        setErr(`${base}${line ? ` — ${nameOf(line)}` : ''}`)
      } else if (!config?.methods?.includes('knet') && t.checkout.err[`${token}_cash`]) {
        setErr(t.checkout.err[`${token}_cash`])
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

  // The delivery details are complete and nothing is wrong with them: they are shown as an address, the way the driver will read
  // it, with a way to change them. A shopper whose details this device remembers orders without a form.
  const known = !editing && Object.keys(errors).length === 0 && !Object.values(serverField).some(Boolean)

  return (
    <section aria-label={T.title} className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-5xl px-4 pb-6 pt-2 sm:px-5">
          <div className="flex items-center justify-between gap-2 pb-2">
            <h2 ref={headingRef} tabIndex={-1} className="text-lg font-black text-slate-900 focus:outline-none dark:text-white">
              {T.title}{count ? <span className="ms-2 text-sm font-semibold text-slate-500 dark:text-slate-400">{T.pieces(count)}</span> : null}
            </h2>
            <button type="button" onClick={onBack}
              className="-me-2 min-h-11 rounded-xl px-2 text-sm font-semibold text-slate-600 underline underline-offset-4 hover:text-brand-bright dark:text-slate-300">
              {T.back}
            </button>
          </div>

          {/* ORDER SHEET 1222 (owner, 2026-12-22: "improve order page"). Three steps in the order they are done: what, where, how it
              is paid. On a wide screen what is ordered and its total stand beside where it goes. */}
          <div className="grid gap-4 lg:grid-cols-2 lg:items-start lg:gap-6">
            <Step n={1} title={T.pieceStep}>
              {/* The lines: a photograph, the name and size in the shopper's language, a quantity, and a way out of the line. */}
              {lines.length === 0 ? (
                <p className="text-sm text-slate-600 dark:text-slate-300">{T.empty}</p>
              ) : (
                <ul className="divide-y divide-slate-200 dark:divide-slate-700">
                  {lines.map((l) => {
                    const what = `${nameOf(l)}${l.size ? ` ${l.size}` : ''}`
                    return (
                      <li key={`${l.slug}|${l.size ?? ''}`} className="flex gap-3 py-3 first:pt-0">
                        {l.image ? (
                          <img src={l.image} alt="" loading="lazy" decoding="async" width="72" height="90"
                            className={`h-[5.625rem] w-[4.5rem] shrink-0 rounded-xl bg-slate-100 ${photoFit(l.image)} dark:bg-slate-700`}
                            onError={(e) => { e.currentTarget.style.display = 'none' }} />
                        ) : null}
                        <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                          <div>
                            <p className="line-clamp-2 text-[0.9375rem] font-bold leading-snug text-slate-900 dark:text-white">{nameOf(l)}</p>
                            {l.size && <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">{T.size} <bdi>{l.size}</bdi></p>}
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <div className="inline-flex items-center rounded-xl border border-slate-300 dark:border-slate-600">
                              <button type="button" aria-label={`${T.qty}: ${what} −`} disabled={l.qty <= 1} onClick={() => setQty(l, l.qty - 1)}
                                className="grid h-11 w-11 place-items-center rounded-xl hover:text-brand-bright disabled:opacity-40"><IconMinus size={16} /></button>
                              <span className="min-w-7 text-center text-[0.9375rem] font-bold tabular-nums" aria-live="polite">{l.qty}</span>
                              <button type="button" aria-label={`${T.qty}: ${what} +`} disabled={l.qty >= MAX_QTY} onClick={() => setQty(l, l.qty + 1)}
                                className="grid h-11 w-11 place-items-center rounded-xl hover:text-brand-bright disabled:opacity-40"><IconPlus size={16} /></button>
                            </div>
                            <button type="button" onClick={() => remove(l)} aria-label={`${T.remove}: ${what}`}
                              className="min-h-11 shrink-0 px-2 text-sm font-semibold text-slate-600 underline underline-offset-4 hover:text-brand-bright dark:text-slate-300">
                              {T.remove}
                            </button>
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}

              {/* The total, as the shop works it out. Until a governorate is chosen the delivery fee is not known, so the sheet
                  says so instead of showing a figure that reads as the price to pay. */}
              {lines.length > 0 && (
                <dl className="mt-1 space-y-1.5 border-t border-slate-200 pt-3 text-sm dark:border-slate-700" aria-live="polite">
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
                          <div className="flex items-baseline justify-between border-t border-slate-200 pt-2.5 dark:border-slate-700">
                            <dt className="text-base font-bold">{T.total}</dt><dd className="text-xl font-black tabular-nums text-brand-bright">{money(quote.total_fils)}</dd>
                          </div>
                        </>
                      ) : (
                        <p className="pt-1 text-sm text-slate-600 dark:text-slate-300">{T.itemsNote}</p>
                      )}
                    </>
                  )}
                  {quoting && !quote && <p className="text-slate-600 dark:text-slate-300">{T.working}</p>}
                  {quoteErr && !quoting && (
                    <div className="flex flex-wrap items-center gap-2">
                      <p role="alert" className="text-brand-bright">{T.noQuote}</p>
                      <button type="button" onClick={() => setRound((r) => r + 1)}
                        className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm font-semibold dark:border-slate-600">{T.retry}</button>
                    </div>
                  )}
                </dl>
              )}
            </Step>

            <div className="grid gap-4 lg:gap-6">
              <Step n={2} title={T.details}>
                {known ? (
                  <div className="flex items-start justify-between gap-3" data-ao-address>
                    <address className="min-w-0 text-[0.9375rem] not-italic leading-relaxed text-slate-800 dark:text-slate-100">
                      <span className="block font-bold">{form.name}</span>
                      <span className="block" dir="ltr" style={{ textAlign: ar ? 'right' : 'left' }}>{form.phone}</span>
                      {addressLines(form, lang, t).map((line) => <span key={line} className="block text-slate-600 dark:text-slate-300">{line}</span>)}
                      {form.note && <span className="mt-1 block break-words text-sm text-slate-600 dark:text-slate-300">{form.note}</span>}
                    </address>
                    <button type="button" onClick={() => { setEditing(true); focusSoon('ao-name') }}
                      className="min-h-11 shrink-0 rounded-xl border border-slate-300 px-3.5 text-sm font-semibold hover:border-brand-bright hover:text-brand-bright dark:border-slate-600">
                      {T.edit}
                    </button>
                  </div>
                ) : (
                  /* The fields are the checkout's own, with the checkout's own messages, limits and area list. */
                  <fieldset className="space-y-3">
                    <legend className="sr-only">{T.details}</legend>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Input id="ao-name" label={T.name} value={form.name} onChange={set('name')} onBlur={blur('name')} error={fieldError('name')} maxLength={LIMITS.name} autoComplete="name" />
                      <Input id="ao-phone" label={T.phone} value={form.phone} onChange={set('phone')} onBlur={blur('phone')} error={fieldError('phone')} type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="5000 0000" />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Labelled id="ao-gov" label={T.governorate} error={fieldError('governorate')}>
                        <select id="ao-gov" value={form.governorate} onChange={set('governorate')} onBlur={blur('governorate')}
                          aria-invalid={fieldError('governorate') ? 'true' : undefined}
                          aria-describedby={fieldError('governorate') ? 'ao-gov-err' : undefined}
                          className={box(fieldError('governorate'))}>
                          <option value="">{T.pickGovernorate}</option>
                          {GOVERNORATES.map((g) => <option key={g.id} value={g.id}>{ar ? g.name.ar : g.name.en}</option>)}
                        </select>
                      </Labelled>
                      <Labelled id="ao-area" label={T.area} error={fieldError('area')}>
                        <AreaSelect id="ao-area" value={form.area} governorateId={form.governorate} invalid={!!fieldError('area')}
                          describedBy={fieldError('area') ? 'ao-area-err' : undefined} placeholder={t.checkout.areaPh}
                          onPick={(v) => set('area')({ target: { value: v } })} />
                      </Labelled>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <Input id="ao-block" label={T.block} value={form.block} onChange={set('block')} onBlur={blur('block')} error={fieldError('block')} maxLength={LIMITS.block} inputMode="numeric" />
                      <Input id="ao-street" label={T.street} value={form.street} onChange={set('street')} onBlur={blur('street')} error={fieldError('street')} maxLength={LIMITS.street} />
                    </div>
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1.4fr_1fr_1fr]">
                      <Input id="ao-building" label={T.building} value={form.building} onChange={set('building')} onBlur={blur('building')} error={fieldError('building')} maxLength={LIMITS.building} className="col-span-2 sm:col-span-1" />
                      <Input id="ao-floor" label={T.floor} value={form.floor} onChange={set('floor')} error={fieldError('floor')} maxLength={LIMITS.floor} />
                      <Input id="ao-flat" label={T.flat} value={form.flat} onChange={set('flat')} error={fieldError('flat')} maxLength={LIMITS.flat} />
                    </div>
                    <Input id="ao-note" label={T.note} value={form.note} onChange={set('note')} error={fieldError('note')} maxLength={LIMITS.note} />
                    <label className="flex min-h-11 items-center gap-3 text-sm text-slate-700 dark:text-slate-200">
                      <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-5 w-5 accent-[#ff7b17]" />
                      {t.checkout.remember}
                    </label>
                  </fieldset>
                )}
              </Step>

              <Step n={3} title={T.pay}>
                {config?.methods && (
                  <fieldset className="space-y-2">
                    <legend className="sr-only">{T.pay}</legend>
                    {config.methods.map((m) => (
                      <label key={m} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3.5 text-[0.9375rem] font-semibold ${pay === m ? 'border-brand-bright' : 'border-slate-300 dark:border-slate-600'}`}>
                        <input type="radio" name="ao-pay" value={m} checked={pay === m} onChange={() => setPay(m)} className="h-5 w-5 accent-[#ff7b17]" />
                        {m === 'cod' ? T.cod : T.knet}
                      </label>
                    ))}
                  </fieldset>
                )}
                {configErr && (
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <p role="alert" className="text-brand-bright">{T.noPayment}</p>
                    <button type="button" onClick={loadConfig} className="min-h-11 rounded-xl border border-slate-300 px-3 font-semibold dark:border-slate-600">{T.retry}</button>
                  </div>
                )}
                {/* leading-[1.625], not leading-relaxed: a live style file centres every p that carries that class. */}
                <p className="mt-3 text-sm leading-[1.625] text-slate-600 dark:text-slate-300">{T.sentence}</p>
              </Step>
            </div>
          </div>
        </div>
      </div>

      {/* What went wrong, the total and the button stand together at the foot of the screen, in view whatever is scrolled. */}
      <div className="border-t border-slate-200 bg-white pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-3 dark:border-slate-700 dark:bg-slate-900">
        <div className="mx-auto w-full max-w-5xl px-4 sm:px-5">
          {err && (
            <p role="alert" className="mb-2.5 rounded-xl border border-brand-bright/50 px-3 py-2 text-sm font-semibold text-brand-bright">
              {err === 'changed' ? T.changed : err}
            </p>
          )}
          {placing && <p role="status" className="mb-2 text-sm font-semibold text-slate-700 dark:text-slate-200">{T.placing}</p>}
          {/* aria-disabled, not disabled: a disabled button cannot take focus, so the reason it is not ready could never be read out.
              A click when the order is not ready says what is missing; a click when it is ready places it. */}
          <button type="button" onClick={() => (ready ? place() : explain())} aria-disabled={!ready || placing}
            className={`flex items-center justify-center ${ready && !placing ? 'btn btn-primary' : 'rounded-xl bg-white/10 font-bold text-slate-200'} min-h-[3.25rem] w-full text-base lg:ms-auto lg:max-w-[calc(50%-0.75rem)]`}>
            {total != null && hasGov ? T.place(money(total)) : T.review}
          </button>
        </div>
      </div>
    </section>
  )
}

// One step of the order: a number, a name, and what it asks.
function Step({ n, title, children }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60">
      <h3 className="mb-3 flex items-center gap-2.5 text-base font-bold text-slate-900 dark:text-white">
        <span aria-hidden="true" className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-bright text-sm font-black text-ink">{n}</span>
        {title}
      </h3>
      {children}
    </section>
  )
}

const box = (error) => `min-h-12 w-full rounded-xl border bg-white px-3 text-[0.9375rem] outline-none focus:border-brand-bright dark:bg-slate-900 ${error ? 'border-brand-bright' : 'border-slate-300 dark:border-slate-600'}`

// A name over a control and the message under it, tied to it so a screen reader reads the message with the field.
function Labelled({ id, label, error = '', className = '', children }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-sm font-semibold text-slate-700 dark:text-slate-200">{label}</label>
      {children}
      {error && <span id={`${id}-err`} className="mt-1 block text-sm font-semibold text-brand-bright">{error}</span>}
    </div>
  )
}

// One text box with the field's own limit. The label holds only the label's own words.
function Input({ id, label, error = '', className = '', ...rest }) {
  return (
    <Labelled id={id} label={label} error={error} className={className}>
      <input id={id} aria-invalid={error ? 'true' : undefined} aria-describedby={error ? `${id}-err` : undefined} className={box(error)} {...rest} />
    </Labelled>
  )
}
