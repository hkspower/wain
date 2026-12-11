// READ-ONLY scan of the /backends Catalogue screen, on the REAL compiled admin (the live mirror served by scripts/lib/add-to-cart-ux-live.mjs) with the
// add-on files of this repo, admin.php answered by route interception (no server, nothing is written).
//
//   OUT=<dir> node scripts/admin-catalogue-scan.mjs            (needs the mirror: SPORTA_LIVE_CAPTURE=<dir>; screenshots go to OUT)
//
// Per case (390 / 820 / 1280 px x English / Arabic x light / dark): page errors, sideways overflow, every visible control (name, size, 44 px on a phone,
// overlap with a neighbour, clipped text), the header button row, the hidden-products band, the table or card list (rows, clipped cells, wrapped names),
// text contrast, and the Catalogue add-ons that should be on the screen.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { serveLive, liveDir } from './lib/add-to-cart-ux-live.mjs'

if (!liveDir()) { console.log('SKIP no live capture (set SPORTA_LIVE_CAPTURE; scripts/live-mirror.mjs makes one)'); process.exit(0) }
const SCREEN = process.env.SCREEN || 'Catalogue'   // the sidebar label of the screen to scan
const OUT = process.env.OUT || '/tmp/admin-catalogue-scan'; mkdirSync(OUT, { recursive: true })
const NOW = '2026-12-11T09:00:00Z'
const base = (o) => ({ desc_en: 'Soft cotton tee.', desc_ar: 'قطن ناعم.', price: '9.500', sale_price: null, sale_starts_at: null, sale_ends_at: null, featured: 0, featured_sort: 0, category: 'tops', brand_slug: 'vanquish', image: '/images/products/cagliari-calcio-sweatshirt-navy.jpg', images: null, active: 1, listed: true, hidden_reasons: [], ...o })
const ROWS = [
  base({ id: 1, slug: 'cagliari-calcio-sweatshirt-navy', name_en: 'Cagliari Calcio Sweatshirt — Navy', name_ar: 'سويت شيرت كالياري كالتشو — كحلي', price: '24.000', sale_price: '19.950', featured: 1, featured_sort: 1 }),
  base({ id: 2, slug: 'cloudsoft-jacket-army-green', name_en: 'Cloudsoft Jacket — Army Green', name_ar: 'جاكيت كلاودسوفت — أخضر عسكري', price: '39.000', category: 'outerwear' }),
  base({ id: 3, slug: 'vanquish-tee-white', name_en: 'Vanquish Tee White', name_ar: 'تيشيرت فانكويش أبيض', image: null, listed: false, hidden_reasons: ['photo', 'sku'] }),
  base({ id: 4, slug: 'hidden-cap', name_en: 'Team Cap', name_ar: 'قبعة مخفية', category: 'caps', brand_slug: null, image: null, active: 0, listed: false, hidden_reasons: ['photo'] }),
  base({ id: 5, slug: 'sculpt-leggings-taupe-brown-extra-long-web-name-for-wrapping', name_en: 'Sculpt High-Waist Seamless Compression Leggings With Pocket — Taupe Brown', name_ar: 'ليقنز سكلبت عالي الخصر مضغوط بدون خياطة مع جيب — بني رمادي', price: '18.500', category: 'bottoms' }),
  base({ id: 6, slug: 'air-max-90', name_en: 'Air Max 90', name_ar: 'اير ماكس ٩٠', price: '42.000', sale_price: '35.500', sale_starts_at: '2026-12-01 00:00:00', sale_ends_at: '2026-12-31 00:00:00', category: 'shoes', brand_slug: null }),
  base({ id: 7, slug: 'tekno-shorts-black', name_en: 'Tekno Shorts Black', name_ar: 'شورت تكنو أسود', price: '12.000', category: 'bottoms' }),
]
const NEEDLES = ['New product', 'Add sizes', 'Prices', 'Fabric', 'Catalogue PDF', 'Categories', 'Remove product', 'Edit', 'Add a product']
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const results = []

