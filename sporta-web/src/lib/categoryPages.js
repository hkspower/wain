// Category landing pages (SEO brief, 2026-12-18): /shop/women, /shop/men, /shop/leggings, /shop/tops, /shop/jackets,
// /shop/accessories.
//
// Each one is the shop's grid filtered to one set of products, with its own title, H1, intro and meta description in both
// languages, so a search for "leggings in Kuwait" lands on a page that says what it is. The products come from the LIVE
// catalogue (useCatalogue) and go through the same listing rule as the rest of the shop, so a product that is added,
// hidden or sold out in /backends appears, leaves or is marked here with no code change.
//
// THE RULE. Women, men and accessories follow the product's own database category. Jackets, leggings and tops do not: a
// jacket is filed under "outerwear" and a legging or a top under "women", so those three are read from the product's name
// (English or Arabic). A name that matches none of them is on no garment page, which is right: a hoodie is not a jacket.
//
// The Arabic copy is NEW and has not been read by a native speaker. The English is written from the same facts the shop
// already states (delivery within 24 hours for 1 KWD, cash on delivery). seo-page.php (the server's head for these paths)
// and sitemap-products.php carry the same six slugs; `npm run test:category-pages` holds the three in agreement.

// Name patterns for the three garment pages. Word boundaries (in English a word boundary; in Arabic, which has none, a whitespace or the end of the
// name), so "Stop" is not a top, "Topaz" is not a top and "توباز" is not a top.
const GARMENT_PATTERNS = [
  { garment: 'jackets', en: /\bjackets?\b/i, ar: /(?:^|\s)(?:جاكيتات|جاكيت|جاكت|جواكيت)(?=$|\s|[-—–])/ },
  { garment: 'leggings', en: /\bleggings?\b/i, ar: /(?:^|\s)(?:ليقنز|ليجنز|ليغنز)(?=$|\s|[-—–])/ },
  { garment: 'tops', en: /\b(?:tops?|tanks?|t-?shirts?|tees?)\b/i, ar: /(?:^|\s)(?:توبات|توب|تيشرت|تيشيرت|تي شيرت|تانك)(?=$|\s|[-—–])/ },
]

// The garment a product is, read from its name, or null. The first pattern that matches wins; no product matches two.
export function garmentOf(product) {
  const en = String(product?.name?.en ?? '')
  const ar = String(product?.name?.ar ?? '')
  for (const { garment, en: re, ar: reAr } of GARMENT_PATTERNS) {
    if (re.test(en) || reAr.test(ar)) return garment
  }
  return null
}

const byCategory = (id) => (product) => product?.category === id
const byGarment = (garment) => (product) => garmentOf(product) === garment

