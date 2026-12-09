// INVENTORY COSTS (owner, 2026-12-09: "improve total invetorty costs and values").
//
//   npm run test:admin-inventory-costs   (rig-free: no database, no PHP. The admin API is a fake answered by route interception like
//                                         the photo suite; the REAL ADMIN INVENTORY PHOTOS block of public/sporta-admin-brands.js is on the
//                                         page, and the Inventory screen's figures are drawn with the compiled tile markup.)
//
// THE DEFECT IT FIXES: the compiled Inventory screen works the projected shelf margin out as the retail value of EVERY piece minus the cost
// of the costed pieces only. With most sizes uncosted (INV-03: 52 of 1,237 pieces costed) the margin reads about 77-95% of the whole shelf.
// The add-on now works the margin on the costed pieces alone, says how much of the stock has a cost, keeps the uncosted retail value apart,
// and rewrites the compiled figures that depend on it (the margin tile, the after-expenses tile, the headline above them) in place.
//
// What is asserted (the fixture: five sizes, three costed, two not; one costed size sells at 0 because its product is missing, so its
// margin is negative and still counted):
//   box       the "Stock value at cost" box: KWD 35.000, 7 pieces of 20 have a cost (35%), the 2 uncosted sizes and their retail value, the margin
//   tiles     "Projected shelf margin" KWD 21.000 with the costed basis in its sub-line; "Projected after expenses" KWD 18.500 (21.000 less the
//             saved expenses 2.500); the headline "KWD 18.500 projected after expenses"; the finance tile "Goods cost on shelf" says "Costed
//             pieces only: 7 of 20"
//   untouched the top "Goods cost on shelf" (its item-code line) and "Shelf retail value" stay as the screen drew them
//   redraw    when React writes the old figures back (a text node's value), the block corrects them again: the characterData observer
//   expenses  saving new expenses (the screen redraws the after-expenses figure on its own basis) is corrected from the saved expenses
//   unreadable when the saved expenses cannot be read, the after-expenses figure is left as the screen drew it, never guessed
//   none      with no costed size at all: "KWD 0.000", and "No costed pieces to measure against"
//   reads     only GET requests, each with the admin header; nothing is written
//   errors    no page error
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
// price and cost in KWD (3 decimals, as the server sends them). cost null = no cost on that size.
const VARIANTS = [
  { sku: 'AAA-M', slug: 'alpha-tee', name_en: 'Alpha Tee', size: 'M', stock: 4, price: 10, unit_cost_kwd: 5 },
  { sku: 'AAA-L', slug: 'alpha-tee', name_en: 'Alpha Tee', size: 'L', stock: 3, price: 12, unit_cost_kwd: null },
  { sku: 'BBB-M', slug: 'beta-hood', name_en: 'Beta Hood', size: 'M', stock: 2, price: 8, unit_cost_kwd: 6.5 },
  { sku: 'CCC-ONE', slug: 'gamma-cap', name_en: 'Gamma Cap', size: 'ONE', stock: 10, price: 6, unit_cost_kwd: null },
  { sku: 'DDD-M', slug: 'orphan-shorts', name_en: 'Orphan Shorts', size: 'M', stock: 1, price: 0, unit_cost_kwd: 2 }
]
const NO_COST = VARIANTS.map((v) => ({ ...v, unit_cost_kwd: null }))

// Hand-worked figures (fils): pieces 20, costed 7, cost 35.000, retail of all 152.000, retail of costed 56.000, uncosted retail 96.000,
// margin on costed 21.000 (38%), expenses 2.500, after expenses 18.500. The compiled screen's own (wrong) figures: margin 117.000 (77%),
// after expenses 114.500.
const EXP = { saved: '2.500', after: 'KWD 18.500', margin: 'KWD 21.000', old: { margin: 'KWD 117.000', marginPct: '77% of shelf retail value', after: 'KWD 114.500', head: 'KWD 114.500' } }

