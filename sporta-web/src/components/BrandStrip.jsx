import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLang } from '../i18n/LanguageContext'
import { phpBase, phpBrands } from '../lib/backend'

// The brands the shop carries, as a row of chips under the category tiles. Each chip opens the shop on that brand
// (/shop?brand=<slug>). The list comes from ?r=brands, which already leaves out a brand with no listed product, so a chip
// never opens an empty page. A brand with a logo shows it (served by ?r=brand_logo, cached for a year by its hash); a brand
// without one shows its name. Nothing is drawn until the list has arrived and it is not empty, and the row scrolls inside
// itself on a phone instead of wrapping onto a second line.
export default function BrandStrip() {
  const { lang, t } = useLang()
  const [brands, setBrands] = useState(null)
  useEffect(() => {
    let live = true
    phpBrands()
      .then((rows) => { if (live && Array.isArray(rows)) setBrands(rows.filter((b) => b && b.slug && (b.name_en || b.name_ar))) })
      .catch(() => {})
    return () => { live = false }
  }, [])
  if (!brands || brands.length === 0) return null
  return (
    <section aria-labelledby="brand-strip-title" className="mx-auto max-w-7xl px-4 py-6 md:py-8">
      {/* Light panel: the strip keeps its white tiles on a light ground, with dark type, whatever the page theme. */}
      <div className="rounded-2xl bg-slate-100 px-3 py-6 md:px-6 md:py-8">
      <h2 id="brand-strip-title" className="mb-4 text-center text-xl font-extrabold text-slate-900 md:text-2xl">{t.brandStrip.title}</h2>
      {/* mx-auto with w-max: the row is centred when every tile fits, and when it does not, the row scrolls from its own start edge
          (auto margins give way to the scroll; a plain justify-center would cut the first tiles off, unreachable). */}
      <ul className="mx-auto flex w-max max-w-full flex-nowrap gap-3 overflow-x-auto pb-1 md:w-full md:flex-wrap md:justify-center md:overflow-visible" style={{ scrollbarWidth: 'none' }}>
        {brands.map((b) => {
          const name = (lang === 'ar' ? b.name_ar || b.name_en : b.name_en || b.name_ar) || ''
          const hasLogo = Number(b.has_logo) === 1
          return (
            <li key={b.slug} className="shrink-0">
              <Link
                to={`/shop?brand=${encodeURIComponent(b.slug)}`}
                aria-label={t.brandStrip.label.replace('{name}', name)}
                className="flex h-[68px] w-36 items-center justify-center rounded-xl border border-black/10 bg-white px-4 text-sm font-bold text-slate-900 transition hover:border-brand-dark md:w-44"
              >
                {hasLogo ? (
                  <img
                    src={`${phpBase()}/api.php?r=brand_logo&slug=${encodeURIComponent(b.slug)}&v=${encodeURIComponent(b.logo_v || '')}`}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="h-9 w-auto max-w-[7.5rem] object-contain"
                  />
                ) : (
                  <span className="whitespace-nowrap">{name}</span>
                )}
              </Link>
            </li>
          )
        })}
      </ul>
      </div>
    </section>
  )
}
