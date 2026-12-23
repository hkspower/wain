import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLang } from '../i18n/LanguageContext'
import { optionLine } from '../lib/options'
import { canQuickCheckout, loadDelivery } from '../lib/delivery'
import { useCart } from '../lib/cart'
import { fetchStockTable } from '../lib/stock'
import { formatKWD } from '../lib/format'
import { LINE_ART, photoFit } from '../lib/productImage'
import { IconPlus, IconMinus, IconClose } from '../components/icons'
import { usePageMeta } from '../lib/seo'
import CheckoutSteps from '../components/CheckoutSteps'

// The empty-line artwork (a bag saved before a product had a photograph) and
// the photograph fit rule are defined once in lib/productImage.js, with the
// reason, so the cart page, the bag drawer and the checkout agree.
// The order the shop lists sizes in (the same ladder as the product page and the card's size row).
const SIZE_ORDER = ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', 'ONE']
const sizeRank = (s) => { const i = SIZE_ORDER.indexOf(s); return i < 0 ? 99 : i }

export default function Cart() {
  const { lang, t } = useLang()
  const { items, setQty, changeLine, remove, total } = useCart()
  usePageMeta({ title: t.nav.cart, path: '/cart', robots: 'noindex, follow' })

  // The stock table, so a size change offers only sizes that can be bought. undefined = still loading, null = unavailable.
  const [table, setTable] = useState(undefined)
  useEffect(() => {
    let live = true
    fetchStockTable().then((tb) => { if (live) setTable(tb) }).catch(() => { if (live) setTable(null) })
    return () => { live = false }
  }, [])

  // The sizes a line can be moved to: every size the product has, in order. A size that is out of stock is listed but
  // cannot be chosen, unless it is the line's own current size.
  const sizeOptions = (line) => {
    const rows = table?.[line.slug]
    if (!rows) return []
    return Object.keys(rows)
      .sort((a, b) => sizeRank(a) - sizeRank(b))
      .map((s) => ({ size: s, sku: rows[s]?.sku ?? null, inStock: !!rows[s]?.inStock || Number(rows[s]?.stock) > 0 }))
  }

  // Quantity typed into the box: whole numbers 1 to 99 (the server's own limit). Anything else is ignored, so the box
  // keeps the last good value until a valid one is typed.
  const typedQty = (line, raw) => {
    const n = Number(raw)
    if (Number.isInteger(n) && n >= 1 && n <= 99) setQty(line.key, n)
  }

  if (!items.length) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <h1 className="mb-3 text-3xl font-extrabold text-brand-dark">{t.cart.title}</h1>
        <p className="text-lg text-slate-600">{t.cart.empty}</p>
        <Link to="/shop" className="mt-4 inline-block rounded-full bg-brand-bright px-6 py-2.5 font-semibold text-ink">
          {t.shop.backToShop}
        </Link>
      </div>
    )
  }

  // Read once per mount: localStorage does not change while this page is open.
  const quick = canQuickCheckout(loadDelivery())

  return (
    <section className="mx-auto max-w-6xl px-4 py-10 sm:py-12">
      {/* Same indicator as /checkout, so the shopper sees the shape of the flow
          before committing to it rather than discovering it midway. */}
      <CheckoutSteps current="bag" />

      <h1 className="mt-5 mb-6 text-3xl font-extrabold text-slate-900">{t.cart.title}</h1>

      {/* Two columns from 1024px: the lines on one side, a summary that stays in
          view on the other, so the total and the checkout button are never a
          long scroll away from the last item. One column below that, with the
          summary under the lines. */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <ul className="space-y-3">
          {items.map((i) => (
            // One row on a desktop, two on a phone. As a single flex line this
            // needed 488px — every phone in the range scrolled sideways, and the
            // price and remove button sat off the edge of the screen.
            <li key={i.key} className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-4 gap-y-3 rounded-2xl border border-slate-100 bg-white p-4 sm:grid-cols-[6rem_minmax(0,1fr)_auto] sm:items-center">
              <Link to={`/product/${encodeURIComponent(i.slug)}`} className="block h-20 w-20 shrink-0 sm:h-24 sm:w-24" tabIndex={-1} aria-hidden="true">
                {/* Decorative: the product's name is the link text beside it, and
                    the whole thumbnail is hidden from assistive tech already. */}
                <img
                  src={i.image || LINE_ART}
                  alt=""
                  width="96"
                  height="96"
                  loading="lazy"
                  decoding="async"
                  className={`h-full w-full rounded-lg bg-sand-light ${photoFit(i.image)}`}
                />
              </Link>
              <div className="min-w-0 self-center">
                <h3 className="break-words font-bold leading-snug text-slate-800">
                  <Link to={`/product/${encodeURIComponent(i.slug)}`} className="inline-flex min-h-11 items-center hover:underline">{i.name[lang]}</Link>
                </h3>
                {/* The bag never showed which size was chosen — the one page
                    where a shopper checks before paying. Fit joins it. */}
                {optionLine(i, lang) && (
                  <p className="mt-0.5 text-sm font-semibold text-slate-700">{optionLine(i, lang)}</p>
                )}
                {i.sku && (
                  <p className="mt-0.5 text-xs text-slate-500">
                    {t.spec.sku}: <span className="font-mono" data-item-code>{i.sku}</span>
                  </p>
                )}
                {/* Change the size of this line. Only sizes the shop has are listed; an out-of-stock size is shown but
                    cannot be chosen. A size already in the bag merges into that line (see changeLine in lib/cart.jsx). */}
                {i.size && sizeOptions(i).length > 0 && (
                  <label className="mt-2 flex items-center gap-2 text-sm text-slate-700">
                    <span className="font-semibold">{t.size.label}</span>
                    <select
                      value={i.size}
                      onChange={(e) => {
                        const row = sizeOptions(i).find((o) => o.size === e.target.value)
                        changeLine(i.key, { size: e.target.value, sku: row?.sku ?? null })
                      }}
                      className="min-h-11 rounded-lg border border-slate-300 bg-white px-2 font-semibold text-ink"
                    >
                      {sizeOptions(i).map((o) => (
                        <option key={o.size} value={o.size} disabled={!o.inStock && o.size !== i.size}>
                          {o.inStock ? o.size : `${o.size} — ${t.spec.soldOut}`}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <p className="mt-0.5 text-sm text-slate-600">{formatKWD(i.price, lang)}</p>
              </div>
              <div className="col-span-2 flex items-center justify-between gap-3 border-t border-slate-100 pt-3 sm:col-span-1 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
                <div className="flex items-center rounded-full border border-slate-200">
                  <button className="tap flex items-center justify-center px-3 text-slate-700 hover:text-brand-dark" aria-label={t.a11y.decrease} onClick={() => setQty(i.key, i.qty - 1)}><IconMinus size={15} /></button>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="1"
                    max="99"
                    value={i.qty}
                    onChange={(e) => typedQty(i, e.target.value)}
                    aria-label={`${t.invoice.qty} — ${i.name[lang]}`}
                    className="w-14 bg-transparent text-center font-semibold tabular-nums [appearance:textfield] focus-visible:outline-2 focus-visible:outline-brand-dark"
                  />
                  <button className="tap flex items-center justify-center px-3 text-slate-700 hover:text-brand-dark" aria-label={t.a11y.increase} onClick={() => setQty(i.key, i.qty + 1)}><IconPlus size={15} /></button>
                </div>
                <div className="text-accent whitespace-nowrap font-bold tabular-nums">{formatKWD(i.price * i.qty, lang)}</div>
                <button onClick={() => remove(i.key)} className="tap flex items-center justify-center text-slate-500 hover:text-rose-600" aria-label={t.a11y.remove}><IconClose size={16} /></button>
              </div>
            </li>
          ))}
        </ul>

        <aside className="rounded-2xl border border-slate-100 bg-white p-5 lg:sticky lg:top-[calc(var(--tb-stuck)+1rem)]">
          <h2 className="text-lg font-extrabold text-slate-900">{t.checkout.summary}</h2>
          <dl className="mt-4 space-y-2 text-sm">
            {/* "Subtotal", not "Total": checkout adds delivery (and any discount)
                from the server's quote, so calling this figure the total made
                the next page look like it had added a charge. */}
            <div className="flex justify-between text-slate-600">
              <dt>{t.cart.delivery}</dt>
              <dd className="text-end text-sm leading-5">{t.cart.deliveryNote}</dd>
            </div>
          </dl>
          <div className="mt-4 flex items-baseline justify-between border-t border-slate-200 pt-4">
            <span className="font-bold text-slate-800">{t.cart.subtotal}</span>
            <span className="text-accent text-xl font-extrabold tabular-nums">{formatKWD(total, lang)}</span>
          </div>
          {/* Named for what it will actually do. /checkout opens collapsed when
              the saved details are complete, and a button that says "Checkout"
              and then asks for nothing is a pleasant surprise nobody planned
              for — saying so up front is what makes it a reason to come back. */}
          <Link to="/checkout" className="btn btn-primary mt-5 w-full">
            {quick ? t.quick.cta : t.cart.checkout}
          </Link>
          {quick && <p className="mt-2 text-center text-sm text-slate-600">{t.quick.ctaHint}</p>}
          <Link to="/shop" className="mt-4 flex min-h-11 items-center justify-center text-center text-sm font-semibold text-slate-700 underline underline-offset-2">
            {t.shop.backToShop}
          </Link>
        </aside>
      </div>
    </section>
  )
}
