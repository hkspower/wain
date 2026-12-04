// The Inventory editor ("Edit sizes") on a phone: nothing sideways on the page, the size table scrolls inside its own box,
// the product column stays on the left, and no field sits outside the box that scrolls it.
//
//   npm run test:admin-inventory-phone   (no database, no PHP: the same fake admin API as the inventory editor suite, the REAL
//                                         add-on block and the REAL built admin add-on CSS, at 390 px and 320 px, light)
//
// The scan that started this (2026-12-04, scripts/admin-mobile-scan.mjs on the LIVE /backends at 390 px): the table was 561 px wide
// in a 358 px screen, 120 fields sat past the right edge, and the Adjust column was off-screen. The CSS that fixes it lives in
// addons-src/sporta-admin-knet.css (PHONE FIXES 1125 and PHONE 1202) and reaches the live admin only with an add-on release.
//
// MUTATION: with the table rules cut out of the built CSS the page must go red (the test can fail).
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const ADDON = readFileSync(join(ROOT, 'public/sporta-admin-brands.js'), 'utf8')
const KNET_CSS = readFileSync(join(ROOT, 'public/sporta-admin-knet.css'), 'utf8')
const BEGIN = ADDON.indexOf('/* ===== ADMIN INVENTORY EDITOR - begin')
const END = ADDON.indexOf('/* ===== ADMIN INVENTORY EDITOR - end')
const BLOCK = BEGIN >= 0 && END > BEGIN ? ADDON.slice(BEGIN, ADDON.indexOf('\n', END) + 1) : ''

let pass = 0, fail = 0
function is(ok, msg, detail = '') {
  if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) }
}
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 62 - t.length))}`)

const SEED = [
  { sku: 'SKU-A-S', slug: 'tee-a', name_en: 'Tee A', name_ar: 'تي شيرت أ', category: 'men', size: 'S', stock: 5, v: 3, low: 2, cost: 3.5 },
  { sku: 'SKU-A-M', slug: 'tee-a', name_en: 'Tee A', name_ar: 'تي شيرت أ', category: 'men', size: 'M', stock: 0, v: 1, low: 2, cost: null },
  { sku: 'SKU-B-L', slug: 'hoodie-b', name_en: 'Hoodie B', name_ar: 'هودي ب', category: 'women', size: 'L', stock: 10, v: 7, low: 3, cost: 6 }
]
const shape = (r) => ({ sku: r.sku, slug: r.slug, name_en: r.name_en, name_ar: r.name_ar, category: r.category, size: r.size, stock: r.stock,
  unit_cost_kwd: r.cost, low_stock_threshold: r.low, inventory_version: r.v })

// The Inventory header as the live screen has it, inside the admin shell class the phone rules are scoped to.
const BACKENDS_HTML = `<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body><div class="admin-shell"><main class="admin-content"><div class="inventory-heading"><h1>Inventory</h1>
  <div class="inventory-heading__actions"><button class="inventory-refresh" type="button">Refresh</button>
  <button class="inventory-refresh" type="button">Export CSV</button><span class="inventory-live-status">Live</span></div></div>