const CSS = `*,*::before,*::after{box-sizing:border-box}body{margin:0;font:14px/1.45 system-ui,sans-serif;background:#f3f5f7;color:#0f172a}
.admin-page{padding:16px}.admin-table{width:100%;border-collapse:collapse}.admin-table th,.admin-table td{padding:8px 12px;text-align:start;border-bottom:1px solid #e2e8f0}
.inventory-tile{border:1px solid #e2e8f0;border-radius:12px;padding:12px;background:#fff}`

const tile = (label, value, sub) => `<div class="inventory-tile rounded-xl border p-4"><p class="text-xs">${label}</p><p class="mt-1 text-xl">${value}</p>${sub == null ? '' : `<p class="mt-0.5 text-xs">${sub}</p>`}</div>`
const rowHtml = (v) => `<tr><td>${v.name_en}</td><td>${v.size}</td><td class="font-mono">${v.sku}</td><td><input type="number" value="${v.stock}"></td><td>${v.unit_cost_kwd == null ? '—' : 'KWD ' + v.unit_cost_kwd.toFixed(3)}</td><td>KWD ${v.price.toFixed(3)}</td><td>—</td></tr>`

// The page as the compiled screen draws it: the top tiles, the finance section (headline + grid) and the table. Figures are the compiled
// screen's own, which is the wrong basis; the add-on must correct the three that depend on it.
function page(rows, expenses) {
  const top = tile('Pieces on shelf', '20', '0 received in the ledger') + tile('Recorded sold', '0', '0 returned · 0 damaged')
    + tile('Goods cost on shelf', 'KWD 35.000', '2 item codes missing cost') + tile('Shelf retail value', 'KWD 152.000', 'Projected if current stock sells')
    + tile('Needs attention', '2', '0 out · 0 low')
  const expText = expenses == null ? '—' : 'KWD ' + Number(expenses).toFixed(3)
  const grid = tile('Goods cost on shelf', 'KWD 35.000', 'Current unit cost × stock') + tile('Projected shelf margin', EXP.old.margin, EXP.old.marginPct)
    + tile('Entered expenses', expText, 'Operational amounts saved below') + tile('Projected after expenses', EXP.old.after, 'Not realised accounting profit')
  const body = `<section class="admin-page"><h1>Inventory</h1>
    <div class="inv-top">${top}</div>
    <section class="inventory-finance"><div class="inventory-finance__head"><div><h2>Shelf projection and expenses</h2></div><strong id="head-strong"></strong></div>
      <div class="inventory-finance__grid">${grid}</div></section>
    <button id="rerender" type="button">Redraw as React does</button>
    <table class="admin-table"><thead><tr><th>Product</th><th>Size</th><th>Item code</th><th>Stock</th><th>Cost</th><th>Price</th><th>Margin</th></tr></thead>
      <tbody>${rows.map(rowHtml).join('')}</tbody></table></section>`
  return `<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sporta admin</title><style>${CSS}</style></head><body><div class="admin-shell">${body}</div><script>(function(){var s=document.getElementById('head-strong');s.appendChild(document.createTextNode('${EXP.old.head}'));s.appendChild(document.createTextNode(' projected after expenses'))})()</script></body></html>`
}

// ------------------------------------------------------------------------------------------------ the browser
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })

