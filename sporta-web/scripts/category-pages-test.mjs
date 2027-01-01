// SEO brief (2026-12-18), task 1: the six category landing pages (/shop/women, /shop/men, /shop/leggings, /shop/tops,
// /shop/jackets, /shop/accessories), and the rest of the brief's SEO checks that the storefront build can answer:
//   - the copy is unique per page in both languages, and the server (seo-page.php, sitemap-products.php, .htaccess) names the same six
//   - each page lists exactly the live products its rule selects, and the rule is read from the name for the three garment pages
//   - filtered addresses (?category=, ?q=, ?brand=, ?sale=) say noindex; the landing pages and /shop say index
//   - the home page and the About page carry no KNET claim (payment is cash on delivery), no 2-day returns claim, and no "free exchange"
//   - a product schema never names a placeholder: no image without a real photo, and the offer price is the API's price
//
//   npm run test:category-pages      (needs the rig: bash scripts/sandbox.sh, or BASE= any server of the build)
//
// MUTATION: the rule for jackets, a filtered page's noindex, the placeholder image and the KNET sentence are each checked in the
// real output; the static checks read the files, so a changed list in one of the three server files turns a check red.
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const BASE = process.env.BASE || 'http://127.0.0.1:8096'
const SLUGS = ['women', 'men', 'leggings', 'tops', 'jackets', 'accessories']

let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const cp = (s) => [...String(s)].length

// ---------------------------------------------------------------- the module (pure, no browser)
const { CATEGORY_PAGES, garmentOf, CATEGORY_SLUGS } = await import('../src/lib/categoryPages.js')
const jsonld = await import('../src/lib/jsonld.js')

is(JSON.stringify(CATEGORY_SLUGS) === JSON.stringify(SLUGS), 'the module lists the six landing pages in the brief\'s order')
const copyKeys = ['title', 'h1', 'intro', 'description']
let copyOk = true
for (const p of CATEGORY_PAGES) for (const l of ['en', 'ar']) for (const k of copyKeys) if (!p[l]?.[k]?.trim()) copyOk = false
is(copyOk, 'every page has a title, H1, intro and description in both languages')
for (const l of ['en', 'ar']) {
  const titles = new Set(CATEGORY_PAGES.map((p) => p[l].title)), descs = new Set(CATEGORY_PAGES.map((p) => p[l].description))
  is(titles.size === 6 && descs.size === 6, `${l}: titles and descriptions are unique across the six pages`)
  const longest = Math.max(...CATEGORY_PAGES.map((p) => cp(p[l].description)))
  is(longest <= 160, `${l}: every meta description is at most 160 characters (longest ${longest})`)
}

// The garment reading, from the names this shop sells (English and Arabic).
const GARMENT_CASES = [
  ['Cloudsoft Jacket — Army Green', 'جاكيت كلاودسوفت — أخضر عسكري', 'jackets'],
  ['Cloudsoft Leggings — Navy', 'ليقنز كلاودسوفت — كحلي', 'leggings'],
  ['Cloudsoft Top — Grey', 'توب كلاودسوفت — رمادي', 'tops'],
  ['Sculpt Top — Black', 'توب سكالبت — أسود', 'tops'],
  ['Cheetahs Rugby T-Shirt', 'تيشرت شيتاز', 'tops'],
  ['Stop Hoodie — Navy', 'هوديز كحلي', null],
  ['Topaz Bottle', 'زجاجة توباز', null],
  ['Cagliari Calcio Backpack', 'حقيبة كالياري', null],
]
let garmentOk = true
for (const [en, ar, want] of GARMENT_CASES) {
  const got = garmentOf({ name: { en, ar } })
  if (got !== want) { garmentOk = false; console.log(`     ${en} / ${ar}: got ${got}, want ${want}`) }
}
is(garmentOk, `garment reading: ${GARMENT_CASES.length} names read as the right garment (a hoodie is no jacket, "Stop" is no top)`)

