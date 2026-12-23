import { useEffect, useMemo, useState } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { useLang } from '../i18n/LanguageContext'
import { getProduct, loadProducts, productImages, PRODUCTS, SIZES_FOR } from '../lib/products'
import { useCart } from '../lib/cart'
import { useWishlist } from '../lib/wishlist'
import { formatKWD, formatServerDate } from '../lib/format'
import SaleWas from '../components/SaleTag'
import { discountPercent } from '../lib/discount'
import { usePageMeta, productJsonLd, breadcrumbJsonLd, graph, absolutePhotoUrl } from '../lib/seo'
import ProductCard from '../components/ProductCard'
import ProductGrid from '../components/ProductGrid'
import SizeGuide from '../components/SizeGuide'
import AhedSpec from '../components/AhedSpec'
import { fabricText } from '../lib/fabric'
import ProductGallery from '../components/ProductGallery'
import BrandPlate from '../components/BrandPlate'
import { OptionBox, Chip, ChipRow, ColourSwatches } from '../components/OptionBox'
import { SIZE_LADDER, normalizeSize, fitsFor, fitLabel } from '../lib/options'
import { colourwaysOf } from '../lib/colourways'
import { ahedDetail, AHED_PRODUCTS } from '../lib/ahed'
import { fetchStockTable, fetchStock, LOW_STOCK_AT } from '../lib/stock'
import { IconTruck, IconLock, IconReturn, IconPlus, IconMinus, IconHeart, IconRuler } from '../components/icons'

// THE SEARCH SNIPPET, not the shopper's description. Products carry a one-line
// description of 18–25 characters, which Google shows as the whole snippet and
// which says nothing a searcher would type. Below 70 characters the product's
// name is kept and the shop's own line is appended, so a result always says what
// it is and where it is sold. The page's visible description is unchanged.
const META_DESCRIPTION_MIN = 70
export function productMetaDescription(product, lang, t) {
  const own = (product.desc?.[lang] ?? '').trim()
  if (own.length >= META_DESCRIPTION_MIN) return own
  return `${product.name[lang]} — ${t.seo.productFallback}`
}

