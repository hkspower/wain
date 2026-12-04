// "Enable / disable products" (block ADMIN PRODUCT ON-OFF 1204 in public/sporta-admin-brands.js): a button in the Catalogue
// header opens one list of every product; Disable and Enable send product_active and nothing else.
//
//   npm run test:admin-product-onoff   (no database, no PHP: a fake admin API answers products_all and product_active by route
//                                       interception; the REAL add-on block runs in Chromium at 1280 px)
//
// Asserted: the button sits in the Catalogue header and is not drawn on another screen; the list shows each product's state;
// Disable and Enable each write once (product_active, the right flag) and the row changes; a product changed in another tab
// is not written (the list says so); a refused write leaves the row as it was; search narrows the list; Escape closes the
// dialog and gives the focus back; the only write route is product_active.
// MUTATION: the block with its "changed in another tab" re-read cut out must write for the stale row (the test can fail).
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const ADDON = readFileSync(join(ROOT, 'public/sporta-admin-brands.js'), 'utf8')
const BEGIN = ADDON.indexOf('/* ===== ADMIN PRODUCT ON-OFF 1204 - begin')
const END = ADDON.indexOf('/* ===== ADMIN PRODUCT ON-OFF 1204 - end')
const BLOCK = BEGIN >= 0 && END > BEGIN ? ADDON.slice(BEGIN, ADDON.indexOf('\n', END) + 1) : ''

let pass = 0, fail = 0
function is(ok, msg, detail = '') {
  if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) }
}
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 62 - t.length))}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const SEED = () => [
  { id: 1, slug: 'tee-a', name_en: 'Tee A', name_ar: 'تي شيرت أ', active: 1, listed: true, hidden_reasons: [] },
  { id: 2, slug: 'hoodie-b', name_en: 'Hoodie B', name_ar: 'هودي ب', active: 0, listed: false, hidden_reasons: [] },
  { id: 3, slug: 'cap-c', name_en: 'Cap C', name_ar: 'قبعة ج', active: 1, listed: false, hidden_reasons: ['no_photo'] }
]

const BACKENDS_HTML = `<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8"></head>
<body><div class="admin-shell"><main class="admin-content"><div class="admin-page">
  <div class="admin-page-header"><h1>Catalogue</h1><button type="button">New product</button></div>
</div></main></div></body></html>`
const OTHER_HTML = `<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8"></head>
<body><div class="admin-shell"><main class="admin-content"><div class="admin-page">
  <div class="admin-page-header"><h1>Orders</h1></div></div></main></div></body></html>`

async function open(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US' })
  const page = await ctx.newPage()
  const st = SEED()
  const writes = []
  await page.route('https://admin.test/api/admin.php**', async (route) => {
    const req = route.request()
    const r = new URL(req.url()).searchParams.get('r')
    const json = (status, obj) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(obj) })
    if (r === 'products_all' && req.method() === 'GET') return json(200, st.map((x) => ({ ...x })))
    if (r === 'product_active' && req.method() === 'POST') {
      const body = JSON.parse(req.postData() || '{}')
      writes.push({ r, body })
      if (opts.refuse) return json(500, { error: 'database_busy' })
      const row = st.find((x) => x.id === body.id)
      if (!row) return json(404, { error: 'product_not_found' })
      row.active = body.active ? 1 : 0
      return json(200, { id: row.id, slug: row.slug, active: row.active })
    }
    return json(404, { error: 'not_found' })
  })
  await page.route('https://admin.test/backends**', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: opts.other ? OTHER_HTML : BACKENDS_HTML }))
  await page.goto('https://admin.test/backends')
  await page.addScriptTag({ content: BLOCK })
  return { ctx, page, st, writes }
}
const openDialog = async (page) => {
  await page.click('[data-spt-onoff-open]')
  await page.waitForSelector('[data-spt-onoff="list"] [data-spt-onoff-id]', { timeout: 5000 })
}
const rowOf = (page, id) => page.locator(`[data-spt-onoff-id="${id}"]`)
const stateOf = (page, id) => rowOf(page, id).locator('.spt-onoff-state').textContent()
const btnOf = (page, id) => rowOf(page, id).locator('.spt-onoff-btn')

