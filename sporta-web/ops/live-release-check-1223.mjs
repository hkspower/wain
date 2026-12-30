// Read-only check of the live site after the website release of 2026-12-23 (release A: top bar, promotions and totals, icons,
// the Sporta AI page, the back office). Run on the VPS in the Playwright image; BASE defaults to the live shop.
//
//   ENTRY=index-XXXX.js        the entry the release built (the check fails when another one is served)
//   ACCOUNT=/sporta-account.html   on a local copy: the live server's .htaccess turns /account into that file, a plain file server does not
//
// It opens pages and reads them. It never signs in, never presses an order button, never sends a question to Sporta AI. The bag page and the
// checkout ask the server to PRICE a bag, as every visitor's page does: that is a calculation and stores nothing.
import { chromium } from 'playwright'

const BASE = process.env.BASE || 'https://www.sporta.com.kw'
const ENTRY = process.env.ENTRY || ''
const ACCOUNT = process.env.ACCOUNT || '/account'
let bad = 0, good = 0
const is = (c, name, detail = '') => { if (c) good++; else bad++; if (!c || process.env.VERBOSE) console.log(c ? 'ok  ' : 'FAIL', name, String(detail).slice(0, 260)) }
const text = async (p) => { const r = await fetch(BASE + p, { redirect: 'manual' }); return { status: r.status, body: await r.text(), type: r.headers.get('content-type') || '', cache: r.headers.get('cache-control') || '' } }

