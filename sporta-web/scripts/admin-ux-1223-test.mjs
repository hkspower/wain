// ADMIN UX 1223 (owner, 2026-12-23: "improve backend ux ui", "improve backends tables", "improve backend icons",
// "improve topbar ux ui", "improve promtion ux ui", "make quick order"): the React back office at /backends.
//
//   npm run test:admin-ux-1223
//
// A PRIVATE STACK: its own MariaDB, its own PHP server and its own build of this tree (scripts/lib/race-rig.mjs and a
// vite build into a scratch folder). Nothing here touches dist/ or the shared sandbox. Real browser, real API.
//
// What is asserted
//   shell      the top bar (find an order, New order, the way out), "/" to search, the count of what is waiting on the
//              Orders item, the screen in the address (a reload and Back keep it), no control without a name
//   phone      at 390px in Arabic: no sideways scroll on any changed screen, 44px targets, Arabic headings, none of the
//              English words those screens used to print over an Arabic menu
//   orders     the work-queue tabs and their counts, an unpaid card order is NOT "to pack", the amount column reads at
//              the END of its column, sorting, searching by phone, the next step from the row, the order sheet (items,
//              total, Tab kept inside, Escape), a state is told apart by its SHAPE and not by a colour
//   new order  the quick order: nothing is sent while something is missing, a number that ordered before offers its
//              address, the total is the SERVER's, a total that moved is refused and nothing is ordered, the order that
//              goes in is an ordinary order marked as taken by the shop, its stock is claimed, a double tap is one
//              order, the one-order-a-minute rule is said in words
//   inventory  one row for each product with a box for each size, a count saves, the old stray comment is gone
//   promotions the bar keeps its schedule and look when only its words change, featuring a product does not move its
//              sale window (it moved three hours on every save), a percentage fills in the sale price
//   discounts  the phone card is not squeezed into one word a line
//   overview   what is waiting, as rows that open Orders on that queue
//   tablet     at 768px a wide table scrolls inside its own frame and the page does not
//   MUTATIONS  seven rules are cut one at a time (three in the stylesheet, one in a built chunk, three in the source,
//              built once together); each must turn its own check red
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { startRig } from './lib/race-rig.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const VITE = join(ROOT, 'node_modules/vite/bin/vite.js')
const CHROME = process.env.CHROMIUM_PATH || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const EMAIL = 'race@sporta.test', PASSWORD = 'race-admin-pass-1'