// One page load. `rows` is the stock list; `expenses` what the screen drew as saved (null = unreadable); `js` the block to run.
async function load({ rows = VARIANTS, expenses = 2.5, js = BLOCK } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' })
  const p = await ctx.newPage(); const errs = []; const calls = []
  p.on('pageerror', (e) => errs.push(e.message))
  await p.route(`${ORIGIN}/backends**`, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: page(rows, expenses) }))
  await p.route('**/sporta-inv-costs.js', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: js }))
  await p.route('**/images/products/**', (r) => r.fulfill({ status: 404, contentType: 'text/plain', body: '' }))
  await p.route('**/api/admin.php**', (r) => {
    const req = r.request(), name = new URL(req.url()).searchParams.get('r'), h = req.headers()
    calls.push({ r: name, method: req.method(), sporta: h['x-sporta-admin'] || '' })
    if (!h['x-sporta-admin']) return r.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"bad_request"}' })
    if (name === 'variants') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rows }) })
    if (name === 'products_all') return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    return r.fulfill({ status: 404, contentType: 'application/json', body: '{"error":"unknown_route"}' })
  })
  // the block only runs on /backends; the page is that URL, and the script is the block alone
  await p.goto(ORIGIN + '/backends', { waitUntil: 'load' })
  await p.addScriptTag({ url: '/sporta-inv-costs.js' }).catch(() => {})
  await p.waitForSelector('#spt-value', { timeout: 8000 }).catch(() => {})
  await p.waitForTimeout(400)
  return { ctx, p, errs, calls }
}
const read = (p) => p.evaluate(() => {
  const tiles = [...document.querySelectorAll('.inventory-tile')]
  const get = (label, i) => { const t = tiles.find((x) => x.children[0] && x.children[0].textContent.trim() === label && (i === undefined || tiles.filter((y) => y.children[0].textContent.trim() === label).indexOf(x) === i)); return t ? { value: t.children[1].textContent.trim(), sub: t.children[2] ? t.children[2].textContent.trim() : null } : null }
  const box = document.getElementById('spt-value')
  return {
    amount: box ? box.querySelector('.spt-value-amount').textContent : null,
    boxText: box ? [...box.querySelectorAll('p')].map((x) => x.textContent) : null,
    marginTile: get('Projected shelf margin'), afterTile: get('Projected after expenses'), costFinance: get('Goods cost on shelf', 1),
    costTop: get('Goods cost on shelf', 0), retailTop: get('Shelf retail value'),
    head: document.getElementById('head-strong').textContent
  }
})

const R = await load()
const got = await read(R.p)
const BOX_TEXT = [
  '7 pieces of 20 have a cost (35%).',
  '2 sizes with no cost (13 pieces) are not in this total or in any margin. Their retail value, KWD 96.000, is in "Shelf retail value" only.',
  'Margin on the costed pieces: KWD 21.000 (38% of their retail value, KWD 56.000).'
]

head('the notes box above the table: what is costed, and the margin on the costed pieces only')
is(got.amount === 'KWD 35.000', 'the "Stock value at cost" amount is KWD 35.000 (the three costed sizes)', String(got.amount))
is(got.boxText && got.boxText[0] === 'Stock value at cost' && got.boxText.slice(1).join('|') === BOX_TEXT.join('|'), 'the box states the coverage, the uncosted retail value and the margin on the costed pieces', JSON.stringify(got.boxText))

head('the compiled figures that depend on the margin are on the costed basis')
is(got.marginTile && got.marginTile.value === EXP.margin, `"Projected shelf margin" is ${EXP.margin} (was ${EXP.old.margin} on all pieces)`, JSON.stringify(got.marginTile))
is(got.marginTile && got.marginTile.sub === '38% of the retail value of the 7 costed pieces', '… and its sub-line says what it is a percentage of', JSON.stringify(got.marginTile))
is(got.afterTile && got.afterTile.value === EXP.after, `"Projected after expenses" is ${EXP.after} (21.000 less the saved expenses 2.500)`, JSON.stringify(got.afterTile))
is(got.head === 'KWD 18.500 projected after expenses', 'the headline above the grid says the same figure', got.head)
is(got.costFinance && got.costFinance.sub === 'Costed pieces only: 7 of 20', 'the finance "Goods cost on shelf" says it covers the costed pieces only', JSON.stringify(got.costFinance))
is(got.costTop && got.costTop.sub === '2 item codes missing cost' && got.retailTop && got.retailTop.value === 'KWD 152.000', 'the top "Goods cost on shelf" and "Shelf retail value" are left as the screen drew them', JSON.stringify([got.costTop, got.retailTop]))

