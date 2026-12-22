// CARD CENTRE 1220 (2026-12-18, owner: "make center price and name of products grids"): the text under a product photo in every
// grid (the shop and its category / brand views, the home sections, the wishlist, the related row: one component, ProductCard).
//
//   npm run test:product-card-center      (needs the rig: bash scripts/sandbox.sh, or BASE= any server of the build)
//
// The spec, measured on the built page in Arabic and English at 320, 390, 768 and 1280 px:
//   [cc-1] the name (every line of it), the one-line description and the price group (the "New" chip, the price, a struck list price)
//          sit on the card's own centre line: the middle of each text line is within 1.5 px of the middle of the card;
//   [cc-2] the computed text-align of the name and the description is center, the price row's justify-content is center;
//   [cc-3] the name keeps the card's whole width as its tap target (only the words are centred, not the link);
//   [cc-4] the prices the shop charges stand at one height across a row, whether a name takes one line or two and whether a struck
//          list price wrapped above its price; so do the buttons; no sideways scroll, no page error.
// Shown with the cases the rig's own data has none of, by answering the public products and stock routes with a changed copy:
//   a "New" product, a product on sale (struck list price beside the price) and a sold-out one.
//
// MUTATION: CSS injected over the real page that puts the name, the description or the price back at the start edge must turn
// its own checks red (the real page stays green).
import { chromium } from 'playwright'

const BASE = process.env.BASE || 'http://127.0.0.1:8096'
const WIDTHS = [320, 390, 768, 1280]
const TOL = 1.5

let pass = 0, fail = 0
// While a mutant is measured the checks run quietly: their failures are the point, so they are counted and never printed as FAIL.
let quiet = null
const is = (ok, msg, detail = '') => {
  if (quiet) { if (!ok) quiet.n++; return }
  if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) }
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })

async function open(w, lang, css = '') {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1, isMobile: w < 800, hasTouch: w < 800 })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(e.message.slice(0, 140)))
  await page.route(/typekit|fonts\.googleapis|gstatic/, (r) => r.abort())
  // The public products answer, changed: the 1st product is NEW, the 2nd is on sale, the 3rd is both; the first one with size rows is sold out.
  // (The body is written whole: a fulfilled copy of the original response would keep its content-length and cut the longer JSON off.)
  const list = await (await ctx.request.get(`${BASE}/api/api.php?r=products`)).json()
  const json = (rows) => ({ status: 200, contentType: 'application/json', headers: { 'cache-control': 'no-store' }, body: JSON.stringify(rows) })
  await page.route(/\/api\/api\.php\?r=products(&|$)/, async (route) => {
    const rows = list.map((r, i) => {
      const o = { ...r, is_new: i === 0 || i === 2 }
      if (i === 1 || i === 2) { o.on_sale = true; o.list_price = Number(r.price) + 2.5 } else { o.on_sale = false; o.list_price = undefined }
      return o
    })
    return route.fulfill(json(rows))
  })
  await page.route(/\/api\/api\.php\?r=stock(&|$)/, async (route) => {
    const res = await route.fetch()
    let rows
    try { rows = await res.json() } catch { return route.fulfill({ response: res }) }
    // the first product that has size rows (the rig's accessories have none, and a product with no rows is never "sold out")
    if (Array.isArray(rows) && rows.length) { const out = rows[0].slug; rows = rows.map((r) => r.slug === out ? { ...r, stock: 0, in_stock: false } : r) }
    return route.fulfill(json(rows))
  })
  await page.goto(`${BASE}/shop?lang=${lang}`, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => document.querySelectorAll('main article h3').length >= 4, null, { timeout: 15000 })
  if (css) await page.addStyleTag({ content: css })
  await page.waitForTimeout(500)
  return { ctx, page, errs }
}