export const CATEGORY_PAGES = [
  {
    slug: 'women',
    match: byCategory('women'),
    en: {
      title: "Women's activewear in Kuwait",
      h1: "Women's activewear",
      intro: 'Leggings and training tops for women, from Sporta in Kuwait. Cash on delivery, and delivery within 24 hours for 1 KWD.',
      description: "Shop women's activewear from Sporta in Kuwait: leggings and training tops. Cash on delivery, delivered within 24 hours for 1 KWD.",
    },
    ar: {
      title: 'ملابس رياضية نسائية في الكويت',
      h1: 'ملابس رياضية نسائية',
      intro: 'ليقنز وتوبات تمرين للنساء من سبورتا في الكويت. الدفع نقدًا عند الاستلام، والتوصيل خلال ٢٤ ساعة بدينار واحد.',
      description: 'تسوّق الملابس الرياضية النسائية من سبورتا في الكويت: ليقنز وتوبات تمرين. الدفع نقدًا عند الاستلام، والتوصيل خلال ٢٤ ساعة بدينار واحد.',
    },
  },
  {
    slug: 'men',
    match: byCategory('men'),
    en: {
      title: "Men's sportswear in Kuwait",
      h1: "Men's sportswear",
      intro: 'Training wear for men from Sporta in Kuwait. Cash on delivery, and delivery within 24 hours for 1 KWD.',
      description: "Shop men's training wear from Sporta in Kuwait. Cash on delivery, delivered within 24 hours for 1 KWD.",
    },
    ar: {
      title: 'ملابس رياضية رجالية في الكويت',
      h1: 'ملابس رياضية رجالية',
      intro: 'ملابس تمرين للرجال من سبورتا في الكويت. الدفع نقدًا عند الاستلام، والتوصيل خلال ٢٤ ساعة بدينار واحد.',
      description: 'تسوّق ملابس التمرين الرجالية من سبورتا في الكويت. الدفع نقدًا عند الاستلام، والتوصيل خلال ٢٤ ساعة بدينار واحد.',
    },
  },
  {
    slug: 'leggings',
    match: byGarment('leggings'),
    en: {
      title: 'Leggings for training in Kuwait',
      h1: 'Leggings',
      intro: 'Training leggings from Sporta in Kuwait, in several colours. Cash on delivery, and delivery within 24 hours for 1 KWD.',
      description: 'Shop training leggings from Sporta in Kuwait, in several colours. Cash on delivery, delivered within 24 hours for 1 KWD.',
    },
    ar: {
      title: 'ليقنز للتمرين في الكويت',
      h1: 'ليقنز',
      intro: 'ليقنز للتمرين من سبورتا في الكويت، بألوان متعددة. الدفع نقدًا عند الاستلام، والتوصيل خلال ٢٤ ساعة بدينار واحد.',
      description: 'تسوّق ليقنز التمرين من سبورتا في الكويت بألوان متعددة. الدفع نقدًا عند الاستلام، والتوصيل خلال ٢٤ ساعة بدينار واحد.',
    },
  },
  {
    slug: 'tops',
    match: byGarment('tops'),
    en: {
      title: 'Training tops in Kuwait',
      h1: 'Training tops',
      intro: 'Training tops and t-shirts from Sporta in Kuwait. Cash on delivery, and delivery within 24 hours for 1 KWD.',
      description: 'Shop training tops and t-shirts from Sporta in Kuwait. Cash on delivery, delivered within 24 hours for 1 KWD.',
    },
    ar: {
      title: 'توبات تمرين في الكويت',
      h1: 'توبات تمرين',
      intro: 'توبات وتيشيرتات للتمرين من سبورتا في الكويت. الدفع نقدًا عند الاستلام، والتوصيل خلال ٢٤ ساعة بدينار واحد.',
      description: 'تسوّق توبات التمرين والتيشيرتات من سبورتا في الكويت. الدفع نقدًا عند الاستلام، والتوصيل خلال ٢٤ ساعة بدينار واحد.',
    },
  },
  {
    slug: 'jackets',
    match: byGarment('jackets'),
    en: {
      title: 'Jackets for training in Kuwait',
      h1: 'Jackets',
      intro: 'Training and everyday jackets from Sporta in Kuwait. Cash on delivery, and delivery within 24 hours for 1 KWD.',
      description: 'Shop jackets from Sporta in Kuwait for training and everyday wear. Cash on delivery, delivered within 24 hours for 1 KWD.',
    },
    ar: {
      title: 'جاكيتات للتمرين في الكويت',
      h1: 'جاكيتات',
      intro: 'جاكيتات للتمرين والاستخدام اليومي من سبورتا في الكويت. الدفع نقدًا عند الاستلام، والتوصيل خلال ٢٤ ساعة بدينار واحد.',
      description: 'تسوّق الجاكيتات من سبورتا في الكويت للتمرين والاستخدام اليومي. الدفع نقدًا عند الاستلام، والتوصيل خلال ٢٤ ساعة بدينار واحد.',
    },
  },
  {
    slug: 'accessories',
    match: byCategory('accessories'),
    en: {
      title: 'Gym and sports accessories in Kuwait',
      h1: 'Accessories',
      intro: 'Bags and gym accessories from Sporta in Kuwait. Cash on delivery, and delivery within 24 hours for 1 KWD.',
      description: 'Shop bags and gym accessories from Sporta in Kuwait. Cash on delivery, delivered within 24 hours for 1 KWD.',
    },
    ar: {
      title: 'إكسسوارات رياضية للتمرين في الكويت',
      h1: 'إكسسوارات رياضية',
      intro: 'حقائب وإكسسوارات للصالة من سبورتا في الكويت. الدفع نقدًا عند الاستلام، والتوصيل خلال ٢٤ ساعة بدينار واحد.',
      description: 'تسوّق الحقائب وإكسسوارات الصالة من سبورتا في الكويت. الدفع نقدًا عند الاستلام، والتوصيل خلال ٢٤ ساعة بدينار واحد.',
    },
  },
]

export const CATEGORY_SLUGS = CATEGORY_PAGES.map((p) => p.slug)

export function categoryPageBySlug(slug) {
  return CATEGORY_PAGES.find((p) => p.slug === slug) || null
}

// The copy the list of "other categories" under a landing page reads, in both languages.
export const CATEGORY_NAV_LABEL = { en: 'Shop by category', ar: 'تسوّق حسب الفئة' }
