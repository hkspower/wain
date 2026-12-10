// PRODUCT SKU 1210: each size's SKU code on the product page (owner, 2026-12-10: "add class sku" / "SKU on the product page").
//   public/sporta-features.js  PRODUCT SKU 1210  the line: a div[data-sporta-sku-block] as the last child of #product-size-options,
//                                                a "SKU" label, and size + code per size (span.sporta-sku, data-size)
//   public/sporta-product-fix.css  PRODUCT SKU 1210  the styles of that line
//
//   npm run test:product-sku     (rig-free: a fixture product page on a routed origin, no network; the block text and the CSS are the repo's files)
//
// What is checked, with the real block text injected into the fixture and the real CSS served:
//   [sku-1] one line, the last child of the size card, label "SKU", codes in the page's size order (S, M, 2XL), the sizes shown beside them
//   [sku-2] a size with an empty code (L) is skipped, another product's codes (OTHER-*) never appear, XXL is read as 2XL
//   [sku-3] one public stock read for the page; the line is drawn again after React redraws the card, and it is not rebuilt on its own
//   [sku-4] a product with no codes gets no line, and the line leaves when the router opens such a product
//   [sku-5] a failed stock read, a stock list with no codes, and a page with no size card: no line, no error, no retry loop
//   [sku-6] style: the code is an 8px chip, left to right inside an Arabic page, tabular figures, label and code at least 12px,
//           label contrast on white at least 4.5:1, the dark theme's light ink for the size and label
// MUTATION: 13 cuts of the block and 2 of the CSS, each must turn at least one check red.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const FEATURES = readFileSync(path.join(ROOT, 'public/sporta-features.js'), 'utf8')
const CSS = readFileSync(path.join(ROOT, 'public/sporta-product-fix.css'), 'utf8')

function blockOf(src) {
  const start = src.indexOf('/* ===== PRODUCT SKU 1210 (')
  const endMark = src.indexOf('/* ===== PRODUCT SKU 1210 - end')
  if (start < 0 || endMark < 0 || endMark < start) throw new Error('PRODUCT SKU 1210 block not found in public/sporta-features.js')
  const eol = src.indexOf('\n', endMark)
  return src.slice(start, eol < 0 ? src.length : eol)
}
const BLOCK = blockOf(FEATURES)

const SLUG = 'cagliari-calcio-sweatshirt-navy'
const NOCODE = 'plain-tee-without-codes'
const CHIPS = '<div role="group"><button type="button">S</button><button type="button">M</button><button type="button">L</button><button type="button">2XL</button><button type="button">ONE</button></div>'
const PRODUCT_HTML = '<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8"><title>fixture</title>'
  + '<link rel="stylesheet" href="https://www.sporta.com.kw/sporta-product-fix.css"></head><body><div class="storefront-root"><main><section>'
  + '<div id="product-size-options" class="rounded-2xl border p-4">' + CHIPS + '</div></section></main></div></body></html>'
const NOCARD_HTML = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>cart</title></head><body><div class="storefront-root"><main><p>cart</p></main></div></body></html>'
const ROWS = [
  { slug: 'other-product', size: 'S', sku: 'OTHER-S', stock: 3, in_stock: true },
  { slug: SLUG, size: 'S', sku: 'CAG-NVY-S', stock: 0, in_stock: false },
  { slug: SLUG, size: 'M', sku: 'CAG-NVY-M', stock: 4, in_stock: true },
  { slug: SLUG, size: 'L', sku: '', stock: 2, in_stock: true },
  { slug: SLUG, size: 'XXL', sku: 'CAG-NVY-2XL', stock: 1, in_stock: true },
  { slug: 'other-product', size: 'M', sku: 'OTHER-M', stock: 3, in_stock: true },
]
const EXPECTED = [['S', 'CAG-NVY-S'], ['M', 'CAG-NVY-M'], ['2XL', 'CAG-NVY-2XL']]

function luminance(rgb) {
  const [r, g, b] = rgb.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4) })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function parseRgb(s) { const m = /rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/.exec(s || ''); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null }