export default function ProductDetail() {
  const { slug } = useParams()
  const { lang, t } = useLang()
  const { add } = useCart()
  const wishlist = useWishlist()
  const navigate = useNavigate()
  const [qty, setQty] = useState(1)
  const [size, setSize] = useState(null)
  const [sizeErr, setSizeErr] = useState(false)
  const [fit, setFit] = useState(null)
  const [guideOpen, setGuideOpen] = useState(false)
  const shipped = getProduct(slug)
  // The LIVE price, when the shop has one.
  //
  // The page renders on the shipped catalogue first — same reasoning as the
  // stock below: waiting on a database to draw anything is a slower page for
  // every visitor. But the price is not decoration. Checkout charges what the
  // products table says, so a page that only ever showed the bundled price
  // would advertise 10.000 for something that rings up at 7.500 the moment a
  // sale is on, and the shopper meets the difference at the last step.
  const [live, setLive] = useState(null)
  // `ready` is the difference between "there is no such product" and "we have
  // not looked yet". Without it a product that exists only in the database
  // flashed "product not found" for the length of one request before rendering
  // — and a crawler, which does not wait, would have indexed the not-found.
  const [ready, setReady] = useState(false)
  // The catalogue the shop is selling from (the live list, or the bundled one only when the API cannot be read).
  // The related products are taken from it, so a link never points at a product the shop has taken off.
  const [catalogue, setCatalogue] = useState(null)
  // Which sizes every product has: the same one shared request the cards below make.
  const [stockTable, setStockTable] = useState(null)
  useEffect(() => {
    let on = true
    fetchStockTable().then((m) => on && setStockTable(m), () => {})
    return () => { on = false }
  }, [])
  useEffect(() => {
    let alive = true
    setLive(null)
    setReady(false)
    loadProducts()
      .then((all) => { if (alive) { setCatalogue(all); setLive(all.find((p) => p.slug === slug) ?? null) } })
      .catch(() => {})
      .finally(() => { if (alive) setReady(true) })
    return () => { alive = false }
  }, [slug])
  // Only the price fields — and the brand — are taken from the server.
  // Everything else, the images and the copy and the AHED detail, stays with
  // the shipped record, which is richer than the table and does not change
  // under the reader.
  //
  // The brand and the extra photographs are on this list because they exist
  // ONLY in the database: the bundled catalogue has neither field and never
  // will, since both are things the owner sets in /backends. Left off, the
  // plate silently showed no maker and the gallery silently showed one picture,
  // no matter what was saved. THIS MERGE IS WHERE A SERVER-ONLY COLUMN GOES TO
  // BE FORGOTTEN — anything added to the products table that the page must
  // render has to be named here too.
  // A PRODUCT MAY EXIST IN ONLY ONE OF THE TWO PLACES, and both cases are real.
  //
  //   in the bundle only  — the shipped catalogue is richer (copy, AHED detail)
  //                         and the database has not been imported yet
  //   in the database only — the owner added it in /backends, which is the case
  //                         that used to answer "product not found" at its own
  //                         URL while the admin showed it saved
  //
  // So the bundled record is the base when there is one, the live row otherwise,
  // and the live values that the bundle cannot know always win.
  const base = shipped ?? live
  const product = base && {
    ...base,
    ...(live
      ? { price: live.price, list_price: live.list_price, on_sale: live.on_sale, sale_ends_at: live.sale_ends_at,
          brand: live.brand, images: live.images, fabric: live.fabric,
          // The live photograph is the first one. The bundled record's `image`
          // is the gradient placeholder, and keeping it here put the placeholder
          // in front of the real photos as the first slide of the gallery.
          ...(typeof live.image === 'string' && live.image && !live.image.startsWith('data:')
            ? { image: live.image } : {}) }
      : {}),
  }
  const ahed = ahedDetail(slug)
  // The Kuwait calendar day a live sale ends on, when the server sends one.
  const saleEnds = product?.on_sale && product.sale_ends_at ? formatServerDate(product.sale_ends_at, lang, '') : ''
  const [stock, setStock] = useState(null) // null = not known; see lib/stock.js

  // Live per-size availability. Deliberately not blocking: the page renders on
  // the static catalogue and the size buttons sharpen a moment later, because a
  // product page that waits on the database to draw anything is a slower page
  // for every visitor, including the ones with nothing to buy.
  useEffect(() => {
    let alive = true
    setStock(null)
    fetchStock(slug).then((s) => alive && setStock(s))
    return () => {
      alive = false
    }
  }, [slug])

  // WHICH SIZES EXIST, and separately, WHICH ONES YOU CAN HAVE.
  //
  // The box now draws the whole ladder, S through 5XL, for anything that is
  // apparel. Before, it drew only the sizes this piece was bought in — so a 3XL
  // customer saw S M L XL and had no way to tell whether the shop does not
  // carry 3XL or simply sold out of it. The ladder answers that: every size the
  // shop's range contains is on screen, and the ones this piece is not carried
  // in are struck through.
  //
  // `carried` is the same three-source lookup as before, most specific first:
  //   1. the database — what is on the shelf right now
  //   2. the AHED packing slip — what was ever bought in
  //   3. SIZES_FOR(category) — the generic range
  // A shop that has not run the inventory migration behaves exactly as it did.
  const carried = useMemo(() => {
    const from = (list) => new Set((list ?? []).map(normalizeSize))
    if (stock) {
      const known = from(Object.keys(stock))
      return known.size ? known : from(ahed?.sizes ?? SIZES_FOR(product?.category))
    }
    if (ahed?.sizes?.length) return from(ahed.sizes)
    return from(SIZES_FOR(product?.category))
  }, [stock, ahed, product])

  // The ladder itself, plus anything carried that the ladder does not name — a
  // one-size accessory or a numeric size must not vanish because it is not on a
  // clothing rail.
  const sizes = useMemo(() => {
    if (!carried.size) return null
    const extra = [...carried].filter((s) => !SIZE_LADDER.includes(s))
    return [...SIZE_LADDER, ...extra]
  }, [carried])

  // THE ITEM CODE of the size in hand. It is the code the Stock screen shows for that row (the shop's own SKU),
  // so a shopper, the warehouse and the owner read the same code. The AHED packing-slip code is the fallback for
  // a size the stock table does not list.
  const itemCode = size ? stock?.[size]?.sku ?? ahed?.skus?.[size] ?? null : null

  // Which fits this garment is made in, and the cut it is designed as. A
  // backpack gets null: it does not come in oversize.
  // Keyed on the SLUG, not on the product object.
  //
  // `product` is rebuilt whenever the live price arrives, so a dependency on
  // the object identity re-ran this, produced a new `fits`, and the effect
  // below reset the shopper's chosen fit back to the default — after they had
  // chosen it. Measured: pick Oversize, wait for the price, and the order goes
  // to the warehouse as Normal. Which fits a garment comes in depends on the
  // garment, and the garment is the slug.
  const fits = useMemo(() => fitsFor(shipped), [slug]) // eslint-disable-line react-hooks/exhaustive-deps
  // Only say "struck-through sizes are not carried" when some actually are.
  const notCarried = useMemo(
    () => !!sizes && sizes.some((sz) => !carried.has(sz)),
    [sizes, carried],
  )
  const colours = useMemo(() => colourwaysOf(slug), [slug])

  // Default to the garment's own cut, and reset it when the product changes —
  // carrying "tank" from a top onto a jacket would be nonsense.
  useEffect(() => setFit(fits?.default ?? null), [fits])

  // "Only 2 left" for the size in hand, or for the whole product before a size
  // is picked. Never a total across sizes — three lefts in L and none in M is
  // not "3 left" to someone who wears M.
  const lowNote = useMemo(() => {
    if (!stock) return null
    const rows = size ? [stock[size]].filter(Boolean) : Object.values(stock)
    const live = rows.filter((r) => r.inStock)
    if (!live.length) return null
    const n = size ? live[0].stock : Math.max(...live.map((r) => r.stock))
    if (n > LOW_STOCK_AT) return null
    return n === 1 ? t.spec.lastOne : t.spec.onlyLeft.replace('{n}', numAr(n, lang))
  }, [stock, size, t, lang])

  // "Complete the look" used to be the first four products in the catalogue,
  // which for every single page meant the same four. The AHED collections are
  // literally sets — a Sculpt top has a matching legging and jacket, and the
  // packing slip says which colours exist — so pair the same colour of the same
  // collection first, then the rest of the collection, then anything.
  const related = useMemo(() => {
    const mine = AHED_PRODUCTS[slug]
    const rank = (p) => {
      const o = AHED_PRODUCTS[p.slug]
      // A piece with no size left comes after every piece that can be bought.
      const rows = Object.values(stockTable?.[p.slug] || {})
      const gone = rows.length > 0 && rows.every((r) => !r?.inStock && !(Number(r?.stock) > 0)) ? 10 : 0
      if (!mine || !o || o.collection !== mine.collection) return gone + 3
      return gone + (o.colour === mine.colour ? 0 : 1)
    }
    return (catalogue || PRODUCTS).filter((p) => p.slug !== slug)
      .map((p) => [rank(p), p])
      .sort((a, b) => a[0] - b[0])
      // Six, and the grid draws as many as it has columns (rowFit): the row is never left with one card on a line of its own.
      .slice(0, 6)
      .map(([, p]) => p)
  }, [slug, catalogue, stockTable])

  // Clear a selection that has just gone out of stock, rather than letting the
  // customer carry a sold-out size into the cart.
  useEffect(() => {
    if (size && stock && stock[size] && !stock[size].inStock) setSize(null)
  }, [size, stock])

  function handleAdd() {
    if (sizes?.length && !size) {
      setSizeErr(true)
      return false
    }
    add(product, qty, size, fit, itemCode)
    return true
  }

  // Whether ANY size of this product is actually available. `stock` is null
  // until the request lands, and null means "do not claim" — the schema then
  // omits the assertion rather than guessing.
  const anyInStock = useMemo(() => {
    if (!stock) return null
    // Each size is {sku, stock, inStock} — see shape() in lib/stock.js. Reading
    // it as a bare number silently made everything OutOfStock, which is the
    // same class of lie as the hard-coded InStock it replaced, in the other
    // direction.
    const sizes = Object.values(stock)
    return sizes.length ? sizes.some((r) => r?.inStock || Number(r?.stock) > 0) : null
  }, [stock])

  const jsonLd = useMemo(
    () =>
      product
        ? graph(
            productJsonLd(product, lang, { inStock: anyInStock }),
            breadcrumbJsonLd([
              [t.nav.home, '/'],
              [t.nav.shop, '/shop'],
              [product.name[lang], `/product/${product.slug}`],
            ]),
          )
        : null,
    [product, lang, t, anyInStock],
  )
  usePageMeta(
    product
      ? {
          title: product.name[lang],
          description: productMetaDescription(product, lang, t),
          path: `/product/${product.slug}`,
          jsonLd,
          type: 'product',
          // Only a photograph a crawler can fetch. Generated placeholder artwork (a data: URI) is never named as the product's picture
          // (SEO brief, 2026-12-18): with no photo this is undefined and usePageMeta falls back to the shop's own brand card.
          image: absolutePhotoUrl(product.image) || undefined,
        }
      : { title: t.shop.notFound, path: '/shop', robots: 'noindex, follow' },
  )

  // NOT FOUND IS AN ANSWER, AND IT HAS TO BE EARNED. Until the catalogue has
  // been fetched we do not know whether this slug exists, and saying so early
  // is how a real product page becomes a 404 in a crawler's index.
  if (!product && !ready) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <p className="text-sm text-slate-400">{t.a11y.loading}</p>
      </div>
    )
  }

  if (!product) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        {/* An h1, not a p — this is the page's only heading. It is noindex, so
            SEO does not care; a screen reader does. */}
        <h1 className="text-lg font-normal text-slate-500">{t.shop.notFound}</h1>
        <Link to="/shop" className="mt-4 inline-block font-semibold text-brand-dark underline">
          {t.shop.backToShop}
        </Link>
      </div>
    )
  }

  return (
    <section className="mx-auto max-w-5xl px-4 py-8 md:py-16">
      {/* Visible breadcrumb, matching breadcrumbJsonLd above trail for trail.
          The structured data claimed a trail the page did not actually show,
          which is both the wrong signal to a search engine and a missing way
          back for anyone who arrived on this page from search rather than from
          the shop. aria-current marks the page itself, which is why the last
          crumb is not a link. */}
      <nav aria-label={t.a11y.breadcrumb} className="mb-6 text-sm text-slate-600">
        <ol className="flex flex-wrap items-center gap-2.5">
          {/* -m-3 p-3 makes each link a 44px target (a 21px-tall link is a miss on a
              phone) without moving the text: the negative margin gives back what the
              padding takes. The wider gap keeps the two targets from overlapping
              across the separator. */}
          <li><Link to="/" className="-m-3 inline-block p-3 hover:text-accent">{t.nav.home}</Link></li>
          <li aria-hidden className="text-slate-300">/</li>
          <li><Link to="/shop" className="-m-3 inline-block p-3 hover:text-accent">{t.nav.shop}</Link></li>
          <li aria-hidden className="text-slate-300">/</li>
          <li aria-current="page" className="truncate font-semibold text-slate-700">
            {product.name[lang]}
          </li>
        </ol>
      </nav>

      <div className="grid gap-8 md:grid-cols-2">
        {/* Sticky on desktop only. The AHED specification and the cross-sell
            make this page long, and a 600px photograph scrolling off the top
            leaves the buy panel arguing for a product the visitor can no longer
            see. `top-24` clears the sticky site header. Never sticky on a phone,
            where one column means it would eat the whole screen. */}
        <div className="md:sticky md:top-24 md:self-start">
          <ProductGallery images={productImages(product)} alt={product.name[lang]} />
          {/* Who you are buying from, and who made it, directly under the
              photograph — the two facts a shopper checks before the price. */}
          <BrandPlate detail={ahed} brand={product.brand} narrow={productImages(product).length < 2} />
        </div>
        <div>
          {/* HIERARCHY. The title and the price used to be two different
              oranges, which is two shouts and no hierarchy — and the price at
              #E0561C on beige measured 2.77:1, the worst pair on the page.
              Now: the name is ink and carries the weight, the price is the only
              orange in the column and is therefore the thing the eye lands on
              second. tabular-nums so 10.000 and 8.000 line up digit for digit. */}
          {/* Save sits with the title, not in the action row. At 390pt the row
              was qty + Add + Buy now + heart, which wrapped the heart onto a
              line by itself and read as a mistake. Top-of-panel is also where
              every shopper already looks for it. */}
          <div className="flex items-start justify-between gap-4">
            <h1 className="text-3xl font-extrabold text-slate-900">{product.name[lang]}</h1>
            <button
              type="button"
              onClick={() => wishlist.toggle(product.slug)}
              aria-pressed={wishlist.has(product.slug)}
              aria-label={wishlist.has(product.slug) ? t.a11y.savedWishlist : t.a11y.saveWishlist}
              title={wishlist.has(product.slug) ? t.a11y.savedWishlist : t.a11y.saveWishlist}
              className={`tap mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition ${
                wishlist.has(product.slug)
                  ? 'border-brand-dark text-brand-dark'
                  : 'border-slate-300 text-slate-600 hover:border-brand-dark hover:text-brand-dark'
              }`}
            >
              <IconHeart size={20} filled={wishlist.has(product.slug)} />
            </button>
          </div>
          <p className="mt-3 text-lg leading-relaxed text-slate-600">{product.desc[lang]}</p>
          {/* Material, when the owner has stated it. An AHED product shows it in its specification block below instead. */}
          {!ahed && fabricText(product.fabric, lang) && (
            <dl className="mt-3 flex flex-wrap items-baseline justify-center gap-x-3 gap-y-1 text-center text-sm">
              <dt className="text-slate-500">{t.spec.material}</dt>
              <dd className="font-semibold text-slate-800">{fabricText(product.fabric, lang)}</dd>
            </dl>
          )}
          {/* THE PRICE. On sale (PROMOTIONS 1223): the price the shop charges, the old price struck through, the cut as
              a tag, and under them what the shopper saves. The row WRAPS: at 1.75rem the three pieces need 354px, and on a
              320px or 360px phone the unwrapped row pushed the whole page 50px sideways. The numbers are the server's
              (`price` is what is charged, `list_price` the old price, and only while the server says the sale is live). */}
          <p className="text-accent mt-6 flex flex-wrap items-baseline gap-x-3 gap-y-1 font-display text-[1.75rem] font-bold tabular-nums">
            {formatKWD(product.price, lang)}
            {product.on_sale && (
              <SaleWas list={product.list_price} price={product.price} className="self-center font-sans" wasClassName="text-lg font-semibold" />
            )}
          </p>
          {product.on_sale && discountPercent(product.list_price, product.price) !== null && (
            <p className="sale-save mt-1.5 text-center text-sm font-semibold tabular-nums" data-sale-save>
              {t.promo.saveLine.replace('{amount}', formatKWD(product.list_price - product.price, lang))}
              {/* The last day of the offer, when the shop says it (the public product list does not send it yet). */}
              {saleEnds && <span className="font-normal text-slate-600"> · {t.promo.ends.replace('{date}', saleEnds)}</span>}
            </p>
          )}

          {/* THE THREE OPTION BOXES: size, fit, colour.
              One shared component (OptionBox/Chip) so they cannot drift into
              three different ideas of what "chosen" looks like — which is what
              happens when each row is hand-built where it is used. */}
          <div className="mt-6 space-y-3">
            {sizes && (
              <OptionBox
                label={t.size.label}
                aside={
                  <button
                    type="button"
                    onClick={() => setGuideOpen(true)}
                    className="text-accent -mx-3 -my-3 inline-flex min-h-11 items-center gap-1.5 px-3 text-sm font-semibold underline underline-offset-2"
                  >
                    <IconRuler size={16} />
                    {t.size.guide}
                  </button>
                }
                hint={notCarried ? t.size.notCarried : null}
              >
                <ChipRow label={t.size.label}>
                  {sizes.map((sz) => {
                    // Two different reasons a size cannot be picked, and the
                    // shopper deserves to know which: NOT CARRIED (this piece
                    // was never made in it) or SOLD OUT (it was, and it is
                    // gone). Both are struck through; the tooltip says which.
                    const notMine = !carried.has(sz)
                    const out = notMine || (stock?.[sz] ? !stock[sz].inStock : false)
                    return (
                      <Chip
                        key={sz}
                        selected={size === sz}
                        disabled={out}
                        title={notMine ? t.size.notCarried : out ? t.spec.soldOut : undefined}
                        onClick={() => {
                          setSize(sz)
                          setSizeErr(false)
                        }}
                      >
                        {sz}
                      </Chip>
                    )
                  })}
                </ChipRow>
                {sizeErr && <p className="mt-2 text-sm font-semibold text-rose-600">{t.size.pick}</p>}
                {itemCode && (
                  <p className="mt-2 text-sm text-slate-600">
                    {t.spec.sku}: <span className="font-mono font-semibold text-slate-800" data-item-code>{itemCode}</span>
                  </p>
                )}

                {/* One fixed-height slot for both stock lines, reserved from the
                    first paint whether or not there is anything to put in it.
                    Measured at 390pt: this page's CLS was 0.0515 — ten times
                    every other route — because "Only 2 left" and "Stocked in
                    these sizes only" appeared when the stock request resolved
                    and pushed Add to cart and Buy now down the page. A button
                    that moves under a thumb already reaching for it is the
                    worst kind of shift. */}
                <div className="mt-2 min-h-10">
                  {/* Scarcity, only where it is a fact. */}
                  {lowNote && <p className="text-accent text-sm font-semibold">{lowNote}</p>}
                  {stock && ahed && <p className="text-xs text-slate-600">{t.spec.sizesShipped}</p>}
                </div>
              </OptionBox>
            )}

            {fits && (
              <OptionBox label={t.fit.label} hint={t.fit.note}>
                <ChipRow label={t.fit.label}>
                  {fits.options.map((f) => (
                    <Chip key={f.id} selected={fit === f.id} onClick={() => setFit(f.id)}>
                      {fitLabel(f.id, lang)}
                    </Chip>
                  ))}
                </ChipRow>
              </OptionBox>
            )}

            {colours.length > 1 && (
              <OptionBox label={t.colour.label} hint={t.colour.note}>
                <ColourSwatches colours={colours} label={t.colour.label} />
              </OptionBox>
            )}
          </div>

          {/* Quantity and Add share a row, Add taking the rest of it; Buy now has the next one (from 768px). */}
          <div className="buy-row mt-6">
            <div className="flex items-center rounded-xl border border-slate-300 bg-white">
              <button className="tap flex min-h-11 min-w-11 items-center justify-center px-4 text-slate-700 hover:text-brand-dark" aria-label={t.a11y.decrease} onClick={() => setQty((q) => Math.max(1, q - 1))}><IconMinus size={16} /></button>
              <span className="w-10 text-center font-semibold" aria-live="polite">{qty}</span>
              <button className="tap flex min-h-11 min-w-11 items-center justify-center px-4 text-slate-700 hover:text-brand-dark" aria-label={t.a11y.increase} onClick={() => setQty((q) => q + 1)}><IconPlus size={16} /></button>
            </div>
            <button onClick={handleAdd} className="btn btn-primary">
              {t.shop.add}
            </button>
            {/* On a phone the sticky Buy now bar below is the one buy button; a second one beside Add only competes with it. Desktop has no bar. */}
            <button
              onClick={() => handleAdd() && navigate('/checkout')}
              className="btn btn-ghost buy-wide hidden text-accent md:inline-flex"
            >
              {t.shop.buyNow}
            </button>
          </div>

          {/* Trust signals */}
          <ul className="mt-8 space-y-2 rounded-2xl bg-white p-5 text-sm text-slate-600">
            <li className="flex items-center gap-3"><IconTruck size={20} className="text-accent" /> {t.trust.delivery}</li>
            <li className="flex items-center gap-3"><IconLock size={20} className="text-accent" /> {t.trust.pay}</li>
            <li className="flex items-center gap-3"><IconReturn size={20} className="text-accent" /> {t.trust.returns}</li>
            {/* SAY IT BEFORE THE MONEY, NOT AFTER. Women's clothing cannot be
                exchanged, and until now the only place that appeared was the
                returns page — which a customer opens once they already have
                the parcel. Sitting under a badge that reads "free 2-day
                returns", the silence read as a promise. */}
            {product.noExchange && (
              <li className="flex items-center gap-3 font-semibold text-accent">
                <IconReturn size={20} /> {t.trust.noExchange}
              </li>
            )}
          </ul>
        </div>
      </div>

      {/* The AHED specification, full width under both columns: it is reading
          material, and squeezing a two-column feature list into the buy panel
          pushed the Add-to-cart button below the fold on a phone. */}
      <AhedSpec detail={ahed} material={fabricText(product.fabric, lang)} />

      {/* Cross-sell — complete the look */}
      <div className="mt-16">
        <h2 className="mb-6 text-2xl font-extrabold text-slate-900">{t.cross.title}</h2>
        <ProductGrid rowFit className="related-grid">
          {related.map((p) => (
            <ProductCard key={p.slug} product={p} />
          ))}
        </ProductGrid>
      </div>

      {/* Sticky mobile buy bar */}
      {/* Sticky buy bar. safe-bottom keeps it clear of the home-indicator
          gesture bar — without it the button sat under the swipe strip on every
          modern iPhone and Android. */}
      {/* REDESIGN (owner, 2026-12-12: "make buy now sticky full width and redesign"): one full-width Buy now button, nothing
          else on the bar (no price, no second button). Black with the logo orange text; in the dark theme the colours swap.
          The styles are in index.css (.action-bar, .buy-now). */}
      <div className="action-bar safe-bottom px-4 pb-3 pt-3 md:hidden">
        <button
          onClick={() => handleAdd() && navigate('/checkout')}
          className="buy-now"
        >
          {t.shop.buyNow}
        </button>
      </div>
      {/* Spacer so the bar never covers the last of the page. */}
      <div className="h-[calc(4.75rem+var(--sa-bottom))] md:hidden" aria-hidden />
      <SizeGuide open={guideOpen} onClose={() => setGuideOpen(false)} />
    </section>
  )
}

// Arabic-Indic digits, matching how every other number on the site renders.
const numAr = (n, lang) =>
  lang === 'ar' ? String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]) : String(n)