// Everything is measured inside the page. A line of text is a client rect of a Range over the node's contents; the price group
// is the union of its visible children (a text node by Range, an element by its own box; the screen-reader-only span is skipped).
const measure = (page) => page.evaluate(() => {
  const mid = (r) => (r.left + r.right) / 2
  // The visible lines of a text block, one rect per line: the Range's rects are grouped by their top and joined (a line has one
  // rect for its glyphs and one for the space that hangs at its end, and the clamp hides the lines below the box). A line wider
  // than the box has no centre (CSS starts an overflowing line at the edge), so it is left out.
  const lines = (el) => {
    const rg = document.createRange(); rg.selectNodeContents(el)
    const eb = el.getBoundingClientRect()
    const by = new Map()
    for (const r of rg.getClientRects()) {
      if (r.width < 0.5 || r.height < 0.5 || r.top >= eb.bottom - 2) continue
      const k = Math.round(r.top)
      const l = by.get(k)
      by.set(k, l ? { left: Math.min(l.left, r.left), right: Math.max(l.right, r.right) } : { left: r.left, right: r.right })
    }
    return [...by.values()].filter((l) => l.right - l.left <= eb.width + 0.5).map((l) => ({ left: l.left, right: l.right, width: l.right - l.left }))
  }
  const cards = [...document.querySelectorAll('main article')].filter((a) => a.querySelector('h3')).slice(0, 12)
  const out = cards.map((a) => {
    const box = a.getBoundingClientRect(), cx = mid(box)
    const h3 = a.querySelector('h3'), p = a.querySelector('h3').parentElement.nextElementSibling, pc = a.querySelector('.price-card')
    const dev = (rects) => rects.length ? Math.max(...rects.map((r) => Math.abs(mid(r) - cx))) : null
    // the price group: union of the visible flex items
    const items = []
    for (const n of pc.childNodes) {
      if (n.nodeType === 3) {
        if (!n.textContent.trim()) continue
        const rg = document.createRange(); rg.selectNodeContents(n)
        for (const r of rg.getClientRects()) if (r.width > 0.5) items.push(r)
      } else if (n.nodeType === 1 && !n.classList.contains('sr-only')) {
        const r = n.getBoundingClientRect(); if (r.width > 0.5) items.push(r)
      }
    }
    const union = items.length ? { left: Math.min(...items.map((r) => r.left)), right: Math.max(...items.map((r) => r.right)) } : null
    const link = h3.closest('a'), lb = link.getBoundingClientRect()
    return {
      name: h3.textContent.trim().slice(0, 30),
      nameDev: dev(lines(h3)),
      descDev: p && p.textContent.trim() ? dev(lines(p)) : null,
      priceDev: union ? Math.abs(mid(union) - cx) : null,
      nameAlign: getComputedStyle(h3).textAlign,
      descAlign: p ? getComputedStyle(p).textAlign : null,
      priceJustify: getComputedStyle(pc).justifyContent,
      linkFull: Math.abs(lb.width - box.width) <= 1,
      priceTop: (() => { const n = [...pc.childNodes].find((x) => x.nodeType === 3 && x.textContent.trim()); const rg = document.createRange(); rg.selectNodeContents(n); return rg.getBoundingClientRect().top })(),
      saveTop: a.querySelector('[data-card-save]').getBoundingClientRect().top, cardTop: Math.round(box.top),
      chip: !!a.querySelector('.new-chip'), struck: !!pc.querySelector('s'),
      sold: pc.classList.contains('price-card--sold'),
    }
  })
  return { cards: out, docW: document.documentElement.scrollWidth, vw: window.screen ? screen.width : innerWidth }
})

const checks = (m, W, tag) => {
  const c = m.cards
  is(c.length >= 4, `${tag}: the grid has cards to measure (${c.length})`)
  is(c.every((x) => x.nameDev !== null && x.nameDev <= TOL), `${tag}: [cc-1] every name line is on the card's centre line`,
    c.map((x) => `${x.name}:${x.nameDev?.toFixed(1)}`).join(' | '))
  is(c.filter((x) => x.descDev !== null).every((x) => x.descDev <= TOL), `${tag}: [cc-1] every description line is on the centre line`,
    c.map((x) => x.descDev?.toFixed(1)).join(' '))
  is(c.every((x) => x.priceDev !== null && x.priceDev <= TOL), `${tag}: [cc-1] every price group is on the centre line`,
    c.map((x) => x.priceDev?.toFixed(1)).join(' '))
  is(c.every((x) => x.nameAlign === 'center' && (x.descAlign === null || x.descAlign === 'center')), `${tag}: [cc-2] name and description text-align is center`)
  is(c.every((x) => x.priceJustify === 'center'), `${tag}: [cc-2] the price row is justified to the centre`)
  is(c.every((x) => x.linkFull), `${tag}: [cc-3] the name link keeps the card's full width`)
  // rows: cards whose tops are equal share one price height
  const rows = new Map(); for (const x of c) (rows.get(x.cardTop) ?? rows.set(x.cardTop, []).get(x.cardTop)).push(x)
  const level = (k) => [...rows.values()].every((r) => r.every((x) => Math.abs(x[k] - r[0][k]) <= 1))
  is(level('priceTop'), `${tag}: [cc-4] the prices of a row stand at one height`)
  is(level('saveTop'), `${tag}: [cc-4] the buttons of a row stand at one height`)
  is(m.docW <= W + 1, `${tag}: [cc-4] no sideways scroll (${m.docW} in ${W})`)
  is(c.some((x) => x.chip) && c.some((x) => x.struck) && c.some((x) => x.sold), `${tag}: the New chip, a struck price and a sold-out price are all on the page`,
    `chip ${c.filter((x) => x.chip).length}, struck ${c.filter((x) => x.struck).length}, sold ${c.filter((x) => x.sold).length}`)
}

for (const lang of ['en', 'ar']) {
  for (const W of WIDTHS) {
    const { ctx, page, errs } = await open(W, lang)
    const m = await measure(page)
    checks(m, W, `${lang} ${W}`)
    is(errs.length === 0, `${lang} ${W}: no page error`, errs[0] || '')
    await ctx.close()
  }
}

// ---- MUTATION: each old alignment, injected over the real page, must turn its own check red.
const MUTANTS = [
  ['the name back at the start edge', 'main article h3, main article h3 * { text-align: start !important }', 'nameAlign'],
  ['the description back at the start edge', 'main article h3 ~ p, main article a + p { text-align: start !important }', 'descAlign'],
  ['the foot of the card no longer pushed down', 'main article > div:last-child { margin-top: 0 !important }', 'priceTop'],
  ['the price back at the start edge', 'main article .price-card { justify-content: flex-start !important }', 'priceJustify'],
]
for (const [label, css, key] of MUTANTS) {
  const { ctx, page } = await open(390, 'en', css)
  const m = await measure(page)
  quiet = { n: 0 }
  checks(m, 390, `MUTANT ${label}`)
  const failed = quiet.n
  quiet = null
  is(failed > 0, `MUTANT ${label}: ${failed} checks fail with it injected (${key})`)
  await ctx.close()
}

await browser.close()
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