function contrast(fg, bg) {
  const a = parseRgb(fg), b = parseRgb(bg)
  if (!a || !b) return 0
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
const hexRgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const hexToCss = (h) => 'rgb(' + hexRgb(h).join(', ') + ')'

// One page: the fixture, the real block injected after load (the way the add-on runs on the page), the stock API answered from `rows`.
async function openPage(browser, opt) {
  const { rows, apiStatus, css, block, pathName, theme, dir } = opt
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String((e && e.message) || e)))
  const api = { stock: 0 }
  await page.route('https://www.sporta.com.kw/**', (route) => {
    const u = new URL(route.request().url())
    if (u.pathname === '/sporta-product-fix.css') return route.fulfill({ status: 200, contentType: 'text/css', body: css })
    if (u.pathname === '/api/api.php' && u.searchParams.get('r') === 'stock') {
      api.stock += 1
      if (apiStatus !== 200) return route.fulfill({ status: apiStatus, contentType: 'text/plain', body: 'error' })
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows) })
    }
    if (u.pathname.startsWith('/product/')) return route.fulfill({ status: 200, contentType: 'text/html', body: PRODUCT_HTML })
    return route.fulfill({ status: 200, contentType: 'text/html', body: NOCARD_HTML })
  })
  await page.goto('https://www.sporta.com.kw' + pathName, { waitUntil: 'load' })
  if (dir) await page.evaluate((d) => { document.documentElement.dir = d }, dir)
  if (theme) await page.evaluate((t) => { document.documentElement.dataset.theme = t }, theme)
  await page.addScriptTag({ content: block })
  await page.waitForTimeout(450)
  return { ctx, page, errors, api }
}

const READ = () => {
  const c = document.getElementById('product-size-options')
  const nodes = document.querySelectorAll('[data-sporta-sku-block]')
  return {
    count: nodes.length,
    last: !!c && nodes.length === 1 && c.lastElementChild === nodes[0],
    label: (document.querySelector('.sporta-sku-label') || {}).textContent || null,
    codes: [...document.querySelectorAll('.sporta-sku')].map((e) => [e.getAttribute('data-size'), e.textContent]),
    sizes: [...document.querySelectorAll('.sporta-sku-size')].map((e) => e.textContent),
    otherShown: document.body.textContent.indexOf('OTHER-') >= 0,
    emptyL: !!document.querySelector('.sporta-sku[data-size="L"]'),
  }
}

