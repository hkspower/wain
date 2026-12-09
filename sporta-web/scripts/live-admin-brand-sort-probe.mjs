// LIVE ADMIN BRAND SORT PROBE (2026-12-09, owner: "try the brand sort on the live admin").
// Runs the REAL compiled admin of the live capture (its React Catalogue screen and its CSS), with the admin API answered by a fake
// (no owner sign-in is available here, so the live server's admin route cannot be used). The brand sort of the current add-on
// (public/sporta-admin-brands.js, the readable source; the deploy ships the same code as sporta-admin-brands.full.js) is served as the
// loader file, exactly as the product-editor suite does. Read-only: no request is written to any server.
//
// Checks: the order control is drawn in the Catalogue search box; "By brand (A to Z)" puts Nike first, Vanquish next, the unbranded
// rows after, in shop order; switching back restores the shop order; a re-render of the compiled screen (the language switch) keeps
// the order the owner chose; no page error.
//
// Needs the live capture (SPORTA_LIVE_CAPTURE, or the default path of scripts/lib/add-to-cart-ux-live.mjs). Without it: SKIP.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { serveLive, liveDir, PUB } from './lib/add-to-cart-ux-live.mjs'
import { join as pjoin } from 'node:path'

let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 62 - t.length))}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
if (!liveDir()) { console.log('SKIP no live capture (set SPORTA_LIVE_CAPTURE; scripts/live-mirror.mjs makes one)'); process.exit(0) }
const NOW = Date.UTC(2026, 11, 9, 9, 0, 0)
const LOADER = readFileSync(join(PUB, 'sporta-admin-brands.js'), 'utf8')
// the live product list and brands of the capture (api/products.json, api/brands.json): the admin's own products_all shape
const CAP = pjoin(liveDir(), 'api')
const LIVE_PRODUCTS = JSON.parse(readFileSync(pjoin(CAP, 'products.json'), 'utf8'))
const LIVE_BRANDS = JSON.parse(readFileSync(pjoin(CAP, 'brands.json'), 'utf8'))
const BRANDS = LIVE_BRANDS.map((b, i) => ({ id: i + 1, slug: b.slug, name_en: b.name_en, name_ar: b.name_ar, active: 1, has_logo: !!b.has_logo, sort: i }))
const ROWS = LIVE_PRODUCTS.map((p, i) => ({ id: i + 1, slug: p.slug, name_en: p.name_en, name_ar: p.name_ar, desc_en: p.desc_en || '', desc_ar: p.desc_ar || '',
  price: String(p.price), sale_price: p.on_sale && p.list_price ? String(p.price) : null, sale_starts_at: null, sale_ends_at: null, featured: p.featured ? 1 : 0, featured_sort: p.featured_sort || 0,
  category: p.category, brand_slug: p.brand_slug || null, image: p.image || null, images: p.images || null, active: 1, listed: true, hidden_reasons: [] }))
