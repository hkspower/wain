// AJAX SCAN (read-only): every fetch and XHR the storefront makes, on the captured live client with this repo's add-ons
// (serveLive). Nothing is changed; it prints what it found.
//
//   node scripts/ajax-scan.mjs                       all pages, ar + en, 390 and 1280 px
//   SCAN_OUT=/path/out.json node scripts/ajax-scan.mjs   also writes every call as JSON
//   SCAN_BASE=https://www.sporta.com.kw node scripts/ajax-scan.mjs   the LIVE site (page loads only, read-only)
//
// Per call: the method, the route (the api's r= parameter, or the path), the status, the time it took, the size, and the
// cache header. The report lists the calls that failed (4xx and 5xx, and the ones that never answered), the same call made
// more than once on one page, the slowest calls, the largest answers, and the calls the app makes on every page that are
// not needed there (anything other than the page's own data).
import { chromium } from 'playwright'
import { writeFileSync } from 'node:fs'
import { serveLive, liveDir, line } from './lib/add-to-cart-ux-live.mjs'

const PAGES = (process.env.SCAN_PAGES || '/,/shop,/product/cagliari-calcio-sweatshirt-navy,/cart,/checkout,/about,/contact,/account,/returns,/track,/wishlist,/support,/brands,/catalogue,/privacy').split(',')
const VIEWS = [390, 1280]
const LANGS = ['ar', 'en']
const SLUG = 'cagliari-calcio-sweatshirt-navy'

// SCAN_BASE=https://www.sporta.com.kw: scan the live site instead of the capture (GET page loads only; nothing is posted by this script)
const LIVE = (process.env.SCAN_BASE || '').replace(/\/$/, '')
if (!LIVE && !liveDir()) { console.log('no live capture (set SPORTA_LIVE_CAPTURE): ajax scan skipped'); process.exit(0) }

const { base, close } = LIVE ? { base: LIVE, close: async () => {} } : await serveLive()
const browser = await chromium.launch()
const calls = []
const pageErrors = []

const routeOf = (u) => {
  const url = new URL(u)
  if (url.pathname === '/api/api.php') return `api ?r=${url.searchParams.get('r') || ''}`
  if (url.pathname.startsWith('/api/')) return `api ${url.pathname}`
  return null
}

async function scanPage(path, width, lang) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: lang === 'ar' ? 'ar-KW' : 'en-US', deviceScaleFactor: 1 })
  await ctx.addInitScript((l) => { try { localStorage.setItem('sporta_cart', l) } catch (e) {} }, JSON.stringify([line(SLUG, 'M', 'Cagliari Calcio Sweatshirt Navy', 'سويت', 25, 1, 'normal')]))
  const p = await ctx.newPage()
  p.on('pageerror', (e) => pageErrors.push(`${path} ${lang} ${width}: ${e.message.slice(0, 120)}`))
  const started = new Map()
  p.on('request', (req) => {
    const t = req.resourceType()
    if (t !== 'fetch' && t !== 'xhr') return
    started.set(req, { t0: Date.now(), method: req.method(), url: req.url(), postBytes: (req.postData() || '').length })
  })
  p.on('requestfinished', async (req) => {
    const s = started.get(req); if (!s) return
    const res = await req.response().catch(() => null)
    const headers = res ? await res.allHeaders().catch(() => ({})) : {}
    const body = res ? await res.body().catch(() => Buffer.alloc(0)) : Buffer.alloc(0)
    calls.push({ page: path, lang, width, method: s.method, url: s.url, route: routeOf(s.url) || new URL(s.url).pathname, status: res ? res.status() : 0,
      ms: Date.now() - s.t0, bytes: body.length, cache: headers['cache-control'] || '', post: s.postBytes })
  })
  p.on('requestfailed', (req) => {
    const s = started.get(req); if (!s) return
    calls.push({ page: path, lang, width, method: s.method, url: s.url, route: routeOf(s.url) || new URL(s.url).pathname, status: 0, ms: Date.now() - s.t0, bytes: 0, cache: '', post: s.postBytes, failed: req.failure()?.errorText || 'failed' })
  })
  const sep = path.includes('?') ? '&' : '?'
  await p.goto(`${base}${path}${lang === 'en' ? `${sep}lang=en` : ''}`, { waitUntil: 'load' })
  await p.waitForTimeout(2000)
  await ctx.close()
}

