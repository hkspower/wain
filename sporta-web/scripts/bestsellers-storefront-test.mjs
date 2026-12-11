// BEST SELLERS 1212 (owner, 2026-12-11: "sales ranking"): the home page's best-seller row, the last block of public/sporta-features.js.
//
//   npm run test:bestsellers-storefront     needs the capture of the live storefront (SPORTA_LIVE_CAPTURE=<dir>); without it: SKIP, exit 0.
//                                            Rig-free: the two API reads are answered by the test, nothing reaches a server.
//
// On the REAL compiled storefront (the capture, with the add-ons of this repo):
//   SHOWN        on / in Arabic and on /?lang=en: one section, directly above the footer, titled for the language, with the ranked
//                cards in rank order (a listed product only; an unlisted slug is skipped), each a link to /product/<slug> (with
//                ?lang=en in English), its name, its KWD price with three decimals, a struck list price on a sale, and a "shop all"
//                link to /shop (or /shop?lang=en). No sideways scroll at 390 px.
//   HIDDEN       fewer than four matches (the server's rule, repeated here), an empty ranking, the route missing (404), any other
//                page (/shop, a product page): no section, no error.
//   DARK         the card takes the dark surface under html.dark.
//   RESILIENCE   the section is removed by hand: it comes back. The language changes: it is rebuilt in the new language.
//   MUTATION     each rule is cut in a copy of the script and the matching check must fail.
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { PUB, serveLive, liveDir } from './lib/add-to-cart-ux-live.mjs'