// Each page's own rule, on a fixed sample (women, men and accessories by category; the three garments by name).
const sample = [
  { slug: 'a', category: 'women', name: { en: 'Cloudsoft Leggings — Navy', ar: 'ليقنز' } },
  { slug: 'b', category: 'outerwear', name: { en: 'Cloudsoft Jacket — Grey', ar: 'جاكيت' } },
  { slug: 'c', category: 'men', name: { en: 'Cheetahs Rugby T-Shirt', ar: 'تيشرت' } },
  { slug: 'd', category: 'accessories', name: { en: 'Cagliari Calcio Backpack', ar: 'حقيبة' } },
]
const picks = (slug) => sample.filter((p) => CATEGORY_PAGES.find((c) => c.slug === slug).match(p)).map((p) => p.slug).join(',')
is(picks('women') === 'a' && picks('men') === 'c' && picks('accessories') === 'd', 'women, men and accessories follow the product category')
is(picks('jackets') === 'b' && picks('leggings') === 'a' && picks('tops') === 'c', 'jackets, leggings and tops follow the name, whatever the category')

// Price and schema: a product with no photo has no image in its schema, and a real photo is made absolute.
const noPhoto = jsonld.productJsonLd({ slug: 'x', name: { en: 'X', ar: 'إكس' }, desc: { en: 'd' }, price: 8, image: 'data:image/svg+xml;utf8,<svg/>' }, 'en', { inStock: true })
is(!('image' in noPhoto), 'a product schema with only generated artwork names no image (no placeholder)')
const relPhoto = jsonld.productJsonLd({ slug: 'x', name: { en: 'X' }, price: 8, image: '/images/products/x.jpg' }, 'en', { inStock: true })
is(relPhoto.image === 'https://www.sporta.com.kw/images/products/x.jpg', 'a same-origin photo path becomes an absolute URL in the schema')
const httpsPhoto = jsonld.productJsonLd({ slug: 'x', name: { en: 'X' }, price: 8, image: 'https://cdn.example/x.jpg' }, 'en', {})
is(httpsPhoto.image === 'https://cdn.example/x.jpg', 'an https photo is used as it is')
is(jsonld.productJsonLd({ slug: 'x', name: { en: 'X' }, price: 8.5, image: null }, 'en', {}).offers.price === '8.500', 'the offer price is the product price in KWD, three decimals')
const list = jsonld.itemListJsonLd([{ slug: 'y', name: { en: 'Y' }, price: 3, image: 'data:image/svg+xml;utf8,<svg/>' }], 'en')
is(!('image' in list.itemListElement[0].item), 'the shop list names no placeholder image either')

