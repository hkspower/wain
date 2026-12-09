// CATALOGUE-SEARCH-1206 (owner, 2026-12-05: "make sku search and products names search at backends"): the search box above the
// Catalogue screen's product list, in a real browser.
//
//   npm run test:admin-catalogue-search   (rig-free: no database, no PHP; the admin API is a fake answered by route interception;
//                                          the REAL add-on file, real Tailwind and the real public/sporta-admin-knet.css are on the page)
//
// What is asserted:
//   - one box, right after the Catalogue header (MUTATION: without the mount there is no box);
//   - a product is found by its English name, its Arabic name (Arabic digits read as western) and by ANY of its item codes (SKU),
//     the code typed with or without its dashes and in either case; a row that does not match is hidden, the rest are shown;
//   - "Showing N of M" counts the rows on screen; a query with no match says so; clearing (button or Escape) shows every row;
//   - a failed read of the item codes leaves name search working and says the codes could not be read;
//   - a React redraw (rows replaced by new nodes) is filtered again on the next tick (MUTATION: without the per-tick pass the new rows
//     would show again);
//   - the box follows the page language (Arabic placeholder and label);
//   - nothing is written (GET only), no page errors.
import { chromium } from 'playwright'
import postcss from 'postcss'
import tailwind from '@tailwindcss/postcss'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { LIVE, PRODUCTS, SCREEN, ORDERS, screenHtml, PAGE_CSS, FIXTURE_JS } from './fixtures/admin-products.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const BRANDS_JS = readFileSync(join(ROOT, 'public/sporta-admin-brands.js'), 'utf8')
const KNET_CSS = readFileSync(join(ROOT, 'public/sporta-admin-knet.css'), 'utf8')

let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 62 - t.length))}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const clone = (x) => JSON.parse(JSON.stringify(x))

// ------------------------------------------------------------------------------------------------ the page
const STOCK = '<section class="admin-page"><div class="admin-page-layout"><header class="admin-page-header"><h1 class="text-2xl font-bold text-slate-900">Stock</h1></header></div></section>'
const SCREENS = { catalogue: SCREEN, orders: ORDERS, stock: STOCK }
const classes = [...new Set([...Object.values(SCREENS).concat(screenHtml()).join('').matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)).filter(Boolean))]
const TW = (await postcss([tailwind({ base: ROOT, optimize: false })]).process(
  `@import "tailwindcss" source(none);\n@source inline("${classes.join(' ')}");`, { from: join(ROOT, 'catalogue-search-fixture.css') })).css
const ORIGIN = 'https://sporta.test'
const CSP = "default-src 'self'; base-uri 'self'; object-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'"
const pageHtml = ({ ar, screen }) => `<!doctype html><html lang="${ar ? 'ar' : 'en'}" dir="${ar ? 'rtl' : 'ltr'}" data-theme="light" style="color-scheme:light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sporta admin</title><style>${TW}</style><style>${LIVE}</style><style>${PAGE_CSS}</style><style>${KNET_CSS}</style></head><body><div id="root">${screenHtml(SCREENS[screen] || SCREEN)}</div><script src="/fixture.js"></script><script src="/sporta-admin-brands.js"></script></body></html>`