let pass = 0, fail = 0
let sink = null // while set, results are collected (a mutant run), not printed
const is = (ok, msg, detail = '') => {
  if (sink) { sink.push({ ok: !!ok, msg }); return }
  if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + String(detail).slice(0, 300) : '')) }
}
const head = (t) => { if (!sink) console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 76 - t.length))}`) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function until(fn, ms = 8000, step = 60) {
  const t0 = Date.now()
  for (;;) {
    let v = false
    try { v = await fn() } catch { v = false }
    if (v) return v
    if (Date.now() - t0 > ms) return false
    await sleep(step)
  }
}

// ----------------------------------------------------------------------------------------------------------- builds
const SCRATCH = mkdtempSync(join(process.env.ADMIN_UX_SCRATCH || tmpdir(), 'admin-ux-1223-'))
function build(root, outDir) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('VITE_')))
  execFileSync(process.execPath, [VITE, 'build', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'error'], { cwd: root, env, stdio: 'pipe', maxBuffer: 64 << 20 })
}
// A copy of the source tree with edits applied (src/ and the top-level files are copied, the folders are linked).
function mutantRoot(label, edits) {
  const dir = join(SCRATCH, 'mut-' + label)
  mkdirSync(dir, { recursive: true })
  cpSync(join(ROOT, 'src'), join(dir, 'src'), { recursive: true })
  for (const ent of readdirSync(ROOT, { withFileTypes: true })) {
    const name = ent.name
    if (['src', 'dist', '.git'].includes(name) || name.startsWith('.env')) continue
    // A folder, or a LINK to one. In a git worktree node_modules is a link to the main checkout's; a link is not a
    // "directory" to readdir, so it went to cpSync, which refuses it ("Recursive option not enabled, cannot copy a
    // directory"), and every source mutant of this suite crashed there (seen 2026-12-23, 97 ok then the crash).
    if (ent.isDirectory() || (ent.isSymbolicLink() && statSync(join(ROOT, name)).isDirectory())) symlinkSync(join(ROOT, name), join(dir, name))
    else cpSync(join(ROOT, name), join(dir, name))
  }
  for (const { file, from, to } of edits) {
    const p = join(dir, file)
    const text = readFileSync(p, 'utf8')
    const n = text.split(from).length - 1
    if (n !== 1) throw new Error(`mutant ${label}: ${JSON.stringify(from.slice(0, 70))} found ${n} times in ${file}`)
    writeFileSync(p, text.replace(from, () => to))
  }
  return dir
}

console.log('building this tree into a scratch folder …')
const BUILD = join(SCRATCH, 'build')
build(ROOT, BUILD)

const rig = await startRig({ workers: 6 })
if (rig.skip) { console.log('SKIP: no private stack here (' + rig.skip + ')'); rmSync(SCRATCH, { recursive: true, force: true }); process.exit(0) }
rig.rewriteApiConfig({ order_cooldown_seconds: 0, hide_products_without_photo: false, hide_products_without_sku: false })
await rig.adminSignIn()
// Put a build where the PHP server serves it (the API folders are the rig's own).
function stage(from) {
  cpSync(from, rig.STAGE, { recursive: true, filter: (s) => !/\/(api|knet|pay)(\/|$)/.test(s.slice(from.length)) })
}
// The staged copy of one built file, by the start of its name.
const staged = (prefix, ext) => {
  const f = readdirSync(join(rig.STAGE, 'assets')).filter((x) => x.startsWith(prefix) && x.endsWith(ext))
  if (f.length !== 1) throw new Error(`${prefix}*${ext}: ${f.length} files`)
  return join(rig.STAGE, 'assets', f[0])
}
stage(BUILD)

// ------------------------------------------------------------------------------------------------------------ data
const q = (s) => (s === null ? 'null' : `'${String(s).replace(/'/g, "''")}'`)
const ORDERS = [
  // key, track, method, payment, fulfilment, amount, name, phone
  ['pack', 'SPUXTOPACK001', 'cod', 'pending', 'unfulfilled', 17, 'Dalal Test', '99001001'],
  ['card', 'SPUXCARDWAIT02', 'knet', 'pending', 'unfulfilled', 31, 'Card Not Paid', '99001002'],
  ['ship', 'SPUXTOSHIP0003', 'knet', 'paid', 'packed', 12.5, 'Packed Paid', '99001003'],
  ['out', 'SPUXONTHEWAY04', 'cod', 'pending', 'shipped', 9, 'On The Way', '55501004'],
  ['cash', 'SPUXCASHDUE005', 'cod', 'pending', 'delivered', 44, 'Cash Due', '99001005'],
  ['review', 'SPUXREVIEW0006', 'knet', 'review', 'unfulfilled', 20, 'Bank Unsure', '99001006'],
  ['done', 'SPUXDONEPAID07', 'cod', 'paid', 'delivered', 26, 'All Done', '99001007'],
  ['gone', 'SPUXCANCELLED8', 'knet', 'failed', 'cancelled', 8, 'Gave Up', '99001008'],
]
const T = Object.fromEntries(ORDERS.map((o) => [o[0], o[1]]))
let SIZED = null, PLAIN = null, SALE = null
async function seed() {
  if (!SIZED) {
    SIZED = await rig.one("select v.slug from product_variants v join products p on p.slug = v.slug group by v.slug having count(*) >= 2 order by v.slug limit 1")
    PLAIN = await rig.one('select p.slug from products p left join product_variants v on v.slug = p.slug where v.slug is null order by p.slug limit 1')
    SALE = await rig.one(`select p.slug from products p where p.slug not in (${q(SIZED)}, ${q(PLAIN)}) order by p.slug limit 1`)
  }
  const sizes = (await rig.sql(`select size from product_variants where slug = ${q(SIZED)} order by field(size,'S','M','L','XL','2XL','3XL','4XL','5XL','ONE')`)).split('\n').filter(Boolean)
  await rig.sql(`set foreign_key_checks = 0; delete from order_items; delete from orders; delete from fulfilment_outbox; set foreign_key_checks = 1;
    update products set active = 1, sale_price = null, sale_starts_at = null, sale_ends_at = null, featured = 0, featured_sort = 0;
    update products set price = 10.000, name_en = 'Sized Jacket', name_ar = 'جاكيت بمقاسات' where slug = ${q(SIZED)};
    update products set price = 4.000, name_en = 'Plain Cap', name_ar = 'قبعة سادة' where slug = ${q(PLAIN)};
    update products set price = 10.000, name_en = 'Dated Sale Top', name_ar = 'توب بتخفيض مؤرخ', sale_price = 8.000, sale_starts_at = '2027-03-01 09:00:00', sale_ends_at = '2027-03-08 20:59:00' where slug = ${q(SALE)};
    update product_variants set stock = 9;
    update product_variants set stock = 0 where slug = ${q(SIZED)} and size = ${q(sizes[1])};
    delete from discounts;
    delete from rate_limit;`)
  for (const [, track, method, pay, ful, amount, name, phone] of ORDERS) {
    await rig.sql(`insert into orders (track_id, amount, subtotal, discount_amount, delivery_fee, payment_status, payment_method, fulfilment_status,
        customer_name, customer_phone, customer_governorate, customer_area, customer_block, customer_street, customer_building, customer_lang, created_at, paid_at)
      values (${q(track)}, ${amount}, ${amount - 1}, 0, 1, ${q(pay)}, ${q(method)}, ${q(ful)}, ${q(name)}, ${q(phone)}, 'hawalli', 'Salmiya', '3', '15', '8', 'ar',
        now() - interval ${ORDERS.findIndex((o) => o[1] === track) + 1} hour, ${pay === 'paid' ? 'now()' : 'null'});
      insert into order_items (order_id, product_id, name_en, name_ar, qty, unit_price, size, fit)
        select last_insert_id(), id, name_en, name_ar, 1, ${amount - 1}, ${q(sizes[0])}, null from products where slug = ${q(SIZED)};`)
  }
  await rig.sql(`insert into discounts (kind, code, label, type, value, min_order, category, starts_at, ends_at, usage_limit, used_count, active) values
    ('code','UXTEST10','A discount with a long name to read on a phone','percent',10,200,null,null,null,0,3,1), ('code','UXOFF','Switched off','fixed',2,200,null,null,null,0,0,0)`)
  const bar = await rig.admin('settings_save', { method: 'POST', body: { name: 'promo_bar', value: {
    enabled: true, text_en: 'Old English line', text_ar: 'السطر العربي القديم', href: '/shop',
    starts_at: '2027-01-10 06:00', ends_at: '2027-01-20 20:59', tone: 'ink', show_dot: false, alignment: 'start',
  } } })
  if (bar.status !== 200) throw new Error('could not seed the bar: ' + bar.text.slice(0, 200))
  return sizes
}