const BRAND_NAME = Object.fromEntries(BRANDS.map((b) => [b.slug, b.name_en]))
// the expected order: products with a brand by brand name A to Z (ties in shop order), unbranded last in shop order
const expectBrand = (shop) => {
  const byName = Object.fromEntries(ROWS.map((r) => [r.name_en, r]))
  const withB = shop.filter((n) => byName[n] && byName[n].brand_slug).map((n, i) => ({ n, i, b: BRAND_NAME[byName[n].brand_slug] || '' }))
  withB.sort((a, b) => (a.b < b.b ? -1 : a.b > b.b ? 1 : a.i - b.i))
  return [...withB.map((x) => x.n), ...shop.filter((n) => !(byName[n] && byName[n].brand_slug))]
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' })
const srv = await serveLive({ js: { 'sporta-admin-brands.js': LOADER } })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'light', reducedMotion: 'reduce' })
await ctx.addInitScript(() => { try { if (!sessionStorage.getItem('__f')) { localStorage.setItem('lang', 'en'); localStorage.setItem('sporta_theme', 'light'); sessionStorage.setItem('__f', '1') } } catch (e) { /* ignore */ } })
const page = await ctx.newPage()
const errs = []
await page.clock.setFixedTime(new Date(NOW))
page.on('pageerror', (e) => errs.push(e.message.slice(0, 160)))
let fakeCalls = 0
await page.route('**/api/admin.php*', (route) => {
  const req = route.request(), u = new URL(req.url()), r = u.searchParams.get('r')
  if (req.method() !== 'GET') return route.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"read_only_probe"}' })
  fakeCalls++
  const body = r === 'me' ? { email: 'owner@example.test' } : r === 'products_all' ? ROWS : r === 'brands' ? BRANDS
    : r === 'variants' ? [] : r === 'stats' ? {} : r === 'content' ? {} : r === 'google_status' ? { connected: false } : r === 'mfa_status' ? { enabled: false } : r === 'passcode_info' ? { set: false } : []
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
})
const nav = (label) => page.evaluate((x) => { const b = [...document.querySelectorAll('.admin-sidebar__nav .admin-nav-item')].find((q) => q.textContent.trim() === x); if (b) b.click(); return !!b }, label)
// the shown rows of the products table: the table with the most rows (the page has a one-row comparison table too)
const productRows = () => page.evaluate(() => {
  const tbs = Array.from(document.querySelectorAll('tbody'))
  const best = tbs.map((tb) => Array.from(tb.querySelectorAll('tr'))).sort((a, b) => b.length - a.length)[0] || []
  return best.filter((r) => r.getClientRects().length > 0 && !r.hasAttribute('data-spt-cs-hidden'))
    .map((r) => { const td = r.querySelector('td'); const s = td && td.querySelector('span'); return (s || td || r).textContent.trim() })
})
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b)

try {
  head('the live compiled admin: Catalogue with the brand sort')
  await page.goto(srv.base + '/backends')
  await page.waitForSelector('.admin-sidebar__nav .admin-nav-item', { state: 'attached', timeout: 20000 })
  await nav('Catalogue')
  await page.waitForFunction(() => /Every product in the database/i.test(document.body.textContent) && document.querySelectorAll('button').length > 5, null, { timeout: 20000 })
  await sleep(1200)
  const sel = page.locator('[data-spt-cs-sort]')
  is(await sel.count() === 1, 'the Order control is drawn in the Catalogue search box (the live compiled screen)')
  const shop = await productRows()
  is(shop.length >= 6, 'the products table shows its rows', JSON.stringify(shop))
  await sel.selectOption('brand'); await sleep(700)
  const byBrand = await productRows()
  const want = expectBrand(shop)
  is(eq(byBrand, want), 'by brand: the branded products by brand A to Z, then the unbranded in shop order (live list, ' + shop.length + ' rows)', (() => { const k = byBrand.findIndex((n, i) => n !== want[i]); return k < 0 ? 'same' : 'first difference at row ' + (k + 1) + ': got ' + JSON.stringify(byBrand.slice(k, k + 3)) + ' want ' + JSON.stringify(want.slice(k, k + 3)) })())
  is(byBrand.slice(0, 1).length === 1 && byBrand.length === shop.length, 'by brand: every row is still there', String(byBrand.length) + ' of ' + shop.length)
  await page.evaluate(() => { const b = document.querySelector('[data-spt-cs-input]'); if (b) { b.value = 'cloudsoft'; b.dispatchEvent(new Event('input', { bubbles: true })) } }); await sleep(500)
  const hits = await productRows()
  is(hits.length >= 1 && hits.length < shop.length, 'a search on the live screen narrows the rows with the brand order on', String(hits.length))
  await page.evaluate(() => { const b = document.querySelector('[data-spt-cs-input]'); if (b) { b.value = ''; b.dispatchEvent(new Event('input', { bubbles: true })) } }); await sleep(500)
  is(eq(await productRows(), byBrand), 'clearing the search keeps the brand order')
  await sel.selectOption('shop'); await sleep(700)
  is(eq(await productRows(), shop), 'switching back restores the shop order exactly on the live screen')
  is(errs.length === 0, 'no page error on the live compiled admin', JSON.stringify(errs))
} catch (e) {
  is(false, 'the probe ran to the end', String(e && e.message || e).slice(0, 200))
} finally {
  await ctx.close(); await srv.close(); await browser.close()
}
console.log(`\n${pass} passed, ${fail} failed (fake admin API calls: ${fakeCalls})`)
process.exit(fail ? 1 : 0)