// The whole scenario on one page. Returns [name, ok] pairs; a thrown error is one failed check.
async function scenario(browser, block, css) {
  const out = []
  const check = (name, ok) => out.push([name, !!ok])
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  const { ctx, page, errors, api } = await openPage(browser, { rows: ROWS, apiStatus: 200, css, block, pathName: '/product/' + SLUG })
  try {
    const s1 = await page.evaluate(READ)
    check('[sku-1] one SKU line on the size card', s1.count === 1)
    check('[sku-1] the line is the last child of the size card', s1.last)
    check('[sku-1] the label reads SKU', s1.label === 'SKU')
    check('[sku-1] each size with a code, in the page order, with its code', same(s1.codes, EXPECTED))
    check('[sku-1] the sizes beside the codes', same(s1.sizes, ['S', 'M', '2XL']))
    check('[sku-2] another product\'s codes never appear', !s1.otherShown)
    check('[sku-2] a size with an empty code (L) is skipped', !s1.emptyL)
    check('[sku-3] one public stock read for the page', api.stock === 1)

    // React redraws the card: the line is drawn again, once, and the list is not rebuilt on its own afterwards
    await page.evaluate((chips) => { document.getElementById('product-size-options').innerHTML = chips }, CHIPS)
    await page.waitForTimeout(400)
    const s2 = await page.evaluate(READ)
    check('[sku-3] the line comes back after the card is redrawn', s2.count === 1 && s2.last && same(s2.codes, EXPECTED))
    await page.evaluate(() => { window.__ul = document.querySelector('.sporta-sku-list') })
    await page.waitForTimeout(900)
    check('[sku-3] the list is not rebuilt on its own (no rewrite loop)', await page.evaluate(() => document.querySelector('.sporta-sku-list') === window.__ul))
    check('[sku-3] no second stock read after the redraw', api.stock === 1)

    // the router opens a product with no codes: the card is NOT redrawn here (that would delete the line by itself), only the address
    // changes and the page changes somewhere else, so the add-on looks again: the line leaves; back to the first product: it returns
    await page.evaluate((p) => { history.pushState({}, '', '/product/' + p); document.body.appendChild(document.createElement('i')) }, NOCODE)
    await page.waitForTimeout(450)
    check('[sku-4] a product with no codes gets no line', (await page.evaluate(READ)).count === 0)
    await page.evaluate((p) => { history.pushState({}, '', '/product/' + p); document.body.appendChild(document.createElement('i')) }, SLUG)
    await page.waitForTimeout(450)
    const s3 = await page.evaluate(READ)
    check('[sku-4] back to the first product: its line returns', s3.count === 1 && same(s3.codes, EXPECTED))

    // style
    const st = await page.evaluate(() => {
      const code = document.querySelector('.sporta-sku'), label = document.querySelector('.sporta-sku-label')
      const cs = (el) => getComputedStyle(el)
      return { radius: cs(code).borderRadius, dir: cs(code).direction, tabular: cs(code).fontVariantNumeric,
        labelPx: parseFloat(cs(label).fontSize), codePx: parseFloat(cs(code).fontSize), labelColor: cs(label).color }
    })
    check('[sku-6] the code is an 8px chip', st.radius === '8px')
    check('[sku-6] the code reads left to right', st.dir === 'ltr')
    check('[sku-6] figures are tabular', /tabular-nums/.test(st.tabular))
    check('[sku-6] the label is at least 12px', st.labelPx >= 12)
    check('[sku-6] the code text is at least 12px', st.codePx >= 12)
    check('[sku-6] label contrast on white is at least 4.5:1', contrast(st.labelColor, 'rgb(255, 255, 255)') >= 4.5)

    await page.evaluate(() => { document.documentElement.dir = 'rtl' })
    check('[sku-6] the code stays left to right on an Arabic (RTL) page', (await page.evaluate(() => getComputedStyle(document.querySelector('.sporta-sku')).direction)) === 'ltr')
    await page.evaluate(() => { document.documentElement.dir = 'ltr' })

    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark' })
    const dk = await page.evaluate(() => ({ size: getComputedStyle(document.querySelector('.sporta-sku-size')).color, label: getComputedStyle(document.querySelector('.sporta-sku-label')).color }))
    check('[sku-6] dark theme: the size and label take the light ink', dk.size === hexToCss('#a8b3c0') && dk.label === hexToCss('#a8b3c0'))
    check('[sku-6] dark theme: the light ink is at least 4.5:1 on the dark card', contrast(dk.size, hexToCss('#171a1e')) >= 4.5)
    await page.evaluate(() => { delete document.documentElement.dataset.theme })

    check('no page error on the product page', errors.length === 0)
  } catch (e) {
    out.push(['scenario ran to the end (' + String((e && e.message) || e).split('\n')[0] + ')', false])
  } finally {
    await ctx.close()
  }
  return out
}

// A different set of conditions: the stock read fails, the list has no codes, the page has no size card.
async function edgeChecks(browser) {
  const out = []
  const check = (name, ok) => out.push([name, !!ok])
  {
    const { ctx, page, errors, api } = await openPage(browser, { rows: ROWS, apiStatus: 500, css: CSS, block: BLOCK, pathName: '/product/' + SLUG })
    await page.waitForTimeout(600)
    const n = await page.evaluate(() => document.querySelectorAll('[data-sporta-sku-block]').length)
    check('[sku-5] a failed stock read draws no line', n === 0)
    check('[sku-5] a failed stock read is not asked again in a loop', api.stock === 1)
    check('[sku-5] a failed stock read is not a page error', errors.length === 0)
    await ctx.close()
  }
  {
    const none = ROWS.map((r) => Object.assign({}, r, { sku: '' }))
    const { ctx, page, errors } = await openPage(browser, { rows: none, apiStatus: 200, css: CSS, block: BLOCK, pathName: '/product/' + SLUG })
    const n = await page.evaluate(() => document.querySelectorAll('[data-sporta-sku-block]').length)
    check('[sku-5] a stock list with no codes draws no line', n === 0)
    check('[sku-5] no page error with no codes', errors.length === 0)
    await ctx.close()
  }
  {
    const { ctx, page, errors, api } = await openPage(browser, { rows: ROWS, apiStatus: 200, css: CSS, block: BLOCK, pathName: '/cart' })
    const n = await page.evaluate(() => document.querySelectorAll('[data-sporta-sku-block]').length)
    check('[sku-5] a page with no size card draws no line', n === 0)
    check('[sku-5] a page with no size card asks the stock list for nothing', api.stock === 0)
    check('[sku-5] no page error without a size card', errors.length === 0)
    await ctx.close()
  }
  return out
}