// ---------------------------------------------------------------------------------------------------------- browser
const browser = await chromium.launch({ executablePath: CHROME })
async function open({ lang = 'en', w = 1280, tab } = {}) {
  const phone = w < 700
  const ctx = await browser.newContext({ viewport: { width: w, height: phone ? 844 : 860 }, isMobile: phone, hasTouch: phone, serviceWorkers: 'block', locale: 'en-GB', colorScheme: 'light' })
  const page = await ctx.newPage()
  page.setDefaultTimeout(20000)
  const seen = { errors: [], orders: [] }
  page.on('pageerror', (e) => seen.errors.push(e.message))
  page.on('dialog', (d) => d.accept())
  page.on('request', (r) => { if (r.url().includes('api.php?r=order') && r.method() === 'POST') seen.orders.push(r.postDataJSON()) })
  await page.route((u) => !['127.0.0.1', 'localhost'].includes(u.hostname), (r) => r.abort())
  await page.goto(`${rig.SITE}/backends?lang=${lang}${tab ? `&tab=${tab}` : ''}`, { waitUntil: 'load' })
  await page.fill('#admin-email', EMAIL)
  await page.fill('#admin-password', PASSWORD)
  await page.press('#admin-password', 'Enter')
  await page.locator('main h1').first().waitFor()
  const go = async (id) => {
    if (phone) await page.locator('button[aria-controls="admin-drawer"]').click()
    await page.locator(`#admin-drawer [data-tab="${id}"]`).click()
    await page.locator('main h1').first().waitFor()
    await page.waitForLoadState('networkidle').catch(() => {})
  }
  return { ctx, page, seen, go, phone }
}
const text = (page, sel) => page.locator(sel).first().innerText()
const tabCount = async (page, id) => Number(await page.locator(`.ax-tab[data-tab-id="${id}"] .ax-tab__n`).innerText())
const rowsOf = (page) => page.locator('main table.ax-table tbody tr')
const tracksOf = (page) => page.locator('main table.ax-table tbody tr .ax-row-open .ax-mono').allInnerTexts()

// ------------------------------------------------------------------------------------------------------------ groups
async function groupShell() {
  head('Shell: the top bar, the search, what is waiting, the screen in the address')
  await seed()
  const { ctx, page, seen, go } = await open()
  const top = page.locator('.ax-top')
  is(await top.isVisible(), 'a top bar sits above every screen on a desktop')
  is(await top.locator('input[type="search"]').isVisible() && await top.locator('[data-new-order]').isVisible() && await top.getByRole('button', { name: 'Sign out' }).isVisible(),
    'it holds the order search, New order and Sign out')
  const brand = await page.locator('#admin-drawer > div').first().boundingBox()
  is(brand && brand.height < 44, 'the name beside the S mark is on one line', JSON.stringify(brand))
  is(await until(async () => (await page.locator('#admin-drawer [data-tab="orders"] .ax-badge').innerText().catch(() => '')) === '3'),
    'the Orders item says how many are waiting (1 to pack + 2 with money to check = 3)', await page.locator('#admin-drawer [data-tab="orders"]').innerText())
  await page.locator('main h1').click()
  await page.keyboard.press('/')
  is(await page.evaluate(() => document.activeElement?.closest('.ax-top__search') != null), 'pressing "/" puts the cursor in the search box')
  await page.keyboard.type('Dalal')
  await page.keyboard.press('Enter')
  await page.locator('main table.ax-table').waitFor()
  is(new URL(page.url()).searchParams.get('tab') === 'orders', 'a search opens Orders, and the address names the screen (?tab=orders)', page.url())
  is(JSON.stringify(await tracksOf(page)) === JSON.stringify([T.pack]), 'on that customer\'s order only', (await tracksOf(page)).join())
  await go('stock')
  is(new URL(page.url()).searchParams.get('tab') === 'stock', 'opening Inventory puts it in the address')
  await page.reload({ waitUntil: 'load' })
  await page.locator('main h1').first().waitFor()
  is((await text(page, 'main h1')) === 'Inventory', 'a reload stays on the same screen (it used to go back to Overview)', await text(page, 'main h1'))
  await page.goBack()
  is(await until(async () => (await text(page, 'main h1')) === 'Orders'), 'the browser\'s Back button goes to the screen before')
  const unnamed = await page.evaluate(() => [...document.querySelectorAll('.admin-shell button, .admin-shell a')]
    .filter((e) => e.getBoundingClientRect().width > 0)
    .filter((e) => !(e.innerText.trim() || e.getAttribute('aria-label') || e.title)).length)
  is(unnamed === 0, 'no button or link is without a name', String(unnamed))
  is(seen.errors.length === 0, 'no page error', seen.errors.join(' | '))
  await ctx.close()
}