// ---------------------------------------------------------------- the server files say the same six things
const phpRead = (f) => fs.readFileSync(path.join(ROOT, 'dropin/php-store', f), 'utf8')
const seoPage = phpRead('seo-page.php')
const seoRuntime = phpRead('seo-runtime.php')
const sitemapPhp = phpRead('sitemap-categories.php')
const htaccess = fs.readFileSync(path.join(ROOT, 'public/.htaccess'), 'utf8')
const constMatch = seoRuntime.match(/const SPORTA_SEO_CATEGORY_PATHS = \[([^\]]*)\];/)
const constPaths = constMatch ? [...constMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]) : []
is(JSON.stringify(constPaths) === JSON.stringify(CATEGORY_SLUGS.map((s) => `/shop/${s}`)), 'seo-runtime.php lists the same six paths as the module')
is(seoPage.includes("preg_match('~^/shop/([a-z]+)$~D', $path, $match) && isset(sporta_seo_landings()[$match[1]])") && CATEGORY_SLUGS.every((slug) => new RegExp(`'${slug}' => \\[`).test(seoPage)), "seo-page.php routes every /shop/<slug> that is in its landing table to the page head")
is(/SPORTA_SEO_CATEGORY_PATHS/.test(sitemapPhp), 'sitemap-categories.php lists the six paths (its own child sitemap)')
is(htaccess.includes('RewriteRule ^shop/(women|men|leggings|tops|jackets|accessories)/?$ /api/seo-page.php [END]') && htaccess.includes('RewriteRule ^shop/(women|men|leggings|tops|jackets|accessories)/?$ /index.html [L]'), '.htaccess admits the six paths to the page head and to the shell (their own rules)')
is(htaccess.includes('RewriteRule ^women/?$ https://www.sporta.com.kw/shop/women'), '.htaccess sends the old top-level /women to the landing page (not ?category=)')
// the head copy of seo-page.php is the module's copy, string for string
const phpStrings = (slug) => {
  const m = seoPage.match(new RegExp(`'${slug}' => \\[('(?:[^'\\\\]|\\\\.)*'),\\s*('(?:[^'\\\\]|\\\\.)*'),\\s*('(?:[^'\\\\]|\\\\.)*'),\\s*('(?:[^'\\\\]|\\\\.)*'),`))
  if (!m) return null
  return [m[1], m[2], m[3], m[4]].map((s) => s.slice(1, -1).replace(/\\'/g, "'").replace(/\\\\/g, '\\'))
}
let headOk = true
for (const p of CATEGORY_PAGES) {
  const got = phpStrings(p.slug)
  const want = [p.ar.title, p.en.title, p.ar.description, p.en.description]
  if (!got || got.some((g, i) => g !== want[i])) { headOk = false; console.log(`     head copy differs for ${p.slug}`) }
}
is(headOk, 'seo-page.php carries the same titles and descriptions for the six pages, in both languages')
is(seoPage.includes('sporta-static-org:') && seoPage.includes('$organization !== null && !empty($meta[\'indexable\'])'),
  'seo-page.php takes the static OnlineStore out only when it prints its own organisation')
is(seoPage.includes("'@type' => 'OnlineStore'") && seoPage.includes("'@id' => SPORTA_SEO_ORIGIN . '/#store'"),
  'the server organisation is one OnlineStore with the store\'s @id (the WebSite publisher points at it)')
const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
is((indexHtml.match(/<!--\s*sporta-static-org:/g) || []).length === 1, 'index.html carries the static store block once, marked for the server to replace')
const headOnly = indexHtml.slice(0, indexHtml.indexOf('</head>'))
is(!/KNET|free exchange|14-day|2-day|two-day/i.test(headOnly.replace(/sporta-admin-knet/g, '')), 'the home page head makes no KNET, free-exchange or return-window claim')
is(!/KNET/.test(indexHtml.replace(/sporta-admin-knet/g, '')), 'index.html names no KNET anywhere (payment is cash on delivery)')

// ---------------------------------------------------------------- the rendered pages
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
async function open(url, w = 1280) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1, isMobile: w < 800, hasTouch: w < 800 })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(e.message.slice(0, 160)))
  await page.route(/typekit|fonts\.googleapis|gstatic/, (r) => r.abort())
  await page.goto(url, { waitUntil: 'networkidle' })
  return { ctx, page, errs }
}

const api = await fetch(`${BASE}/api/api.php?r=products`).then((r) => r.json()).catch(() => null)
const products = Array.isArray(api) ? api : api?.products ?? []
is(products.length > 0, `the live-shaped products API answers (${products.length} products on the rig)`)
const expectedSlugs = (slug) => products
  .filter((p) => CATEGORY_PAGES.find((c) => c.slug === slug).match({ category: p.category, name: { en: p.name_en, ar: p.name_ar } }))
  .map((p) => p.slug).sort()