// ---- the files
const home = await text('/')
const entry = (home.body.match(/assets\/(index-[A-Za-z0-9_-]+\.js)/) || [])[1] || ''
is(home.status === 200 && (!ENTRY || entry === ENTRY), 'the home page serves the release', `${entry} (wanted ${ENTRY || 'any'})`)
const scripts = [...home.body.matchAll(/(?:src|href)="\/(assets\/[^"]+\.js)"/g)].map((m) => m[1])
is(scripts.length === 4, 'four scripts on a first visit', scripts.join(' '))
for (const s of scripts) { const r = await text('/' + s); is(r.status === 200 && /javascript/.test(r.type) && (BASE.startsWith('http://127.') || /immutable|max-age=31536000/.test(r.cache)), `${s} is served and cached for a year`, `${r.status} ${r.type} ${r.cache}`) }
const sw = await text('/sw.js'); is(sw.status === 200 && /javascript/.test(sw.type), 'the service worker is served', sw.status)
const list = JSON.parse((await text('/api/api.php?r=products')).body)
is(Array.isArray(list) && list.length >= 25, 'the products are listed', list.length)
const conf = JSON.parse((await text('/api/api.php?r=checkout_config')).body)
is(Array.isArray(conf.methods) && conf.methods.length > 0, 'the checkout has a payment method', JSON.stringify(conf.methods))
const p1 = list.find((p) => p.sale_price) || list[0]

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] } : {})
const measure = () => {
  const seen = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' ? { x: r.left, y: r.top, w: r.width, h: r.height } : null }
  // Sporta AI fills the screen and has a bar of its own; every other page has the shop's
  const bar = document.querySelector('.app-header') || document.querySelector('.ai-bar')
  const logo = bar && [...bar.querySelectorAll('img')].map(seen).find(Boolean)
  // the announcement is one line across the whole screen (28px by design), not a button beside others
  const small = [...(bar ? bar.querySelectorAll('a:not(.tb-ann), button') : [])].map((e) => [e.getAttribute('aria-label') || e.textContent.trim().slice(0, 20), seen(e)]).filter(([, r]) => r && (r.w < 43.5 || r.h < 43.5) && r.y > -40).map(([n, r]) => `${n} ${Math.round(r.w)}x${Math.round(r.h)}`)
  return {
    h1: document.querySelector('h1')?.textContent.trim().slice(0, 50) || '', wide: document.documentElement.scrollWidth - innerWidth,
    bar: !!seen(bar), logoOff: logo ? Math.round(Math.abs(logo.x + logo.w / 2 - innerWidth / 2)) : null, small,
    dir: getComputedStyle(document.documentElement).direction, notFound: /Page not found|الصفحة غير موجودة/.test(document.body.innerText),
    icons: [...document.querySelectorAll('svg')].filter((s) => { const r = s.getBoundingClientRect(); return r.width && Math.abs(r.width - r.height) > 1 && s.getAttribute('viewBox') === '0 0 24 24' }).length,
  }
}
const views = [['ar', 390], ['en', 390], ['ar', 1280], ['en', 1280]]
await Promise.all(views.map(async ([lang, width]) => {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: width < 600, isMobile: width < 600 })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(`${new URL(page.url()).pathname}: ${e.message}`))
  const q = lang === 'en' ? '?lang=en' : ''
  const go = async (path) => { await page.goto(BASE + path + (path.includes('?') ? q.replace('?', '&') : q), { waitUntil: 'load', timeout: 60000 }); await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {}); return page.evaluate(measure) }
  for (const path of ['/', '/shop', '/shop?category=men', '/product/' + p1.slug, '/about', '/contact', '/returns', '/track', '/terms', '/privacy', '/wishlist', '/ai', '/cart']) {
    const m = await go(path); const at = `${path} ${lang} ${width}`
    is(m.h1 !== '' || path === '/ai', `${at} has a heading`, m.h1)
    is(!m.notFound, `${at} is a real page`)
    is(m.wide <= 0, `${at} does not scroll sideways`, m.wide)
    is(m.dir === (lang === 'ar' ? 'rtl' : 'ltr'), `${at} reads the right way`, m.dir)
    is(m.bar, `${at} has the top bar`)
    is(m.small.length === 0, `${at} top bar controls are 44px`, m.small.join('; '))
    is(m.icons === 0, `${at} icons are square`, m.icons)
    // a product page has the way back in the logo's place, and Sporta AI has its own bar
    if (path !== '/ai' && !path.startsWith('/product/')) is(m.logoOff !== null && m.logoOff <= 3, `${at} the logo is centred`, m.logoOff)
  }
  // the announcement still has its words once the add-on scripts have settled (they removed them on 23 December)
  await go('/'); await page.waitForTimeout(3500)
  for (const step of ['after 3.5 s', 'after opening the shop']) {
    const line = await page.evaluate(() => { const a = document.querySelector('.tb-ann'); return a ? a.textContent.trim() : null })
    is(line === null || line.length > 5, `the announcement line has its words ${step} (${lang} ${width})`, JSON.stringify(line))
    await page.locator('.app-header a.tb-tab').nth(1).click(); await page.waitForTimeout(1500)
  }
  // a bag of one real piece, priced by the server (nothing is ordered)
  const v = JSON.parse((await text('/api/api.php?r=stock')).body)
  const rows = Array.isArray(v) ? v : Object.entries(v).flatMap(([slug, sizes]) => Object.entries(sizes || {}).map(([size, r]) => ({ slug, size, ...(typeof r === 'object' ? r : { in_stock: !!r }) })))
  const row = rows.find((r) => list.some((p) => p.slug === r.slug) && (r.in_stock || r.inStock || Number(r.stock) > 0))
  const piece = list.find((p) => p.slug === row?.slug) || p1
  await page.evaluate(([p, size]) => localStorage.setItem('sporta_cart', JSON.stringify([{ key: `${p.slug}__${size}__-`, slug: p.slug, size, fit: null, sku: null, name: { ar: p.name_ar, en: p.name_en }, price: p.sale_price ?? p.price, image: p.image, qty: 1 }])), [piece, row?.size || 'M'])
  await go('/cart'); await page.waitForTimeout(2500)
  const bag = await page.evaluate(() => { const s = document.querySelector('[data-bag-summary]'); return s ? { text: s.innerText, busy: !!s.querySelector('[data-sum-wait]') } : null })
  is(!!bag && !bag.busy && /\d/.test(bag.text), `the bag page prices a real piece (${lang} ${width})`, bag && bag.text.replace(/\s+/g, ' '))
  await go('/checkout'); await page.waitForTimeout(2500)
  const co = await page.evaluate(() => { const t = document.querySelector('[data-checkout-total]'); return { total: t ? t.textContent.trim() : '', busy: document.querySelector('[data-checkout-sums]')?.getAttribute('aria-busy') === 'true', fields: document.querySelectorAll('main form input, main form select').length, wide: document.documentElement.scrollWidth - innerWidth } })
  is(co.total !== '' && /\d/.test(co.total) && !co.busy, `the checkout shows the total (${lang} ${width})`, JSON.stringify(co))
  is(co.fields >= 5 && co.wide <= 0, `the checkout form is there (${lang} ${width})`, JSON.stringify(co))
  // the pages with a shell of their own
  await go(ACCOUNT); is(await page.evaluate(() => !!document.querySelector('form input') && !/Page not found|الصفحة غير موجودة/.test(document.body.innerText)), `/account shows its form (${lang} ${width})`)
  await go('/backends'); await page.waitForSelector('input[type=password]', { timeout: 20000 }).catch(() => {})
  is(await page.evaluate(() => !!document.querySelector('input[type=password]') && document.documentElement.scrollWidth <= innerWidth), `/backends shows its sign-in (${lang} ${width})`)
  is(errors.length === 0, `no page error (${lang} ${width})`, errors.join(' | '))
  await ctx.close()
}))
await browser.close()
console.log(`LIVE_CHECK_END ok=${good} failures=${bad}`)
process.exit(bad ? 1 : 0)