// the mutants: each is one cut of the block text or the CSS; the scenario must turn red
const MUTANTS = [
  ['class renamed (the code is not sporta-sku)', (b) => b.replace("code.className = 'sporta-sku'", "code.className = 'sku'"), null],
  ['XXL not folded to 2XL', (b) => b.replace('size = FOLD[size] || size', 'size = size'), null],
  ['an empty code kept (L shown)', (b) => b.replace('if (code && !map[size]) map[size] = code', 'if (!map[size]) map[size] = code').replace('if (map[size]) pairs.push', 'if (size in map) pairs.push'), null],
  ['line placed first, not last', (b) => b.replace('c.appendChild(node)', 'c.insertBefore(node, c.firstChild)'), null],
  ['another product\'s rows read', (b) => b.replace('if (!r || r.slug !== s ||', 'if (!r ||'), null],
  ['no observer: the line is not drawn again after a redraw', (b) => b.replace('new MutationObserver(schedule)', 'new MutationObserver(function () {})'), null],
  ['the stock list is never asked', (b) => b.replace('if (have.slug !== s || Date.now() - have.at >= 60000) load(s)', 'void s'), null],
  ['no guard: the list is rebuilt on every pass (loop)', (b) => b.replace("if (node && node.getAttribute('data-sku-key') === key) return", 'void key'), null],
  ['no cache: a stock read on every pass', (b) => b.replace('if (asking || (have.slug === s && Date.now() - have.at < 60000)) return', 'if (asking) return').replace('if (have.slug !== s || Date.now() - have.at >= 60000) load(s)', 'load(s)'), null],
  ['the label text removed', (b) => b.replace("label.textContent = 'SKU'", "label.textContent = ''"), null],
  ['the line is not removed when a product has no codes', (b) => b.replace('if (!pairs.length) { if (node) node.remove(); return }', 'if (!pairs.length) { return }'), null],
  ['the size is read without its page text (sizeOf returns empty)', (b) => b.replace("return FOLD[s] || s }", "return '' }"), null],
  ['no stock read ever (the feed is not fetched)', (b) => b.replace("fetch('/api/api.php?r=stock', { credentials: 'same-origin', cache: 'no-store' })", "Promise.resolve(null)"), null],
  ['CSS: the code is not a chip (no radius)', null, (c) => c.replace('  border-radius: 8px;\n  background: #faf8f5;', '  border-radius: 0;\n  background: #faf8f5;')],
  ['CSS: the code is not forced left to right', null, (c) => c.replace('  direction: ltr;\n  unicode-bidi: isolate;', '  unicode-bidi: isolate;')],
]

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
  let pass = 0, fail = 0
  try {
    const base = await scenario(browser, BLOCK, CSS)
    const edge = await edgeChecks(browser)
    for (const [name, ok] of base.concat(edge)) {
      if (ok) pass++
      else { fail++; console.log('FAIL ' + name) }
    }
    console.log('control (the real block and CSS): ' + base.concat(edge).filter(([, ok]) => ok).length + ' ok of ' + base.concat(edge).length)

    let survived = 0
    for (const [name, blockCut, cssCut] of MUTANTS) {
      const b = blockCut ? blockCut(BLOCK) : BLOCK
      const c = cssCut ? cssCut(CSS) : CSS
      if (b === BLOCK && c === CSS) throw new Error('mutant did not change the file: ' + name)
      let red = 0
      try { red = (await scenario(browser, b, c)).filter(([, ok]) => !ok).length } catch (e) { red = 1 }
      if (red === 0) { survived++; console.log('MUTANT SURVIVED ' + name) }
    }
    const killed = MUTANTS.length - survived
    console.log('mutants: ' + killed + ' of ' + MUTANTS.length + ' turned a check red')
    if (survived) fail++
  } finally {
    await browser.close()
  }
  console.log('product-sku: ' + pass + ' ok, ' + fail + ' FAIL')
  process.exit(fail ? 1 : 0)
}

main().catch((e) => { console.error(e); process.exit(1) })
