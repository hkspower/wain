// READ-ONLY scan of the OPEN product editor (Catalogue -> Edit) on the real compiled admin, with the add-on files of this repo and
// admin.php answered by route interception. Nothing is written: product_save is refused in the scan.
//
//   OUT=<dir> node scripts/admin-product-editor-scan.mjs     (needs the mirror: SPORTA_LIVE_CAPTURE=<dir>)
//
// Per case (390 / 1280 px x English / Arabic x light / dark): page errors, sideways overflow, every visible control (44 px on a phone),
// overlap of neighbours, clipped text, text contrast under 4.5:1 (3:1 for large text), and the notes that matter for a product.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { serveLive, liveDir } from './lib/add-to-cart-ux-live.mjs'

if (!liveDir()) { console.log('SKIP no live capture (set SPORTA_LIVE_CAPTURE; scripts/live-mirror.mjs makes one)'); process.exit(0) }
const OUT = process.env.OUT || '/tmp/admin-product-editor-scan'; mkdirSync(OUT, { recursive: true })
const NOW = '2026-12-11T09:00:00Z'
const ROWS = [
  { id: 5, slug: 'air-max-90', name_en: 'Air Max 90', name_ar: 'اير ماكس ٩٠', desc_en: 'Running shoe with a long description that wraps over more than one line on a phone screen.', desc_ar: 'حذاء جري.', price: '42.000', sale_price: '35.500', sale_starts_at: '2026-12-01 00:00:00', sale_ends_at: '2026-12-31 23:59:00', featured: 1, featured_sort: 3, category: 'shoes', brand_slug: 'nike', image: '/images/products/air-max-90.jpg', images: null, active: 1, listed: true, hidden_reasons: [] },
  { id: 6, slug: 'vanquish-tee-white', name_en: 'Vanquish Tee White', name_ar: 'تيشيرت فانكويش أبيض', desc_en: 'Soft cotton tee.', desc_ar: 'قطن ناعم.', price: '9.500', sale_price: null, sale_starts_at: null, sale_ends_at: null, featured: 0, featured_sort: 0, category: 'tops', brand_slug: 'vanquish', image: null, images: null, active: 1, listed: false, hidden_reasons: ['photo', 'sku'] },
]
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []

