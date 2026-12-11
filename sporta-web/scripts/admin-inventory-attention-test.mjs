// INVENTORY: NEEDS ATTENTION (owner, 2026-12-11: "improve invetory"; the owner chose the needs-attention view).
//
//   npm run test:admin-inventory-attention   (rig-free: no database, no PHP. The admin API is a fake answered by route interception like the costs
//                                             suite; the REAL ADMIN INVENTORY PHOTOS block of public/sporta-admin-brands.js is on a page that has
//                                             the compiled Inventory screen's table and search box.)
//
// WHAT IT ADDS: one panel at the top of the notes above the Inventory table. Five groups of sizes that need a look, each a button with its count:
// sold out, low stock, no cost, priced under cost, placeholder stock (the same count in every size). A button opens a short list; each line has
// a "Show in table" button that puts the size's item code (or the product's name) in the screen's own search box. Read only: nothing is
// written, no new request is made (the two stock reads the block already makes are the data).
//
// Asserted (the fixture: seven sizes of four products, one problem in each group, one healthy size):
//   panel     "Needs attention" is the first thing in the notes box, once, with five buttons and the right counts; the stock value box and the
//             placeholder band are still there under it
//   lists     a button opens its list (aria-expanded), a second press closes it, opening another closes the first; the list says what is wrong with
//             each size (stock and low level, price and cost, the count in each size), at most twelve lines and "and N more"
//   show      "Show in table" sets the screen's search box through an input event (a controlled field), with the item code, or the name for a
//             placeholder product; the buttons are not offered when the screen has no search box
//   clean     nothing wrong: one sentence, no buttons
//   arabic    an Arabic page reads in Arabic
//   keys      the button keeps the focus after it is pressed (the panel is redrawn)
//   reads     only GET requests, each with the admin header; nothing is written; no page error
//   MUTATIONS each rule is cut in turn; each must turn its check red
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const BRANDS_JS = readFileSync(join(ROOT, 'public/sporta-admin-brands.js'), 'utf8')
const BEGIN = '/* ===== ADMIN INVENTORY PHOTOS - begin'
const END = '/* ===== ADMIN INVENTORY PHOTOS - end'
const B0 = BRANDS_JS.indexOf(BEGIN), B1 = BRANDS_JS.indexOf('*/', BRANDS_JS.indexOf(END)) + 2
if (B0 < 0 || BRANDS_JS.indexOf(END) < 0 || B0 !== BRANDS_JS.lastIndexOf(BEGIN)) { console.log('FAIL the ADMIN INVENTORY PHOTOS block is missing or appears twice'); process.exit(1) }
const BLOCK = BRANDS_JS.slice(B0, B1)