if (!liveDir()) { console.log('SKIP: no capture of the live storefront on this machine (set SPORTA_LIVE_CAPTURE=<dir>); nothing was measured'); process.exit(0) }
const CHROME = process.env.CHROMIUM_PATH || (existsSync('/opt/pw-browsers/chromium-1243/chrome-linux64/chrome') ? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' : '/opt/pw-browsers/chromium')
const FEAT = readFileSync(join(PUB, 'sporta-features.js'), 'utf8')
let pass = 0
let fail = 0
setTimeout(() => { console.log('FAIL watchdog: the suite did not finish in 20 minutes'); process.exit(1) }, 20 * 60 * 1000).unref()
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 70 - t.length))}`)

// Six listed products (one with a sale), one more listed but never ranked, and a ranked slug that is not listed at all.
const prod = (slug, en, ar, price, extra = {}) => ({ slug, name_en: en, name_ar: ar, price, list_price: price, on_sale: false, image: null, images: null, category: 'men', ...extra })
const PRODUCTS = [
  prod('bs-tee', 'Tee One', 'تيشيرت واحد', 6.5),
  prod('bs-short', 'Short Two', 'شورت اثنان', 7.25, { on_sale: true, list_price: 9 }),
  prod('bs-jacket', 'Jacket Three', 'جاكيت ثلاثة', 22),
  prod('bs-bag', 'Bag Four', 'شنطة أربعة', 15.5),
  prod('bs-cap', 'Cap Five', 'كاب خمسة', 4),
  prod('bs-hood', 'Hood Six', 'هودي ستة', 18),
  prod('bs-never', 'Never Sold', 'لم يُبَع', 3)
]
const RANK = ['bs-tee', 'bs-short', 'bs-jacket', 'bs-bag', 'bs-cap', 'bs-hood', 'bs-unlisted']
const SHOWN = ['bs-tee', 'bs-short', 'bs-jacket', 'bs-bag', 'bs-cap', 'bs-hood']
const OK = { bestsellers: { slugs: RANK }, products: PRODUCTS }
const THREE = { bestsellers: { slugs: ['bs-tee', 'bs-short', 'bs-jacket'] }, products: PRODUCTS }
const EMPTY = { bestsellers: { slugs: [] }, products: PRODUCTS }
const MISSING = { products: PRODUCTS }

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const closeQuietly = (x) => Promise.race([x.close().catch(() => {}), new Promise((r) => setTimeout(r, 10000).unref())])

// What the page shows, read in the page.
const FACTS = () => {
  const sec = document.getElementById('sporta-bestsellers')
  const foot = document.querySelector('footer')
  const cards = sec ? [...sec.querySelectorAll('a.sbs__card')] : []
  const imgs = sec ? [...sec.querySelectorAll('img.sbs__img')] : []
  const cardBg = cards[0] ? getComputedStyle(cards[0]).backgroundColor : null
  return {
    path: location.pathname,
    present: !!sec,
    count: document.querySelectorAll('#sporta-bestsellers').length,
    lang: sec ? sec.getAttribute('data-lang') : null,
    title: sec && sec.querySelector('h2') ? sec.querySelector('h2').textContent : null,
    hrefs: cards.map((a) => a.getAttribute('href')),
    names: cards.map((a) => (a.querySelector('.sbs__name') || {}).textContent || ''),
    prices: cards.map((a) => (a.querySelector('.sbs__price') || {}).textContent || ''),
    was: cards.map((a) => { const w = a.querySelector('.sbs__was'); return w ? w.textContent : null }),
    shopHref: sec && sec.querySelector('.sbs__all') ? sec.querySelector('.sbs__all').getAttribute('href') : null,
    beforeFooter: !!sec && sec.nextElementSibling === foot,
    imgDisplay: imgs.map((i) => getComputedStyle(i).display),
    cardBg,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
  }
}

// One page load: the API answers (fixtures), an optional script override, an optional action on the page, then the facts.
async function probe(path, { api = {}, js = null, after = null, width = 390 } = {}) {
  const srv = await serveLive({ api, js: js === null ? {} : { 'sporta-features.js': js } })
  const ctx = await browser.newContext({ viewport: { width, height: 844 } })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e.message)))
  try {
    await page.goto(srv.base + path, { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => !!document.querySelector('footer'), null, { timeout: 30000 })
    await page.waitForLoadState('networkidle').catch(() => {})
    await page.waitForTimeout(700)
    if (after) await after(page)
    const facts = await page.evaluate(FACTS)
    return { ...facts, errors }
  } finally {
    await closeQuietly(ctx)
    await srv.close()
  }
}

// ----------------------------------------------------------------------------------------------------------- SHOWN
head('SHOWN: the row on the home page, Arabic and English, 390 px')
const ar = await probe('/', { api: OK })
is(ar.count === 1, 'one row on the home page, not two', `count ${ar.count}`)
is(ar.present && ar.lang === 'ar', 'the row is in Arabic on /', JSON.stringify({ present: ar.present, lang: ar.lang }))
is(ar.beforeFooter, 'the row sits directly above the footer')
is(ar.title === 'الأكثر مبيعًا', 'the Arabic heading', ar.title)
is(JSON.stringify(ar.hrefs) === JSON.stringify(SHOWN.map((s) => '/product/' + s)), 'six cards in rank order; the unlisted slug is skipped',
  JSON.stringify(ar.hrefs))
is(ar.names[0] === 'تيشيرت واحد', 'the card name is the Arabic name', ar.names[0])
is(ar.prices.every((p) => /\d\.\d{3}/.test(p)), 'every price has three decimals', JSON.stringify(ar.prices))
is(ar.prices[0].includes('6.500'), 'a 6.5 KWD product reads 6.500', ar.prices[0])
is(ar.was[1] !== null && ar.was[1].includes('9.000') && ar.was.filter((w) => w !== null).length === 1, 'only the sale card shows its struck list price (9.000)', JSON.stringify(ar.was))
is(ar.shopHref === '/shop', 'the "shop all" link goes to /shop', ar.shopHref)
is(ar.overflow <= 0, 'no sideways scroll at 390 px', `overflow ${ar.overflow}`)
is(ar.errors.length === 0, 'no page error on the home page', ar.errors.join(' | '))

const en = await probe('/?lang=en', { api: OK })
is(en.present && en.lang === 'en' && en.title === 'Best sellers', 'the row is in English on /?lang=en', JSON.stringify({ lang: en.lang, title: en.title }))
is(en.hrefs.every((h) => h.endsWith('?lang=en')), 'English card links keep ?lang=en', JSON.stringify(en.hrefs))
is(en.shopHref === '/shop?lang=en', 'English "shop all" keeps the language', en.shopHref)
is(en.prices.every((p) => /KWD/.test(p) && /\d\.\d{3}/.test(p)), 'English prices read KWD with three decimals', JSON.stringify(en.prices))
is(en.errors.length === 0, 'no page error in English', en.errors.join(' | '))

// ----------------------------------------------------------------------------------------------------------- HIDDEN
head('HIDDEN: fewer than four, an empty ranking, no route, other pages')
const three = await probe('/', { api: THREE })
is(!three.present, 'three matches: no row (the four-product minimum)', JSON.stringify(three.hrefs))
const empty = await probe('/', { api: EMPTY })
is(!empty.present, 'an empty ranking: no row')
const missing = await probe('/', { api: MISSING })
is(!missing.present && missing.errors.length === 0, 'no bestsellers route (404): no row and no error', missing.errors.join(' | '))
const product = await probe('/product/bs-tee', { api: OK })
is(!product.present, 'a product page: no row')
const shop = await probe('/shop', { api: OK })
is(!shop.present, 'the shop page: no row')

// ----------------------------------------------------------------------------------------------------------- DARK
head('DARK: the card under html.dark')
const dark = await probe('/', { api: OK, after: async (page) => { await page.evaluate(() => document.documentElement.classList.add('dark')); await page.waitForTimeout(150) } })
is(dark.cardBg === 'rgb(30, 31, 35)', 'the dark card is the dark surface #1e1f23', dark.cardBg)

// ----------------------------------------------------------------------------------------------------------- RESILIENCE
head('RESILIENCE: removed by hand, language changed')
const back = await probe('/', { api: OK, after: async (page) => { await page.evaluate(() => document.getElementById('sporta-bestsellers').remove()); await page.waitForTimeout(400) } })
is(back.present && back.count === 1, 'a row removed by hand comes back, once', `present ${back.present} count ${back.count}`)
const flip = await probe('/', { api: OK, after: async (page) => { await page.evaluate(() => { document.documentElement.lang = 'en' }); await page.waitForTimeout(400) } })
is(flip.present && flip.lang === 'en' && flip.title === 'Best sellers' && flip.count === 1, 'a language change rebuilds the row in English, once', JSON.stringify({ lang: flip.lang, title: flip.title, count: flip.count }))

// ----------------------------------------------------------------------------------------------------------- MUTATION
head('MUTATION: each rule cut in a copy must turn a check red')
// Each cut must match exactly once in the file (the features file has other blocks; the match is the new block's own line).
const MUTANTS = [
  {
    name: 'no four-product minimum',
    from: 'return items.length >= MIN ? items : []',
    to: 'return items.length >= 1 ? items : []',
    run: (js) => probe('/', { api: THREE, js }),
    red: (f) => f.present
  },
  {
    name: 'row on every page, not only home',
    from: "function isHome() { return location.pathname === '/' || location.pathname === '/index.html' }\n  function make(tag, cls) {",
    to: 'function isHome() { return true }\n  function make(tag, cls) {',
    run: (js) => probe('/product/bs-tee', { api: OK, js }),
    red: (f) => f.present
  },
  {
    name: 'English links lose ?lang=en',
    from: "a.href = '/product/' + encodeURIComponent(String(p.slug)) + (l === 'en' ? '?lang=en' : '')",
    to: "a.href = '/product/' + encodeURIComponent(String(p.slug))",
    run: (js) => probe('/?lang=en', { api: OK, js }),
    red: (f) => f.hrefs.some((h) => !h.endsWith('?lang=en'))
  },
  {
    name: 'ranking order reversed',
    from: 'return items.length >= MIN ? items : []',
    to: 'return items.length >= MIN ? items.reverse() : []',
    run: (js) => probe('/', { api: OK, js }),
    red: (f) => JSON.stringify(f.hrefs) !== JSON.stringify(SHOWN.map((s) => '/product/' + s))
  },
  {
    name: 'at most three cards',
    from: 'var MAX_CARDS = 8',
    to: 'var MAX_CARDS = 3',
    run: (js) => probe('/', { api: OK, js }),
    red: (f) => f.hrefs.length !== SHOWN.length
  }
]
for (const m of MUTANTS) {
  const cut = FEAT.split(m.from)
  if (cut.length !== 2) { is(false, `MUTANT ${m.name}: the cut text occurs exactly once in the file`, `found ${cut.length - 1} times`); continue }
  const f = await m.run(FEAT.replace(m.from, m.to))
  is(m.red(f), `MUTANT ${m.name}: a check goes red with the rule cut`, JSON.stringify({ present: f.present, hrefs: f.hrefs }))
}

await browser.close()
console.log(`\n${pass} ok, ${fail} FAIL`)
process.exit(fail ? 1 : 0)