</main></div></body></html>`

async function openAt(browser, width, height, css) {
  const ctx = await browser.newContext({ viewport: { width, height }, locale: 'en-US' })
  const page = await ctx.newPage()
  const st = {}
  SEED.forEach((r) => { st[r.sku] = { ...r } })
  await page.route('https://admin.test/api/admin.php**', (route) => {
    const r = new URL(route.request().url()).searchParams.get('r')
    if (r === 'variants') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(Object.values(st).map(shape)) })
    return route.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"not_found"}' })
  })
  await page.route('https://admin.test/backends**', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: BACKENDS_HTML }))
  await page.goto('https://admin.test/backends')
  if (css) await page.addStyleTag({ content: css })
  await page.addScriptTag({ content: BLOCK })
  await page.waitForSelector('[data-sporta-inv-edit]', { timeout: 5000 })
  await page.click('[data-sporta-inv-edit]')
  await page.waitForSelector('[data-sie="overlay"] tr[data-sie-sku]', { timeout: 5000 })
  return { ctx, page }
}

// Everything the screen can show is measured in one browser call: the page width, the table's box and its content width,
// the fields and the Adjust / actions column against the screen and against the box that scrolls them.
const MEASURE = () => {
  const vw = document.documentElement.clientWidth
  const body = document.querySelector('[data-sie="overlay"] .sie-body')
  const table = document.querySelector('[data-sie="overlay"] .sie-table')
  const lastCell = table ? table.querySelector('tbody tr td:last-child') : null
  const first = table ? table.querySelector('tbody tr td:first-child') : null
  const sticky = first ? getComputedStyle(first).position === 'sticky' : false
  // The element that scrolls the Status column: the nearest ancestor of the last cell whose overflow is auto or scroll.
  let scroller = null
  for (let n = lastCell ? lastCell.parentElement : null; n && n !== document.body; n = n.parentElement) {
    const ox = getComputedStyle(n).overflowX
    if (ox === 'auto' || ox === 'scroll') { scroller = n; break }
  }
  const sRect = scroller ? scroller.getBoundingClientRect() : null
  const boxScrolls = scroller ? scroller.scrollWidth > scroller.clientWidth + 1 : false
  // Scroll it to its end: the last column (Status) must then sit inside the scroller, i.e. it is reachable by scrolling.
  let lastReachable = false
  if (scroller && lastCell) {
    scroller.scrollLeft = scroller.scrollWidth
    const r = lastCell.getBoundingClientRect()
    lastReachable = r.width > 0 && r.right <= sRect.right + 1 && r.left >= sRect.left - 1
    scroller.scrollLeft = 0
  }
  return {
    pageScroll: document.documentElement.scrollWidth,
    vw,
    scroller: scroller ? (scroller.className || scroller.tagName) : null,
    boxScrolls,
    scrollerRight: sRect ? Math.round(sRect.right) : null,
    tableWidth: table ? Math.round(table.getBoundingClientRect().width) : null,
    sticky,
    lastReachable,
    inputs: document.querySelectorAll('[data-sie="overlay"] tr[data-sie-sku] input').length
  }
}

async function measureAt(browser, width, height, css, label) {
  head(`${label} ${width}x${height}`)
  const { ctx, page } = await openAt(browser, width, height, css)
  const m = await page.evaluate(MEASURE)
  console.log('     ' + JSON.stringify(m))
  is(m.pageScroll <= m.vw, `${label}: the page does not scroll sideways (${m.pageScroll} <= ${m.vw})`, `page ${m.pageScroll} on a ${m.vw} screen`)
  is(m.boxScrolls === true, `${label}: the table scrolls inside its own box (${m.scroller})`, `scroller ${m.scroller}, scrolls: ${m.boxScrolls}`)
  is(m.scrollerRight !== null && m.scrollerRight <= m.vw + 1, `${label}: the table box stays on the screen`, `box right ${m.scrollerRight} on ${m.vw}`)
  is(m.lastReachable === true, `${label}: the last column (Status) can be scrolled into view inside the box`)
  is(m.sticky === true, `${label}: the product column is held on the left (sticky)`)
  // A focused field shows a ring of 3 px (not a colour change) and its border is the 4.8:1 grey (rgb 107,114,128).
  const f = await page.evaluate(() => {
    const i = document.querySelector('[data-sie="overlay"] input.sie-in')
    if (!i) return null
    i.focus()
    const cs = getComputedStyle(i)
    return { outline: cs.outlineStyle + ' ' + cs.outlineWidth, border: cs.borderTopColor }
  })
  is(!!f && f.outline === 'solid 3px', `${label}: a focused field shows a 3 px ring`, JSON.stringify(f))
  is(!!f && f.border === 'rgb(107, 114, 128)', `${label}: a field's border is the 4.8:1 grey`, JSON.stringify(f))
  await ctx.close()
}

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
try {
  if (!BLOCK) { is(false, 'the inventory editor block was found'); throw new Error('no block') }
  await measureAt(browser, 390, 844, KNET_CSS, 'phone 390')
  await measureAt(browser, 320, 640, KNET_CSS, 'phone 320')
  // MUTATION: the same page with the phone table rules cut out of the built CSS must fail.
  // Cut the table's own scroll rule and the sticky first column: the Status column must then leave the screen and the check must fail.
  const cut = KNET_CSS.replace(/\.sie-ov \.sie-table \{ display: block; overflow-x: auto; max-width: 100%; \}/g, '')
    .replace(/\.sie-ov \.sie-table :is\(td, th\):first-child \{[^}]*\}/g, '')
  if (cut === KNET_CSS) { is(false, 'MUTATION: the table rules are present to cut out', 'the built CSS does not contain them') }
  else {
    const { ctx, page } = await openAt(browser, 390, 844, cut)
    const m = await page.evaluate(MEASURE)
    await ctx.close()
    is(!(m.boxScrolls === true && m.sticky === true && m.lastReachable === true), 'MUTATION: with the table rules cut out the check goes red', JSON.stringify(m))
  }
} catch (e) {
  is(false, 'the run completed', e.message)
} finally {
  await browser.close()
}
console.log(`\n${pass} ok, ${fail} FAIL`)
process.exitCode = fail ? 1 : 0