const ORIGIN = 'https://sporta.test'
let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 62 - t.length))}`)

// ------------------------------------------------------------------------------------------------ the fixture
// price and cost in KWD (3 decimals, as the server sends them). low = low_stock_threshold. cost null = no cost on that size.
const v = (sku, slug, name, size, stock, low, price, cost) => ({ sku, slug, name_en: name, size, stock, low_stock_threshold: low, price, unit_cost_kwd: cost })
const ROWS = [
  v('AAA-M', 'alpha-tee', 'Alpha Tee', 'M', 0, 3, 10, 5),        // sold out (low level 3: it must NOT also count as low)
  v('AAA-L', 'alpha-tee', 'Alpha Tee', 'L', 2, 3, 12, null),     // low stock (2 at a level of 3) and no cost
  v('BBB-M', 'beta-hood', 'Beta Hood', 'M', 5, 0, 8, 12),        // priced under cost (8 against 12)
  v('CCC-S', 'gamma-sock', 'Gamma Sock', 'S', 10, 0, 6, 3),      // placeholder: 10 in each of two sizes
  v('CCC-L', 'gamma-sock', 'Gamma Sock', 'L', 10, 0, 6, 3),
  v('DDD-M', 'delta-cap', 'Delta Cap', 'M', 7, 2, 9, 2)          // healthy
]
const HEALTHY = [v('DDD-M', 'delta-cap', 'Delta Cap', 'M', 7, 2, 9, 2), v('DDD-L', 'delta-cap', 'Delta Cap', 'L', 6, 2, 9, 2)]
// fourteen sizes with no cost, to see the list cap (twelve lines, "and 2 more")
const MANY = Array.from({ length: 14 }, (_, i) => v('N' + String(i).padStart(2, '0') + '-M', 'item-' + i, 'Item ' + String(i).padStart(2, '0'), 'M', 20 + i, 0, 5, null))

const CSS = `*,*::before,*::after{box-sizing:border-box}body{margin:0;font:14px/1.45 system-ui,sans-serif;background:#f3f5f7;color:#0f172a}
.admin-page{padding:16px}.admin-table{width:100%;border-collapse:collapse}.admin-table th,.admin-table td{padding:8px 12px;text-align:start;border-bottom:1px solid #e2e8f0}`
const rowHtml = (r) => `<tr><td>${r.name_en}</td><td>${r.size}</td><td class="font-mono">${r.sku}</td><td>${r.stock}</td><td>${r.unit_cost_kwd == null ? '—' : 'KWD ' + Number(r.unit_cost_kwd).toFixed(3)}</td><td>KWD ${r.price.toFixed(3)}</td><td>—</td></tr>`
// The page as the compiled screen draws it, as far as this block cares: a search box before the table, then the table.
function page(rows, { ar = false, search = true } = {}) {
  const body = `<section class="admin-page"><h1>${ar ? 'المخزون' : 'Inventory'}</h1>
    ${search ? '<input id="inv-search" type="search" placeholder="Search inventory…" value="">' : ''}
    <table class="admin-table"><thead><tr><th>Product</th><th>Size</th><th>Item code</th><th>Stock</th><th>Cost</th><th>Price</th><th>Margin</th></tr></thead>
      <tbody>${rows.map(rowHtml).join('')}</tbody></table></section>`
  const wire = search ? `<script>window.__searches=[];document.getElementById('inv-search').addEventListener('input',function(e){window.__searches.push(e.target.value)})</script>` : ''
  return `<!doctype html><html lang="${ar ? 'ar' : 'en'}" dir="${ar ? 'rtl' : 'ltr'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sporta admin</title><style>${CSS}</style></head><body><div class="admin-shell">${body}</div>${wire}</body></html>`
}

// ------------------------------------------------------------------------------------------------ the browser
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
async function load({ rows = ROWS, js = BLOCK, ar = false, search = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' })
  const p = await ctx.newPage(); const errs = []; const calls = []
  p.on('pageerror', (e) => errs.push(e.message))
  await p.route(`${ORIGIN}/backends**`, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: page(rows, { ar, search }) }))
  await p.route('**/sporta-inv-attn.js', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: js }))
  await p.route('**/images/products/**', (r) => r.fulfill({ status: 404, contentType: 'text/plain', body: '' }))
  await p.route('**/api/admin.php**', (r) => {
    const req = r.request(), name = new URL(req.url()).searchParams.get('r'), h = req.headers()
    calls.push({ r: name, method: req.method(), sporta: h['x-sporta-admin'] || '' })
    if (!h['x-sporta-admin']) return r.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"bad_request"}' })
    if (name === 'variants') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rows }) })
    if (name === 'products_all') return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    return r.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"unknown_route"}' })
  })
  await p.goto(ORIGIN + '/backends', { waitUntil: 'load' })
  await p.addScriptTag({ url: '/sporta-inv-attn.js' }).catch(() => {})
  await p.waitForSelector('#spt-value', { timeout: 8000 }).catch(() => {})
  await p.waitForTimeout(400)
  return { ctx, p, errs, calls }
}
const read = (p) => p.evaluate(() => {
  const box = document.getElementById('spt-inv-notes')
  const panel = document.getElementById('spt-attn')
  const chips = panel ? [...panel.querySelectorAll('.spt-attn-chip')] : []
  const items = panel ? [...panel.querySelectorAll('.spt-attn-item')].map((li) => ({ what: li.querySelector('.spt-attn-what').textContent, sub: li.querySelector('.spt-attn-sub').textContent, go: !!li.querySelector('.spt-attn-go') })) : []
  return {
    panels: document.querySelectorAll('#spt-attn').length,
    first: box && box.firstElementChild ? box.firstElementChild.id : null,
    title: panel && panel.querySelector('.spt-flat-title') ? panel.querySelector('.spt-flat-title').textContent : null,
    chips: chips.map((c) => ({ k: c.getAttribute('data-attn'), n: c.querySelector('.spt-attn-n').textContent, label: c.children[1].textContent, open: c.getAttribute('aria-expanded'), off: c.disabled })),
    items,
    hint: panel && panel.querySelector('.spt-attn-hint') ? panel.querySelector('.spt-attn-hint').textContent : null,
    more: panel && panel.querySelector('.spt-attn-more') ? panel.querySelector('.spt-attn-more').textContent : null,
    none: panel ? [...panel.querySelectorAll('p')].map((x) => x.textContent).find((t) => /Nothing needs attention|لا شيء يحتاج/.test(t)) || null : null,
    valueBox: !!document.getElementById('spt-value'), flatBand: !!document.getElementById('spt-flat-band'),
    active: document.activeElement ? document.activeElement.getAttribute('data-attn') : null,
    searches: window.__searches || []
  }
})
const press = async (p, k) => { await p.click(`#spt-attn [data-attn="${k}"]`); await p.waitForTimeout(120) }