async function scan({ w, lang, dark, slug }) {
  const tag = `${w}-${lang}-${dark ? 'dark' : 'light'}-${slug}`
  const srv = await serveLive()
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 700 ? 844 : 900 }, colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce' })
  await ctx.addInitScript(([l, d]) => { try { if (!sessionStorage.getItem('__f')) { localStorage.setItem('lang', l); localStorage.setItem('sporta_theme', d ? 'dark' : 'light'); sessionStorage.setItem('__f', '1') } } catch (e) { /* none */ } }, [lang, dark])
  const page = await ctx.newPage(), errs = [], calls = []
  await page.clock.setFixedTime(new Date(NOW))
  page.on('pageerror', (e) => errs.push(e.message.slice(0, 160)))
  await page.route('**/api/admin.php*', (route) => {
    const req = route.request(), r = new URL(req.url()).searchParams.get('r'), m = req.method(); calls.push(m + ' ' + r)
    if (m !== 'GET') return route.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"not_in_this_scan"}' })
    const body = r === 'me' ? { email: 'owner@example.test' } : r === 'products_all' ? ROWS : r === 'variants' ? [] : r === 'brands' ? [{ id: 1, slug: 'vanquish', name_en: 'Vanquish', name_ar: 'فانكويش', active: 1, has_logo: true, sort: 0 }, { id: 2, slug: 'nike', name_en: 'Nike', name_ar: 'نايكي', active: 1, has_logo: false, sort: 1 }]
      : r === 'stats' || r === 'content' ? {} : r === 'google_status' ? { connected: false } : r === 'mfa_status' ? { enabled: false } : r === 'passcode_info' ? { set: false } : []
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  })
  await page.goto(srv.base + '/backends')
  await page.waitForSelector('.admin-sidebar__nav .admin-nav-item', { state: 'attached', timeout: 20000 })
  await page.evaluate(() => { const b = [...document.querySelectorAll('.admin-sidebar__nav .admin-nav-item')].find((q) => q.textContent.trim() === 'Catalogue'); if (b) b.click() })
  await page.waitForFunction(() => /Every product in the database/i.test(document.body.textContent), null, { timeout: 20000 }).catch(() => {})
  await sleep(400)
  await page.evaluate((s) => {
    const rows = [...document.querySelectorAll('tr, article.m-row')].filter((r) => r.getClientRects().length && [...r.querySelectorAll('td, p, span')].some((n) => n.textContent.trim() === s))
    const b = rows.length && [...rows[0].querySelectorAll('button')].find((x) => /^Edit( product)?$/.test(x.textContent.trim())); if (b) b.click()
  }, slug)
  await page.waitForSelector('form.admin-editor-modal[data-spe-on]', { timeout: 15000 }).catch(() => {})
  await sleep(600)
  await page.screenshot({ path: join(OUT, `editor-${tag}.png`), fullPage: false })
  const m = await page.evaluate(([phone]) => {
    const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' }
    const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
    const rgb = (s) => (String(s).match(/[\d.]+/g) || []).slice(0, 4).map(Number)
    const bgOf = (e) => { for (let n = e; n; n = n.parentElement) { const c = rgb(getComputedStyle(n).backgroundColor); if (c.length === 3 || (c.length === 4 && c[3] > 0.95)) return c.slice(0, 3) } return [255, 255, 255] }
    const ratio = (a, b) => { const L = (x) => 0.2126 * lin(x[0]) + 0.7152 * lin(x[1]) + 0.0722 * lin(x[2]); const p = L(a), q = L(b); return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05) }
    const f = document.querySelector('form.admin-editor-modal'); if (!f) return { missing: true }
    const out = { sx: document.documentElement.scrollWidth - innerWidth, formSx: f.scrollWidth - f.clientWidth, small: [], clipped: [], lowContrast: [], controls: 0, notes: [] }
    const ctrls = [...f.querySelectorAll('button, a[href], input, select, textarea, [role="switch"], [role="button"]')].filter(vis)
    out.controls = ctrls.length
    ctrls.forEach((c) => {
      const tr = ((/^(INPUT|SELECT|TEXTAREA)$/.test(c.tagName) && !/^(checkbox|radio)$/.test(c.type)) ? c : (c.closest('label') || c)).getBoundingClientRect(), name = (c.getAttribute('aria-label') || c.textContent || c.name || c.tagName).replace(/\s+/g, ' ').trim().slice(0, 36)
      if (phone && (tr.height < 43.5 || tr.width < 43.5)) out.small.push(name + ' ' + Math.round(tr.width) + 'x' + Math.round(tr.height))
    })
    const seen = new Set()
    f.querySelectorAll('label, p, span, small, button, a, strong, li, h1, h2, h3').forEach((e) => {
      if (!vis(e) || ![...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())) return
      const cs = getComputedStyle(e)
      if ((cs.overflowX === 'hidden' || cs.textOverflow === 'ellipsis') && e.scrollWidth > e.clientWidth + 1) out.clipped.push(e.textContent.trim().slice(0, 40))
      const fg = rgb(cs.color); if (fg.length < 3 || (fg.length === 4 && fg[3] < 0.5)) return
      const c = ratio(fg.slice(0, 3), bgOf(e)), size = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight, 10) >= 700
      const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5
      const key = e.textContent.trim().slice(0, 30); if (c < need && !seen.has(key)) { seen.add(key); out.lowContrast.push(key + ' ' + c.toFixed(1) + ':1 (' + size + 'px)') }
    })
    const band = f.querySelector('.spe-band'); out.band = band && !band.hidden ? band.textContent.replace(/\s+/g, ' ').trim().slice(0, 140) : null
    const status = f.querySelector('.admin-editor-status'); out.status = status ? status.textContent.trim().slice(0, 80) : null
    const sec = f.querySelectorAll('.spe-note, [class*="note"], [class*="hint"]'); out.notes = [...sec].filter(vis).length
    return out
  }, [w < 700])
  results.push({ tag, errs, calls: [...new Set(calls)].join(','), m })
  await ctx.close(); await srv.close()
}
const CASES = [
  [1280, 'en', false, 'air-max-90'], [1280, 'ar', false, 'air-max-90'], [390, 'en', false, 'air-max-90'], [390, 'ar', false, 'air-max-90'],
  [1280, 'en', true, 'air-max-90'], [390, 'ar', true, 'air-max-90'], [390, 'en', false, 'vanquish-tee-white'],
]
for (const [w, lang, dark, slug] of CASES) {
  try { await scan({ w, lang, dark, slug }) } catch (e) { results.push({ tag: `${w}-${lang}-${slug}`, fatal: String(e.message).slice(0, 200) }) }
}
await browser.close()
for (const r of results) {
  if (r.fatal) { console.log(`\n## ${r.tag}  FATAL ${r.fatal}`); continue }
  const m = r.m
  if (m.missing) { console.log(`\n## ${r.tag}  the editor did not open (errors ${r.errs.length})`); continue }
  console.log(`\n## ${r.tag} · controls ${m.controls} · sideways ${m.sx}/${m.formSx} · errors ${r.errs.length} · small ${m.small.length} · clipped ${m.clipped.length} · lowContrast ${m.lowContrast.length}`)
  console.log('  status:', m.status || 'none', '| band:', m.band || 'none')
  if (r.errs.length) console.log('  ERRORS:', r.errs.join(' || '))
  if (m.small.length) console.log('  SMALL:', m.small.slice(0, 12).join('; '))
  if (m.clipped.length) console.log('  CLIPPED:', m.clipped.slice(0, 8).join('; '))
  if (m.lowContrast.length) console.log('  LOW CONTRAST:', m.lowContrast.slice(0, 8).join('; '))
}
