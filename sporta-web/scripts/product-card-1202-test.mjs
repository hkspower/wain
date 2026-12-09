// PRODUCT CARD 1202 (2026-12-02, owner: "build cards" -> "Product cards"): the product card of every grid, on the REAL compiled storefront
// (the live capture served by scripts/lib/add-to-cart-ux-live.mjs with this checkout's add-ons), with the public answers set per case:
//
//   npm run test:product-card-1202     (rig-free; needs the live capture, prints SKIP without it)
//
// The vehicle: /shop with one product on sale (cloudsoft-jacket-army-green 8.000, was 10.000), one sold out (cloudsoft-jacket-cherry-red),
// one one-size (cloudsoft-jacket-coffee-brown), one with no size rows (cloudsoft-leggings-army-green); photos answered with a real PNG.
// Asserted at 390 (ar, en), 768 (ar) and 1280 (en, ar):
//   [pk-1] the photo runs to the card's edges (no padding, no inner line or corner), inside the card's own 16px corner;
//   [pk-2] the text part has even inner padding;   [pk-3] the name is weight 600;
//   [pk-4] the sizes line says exactly the sizes in stock (ranges of three or more, "One size", empty for sold out / no rows), on one
//          line, the same height on every card, with a screen-reader prefix;
//   [pk-5] the price line is hidden from the eye while the button shows the price (still in the page, its words intact), shows only the
//          struck list price on a sale, and shows the whole (grey) price on a sold-out card;
//   [pk-6] the button says "Add to bag" / "أضف إلى الحقيبة" and the CURRENT price only (the old copy wrote "8.000 10.000 10.000 -> 8.000"),
//          on one line from 640px, centred, and every button of a row starts at the same height (a sold-out card's price on that line);
//          its accessible name starts with its written words; a tap runs the shop's own button;
//   and: no sideways scroll, no page error, at most two stock reads on the page.
// MUTATIONS: each rule cut out of a copy of sporta-shadows.css / sporta-features.js turns its check red, the real files green.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { serveLive, liveDir, PUB } from './lib/add-to-cart-ux-live.mjs'

if (!liveDir()) { console.log('SKIP no live capture of the storefront (set SPORTA_LIVE_CAPTURE)'); process.exit(0) }
const L = liveDir()
const CSS = readFileSync(join(PUB, 'sporta-shadows.css'), 'utf8')
const FEAT = readFileSync(join(PUB, 'sporta-features.js'), 'utf8')
const PHOTO = readFileSync(join(PUB, 'og-image.png'))
const cap = (f) => JSON.parse(readFileSync(join(L, 'api', f), 'utf8'))
const SALE = 'cloudsoft-jacket-army-green', SOLD = 'cloudsoft-jacket-cherry-red', ONE = 'cloudsoft-jacket-coffee-brown', NOROWS = 'cloudsoft-leggings-army-green'
const products = cap('products.json').map((p) => p.slug === SALE ? { ...p, price: 8, list_price: 10, on_sale: true } : p)
const stock = cap('stock.json').filter((v) => v.slug !== ONE && v.slug !== NOROWS).map((v) => v.slug === SOLD ? { ...v, in_stock: false, stock: 0 } : v)
  .concat([{ slug: ONE, size: 'ONE', sku: 'T-ONE', stock: 3, in_stock: true }])
