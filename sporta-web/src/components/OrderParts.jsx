import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatKWD } from '../lib/format'
import { dirFor } from '../lib/bidi'
import { fitLabel } from '../lib/options'
import { governorate } from '../lib/kuwait'
import { orderMoney } from '../lib/orders'
import { IconWhatsApp } from './icons'

// THE PARTS THE ORDER PAGES SHARE (ORDER PAGES 1223): the order's number with its Copy button, the order as the
// server holds it, and the way to a person. The confirmation (/payment/result) and the tracker (/track) both draw
// them, so an order reads the same on the page that confirms it and on the page that follows it.
// The rules behind them are in lib/orders.js; their look is the ORDER PAGES 1223 block of styles/index.css.

// The clipboard, with the way browsers did it before navigator.clipboard for the ones that still need it (an older
// in-app browser, a page that is not a secure context). True when the text is on the clipboard.
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    /* fall through to the selection */
  }
  try {
    const box = document.createElement('textarea')
    box.value = text
    box.setAttribute('readonly', '')
    box.style.cssText = 'position:fixed;top:0;left:0;opacity:0;pointer-events:none'
    document.body.appendChild(box)
    box.select()
    const ok = document.execCommand('copy')
    box.remove()
    return ok
  } catch {
    return false
  }
}

// THE ORDER NUMBER: the one handle a guest has. Large, left to right in both languages, and copied clean.
//
// It is drawn with dir="ltr" (an element's own direction isolates it) and NOT with the invisible isolate characters
// lib/bidi.js wraps a run in: the old confirmation printed them inside the number, so a shopper who selected and
// copied it pasted two marks nobody can see, and the tracker answered "No order found" for its own number (measured).
// The button's words change to "Copied" for a moment; both words are always in the button, one of them invisible, so
// its width never changes and nothing beside it moves.
export function OrderNumber({ id, t, className = '' }) {
  const [state, setState] = useState('idle') // idle | copied | failed
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => { setState('idle') }, [id])

  async function copy() {
    const ok = await copyText(id)
    clearTimeout(timer.current)
    setState(ok ? 'copied' : 'failed')
    if (ok) timer.current = setTimeout(() => setState('idle'), 2400)
  }

  const copied = state === 'copied'
  return (
    <div data-order-number className={`op-panel flex flex-wrap items-center justify-between gap-x-4 gap-y-2 ${className}`}>
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-600">{t.result.number}</p>
        <p className="op-number"><span dir="ltr" data-order-id>{id}</span></p>
      </div>
      <button type="button" onClick={copy} aria-label={t.result.copyLabel} data-copied={copied || undefined} className="op-copy">
        <span aria-hidden="true" className={copied ? 'invisible' : ''}>{t.result.copy}</span>
        <span aria-hidden="true" className={copied ? '' : 'invisible'}>{t.result.copied}</span>
      </button>
      <p role="status" aria-live="polite" className="sr-only">{copied ? t.result.copied : ''}</p>
      {state === 'failed' && <p role="alert" className="basis-full text-sm text-slate-900">{t.result.copyFailed}</p>}
    </div>
  )
}