for (const slug of SLUGS) {
  for (const lang of ['ar', 'en']) {
    const url = `${BASE}/shop/${slug}${lang === 'en' ? '?lang=en' : ''}`
    const { ctx, page, errs } = await open(url, 1280)
    const page1 = CATEGORY_PAGES.find((c) => c.slug === slug)
    const want = page1[lang]
    const h1 = (await page.locator('main h1').first().textContent().catch(() => '')).trim()
    is(h1 === want.h1, `${slug} ${lang}: the H1 is "${want.h1}"`, `got "${h1}"`)
    const head = await page.evaluate(() => ({
      title: document.title,
      desc: document.querySelector('meta[name="description"]')?.getAttribute('content') || '',
      robots: document.querySelector('meta[name="robots"]')?.getAttribute('content') || '',
      canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
      alternates: [...document.querySelectorAll('link[rel="alternate"][hreflang]')].map((l) => l.getAttribute('hreflang')).sort().join(','),
      ld: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => { try { return JSON.parse(s.textContent) } catch { return null } }).filter(Boolean),
    }))
    is(head.desc === want.description, `${slug} ${lang}: the meta description is the page's own`)
    is(head.title.startsWith(want.title), `${slug} ${lang}: the title is the page's own`, head.title)
    is(/index/.test(head.robots) && !/noindex/.test(head.robots), `${slug} ${lang}: the page is indexable`, head.robots)
    const selfCanon = lang === 'en' ? `https://www.sporta.com.kw/shop/${slug}?lang=en` : `https://www.sporta.com.kw/shop/${slug}`
    is(head.canonical === selfCanon, `${slug} ${lang}: the canonical is this language's own address`, head.canonical)
    is(head.alternates === 'ar,en,x-default', `${slug} ${lang}: hreflang ar, en and x-default`, head.alternates)
    // The grid shows 12 at a time: press its own "load more" button until the whole list is on the page.
    for (let k = 0; k < 6; k++) {
      const more = page.locator('main button.btn-ghost.text-accent')
      if (!(await more.count())) break
      await more.first().click()
      await page.waitForTimeout(300)
    }
    const shown = await page.evaluate(() => [...document.querySelectorAll('main a[href^="/product/"]')].map((a) => a.getAttribute('href').replace('/product/', '')))
    const uniqueShown = [...new Set(shown)].sort()
    const want2 = expectedSlugs(slug)
    is(JSON.stringify(uniqueShown) === JSON.stringify(want2), `${slug} ${lang}: the page lists exactly its ${want2.length} products`, `shown ${uniqueShown.length}`)
    const ld = head.ld.flatMap((n) => (n['@graph'] ? n['@graph'] : [n]))
    const coll = ld.find((n) => n['@type'] === 'CollectionPage')
    const il = ld.find((n) => n['@type'] === 'ItemList')
    is(!!coll && coll.name === want.h1, `${slug} ${lang}: a CollectionPage names the page`)
    is(il && il.numberOfItems === want2.length, `${slug} ${lang}: the ItemList counts its ${want2.length} products`, il ? String(il.numberOfItems) : 'none')
    const nav = await page.evaluate(() => [...document.querySelectorAll('nav[aria-label] a[href^="/shop/"]')].map((a) => a.getAttribute('href')))
    const others = SLUGS.filter((s) => s !== slug).map((s) => `/shop/${s}`)
    is(others.every((o) => nav.includes(o)), `${slug} ${lang}: the page links the other five landing pages`)
    const sideways = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)
    is(!sideways, `${slug} ${lang}: no sideways scroll at 1280`)
    is(errs.length === 0, `${slug} ${lang}: no page error`, errs.join(' | '))
    await ctx.close()
  }
}

// filtered addresses say noindex; /shop says index
for (const [name, q] of [['?category=men', '?category=men'], ['?q=hoodie', '?q=hoodie'], ['?sale=1', '?sale=1'], ['?brand=vanquish', '?brand=vanquish']]) {
  const { ctx, page, errs } = await open(`${BASE}/shop${q}`, 1280)
  const r = await page.evaluate(() => document.querySelector('meta[name="robots"]')?.getAttribute('content') || '')
  const can = await page.evaluate(() => !!document.querySelector('link[rel="canonical"]'))
  is(/noindex/.test(r) && !can, `/shop${name}: noindex and no canonical`, `robots "${r}"`)
  is(errs.length === 0, `/shop${name}: no page error`, errs.join(' | '))
  await ctx.close()
}
{
  const { ctx, page } = await open(`${BASE}/shop`, 1280)
  const r = await page.evaluate(() => document.querySelector('meta[name="robots"]')?.getAttribute('content') || '')
  is(!/noindex/.test(r), '/shop itself is indexable', r)
  const can = await page.evaluate(() => document.querySelector('link[rel="canonical"]')?.getAttribute('href'))
  is(can === 'https://www.sporta.com.kw/shop', '/shop canonicalises to itself')
  await ctx.close()
}