// The measures of one screen on a phone.
const measure = (page) => page.evaluate(() => {
  const root = document.querySelector('.admin-shell')
  const vis = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' }
  const small = [...root.querySelectorAll('main button, main a, main select, main input:not([type=checkbox]):not([type=radio]):not([type=file])')].filter(vis)
    .filter((e) => e.getBoundingClientRect().height < 43.5).map((e) => `${e.tagName} "${(e.innerText || e.getAttribute('aria-label') || '').trim().slice(0, 20)}" ${Math.round(e.getBoundingClientRect().height)}`)
  return {
    side: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    small: [...new Set(small)],
    h1: document.querySelector('main h1')?.innerText ?? '',
    words: document.querySelector('main').innerText,
  }
})
const PHONE_SCREENS = ['overview', 'orders', 'stock', 'promos', 'discounts']
// The English words these screens printed over an Arabic menu before.
const ENGLISH = ['Overview', 'Orders', 'Refresh', 'Export CSV', 'Inventory', 'Promotions', 'Discounts', 'Loading', 'Pieces in stock', 'Retail value', 'On sale', 'Featured', 'New discount', 'Switch off', 'Awaiting shipment', 'Track ID']
async function groupPhone(only) {
  head('Phone, Arabic, 390px: nothing runs off the side, every target fits a thumb, one language')
  if (!only) await seed()
  const { ctx, page, seen, go } = await open({ lang: 'ar', w: 390 })
  if (!only) {
    const header = page.locator('header.m-header')
    is(await header.locator('[data-new-order]').isVisible() && await header.getByRole('button', { name: /ابحث عن طلب/ }).isVisible(), 'the phone header has the search and New order')
    is((await header.locator('button').evaluateAll((bs) => bs.filter((b) => b.getBoundingClientRect().width > 0).map((b) => Math.round(b.getBoundingClientRect().height)))).every((h) => h >= 44), 'its buttons are 44px or more')
  }
  for (const id of PHONE_SCREENS.filter((s) => !only || only.includes(s))) {
    await go(id)
    await sleep(300)
    const m = await measure(page)
    is(m.side <= 0, `${id}: no sideways scroll`, `${m.side}px`)
    if (only) continue
    is(m.small.length === 0, `${id}: every button, link and field is 44px tall or more`, m.small.join('; '))
    is(/[\u0600-\u06FF]/.test(m.h1) && !/[A-Za-z]/.test(m.h1), `${id}: the heading is Arabic`, m.h1)
    const left = ENGLISH.filter((w) => m.words.includes(w))
    is(left.length === 0, `${id}: none of the English words it used to print`, left.join(', '))
  }
  if (!only) {
    await go('discounts')
    // The card with the LONG name: its buttons stand under the name, not beside it, so the name has the card's width.
    const card = await page.locator('.m-row[data-discount]').filter({ hasText: 'long name' }).first().evaluate((el) => {
      const t = el.querySelector('.m-row__title')
      const title = t.getBoundingClientRect()
      const lh = parseFloat(getComputedStyle(t).lineHeight) || 22
      const buttons = [...el.querySelectorAll('button, a[href]')].map((b) => b.getBoundingClientRect()).filter((b) => b.width > 0)
      return { card: Math.round(el.getBoundingClientRect().width), title: Math.round(title.width), lines: Math.round(title.height / lh), buttons: buttons.length, beside: buttons.filter((b) => b.top < title.bottom - 1 && b.bottom > title.top + 1).length }
    })
    is(card.buttons >= 2 && card.beside === 0 && card.lines <= 2 && card.title >= card.card * 0.6, 'a discount card gives its name room (it was one word a line beside three buttons)', JSON.stringify(card))
    is(seen.errors.length === 0, 'no page error', seen.errors.join(' | '))
  }
  await ctx.close()
}

async function groupOrders(only) {
  head('Orders: the work queues, a table that reads down its columns, the next step from the row')
  await seed()
  const { ctx, page, seen, go } = await open()
  await go('orders')
  await rowsOf(page).first().waitFor()
  const on = (k) => !only || only.includes(k)
  if (on('counts')) {
    const want = { all: 8, pack: 1, ship: 1, out: 1, money: 2, done: 2, closed: 1 }
    const got = {}
    for (const k of Object.keys(want)) got[k] = await tabCount(page, k)
    is(JSON.stringify(got) === JSON.stringify(want), 'every tab says how many orders are under it', JSON.stringify(got))
  }
  if (on('pack')) {
    await page.locator('.ax-tab[data-tab-id="pack"]').click()
    const list = await tracksOf(page)
    is(list.includes(T.pack) && !list.includes(T.card), '"To pack" holds the cash order and NOT the card order the bank has not confirmed', list.join())
    await page.locator('.ax-tab[data-tab-id="all"]').click()
  }
  if (on('align')) {
    // Read from where the DIGITS are drawn (a range over the text), in every row: the amounts are of different widths
    // ("KWD 8.000", "KWD 12.500", "KWD 44.000"), so in a column aligned at its end they share a right edge and their
    // left edges differ; aligned at the start it is the other way round.
    const cell = await page.evaluate(() => {
      const edges = [...document.querySelectorAll('main table.ax-table tbody tr td.ax-num')].map((td) => {
        const r = document.createRange()
        r.selectNodeContents(td.querySelector('.ax-money') ?? td)
        const b = r.getBoundingClientRect()
        return [b.left, b.right]
      }).filter((e) => e[1] > e[0])
      const spread = (i) => Math.round((Math.max(...edges.map((e) => e[i])) - Math.min(...edges.map((e) => e[i]))) * 10) / 10
      const td = document.querySelector('main table.ax-table tbody tr td.ax-num')
      return { rows: edges.length, align: getComputedStyle(td).textAlign, rightSpread: spread(1), leftSpread: spread(0) }
    })
    is(cell.rows >= 6 && ['end', 'right'].includes(cell.align) && cell.rightSpread <= 1 && cell.leftSpread > 4, 'an amount sits at the END of its column (it sat at the start)', JSON.stringify(cell))
  }
  if (!only) {
    await page.getByRole('button', { name: 'Amount' }).click()
    is((await tracksOf(page))[0] === T.cash, 'a click on Amount puts the largest first', (await tracksOf(page))[0])
    await page.getByRole('button', { name: 'Amount' }).click()
    is((await tracksOf(page))[0] === T.gone, 'a second click the smallest', (await tracksOf(page))[0])
    await page.getByRole('button', { name: 'Placed' }).click()
    await page.locator('main .ax-toolbar input[type="search"]').fill('5550 1004')
    is(await until(async () => JSON.stringify(await tracksOf(page)) === JSON.stringify([T.out])), 'the search finds an order by its phone, typed with a space', (await tracksOf(page)).join())
    await page.locator('main .ax-toolbar input[type="search"]').fill('')
    await page.locator('main .ax-toolbar select').selectOption('paid')
    is(await until(async () => (await tracksOf(page)).sort().join() === [T.ship, T.done].sort().join()), 'the payment filter narrows the list', (await tracksOf(page)).join())
    await page.locator('main .ax-toolbar select').selectOption('all')
    // a state is read from its shape
    const shapes = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('main table.ax-table tbody tr')].map((tr) => {
      const mark = tr.querySelectorAll('td')[2].querySelector('.ax-st')
      return [mark.innerText.trim(), mark.querySelector('svg')?.innerHTML ?? '']
    })))
    // Paid, awaiting, to check, failed and cash are five shapes. The cash states ("Cash on delivery", "Record the cash")
    // share the cash shape on purpose and are told apart by their words; no OTHER two states may share one.
    const byShape = new Map()
    for (const [label, shape] of Object.entries(shapes)) byShape.set(shape, [...(byShape.get(shape) ?? []), label])
    const shared = [...byShape.values()].filter((l) => l.length > 1)
    is(Object.keys(shapes).length >= 5 && byShape.size >= 5 && !byShape.has('') && shared.every((l) => l.every((x) => /cash/i.test(x))),
      'each payment state has a shape of its own (it is not told apart by colour)', [...byShape.values()].map((l) => l.join(' = ')).join(' | '))
    // the next step, from the row
    const row = rowsOf(page).filter({ hasText: T.pack })
    await row.getByRole('button', { name: 'Mark packed' }).click()
    is(await until(async () => (await rig.one(`select fulfilment_status from orders where track_id = ${q(T.pack)}`)) === 'packed'), '"Mark packed" on the row packs the order')
    is(await until(async () => (await tabCount(page, 'pack')) === 0 && (await tabCount(page, 'ship')) === 2), 'and the counts follow (To pack 0, To ship 2)')
    // the order sheet
    const opener = rowsOf(page).filter({ hasText: T.done }).locator('.ax-row-open')
    await opener.click()
    const sheet = page.locator('[role="dialog"].ax-sheet')
    await sheet.waitFor()
    // An amount is written with a space that does not break ("KWD\u00a026.000"), so the words are compared with every run of
    // white space read as one plain space.
    const words = async () => (await sheet.innerText()).replace(/\s+/g, ' ')
    is(await until(async () => (await words()).includes('Sized Jacket') && (await words()).includes('Total KWD 26.000')), 'the order sheet shows the items and the total', (await words()).slice(0, 260))
    let inside = true
    for (let i = 0; i < 40 && inside; i++) { await page.keyboard.press('Tab'); inside = await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]')) }
    is(inside, 'Tab stays inside the open sheet')
    await page.keyboard.press('Escape')
    is(await until(async () => (await sheet.count()) === 0), 'Escape closes it')
    is(await page.evaluate(() => document.activeElement?.classList.contains('ax-row-open')), 'and the cursor goes back to the row it came from')
    is(seen.errors.length === 0, 'no page error', seen.errors.join(' | '))
  }
  await ctx.close()
}

