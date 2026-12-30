import { Link } from 'react-router-dom'
import { useLang } from '../i18n/LanguageContext'
import { useTheme } from '../lib/theme'
import { brandLogoUrl } from '../lib/brands'
import BrandMark from './BrandMark'
import { IconArrowRight, IconShield } from './icons'

// The brand plate that sits directly under the product photograph (BRAND PLATE 1220).
//
// Three things are true of one garment and a shopper checks them before the price, so the plate says each in its own place:
//   BRAND    whose product it is (the maker: Vanquish, NBA ...). A link to that brand's page in the shop (?brand=<slug>), with an
//            arrow that says it goes somewhere. A brand with no logo uploaded yet shows its NAME as the mark.
//   SOLD BY  who you are buying from: the SPORTA mark.
//   the line under them: "Authentic · sold by Sporta", or, for a garment from the AHED collection, "AHED · <collection>" (who
//            supplied it). A shield marks it as a promise, not a caption.
// The first version drew the two marks side by side with no label and no link: nothing said which was the maker and which the
// shop, and the maker was a picture you could not tap. With no maker on the product (most of the live catalogue today) the plate
// is the seller cell and the line, and nothing else.
//
// THE SELLER'S LOGO IS THEME-AWARE, and it has to be: logo.png is black-on-transparent and vanishes on the charcoal canvas,
// logo-white is the opposite. Each is declared at its REAL pixel size (logo.png 800x246, logo-white 600x184), so the ratio the
// browser reserves is the file's own and the plate never resizes when the file lands. The CSS sets the height (h-6 = 24px).
// logo-white has a WebP twin; the black one does not, so it is served as PNG rather than pretending. The plate is bg-white, and
// index.css turns every bg-white dark in the dark theme, so the white mark is the one that belongs on it there.
//
// THE MAKER'S MARK arrives WITH the product (joined into ?r=products), so this component fetches nothing. Its box is fixed
// (96x24, object-contain): a brand logo has no fixed shape, and a box sized by the picture would move the row when it loads.
// `narrow`: from 768px one photograph is drawn narrower than its column (its height is held to the screen), and the plate takes
// the photograph's width, so the two read as one block (.plate-narrow in index.css, the gallery stage's own formula).
export default function BrandPlate({ detail, brand, narrow = false }) {
  const { lang, t } = useLang()
  const { theme } = useTheme()
  const dark = theme === 'dark'
  const logo = brandLogoUrl(brand)
  const moreFrom = brand ? t.spec.moreFrom.replace('{brand}', brand.name[lang]) : ''

  const seller = dark ? (
    <picture>
      <source type="image/webp" srcSet="/logo-white.webp" />
      <img src="/logo-white.png" alt="Sporta Sports Wear" width="600" height="184" loading="lazy" decoding="async" className="h-6 w-auto shrink-0" />
    </picture>
  ) : (
    <img src="/logo.png" alt="Sporta Sports Wear" width="800" height="246" loading="lazy" decoding="async" className="h-6 w-auto shrink-0" />
  )

  // The line under the marks. A name wraps rather than being cut with an ellipsis, so a long collection name is read in full.
  const line = detail ? (
    <>
      <span className="eyebrow text-accent shrink-0">{detail.brand[lang]}</span>
      <span className="text-black/20" aria-hidden>·</span>
      <span className="min-w-0 break-words font-extrabold text-slate-900">{detail.collection[lang]}</span>
    </>
  ) : (
    <span className="min-w-0 font-semibold text-slate-700">{t.spec.authentic}</span>
  )

  return (
    <section aria-label={t.spec.plate} data-brand-plate={brand ? 'brand' : 'seller'} className={`mt-4 overflow-hidden rounded-2xl border border-black/10 bg-white ${narrow ? 'plate-narrow' : ''}`}>
      {brand ? (
        <div className="grid grid-cols-2">
          {/* BRAND: the whole cell is the link, 44 px or more, with the arrow at its end (mirrored in Arabic). */}
          <Link
            to={`/shop?brand=${encodeURIComponent(brand.slug)}`}
            aria-label={moreFrom}
            title={moreFrom}
            data-brand-link
            className="group flex min-h-[4.25rem] min-w-0 flex-col justify-center gap-1.5 px-4 py-3 transition hover:bg-black/5 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-dark"
          >
            <span className="eyebrow text-slate-600">{t.spec.brand}</span>
            <span className="flex min-w-0 items-center justify-between gap-2">
              {logo ? (
                <BrandMark key={logo} src={logo} alt={brand.name[lang]} width="96" height="24" loading="lazy" decoding="async" className="h-6 w-24 max-w-full shrink-0 object-contain object-left rtl:object-right" />
              ) : (
                <span className="min-w-0 break-words text-base font-extrabold leading-tight text-slate-900">{brand.name[lang]}</span>
              )}
              <IconArrowRight size={16} className="text-slate-500 transition group-hover:text-accent" />
            </span>
          </Link>
          {/* SOLD BY */}
          <div className="flex min-h-[4.25rem] min-w-0 flex-col justify-center gap-1.5 border-s border-black/10 px-4 py-3">
            <span className="eyebrow text-slate-600">{t.spec.soldBy}</span>
            {seller}
          </div>
        </div>
      ) : (
        <div className="flex min-h-12 items-center px-4 py-3">{seller}</div>
      )}
      <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 border-t border-black/10 px-4 py-2.5 text-sm">
        <IconShield size={16} className="text-accent" />
        {line}
      </p>
    </section>
  )
}