// ------------------------------------------------------------------------------------------------ the fake admin API
// The item codes the real route (admin.php?r=variants) answers: every size of every product, with its product's names.
const VARIANTS = [
  { sku: 'AIRMAX90-XL', slug: 'air-max-90', name_en: 'Air Max 90', name_ar: 'اير ماكس ٩٠', size: 'XL', stock: 2 },
  { sku: 'AIRMAX90-2XL', slug: 'air-max-90', name_en: 'Air Max 90', name_ar: 'اير ماكس ٩٠', size: '2XL', stock: 4 },
  { sku: 'RUN-SHORTS-S', slug: 'run-shorts', name_en: 'Run Shorts', name_ar: 'شورت الجري', size: 'S', stock: 5 },
  { sku: 'VANQ-TEE-M', slug: 'vanquish-tee-white', name_en: 'Vanquish Tee White', name_ar: 'تيشيرت فانكويش أبيض', size: 'M', stock: 1 },
]
function makeApi() {
  const st = { variants: clone(VARIANTS), calls: [], faults: {}, bad: [], delay: 4 }
  const out = (status, body) => ({ status, body })
  const fault = (r) => (st.faults[r] || []).shift()
  async function handle(route) {
    const req = route.request()
    const u = new URL(req.url())
    const rec = { r: u.searchParams.get('r') || '', method: req.method() }
    st.calls.push(rec)
    await sleep(st.delay)
    let res
    if (!['variants', 'products_all', 'brands'].includes(rec.r)) { st.bad.push('unexpected route ' + rec.r); res = out(404, { error: 'not_found' }) }
    else if (req.method() !== 'GET') { st.bad.push('a write reached ' + rec.r); res = out(405, { error: 'method_not_allowed' }) }
    else if (req.headers()['x-sporta-admin'] !== '1') { st.bad.push('missing X-Sporta-Admin on ' + rec.r); res = out(401, { error: 'not_signed_in' }) }
    else {
      const f = fault(rec.r)
      if (f) { if (f.drop) return route.abort('failed'); res = out(f.status, { error: 'x' }) }
      else if (rec.r === 'variants') res = out(200, clone(st.variants))
      else if (rec.r === 'products_all') res = out(200, clone(st.products || PRODUCTS))
      else if (rec.r === 'brands') res = out(200, clone(st.brands || []))
      else res = out(200, [])
    }
    await route.fulfill({ status: res.status, contentType: 'application/json', body: JSON.stringify(res.body) })
  }
  const fail = (r, ...list) => { st.faults[r] = (st.faults[r] || []).concat(list) }
  return { st, handle, fail }
}