async function run(browser) {
  head('1. the button and the list')
  {
    const { ctx, page, writes } = await open(browser)
    await page.waitForSelector('[data-spt-onoff-open]', { timeout: 5000 })
    is((await page.locator('[data-spt-onoff-open]').count()) === 1, 'one "Enable / disable products" button in the Catalogue header')
    await openDialog(page)
    const states = await page.locator('[data-spt-onoff-id]').evaluateAll((els) => els.map((e) => e.querySelector('.spt-onoff-state').textContent))
    is(states.length === 3, 'the list shows all three products', String(states.length))
    is(states[0] === 'In the shop' && states[1] === 'Disabled' && /not in the shop yet|Enabled/.test(states[2]), 'each state reads right: shown, disabled, enabled but missing something', JSON.stringify(states))
    is(writes.length === 0, 'opening the list writes nothing')
    await ctx.close()
  }

  head('2. the other screen')
  {
    const { ctx, page } = await open(browser, { other: true })
    await sleep(900)
    is((await page.locator('[data-spt-onoff-open]').count()) === 0, 'no button on a screen other than the Catalogue')
    await ctx.close()
  }

  head('3. disable and enable, one write each')
  {
    const { ctx, page, writes, st } = await open(browser)
    await page.waitForSelector('[data-spt-onoff-open]', { timeout: 5000 })
    await openDialog(page)
    await btnOf(page, 1).click()
    await page.waitForFunction(() => document.querySelector('[data-spt-onoff-id="1"] .spt-onoff-state').textContent === 'Disabled', null, { timeout: 5000 })
    is(writes.length === 1 && writes[0].r === 'product_active' && writes[0].body.id === 1 && writes[0].body.active === false, 'Disable sends product_active {id 1, active false} once', JSON.stringify(writes))
    is(st[0].active === 0, 'the server row is off')
    await btnOf(page, 2).click()
    await page.waitForFunction(() => document.querySelector('[data-spt-onoff-id="2"] .spt-onoff-state').textContent !== 'Disabled', null, { timeout: 5000 })
    is(writes.length === 2 && writes[1].body.id === 2 && writes[1].body.active === true, 'Enable sends product_active {id 2, active true} once', JSON.stringify(writes))
    const msg = await page.locator('[data-spt-onoff="status"]').textContent()
    is(/Hoodie B is now Enabled/.test(msg), 'the status line says what changed', msg)
    is(writes.every((w) => w.r === 'product_active'), 'the only write route used is product_active', JSON.stringify(writes.map((w) => w.r)))
    await ctx.close()
  }

  head('4. a product changed in another tab is not written')
  {
    const { ctx, page, writes, st } = await open(browser)
    await page.waitForSelector('[data-spt-onoff-open]', { timeout: 5000 })
    await openDialog(page)
    st[0].active = 0                                       // another tab switched product 1 off
    await btnOf(page, 1).click()                            // this tab still shows it as on: Disable
    await page.waitForFunction(() => /changed in another tab/.test(document.querySelector('[data-spt-onoff="status"]').textContent), null, { timeout: 5000 })
    is(writes.length === 0, 'a stale row is not written (no product_active sent)', JSON.stringify(writes))
    is((await stateOf(page, 1)) === 'Disabled', 'the list now shows the product as the server has it')
    await ctx.close()
  }

  head('5. a refused write leaves the row as it was')
  {
    const { ctx, page, writes } = await open(browser, { refuse: true })
    await page.waitForSelector('[data-spt-onoff-open]', { timeout: 5000 })
    await openDialog(page)
    await btnOf(page, 1).click()
    await page.waitForFunction(() => /refused it/.test(document.querySelector('[data-spt-onoff="status"]').textContent), null, { timeout: 5000 })
    is(writes.length === 1, 'the refused write was sent once', String(writes.length))
    is((await stateOf(page, 1)) === 'In the shop', 'the row still reads as before')
    await ctx.close()
  }

  head('6. search and keyboard')
  {
    const { ctx, page } = await open(browser)
    await page.waitForSelector('[data-spt-onoff-open]', { timeout: 5000 })
    await page.click('[data-spt-onoff-open]')
    await page.waitForSelector('[data-spt-onoff-id]', { timeout: 5000 })
    await page.fill('[data-spt-onoff="root"] input[type="search"]', 'hood')
    is((await page.locator('[data-spt-onoff-id]').count()) === 1, 'search narrows the list to the match')
    await page.keyboard.press('Escape')
    await sleep(200)
    is((await page.locator('[data-spt-onoff="root"]').count()) === 0, 'Escape closes the dialog')
    const focused = await page.evaluate(() => document.activeElement && document.activeElement.hasAttribute('data-spt-onoff-open'))
    is(focused === true, 'the focus goes back to the button that opened it')
    await ctx.close()
  }
}

// MUTATION: with the "changed in another tab" check cut out, the same stale case must write (proves check 4 can fail).
async function mutation(browser) {
  head('7. MUTATION: the stale check cut out')
  const cut = BLOCK.replace('if (nowOn !== r.active) {', 'if (false) {')
  is(cut !== BLOCK, 'the stale check is present to cut out')
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US' })
  const page = await ctx.newPage()
  const st = SEED()
  const writes = []
  await page.route('https://admin.test/api/admin.php**', (route) => {
    const req = route.request()
    const r = new URL(req.url()).searchParams.get('r')
    const json = (status, obj) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(obj) })
    if (r === 'products_all') return json(200, st.map((x) => ({ ...x })))
    if (r === 'product_active') { const b = JSON.parse(req.postData() || '{}'); writes.push(b); return json(200, { id: b.id, active: b.active ? 1 : 0 }) }
    return json(404, {})
  })
  await page.route('https://admin.test/backends**', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: BACKENDS_HTML }))
  await page.goto('https://admin.test/backends')
  await page.addScriptTag({ content: cut })
  await page.waitForSelector('[data-spt-onoff-open]', { timeout: 5000 })
  await openDialog(page)
  st[0].active = 0
  await btnOf(page, 1).click()
  await sleep(800)
  is(writes.length === 1, 'MUTATION: without the check the stale row is written (so check 4 is what stops it)', JSON.stringify(writes))
  await ctx.close()
}

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
try {
  if (!BLOCK) is(false, 'the ON-OFF block was found in the add-on file')
  else { await run(browser); await mutation(browser) }
} catch (e) {
  is(false, 'the run completed', e.message)
} finally {
  await browser.close()
}
console.log(`\n${pass} ok, ${fail} FAIL`)
process.exitCode = fail ? 1 : 0
