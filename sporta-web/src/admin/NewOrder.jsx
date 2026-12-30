// QUICK ORDER (owner, 2026-12-23: "make quick order"): take an order for a customer who writes on WhatsApp or
// Instagram, or calls. Its own chunk: the shell asks for it when the "New order" button is reached.
//
// IT IS AN ORDINARY ORDER. It goes through the shop's one order route (api.php?r=order), the same request a shopper's
// checkout sends: the SERVER prices every line, applies the discounts and the delivery fee, claims the stock, queues the
// warehouse's mail and refuses a total that is not the one shown here (expected_total_fils). There is no second way to
// make an order and no price typed by staff; a discount is a code, as it is for a shopper. What marks it as taken by
// the shop is its source ("whatsapp", "instagram", "phone", "shop", medium "staff"), which the Orders screen shows.
//
// The route's own limits apply to the back office too: one order a minute from one device and for one phone number
// (order_cooldown_seconds). When that is met, the dialog says how long to wait and nothing is lost.
import { useEffect, useMemo, useRef, useState } from 'react'
import { phpBase, phpCheckoutConfig, phpDiscountCheck, phpProducts, phpStock } from '../lib/backend'
import { makeTrackId } from '../lib/attempt'
import { GOVERNORATES, governorate, governorateOfArea, normalisePhone, toAsciiDigits } from '../lib/kuwait'
import { fitLabel, fitsFor } from '../lib/options'
import { Thumb } from './photos'
import { configValue } from '../lib/runtimeConfig'
import { fetchOrders } from './api'
import {
  Btn, Empty, Field, IconBtn, Modal, Money, useT, kwd, whenParts,
  IcCheckCircle, IcCopy, IcMinus, IcPlus, IcSearch, IcTrash, IcWhatsApp,
} from './ui'

const SIZE_ORDER = ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', 'ONE']
const BLANK = { name: '', phone: '', governorate: '', area: '', block: '', street: '', building: '', floor: '', flat: '', note: '' }
// The checkout's own limits (api.php, the order route): [least, most] characters.
const LIMITS = { name: [2, 80], area: [2, 60], block: [1, 12], street: [1, 40], building: [1, 24], floor: [0, 16], flat: [0, 16], note: [0, 280] }
const SOURCES = [
  ['whatsapp', 'WhatsApp', 'واتساب'],
  ['instagram', 'Instagram', 'إنستغرام'],
  ['phone', 'Phone call', 'اتصال هاتفي'],
  ['shop', 'In person', 'حضوريًا'],
]
const localPhone = (v) => (normalisePhone(v) ?? '').slice(3)
const lineKey = (slug, size) => `${slug}|${size ?? ''}`