// THE ORDER, AS THE SERVER HOLDS IT. `inv` is the public LIMITED invoice (the same answer /invoice/<order> draws): its
// lines, its totals and the area it goes to. Never the name, the phone or the street: the limited answer does not
// carry them, and the one thing of the buyer it does carry (the first letter of the name) is not drawn here.
// Without an invoice (the call failed, or the order is from before lines were kept) the card is the total alone,
// from the order's own row (`amount`). No figure is worked out here: the rows are the server's, and they are only
// printed when they add up (lib/orders.js orderMoney).
//
// `totalLabel` names the total for the state the order is in ("To pay on delivery", "Total paid", "Total").
export function OrderSummary({ inv, amount, lang, t, totalLabel, note = '', heading = true, className = '' }) {
  const m = orderMoney(inv)
  const total = inv ? m.total : Number(amount ?? 0)
  const gov = governorate(inv?.address?.governorate)
  const area = String(inv?.address?.area ?? '').trim()
  const place = [area, gov?.name?.[lang]].filter(Boolean)
  const label = inv?.discount_label || inv?.discount_code || ''
  const nameOf = (l) => (lang === 'ar' ? l.name_ar || l.name_en : l.name_en || l.name_ar) || ''
  return (
    <section data-order-summary aria-label={t.result.summary} className={`op-panel text-start ${className}`}>
      {heading && <h2 className="op-h2">{t.result.summary}</h2>}
      {m.lines.length > 0 && (
        <ul data-order-lines className={`op-lines ${heading ? 'mt-1' : ''}`}>
          {m.lines.map((l, n) => (
            <li key={`${l.name_en}-${l.size}-${l.fit}-${n}`} className="flex items-start justify-between gap-4 py-3">
              <div className="min-w-0">
                {/* The name keeps its own direction on an inline span, inside a block that keeps the page's (the invoice's rule). */}
                <p className="font-semibold leading-snug text-slate-900"><span dir={dirFor(nameOf(l))}>{nameOf(l)}</span></p>
                <p className="mt-1 flex flex-wrap gap-x-3 text-sm text-slate-600">
                  {l.size && <span>{t.size.label} <span dir="ltr" className="font-semibold text-slate-900">{l.size}</span></span>}
                  {l.fit && <span>{fitLabel(l.fit, lang)}</span>}
                  <span data-line-qty>{t.invoice.qty} <span dir="ltr" className="font-semibold tabular-nums text-slate-900">{l.qty}</span></span>
                </p>
              </div>
              <p className="amount shrink-0 font-semibold tabular-nums text-slate-900">{formatKWD(l.line_total, lang)}</p>
            </li>
          ))}
        </ul>
      )}
      <dl className={`op-money ${m.lines.length > 0 ? 'border-t border-slate-200 pt-3' : heading ? 'mt-2' : ''}`}>
        {m.adds && (
          <>
            <div data-order-subtotal>
              <dt>{t.invoice.subtotal}</dt>
              <dd className="amount tabular-nums">{formatKWD(m.subtotal, lang)}</dd>
            </div>
            {m.discount > 0 && (
              <div data-order-discount>
                <dt>
                  {t.invoice.discount}
                  {label && <>{' '}<span aria-hidden="true">·</span>{' '}<span dir={dirFor(label)}>{label}</span></>}
                </dt>
                <dd className="amount sale-save tabular-nums">{formatKWD(-m.discount, lang)}</dd>
              </div>
            )}
            <div data-order-delivery>
              <dt>{t.invoice.delivery}</dt>
              <dd className="amount tabular-nums">{m.delivery > 0 ? formatKWD(m.delivery, lang) : t.promo.free}</dd>
            </div>
          </>
        )}
        <div data-order-total className="op-money__total">
          <dt>{totalLabel}</dt>
          <dd className="amount text-accent font-display tabular-nums">{formatKWD(total, lang)}</dd>
        </div>
      </dl>
      {note && <p data-order-note className="mt-2 text-sm text-slate-600">{note}</p>}
      {place.length > 0 && (
        <p data-order-place className="mt-3 border-t border-slate-200 pt-3 text-sm text-slate-600">
          {t.result.to}{' '}
          <span className="font-semibold text-slate-900">
            {area && <span dir={dirFor(area)}>{area}</span>}
            {area && gov?.name?.[lang] ? t.invoice.sep : ''}
            {gov?.name?.[lang] && <span>{gov.name[lang]}</span>}
          </span>
        </p>
      )}
    </section>
  )
}

// THE WAY TO A PERSON. The shop's WhatsApp with the order number already written, when the owner has saved a number
// (`wa` is that link, built by lib/orders.js whatsappLink); the contact page when no number is saved. `ask` is the
// question in front of it ("Questions about this order?"), left out where there is no order to ask about.
export function OrderHelp({ wa, t, ask = true, className = '' }) {
  return (
    <p data-order-help className={`flex flex-wrap items-center justify-center gap-x-2 text-sm text-slate-600 ${className}`}>
      {ask && <span>{t.result.help}</span>}
      {wa ? (
        <a href={wa} target="_blank" rel="noopener noreferrer" data-order-wa className="op-link">
          <IconWhatsApp size={16} />
          {t.contact.whatsappCta}
        </a>
      ) : (
        <Link to="/contact" data-order-contact className="op-link">{t.result.contact}</Link>
      )}
    </p>
  )
}
