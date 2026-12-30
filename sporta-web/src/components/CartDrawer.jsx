import { useRef } from 'react'
import { useDialog } from '../lib/useDialog'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useLang } from '../i18n/LanguageContext'
import { optionLine } from '../lib/options'
import { canQuickCheckout, loadDelivery } from '../lib/delivery'
import { useCart } from '../lib/cart'
import { formatKWD } from '../lib/format'
import { LINE_ART, photoFit } from '../lib/productImage'
import { IconClose, IconPlus, IconMinus, IconBag, IconLock, IconTrash } from './icons'
import SaleWas from './SaleTag'
import FreeDelivery from './FreeDelivery'
import SumRows, { Wait } from './OrderSums'
import { useBagQuote, useHeldRows, useLivePrices, bagSavings, lineSale } from '../lib/useBagQuote'

// Slide-in bag. Lets shoppers review/edit and reach checkout without leaving
// the page they're browsing — removes a full navigation from the funnel.
export default function CartDrawer({ open, onClose }) {
  const { lang, t } = useLang()
  const { items, setQty, remove, total } = useCart()
  // PROMOTIONS 1223: the server's own figures for this bag and the live prices, asked only while the drawer is open (it
  // is mounted on every page, closed).
  const { quote, waiting, free } = useBagQuote(items, { enabled: open })
  const catalogue = useLivePrices({ enabled: open, quote, items })
  const saved = bagSavings(items, catalogue, quote)
  const held = useHeldRows(items, quote, saved, free)

  // inert when closed, focus trapped when open, focus restored to the bag
  // button on close. See lib/useDialog.js — this drawer is the reason it exists:
  // it stays mounted to slide, so its buttons were live tab stops 44 and 45 of
  // 46 on the homepage while it was invisible.
  const panel = useRef(null)
  useDialog({ open, onClose, containerRef: panel })

  // Rendered into <body>, not in place.
  //
  // CartDrawer is mounted inside <header>, and the header carries a
  // backdrop-blur. A backdrop-filter makes an element the containing block for
  // its position:fixed descendants, so "fixed inset-y-0" resolved against the
  // 127px-tall header instead of the viewport. Two bugs followed:
  //   - the drawer collapsed to header height (the `height:100dvh` rule in
  //     index.css was a patch over this symptom);
  //   - closed, it sat one width outside the header's box and counted as page
  //     overflow. In RTL that is the left side, which pushed the entire Arabic
  //     page 448px right and left a beige band down every page.
  // A portal moves it out from under the blur, where `fixed` means what it
  // says and an off-canvas element contributes no document overflow.
  return createPortal(
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        className={`fixed inset-0 z-40 bg-ink/60 backdrop-blur-sm transition-opacity duration-300 ${
          open ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
        aria-hidden
      />
      <aside
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={t.cart.title}
        className={`cart-drawer fixed inset-y-0 end-0 z-50 flex w-full max-w-md flex-col bg-white shadow-2xl transition-transform duration-300 ease-out ${
          open ? 'translate-x-0' : 'pointer-events-none translate-x-full rtl:-translate-x-full'
        }`}
      >
        <header className="flex items-center justify-between border-b border-black/10 px-6 py-5 pt-[calc(1.25rem+var(--sa-top))]">
          <h2 className="text-xl font-extrabold text-slate-900">{t.cart.title}</h2>
          <button onClick={onClose} aria-label={t.a11y.close} className="tap grid h-11 w-11 place-items-center text-slate-400 hover:text-slate-700">
            <IconClose size={24} />
          </button>
        </header>

        {items.length === 0 ? (
          /* Empty state */
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
            <IconBag size={56} className="text-slate-300" />
            <p className="text-slate-500">{t.cart.empty}</p>
            <Link to="/shop" onClick={onClose} className="btn btn-primary">
              {t.shop.backToShop}
            </Link>
          </div>
        ) : (
          <>
            {/* THE LINES. Each line is two rows: the photograph beside the name, the options and the price of one piece;
                then how many, the bin, and what the line comes to. As one row (photograph, words, total) the line needed
                356px of a 320px phone's 272, and the total stood past the screen's edge, cut to "KW". The total has a row
                with room for it now, at every width, and a narrow phone's gutter is 16px. */}
            <ul data-drawer-lines className="flex-1 divide-y divide-black/5 overflow-y-auto px-4 min-[360px]:px-6">
              {items.map((i) => (
                <li key={i.key} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-4 gap-y-2 py-4" data-drawer-line>
                  {/* Decorative: the name is printed in the row beside the photo. */}
                  <img
                    src={i.image || LINE_ART}
                    alt=""
                    width="72"
                    height="72"
                    loading="lazy"
                    decoding="async"
                    className={`h-18 w-18 rounded-xl bg-sand-light ${photoFit(i.image)}`}
                  />
                  <div className="min-w-0">
                    <p className="break-words font-bold text-slate-900">{i.name[lang]}</p>
                    {/* The size and the fit have a line of their own, as on the bag page (they trailed the sale tag). */}
                    {optionLine(i, lang) && <p className="mt-0.5 text-sm font-semibold text-slate-700">{optionLine(i, lang)}</p>}
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-slate-500">
                      <span className="tabular-nums">{formatKWD(i.price, lang)}</span>
                      {lineSale(i, catalogue) && <SaleWas list={lineSale(i, catalogue).list} price={i.price} wasClassName="text-xs font-semibold" />}
                    </p>
                    {i.sku && <p className="mt-0.5 font-mono text-xs text-slate-500" data-item-code>{i.sku}</p>}
                  </div>
                  <div className="col-span-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <div className="flex items-center rounded-full border border-black/15 text-slate-900">
                      <button type="button" className="flex min-h-11 min-w-11 items-center justify-center px-3 text-slate-700 hover:text-brand-dark" aria-label={`${t.a11y.decrease} — ${i.name[lang]}`} onClick={() => setQty(i.key, i.qty - 1)}><IconMinus size={16} /></button>
                      <span className="w-7 text-center text-sm font-bold tabular-nums text-slate-900">{i.qty}</span>
                      <button type="button" className="flex min-h-11 min-w-11 items-center justify-center px-3 text-slate-700 hover:text-brand-dark" aria-label={`${t.a11y.increase} — ${i.name[lang]}`} onClick={() => setQty(i.key, i.qty + 1)}><IconPlus size={16} /></button>
                    </div>
                    {/* 44px to the finger: this was a bare 15px cross, the smallest target in the shop. */}
                    <button type="button" onClick={() => remove(i.key)} aria-label={`${t.a11y.remove} — ${i.name[lang]}`} className="flex h-11 w-11 flex-none items-center justify-center text-slate-400 hover:text-brand-bright">
                      <IconTrash size={20} />
                    </button>
                    <span className="text-accent amount ms-auto font-extrabold tabular-nums" data-drawer-line-total>{formatKWD(i.price * i.qty, lang)}</span>
                  </div>
                </li>
              ))}
            </ul>

            <footer className="pb-[calc(1rem+var(--sa-bottom))] border-t border-black/10 px-6 py-5" data-drawer-summary aria-busy={waiting || undefined}>
              {/* How far the bag is from free delivery, then what it comes to. The figures are the server's for the bag
                  that is in the drawer (delivery and any automatic discount included, as the checkout will show them);
                  while the answer is on its way they are place holders, and if the server cannot answer the drawer shows
                  the sum of its lines under the name "Subtotal" (components/OrderSums.jsx). */}
              <FreeDelivery free={free} className="mb-4" />
              {(quote || waiting) && (
                <dl className="mb-2 space-y-1 text-sm text-slate-600">
                  <SumRows quote={quote} waiting={waiting} held={held} total={total} saved={saved} mark="drawer" subtotal={false} discounts={false} />
                </dl>
              )}
              <div className="flex items-center justify-between gap-3 text-lg font-extrabold">
                <span>{quote || waiting ? t.cart.total : t.cart.subtotal}</span>
                <span className="text-accent amount tabular-nums" data-drawer-total>
                  {quote ? formatKWD(quote.total, lang) : waiting ? <Wait w="6rem" /> : formatKWD(total, lang)}
                </span>
              </div>
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500"><IconLock size={16} /> {t.trust.pay}</p>
              <Link to="/checkout" onClick={onClose} className="btn btn-primary mt-4 w-full">
                {canQuickCheckout(loadDelivery()) ? t.quick.cta : t.cart.checkout}
              </Link>
              <Link
                to="/shop"
                onClick={onClose}
                className="mt-1 flex min-h-11 items-center justify-center text-center text-sm font-semibold text-slate-500 hover:text-brand-bright"
              >
                {t.shop.backToShop}
              </Link>
            </footer>
          </>
        )}
      </aside>
    </>,
    document.body,
  )
}