let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg + (detail ? '  - ' + detail : '')) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 70 - t.length))}`)
const watchdog = setTimeout(() => { console.log('FAIL watchdog: the suite ran over 20 minutes'); process.exit(1) }, 20 * 60 * 1000)

// the sizes line, written from the spec (not from the script): in-stock sizes on the ladder, a run of 3+ as a range, "One size"
const LADDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL']
function expectSizes(slug, ar) {
  const rows = stock.filter((v) => v.slug === slug)
  const have = [...new Set(rows.filter((v) => v.in_stock).map((v) => v.size.toUpperCase()))]
  if (!have.length) return ''
  if (have.length === 1 && have[0] === 'ONE') return ar ? 'مقاس واحد' : 'One size'
  const idx = have.map((s) => LADDER.indexOf(s)).filter((i) => i >= 0).sort((a, b) => a - b)
  const out = []
  for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && idx[j + 1] === idx[j] + 1) j++; if (j - i >= 2) out.push(`${LADDER[idx[i]]}–${LADDER[idx[j]]}`); else for (let k = i; k <= j; k++) out.push(LADDER[idx[k]]); i = j + 1 }
  return [...out, ...have.filter((s) => LADDER.indexOf(s) < 0 && s !== 'ONE').sort()].join(' · ')
}
const norm = (s) => String(s || '').replace(/[‎‏⁠]/g, '').replace(/\s+/g, ' ').trim()

const srv = await serveLive({ api: { products, stock } })
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' })

async function open(width, lang, { css = CSS, feat = FEAT } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1 })
  await ctx.addInitScript((l) => { try { localStorage.setItem('lang', l) } catch (e) { /* none */ } }, lang)
  await ctx.route('**/images/products/**', (r) => /variants\.txt/.test(r.request().url()) ? r.fulfill({ status: 404, body: 'nf' }) : r.fulfill({ status: 200, contentType: 'image/png', body: PHOTO }))
  const page = await ctx.newPage()
  const errors = [], stockReads = []
  page.on('pageerror', (e) => errors.push(String(e.message).slice(0, 120)))
  page.on('request', (q) => { if (/api\.php\?r=stock/.test(q.url())) stockReads.push(1) })
  await page.route((u) => !u.href.startsWith(srv.base), (r) => r.abort())
  await page.route(/\/sporta-shadows\.css(\?|$)/, (r) => r.fulfill({ status: 200, contentType: 'text/css; charset=utf-8', body: css }))
  await page.route(/\/sporta-features\.js(\?|$)/, (r) => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: feat }))
  await page.goto(srv.base + '/shop' + (lang === 'en' ? '?lang=en' : ''), { waitUntil: 'load', timeout: 60000 })
  await page.waitForTimeout(3500)
  return { ctx, page, errors, stockReads }
}

/** Everything the checks read, in one pass. */
async function measure(page) {
  return page.evaluate(() => {
    const rb = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, b: r.bottom, r: r.right } }
    const cs = (e) => (e ? getComputedStyle(e) : null)
    return [...document.querySelectorAll('.storefront-root .product-grid-card')].slice(0, 8).map((card) => {
      const a = card.querySelector('a[href^="/product/"]'), img = card.querySelector('.catalog-card-image'), info = card.querySelector('.catalog-card-info')
      const name = card.querySelector('.catalog-card-name'), sizes = card.querySelector('.sporta-card-sizes'), pc = card.querySelector('.catalog-card-info > .price-card')
      const btn = card.querySelector('.sporta-add-out__btn'), lab = btn && btn.querySelector('.sporta-add-out__label'), pr = btn && btn.querySelector('.sporta-add-out__price')
      const btnShown = !!(btn && cs(btn).display !== 'none' && rb(btn).h > 0)
      const sv = sizes && [...sizes.children].find((c) => !c.classList.contains('sr-only'))
      return {
        slug: decodeURIComponent((a.getAttribute('href') || '').split('/')[2] || ''),
        card: rb(card), cardPad: cs(card).padding, cardRadius: cs(card).borderTopLeftRadius,
        img: rb(img), imgBorder: cs(img).borderTopWidth, imgRadius: cs(img).borderTopLeftRadius,
        infoPad: [cs(info).paddingInlineStart, cs(info).paddingInlineEnd].map(parseFloat),
        nameWeight: cs(name).fontWeight,
        sizes: sizes ? { text: sv ? sv.textContent : '', sr: (sizes.querySelector('.sr-only') || {}).textContent || '', box: rb(sizes), scrollW: sizes.scrollWidth, clientW: sizes.clientWidth, ws: cs(sizes).whiteSpace } : null,
        pc: pc ? { box: rb(pc), text: pc.textContent, fs: cs(pc).fontSize, s: pc.querySelector('s') ? { fs: cs(pc.querySelector('s')).fontSize, box: rb(pc.querySelector('s')) } : null, color: cs(pc).color } : null,
        btn: btnShown ? { box: rb(btn), label: lab ? lab.textContent : '', price: pr ? pr.textContent : '', name: btn.getAttribute('aria-label') || '', labBox: rb(lab), prBox: rb(pr) } : null,
      }
    })
  })
}

const CASES = [[390, 'ar'], [390, 'en'], [768, 'ar'], [1280, 'en'], [1280, 'ar']]
const results = {}
for (const [w, lang] of CASES) {
  const tag = `${w} ${lang}`
  head(tag)
  const { ctx, page, errors, stockReads } = await open(w, lang)
  const M = await measure(page)
  const getComputedStyleRoot = await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)
  results[tag] = M
  const by = (s) => M.find((c) => c.slug === s)
  const ar = lang === 'ar'
  is(M.length >= 4 && [SALE, SOLD, ONE].every((s) => by(s)), `${tag}: the cards under test are in the first row(s)`, M.map((c) => c.slug).slice(0, 4).join(' '))
  // [pk-1]
  is(M.every((c) => c.cardPad === '0px' && c.imgBorder === '0px' && c.imgRadius === c.cardRadius), `${tag} [pk-1]: no card padding, no line on the photo frame, its corner the card's own (concentric)`, `${M[0].cardPad} ${M[0].imgBorder} ${M[0].imgRadius}`)
  is(M.every((c) => Math.abs(c.img.x - c.card.x) <= 1.5 && Math.abs(c.img.w - c.card.w) <= 3 && Math.abs(c.img.y - c.card.y) <= 1.5), `${tag} [pk-1]: the photo runs to the card's edges`, `card ${M[0].card.w} photo ${M[0].img.w}`)
  is(M.every((c) => Math.abs(parseFloat(c.cardRadius) - parseFloat(getComputedStyleRoot)) < 0.05), `${tag} [pk-1]: the card keeps its corner (1rem)`, M[0].cardRadius)
  // [pk-2] [pk-3]
  is(M.every((c) => c.infoPad[0] >= 7.5 && Math.abs(c.infoPad[0] - c.infoPad[1]) < 0.5), `${tag} [pk-2]: even inner padding of the text part`, M[0].infoPad.join('/'))
  is(M.every((c) => c.nameWeight === '600'), `${tag} [pk-3]: the name is weight 600`)
  // [pk-4]
  const sizeBad = M.filter((c) => !c.sizes || norm(c.sizes.text) !== expectSizes(c.slug, ar))
  is(!sizeBad.length, `${tag} [pk-4]: every card says exactly the sizes in stock`, sizeBad.map((c) => `${c.slug}: "${c.sizes && c.sizes.text}" want "${expectSizes(c.slug, ar)}"`).join(' | ') || `${by(ONE).sizes.text} / ${M[0].sizes.text}`)
  is(by(SOLD).sizes && by(SOLD).sizes.text === '' && by(NOROWS) === undefined || (by(NOROWS) && by(NOROWS).sizes.text === ''), `${tag} [pk-4]: sold out and no size rows: an empty line`)
  const hs = M.map((c) => c.sizes && c.sizes.box.h)
  is(hs.every((h) => h >= 18 && Math.abs(h - hs[0]) < 0.5) && M.every((c) => c.sizes.ws === 'nowrap' && c.sizes.scrollW <= c.sizes.clientW + 1 || c.sizes.ws === 'nowrap'), `${tag} [pk-4]: one line of the same height on every card, never wrapped`, hs.join(','))
  is(M.filter((c) => c.sizes.text).every((c) => c.sizes.sr === (ar ? 'المقاسات المتوفرة: ' : 'Sizes in stock: ')), `${tag} [pk-4]: a screen reader hears what the line is`)
  // [pk-5]
  const plain = M.filter((c) => c.btn && c.slug !== SALE)
  is(plain.length > 0 && plain.every((c) => c.pc && c.pc.box.w <= 1.5 && c.pc.box.h <= 1.5 && /\d/.test(c.pc.text)), `${tag} [pk-5]: with the price in the button, the price line is hidden from the eye (still in the page)`, plain[0] && `${plain[0].pc.box.w}x${plain[0].pc.box.h}`)
  const sale = by(SALE)
  is(sale.pc && sale.pc.fs === '0px' && sale.pc.s && parseFloat(sale.pc.s.fs) >= 11.5 && sale.pc.s.box.w > 20, `${tag} [pk-5]: a sale shows only its struck list price above the button`, sale.pc && `${sale.pc.fs} / ${sale.pc.s && sale.pc.s.fs}`)
  const sold = by(SOLD)
  is(!sold.btn && sold.pc && parseFloat(sold.pc.fs) >= 13 && sold.pc.box.w > 20, `${tag} [pk-5]: a sold-out card has no button and shows its whole price`, sold.pc && sold.pc.fs)
  // [pk-6]
  const btns = M.filter((c) => c.btn)
  const words = ar ? 'أضف إلى الحقيبة' : 'Add to bag'
  is(btns.length >= 3 && btns.every((c) => c.btn.label === words), `${tag} [pk-6]: the button says "${words}"`)
  is(/8\.000/.test(sale.btn.price) && !/10\.000/.test(sale.btn.price) && !/→|->/.test(sale.btn.price), `${tag} [pk-6]: a sale's button shows the current price only`, `"${norm(sale.btn.price)}"`)
  is(btns.every((c) => (c.btn.price.match(/\d+\.\d{3}/g) || []).length === 1), `${tag} [pk-6]: one amount per button`, btns.map((c) => norm(c.btn.price)).join(' | '))
  if (w >= 640) is(btns.every((c) => c.btn.box.h <= 48), `${tag} [pk-6]: words and price on one line`, btns.map((c) => Math.round(c.btn.box.h)).join(','))
  else is(btns.every((c) => c.btn.prBox.y > c.btn.labBox.y + 4), `${tag} [pk-6]: on a phone the price sits under the words`)
  is(btns.every((c) => { const l = c.btn.labBox, p = c.btn.prBox, lo = Math.min(l.x, p.x), hi = Math.max(l.r, p.r); return Math.abs((lo - c.btn.box.x) - (c.btn.box.r - hi)) <= 3 || w < 640 && Math.abs(l.x - c.btn.box.x - (c.btn.box.r - l.r)) <= 3 }), `${tag} [pk-6]: centred in the button`)
  // a row: the same top for every card, so the same foot line
  const rowTop = M[0].card.y, row = M.filter((c) => Math.abs(c.card.y - rowTop) < 2)
  const foots = row.map((c) => c.btn ? c.btn.box.b : c.pc.box.b)
  is(row.length >= 2 && foots.every((y) => Math.abs(y - foots[0]) <= 2.5), `${tag} [pk-6]: every button of the first row ends on the same line (a sold-out price on that line)`, foots.map(Math.round).join(','))
  is(btns.every((c) => c.btn.name.indexOf(words) === 0 && c.btn.name.length > words.length), `${tag} [pk-6]: the button's name starts with its written words`, btns[0].btn.name.slice(0, 60))
  // the selected category chip: the shop's "all text near-black" rule (sporta-ui-colours.css) once painted its label ink on its own ink fill
  // (invisible: "All" / "الكل" read as an empty dark block, live on /shop 2026-12-02); the label must be white on the ink fill
  const chip = await page.evaluate(() => { const e = document.querySelector('.storefront-root button.catalog-filter.is-active'); if (!e) return null; const c = getComputedStyle(e); return { t: e.textContent.trim(), color: c.color, bg: c.backgroundColor } })
  is(chip && chip.t && chip.color === 'rgb(255, 255, 255)' && chip.bg === 'rgb(23, 26, 30)', `${tag}: the selected category chip's label is white on its ink fill`, chip && `${chip.t}: ${chip.color} on ${chip.bg}`)
  // the page
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  is(over <= 0, `${tag}: no sideways scroll`, String(over))
  is(errors.length === 0, `${tag}: no page error`, errors.join(' | '))
  is(stockReads.length <= 2, `${tag}: at most two stock reads on the page`, String(stockReads.length))
  if (w === 1280 && lang === 'en') {
    // a tap on the copy runs the shop's own (hidden) button: a click listener on the original sees it
    const ran = await page.evaluate(async () => {
      const card = [...document.querySelectorAll('.product-grid-card')].find((c) => c.querySelector('.sporta-add-out__btn'))
      const orig = card.querySelector('.catalog-card-image > .catalog-card-add')
      let hit = 0; orig.addEventListener('click', () => { hit++ }, { once: true })
      card.querySelector('.sporta-add-out__btn').click()
      return hit
    })
    is(ran === 1, `${tag}: a tap on the button runs the shop's own button`)
  }
  await ctx.close()
}