async function scan({ w, lang, dark }) {
  const tag = `${w}-${lang}-${dark ? 'dark' : 'light'}`
  const srv = await serveLive()
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 700 ? 844 : 900 }, colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce' })
  await ctx.addInitScript(([l, d]) => { try { if (!sessionStorage.getItem('__f')) { localStorage.setItem('lang', l); localStorage.setItem('sporta_theme', d ? 'dark' : 'light'); sessionStorage.setItem('__f', '1') } } catch (e) { /* none */ } }, [lang, dark])
  const page = await ctx.newPage(), errs = [], cons = [], calls = []
  await page.clock.setFixedTime(new Date(NOW))
  page.on('pageerror', (e) => errs.push(e.message.slice(0, 160)))
  page.on('console', (m) => { if (m.type() === 'error' && !/typekit|Failed to load resource/.test(m.text())) cons.push(m.text().slice(0, 140)) })
  await page.route('**/api/admin.php*', (route) => {
    const req = route.request(), u = new URL(req.url()), r = u.searchParams.get('r'), m = req.method(); calls.push(m + ' ' + r)
    if (m !== 'GET') return route.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"not_in_this_scan"}' })
    const body = r === 'me' ? { email: 'owner@example.test' } : r === 'products_all' ? ROWS : r === 'variants' ? [] : r === 'brands' ? [{ id: 1, slug: 'vanquish', name_en: 'Vanquish', name_ar: 'فانكويش', active: 1, has_logo: true, sort: 0 }]
      : r === 'categories' ? { categories: [] } : r === 'stats' || r === 'content' ? {} : r === 'google_status' ? { connected: false } : r === 'mfa_status' ? { enabled: false } : r === 'passcode_info' ? { set: false } : []
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  })
  await page.goto(srv.base + '/backends')
  await page.waitForSelector('.admin-sidebar__nav .admin-nav-item', { state: 'attached', timeout: 20000 })
  await page.evaluate((SCREEN) => { const b = [...document.querySelectorAll('.admin-sidebar__nav .admin-nav-item')].find((q) => (q.textContent.trim() === SCREEN || (SCREEN === 'Catalogue' && q.textContent.trim() === 'الكتالوج'))); if (b) b.click() }, SCREEN)
  await page.waitForFunction(() => document.querySelectorAll('button').length > 5 && /Vanquish|فانكويش|Cagliari/.test(document.body.textContent), null, { timeout: 20000 }).catch(() => {})
  await sleep(1500)
  await page.screenshot({ path: join(OUT, `${SCREEN.toLowerCase()}-${tag}.png`), fullPage: false })
  const m = await page.evaluate(([phone, needles]) => {
    const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' }
    const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
    const rgb = (s) => (String(s).match(/[\d.]+/g) || []).slice(0, 4).map(Number)
    const bgOf = (e) => { for (let n = e; n; n = n.parentElement) { const c = rgb(getComputedStyle(n).backgroundColor); if (c.length === 3 || (c.length === 4 && c[3] > 0.95)) return c.slice(0, 3) } return [255, 255, 255] }
    const ratio = (a, b) => { const L = (x) => 0.2126 * lin(x[0]) + 0.7152 * lin(x[1]) + 0.0722 * lin(x[2]); const p = L(a), q = L(b); return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05) }
    const main = document.querySelector('.admin-content, main') || document.body
    const out = { sx: document.documentElement.scrollWidth - innerWidth, mainSx: main.scrollWidth - main.clientWidth, buttons: [], small: [], clipped: [], lowContrast: [], found: {}, bandText: null, header: [], rows: 0, tableCols: null }
    const btns = [...main.querySelectorAll('button, a[href], input, select, [role="button"]')].filter(vis)
    btns.forEach((b) => { const r = b.getBoundingClientRect(), name = (b.getAttribute('aria-label') || b.textContent || b.value || b.placeholder || b.tagName).replace(/\s+/g, ' ').trim().slice(0, 40)
      out.buttons.push([name, Math.round(r.width), Math.round(r.height)]); const tr = (b.closest('label') || b).getBoundingClientRect() /* a box inside a label is tapped through the label */; if (phone && (tr.height < 43.5 || tr.width < 43.5) && !(b.tagName === 'A' && b.textContent.trim().length > 12)) out.small.push(name + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)) })
    needles.forEach((n) => { out.found[n] = btns.filter((b) => b.textContent.trim().replace(/\s+/g, ' ') === n).length })
    // text elements: clipped (scrollWidth over clientWidth with overflow hidden / ellipsis) and contrast
    const seen = new Set()
    main.querySelectorAll('td, th, p, span, h1, h2, h3, label, button, a, small, strong, li').forEach((e) => {
      if (!vis(e) || ![...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())) return
      const cs = getComputedStyle(e), r = e.getBoundingClientRect()
      if ((cs.overflowX === 'hidden' || cs.textOverflow === 'ellipsis') && e.scrollWidth > e.clientWidth + 1) out.clipped.push(e.textContent.trim().slice(0, 40))
      const fg = rgb(cs.color); if (fg.length < 3 || (fg.length === 4 && fg[3] < 0.5)) return
      const c = ratio(fg.slice(0, 3), bgOf(e)), size = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight, 10) >= 700
      const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5
      const key = e.textContent.trim().slice(0, 30); if (c < need && !seen.has(key)) { seen.add(key); out.lowContrast.push(key + ' ' + c.toFixed(1) + ':1 (' + size + 'px)') }
    })
    const band = [...main.querySelectorAll('*')].find((e) => /hidden from the shop|مخفية عن المتجر|مخفي/.test(e.textContent) && e.children.length < 6 && vis(e) && e.textContent.length < 400)
    out.bandText = band ? band.textContent.replace(/\s+/g, ' ').trim().slice(0, 160) : null
    const tbl = [...document.querySelectorAll('table')].find(vis)
    out.rows = tbl ? tbl.querySelectorAll('tbody tr').length : document.querySelectorAll('article.m-row').length
    out.tableCols = tbl ? [...tbl.querySelectorAll('thead th')].map((t) => t.textContent.trim()).filter(Boolean) : null
    const rowEls = tbl ? [...tbl.querySelectorAll('tbody tr')] : [...document.querySelectorAll('article.m-row')]
    out.rowH = rowEls.map((r) => Math.round(r.getBoundingClientRect().height))
    // the header row of the screen: the buttons that stand in the first 260px of the main area
    out.header = btns.filter((b) => b.getBoundingClientRect().top < 330).map((b) => { const r = b.getBoundingClientRect(); return [b.textContent.replace(/\s+/g, ' ').trim().slice(0, 24), Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] })
    return out
  }, [w < 700, NEEDLES])
  // overlap between neighbouring header buttons
  const ov = []
  for (let i = 0; i < m.header.length; i++) for (let j = i + 1; j < m.header.length; j++) { const a = m.header[i], b = m.header[j]; if (a[1] < b[1] + b[3] - 1 && b[1] < a[1] + a[3] - 1 && a[2] < b[2] + b[4] - 1 && b[2] < a[2] + a[4] - 1) ov.push(a[0] + ' x ' + b[0]) }
  results.push({ tag, errs, cons, calls: [...new Set(calls)].join(','), m: { ...m, buttons: undefined, header: m.header.map((h) => h.join(':')).join(' | ') }, overlap: ov })
  await ctx.close(); await srv.close()
}
for (const [w, lang, dark] of [[1280, 'en', false], [1280, 'ar', false], [820, 'en', false], [390, 'en', false], [390, 'ar', false], [1280, 'en', true], [390, 'ar', true]]) {
  try { await scan({ w, lang, dark }) } catch (e) { results.push({ tag: `${w}-${lang}-${dark ? 'dark' : 'light'}`, fatal: String(e.message).slice(0, 200) }) }
}
await browser.close()
for (const r of results) {
  if (r.fatal) { console.log(`\n## ${r.tag}  FATAL ${r.fatal}`); continue }
  const m = r.m
  console.log(`\n## ${r.tag}  rows ${m.rows} · sideways ${m.sx}/${m.mainSx} · errors ${r.errs.length}+${r.cons.length} · overlap ${r.overlap.length} · small ${m.small.length} · clipped ${m.clipped.length} · lowContrast ${m.lowContrast.length}`)
  console.log('  found:', Object.entries(m.found).map(([k, v]) => `${k}=${v}`).join('  '))
  console.log('  band:', m.bandText || 'none')
  console.log('  header:', m.header)
  if (m.tableCols) console.log('  columns:', m.tableCols.join(' | '))
  console.log('  row heights:', m.rowH.join(','))
  if (r.errs.length || r.cons.length) console.log('  ERRORS:', r.errs.concat(r.cons).join(' || '))
  if (r.overlap.length) console.log('  OVERLAP:', r.overlap.join('; '))
  if (m.small.length) console.log('  SMALL:', m.small.slice(0, 10).join('; '))
  if (m.clipped.length) console.log('  CLIPPED:', m.clipped.slice(0, 8).join('; '))
  if (m.lowContrast.length) console.log('  LOW CONTRAST:', m.lowContrast.slice(0, 8).join('; '))
}