// an unknown landing slug is the not-found page
{
  const { ctx, page } = await open(`${BASE}/shop/nope-nothing`, 1280)
  const r = await page.evaluate(() => document.querySelector('meta[name="robots"]')?.getAttribute('content') || '')
  is(/noindex/.test(r), '/shop/nope-nothing says noindex (the not-found page)', r)
  await ctx.close()
}

// the track page is a private lookup: noindex
{
  const { ctx, page } = await open(`${BASE}/track`, 1280)
  const r = await page.evaluate(() => document.querySelector('meta[name="robots"]')?.getAttribute('content') || '')
  is(/noindex/.test(r), '/track says noindex (an order lookup is not a landing page)', r)
  await ctx.close()
}

// the home tiles point at the landing pages
{
  const { ctx, page } = await open(`${BASE}/`, 1280)
  const hrefs = await page.evaluate(() => [...document.querySelectorAll('a[href]')].map((a) => a.getAttribute('href')))
  is(['/shop/men', '/shop/women', '/shop/accessories'].every((h) => hrefs.includes(h)), 'the home category tiles link to the landing pages')
  const desc = await page.evaluate(() => document.querySelector('meta[name="description"]')?.getAttribute('content') || '')
  is(!/KNET|free exchange|14-day|2-day/i.test(desc), 'the home page meta description makes no KNET or return-window claim', desc.slice(0, 90))
  await ctx.close()
}

// the product page: the schema names a real photo or none, and the price is the API's
{
  const sample = products[0]
  if (sample) {
    const { ctx, page, errs } = await open(`${BASE}/product/${sample.slug}`, 1280)
    const ld = await page.evaluate(() => [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => { try { return JSON.parse(s.textContent) } catch { return null } }).filter(Boolean))
    const prod = ld.flatMap((n) => (n['@graph'] ? n['@graph'] : [n])).find((n) => n['@type'] === 'Product')
    is(!!prod, `the product page ${sample.slug} has a Product schema`)
    if (prod) {
      is(!prod.image || !/og-image\.png/.test(String(prod.image)), 'the product schema names no brand-card placeholder as its image', String(prod.image || ''))
      is(prod.offers?.price === Number(sample.price).toFixed(3), 'the schema price is the API price', `${prod.offers?.price} vs ${sample.price}`)
      const bc = ld.flatMap((n) => (n['@graph'] ? n['@graph'] : [n])).find((n) => n['@type'] === 'BreadcrumbList')
      is(!!bc && bc.itemListElement.length === 3, 'the product page has a three-step BreadcrumbList')
    }
    is(errs.length === 0, `the product page ${sample.slug}: no page error`, errs.join(' | '))
    await ctx.close()
  } else is(false, 'a product is available on the rig to check its schema')
}

// About: no KNET, no T-Pay, in the page's text or its meta, in both languages
for (const lang of ['ar', 'en']) {
  const { ctx, page } = await open(`${BASE}/about${lang === 'en' ? '?lang=en' : ''}`, 1280)
  const text = await page.evaluate(() => document.body.innerText)
  const desc = await page.evaluate(() => document.querySelector('meta[name="description"]')?.getAttribute('content') || '')
  const ldText = await page.evaluate(() => [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent).join(' '))
  is(!/KNET|كي ?نت|T-?Pay|تي-?باي/i.test(text + desc + ldText), `about ${lang}: no KNET or T-Pay claim on the page, in its meta or its schema`)
  is(!/free exchange|استبدال مجاني/i.test(desc), `about ${lang}: the meta description names no free exchange`, desc.slice(0, 80))
  await ctx.close()
}

await browser.close()
console.log(`\n${pass} ok, ${fail} FAIL`)
process.exit(fail ? 1 : 0)
