import { useLang } from '../i18n/LanguageContext'
import { discountPercent } from '../lib/discount'
import { formatKWD } from '../lib/format'

// HOW A SALE READS (PROMOTIONS 1223): one drawing for the card, the product page, the bag and the checkout.
//
//   KWD 6.400   KWD 8.000 (struck)   [-20%]
//
// The price the shop charges comes first and is the one in colour (the caller draws it). After it, the old price struck
// through and the cut as a tag. The tag stands BESIDE the price, never on the photograph: nothing is drawn on a product
// photograph except "Sold out" and the quick-add "+" (owner, 2026-12-16).
//
// THE NUMBERS ARE THE SERVER'S. `price` is what is charged and `list` the old price, both from api.php (a sale inside its
// window has already replaced the price there); this only says how big the cut is, and says nothing when there is none.
//
// The tag is written left to right in both languages: in an Arabic line a bare "-20%" was drawn as "20%-". It and the
// struck price are pictures of numbers, so both are hidden from a screen reader, which is given the sentence instead:
// "(Was KWD 8.000, 20% off)". A struck price read aloud is just a second price.
export function SaleTag({ list, price, className = '' }) {
  const pct = discountPercent(list, price)
  if (pct === null) return null
  return (
    <span className={`sale-tag ${className}`} dir="ltr" aria-hidden="true" data-sale-tag>
      -{pct}%
    </span>
  )
}

// The old price and the tag, kept together so a narrow card wraps them as one piece. Nothing at all when there is no cut.
export default function SaleWas({ list, price, tag = true, className = '', wasClassName = 'text-sm font-semibold' }) {
  const { t, lang } = useLang()
  const pct = discountPercent(list, price)
  if (pct === null) return null
  return (
    <span className={`sale-was inline-flex items-center gap-1.5 ${className}`}>
      <s aria-hidden="true" className={`sale-was__price tabular-nums ${wasClassName}`}>{formatKWD(list, lang)}</s>
      {tag && <SaleTag list={list} price={price} />}
      <span className="sr-only">
        ({t.promo.was.replace('{price}', formatKWD(list, lang))}, {t.promo.off(pct)})
      </span>
    </span>
  )
}