// A TABLET (768px): the tables are shown, and they are wider than the space beside the menu. Each scrolls inside its own
// frame; the PAGE must not grow a sideways scrollbar. What made it grow one (216px on Orders, 95 on Promotions, 68 on
// Discounts, measured 2026-12-23) was a column heading that exists only for a screen reader: `.sr-only` is position:
// absolute, a scrolling frame is not a containing block for it unless the frame is positioned, so the heading was laid
// out past the edge of the PAGE. admin.css gives the frame `position: relative`; the mutant below takes it away.
async function groupTablet(only) {
  head('Tablet, 768px: a wide table scrolls inside its frame, the page does not')
  await seed()
  const { ctx, page, seen, go } = await open({ w: 768 })
  for (const id of ['orders', 'promos', 'discounts', 'stock', 'catalog'].filter((s) => !only || only.includes(s))) {
    await go(id)
    await sleep(300)
    const m = await page.evaluate(() => ({
      side: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      table: [...document.querySelectorAll('main table')].some((t) => t.getBoundingClientRect().width > 0),
    }))
    is(m.table && m.side <= 0, `tablet ${id}: its table is shown and the page has no sideways scroll`, JSON.stringify(m))
  }
  if (!only) is(seen.errors.length === 0, 'no page error', seen.errors.join(' | '))
  await ctx.close()
}