head('React writes the old figures back: the block corrects them again')
// let the photo thumbnails finish (they add nodes when their files answer), then count node insertions and removals during the write:
// the write must be text only, so the only thing that can wake the block is the text observer (characterData)
await R.p.waitForTimeout(1500)
await R.p.evaluate(() => { window.__nodeChanges = 0; new MutationObserver((rs) => { window.__nodeChanges += rs.filter((x) => x.type === 'childList').length }).observe(document.body, { childList: true, subtree: true }) })
await R.p.evaluate(() => {
  // what a React re-render does: the text node's value is set again to the screen's own (wrong) figure
  const set = (label, value) => { const t = [...document.querySelectorAll('.inventory-tile')].find((x) => x.children[0].textContent.trim() === label); t.children[1].firstChild.nodeValue = value }
  set('Projected shelf margin', 'KWD 117.000'); set('Projected after expenses', 'KWD 114.500')
  document.getElementById('head-strong').firstChild.nodeValue = 'KWD 114.500'
})
await R.p.waitForTimeout(500)
is(await R.p.evaluate(() => window.__nodeChanges) === 0, 'the React write adds and removes no node: only the text of the figures changes')
const again = await read(R.p)
is(again.marginTile.value === EXP.margin && again.afterTile.value === EXP.after && again.head === 'KWD 18.500 projected after expenses', 'after React writes the old values back, the three figures are the costed basis again', JSON.stringify([again.marginTile, again.afterTile, again.head]))

head('saving new expenses: the screen redraws its own figure, the block corrects it from the saved expenses')
await R.p.evaluate(() => {
  const tiles = [...document.querySelectorAll('.inventory-tile')], find = (l) => tiles.find((x) => x.children[0].textContent.trim() === l)
  find('Entered expenses').children[1].firstChild.nodeValue = 'KWD 5.000'
  find('Projected after expenses').children[1].firstChild.nodeValue = 'KWD 112.000'
  document.getElementById('head-strong').firstChild.nodeValue = 'KWD 112.000'
})
await R.p.waitForTimeout(500)
const saved = await read(R.p)
is(saved.afterTile.value === 'KWD 16.000' && saved.head === 'KWD 16.000 projected after expenses', 'with 5.000 saved, after expenses is KWD 16.000 (21.000 less 5.000)', JSON.stringify([saved.afterTile, saved.head]))
is(saved.marginTile.value === EXP.margin, 'the margin itself does not move with the expenses', saved.marginTile.value)
is(R.errs.length === 0, 'no page error', R.errs.join(' | '))
await R.ctx.close()

head('the expenses cannot be read: the after-expenses figure is left as the screen drew it')
{
  const U = await load({ expenses: null })
  const u = await read(U.p)
  is(u.afterTile.value === EXP.old.after && u.head === EXP.old.head + ' projected after expenses', 'no expenses tile value: after expenses is not guessed; it stays as the screen drew it', JSON.stringify([u.afterTile, u.head]))
  is(u.marginTile.value === EXP.margin, 'the margin, which needs no expenses, is still corrected', u.marginTile.value)
  await U.ctx.close()
}

head('no costed size at all')
{
  const N = await load({ rows: NO_COST, expenses: 0 })
  const n = await read(N.p)
  is(n.amount === 'KWD 0.000' && n.boxText[1].indexOf('0 pieces of 20 have a cost (0%).') === 0, 'no cost: KWD 0.000, and the box says so', JSON.stringify([n.amount, n.boxText && n.boxText[1]]))
  is(n.marginTile.value === 'KWD 0.000' && n.marginTile.sub === 'No costed pieces to measure against', 'no cost: the margin is KWD 0.000 and its sub-line says there is nothing to measure against', JSON.stringify(n.marginTile))
  await N.ctx.close()
}