export default function NewOrder({ onClose, onPlaced, onOpen }) {
  const t = useT()
  const [catalogue, setCatalogue] = useState({ loading: true, products: [], stock: new Map(), methods: [] })
  const [tryLoad, setTryLoad] = useState(0)
  const [q, setQ] = useState('')
  const [lines, setLines] = useState([]) // { slug, size, qty }
  const [c, setC] = useState(BLANK)
  const [method, setMethod] = useState('')
  const [source, setSource] = useState('whatsapp')
  const [custLang, setCustLang] = useState('ar')
  const [code, setCode] = useState('')
  const [applied, setApplied] = useState('')
  const [codeErr, setCodeErr] = useState('')
  const [quote, setQuote] = useState(null)
  const [quoteErr, setQuoteErr] = useState('')
  const [quoteTry, setQuoteTry] = useState(0)
  const [past, setPast] = useState(null)
  const [showErrors, setShowErrors] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const [wait, setWait] = useState(0)
  const [done, setDone] = useState(null)
  const [copied, setCopied] = useState('')
  // ONE NUMBER PER ORDER, NOT PER TAP: a second tap, or a retry after a dropped connection, sends the same number and
  // the server answers with the order it already made instead of making another.
  const track = useRef(makeTrackId())
  const formRef = useRef(null)

  // ---------------------------------------------------------------- what the shop sells right now
  useEffect(() => {
    let live = true
    setCatalogue((s) => ({ ...s, loading: true, error: false }))
    Promise.all([phpProducts(), phpStock(), phpCheckoutConfig()]).then(([products, stock, config]) => {
      if (!live) return
      if (!Array.isArray(products) || !Array.isArray(stock)) { setCatalogue({ loading: false, error: true, products: [], stock: new Map(), methods: [] }); return }
      const bySlug = new Map()
      for (const row of stock) {
        if (!bySlug.has(row.slug)) bySlug.set(row.slug, [])
        bySlug.get(row.slug).push({ size: String(row.size).toUpperCase(), left: Number(row.stock ?? (row.in_stock ? 99 : 0)), on: !!row.in_stock })
      }
      for (const list of bySlug.values()) list.sort((a, b) => SIZE_ORDER.indexOf(a.size) - SIZE_ORDER.indexOf(b.size))
      const methods = Array.isArray(config?.methods) ? config.methods : []
      setCatalogue({ loading: false, products, stock: bySlug, methods })
      // Cash first: it is what an order taken on the phone almost always is.
      setMethod((m) => m || (methods.includes('cod') ? 'cod' : methods[0] || ''))
    }).catch(() => { if (live) setCatalogue({ loading: false, error: true, products: [], stock: new Map(), methods: [] }) })
    return () => { live = false }
  }, [tryLoad])

  const nameOf = (p) => (t.ar ? p.name_ar || p.name_en : p.name_en || p.name_ar)
  const product = (slug) => catalogue.products.find((p) => p.slug === slug)
  const matches = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = needle
      ? catalogue.products.filter((p) => `${p.name_en} ${p.name_ar} ${p.slug} ${p.brand_name_en ?? ''}`.toLowerCase().includes(needle))
      : catalogue.products
    return list
  }, [q, catalogue.products])
  // Sixty rows are drawn at most (each carries a photograph); past that the list SAYS it is cut and the search finds
  // the rest. It used to stop at thirty without a word, so a product further down looked as if the shop did not have it.
  const SHOWN = 60
  const shown = matches.length > SHOWN ? matches.slice(0, SHOWN) : matches

  const qtyOf = (slug, size) => lines.find((l) => lineKey(l.slug, l.size) === lineKey(slug, size))?.qty ?? 0
  const leftOf = (slug, size) => {
    const sizes = catalogue.stock.get(slug)
    if (!sizes) return 99 // a product with no sizes on record keeps no count
    return sizes.find((s) => s.size === size)?.left ?? 0
  }
  function setQty(slug, size, qty) {
    setFailure('')
    const most = Math.min(99, leftOf(slug, size))
    const n = Math.max(0, Math.min(most, qty))
    setLines((ls) => {
      const k = lineKey(slug, size)
      const rest = ls.filter((l) => lineKey(l.slug, l.size) !== k)
      if (n === 0) return rest
      return ls.some((l) => lineKey(l.slug, l.size) === k)
        ? ls.map((l) => (lineKey(l.slug, l.size) === k ? { ...l, qty: n } : l))
        : [...rest, { slug, size, qty: n }]
    })
  }
  // The cut of a garment is the product page's own default (what a tap on a shop card adds too): the packer reads it on the
  // order. Another cut is asked for in the note.
  const fitOf = (slug) => { const p = product(slug); return (p && fitsFor({ ...p, name: { en: p.name_en } })?.default) || null }
  const items = useMemo(() => lines.map((l) => {
    const fit = fitOf(l.slug)
    return { slug: l.slug, qty: l.qty, ...(l.size ? { size: l.size } : {}), ...(fit ? { fit } : {}) }
  }), [lines, catalogue.products]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------- the customer
  const set = (k, v) => { setC((x) => ({ ...x, [k]: v })); setFailure('') }
  // The area names the governorate (the 97 names are unique across the six), so either box may be filled first.
  function setArea(v) {
    const g = governorateOfArea(v)
    setC((x) => ({ ...x, area: v, governorate: g ? g.id : x.governorate }))
    setFailure('')
  }
  const phone8 = localPhone(c.phone)
  // A number that has ordered before: offer the name and address of its last order, so nothing is typed twice.
  useEffect(() => {
    setPast(null)
    if (!phone8) return undefined
    let live = true
    fetchOrders({ search: phone8, limit: 10 }).then((r) => {
      if (!live) return
      const hit = (r.orders ?? []).find((o) => String(o.customer_phone ?? '').replace(/\D/g, '').endsWith(phone8))
      setPast(hit ?? null)
    })
    return () => { live = false }
  }, [phone8])
  function fillFromPast() {
    if (!past) return
    setC((x) => ({
      ...x,
      name: past.customer_name ?? x.name, governorate: past.customer_governorate ?? x.governorate, area: past.customer_area ?? x.area,
      block: past.customer_block ?? '', street: past.customer_street ?? '', building: past.customer_building ?? '',
      floor: past.customer_floor ?? '', flat: past.customer_flat ?? '',
    }))
  }

  const errors = useMemo(() => {
    const e = {}
    const need = (k, label) => {
      const v = c[k].trim()
      const [least, most] = LIMITS[k]
      if (v.length < least) e[k] = least > 1 ? t(`${label}: at least ${least} characters.`, `${label}: ${least} أحرف على الأقل.`) : t(`${label} is needed.`, `${label} مطلوب.`)
      else if (v.length > most) e[k] = t(`${label}: at most ${most} characters.`, `${label}: ${most} حرفًا كحد أقصى.`)
    }
    if (!phone8) e.phone = t('A Kuwait mobile number: 8 digits starting with 5, 6 or 9.', 'رقم جوال كويتي: 8 أرقام تبدأ بـ 5 أو 6 أو 9.')
    need('name', t('Name', 'الاسم'))
    if (!c.governorate) e.governorate = t('Choose the governorate.', 'اختر المحافظة.')
    need('area', t('Area', 'المنطقة'))
    need('block', t('Block', 'القطعة'))
    need('street', t('Street', 'الشارع'))
    need('building', t('House / building', 'المنزل / المبنى'))
    need('floor', t('Floor', 'الدور'))
    need('flat', t('Flat', 'الشقة'))
    need('note', t('Note', 'ملاحظة'))
    return e
  }, [c, phone8, t.lang]) // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------- the total, worked out by the shop
  useEffect(() => {
    if (!items.length) { setQuote(null); setQuoteErr(''); return undefined }
    let live = true
    const id = setTimeout(() => {
      phpDiscountCheck({ items, code: applied, governorate: c.governorate || null, guest: true })
        .then((r) => { if (live) { setQuote(r); setQuoteErr('') } })
        .catch((e) => {
          if (!live) return
          const token = e.token ?? 'failed'
          // A code that does not apply is said beside the code box, and the order is priced without it.
          if (applied && token.startsWith('discount_')) { setCodeErr(say(token)); setApplied(''); setFailure(''); return }
          setQuote(null); setQuoteErr(say(token))
        })
    }, 250)
    return () => { live = false; clearTimeout(id) }
  }, [items, applied, c.governorate, quoteTry]) // eslint-disable-line react-hooks/exhaustive-deps

  // The seconds left before the shop takes the next order from this device.
  useEffect(() => {
    if (wait <= 0) return undefined
    const id = setTimeout(() => setWait((n) => n - 1), 1000)
    return () => clearTimeout(id)
  }, [wait])

  // A refusal, in words the person at the desk can act on.
  function say(token, extra) {
    const oos = /^out_of_stock_(.+)_([^_]+)_(\d+)$/.exec(token)
    if (oos) {
      const p = product(oos[1])
      if (Number(oos[3]) === 0) return t(`${p ? nameOf(p) : oos[1]}, size ${oos[2]}, is sold out.`, `نفدت كمية ${p ? nameOf(p) : oos[1]}، مقاس ${oos[2]}.`)
      return t(`Only ${oos[3]} left of ${p ? nameOf(p) : oos[1]}, size ${oos[2]}.`, `بقي ${oos[3]} فقط من ${p ? nameOf(p) : oos[1]}، مقاس ${oos[2]}.`)
    }
    const gone = /^(?:unavailable|size_required)_(.+)$/.exec(token)
    if (gone) {
      const p = product(gone[1])
      return token.startsWith('size')
        ? t(`Choose a size for ${p ? nameOf(p) : gone[1]}.`, `اختر مقاسًا لـ ${p ? nameOf(p) : gone[1]}.`)
        : t(`${p ? nameOf(p) : gone[1]} is not on sale in the shop any more.`, `${p ? nameOf(p) : gone[1]} لم يعد معروضًا في المتجر.`)
    }
    const M = {
      previous_order_pending: t(`The shop takes one order a minute from one device, and one for each phone number. This one can be sent in ${extra ?? 60} seconds.`, `يقبل المتجر طلبًا واحدًا في الدقيقة من الجهاز نفسه ولكل رقم هاتف. يمكن إرسال هذا الطلب بعد ${extra ?? 60} ثانية.`),
      too_many_attempts: t(`Too many orders from this device in a short time. Try again in ${extra ?? 60} seconds.`, `طلبات كثيرة من هذا الجهاز في وقت قصير. حاول بعد ${extra ?? 60} ثانية.`),
      quote_changed: t('The total has changed. Check the new figure, then place the order again.', 'تغيّر الإجمالي. راجع الرقم الجديد، ثم أرسل الطلب مرة أخرى.'),
      customer_blocked: t('This number is blocked from ordering (Orders, Block this number).', 'هذا الرقم محظور من الطلب (الطلبات، حظر هذا الرقم).'),
      cod_blocked: t('This number is blocked from cash on delivery. It can still pay online.', 'هذا الرقم محظور من الدفع نقدًا عند الاستلام. يمكنه الدفع أونلاين.'),
      too_many_open_cod: t('This number already has cash orders waiting for delivery. Deliver those first, or take this one paid online.', 'لهذا الرقم طلبات نقدية بانتظار التوصيل. سلّمها أولًا، أو خذ هذا الطلب مدفوعًا أونلاين.'),
      governorate_unavailable: t('Delivery to this governorate is switched off (Settings, Delivery).', 'التوصيل إلى هذه المحافظة موقوف (الإعدادات، التوصيل).'),
      cart_too_large: t('One order can hold up to 20 pieces, and up to 10 of the same item in one size. Split it into two orders.', 'الحد الأقصى للطلب الواحد 20 قطعة، و10 قطع من الصنف نفسه بالمقاس نفسه. قسّمه على طلبين.'),
      payment_method_unavailable: t('That way to pay is switched off in the shop.', 'طريقة الدفع هذه موقوفة في المتجر.'),
      invalid_phone: t('The shop did not accept this phone number.', 'لم يقبل المتجر رقم الهاتف هذا.'),
      zero_amount: t('The order adds up to nothing. Check the products.', 'مجموع الطلب صفر. راجع المنتجات.'),
      discount_unknown: t('The shop does not know that code.', 'المتجر لا يعرف هذا الكود.'),
      discount_expired: t('That code has expired.', 'انتهت صلاحية هذا الكود.'),
      discount_inactive: t('That code is switched off.', 'هذا الكود موقوف.'),
      discount_used_up: t('That code has been used as many times as it allows.', 'استُخدم هذا الكود بالعدد المسموح كله.'),
      discount_min_order: t('The order is below the minimum for that code.', 'قيمة الطلب أقل من الحد الأدنى لهذا الكود.'),
      discount_not_applicable: t('That code does not apply to anything in this order.', 'هذا الكود لا ينطبق على أي منتج في هذا الطلب.'),
    }
    return M[token] ?? t('The shop did not take the order. Check your connection and try again.', 'لم يستلم المتجر الطلب. تحقّق من الاتصال وحاول مرة أخرى.')
  }

  const closed = quote?.delivery_available === false
  const ready = items.length > 0 && !!quote && !closed && !!method && Object.keys(errors).length === 0
  const typedCode = code.trim()
  function applyCode() {
    if (!typedCode || typedCode === applied) return
    setCodeErr(''); setApplied(typedCode)
  }
  // Enter in a text box sends the form, and this form is an order. In the product search it does nothing; in the code box it
  // applies the code. (It placed the order at full price with the code still typed in the box.)
  const onEnter = (run) => (e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); run?.() } }
  async function place(e) {
    e?.preventDefault()
    if (busy || wait > 0) return
    // A code that is typed and not applied is a discount somebody was promised: it is applied first, and the new total read.
    if (items.length && typedCode && typedCode !== applied) {
      if (codeErr) setFailure(t('The shop refused the code in the box. Clear the box to place the order without it.', 'رفض المتجر الكود المكتوب. امسح الخانة لإرسال الطلب بدونه.'))
      else { applyCode(); setFailure(t(`Code ${typedCode} was not applied yet. Check the total, then place the order.`, `لم يكن الكود ${typedCode} مطبَّقًا بعد. راجع الإجمالي، ثم أرسل الطلب.`)) }
      window.setTimeout(() => formRef.current?.querySelector('[data-f="code"]')?.focus(), 0)
      return
    }
    if (closed) { setFailure(say('governorate_unavailable')); return }
    if (!ready) {
      setShowErrors(true)
      // Take the person to the first thing that is missing.
      window.setTimeout(() => formRef.current?.querySelector('[aria-invalid="true"]')?.focus(), 0)
      if (!items.length) setFailure(t('Add at least one product.', 'أضف منتجًا واحدًا على الأقل.'))
      return
    }
    setBusy(true); setFailure('')
    let status = 0
    let body = null
    try {
      const res = await fetch(`${phpBase()}/api.php?r=order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // Exactly a shopper's request: no session travels with it, so it is priced and limited as any order is.
        credentials: 'omit',
        body: JSON.stringify({
          track_id: track.current,
          items,
          customer: { ...Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.trim()])), phone: phone8 },
          payment_method: method,
          discount_code: applied,
          lang: custLang,
          attribution: { utm_source: source, utm_medium: 'staff' },
          expected_total_fils: quote.total_fils,
        }),
      })
      status = res.status
      body = await res.json().catch(() => null)
    } catch { /* the request never completed: said below */ }
    setBusy(false)
    if (status >= 200 && status < 300 && body?.track_id) {
      setDone({ track: body.track_id, amount: body.amount, method: body.payment_method })
      onPlaced?.()
      return
    }
    const token = String(body?.error ?? 'failed')
    if (status === 429) setWait(Math.max(1, Number(body?.retry_after) || 60))
    if (token === 'quote_changed' || token.startsWith('out_of_stock_')) setQuoteTry((n) => n + 1)
    if (token.startsWith('out_of_stock_')) setTryLoad((n) => n + 1)
    setFailure(say(token, body?.retry_after))
  }

  function again() {
    track.current = makeTrackId()
    setLines([]); setC(BLANK); setCode(''); setApplied(''); setCodeErr(''); setQuote(null); setDone(null)
    setShowErrors(false); setFailure(''); setPast(null); setQ(''); setTryLoad((n) => n + 1)
  }
  function copy(what, text) {
    navigator.clipboard?.writeText(text).then(() => { setCopied(what); setTimeout(() => setCopied(''), 2200) }).catch(() => {})
  }

  const dirty = !done && (lines.length > 0 || Object.values(c).some((v) => v.trim() !== ''))
  const confirmClose = () => !dirty || window.confirm(t('Close without placing this order? What you entered will be lost.', 'الإغلاق دون إرسال هذا الطلب؟ سيضيع ما أدخلته.'))
  const methodLabel = (m) => ({ cod: t('Cash on delivery', 'نقدًا عند الاستلام'), knet: t('KNET (send a payment link)', 'كي نت (أرسل رابط الدفع)') }[m] ?? m)
  const err = (k) => (showErrors ? errors[k] : undefined)
  const areas = governorate(c.governorate)?.areas ?? GOVERNORATES.flatMap((g) => g.areas)

  // ------------------------------------------------------------------------------------------------ the order is in
  if (done) {
    const payLink = `${configValue('payBaseUrl', import.meta.env.VITE_PAY_BASE_URL) || 'https://www.sporta.com.kw/knet'}/pay.php?${new URLSearchParams({ trackid: done.track, lang: custLang })}`
    const cash = done.method === 'cod'
    const message = custLang === 'ar'
      ? [`مرحبًا ${c.name.trim()}، تم تسجيل طلبك لدى سبورتا.`, `رقم الطلب: ${done.track}`, `الإجمالي: ${kwd(done.amount)}${cash ? ' (الدفع نقدًا عند الاستلام)' : ''}`, cash ? '' : `رابط الدفع: ${payLink}`, `لتتبّع الطلب: https://www.sporta.com.kw/track?id=${done.track}`].filter(Boolean).join('\n')
      : [`Hello ${c.name.trim()}, your Sporta order is in.`, `Order number: ${done.track}`, `Total: ${kwd(done.amount)}${cash ? ' (cash on delivery)' : ''}`, cash ? '' : `Pay here: ${payLink}`, `Track it: https://www.sporta.com.kw/track?id=${done.track}&lang=en`].filter(Boolean).join('\n')
    return (
      <Modal title={t('Order placed', 'تم تسجيل الطلب')} onClose={onClose} closeLabel={t('Close', 'إغلاق')} data-new-order-done
        foot={<><Btn onClick={again}>{t('Take another order', 'خذ طلبًا آخر')}</Btn><Btn kind="primary" onClick={() => onOpen?.(done.track)}>{t('Open the order', 'افتح الطلب')}</Btn></>}>
        <div className="ax-row" role="status">
          <IcCheckCircle size={28} style={{ color: 'var(--ax-action-ink)' }} />
          <div className="ax-grow">
            <p className="ax-h2"><span className="ax-mono" style={{ fontSize: '1.0625rem', fontWeight: 800 }}>{done.track}</span></p>
            <p className="ax-note">{c.name.trim()} · <Money v={done.amount} strong /> · {methodLabel(done.method)}</p>
          </div>
          <Btn sm Icon={IcCopy} onClick={() => copy('track', done.track)}>{copied === 'track' ? t('Copied', 'تم النسخ') : t('Copy number', 'انسخ الرقم')}</Btn>
        </div>
        <p className="ax-notice">
          {cash
            ? t('The warehouse has been told. The stock is held for this order, and the driver collects the cash at the door.', 'أُبلغ المستودع. المخزون محجوز لهذا الطلب، والمندوب يحصّل النقد عند الباب.')
            : t('The order waits for its payment. Send the customer the payment link; the shop packs it once the bank confirms.', 'الطلب بانتظار الدفع. أرسل للعميل رابط الدفع؛ يجهّزه المتجر بعد تأكيد البنك.')}
        </p>
        <div className="ax-stack" style={{ gap: '0.5rem' }}>
          <p className="ax-field__label">{t('Message for the customer', 'رسالة للعميل')}</p>
          <p className="ax-notice" dir={custLang === 'ar' ? 'rtl' : 'ltr'} style={{ whiteSpace: 'pre-wrap' }} data-new-order-message>{message}</p>
          <div className="ax-row">
            <a className="ax-btn" href={`https://wa.me/965${phone8}?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer"><IcWhatsApp size={17} />{t('Send on WhatsApp', 'أرسل عبر واتساب')}</a>
            <Btn Icon={IcCopy} onClick={() => copy('msg', message)}>{copied === 'msg' ? t('Copied', 'تم النسخ') : t('Copy message', 'انسخ الرسالة')}</Btn>
          </div>
        </div>
      </Modal>
    )
  }

  // ------------------------------------------------------------------------------------------------- taking the order
  return (
    <Modal
      as="form" title={t('New order', 'طلب جديد')}
      sub={t('For a customer who writes or calls. The shop works out the price.', 'لعميل يكتب أو يتصل. المتجر هو من يحسب السعر.')}
      onClose={onClose} confirmClose={confirmClose} closeLabel={t('Close', 'إغلاق')} onSubmit={place} noValidate data-new-order-form
      foot={(requestClose) => (
        <>
          <span className="ax-grow ax-note" role="status">
            {quote ? <>{t('Total', 'الإجمالي')}: <Money v={quote.total} strong /></> : items.length ? t('Working out the total…', 'جارٍ حساب الإجمالي…') : t('No products yet', 'لا منتجات بعد')}
          </span>
          <Btn onClick={requestClose}>{t('Cancel', 'إلغاء')}</Btn>
          <Btn kind="primary" type="submit" disabled={busy || wait > 0} aria-disabled={!ready || undefined}>
            {busy ? t('Placing…', 'جارٍ الإرسال…') : wait > 0 ? t(`Wait ${wait} s`, `انتظر ${wait} ث`) : t('Place order', 'أرسل الطلب')}
          </Btn>
        </>
      )}
    >
      <div ref={formRef} className="ax-stack" style={{ gap: '1.5rem' }}>
        {/* 1. what they want */}
        <section className="ax-stack" style={{ gap: '0.75rem' }}>
          <h3 className="ax-h2">{t('1. Products', '١. المنتجات')}</h3>
          {catalogue.error ? (
            <div className="ax-notice ax-notice--act" role="alert">
              <p>{t('The products could not be read.', 'تعذّرت قراءة المنتجات.')}</p>
              <Btn sm onClick={() => setTryLoad((n) => n + 1)}>{t('Try again', 'أعد المحاولة')}</Btn>
            </div>
          ) : (
            <>
              <label className="ax-search">
                <span className="sr-only">{t('Search the products', 'ابحث في المنتجات')}</span>
                <IcSearch size={17} />
                <input type="search" className="ax-field__input" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onEnter()} placeholder={t('Search the products…', 'ابحث في المنتجات…')} data-no-pull />
              </label>
              {catalogue.loading ? <p className="ax-note" role="status">{t('Reading the products…', 'جارٍ قراءة المنتجات…')}</p> : !matches.length ? (
                <p className="ax-note">{t(`Nothing matches “${q.trim()}”.`, `لا شيء يطابق «${q.trim()}».`)}</p>
              ) : (
                <>
                <ul className="ax-list ax-pick" data-new-order-products>
                  {shown.map((p) => {
                    const sizes = catalogue.stock.get(p.slug)
                    return (
                      <li key={p.slug} data-slug={p.slug}>
                        <Thumb row={p} />
                        <span className="ax-grow">
                          <span className="ax-cell-main">{nameOf(p)}</span>
                          <span className="ax-cell-sub">
                            <Money v={p.price} />
                            {p.on_sale && Number(p.list_price) > Number(p.price) && <> <s className="ax-money">{kwd(p.list_price)}</s></>}
                          </span>
                          <span className="ax-sizes">
                            {sizes ? sizes.map((s) => {
                              const n = qtyOf(p.slug, s.size)
                              return (
                                <button
                                  key={s.size} type="button" className="ax-size" disabled={!s.on || n >= s.left} aria-pressed={n > 0} data-size={s.size} data-out={s.on ? undefined : ''}
                                  aria-label={t(`${nameOf(p)}, size ${s.size}${s.on ? `, ${s.left} left` : ', sold out'}`, `${nameOf(p)}، مقاس ${s.size}${s.on ? `، بقي ${s.left}` : '، نفدت الكمية'}`)}
                                  onClick={() => setQty(p.slug, s.size, n + 1)}
                                >
                                  {s.size}
                                  {n > 0 ? <b>×{n}</b> : s.on && s.left <= 3 ? <small>{s.left}</small> : null}
                                </button>
                              )
                            }) : (
                              <button type="button" className="ax-size" aria-pressed={qtyOf(p.slug, '') > 0} onClick={() => setQty(p.slug, '', qtyOf(p.slug, '') + 1)}>
                                {/* Not the bare word "Add": a shop add-on (sporta-features.js, FIXES-1220C) paints every button that
                                    says exactly that in the shop's orange, on this screen too. */}
                                <IcPlus size={14} />{t('Add to order', 'أضف للطلب')}{qtyOf(p.slug, '') > 0 && <b>×{qtyOf(p.slug, '')}</b>}
                              </button>
                            )}
                          </span>
                        </span>
                      </li>
                    )
                  })}
                </ul>
                {matches.length > shown.length && (
                  <p className="ax-note" data-new-order-more>
                    {t(`Showing ${shown.length} of ${matches.length} products. Search to find the others.`, `المعروض ${shown.length} من ${matches.length} منتجًا. ابحث لتجد البقية.`)}
                  </p>
                )}
                </>
              )}
            </>
          )}

          {lines.length > 0 && (
            <ul className="ax-list" data-new-order-lines aria-label={t('In this order', 'في هذا الطلب')}>
              {lines.map((l) => {
                const p = product(l.slug)
                const label = p ? nameOf(p) : l.slug
                return (
                  <li key={lineKey(l.slug, l.size)}>
                    <span className="ax-grow">
                      <span className="ax-cell-main">{label}</span>
                      <span className="ax-cell-sub">{l.size ? <>{t('Size', 'المقاس')} {l.size} · </> : null}{fitOf(l.slug) ? <>{fitLabel(fitOf(l.slug), t.lang)} · </> : null}<Money v={Number(p?.price ?? 0) * l.qty} /></span>
                    </span>
                    <span className="ax-qty">
                      <IconBtn label={t(`One fewer: ${label}`, `أقل بواحد: ${label}`)} Icon={IcMinus} size={16} onClick={() => setQty(l.slug, l.size, l.qty - 1)} />
                      <output aria-label={t('Quantity', 'الكمية')}>{l.qty}</output>
                      <IconBtn label={t(`One more: ${label}`, `أكثر بواحد: ${label}`)} Icon={IcPlus} size={16} disabled={l.qty >= Math.min(99, leftOf(l.slug, l.size))} onClick={() => setQty(l.slug, l.size, l.qty + 1)} />
                    </span>
                    <IconBtn label={t(`Remove ${label}`, `احذف ${label}`)} Icon={IcTrash} size={17} onClick={() => setQty(l.slug, l.size, 0)} />
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        {/* 2. who and where */}
        <section className="ax-stack" style={{ gap: '0.75rem' }}>
          <h3 className="ax-h2">{t('2. Customer and address', '٢. العميل والعنوان')}</h3>
          <div className="ax-grid2">
            <Field label={t('Phone', 'الهاتف')} error={err('phone')}>
              <input className="ax-field__input" dir="ltr" inputMode="tel" autoComplete="off" value={c.phone} aria-invalid={!!err('phone') || undefined}
                onChange={(e) => set('phone', toAsciiDigits(e.target.value))} placeholder="9XXXXXXX" data-f="phone" />
            </Field>
            <Field label={t('Name', 'الاسم')} error={err('name')}>
              <input className="ax-field__input" autoComplete="off" value={c.name} aria-invalid={!!err('name') || undefined} onChange={(e) => set('name', e.target.value)} data-f="name" />
            </Field>
          </div>
          {past && (
            <div className="ax-notice ax-row" data-new-order-past>
              <span className="ax-grow">
                <strong>{t('Ordered before', 'طلب من قبل')}</strong>: {past.customer_name}{past.customer_area ? ` · ${past.customer_area}` : ''}{whenParts(past.created_at, t.lang) ? ` · ${whenParts(past.created_at, t.lang).day}` : ''}
              </span>
              <Btn sm onClick={fillFromPast}>{t('Use these details', 'استخدم هذه البيانات')}</Btn>
            </div>
          )}
          <div className="ax-grid2">
            <Field label={t('Governorate', 'المحافظة')} error={err('governorate')}>
              <select className="ax-select" value={c.governorate} aria-invalid={!!err('governorate') || undefined} onChange={(e) => set('governorate', e.target.value)} data-f="governorate">
                <option value="">{t('Choose…', 'اختر…')}</option>
                {GOVERNORATES.map((g) => <option key={g.id} value={g.id}>{g.name[t.lang]}</option>)}
              </select>
            </Field>
            <Field label={t('Area', 'المنطقة')} error={err('area')}>
              <input className="ax-field__input" list="ax-areas" autoComplete="off" value={c.area} aria-invalid={!!err('area') || undefined} onChange={(e) => setArea(e.target.value)} data-f="area" />
              <datalist id="ax-areas">{areas.map((a) => <option key={a.en} value={t.ar ? a.ar : a.en} />)}</datalist>
            </Field>
          </div>
          <div className="ax-grid3">
            <Field label={t('Block', 'القطعة')} error={err('block')}>
              <input className="ax-field__input" autoComplete="off" value={c.block} aria-invalid={!!err('block') || undefined} onChange={(e) => set('block', e.target.value)} data-f="block" />
            </Field>
            <Field label={t('Street', 'الشارع')} error={err('street')}>
              <input className="ax-field__input" autoComplete="off" value={c.street} aria-invalid={!!err('street') || undefined} onChange={(e) => set('street', e.target.value)} data-f="street" />
            </Field>
            <Field label={t('House / building', 'المنزل / المبنى')} error={err('building')}>
              <input className="ax-field__input" autoComplete="off" value={c.building} aria-invalid={!!err('building') || undefined} onChange={(e) => set('building', e.target.value)} data-f="building" />
            </Field>
          </div>
          <div className="ax-grid3">
            <Field label={t('Floor (optional)', 'الدور (اختياري)')} error={err('floor')}>
              <input className="ax-field__input" autoComplete="off" value={c.floor} onChange={(e) => set('floor', e.target.value)} data-f="floor" />
            </Field>
            <Field label={t('Flat (optional)', 'الشقة (اختياري)')} error={err('flat')}>
              <input className="ax-field__input" autoComplete="off" value={c.flat} onChange={(e) => set('flat', e.target.value)} data-f="flat" />
            </Field>
            <Field label={t('Customer reads', 'لغة العميل')}>
              <select className="ax-select" value={custLang} onChange={(e) => setCustLang(e.target.value)} data-f="lang">
                <option value="ar">العربية</option>
                <option value="en">English</option>
              </select>
            </Field>
          </div>
          <Field label={t('Note for the driver (optional)', 'ملاحظة للمندوب (اختياري)')} error={err('note')}>
            <input className="ax-field__input" autoComplete="off" value={c.note} onChange={(e) => set('note', e.target.value)} data-f="note" />
          </Field>
        </section>

        {/* 3. how it is paid, where it came from */}
        <section className="ax-stack" style={{ gap: '0.75rem' }}>
          <h3 className="ax-h2">{t('3. Payment', '٣. الدفع')}</h3>
          <div className="ax-grid2">
            <Field label={t('How it is paid', 'طريقة الدفع')}>
              <select className="ax-select" value={method} onChange={(e) => setMethod(e.target.value)} data-f="method">
                {!catalogue.methods.length && <option value="">{t('Reading…', 'جارٍ القراءة…')}</option>}
                {catalogue.methods.map((m) => <option key={m} value={m}>{methodLabel(m)}</option>)}
              </select>
            </Field>
            <Field label={t('Where the order came from', 'من أين جاء الطلب')}>
              <select className="ax-select" value={source} onChange={(e) => setSource(e.target.value)} data-f="source">
                {SOURCES.map(([id, en, ar]) => <option key={id} value={id}>{t(en, ar)}</option>)}
              </select>
            </Field>
          </div>
          <div className="ax-row" style={{ alignItems: 'flex-end' }}>
            <div className="ax-grow">
              <Field label={t('Discount code (optional)', 'كود الخصم (اختياري)')} error={codeErr || undefined}
                hint={applied ? t(`Code ${applied} is applied.`, `الكود ${applied} مطبَّق.`) : undefined}>
                <input className="ax-field__input" dir="ltr" autoComplete="off" value={code} style={{ textTransform: 'uppercase' }}
                  onKeyDown={onEnter(applyCode)}
                  // An emptied box takes the code off: there is no other way to.
                  onChange={(e) => { const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); setCode(v); setCodeErr(''); setFailure(''); if (!v) setApplied('') }} data-f="code" />
              </Field>
            </div>
            <Btn onClick={applyCode} disabled={!typedCode || typedCode === applied}>{t('Apply', 'طبّق')}</Btn>
          </div>

          {quoteErr && <div className="ax-notice ax-notice--act" role="alert"><p>{quoteErr}</p><Btn sm onClick={() => setQuoteTry((n) => n + 1)}>{t('Try again', 'أعد المحاولة')}</Btn></div>}
          {quote && (
            <div className="ax-sum ax-card ax-card--pad" data-new-order-total>
              <div><span>{t('Products', 'المنتجات')}</span><Money v={quote.subtotal} /></div>
              {Number(quote.discount) > 0 && (
                <div><span>{t('Discount', 'الخصم')}{quote.applied?.length ? ` (${quote.applied.map((a) => a.label).join(' + ')})` : ''}</span><span className="ax-money">− {kwd(quote.discount)}</span></div>
              )}
              <div>
                <span>{t('Delivery', 'التوصيل')}{!c.governorate && <span className="ax-cell-sub">{t('The governorate decides the fee.', 'المحافظة تحدّد الرسوم.')}</span>}</span>
                {Number(quote.delivery) > 0 ? <Money v={quote.delivery} /> : <span>{t('Free', 'مجانًا')}</span>}
              </div>
              <div className="ax-sum__total"><span>{t('Total', 'الإجمالي')}</span><Money v={quote.total} strong /></div>
            </div>
          )}
          {closed && <p className="ax-notice ax-notice--act" role="alert">{say('governorate_unavailable')}</p>}
          {!items.length && <Empty title={t('No products yet', 'لا منتجات بعد')} sub={t('Tap a size above to add it. The total appears here, worked out by the shop.', 'اضغط على مقاس في الأعلى لإضافته. يظهر الإجمالي هنا، محسوبًا من المتجر.')} />}
        </section>

        {failure && <div className="ax-notice ax-notice--act" role="alert" data-new-order-error><strong>{t('Not placed', 'لم يُرسَل')}</strong><p>{failure}</p></div>}
      </div>
    </Modal>
  )
}