// The quick order. `only`: 'moved' stops after the "a total that moved is refused" step, 'message' after the message for
// the customer (each for its mutant).
async function groupNewOrder(only) {
  head('New order: an order for a customer who writes or calls')
  const sizes = await seed()
  const { ctx, page, seen } = await open()
  const dlg = page.locator('[data-new-order-form]')
  // The button is aria-disabled while the form is not ready (it is still pressable: pressing it says what is missing), and the
  // browser driver refuses to press such a button unless it is told to.
  const place = async () => { const b = dlg.locator('button[type="submit"]'); await b.scrollIntoViewIfNeeded(); await b.click({ force: true }) }
  const orderCount = () => rig.num('select count(*) from orders')
  const fill = async (phone) => {
    await page.fill('[data-f="phone"]', phone)
    await page.fill('[data-f="name"]', 'Quick Order')
    await page.fill('[data-f="area"]', 'Salmiya')
    await page.fill('[data-f="block"]', '4'); await page.fill('[data-f="street"]', '12'); await page.fill('[data-f="building"]', '7')
  }
  const total = async () => Number((await page.locator('[data-new-order-total] .ax-sum__total .ax-money').innerText()).replace(/[^\d.]/g, ''))
  await page.locator('.ax-top [data-new-order]').click()
  await dlg.waitFor()
  await page.locator('[data-new-order-products] li').first().waitFor()
  const before = await orderCount()
  const item = page.locator(`[data-new-order-products] li[data-slug="${SIZED}"]`)
  // A product is FOUND by its name, the way a person taking an order does it (the list is long).
  const find = async (words) => { await dlg.locator('input[type="search"]').first().fill(words); await sleep(120) }
  const all = await page.locator('[data-new-order-products] li').count()
  await find('Sized Jacket')
  if (!only) {
    is(all > 1 && (await page.locator('[data-new-order-products] li').count()) === 1 && (await item.count()) === 1, 'typing a product\'s name leaves that product alone in the list', `${all} before, ${await page.locator('[data-new-order-products] li').count()} after`)
    is(await item.locator(`.ax-size[data-size="${sizes[1]}"]`).isDisabled(), 'a size that is sold out cannot be added')
    await place()
    is(await until(async () => (await page.locator('[data-new-order-error]').count()) === 1) && seen.orders.length === 0 && (await orderCount()) === before, 'with nothing in it, nothing is sent and the dialog says what is missing')
  }
  await item.locator(`.ax-size[data-size="${sizes[0]}"]`).click()
  await item.locator(`.ax-size[data-size="${sizes[0]}"]`).click()
  await find('Plain Cap')
  await page.locator(`[data-new-order-products] li[data-slug="${PLAIN}"] .ax-size`).click()
  if (!only) {
    await page.fill('[data-f="phone"]', '99001001')
    is(await until(async () => (await page.locator('[data-new-order-past]').innerText().catch(() => '')).includes('Dalal Test')), 'a number that ordered before offers its details')
    await page.locator('[data-new-order-past] button').click()
    is((await page.inputValue('[data-f="name"]')) === 'Dalal Test' && (await page.inputValue('[data-f="area"]')) === 'Salmiya' && (await page.inputValue('[data-f="governorate"]')) === 'hawalli' && (await page.inputValue('[data-f="street"]')) === '15',
      'and one tap fills the name and the address')
    // a different number for the order itself, so the one-a-minute rule is not what is being tested yet
    await fill('99002001')
  } else await fill('99002009')
  is(await until(async () => (await page.inputValue('[data-f="governorate"]')) === 'hawalli'), 'the area names the governorate')
  const items = [{ slug: SIZED, qty: 2, size: sizes[0] }, { slug: PLAIN, qty: 1 }]
  const quote = async () => (await fetch(`${rig.SITE}/api/api.php?r=discount`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items, code: '', governorate: 'hawalli' }) })).json()
  const first = await quote()
  is(await until(async () => (await total()) === first.total), 'the total on screen is the shop\'s own figure for these lines and this governorate', `${await total().catch(() => '?')} vs ${first.total}`)

  // THE PRICE MOVES between the total being shown and the order being placed.
  await rig.sql(`update products set price = 11.000 where slug = ${q(SIZED)}`)
  await place()
  const refused = await until(async () => (await page.locator('[data-new-order-error]').count()) === 1, 6000)
  is(refused && (await orderCount()) === before, 'a total that moved is refused: nothing is ordered at a price nobody saw', `orders ${await orderCount()} (was ${before}), done shown ${await page.locator('[data-new-order-done]').count()}`)
  if (only === 'moved') { await ctx.close(); return }
  const second = await quote()
  is(await until(async () => (await total()) === second.total) && second.total !== first.total, 'and the dialog shows the new total')
  await place()
  await page.locator('[data-new-order-done]').waitFor()
  const o = (await rig.sql("select track_id, amount, payment_method, utm_source, utm_medium, customer_lang, customer_phone, stock_claimed from orders order by id desc limit 1")).split('\t')
  is(Number(o[1]) === second.total && o[2] === 'cod' && o[3] === 'whatsapp' && o[4] === 'staff' && o[5] === 'ar' && o[6].endsWith('99002001'),
    'the order is in: the shop\'s total, cash on delivery, marked as taken by the shop', o.join(' | '))
  is((await rig.num(`select stock from product_variants where slug = ${q(SIZED)} and size = ${q(sizes[0])}`)) === 7, 'its two pieces are taken off the shelf (9 → 7)')
  is((await rig.num(`select count(*) from order_items i join orders o on o.id = i.order_id where o.track_id = ${q(o[0])}`)) === 2, 'with its two lines')
  const msg = await page.locator('[data-new-order-message]').innerText()
  is(msg.includes(o[0]) && msg.includes(second.total.toFixed(3)), 'the message for the customer carries the order number and the total', msg.replace(/\n/g, ' / '))
  // the tracker reads the order from the address (ORDER PAGES 1223): the customer taps the link and sees the order, not an empty box
  is(msg.split('\n').some((l) => l.endsWith(`https://www.sporta.com.kw/track?id=${o[0]}`)), 'and its tracking link opens that very order', msg.split('\n').at(-1))
  if (only) { await ctx.close(); return }
  is(seen.orders.at(-1).expected_total_fils === second.total_fils && seen.orders.at(-1).attribution?.utm_medium === 'staff', 'the request named the total the person saw')

  // A DOUBLE TAP is one order.
  await page.getByRole('button', { name: 'Take another order' }).click()
  await page.locator('[data-new-order-products] li').first().waitFor()
  await find('Plain Cap')
  await page.locator(`[data-new-order-products] li[data-slug="${PLAIN}"] .ax-size`).click()
  await fill('99002002')
  await until(async () => (await page.locator('[data-new-order-total]').count()) === 1)
  const n0 = await orderCount()
  await dlg.locator('button[type="submit"]').dblclick()
  await page.locator('[data-new-order-done]').waitFor()
  await sleep(500)
  is((await orderCount()) === n0 + 1, 'a double tap on Place order makes one order', `${(await orderCount()) - n0} orders`)

  // ONE ORDER A MINUTE: said in words, nothing lost. The rule is switched on and the number that ordered a moment ago
  // orders again (the shop counts a phone's last order from the orders themselves; a DEVICE's last order is counted only
  // from an order placed while the rule was on, and the two before this were placed with it off).
  rig.rewriteApiConfig({ order_cooldown_seconds: 60, hide_products_without_photo: false, hide_products_without_sku: false })
  await page.getByRole('button', { name: 'Take another order' }).click()
  await page.locator('[data-new-order-products] li').first().waitFor()
  await find('Plain Cap')
  await page.locator(`[data-new-order-products] li[data-slug="${PLAIN}"] .ax-size`).click()
  await fill('99002002')
  await until(async () => (await page.locator('[data-new-order-total]').count()) === 1)
  const n1 = await orderCount()
  await place()
  const waited = await until(async () => /one order a minute/.test(await page.locator('[data-new-order-error]').innerText().catch(() => '')), 6000)
  const said = { waited: !!waited, orders: (await orderCount()) - n1, button: await dlg.locator('button[type="submit"]').innerText().catch(() => '?'), name: await page.inputValue('[data-f="name"]').catch(() => '?'), error: (await page.locator('[data-new-order-error]').innerText().catch(() => '')).slice(0, 120) }
  is(said.waited && said.orders === 0 && /Wait \d+ s/.test(said.button) && said.name === 'Quick Order',
    'the one-order-a-minute rule is said in words, the button counts down, and what was typed stays', JSON.stringify(said))
  rig.rewriteApiConfig({ order_cooldown_seconds: 0, hide_products_without_photo: false, hide_products_without_sku: false })
  is(seen.errors.length === 0, 'no page error', seen.errors.join(' | '))
  await ctx.close()
}

