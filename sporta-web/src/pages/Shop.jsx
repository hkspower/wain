import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useLang } from '../i18n/LanguageContext'
import { byCategory } from '../lib/products'
import { useCategories } from '../lib/useCategories'
import { useCatalogue } from '../lib/useCatalogue'
import ProductCard from '../components/ProductCard'
import ProductGrid from '../components/ProductGrid'
import { IconChevronDown, IconViewGrid, IconViewLarge } from '../components/icons'
import { useGridLayout } from '../lib/useGridLayout'
import { playFlip, readPositions } from '../lib/flip'
import { usePageMeta, itemListJsonLd, breadcrumbJsonLd, graph, collectionPageJsonLd, SITE } from '../lib/seo'
import { CATEGORY_PAGES, CATEGORY_NAV_LABEL } from '../lib/categoryPages'

// The description a category page gives a search result. A name alone ("Men", 3 characters) told a searcher nothing; these say
// what is on the page and the delivery promise the shop makes elsewhere (within 24 hours in Kuwait). Keyed by the category id;
// a category without an entry falls back to its name. The Arabic is new copy: a native reader should check it before release.
const CATEGORY_DESCRIPTIONS = {
  men: {
    en: "Men's sportswear from Sporta in Kuwait: training tops, hoodies, jackets and shorts. Delivery within 24 hours in Kuwait.",
    ar: 'ملابس رياضية للرجال من سبورتا في الكويت: تيشيرتات تدريب، هوديز، جاكيتات وشورتات. التوصيل خلال ٢٤ ساعة داخل الكويت.',
  },
  women: {
    en: "Women's activewear from Sporta in Kuwait: leggings, tops and jackets. Delivery within 24 hours in Kuwait.",
    ar: 'ملابس رياضية للنساء من سبورتا في الكويت: ليقنز وتوبات وجاكيتات. التوصيل خلال ٢٤ ساعة داخل الكويت.',
  },
  outerwear: {
    en: 'Hoodies and jackets from Sporta in Kuwait. Delivery within 24 hours in Kuwait.',
    ar: 'هوديز وجواكيت من سبورتا في الكويت. التوصيل خلال ٢٤ ساعة داخل الكويت.',
  },
  accessories: {
    en: 'Gym and sports accessories from Sporta in Kuwait. Delivery within 24 hours in Kuwait.',
    ar: 'إكسسوارات رياضية للصالة والتمارين من سبورتا في الكويت. التوصيل خلال ٢٤ ساعة داخل الكويت.',
  },
}