head('reads: GET only, with the admin header; nothing is written; no error')
{
  const calls = R.calls
  is(calls.length > 0 && calls.every((c) => c.method === 'GET' && c.sporta === '1'), 'every admin call is a GET with the admin header', JSON.stringify(calls.slice(0, 4)))
  is(calls.every((c) => c.r === 'variants' || c.r === 'products_all'), 'only the two stock reads are made', JSON.stringify([...new Set(calls.map((c) => c.r))]))
}

// ------------------------------------------------------------------------------------------------ mutants
head('mutants: with one rule cut, its check fails')
const sub = (text, from, to) => { if (!text.includes(from)) return null; return text.replace(from, to) }
// what React does after a redraw: the figures' text is written back to the screen's own (wrong) values, with no node added or removed
const WRITE_BACK = async (p) => {
  await p.waitForTimeout(1500)
  await p.evaluate(() => {
    const t = [...document.querySelectorAll('.inventory-tile')]
    const set = (label, value) => { const x = t.find((y) => y.children[0].textContent.trim() === label); x.children[1].firstChild.nodeValue = value }
    set('Projected shelf margin', 'KWD 117.000'); set('Projected after expenses', 'KWD 114.500')
    document.getElementById('head-strong').firstChild.nodeValue = 'KWD 114.500'
  })
  await p.waitForTimeout(500)
}
const MUT = [
  ['the margin counts the uncosted retail value (the screen\'s own defect)', 'b.uncostedRetailFils += retail\n', 'b.uncostedRetailFils += retail; b.marginFils += retail\n', (x) => x.marginTile.value === EXP.margin],
  ['React\'s writes are not seen (childList only)', 'childList: true, subtree: true, characterData: true', 'childList: true, subtree: true', (x) => x.marginTile.value === EXP.margin, {}, WRITE_BACK],
  ['the margin tile is not rewritten', 'setText(m.children[1].firstChild, money(b.marginFils))', 'void 0', (x) => x.marginTile.value === EXP.margin],
  ['the margin sub-line is not rewritten', "setText(m.children[2].firstChild", "void (m.children[2].firstChild", (x) => x.marginTile.sub === '38% of the retail value of the 7 costed pieces'],
  ['the after-expenses tile is not rewritten', 'setText(a.children[1].firstChild, money(afterFils))', 'void 0', (x) => x.afterTile.value === EXP.after],
  ['the headline is not rewritten', "setText(strongs[s].firstChild, money(afterFils)); break", 'break', (x) => x.head === 'KWD 18.500 projected after expenses'],
  ['expenses taken as 0 when unreadable (guessed)', 'expenses === null ? null : b.marginFils - Math.round(expenses * 1000)', 'b.marginFils - Math.round((expenses || 0) * 1000)', (x) => x.afterTile.value === EXP.old.after, { expenses: null }],
  ['the box does not say what is uncosted', 'if (uncostedPieces > 0) {', 'if (false) {', (x) => x.boxText && x.boxText[2].indexOf('are not in this total') > 0],
  ['the finance "Goods cost" sub is not rewritten', "clean(sub.textContent) === 'Current unit cost × stock'", "clean(sub.textContent) === 'never'", (x) => x.costFinance && x.costFinance.sub === 'Costed pieces only: 7 of 20']
]
for (const [label, from, to, check, opts = {}, prep = null] of MUT) {
  const cut = sub(BLOCK, from, to)
  if (cut === null || cut === BLOCK) { is(false, `mutant "${label}": the text to cut was found`); continue }
  const good = await load(opts)
  if (prep) await prep(good.p)
  const gv = await read(good.p)
  await good.ctx.close()
  is(check(gv), `mutant "${label}": the check passes on the real block`)
  const bad = await load({ ...opts, js: cut })
  if (prep) await prep(bad.p)
  const bv = await read(bad.p)
  await bad.ctx.close()
  is(!check(bv), `mutant "${label}": and goes red with it cut`, JSON.stringify([bv.marginTile, bv.afterTile, bv.head]))
}

await browser.close()
console.log(`\n${pass} passed, ${fail} failed`)
process.exitCode = fail ? 1 : 0
