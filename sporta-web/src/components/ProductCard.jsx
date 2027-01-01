import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useLang } from '../i18n/LanguageContext'
import { useCart } from '../lib/cart'
import { IconBag, IconCheck, IconHeart, IconPlus, IconMinus } from './icons'
import { useWishlist } from '../lib/wishlist'
import { CATEGORIES } from '../lib/products'
import { formatKWD } from '../lib/format'
import SaleWas from './SaleTag'
import { fetchStockTable } from '../lib/stock'
import { LINE_ART, frameFit } from '../lib/productImage'
import { CARD_SIZES, copySrcSet, copyStemOf, usePhotoCopies } from '../lib/photoCopies'
import { productAlt } from '../lib/productAlt'
import { SIZE_LADDER, fitsFor } from '../lib/options'

// The grid card: photo (portrait 4:5), brand, name, price, then one row of actions (save to wishlist, add to the bag).
// The photograph carries no icons (owner, 2026-12-17), so the actions live under the price (owner, 2026-12-22: "full
// layout with price and name and brand and icons"). Ratings are deliberately gone from the grid: they were a hardcoded
// 4.8 on every product, and a grid that praises itself 20 times reads as fake.
// The order the size row draws in: the shop's ladder (S, M, L ... 5XL); anything else after it.
const sizeRank = (s) => { const i = SIZE_LADDER.indexOf(s); return i < 0 ? 99 : i }

