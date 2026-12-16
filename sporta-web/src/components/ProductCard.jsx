import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useLang } from '../i18n/LanguageContext'
import { useCart } from '../lib/cart'
import { useWishlist } from '../lib/wishlist'
import { IconHeart, IconCheck, IconPlus, IconMinus } from './icons'
import { formatKWD } from '../lib/format'
import { discountPercent } from '../lib/discount'
import { fetchStockTable } from '../lib/stock'
import { photoFit } from '../lib/productImage'
import { productAlt } from '../lib/productAlt'
import { SIZE_LADDER, fitsFor } from '../lib/options'

// Modern retail grid card (Gymshark-style): the photo IS the card — portrait
// 4:5, no border, no shadow, no white box. Everything interactive lives as an
// overlay on the image; below it just name, description and price on the page
// canvas. Ratings are deliberately gone from the grid: they were a hardcoded
// 4.8 on every product, and a grid that praises itself 20 times reads as fake.
// The order the size row draws in: the shop's ladder (S, M, L ... 5XL); anything else after it.
const sizeRank = (s) => { const i = SIZE_LADDER.indexOf(s); return i < 0 ? 99 : i }

export default function ProductCard({ product, priority = 0 }) {
  const { lang, t } = useLang()
  const { items, add, setQty } = useCart()
  const { has, toggle } = useWishlist()
  const navigate = useNavigate()
  const [added, setAdded] = useState(false)
  // The size row a garment's + opens on the card (see quickAdd). Closed by Close, Escape, a size, or leaving the card.
  const [picking, setPicking] = useState(false)
  // undefined = not looked up yet, null = the table is unavailable.
  const [sizes, setSizes] = useState(undefined)

  // One shared, cached request for the whole stock table — twelve cards
  // mounting together make one call, and the product page has usually warmed
  // it already. Deliberately not blocking the render: the card draws from the
  // catalogue immediately and this only ever refines it.
  useEffect(() => {
    let live = true
    fetchStockTable()
      .then((table) => { if (live) setSizes(table ? (table[product.slug] ?? {}) : null) })
      .catch(() => { if (live) setSizes(null) })
    return () => { live = false }
  }, [product.slug])

  // Does this product come in sizes? An accessory has no variant rows, so an
  // EMPTY map is a real answer meaning "no sizes" — which is why {} must not be
  // read as "unknown". null here is genuinely unknown.
  const hasSizes = sizes ? Object.keys(sizes).length > 0 : null

  // Every size out of stock. Only ever true for a product we HAVE rows for, so
  // an accessory is never marked sold out on the strength of no evidence.
  const soldOut = hasSizes === true
    && Object.values(sizes).every((r) => !r?.inStock && !(Number(r?.stock) > 0))

  // The discount badge: the cut as a percentage, shown only while the server
  // says the sale is live (on_sale). Null when there is nothing honest to show.
  const discountPct = product.on_sale ? discountPercent(product.list_price, product.price) : null

  // WHY THIS BUTTON SOMETIMES NAVIGATES INSTEAD OF ADDING.
  //
  // It used to call add(product) with no size, always. The server refuses a
  // size-less line for anything that HAS sizes — `size_required_<slug>` — so
  // tapping + on a garment built a bag that checkout would not accept, and the
  // checkout has no size picker to fix it with. The shopper met a generic
  // failure at the last step of buying.
  //
  // A garment therefore goes to the product page to choose a size, which is
  // what every retail grid does with quick-add. An accessory still adds in one
  // tap, because for it there is nothing to choose.
  //
  // UNKNOWN COUNTS AS SIZED. If the stock table did not load we cannot tell a
  // jacket from a cap, and the two mistakes are not equal: navigating costs an
  // accessory buyer one extra tap, while adding costs a garment buyer their
  // order at the checkout.
  // A garment whose sizes are known and that has one fit now opens a size row ON the card: the shopper picks a size and
  // it goes straight into the bag with that size and its SKU, as the product page would add it. Anything else still
  // goes to the product page (unknown sizes, or a garment with a fit to choose, which the card cannot ask for).
  function quickAdd(e) {
    e.preventDefault()
    if (soldOut) return
    // A sized garment opens the size row whatever its fit count. With several fits the row adds the product page's own
    // default fit (fitsFor(product).default), so the line is what the product page would have added without a fit change.
    if (hasSizes === true) { setPicking((p) => !p); return }
    if (hasSizes !== false) { navigate(`/product/${product.slug}`); return }
    add(product)
    setAdded(true)
    setTimeout(() => setAdded(false), 1200)
  }

  // THE QUANTITY COUNTER. An accessory has no size, so its one cart line is the
  // line with this slug and no size or fit. Once it is in the bag the + becomes
  // a − n + counter that edits that same line, so the number on the card is the
  // number the cart and checkout will charge. Removing the last one returns the
  // card to the plain + (setQty to 0 drops the line).
  const line = hasSizes === false
    ? items.find((i) => i.slug === product.slug && !i.size && !i.fit)
    : undefined
  const qty = line?.qty ?? 0

  // Inside the card's <Link>, so every counter tap stops the navigation.
  function step(e, next) {
    e.preventDefault()
    e.stopPropagation()
    if (line) setQty(line.key, next)
  }

  return (
    <article className="group flex flex-col">
      <Link
        to={`/product/${product.slug}`}
        className="relative block aspect-[4/5] overflow-hidden rounded-xl bg-sand-light"
        aria-label={product.name[lang]}
      >
        {/* The photograph fits its 4:5 box with object-contain (see
            lib/productImage.js), so the whole garment is in frame and any gap
            is the beige token behind it. The alt is the product's own name: the
            picture is the product, and the link beside it carries the same name. */}
        <img
          src={product.image}
          alt={productAlt(product, lang)}
          // The first cards of a page are what the shopper sees without scrolling: they load at once (priority 1), the very
          // first ones with a high fetch priority (priority 2). Every other card stays lazy.
          loading={priority ? 'eager' : 'lazy'}
          fetchpriority={priority > 1 ? 'high' : undefined}
          // decoding="async" keeps the decode off the main thread. Without it a
          // card entering the viewport decoded during the scroll frame, and the
          // shop page's worst frame under 4x CPU throttling was 58 ms.
          decoding="async"
          // 600x750 to match the aspect-[4/5] box. At 600x600 the declared
          // intrinsic ratio contradicted the CSS one — harmless while the
          // container reserves the space, and wrong the moment it does not.
          width="600"
          height="750"
          className={`h-full w-full ${photoFit(product.image)} transition-transform duration-700 ease-out group-hover:scale-[1.06]`}
        />

        {/* SOLD OUT — a veil on the photo, never a change in the card's box,
            so arriving after the first paint moves nothing on the page. */}
        {soldOut && (
          <>
            <span className="absolute inset-0 bg-white/55" aria-hidden="true" />
            <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 bg-ink/85 py-1.5 text-center text-xs font-bold uppercase tracking-widest text-white">
              {t.spec.soldOut}
            </span>
          </>
        )}

        {product.badge && !soldOut && (
          <span className="absolute start-2.5 top-2.5 rounded-lg bg-brand px-2 py-1 text-xs font-bold uppercase tracking-wide text-ink">
            {product.badge[lang]}
          </span>
        )}

        {/* DISCOUNT badge, bottom-start of the photo so it never meets the
            brand badge (top-start) or the wishlist heart (top-end). Dark
            pill with white text (about 17:1 on the #171A1E ink), and it reads as a
            price cut, not as the orange "New" style. aria-hidden: the price
            sentence below already tells a screen reader the old and new price. */}
        {discountPct !== null && !soldOut && (
          <span
            aria-hidden="true"
            className="absolute start-2.5 bottom-2.5 rounded-lg bg-ink px-2 py-1 text-xs font-bold tabular-nums text-white"
          >
            -{discountPct}%
          </span>
        )}

        {/* Wishlist — hover-reveal on pointer screens, always visible where
            there is no hover to reveal it. */}
        <button
          type="button"
          onClick={(e) => { e.preventDefault(); toggle(product.slug) }}
          aria-label={t.a11y.saveWishlist}
          aria-pressed={has(product.slug)}
          className={`absolute end-2 top-2 flex h-11 w-11 items-center justify-center rounded-full bg-white/95 shadow-sm backdrop-blur transition hover:text-brand focus-visible:opacity-100 ${
            has(product.slug)
              ? 'text-brand opacity-100'
              : 'text-slate-600 lg:opacity-0 lg:group-hover:opacity-100'
          }`}
        >
          <IconHeart size={17} filled={has(product.slug)} />
        </button>

        {/* Quantity counter for an accessory already in the bag. Same 44px
            targets as the rest of the card; sits where the + sits. */}
        {qty > 0 && !soldOut && (
          <span
            className="absolute bottom-2 end-2 flex h-11 items-center rounded-full bg-white/95 text-ink shadow-md backdrop-blur"
            onClick={(e) => { e.preventDefault(); e.stopPropagation() }}
          >
            <button
              type="button"
              onClick={(e) => step(e, qty - 1)}
              aria-label={`${t.a11y.decrease} — ${product.name[lang]}`}
              className="flex h-11 w-11 items-center justify-center rounded-full hover:text-brand"
            >
              <IconMinus size={16} />
            </button>
            <span className="min-w-6 text-center text-sm font-bold tabular-nums" aria-live="polite">{qty}</span>
            <button
              type="button"
              onClick={(e) => step(e, qty + 1)}
              aria-label={`${t.a11y.increase} — ${product.name[lang]}`}
              className="flex h-11 w-11 items-center justify-center rounded-full hover:text-brand"
            >
              <IconPlus size={16} />
            </button>
          </span>
        )}

        {/* Quick add — the circular "+" every modern sports-retail grid uses.
            Sits on the photo so the text block below stays quiet. Hidden
            once an accessory is in the bag, when the counter takes its place. */}
        <button
          type="button"
          onClick={quickAdd}
          disabled={soldOut}
          // The label says what the tap will DO. On a garment that is "choose a
          // size", because that is where it goes — a button labelled "add" that
          // navigates is the kind of thing a screen-reader user cannot forgive.
          aria-label={
            soldOut
              ? `${t.spec.soldOut} — ${product.name[lang]}`
              : `${hasSizes === false ? t.shop.add : t.assistant.chooseSize} — ${product.name[lang]}`
          }
          className={`absolute bottom-2 end-2 flex h-11 w-11 items-center justify-center rounded-full shadow-md transition focus-visible:opacity-100 ${
            soldOut || qty > 0
              ? 'hidden'
              : added
                ? 'bg-emerald-500 text-white opacity-100'
                : 'bg-white/95 text-ink backdrop-blur hover:bg-brand hover:text-ink lg:translate-y-1 lg:opacity-0 lg:group-hover:translate-y-0 lg:group-hover:opacity-100'
          }`}
        >
          {added ? <IconCheck size={18} /> : <IconPlus size={18} />}
        </button>
        {picking && hasSizes === true && !soldOut && (
          <div
            role="group"
            aria-label={`${t.shop.pickSize} — ${product.name[lang]}`}
            onClick={(e) => { e.preventDefault(); e.stopPropagation() }}
            onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setPicking(false) } }}
            className="absolute inset-x-2 bottom-2 z-10 rounded-2xl bg-white/95 p-2 shadow-md backdrop-blur"
          >
            <div className="flex flex-wrap justify-center gap-1.5">
              {Object.keys(sizes)
                .sort((a, b) => sizeRank(a) - sizeRank(b))
                .map((s) => {
                  const row = sizes[s]
                  const inStock = !!row?.inStock || Number(row?.stock) > 0
                  return (
                    <button
                      key={s}
                      type="button"
                      disabled={!inStock}
                      onClick={(e) => {
                        e.preventDefault(); e.stopPropagation()
                        const fitOptions = fitsFor(product)?.options?.length ?? 0
                        add(product, 1, s, fitOptions > 1 ? (fitsFor(product)?.default ?? null) : null, row?.sku ?? null)
                        setPicking(false)
                        setAdded(true)
                        setTimeout(() => setAdded(false), 1200)
                      }}
                      className="min-h-11 min-w-11 rounded-full border border-slate-300 px-3 text-sm font-bold text-ink transition hover:border-brand hover:text-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:border-slate-200 disabled:text-slate-400 disabled:line-through"
                    >
                      {s}
                    </button>
                  )
                })}
            </div>
            <button
              type="button"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); setPicking(false) }}
              className="mt-1 min-h-11 w-full text-center text-xs font-semibold text-slate-600 underline"
            >
              {t.shop.closePick}
            </button>
          </div>
        )}
      </Link>

      <div className="flex flex-col gap-0.5 pt-3">
        <Link to={`/product/${product.slug}`} className="-my-1.5 py-1.5 transition group-hover:text-accent">
          <h3 className="line-clamp-1 text-sm font-semibold text-slate-900">{product.name[lang]}</h3>
        </Link>
        <p className="line-clamp-1 text-xs text-slate-600">{product.desc[lang]}</p>
        {/* `price` is always what the shop CHARGES — a live sale has already
            replaced it on the server. `list_price` is only ever the old,
            higher number to strike through, so a component that ignores both
            of these still shows the right money. */}
        <span className="price-card flex items-baseline gap-2 pt-0.5 text-sm font-bold tabular-nums">
          {formatKWD(product.price, lang)}
          {product.on_sale && (
            <>
              <s className="text-xs font-semibold text-slate-400">
                {formatKWD(product.list_price, lang)}
              </s>
              {/* The percentage is the thing a shopper actually reads, and
                  screen readers get the whole sentence rather than "-25%"
                  floating with no referent. */}
              <span className="sr-only">
                {formatKWD(product.list_price, lang)} → {formatKWD(product.price, lang)}
              </span>
            </>
          )}
        </span>
      </div>
    </article>
  )
}