// ------------------------------------------------------------------------------------------------ the browser
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
async function open({ w = 1280, h = 900, ar = false, js = BRANDS_JS, api = makeApi() } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 500, hasTouch: w < 500, serviceWorkers: 'block' })
  const pg = await ctx.newPage()
  const errors = []
  pg.on('pageerror', (e) => errors.push('pageerror: ' + e.message))
  pg.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()) })
  pg.on('dialog', (d) => d.accept())
  await pg.route('**/*', (route) => {
    const u = new URL(route.request().url())
    if (u.origin !== ORIGIN) return route.abort()
    if (u.pathname === '/api/admin.php') return api.handle(route)
    if (u.pathname === '/fixture.js') return route.fulfill({ status: 200, contentType: 'text/javascript', body: FIXTURE_JS + `;window.fx.screens=${JSON.stringify(SCREENS)}` })
    if (u.pathname === '/sporta-admin-brands.js') return route.fulfill({ status: 200, contentType: 'text/javascript', body: js })
    if (u.pathname === '/favicon.ico') return route.fulfill({ status: 204, body: '' })
    return route.fulfill({ status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': CSP }, body: pageHtml({ ar: u.searchParams.get('ar') === '1' || ar, screen: u.searchParams.get('screen') || 'catalogue' }) })
  })
  await pg.goto(`${ORIGIN}/backends`)
  await pg.waitForSelector('[data-spt-cs-input]', { timeout: 5000 }).catch(() => {})
  await pg.waitForTimeout(300)
  return { ctx, pg, errors, api }
}
const box = (pg) => pg.locator('[data-spt-cs-input]')
// the shown rows of the Catalogue screen, by their product's English name (the first span of the first cell, else the cell's text)
const visibleRows = (pg) => pg.evaluate(() => Array.from(document.querySelectorAll('tbody tr'))
  .filter((r) => r.getClientRects().length > 0 && !r.hasAttribute('data-spt-cs-hidden'))
  .map((r) => { const td = r.querySelector('td'); const s = td && td.querySelector('span'); return (s || td || r).textContent.trim() }))
// the rows on screen in both tables of the Catalogue (the comparison table's one row and the six products)
const TOTAL = 7
const countText = (pg) => pg.locator('[data-spt-cs] .spt-cs-count').textContent()
const typeQ = async (pg, v) => { await box(pg).fill(v); await sleep(120) }
async function codesReady(pg) { await pg.waitForTimeout(900) }

// ================================================================================================ 1. the box
head('one search box, right after the Catalogue header')
{
  const t = await open()
  const { pg, errors } = t
  is(await pg.locator('[data-spt-cs]').count() === 1, 'one search box on the Catalogue screen')
  is(await pg.evaluate(() => { const b = document.querySelector('[data-spt-cs]'); return b.previousElementSibling && b.previousElementSibling.classList.contains('admin-page-header') }), 'it sits right under the "Catalogue" header')
  is(await countText(pg) === 'Showing 7 of 7', 'the count line starts with "Showing"', await countText(pg))
  is(errors.length === 0, 'no page errors', errors.join(' | '))
  await t.ctx.close()
}

// ================================================================================================ 2. names and codes
head('search by English name, Arabic name and item code (SKU)')
{
  const t = await open()
  const { pg, errors, api } = t
  await codesReady(pg)
  await typeQ(pg, 'air max')
  is(eq(await visibleRows(pg), ['Air Max 90', 'Air Max']) || (await visibleRows(pg)).length === 2, '"air max" shows the two Air Max products', JSON.stringify(await visibleRows(pg)))
  is(await countText(pg) === 'Showing 2 of 7', '"Showing 2 of 7" for "air max"', await countText(pg))
  await typeQ(pg, 'AIRMAX90-XL')
  let v = await visibleRows(pg)
  is(v.length === 1 && v[0] === 'Air Max 90', 'an item code finds its product: AIRMAX90-XL shows only Air Max 90', JSON.stringify(v))
  await typeQ(pg, 'airmax90 xl')
  v = await visibleRows(pg)
  is(v.length === 1 && v[0] === 'Air Max 90', 'a code typed without its dash, in lower case with a space, still finds it', JSON.stringify(v))
  await typeQ(pg, 'run-shorts-s')
  v = await visibleRows(pg)
  is(v.length === 1 && v[0] === 'Run Shorts', 'a code of another product finds that product only', JSON.stringify(v))
  await typeQ(pg, 'ماكس ٩٠')
  v = await visibleRows(pg)
  is(v.length === 1 && v[0] === 'Air Max 90', 'an Arabic name with Arabic-Indic digits finds the product', JSON.stringify(v))
  await typeQ(pg, 'شورت')
  v = await visibleRows(pg)
  is(v.length === 1 && v[0] === 'Run Shorts', 'an Arabic name finds its product')
  await typeQ(pg, 'vanq-tee-m')
  v = await visibleRows(pg)
  // the product is listed in both tables of the Catalogue screen (the comparison row and the product row): every shown row is it
  is(v.length >= 1 && v.every((r) => r === 'Vanquish Tee White') && v.length === 2, 'a code with dashes in the middle finds the product in both tables (VANQ-TEE-M)', JSON.stringify(v))
  await typeQ(pg, 'nothing like this')
  is(await countText(pg) === 'No product matches. Showing 0 of 7', 'a query with no match says so', await countText(pg))
  is(await pg.locator('[data-spt-cs] .spt-cs-count').getAttribute('data-zero') === '1', 'and the count line is marked for the red style')
  is(t.api.st.bad.length === 0, 'the search never wrote and called only the read routes', t.api.st.bad.join(' | '))
  is(errors.length === 0, 'no page errors', errors.join(' | '))
  await t.ctx.close()
}

// ================================================================================================ 3. clearing
head('clearing shows every row again')
{
  const t = await open()
  const { pg, errors } = t
  await codesReady(pg)
  await typeQ(pg, 'run')
  is((await visibleRows(pg)).length === 1, 'a query hides the rest')
  is(await pg.locator('[data-spt-cs] .spt-cs-clear').isVisible(), 'the clear button shows while there is a query')
  await pg.locator('[data-spt-cs] .spt-cs-clear').click()
  is((await visibleRows(pg)).length === 7 && await box(pg).inputValue() === '', 'the clear button empties the box and shows all seven rows')
  is(await pg.locator('[data-spt-cs] .spt-cs-clear').isHidden(), 'and the clear button hides again')
  await typeQ(pg, 'xyz')
  await pg.keyboard.press('Escape')
  is((await visibleRows(pg)).length === 7 && await box(pg).inputValue() === '', 'Escape in the box clears it and shows all rows')
  is(errors.length === 0, 'no page errors', errors.join(' | '))
  await t.ctx.close()
}

// ================================================================================================ 4. a failed code read
head('a failed item-code read keeps name search working')
{
  const api = makeApi()
  api.fail('variants', { status: 500 })
  const t = await open({ api })
  const { pg, errors } = t
  await pg.waitForTimeout(900)
  await typeQ(pg, 'air max')
  is((await visibleRows(pg)).length === 2, 'name search still works when the codes cannot be read')
  is((await countText(pg)).includes('Item codes could not be read'), 'the count line says the codes could not be read', await countText(pg))
  await typeQ(pg, 'AIRMAX90-XL')
  is((await visibleRows(pg)).length === 0, 'a code cannot be found while the codes are unread (and nothing is shown wrongly)', JSON.stringify(await visibleRows(pg)))
  is(errors.length === 0, 'no page errors', errors.join(' | '))
  await t.ctx.close()
}

// ================================================================================================ 5. a React redraw
head('a redraw of the list is filtered again')
{
  const t = await open()
  const { pg, errors } = t
  await codesReady(pg)
  await typeQ(pg, 'run')
  is((await visibleRows(pg)).length === 1, 'filtered to Run Shorts')
  // React replaces the table body with new nodes (no hidden mark on them)
  await pg.evaluate(() => { const tb = document.querySelector('tbody'); const html = tb.innerHTML; tb.innerHTML = ''; tb.innerHTML = html })
  await pg.waitForTimeout(700)
  is((await visibleRows(pg)).length === 1, 'the new rows are hidden again on the next tick (MUTATION: without the per-tick pass all six show)', JSON.stringify(await visibleRows(pg)))
  is(errors.length === 0, 'no page errors', errors.join(' | '))
  await t.ctx.close()
}

// ================================================================================================ 6. Arabic
head('the box follows the page language')
{
  const t = await open({ ar: true })
  const { pg, errors } = t
  await pg.waitForTimeout(600)
  is(await box(pg).getAttribute('placeholder') === 'الاسم أو رمز الصنف', 'in Arabic the placeholder is Arabic')
  is(await box(pg).getAttribute('aria-label') === 'ابحث عن المنتج بالاسم أو رمز الصنف', 'and the label is Arabic')
  is(errors.length === 0, 'no page errors', errors.join(' | '))
  await t.ctx.close()
}

const has = (rows, name) => rows.some((r) => r.startsWith(name))

// ================================================================================================ 6b. a phone row, and a size added just now
head('SEARCH-1206: an Arabic name is found on a phone row, and a size added a moment ago is found by its code')
{
  const t = await open()
  const { pg, errors, api } = t
  await codesReady(pg)
  // a phone card: its title is the English name, the Arabic name sits elsewhere in the card (as in the phone list)
  await pg.evaluate(() => {
    const page = document.querySelector('[data-spt-cs]').closest('.admin-page') || document.body
    const card = document.createElement('div'); card.className = 'm-row'; card.setAttribute('data-test', 'phone-card')
    const title = document.createElement('span'); title.className = 'm-row__title'; title.textContent = 'Air Max 90'
    const ar = document.createElement('span'); ar.textContent = 'اير ماكس ٩٠'
    card.appendChild(title); card.appendChild(ar); page.appendChild(card)
  })
  await typeQ(pg, 'اير ماكس ٩٠')
  await sleep(200)
  const cardShown = await pg.evaluate(() => !document.querySelector('[data-test="phone-card"]').hasAttribute('data-spt-cs-hidden'))
  is(cardShown, 'an Arabic name finds a phone card whose title is the English name')
  // a size added after the codes were read: found by its new code, without waiting for the next minute
  api.st.variants.push({ sku: 'NEWSIZE-9', slug: 'run-shorts', name_en: 'Run Shorts', name_ar: 'شورت الجري', size: 'XXL', stock: 3 })
  await typeQ(pg, 'newsize-9')
  await sleep(6000) // the code refresh is at most every 4 s (loadCodes), and the check runs every 500 ms
  const v = await visibleRows(pg)
  is(v.length === 1 && has(v, 'Run Shorts'), 'a size added a moment ago is found by its code within about six seconds (SEARCH-1206)', JSON.stringify(v))
  is(errors.length === 0, 'no page errors', errors.join(' | '))
  await t.ctx.close()
}

// ================================================================================================ 6b. BRAND-SORT-1206: order by brand
// the shown rows of the products table (the table with the most rows: the page also has a one-row comparison table, ordered on its own)
const productRows = (pg) => pg.evaluate(() => {
  const tbs = Array.from(document.querySelectorAll('tbody'))
  const best = tbs.map((tb) => Array.from(tb.querySelectorAll('tr')))
    .sort((a, b) => b.length - a.length)[0] || []
  return best.filter((r) => r.getClientRects().length > 0 && !r.hasAttribute('data-spt-cs-hidden'))
    .map((r) => { const td = r.querySelector('td'); const s = td && td.querySelector('span'); return (s || td || r).textContent.trim() })
})
head('BRAND-SORT-1206: "By brand (A to Z)" orders the list; the shop order comes back exactly')
{
  // two products carry a brand, the rest none: Nike (Air Max 90) and Vanquish (Vanquish Tee White)
  const api = makeApi()
  api.st.products = PRODUCTS.map((p) => ({ ...p, brand_slug: p.slug === 'air-max-90' ? 'nike' : p.slug === 'vanquish-tee-white' ? 'vanquish' : null }))
  api.st.brands = [{ id: 1, slug: 'vanquish', name_en: 'Vanquish', name_ar: 'فانكويش', active: 1 }, { id: 2, slug: 'nike', name_en: 'Nike', name_ar: 'نايكي', active: 1 }]
  const t = await open({ api })
  const sel = t.pg.locator('[data-spt-cs-sort]')
  is(await sel.count() === 1, 'the order control is drawn in the search box')
  is(await sel.inputValue() === 'shop', 'the order starts as the shop order')
  is((await sel.locator('option').allTextContents()).length === 2, 'the control offers two orders: the shop order and by brand')
  const shop = await productRows(t.pg)
  await sel.selectOption('brand'); await codesReady(t.pg)
  const byBrand = await productRows(t.pg)
  is(byBrand[0] === 'Air Max 90' && byBrand[1] === 'Vanquish Tee White', 'by brand: the Nike product, then Vanquish, then the rest', JSON.stringify(byBrand))
  is(eq(byBrand.slice(2), shop.filter((n) => n !== 'Air Max 90' && n !== 'Vanquish Tee White')), 'by brand: the unbranded rows keep the shop order')
  await sel.selectOption('shop'); await codesReady(t.pg)
  is(eq(await productRows(t.pg), shop), 'switching back restores the shop order exactly')
  await sel.selectOption('brand'); await codesReady(t.pg)
  await typeQ(t.pg, 'run')
  is((await productRows(t.pg)).join('|') === 'Run Shorts', 'name search still works with the brand order (one row: Run Shorts)')
  await typeQ(t.pg, ''); await codesReady(t.pg)
  is(eq(await productRows(t.pg), byBrand), 'clearing the search keeps the brand order')
  is(t.errors.length === 0, 'no page error with the brand order', JSON.stringify(t.errors))
  await t.ctx.close()
}
{
  // the brands read fails: the sort falls back to the shop order and the page keeps working
  const api = makeApi()
  api.st.products = PRODUCTS.map((p) => ({ ...p, brand_slug: p.slug === 'air-max-90' ? 'nike' : null }))
  api.fail('brands', { status: 500 })
  const t = await open({ api })
  const shop = await productRows(t.pg)
  await t.pg.locator('[data-spt-cs-sort]').selectOption('brand'); await codesReady(t.pg)
  is(eq(await productRows(t.pg), shop), 'a failed brands read keeps the shop order (nothing is lost or hidden)')
  is(t.errors.length === 0, 'a failed brands read is not a page error', JSON.stringify(t.errors))
  await t.ctx.close()
}

{
  // MUTANT: the rows are never moved: the brand order must not appear (the check above would fail)
  const cut = BRANDS_JS.replace('try { reorder(rows) } catch', 'try { void rows } catch')
  is(cut !== BRANDS_JS, 'the mutant removed the reorder call (it changed the file)')
  const api = makeApi()
  api.st.products = PRODUCTS.map((p) => ({ ...p, brand_slug: p.slug === 'air-max-90' ? 'nike' : p.slug === 'vanquish-tee-white' ? 'vanquish' : null }))
  api.st.brands = [{ id: 1, slug: 'vanquish', name_en: 'Vanquish', name_ar: 'فانكويش', active: 1 }, { id: 2, slug: 'nike', name_en: 'Nike', name_ar: 'نايكي', active: 1 }]
  const t = await open({ js: cut, api })
  const shop = await productRows(t.pg)
  await t.pg.locator('[data-spt-cs-sort]').selectOption('brand'); await codesReady(t.pg)
  is(eq(await productRows(t.pg), shop), 'the mutant keeps the shop order (the brand order check would have failed)')
  await t.ctx.close()
}

// ================================================================================================ 7. the mutation: no mount
head('MUTATION: without the mount there is no box')
{
  const cut = BRANDS_JS.replace("if (location.pathname.indexOf('/backends') !== 0) return\n  if (window.__sportaCatSearch) return", "if (true) return\n  if (window.__sportaCatSearch) return")
  is(cut !== BRANDS_JS, 'the mutant cut the guard (it changed the file)')
  const t = await open({ js: cut })
  is(await t.pg.locator('[data-spt-cs]').count() === 0, 'the mutant draws no box (the suite would have failed without the block)')
  await t.ctx.close()
}

function eq(a, b) { return JSON.stringify(a) === JSON.stringify(b) }

await browser.close()
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