export default function ProductCard({ product, priority = 0 }) {
  const { lang, t } = useLang()
  const { items, add, setQty } = useCart()
  const navigate = useNavigate()
  const wishlist = useWishlist()
  const saved = wishlist.has(product.slug)
  // The line above the name is the maker when the owner has tagged one, else the product's category. It never claims a
  // brand the shop has not set.
  const brandName = product.brand?.name?.en || ''   // brands are shown in English only
  const kicker = brandName || CATEGORIES.find((c) => c.id === product.category)?.name[lang] || ''
  // Focus goes into the size row when it opens and back to the button that opened it when it closes.
  const addButton = useRef(null)
  const sizeRow = useRef(null)
  const [added, setAdded] = useState(false)
  // The picture: the small copy the list names for this photograph, else the original, else a neutral plate. Nothing is shown
  // as a broken picture: a failed copy falls back to the original, and a failed original to the plate.
  const copiesReady = usePhotoCopies()
  const [photoStage, setPhotoStage] = useState(0) // 0 = copies, 1 = original, 2 = plate
  const isLocal = typeof product.image === 'string' && product.image.startsWith('/')
  const stem = copiesReady && photoStage === 0 ? copyStemOf(product.image) : null
  const srcSet = stem ? copySrcSet(stem) : undefined
  const photo = photoStage >= 2 || !product.image || (!copiesReady && isLocal) ? LINE_ART : product.image
  // A failed copy goes to the original (the same src, so the browser must be told a new step); a failed original, or one with no
  // copy in play, goes straight to the plate. (Going to 'original' when the original is already the src would never retry it.)
  const onPhotoError = () => setPhotoStage((n) => (n === 0 && srcSet ? 1 : 2))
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

  function step(next) {
    if (line) setQty(line.key, next)
  }

  useEffect(() => {
    if (picking) sizeRow.current?.querySelector('button:not(:disabled)')?.focus({ preventScroll: true })
  }, [picking])

  function closePicker() {
    setPicking(false)
    addButton.current?.focus({ preventScroll: true })
  }

  return (
    <article className="group @container flex flex-col" data-slug={product.slug}>
      <div className="relative">
        <Link
          to={`/product/${product.slug}`}
          className="relative block aspect-[4/5] overflow-hidden rounded-xl bg-sand-light"
          aria-label={product.name[lang]}
        >
          {/* The photograph fills its 4:5 box with object-cover (frameFit, see
              lib/productImage.js), so no band shows beside it. The edges of a
              square photo are cut a little. The alt is the product's own name: the
              picture is the product, and the link beside it carries the same name. */}
          <img
            src={photo}
            srcSet={srcSet}
            sizes={srcSet ? CARD_SIZES : undefined}
            onError={onPhotoError}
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
            className={`h-full w-full ${frameFit()} transition-transform duration-700 ease-out group-hover:scale-[1.06]`}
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
        </Link>

        {/* The size row lies over the foot of the photo, beside the link rather than inside it. */}
        {picking && hasSizes === true && !soldOut && (
          <div
            ref={sizeRow}
            role="group"
            aria-label={`${t.shop.pickSize} — ${product.name[lang]}`}
            onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); closePicker() } }}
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
                      onClick={() => {
                        const fitOptions = fitsFor(product)?.options?.length ?? 0
                        add(product, 1, s, fitOptions > 1 ? (fitsFor(product)?.default ?? null) : null, row?.sku ?? null)
                        closePicker()
                        setAdded(true)
                        setTimeout(() => setAdded(false), 1200)
                      }}
                      className="min-h-11 min-w-11 rounded-xl border border-ink/30 px-3 text-sm font-bold text-ink transition hover:border-brand-dark hover:text-brand-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-dark disabled:cursor-not-allowed disabled:border-ink/10 disabled:text-ink/40 disabled:line-through"
                    >
                      {s}
                    </button>
                  )
                })}
            </div>
            <button
              type="button"
              onClick={closePicker}
              className="mt-1 min-h-11 w-full text-center text-xs font-semibold text-ink/70 underline"
            >
              {t.shop.closePick}
            </button>
          </div>
        )}
      </div>

      {/* CENTRED (owner, 2026-12-18: "center price and name of products grids"): the brand, the name, the description and the
          price sit on the card's centre line, in both languages (text-align and justify-content are direction-neutral). The
          name link keeps the card's full width as its tap target (a flex column stretches it); only the words are centred. */}
      <div className="flex flex-col gap-1 pt-3 text-center">
        {/* One fixed line (New chip, then brand or category), so the names and prices of a row stay level. Letter spacing is for
            Latin only: it breaks Arabic joining. */}
        <p
          data-card-brand={brandName ? 'brand' : 'category'}
          className={`flex h-4 min-w-0 items-center justify-center gap-1.5 text-xs leading-4 ${lang === 'en' ? 'uppercase tracking-wide' : ''} ${brandName ? 'font-extrabold text-slate-800' : 'font-semibold text-slate-500'}`}
        >
          {product.is_new && !soldOut && (
            // NEW: added in the last 30 days (the API decides). Orange fill with near-black text (6.7:1), the shop's button pairing.
            // On this line, not beside the price: chip and price together are wider than a small phone's card.
            <span className="new-chip shrink-0 rounded-sm bg-brand-bright px-1.5 py-0.5 text-xs font-extrabold uppercase leading-none text-ink">{t.spec.newItem}</span>
          )}
          {product.on_sale && !soldOut && (
            // SALE (PROMOTIONS 1224): the same line as NEW, drawn the other way round (an orange outline on the dark card), so a
            // sale and a new piece never read as one thing. Only while the price is cut: a sold-out card says so instead.
            <span className="sale-chip shrink-0 rounded-sm border border-brand-bright px-1.5 py-0.5 text-xs font-extrabold uppercase leading-none text-brand-bright">{t.spec.saleItem}</span>
          )}
          <bdi className="truncate">{kicker}</bdi>
        </p>
        {/* NAME LINK 1231: on a phone and tablet the name's tap area is at least 44px tall (a one-line name was 28-32px). It is
            the link's own ::before, which extends the box without taking up room, so no card or placeholder changes height. From
            640px a mouse is precise, so the extension is off there. */}
        <Link to={`/product/${product.slug}`} className="relative -my-1.5 py-1.5 transition before:absolute before:inset-x-0 before:top-1/2 before:h-11 before:-translate-y-1/2 before:content-[''] sm:before:hidden group-hover:text-accent">
          {/* Up to two lines (three on a 320 px phone): a one-line clamp cut most names short on a phone ("Cagliari Calcio…"). A long unbroken word (a
              model code) breaks instead of running out of the card. */}
          <h3 className="line-clamp-2 @max-[9rem]:line-clamp-3 text-balance break-words text-sm font-semibold leading-[1.375] text-slate-900 [overflow-wrap:anywhere]">{product.name[lang]}</h3>
        </Link>
        {/* The one-line description shows in the large view only (index.css): in the grid view it was a sentence cut short,
            usually the name again. */}
        <p className="card-desc line-clamp-1 h-5 text-xs leading-5 text-slate-600">{product.desc[lang]}</p>
      </div>

      {/* THE FOOT: price and actions together, pushed to the bottom of the card (mt-auto). Every card of a row is as tall as its
          tallest one, so the prices and the buttons line up whether a name takes one line or two, and no card has to hold an
          empty second line. */}
      <div className="mt-auto pt-1.5">
        {/* `price` is always what the shop CHARGES — a live sale has already
            replaced it on the server. `list_price` is only ever the old,
            higher number to strike through, so a component that ignores both
            of these still shows the right money. */}
        {/* The row WRAPS (centred line by line). A product on sale carries the price and the struck list price, which can be wider
            than a phone's two-column card: unwrapped it would run out of BOTH sides, and the start side is cut off by the screen
            edge. It wraps UPWARDS (wrap-reverse): the old price goes above, and the price the shop charges stays on the bottom line,
            level with every other card of the row. */}
        <span className={`price-card ${soldOut ? 'price-card--sold' : ''} flex flex-wrap-reverse items-center justify-center gap-x-2 gap-y-0.5 text-base font-bold tabular-nums`}>
          {formatKWD(product.price, lang)}
          {/* ON SALE (PROMOTIONS 1223): the old price struck through and the cut as a tag, kept together, so on a phone's
              two-column card they wrap as one piece onto the line above the price. Beside the price, never on the
              photograph. A sold-out card keeps the struck price and drops the tag: a tag says "buy now". */}
          {product.on_sale && <SaleWas list={product.list_price} price={product.price} tag={!soldOut} />}
        </span>

        <div className="flex gap-1.5 pt-2.5">
        {/* A very narrow card holding a counter has no room for the heart too; it returns when the line leaves the bag. */}
        <button
          type="button"
          onClick={() => wishlist.toggle(product.slug)}
          aria-pressed={saved}
          aria-label={`${t.a11y.saveWishlist} — ${product.name[lang]}`}
          data-card-save
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl card-control transition active:scale-95 ${saved ? 'card-control--on' : ''} ${qty > 0 && !soldOut ? '@max-[10.5rem]:hidden' : ''}`}
        >
          <IconHeart size={20} filled={saved} />
        </button>

        {qty > 0 && !soldOut ? (
          // The quantity counter of an accessory already in the bag takes the add button's place.
          <span className="flex h-11 min-w-0 flex-1 items-center justify-between rounded-xl card-control">
            <button
              type="button"
              onClick={() => step(qty - 1)}
              aria-label={`${t.a11y.decrease} — ${product.name[lang]}`}
              className="flex h-11 w-11 items-center justify-center rounded-xl hover:text-brand-dark"
            >
              <IconMinus size={16} />
            </button>
            <span className="min-w-6 text-center text-sm font-bold tabular-nums" aria-live="polite">{qty}</span>
            <button
              type="button"
              onClick={() => step(qty + 1)}
              aria-label={`${t.a11y.increase} — ${product.name[lang]}`}
              className="flex h-11 w-11 items-center justify-center rounded-xl hover:text-brand-dark"
            >
              <IconPlus size={16} />
            </button>
          </span>
        ) : (
          <button
            ref={addButton}
            type="button"
            onClick={quickAdd}
            disabled={soldOut}
            aria-expanded={hasSizes === true && !soldOut ? picking : undefined}
            data-card-add
            // The label says what the tap will DO. On a garment that is "choose a
            // size", because that is what happens — a button labelled "add" that
            // does something else is the kind of thing a screen-reader user cannot forgive.
            aria-label={
              soldOut
                ? `${t.spec.soldOut} — ${product.name[lang]}`
                : `${hasSizes === false ? t.assistant.addToBag : t.assistant.chooseSize} — ${product.name[lang]}`
            }
            className={`flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl px-1 @max-[9rem]:px-0 text-xs font-bold sm:text-sm transition active:scale-[0.98] ${
              soldOut
                ? 'card-control text-slate-500'
                : added
                  ? 'border border-emerald-500 bg-emerald-500 text-ink'
                  : 'card-control card-control--add'
            }`}
          >
            {!soldOut && (added ? <IconCheck size={16} /> : <IconBag size={16} className="card-control__icon shrink-0 @max-[10rem]:hidden" />)}
            <span className="truncate">
              {soldOut ? t.spec.soldOut : hasSizes === false ? t.assistant.addToBag : t.assistant.chooseSize}
            </span>
          </button>
        )}
        </div>
      </div>
    </article>
  )
}