async function groupInventory() {
  head('Inventory: one row for each product, a box for each size')
  const sizes = await seed()
  const { ctx, page, seen, go } = await open()
  await go('stock')
  await rowsOf(page).first().waitFor()
  const products = await rig.num('select count(distinct slug) from product_variants')
  const variants = await rig.num('select count(*) from product_variants')
  is((await rowsOf(page).count()) === products && (await page.locator('main table .ax-stockcell__input').count()) === variants, `a row for each product (${products}) and a box for each size (${variants})`, `${await rowsOf(page).count()} rows, ${await page.locator('main table .ax-stockcell__input').count()} boxes`)
  const words = await page.locator('main').innerText()
  is(!/break-words|\/\/ /.test(words), 'no stray programmer\'s note is printed in the tiles (the live screen prints one)')
  is(words.includes((await rig.num('select sum(stock) from product_variants')).toLocaleString('en-US')), 'the "Pieces in stock" tile is the sum of the boxes')
  const box = page.locator(`main table tr[data-slug="${SIZED}"] .ax-stockcell__input`).first()
  await box.fill('14')
  await box.blur()
  is(await until(async () => (await rig.num(`select stock from product_variants where slug = ${q(SIZED)} and size = ${q(sizes[0])}`)) === 14), 'typing a count and leaving the box saves it')
  await page.locator('.ax-tab[data-tab-id="out"]').click()
  const out = await page.locator('main table tbody tr').evaluateAll((rs) => rs.map((r) => r.dataset.slug))
  is(out.length === 1 && out[0] === SIZED, '"Sold-out sizes" shows the one product with a size at zero', out.join())
  is(seen.errors.length === 0, 'no page error', seen.errors.join(' | '))
  await ctx.close()
}

// `only`: 'window' re-runs just the "featuring does not move the sale window" step (for its mutant).
async function groupPromotions(only) {
  head('Promotions: the bar, sale prices, the featured row')
  await seed()
  const { ctx, page, seen, go } = await open()
  await go('promos')
  const bar = page.locator('[data-topbar]')
  await bar.waitFor()
  const stored = async () => JSON.parse(await rig.one("select value from settings where name = 'promo_bar'"))
  if (!only) {
    is((await bar.locator('[data-f="tone"]').inputValue()) === 'ink' && (await bar.locator('[data-f="from"]').inputValue()) === '2027-01-10T09:00' && !(await bar.locator('[data-f="dot"]').isChecked()),
      'the bar\'s editor shows its saved look and its schedule, in Kuwait time (06:00 UTC is 09:00)', `${await bar.locator('[data-f="tone"]').inputValue()} ${await bar.locator('[data-f="from"]').inputValue()}`)
    await bar.locator('[data-f="en"]').fill('New English line')
    await bar.getByRole('button', { name: 'Save the bar' }).click()
    is(await until(async () => (await stored()).text_en === 'New English line'), 'saving new words saves them')
    const s = await stored()
    is(s.starts_at === '2027-01-10 06:00:00' && s.ends_at === '2027-01-20 20:59:00' && s.tone === 'ink' && s.show_dot === false && s.alignment === 'start',
      'and the schedule, the colour, the dot and the alignment are as they were (a save used to wipe them)', JSON.stringify(s))
  }
  // Featuring a product that has a dated sale must not move its sale.
  await page.locator('main section input[type="search"]').fill('Dated Sale')
  const hit = page.locator('[data-picker] li').filter({ hasText: 'Dated Sale Top' })
  await hit.getByRole('button', { name: 'Feature' }).click()
  await until(async () => (await rig.num(`select featured from products where slug = ${q(SALE)}`)) === 1)
  const win = (await rig.sql(`select sale_starts_at, sale_ends_at, featured from products where slug = ${q(SALE)}`)).split('\t')
  is(win[2] === '1' && win[0] === '2027-03-01 09:00:00' && win[1] === '2027-03-08 20:59:00', 'featuring a product leaves its sale window where it was (it moved three hours on every save)', win.join(' | '))
  if (only) { await ctx.close(); return }
  is(await until(async () => (await page.locator('[data-featured] li').count()) === 1), 'it joins the featured row', `${await page.locator('[data-featured] li').count()} rows`)
  await page.locator('main section input[type="search"]').fill('Plain Cap')
  await page.locator('[data-picker] li').filter({ hasText: 'Plain Cap' }).getByRole('button', { name: 'Put on sale' }).click()
  const ed = page.locator('[data-sale-editor]')
  await ed.waitFor()
  await ed.locator('[data-f="pct"]').fill('25')
  is((await ed.locator('[data-f="sale"]').inputValue()) === '3.000', 'a percentage fills in the sale price (25% off KWD 4.000 is 3.000)', await ed.locator('[data-f="sale"]').inputValue())
  await ed.getByRole('button', { name: 'Save' }).click()
  is(await until(async () => (await rig.one(`select sale_price from products where slug = ${q(PLAIN)}`)) === '3.000'), 'saving it puts the product on sale')
  const row = page.locator(`main table tr[data-slug="${PLAIN}"]`)
  is(await until(async () => (await row.innerText().catch(() => '')).includes('−25%')), 'the sale table shows what is off (−25%)')
  await row.getByRole('button', { name: 'End sale' }).click()
  is(await until(async () => (await rig.one(`select coalesce(sale_price, 'none') from products where slug = ${q(PLAIN)}`)) === 'none'), '"End sale" ends it')
  is(seen.errors.length === 0, 'no page error', seen.errors.join(' | '))
  await ctx.close()
}

