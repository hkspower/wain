import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLang } from '../i18n/LanguageContext'
import { optionLine } from '../lib/options'
import { canQuickCheckout, loadDelivery } from '../lib/delivery'
import { useCart } from '../lib/cart'
import { fetchStockTable } from '../lib/stock'
import { formatKWD } from '../lib/format'
import { LINE_ART, photoFit } from '../lib/productImage'
import { IconPlus, IconMinus, IconTrash } from '../components/icons'
import { usePageMeta } from '../lib/seo'
import CheckoutSteps from '../components/CheckoutSteps'
import SaleWas from '../components/SaleTag'
import FreeDelivery from '../components/FreeDelivery'
import { useBagQuote, useLivePrices, bagSavings, lineSale } from '../lib/useBagQuote'

// The empty-line artwork (a bag saved before a product had a photograph) and
// the photograph fit rule are defined once in lib/productImage.js, with the
// reason, so the cart page, the bag drawer and the checkout agree.
// The order the shop lists sizes in (the same ladder as the product page and the card's size row).
const SIZE_ORDER = ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', 'ONE']
const sizeRank = (s) => { const i = SIZE_ORDER.indexOf(s); return i < 0 ? 99 : i }

export default function Cart() {
  const { lang, t } = useLang()
  const { items, setQty, changeLine, remove, total } = useCart()
  // PROMOTIONS 1223. What the bag costs as the SERVER says it (the delivery fee, any automatic discount, how far it is
  // from free delivery), and the live product list, for the sale on each line and so the stored prices follow the shop.
  const { quote, waiting, free } = useBagQuote(items)
  const catalogue = useLivePrices()
  const saved = bagSavings(items, catalogue, quote)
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
            <li key={i.key} className="relative grid grid-cols-[5rem_minmax(0,1fr)] gap-x-4 gap-y-3 rounded-2xl border border-slate-100 bg-white p-4 sm:grid-cols-[6rem_minmax(0,1fr)_auto] sm:items-center">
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
                {/* On a phone the remove button stands in the card's top corner (see below), and the name keeps clear of it. */}
                <h3 className="break-words pe-9 font-bold leading-snug text-slate-800 sm:pe-0">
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
                {/* The price of one piece. On sale: the old price struck through and the cut, as on the product's card. */}
                <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-slate-600" data-line-unit>
                  <span className="tabular-nums">{formatKWD(i.price, lang)}</span>
                  {lineSale(i, catalogue) && <SaleWas list={lineSale(i, catalogue).list} price={i.price} wasClassName="text-xs font-semibold" />}
                </p>
              </div>
              {/* THE BOTTOM ROW: how many, and what the line comes to. The remove button used to share this row, and on a
                  320px phone the three did not fit: the button stood 12px past the screen's edge and the page scrolled
                  sideways. It stands in the card's top corner on a phone now, and in this column from 640px as before. */}
              <div className="col-span-2 flex items-center justify-between gap-3 border-t border-slate-100 pt-3 sm:col-span-1 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
                <div className="flex items-center rounded-full border border-slate-200">
                  <button type="button" className="flex min-h-11 min-w-11 items-center justify-center px-3 text-slate-700 hover:text-accent" aria-label={`${t.a11y.decrease} — ${i.name[lang]}`} onClick={() => setQty(i.key, i.qty - 1)}><IconMinus size={16} /></button>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="1"
                    max="99"
                    value={i.qty}
                    onChange={(e) => typedQty(i, e.target.value)}
                    aria-label={`${t.invoice.qty} — ${i.name[lang]}`}
                    className="w-12 bg-transparent text-center font-semibold tabular-nums [appearance:textfield] focus-visible:outline-2 focus-visible:outline-brand-dark sm:w-14"
                  />
                  <button type="button" className="flex min-h-11 min-w-11 items-center justify-center px-3 text-slate-700 hover:text-accent" aria-label={`${t.a11y.increase} — ${i.name[lang]}`} onClick={() => setQty(i.key, i.qty + 1)}><IconPlus size={16} /></button>
                </div>
                <div className="text-accent whitespace-nowrap font-bold tabular-nums" data-line-total>{formatKWD(i.price * i.qty, lang)}</div>
                <button
                  type="button"
                  onClick={() => remove(i.key)}
                  className="tap absolute end-1 top-1 flex h-11 w-11 items-center justify-center text-slate-500 hover:text-brand-bright sm:static"
                  aria-label={`${t.a11y.remove} — ${i.name[lang]}`}
                >
                  <IconTrash size={20} />
                </button>
              </div>
            </li>
          ))}
        </ul>

        <aside className="rounded-2xl border border-slate-100 bg-white p-5 lg:sticky lg:top-[calc(var(--tb-stuck)+1rem)]" data-bag-summary>
          <h2 className="text-lg font-extrabold text-slate-900">{t.checkout.summary}</h2>
          {/* WHAT THE BAG COMES TO, AS THE CHECKOUT WILL SHOW IT (PROMOTIONS 1223). These rows are the server's answer to
              the question the checkout asks (lib/useBagQuote.js): the subtotal, every automatic discount by its name, the
              delivery fee or "Free", and the total. The bag used to show one figure of its own and a sentence saying the
              rest would be worked out later, so the fee and the free-delivery amount were first met on the last page.
              While the server has not answered, the rows keep their places and the delivery figure waits; if it cannot
              answer, the bag says what it said before. A typed code is still for the checkout. */}
          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between gap-3 text-slate-600">
              <dt>{t.cart.subtotal}</dt>
              <dd className="amount tabular-nums" data-bag-subtotal>{formatKWD(quote ? quote.subtotal : total, lang)}</dd>
            </div>
            {(quote?.applied ?? []).map((a, n) => (
              <div key={n} className="sale-save flex justify-between gap-3 font-semibold" data-bag-discount>
                <dt className="min-w-0 break-words">{a.label}</dt>
                <dd className="amount tabular-nums">{formatKWD(-a.amount, lang)}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-3 text-slate-600">
              <dt>{t.cart.delivery}</dt>
              <dd className="amount text-end tabular-nums" data-bag-delivery>
                {quote
                  ? (quote.delivery > 0 ? formatKWD(quote.delivery, lang) : <span className="sale-save font-semibold">{t.promo.free}</span>)
                  : waiting ? <span className="skeleton inline-block h-4 w-16 rounded align-middle" aria-hidden="true" /> : t.promo.atCheckout}
              </dd>
            </div>
          </dl>
          <FreeDelivery free={free} className="mt-4" />
          {saved > 0 && (
            <p className="sale-save mt-4 flex justify-between gap-3 text-sm font-semibold" data-bag-saved>
              <span>{t.promo.save}</span>
              <span className="tabular-nums">{formatKWD(saved, lang)}</span>
            </p>
          )}
          <div className="mt-4 flex items-baseline justify-between border-t border-slate-200 pt-4">
            {/* The total once the server has priced the bag with delivery; until then, and if it cannot, the subtotal
                under its own name: calling that figure the total made the next page look like it had added a charge. */}
            <span className="font-bold text-slate-800">{quote ? t.cart.total : t.cart.subtotal}</span>
            <span className="text-accent text-xl font-extrabold tabular-nums" data-bag-total>{formatKWD(quote ? quote.total : total, lang)}</span>
          </div>
          <p className="mt-2 text-sm text-slate-600">{quote ? t.promo.codeHint : t.cart.deliveryNote}</p>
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