const R = await load()
let got = await read(R.p)
head('the panel: first in the notes box, five buttons, the right counts')
is(got.panels === 1 && got.first === 'spt-attn', 'one "Needs attention" panel, the first thing in the notes box', JSON.stringify({ panels: got.panels, first: got.first }))
is(got.title === 'Needs attention', 'it is titled "Needs attention"', String(got.title))
is(JSON.stringify(got.chips.map((c) => [c.k, c.n, c.label])) === JSON.stringify([['out', '1', 'Sold out'], ['low', '1', 'Low stock'], ['nocost', '1', 'No cost'], ['under', '1', 'Priced under cost'], ['flat', '1', 'Placeholder stock']]),
  'five buttons with their counts: 1 sold out, 1 low (a sold-out size is not also low), 1 no cost, 1 under cost, 1 placeholder', JSON.stringify(got.chips))
is(got.chips.every((c) => c.open === 'false'), 'all lists start closed')
is(got.valueBox && got.flatBand, 'the stock value box and the placeholder band are still under it')

head('a list: what is wrong with each size')
await press(R.p, 'low'); got = await read(R.p)
is(got.chips.find((c) => c.k === 'low').open === 'true' && got.items.length === 1, 'the Low stock button opens a list of one size', JSON.stringify(got.items))
is(got.items[0] && got.items[0].what === 'Alpha Tee · L · AAA-L' && got.items[0].sub === 'Stock 2, low level 3', 'the line names the product, size and item code, and says the stock against the level', JSON.stringify(got.items[0]))
is(got.hint === 'Sizes at or under their low-stock level.', 'and the group says what it means', String(got.hint))
await press(R.p, 'under'); got = await read(R.p)
is(got.chips.find((c) => c.k === 'under').open === 'true' && got.chips.find((c) => c.k === 'low').open === 'false', 'opening another group closes the first')
is(got.items[0] && got.items[0].sub === 'Price KWD 8.000, cost KWD 12.000', 'an under-cost size shows its price and its cost', JSON.stringify(got.items[0]))
await press(R.p, 'flat'); got = await read(R.p)
is(got.items[0] && got.items[0].what === 'Gamma Sock' && got.items[0].sub === '10 in each of 2 sizes', 'a placeholder product shows its name and the count in each size', JSON.stringify(got.items[0]))
await press(R.p, 'nocost'); got = await read(R.p)
is(got.items[0] && got.items[0].what === 'Alpha Tee · L · AAA-L' && got.items[0].sub === 'Price KWD 12.000', 'a size with no cost shows its price', JSON.stringify(got.items[0]))
await press(R.p, 'nocost'); got = await read(R.p)
is(got.chips.every((c) => c.open === 'false') && got.items.length === 0, 'pressing the open button again closes it')

head('keyboard: the button keeps the focus after it is pressed')
await R.p.focus('#spt-attn [data-attn="out"]'); await R.p.keyboard.press('Enter'); await R.p.waitForTimeout(150); got = await read(R.p)
is(got.chips.find((c) => c.k === 'out').open === 'true' && got.active === 'out', 'Enter opens the group and the focus stays on its button', JSON.stringify({ open: got.chips.find((c) => c.k === 'out').open, active: got.active }))
await R.p.keyboard.press('Space'); await R.p.waitForTimeout(150); got = await read(R.p)
is(got.chips.find((c) => c.k === 'out').open === 'false' && got.active === 'out', 'Space closes it and the focus stays', JSON.stringify({ active: got.active }))

head('Show in table: the screen’s own search box, set the way a keystroke sets it')
await press(R.p, 'low')
await R.p.click('#spt-attn .spt-attn-go'); await R.p.waitForTimeout(150); got = await read(R.p)
is(got.searches[got.searches.length - 1] === 'AAA-L', 'the item code goes into the search box through an input event', JSON.stringify(got.searches))
await press(R.p, 'flat')
await R.p.click('#spt-attn .spt-attn-go'); await R.p.waitForTimeout(150); got = await read(R.p)
is(got.searches[got.searches.length - 1] === 'Gamma Sock', 'a placeholder product goes in by its name', JSON.stringify(got.searches))
is(R.calls.length > 0 && R.calls.every((c) => c.method === 'GET' && c.sporta === '1' && /^(variants|products_all)$/.test(c.r)), 'READ ONLY: only GET reads of the two stock lists, each with the admin header', JSON.stringify(R.calls))
is(R.errs.length === 0, 'no page error', R.errs.join(' | '))
await R.ctx.close()