for (const path of PAGES) for (const lang of LANGS) for (const width of VIEWS) {
  try { await scanPage(path, width, lang) } catch (e) { pageErrors.push(`${path} ${lang} ${width}: ${e.message.slice(0, 120)}`) }
}
await browser.close()
await close()

// ---- report
const at = (c) => `${c.page} ${c.lang} ${c.width}`
const one = calls.filter((c) => c.width === 1280 && c.lang === 'en')
console.log(`pages x langs x widths: ${PAGES.length} x ${LANGS.length} x ${VIEWS.length}; ajax calls recorded: ${calls.length}`)
const byRoute = {}
for (const c of calls) { const k = c.route; (byRoute[k] ||= { n: 0, pages: new Set(), statuses: new Set(), ms: [], bytes: [] }); const r = byRoute[k]; r.n++; r.pages.add(c.page); r.statuses.add(c.status); r.ms.push(c.ms); r.bytes.push(c.bytes) }
console.log('\nroutes (calls, pages, statuses, median ms, max bytes):')
for (const [k, r] of Object.entries(byRoute).sort((a, b) => b[1].n - a[1].n)) {
  const ms = [...r.ms].sort((a, b) => a - b)
  console.log(`  ${String(r.n).padStart(4)}  ${k.padEnd(40)} pages ${String(r.pages.size).padStart(2)}  status ${[...r.statuses].join('/')}  median ${ms[Math.floor(ms.length / 2)]} ms  max ${Math.max(...r.bytes)} B`)
}
const failed = calls.filter((c) => c.status === 0 || c.status >= 400)
console.log(`\nfailed calls (4xx, 5xx or no answer): ${failed.length}`)
for (const c of [...new Map(failed.map((c) => [`${c.route} ${c.status} ${c.failed || ''}`, c])).values()].slice(0, 15)) console.log(`  ${c.status || 'none'} ${c.method} ${c.route} ${c.failed || ''}  (e.g. ${at(c)})`)
const dupes = {}
for (const c of calls) { const k = `${c.page} ${c.lang} ${c.width} ${c.method} ${c.url}`; dupes[k] = (dupes[k] || 0) + 1 }
const dup = Object.entries(dupes).filter(([, v]) => v > 1)
console.log(`\nthe same call made more than once on one page: ${dup.length} (page, call, times)`)
for (const [k, v] of dup.slice(0, 10)) console.log(`  x${v}  ${k.replace(/https?:\/\/[^/]+/, '')}`)
const slow = [...calls].sort((a, b) => b.ms - a.ms).slice(0, 8)
console.log('\nslowest calls:')
for (const c of slow) console.log(`  ${String(c.ms).padStart(5)} ms  ${c.status}  ${c.route}  (${at(c)})`)
const big = [...calls].sort((a, b) => b.bytes - a.bytes).slice(0, 6)
console.log('\nlargest answers:')
for (const c of big) console.log(`  ${String(c.bytes).padStart(8)} B  ${c.route}  cache "${c.cache}"  (${at(c)})`)
const noStore = calls.filter((c) => /no-store/.test(c.cache))
const onEvery = Object.entries(byRoute).filter(([, r]) => r.pages.size >= PAGES.length - 1).map(([k]) => k)
console.log(`\ncalls answered no-store: ${noStore.length} of ${calls.length}`)
console.log(`routes called on nearly every page (${onEvery.length}): ${onEvery.join(', ')}`)
console.log(`page errors: ${pageErrors.length}`)
for (const e of pageErrors.slice(0, 6)) console.log('  ' + e)
if (process.env.SCAN_OUT) writeFileSync(process.env.SCAN_OUT, JSON.stringify({ calls, pageErrors }, null, 1))
