// What a product is made of. The list and the rules are the server's (dropin/php-store/fabric.php): at most four materials,
// each once, and either every one has a percentage adding up to 100 or none has any. The labels live here for the shop
// and the admin.
export const FABRIC_MATERIALS = ['cotton', 'polyester', 'elastane', 'nylon', 'viscose', 'modal', 'wool', 'linen', 'bamboo']
export const FABRIC_MAX = 4

export const FABRIC_NAMES = {
  cotton: { en: 'Cotton', ar: 'قطن' },
  polyester: { en: 'Polyester', ar: 'بوليستر' },
  elastane: { en: 'Elastane', ar: 'إيلاستين' },
  nylon: { en: 'Nylon', ar: 'نايلون' },
  viscose: { en: 'Viscose', ar: 'فسكوز' },
  modal: { en: 'Modal', ar: 'مودال' },
  wool: { en: 'Wool', ar: 'صوف' },
  linen: { en: 'Linen', ar: 'كتان' },
  bamboo: { en: 'Bamboo', ar: 'خيزران' },
}

const digits = (n, lang) => (lang === 'ar' ? String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]) : String(n))

/** "Cotton 80%, Elastane 20%" / «قطن ٨٠٪، إيلاستين ٢٠٪». '' when nothing usable is stated. */
export function fabricText(list, lang) {
  if (!Array.isArray(list)) return ''
  return list
    .filter((e) => FABRIC_NAMES[e?.material])
    .map((e) => {
      const name = FABRIC_NAMES[e.material][lang === 'ar' ? 'ar' : 'en']
      if (e.percent == null || e.percent === '') return name
      return `${name} ${digits(e.percent, lang)}${lang === 'ar' ? '٪' : '%'}`
    })
    .join(lang === 'ar' ? '، ' : ', ')
}