head('no search box on the screen: the Show buttons are not offered')
{
  const t = await load({ search: false })
  await press(t.p, 'low'); const g = await read(t.p)
  is(g.items.length === 1 && g.items[0].go === false, 'the list is there, without a Show in table button', JSON.stringify(g.items))
  await t.ctx.close()
}

head('the list is capped at twelve lines')
{
  const t = await load({ rows: MANY })
  await press(t.p, 'nocost'); const g = await read(t.p)
  is(g.chips.find((c) => c.k === 'nocost').n === '14' && g.items.length === 12 && g.more === 'and 2 more', '14 sizes with no cost: 12 lines and "and 2 more"', JSON.stringify({ n: g.chips.find((c) => c.k === 'nocost').n, lines: g.items.length, more: g.more }))
  await t.ctx.close()
}

head('nothing wrong, and an Arabic page')
{
  const t = await load({ rows: HEALTHY })
  const g = await read(t.p)
  is(g.none === 'Nothing needs attention right now.' && g.chips.length === 0, 'no problem: one sentence and no buttons', JSON.stringify({ none: g.none, chips: g.chips.length }))
  await t.ctx.close()
  const a = await load({ ar: true })
  const ga = await read(a.p)
  is(ga.title === 'يحتاج انتباهًا' && ga.chips[0] && ga.chips[0].label === 'نفد من المخزون', 'an Arabic page reads in Arabic', JSON.stringify({ title: ga.title, first: ga.chips[0] }))
  await press(a.p, 'low'); const gb = await read(a.p)
  is(gb.items[0] && gb.items[0].sub === 'المخزون 2، حدّ الانخفاض 3', 'and so does a line of a list', JSON.stringify(gb.items[0]))
  await a.ctx.close()
}

// ------------------------------------------------------------------------------------------------ mutations
head('MUTATIONS: each rule cut in a copy must turn a check red')
const sub = (text, from, to) => { const i = text.indexOf(from); return i < 0 || i !== text.lastIndexOf(from) ? null : text.slice(0, i) + to + text.slice(i + from.length) }
const MUT = [
  ['priced under cost is not found', 'Math.round(Number(r.price) * 1000) < Math.round(Number(c) * 1000)', 'false', async (o) => { const t = await load(o); const g = await read(t.p); await t.ctx.close(); return g.chips.find((c) => c.k === 'under').n === '1' }],
  ['a sold-out size is also counted as low', 'else if (low > 0 && stock <= low)', 'if (low > 0 && stock <= low)', async (o) => { const t = await load(o); const g = await read(t.p); await t.ctx.close(); return g.chips.find((c) => c.k === 'low').n === '1' }],
  ['a group opens but never closes', "attnOpen = attnOpen === k ? '' : k", 'attnOpen = k', async (o) => { const t = await load(o); await press(t.p, 'low'); await press(t.p, 'low'); const g = await read(t.p); await t.ctx.close(); return g.chips.find((c) => c.k === 'low').open === 'false' }],
  ['Show in table sets the value without an input event', "box.dispatchEvent(new Event('input', { bubbles: true }))", 'void 0', async (o) => { const t = await load(o); await press(t.p, 'low'); await t.p.click('#spt-attn .spt-attn-go'); await t.p.waitForTimeout(150); const g = await read(t.p); await t.ctx.close(); return g.searches.length > 0 }],
  ['the list is not capped', 'list.slice(0, ATTN_MAX)', 'list.slice()', async (o) => { const t = await load({ ...o, rows: MANY }); await press(t.p, 'nocost'); const g = await read(t.p); await t.ctx.close(); return g.items.length === 12 }],
  ['the focus is lost after a press', "if (again) again.focus()", 'void 0', async (o) => { const t = await load(o); await t.p.focus('#spt-attn [data-attn="out"]'); await t.p.keyboard.press('Enter'); await t.p.waitForTimeout(150); const g = await read(t.p); await t.ctx.close(); return g.active === 'out' }]
]
for (const [label, from, to, check] of MUT) {
  const cut = sub(BLOCK, from, to)
  if (cut === null || cut === BLOCK) { is(false, `mutant "${label}": the text to cut was found exactly once`); continue }
  const good = await check({})
  const bad = await check({ js: cut })
  is(good === true, `mutant "${label}": the check passes on the real block`)
  is(bad === false, `mutant "${label}": and goes red with it cut`)
}

await browser.close()
console.log(`\n${pass} passed, ${fail} failed`)
process.exitCode = fail ? 1 : 0
