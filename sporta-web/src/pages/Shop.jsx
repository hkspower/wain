import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useLang } from '../i18n/LanguageContext'
import { byCategory } from '../lib/products'
import { useCategories } from '../lib/useCategories'
import { useCatalogue } from '../lib/useCatalogue'
import ProductCard from '../components/ProductCard'
import { usePageMeta, itemListJsonLd, breadcrumbJsonLd, graph } from '../lib/seo'

// The description a category page gives a search result. A name alone ("Men", 3 characters) told a searcher nothing; these say
// what is on the page and the delivery promise the shop makes elsewhere (within 24 hours in Kuwait). Keyed by the category id;
// a category without an entry falls back to its name. The Arabic is new copy: a native reader should check it before release.
const CATEGORY_DESCRIPTIONS = {
  men: {
    en: "Men's sportswear from Sporta in Kuwait: training tops, hoodies, jackets and shorts. Delivery within 24 hours in Kuwait.",
    ar: 'ملابس رياضية للرجال من سبورتا في الكويت: تيشيرتات تدريب، هوديز، جاكيتات وشورتات. التوصيل خلال 24 ساعة داخل الكويت.',
  },
  women: {
    en: "Women's activewear from Sporta in Kuwait: leggings, tops and jackets. Delivery within 24 hours in Kuwait.",
    ar: 'ملابس رياضية للنساء من سبورتا في الكويت: ليقنز، بلوزات وجاكيتات. التوصيل خلال 24 ساعة داخل الكويت.',
  },
  outerwear: {
    en: 'Hoodies and jackets from Sporta in Kuwait. Delivery within 24 hours in Kuwait.',
    ar: 'هوديز وجواكيت من سبورتا في الكويت. التوصيل خلال 24 ساعة داخل الكويت.',
  },
  accessories: {
    en: 'Gym and sports accessories from Sporta in Kuwait. Delivery within 24 hours in Kuwait.',
    ar: 'إكسسوارات رياضية للصالة والتمارين من سبورتا في الكويت. التوصيل خلال 24 ساعة داخل الكويت.',
  },
}

export default function Shop() {
  const { lang, t } = useLang()
  const [sort, setSort] = useState('newest')
  // /shop?q=... — the search target advertised by the WebSite SearchAction
  // schema, so it must really filter.
  const [params] = useSearchParams()
  const q = (params.get('q') || '').trim().toLowerCase()
  // /shop?category=men — the address a category is shared and searched at. It
  // starts the list on that category; the tabs still change it in place.
  const fromUrl = params.get('category')
  // The owner's categories from the backend (the bundled four until it answers).
  const categories = useCategories()
  const [cat, setCat] = useState(() => (categories.some((c) => c.id === fromUrl) ? fromUrl : 'all'))
  // A category page names itself: its heading and its title are the category,
  // so /shop?category=men and /shop?category=women are not the same page to a
  // searcher. "All" keeps the shop's own heading.
  const picked = categories.find((c) => c.id === cat && c.id !== 'all')
  const pageName = picked ? picked.name[lang] : null

  // THE LIVE CATALOGUE, not the bundled one. byCategory() reads the bundled
  // list, so a product added in /backends never reached this grid at all —
  // it was saved, returned by the API, and shown nowhere a customer could get
  // to. Filtering the live list here is the whole fix; the bundle is still what
  // paints first, inside the hook.
  const { products: catalogue } = useCatalogue()

  const jsonLd = useMemo(
    () =>
      graph(
        itemListJsonLd(catalogue, lang),
        breadcrumbJsonLd([
          [t.nav.home, '/'],
          [t.nav.shop, '/shop'],
        ]),
      ),
    [lang, t, catalogue],
  )
  usePageMeta({
    title: pageName || t.seo.shopTitle,
    // Was one string with an Arabic sentence bolted on the end, which reads
    // as neither language to a searcher in either.
    // A category page says only what it is: its name (the shop's own description stays on the All page).
    description: picked ? (CATEGORY_DESCRIPTIONS[picked.id]?.[lang] ?? picked.name[lang]) : t.seo.shop,
    path: '/shop',
    jsonLd,
  })
  const products = (cat === 'all' ? catalogue : catalogue.filter((p) => p.category === cat)).filter(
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
    <section className="mx-auto max-w-7xl px-4 py-12">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className={picked ? 'w-full text-center' : undefined}>
          <h1 className={`font-extrabold text-slate-900 ${picked ? 'text-2xl md:text-[1.75rem]' : 'text-3xl'}`}>{pageName || t.shop.h1}</h1>
          <p className="mt-1 text-sm text-slate-600">{sorted.length} · KWD</p>
          {!picked && <p className="mt-2 max-w-2xl text-slate-600">{t.shop.intro}</p>}
        </div>
        <label className="flex items-center gap-2 text-sm font-semibold text-slate-600">
          {t.sort.label}
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value)}
            className="min-h-11 rounded-full border border-black/10 bg-white px-3 py-2 text-sm outline-none focus:border-brand"
          >
            <option value="newest">{t.sort.newest}</option>
            <option value="priceAsc">{t.sort.priceAsc}</option>
            <option value="priceDesc">{t.sort.priceDesc}</option>
          </select>
        </label>
      </div>

      {/* The category filters sit on ONE row: they scroll sideways on a phone instead of wrapping onto a second line. */}
      <div className="mb-8 flex flex-nowrap gap-2 overflow-x-auto pb-1">
        {categories.map((c) => (
          <button
            key={c.id}
            onClick={() => setCat(c.id)}
            aria-pressed={cat === c.id}
            className={`flex min-h-11 shrink-0 items-center rounded-full px-4 text-sm font-semibold transition ${
              cat === c.id ? 'bg-brand text-ink shadow' : 'bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            {c.name[lang]}
          </button>
        ))}
      </div>

      <h2 className="sr-only">{t.shop.gridHeading}</h2>
      <div className="grid grid-cols-2 gap-x-3 gap-y-8 md:grid-cols-3 md:gap-x-4 lg:grid-cols-4">
        {visible.map((p) => (
          <ProductCard key={p.slug} product={p} />
        ))}
      </div>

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
    </section>
  )
}

// Arabic-Indic digits, as everywhere else numbers appear on this site.
const numLocal = (n, lang) =>
  lang === 'ar' ? String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]) : String(n)