async function groupOverview() {
  head('Overview: what is waiting, then the figures')
  await seed()
  const { ctx, page, seen } = await open()
  const todo = page.locator('[data-todo]')
  await todo.locator('[data-queue]').first().waitFor()
  const got = await todo.locator('[data-queue]').evaluateAll((bs) => Object.fromEntries(bs.map((b) => [b.dataset.queue, Number(b.querySelector('.ax-todo__n').innerText)])))
  is(JSON.stringify(got) === JSON.stringify({ pack: 1, ship: 1, out: 1, money: 2 }), 'the Overview lists what is waiting, in the order the work is done', JSON.stringify(got))
  await todo.locator('[data-queue="pack"]').click()
  await page.locator('main table.ax-table').waitFor()
  is((await page.locator('.ax-tab[data-tab-id="pack"]').getAttribute('aria-pressed')) === 'true' && JSON.stringify(await tracksOf(page)) === JSON.stringify([T.pack]), 'a row opens Orders on that queue')
  is(seen.errors.length === 0, 'no page error', seen.errors.join(' | '))
  await ctx.close()
}

// --------------------------------------------------------------------------------------------------------- mutations
// A rule is cut, its group is run again with the results collected, and the named check must have turned red.
async function mutant(name, check, apply, run) {
  const undo = await apply()
  sink = []
  try { await run() } catch (e) { sink.push({ ok: false, msg: 'crashed: ' + String(e.message).slice(0, 120) }) }
  const res = sink
  sink = null
  await undo()
  const hit = res.find((r) => r.msg.includes(check))
  is(hit && hit.ok === false, `MUTANT ${name}: "${check}" turns red`, hit ? `check was ${hit.ok ? 'green' : 'red'}` : `check not found among ${res.length}`)
}
const editStaged = (prefix, ext, from, to) => async () => {
  const f = staged(prefix, ext)
  const was = readFileSync(f, 'utf8')
  if (!was.includes(from)) throw new Error(`mutant: ${JSON.stringify(from)} not in ${f}`)
  writeFileSync(f, was.split(from).join(to))
  return async () => writeFileSync(f, was)
}

// ---------------------------------------------------------------------------------------------------------------- run
let crashed = null
try {
  await groupShell()
  await groupPhone()
  await groupTablet()
  await groupOrders()
  await groupNewOrder()
  await groupInventory()
  await groupPromotions()
  await groupOverview()

  head('Mutations: each rule cut in turn')
  await mutant('the amount column loses its alignment rule', 'an amount sits at the END of its column',
    editStaged('AdminApp-', '.css', '.ax-num{text-align:end', '.ax-num{text-align:start'), () => groupOrders(['align']))
  await mutant('the screen\'s grid may grow as wide as its widest child', 'orders: no sideways scroll',
    editStaged('AdminApp-', '.css', '.ax-stack{grid-template-columns:minmax(0,1fr)', '.ax-stack{grid-template-columns:none'), () => groupPhone(['orders']))
  await mutant('a table\'s frame no longer contains what is positioned inside it', 'tablet orders: its table is shown and the page has no sideways scroll',
    editStaged('AdminApp-', '.css', 'contain:inline-size;position:relative;', 'contain:inline-size;'), () => groupTablet(['orders']))
  await mutant('the quick order stops naming the total the person saw', 'a total that moved is refused',
    editStaged('NewOrder-', '.js', 'expected_total_fils', 'x_expected_total_fils'), () => groupNewOrder('moved'))
  await mutant('the message links to an empty tracker', 'its tracking link opens that very order',
    editStaged('NewOrder-', '.js', 'www.sporta.com.kw/track?id=', 'www.sporta.com.kw/track?x='), () => groupNewOrder('message'))
  console.log('building the tree again with three rules cut in the source …')
  const MUT = join(SCRATCH, 'build-mut')
  build(mutantRoot('src', [
    { file: 'src/admin/orderState.jsx', from: "o.fulfilment_status !== 'cancelled' && (o.payment_status === 'paid' || cashDue(o))", to: "o.fulfilment_status !== 'cancelled'" },
    { file: 'src/admin/Promotions.jsx', from: 'sale_starts_at: keepUtc(p.sale_starts_at),', to: 'sale_starts_at: toInput(p.sale_starts_at),' },
    { file: 'src/admin/Overview.jsx', from: "onClick={() => onGoto?.('orders', x.id)}", to: "onClick={() => onGoto?.('orders')}" },
  ]), MUT)
  const useMut = async () => { stage(MUT); return async () => { rmSync(join(rig.STAGE, 'assets'), { recursive: true, force: true }); stage(BUILD) } }
  await mutant('a card the bank has not confirmed counts as ready to send', '"To pack" holds the cash order and NOT the card order', useMut, () => groupOrders(['pack']))
  await mutant('the sale window goes through the Kuwait-time converter on every save', 'featuring a product leaves its sale window where it was', useMut, () => groupPromotions('window'))
  await mutant('an Overview row opens Orders without its queue', 'a row opens Orders on that queue', useMut, () => groupOverview())
} catch (e) {
  crashed = e
  sink = null
  is(false, 'the suite crashed: ' + String(e?.message ?? e).split('\n')[0], String(e?.stack ?? '').split('\n').slice(1, 4).join(' '))
}

await browser.close().catch(() => {})
try { await rig.stop() } catch { /* already down */ }
if (!process.env.ADMIN_UX_KEEP) rmSync(SCRATCH, { recursive: true, force: true })
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail || crashed ? 1 : 0)