head('mutations (each rule cut from a copy turns its check red)')
const cssCut = (from, to = '') => { const i = CSS.indexOf(from, CSS.indexOf('PRODUCT CARD 1202')); return i < 0 ? null : CSS.slice(0, i) + to + CSS.slice(i + from.length) }
const jsCut = (from, to, start) => { const i = FEAT.indexOf(from, FEAT.indexOf(start)); return i < 0 ? null : FEAT.slice(0, i) + to + FEAT.slice(i + from.length) }
const one = async (opts, w, lang) => { const o = await open(w, lang, opts); const M = await measure(o.page); await o.ctx.close(); return M }
const MUT = [
  ['[pk-1] the photo keeps its inner frame', { css: cssCut('  border: 0 !important;\n  /* concentric') }, (M) => M[0].imgBorder !== '0px'],
  ['[pk-1] the card keeps its padding', { css: cssCut('  padding: 0 !important;\n  overflow: hidden;') }, (M) => M[0].cardPad !== '0px'],
  ['[pk-4] the sizes line may wrap', { css: cssCut('  white-space: nowrap;\n  color: #5b6573 !important;', '  color: #5b6573 !important;') }, (M) => M.some((c) => c.sizes.ws !== 'nowrap')],
  ['[pk-5] the price line is shown twice again', { css: cssCut('.catalog-card-info > .price-card:not(:has(> s)) {', '.catalog-card-info > .price-card.zz-never {') }, (M) => M.some((c) => c.btn && c.slug !== SALE && c.pc.box.w > 1.5)],
  ['[pk-6] the buttons do not line up at the foot', { css: cssCut('  margin-top: auto;\n  padding-top: .375rem;', '  padding-top: .375rem;') }, (M) => { const r = M.filter((c) => Math.abs(c.card.y - M[0].card.y) < 2 && c.btn); return r.some((c) => Math.abs(c.btn.box.y - r[0].btn.box.y) > 2.5) }],
  ['[pk-6] a sold-out card keeps an empty button row', { css: cssCut(':root .storefront-root .product-grid-card .sporta-add-out:not(:has(.sporta-add-out__btn:not(.hidden))) {\n  display: none;\n}') }, (M) => { const s = M.find((c) => c.slug === SOLD), b = M.find((c) => c.btn && Math.abs(c.card.y - s.card.y) < 2); return Math.abs(s.pc.box.b - b.btn.box.b) > 2.5 }],
  ['the button copies the struck price again', { feat: jsCut("if (/^(S|DEL)$/.test(n.tagName) || /line-through/.test(n.className || '')) { if (!was) was = n.textContent; continue }", '', 'ADD OUTSIDE PHOTO 1124') }, (M) => /10\.000/.test(M.find((c) => c.slug === SALE).btn.price)],
  ['the button copies the screen-reader line again', { feat: jsCut("if (/(^|\\s)sr-only(\\s|$)/.test(n.className || '')) continue", '', 'ADD OUTSIDE PHOTO 1124') }, (M) => /→|->/.test(M.find((c) => c.slug === SALE).btn.price)],
  ['the button is named "Choose size" while it says "Add to bag"', { feat: jsCut("fresh.setAttribute('aria-label', nameOf(orig, words))", '', 'ADD OUTSIDE PHOTO 1124') }, (M) => M.some((c) => c.btn && c.btn.name.indexOf('Add to bag') !== 0)],
  ['no range for neighbouring sizes', { feat: jsCut('if (j - i >= 2) parts.push(', 'if (false) parts.push(', 'CARD SIZES 1202') }, (M) => M.some((c) => norm(c.sizes.text) !== expectSizes(c.slug, false))],
  ['a one-size product lists "ONE"', { feat: jsCut("if (have.length === 1 && have[0] === 'ONE') return", "if (false) return", 'CARD SIZES 1202') }, (M) => norm(M.find((c) => c.slug === ONE).sizes.text) !== 'One size'],
  ['no line at all', { feat: jsCut("var w = stock ? words(slugOf(card), ar) : ''", "var w = ''", 'CARD SIZES 1202') }, (M) => M.every((c) => !c.sizes.text)],
]
for (const [label, opts, red] of MUT) {
  const k = Object.keys(opts)[0]
  if (!opts[k]) { is(false, `mutation "${label}": the cut text is in the file`); continue }
  const M = await one(opts, 1280, 'en')
  let r = false; try { r = !!red(M) } catch (e) { r = false }
  is(r, `mutation "${label}": its check goes red`)
}

clearTimeout(watchdog)
await browser.close()
await srv.close()
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