// `landing` is one of CATEGORY_PAGES (see src/lib/categoryPages.js) when this is /shop/<slug>; null on /shop itself.
export default function Shop({ landing = null } = {}) {
  const { lang, t } = useLang()
  const [sort, setSort] = useState('newest')
  // The grid layout the visitor chose (APP FEEL 1220), remembered on this device. 'compact' is the shop's own grid.
  const [layout, chooseLayout] = useGridLayout()
  const large = layout === 'large'
  // Said once, politely, after the visitor switches (never on arrival): the button's own name is the layout it will switch TO.
  const [announce, setAnnounce] = useState('')
  // The grid, and the cards' positions read just BEFORE a change the visitor made (a layout switch or a new sort order). The layout
  // effect below plays the glide from those positions once React has written the new DOM, then forgets them.
  const gridRef = useRef(null)
  const flipFrom = useRef(null)
  const rememberPositions = () => { flipFrom.current = { at: performance.now(), map: readPositions(gridRef.current) } }
  useLayoutEffect(() => {
    const from = flipFrom.current
    if (!from) return
    flipFrom.current = null
    // A reading older than a moment is not about this render (the change did not re-render, or it was a no-op).
    if (performance.now() - from.at > 500) return
    playFlip(gridRef.current, from.map)
  })
  const switchLayout = () => {
    const next = large ? 'compact' : 'large'
    rememberPositions()
    chooseLayout(next)
    setAnnounce(next === 'large' ? t.shop.layoutNowLarge : t.shop.layoutNowGrid)
  }
  const changeSort = (e) => { rememberPositions(); setSort(e.target.value) }
  // /shop?q=... — the search target advertised by the WebSite SearchAction
  // schema, so it must really filter.
  const [params] = useSearchParams()
  const q = (params.get('q') || '').trim().toLowerCase()
  // /shop?brand=<slug> — the address a brand chip on the home page opens. Only a product tagged with that brand is listed.
  const brandSlug = (params.get('brand') || '').trim().toLowerCase()
  // /shop?category=men — the address a category is shared and searched at. It
  // starts the list on that category; the tabs still change it in place.
  const fromUrl = params.get('category')
  // The owner's categories from the backend (the bundled four until it answers).
  const categories = useCategories()
  const [cat] = useState(() => (categories.some((c) => c.id === fromUrl) ? fromUrl : 'all'))
  // A category page names itself: its heading and its title are the category,
  // so /shop?category=men and /shop?category=women are not the same page to a
  // searcher. "All" keeps the shop's own heading.
  const picked = landing ? undefined : categories.find((c) => c.id === cat && c.id !== 'all')

  // THE LIVE CATALOGUE, not the bundled one. byCategory() reads the bundled
  // list, so a product added in /backends never reached this grid at all —
  // it was saved, returned by the API, and shown nowhere a customer could get
  // to. Filtering the live list here is the whole fix; the bundle is still what
  // paints first, inside the hook.
  const { products: catalogue, ready } = useCatalogue()

  // A brand page names the brand. The name comes from the product list itself (each product carries its brand), so the page makes
  // no extra request; a brand with no listed product yet shows its slug.
  const brandName = brandSlug ? (catalogue.find((p) => p.brand?.slug === brandSlug)?.brand?.name?.[lang] || brandSlug) : null
  const pageName = landing ? landing[lang].h1 : picked ? picked.name[lang] : brandName

  // The products a category landing page lists before the visitor's own filters (the live catalogue, through its rule).
  const listed = useMemo(() => (landing ? catalogue.filter(landing.match) : catalogue), [landing, catalogue])
  // A filtered address (?q=, ?brand=, ?category=, ?sale=) is a search or a view of the shop, not a page to rank. It says noindex and
  // the canonical goes (usePageMeta drops both for a noindex page). The category landing pages are the pages that rank (SEO brief, 2026-12-18).
  const filtered = Boolean(q || brandSlug || fromUrl || params.get('sale'))
  const jsonLd = useMemo(() => {
    if (landing) {
      return graph(
        collectionPageJsonLd({
          name: landing[lang].h1,
          description: landing[lang].description,
          url: `${SITE}/shop/${landing.slug}${lang === 'en' ? '?lang=en' : ''}`,
        }),
        itemListJsonLd(listed, lang),
        breadcrumbJsonLd([
          [t.nav.home, '/'],
          [t.nav.shop, '/shop'],
          [landing[lang].h1, `/shop/${landing.slug}`],
        ]),
      )
    }
    return graph(
      itemListJsonLd(catalogue, lang),
      breadcrumbJsonLd([
        [t.nav.home, '/'],
        [t.nav.shop, '/shop'],
      ]),
    )
  }, [landing, listed, lang, t, catalogue])
  usePageMeta({
    title: landing ? landing[lang].title : (pageName || t.seo.shopTitle),
    // Was one string with an Arabic sentence bolted on the end, which reads
    // as neither language to a searcher in either.
    // A category page says only what it is: its name (the shop's own description stays on the All page).
    description: landing
      ? landing[lang].description
      : picked ? (CATEGORY_DESCRIPTIONS[picked.id]?.[lang] ?? picked.name[lang]) : t.seo.shop,
    path: landing ? `/shop/${landing.slug}` : '/shop',
    robots: filtered ? 'noindex, follow' : undefined,
    jsonLd,
  })
  const products = (landing ? listed : cat === 'all' ? catalogue : catalogue.filter((p) => p.category === cat)).filter((p) => !brandSlug || p.brand?.slug === brandSlug).filter(
    (p) =>
      !q ||
      p.name.en.toLowerCase().includes(q) ||
      p.name.ar.includes(q) ||
      p.desc?.en?.toLowerCase().includes(q) ||
      p.desc?.ar?.includes(q),
  )

  const sorted = [...products].sort((a, b) =>
    sort === 'priceAsc' ? a.price - b.price : sort === 'priceDesc' ? b.price - a.price : 0,
  )

  // -------------------------------------------------------------------------
  // Progressive rendering, with an infinite-scroll sentinel.
  //
  // WHY, given the catalogue is only 46 products: the grid was 827 DOM nodes and
  // 48 <img> elements on one page, all built before the first paint. That is
  // work the shopper pays for whether or not they scroll, and it grows with the
  // catalogue — a real photograph per product instead of a gradient makes it
  // grow a lot faster.
  //
  // PAGE is 12 because the grid is 2 / 3 / 4 columns, and 12 fills three, four
  // or six rows exactly — no half-empty final row at any breakpoint.
  //
  // The sentinel loads the next page BEFORE it is reached (rootMargin 600px), so
  // in practice there is no waiting and no spinner. If IntersectionObserver is
  // missing, or JavaScript is having a bad day, the button underneath is a real
  // button and does the same thing — which is also what makes this keyboard- and
  // screen-reader-accessible, since an observer that only fires on scroll is
  // neither.
  const PAGE = 12
  const [shown, setShown] = useState(PAGE)
  const sentinel = useRef(null)

  // A new filter or sort is a new list, so it starts from the top again.
  useEffect(() => setShown(PAGE), [cat, sort, q])

  const more = useCallback(() => setShown((n) => Math.min(n + PAGE, sorted.length)), [sorted.length])

  useEffect(() => {
    const el = sentinel.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((entries) => entries[0]?.isIntersecting && more(), {
      rootMargin: '600px 0px',
    })
    io.observe(el)
    return () => io.disconnect()
  }, [more])

  const visible = sorted.slice(0, shown)
  const remaining = sorted.length - visible.length

  return (
    // The vertical rhythm steps up on a laptop: 64 px above and below the grid from 1024 px (48 px before). The side gutter
    // stays 1rem at every width on purpose: it is the same edge as the header's logo and bag, and the grid has to stay on
    // that line (a wider gutter from 1280 px was tried and pulled the grid 16 px inside the header). The column gap is
    // 1rem and the rows 2.5rem (were 0.75rem on a phone and 2rem); a wider column gap was rejected because it made the
    // cards narrower and cut more product names short. See PRODUCTS PADDING 1220 in CLAUDE.md.
    <section className="mx-auto max-w-page px-4 py-12 lg:py-16">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-2 gap-y-3">
        <div className={landing || picked || brandName ? 'flex w-full flex-wrap items-center justify-center gap-x-3 gap-y-2' : 'flex items-center gap-2'}>
          {/* The visible title is removed on the shop and category pages; the heading stays for screen readers and search engines.
              A BRAND page shows its name: a shopper who opens a brand from the home strip must see which brand it is. A CATEGORY LANDING
              page shows its H1 too (SEO brief, 2026-12-18): it is the page a search for that category lands on. */}
          <h1 className={landing || brandName ? 'w-full text-center text-2xl font-extrabold text-slate-900' : 'sr-only'}>{pageName || t.shop.h1}</h1>
          {/* <b>, not <p>: the live sporta-features.js (fixShop) pads a p, span or div that says "32 products" by 16px on each
              side, and those 32px pushed the sort box to a second row on a 360px phone. */}
          <b className="text-sm font-normal text-slate-600">{t.shop.count(sorted.length)}</b>
          {/* The layout switch (APP FEEL 1220): one 44 px button that names the layout it will switch to and shows that layout's icon. */}
          <button
            type="button"
            onClick={switchLayout}
            aria-label={large ? t.shop.layoutToGrid : t.shop.layoutToLarge}
            title={large ? t.shop.layoutToGrid : t.shop.layoutToLarge}
            data-layout-switch={layout}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-black/10 bg-white text-slate-700 transition hover:border-brand-dark hover:text-brand-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-dark active:scale-95"
          >
            {large ? <IconViewGrid size={20} /> : <IconViewLarge size={20} />}
          </button>
          {brandName && (
            <Link to="/shop" className="text-sm font-semibold text-accent underline underline-offset-2">{t.shop.allProducts}</Link>
          )}
          <span role="status" aria-live="polite" className="sr-only">{announce}</span>
        </div>
        <label className={`${landing || picked || brandName ? 'mx-auto w-max' : 'ms-auto'} flex items-center gap-2 text-sm font-semibold text-slate-600`}>
          {/* On the narrowest phones the word goes (the select says "Newest" and keeps its name for a screen reader), so the
              count, the layout switch and the sort stay on one line. */}
          <span className="max-[26rem]:sr-only">{t.sort.label}</span>
          <span className="relative">
          <select
            value={sort}
            onChange={changeSort}
            className="min-h-11 appearance-none rounded-xl border border-black/10 bg-white py-2 pe-9 ps-3 text-sm max-[22rem]:w-36 outline-none focus:border-brand-dark"
          >
            <option value="newest">{t.sort.newest}</option>
            <option value="priceAsc">{t.sort.priceAsc}</option>
            <option value="priceDesc">{t.sort.priceDesc}</option>
          </select>
          <IconChevronDown size={20} className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-slate-800" />
          </span>
        </label>
      </div>

      {landing && <p className="mx-auto -mt-2 mb-8 max-w-2xl text-center text-base leading-relaxed text-slate-600">{landing[lang].intro}</p>}
      <h2 className="sr-only">{t.shop.gridHeading}</h2>
      <ProductGrid ref={gridRef} layout={layout}>
        {/* Until the live list has answered, the grid holds empty cards of the card's own size instead of the bundled list: the bundled
            products differ from the live ones (order, how many, which have photos), so painting them first and swapping moved every card
            (measured on the live /shop: layout shift 0.26, on /shop?category=men 0.39). The swap is now box for box. */}
        {!ready
          ? Array.from({ length: 12 }, (_, i) => (
              <div key={i} aria-hidden="true" className="flex flex-col">
                <div className="aspect-[4/5] rounded-xl bg-sand-light" />
                {/* The card's own text block, box for box, so the swap to the real cards moves nothing: the brand line and the name,
                    then the price and the buttons. */}
                {large ? (
                  <div className="h-[10.45rem]" />
                ) : (
                  <>
                    <div className="flex flex-col gap-1 pt-3">
                      <div className="h-4" />
                      {/* The name: two lines on a phone and a tablet, one on a laptop, at each script's own heading line height. */}
                      <div className={`text-sm ${lang === 'ar' ? 'min-h-[2.6em] lg:min-h-[1.3em]' : 'min-h-[2.28em] lg:min-h-[1.14em]'}`} />
                    </div>
                    <div className="h-[5rem]" />
                  </>
                )}
              </div>
            ))
          : visible.map((p, i) => (
              <ProductCard key={p.slug} product={p} priority={i < 2 ? 2 : i < 4 ? 1 : 0} />
            ))}
      </ProductGrid>

      {remaining > 0 && (
        <div className="mt-10 flex flex-col items-center gap-3">
          {/* The sentinel sits ABOVE the button and is zero-height: it is a
              scroll trigger, not a control, so it is aria-hidden and the button
              beside it is the accessible way to do the same thing. */}
          <div ref={sentinel} aria-hidden className="h-px w-full" />
          <button onClick={more} className="btn btn-ghost text-accent">
            {t.shop.loadMore.replace('{n}', numLocal(Math.min(PAGE, remaining), lang))}
          </button>
          {/* Announced, so a screen-reader user knows the list grew rather than
              wondering why the page got longer. */}
          <p aria-live="polite" className="text-xs text-slate-600">
            {t.shop.showing
              .replace('{shown}', numLocal(visible.length, lang))
              .replace('{total}', numLocal(sorted.length, lang))}
          </p>
        </div>
      )}
      {/* Internal links between the six category pages, and back to the whole shop (SEO brief, 2026-12-18). */}
      {landing && (
        <nav aria-label={CATEGORY_NAV_LABEL[lang]} className="mt-14 border-t border-black/10 pt-8">
          <p className="mb-4 text-center text-sm font-semibold text-slate-600">{CATEGORY_NAV_LABEL[lang]}</p>
          <ul className="flex flex-wrap items-center justify-center gap-2">
            {CATEGORY_PAGES.filter((p) => p.slug !== landing.slug).map((p) => (
              <li key={p.slug}>
                <Link
                  to={`/shop/${p.slug}`}
                  className="inline-flex min-h-11 items-center rounded-full border border-black/10 bg-white px-4 text-sm font-semibold text-slate-800 transition hover:border-brand-dark hover:text-brand-dark"
                >
                  {p[lang].h1}
                </Link>
              </li>
            ))}
            <li>
              <Link to="/shop" className="inline-flex min-h-11 items-center px-4 text-sm font-semibold text-accent underline underline-offset-2">
                {t.shop.allProducts}
              </Link>
            </li>
          </ul>
        </nav>
      )}
    </section>
  )
}

// Arabic-Indic digits, as everywhere else numbers appear on this site.
const numLocal = (n, lang) =>
  lang === 'ar' ? String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]) : String(n)
