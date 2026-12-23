// The native backend driven by the REAL SITE in a REAL BROWSER — the built SPA
// and the PHP API on one origin, exactly the production layout, with MariaDB
// underneath. This is the test that proves the switch: config.js says
// the shop takes an order against MySQL, end to end.
//
//   npm run test:native-e2e
//   (needs MariaDB up and `php -S 127.0.0.1:8096 scripts/router-native.php`)
import { chromium } from 'playwright'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)
const BASE = process.env.BASE ?? 'http://127.0.0.1:8096'

// THIS SUITE IS AN ENGLISH SUITE, and it has to say so out loud now that ARABIC
// IS THE DEFAULT. Every string it looks for — the "Size" and "Fit" groups, the
// Add button, "Discount code", every admin tab — is English, and the bare URL
// stopped being the English page. The size ladder was reported as "0 chips" on
// a page that was rendering المقاس perfectly well: a correct component failing
// a test that was silently asking the wrong language.
//
// So every storefront navigation names the language. `?lang=` is read by the
// boot script before the first paint, so this is the real thing, not a stub.
const en = (path) => `${BASE}${path}${path.includes('?') ? '&' : '?'}lang=en`

const sql = async (q) =>
  (await run('mariadb', ['sporta', '-N', '-B', '-e', q])).stdout.trim()

let fails = 0
const ok = (n, d = '') => console.log(`ok   ${n}${d ? `  — ${d}` : ''}`)
const bad = (n, d = '') => { fails++; console.log(`FAIL ${n}${d ? `  — ${d}` : ''}`) }
const is = (c, n, d) => (c ? ok(n, d) : bad(n, d))

// A known starting state, because this suite asserts exact prices.
//
// Unlock: the throttle section of native-backend-test.mjs deliberately leaves
// the admin account locked, and this suite signs in.
//
// Clear promotions: a sale price or a live automatic discount left behind by
// another suite — or by an afternoon of poking at the admin — changes what
// checkout charges, and the failure reads as "the server priced this wrong"
// rather than "something else was on sale".
await sql('delete from fulfilment_outbox; delete from order_items; delete from orders; ' +
  'update admin_users set failed_attempts = 0, locked_until = null; ' +
  'update products set sale_price = null, sale_starts_at = null, sale_ends_at = null; ' +
  // Stock is claimed by the live store, and test:native leaves sizes at 0.
  'update product_variants set stock = 1000; ' +
  'delete from discounts;')

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium',
})
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
const page = await ctx.newPage()
page.on('pageerror', (e) => console.log('   [pageerror]', e.message))

// config.js is the ONLY thing routed. Everything else — the SPA, the API, the
// order — is the real stack end to end.
await page.route('**/config.js', (route) =>
  route.fulfill({
    status: 200,
    contentType: 'text/javascript',
    body: "window.SPORTA_CONFIG={backend:'php'};",
  }),
)
// The bank is out of scope here; pay.php would be the next hop. Capture the
// redirect instead of following it off-origin.
await page.route('**/knet/pay.php*', (route) =>
  route.fulfill({ status: 200, contentType: 'text/html', body: '<title>bank</title>arrived at the gateway' }),
)

// ---- product page reads stock from MySQL ----
await page.goto(en(`/product/cloudsoft-jacket-army-green`), { waitUntil: 'networkidle' })
const chips = await page.$$eval('[role="group"][aria-label="Size"] button', (els) =>
  els.map((e) => [e.textContent.trim(), e.disabled]),
)
is(chips.length >= 8, 'the size ladder renders', `${chips.length} chips`)
const enabled = chips.filter(([, d]) => !d).map(([l]) => l)
is(enabled.join(',') === 'M,L', 'availability comes from the MySQL variants (M and L carried)', enabled.join(','))

// ---- add to bag, with a size and a fit ----
await page.locator('[role="group"][aria-label="Size"] button:not([disabled])').first().click()
await page.locator('[role="group"][aria-label="Fit"] button').nth(3).click() // Oversize
await page.getByRole('button', { name: 'Add', exact: true }).click()

// ---- checkout: fill the form and pay ----
await page.goto(en(`/checkout`), { waitUntil: 'networkidle' })
const fill = async (id, v) => page.locator(`#f-${id}`).fill(v)
await fill('name', 'Native Test Customer')
await page.locator('#f-phone').fill('99887766')
await page.locator('#f-governorate').selectOption('hawalli')
await fill('area', 'Salmiya')
await fill('block', '4')
await fill('street', '12')
await fill('building', '5')
await page.getByRole('button', { name: /Pay with KNET/ }).first().click()
await page.waitForURL('**/knet/pay.php*', { timeout: 15000 })
is(true, 'checkout hands off to the payment gateway')

// ---- the order is REAL, in MySQL, priced by the server ----
const row = (await sql(
  "select track_id, amount, payment_status, payment_method from orders order by id desc limit 1",
)).split('\t')
// 9.000 of goods + 1.000 delivery. The browser sent no price and no fee.
is(row[1] === '11.000', 'the order in MySQL is priced from the products table, delivery included', `${row[1]} KWD`)
is(row[2] === 'pending' && row[3] === 'knet', 'status pending, method knet', `${row[2]}/${row[3]}`)

const item = (await sql(
  'select size, fit, qty from order_items order by id desc limit 1',
)).split('\t')
is(item[0] === 'M' && item[1] === 'oversize', 'the chosen size and fit reached the database', item.join('/'))

// Count only THIS checkout's message. The outbox is shared with every other write to the sandbox database in the
// window, so a count of all 'new' rows fails whenever another order lands meanwhile (seen 2026-11-05: two orders).
const orderId = await sql('select id from orders order by id desc limit 1')
const outbox = await sql(`select count(*) from fulfilment_outbox where kind='new' and order_id=${Number(orderId)}`)
is(outbox === '1', 'the warehouse message queued in the same transaction', `outbox rows for order ${orderId}: ${outbox}`)

// ---- invoice + tracking read back through the native API ----
const track = row[0]
await page.goto(en(`/invoice/${track}`), { waitUntil: 'networkidle' })
const body = await page.locator('article').innerText()
is(body.includes(track) && /10\.000/.test(body), 'the invoice renders from MySQL', track)

// ---- the bank confirms: callback in mysql mode settles the order ----
await sql(`update orders set payment_status='paid', paid_at=now() where track_id='${track}'`)
await page.goto(en(`/payment/result?status=success&trackid=${track}`), { waitUntil: 'networkidle' })
// WAIT FOR THE ANSWER, NOT FOR THE NETWORK. `networkidle` only says nothing is
// in flight right now, and this page's status fetch is fired from an effect
// AFTER the first paint — so idle is reached, the heading still reads its
// placeholder «…», and the assertion fails perhaps one run in three. A flaky
// check on a working page is worse than no check: it teaches you to re-run.
await page.waitForFunction(() => {
  const h = document.querySelector('h1')?.textContent?.trim() ?? ''
  return h.length > 1 && h !== '…'
}, null, { timeout: 15000 })
const confirmed = await page.locator('h1').first().textContent()
is(!!confirmed && confirmed.trim().length > 1, 'the result page confirms against the native API', confirmed?.trim())

// ---- the admin, natively ----
{
  const admin = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const ap = await admin.newPage()
  await ap.route('**/config.js', (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: "window.SPORTA_CONFIG={backend:'php'};" }),
  )
  await ap.goto(`${BASE}/backends`, { waitUntil: 'networkidle' })
  is(await ap.locator('input[type=email]').isVisible(), 'the native admin shows its login')

  await ap.locator('input[type=email]').fill('qa-admin@sporta.test')
  await ap.locator('input[type=password]').fill('correct-horse-battery-kw')
  await ap.getByRole('button', { name: /Sign in|تسجيل الدخول/ }).click()
  await ap.getByRole('button', { name: /Orders|الطلبات/ }).first().waitFor({ timeout: 10000 })
  is(true, 'the password signs in to the dashboard')

  await ap.getByRole('button', { name: /Orders|الطلبات/ }).first().click()
  await ap.waitForTimeout(800)
  const text = await ap.locator('main').innerText()
  is(text.includes(track), 'the order placed in this test is on the Orders screen', track)

  // ADMIN UX 1223 (2026-12-23): Inventory is one row for each product with a box for each size, and a size's item code
  // is its box's title (it was the text of a row of its own), so the code is no longer in the screen's text and the old
  // check (`/A-CSJ-AR-L/` in main's text) could not pass. The check is stricter than it was: a count this test writes
  // into MySQL itself (987, which nothing else in the rig uses) has to be the number in that size's box, and the size
  // this test's own order took one piece of has to read what MySQL holds. A screen that showed anything but the
  // database's rows would fail it.
  await sql("update product_variants set stock = 987 where sku = 'A-CSJ-AR-L'")
  await ap.getByRole('button', { name: /Inventory|المخزون/ }).first().click()
  await ap.locator('label.ax-stockcell[title="A-CSJ-AR-L"]').first().waitFor({ state: 'attached', timeout: 10000 }).catch(() => {})
  const onScreen = () => ap.evaluate(() => Object.fromEntries([...document.querySelectorAll('label.ax-stockcell')]
    .filter((l) => l.getClientRects().length) // the table on a desktop; the phone's cards are in the page too, hidden
    .map((l) => [l.title, l.querySelector('input')?.value ?? null])))
  const inMySQL = async () => Object.fromEntries((await sql("select sku, stock from product_variants where sku in ('A-CSJ-AR-M', 'A-CSJ-AR-L')"))
    .split('\n').map((line) => line.split('\t')))
  const agree = (boxes, held) => boxes['A-CSJ-AR-L'] === '987' && held['A-CSJ-AR-L'] === '987'
    && boxes['A-CSJ-AR-M'] != null && boxes['A-CSJ-AR-M'] === held['A-CSJ-AR-M']
  const boxes = await onScreen()
  const held = await inMySQL()
  is(agree(boxes, held), 'the inventory reads the MySQL variants',
    `screen L ${boxes['A-CSJ-AR-L']} / M ${boxes['A-CSJ-AR-M']}, MySQL L ${held['A-CSJ-AR-L']} / M ${held['A-CSJ-AR-M']}`)
  // MUTATION: the same screen, answered by a stand-in for the database (the server's own answer with that one count
  // changed). The comparison above must go red, or it would pass on a screen that shows something MySQL does not hold.
  await ap.route('**/admin.php?r=variants*', async (route) => {
    const res = await route.fetch()
    const rows = await res.json()
    for (const r of Array.isArray(rows) ? rows : []) if (r.sku === 'A-CSJ-AR-L') r.stock = 111
    await route.fulfill({ response: res, json: rows })
  })
  await ap.getByRole('button', { name: /^(Refresh|تحديث)$/ }).first().click()
  await ap.waitForFunction(() => [...document.querySelectorAll('label.ax-stockcell[title="A-CSJ-AR-L"] input')].some((i) => i.value === '111'),
    null, { timeout: 10000 }).catch(() => {})
  const stood = await onScreen()
  is(stood['A-CSJ-AR-L'] === '111' && !agree(stood, await inMySQL()), 'MUTANT the Inventory screen is answered by a stand-in for MySQL: the check notices',
    `screen L ${stood['A-CSJ-AR-L']}`)
  await ap.unroute('**/admin.php?r=variants*')
  await sql("update product_variants set stock = 1000 where sku = 'A-CSJ-AR-L'")

  // EVERY tab, not just the two above. A helper that admin/api.js had stopped
  // importing threw "php is not defined" on every screen, and the two tabs
  // this suite happened to open were the only reason it was caught at all —
  // the failure looks like an empty panel, not like an error. So walk the lot
  // and treat any uncaught page error, on any tab, as a failure.
  const screenErrors = []
  ap.on('pageerror', (e) => screenErrors.push(e.message))
  // Each tab by its English or Arabic label (the admin's default is Arabic). There
  // is no separate Products tab: products live under Catalogue, so Orders is checked instead.
  const TABS = [
    [/Overview|نظرة عامة/, 'Overview'], [/Catalogue|الكتالوج/, 'Catalogue'], [/Orders|الطلبات/, 'Orders'],
    [/Brands|العلامات التجارية/, 'Brands'], [/Slides|الشرائح/, 'Slides'], [/Promotions|العروض/, 'Promotions'],
    [/Discounts|الخصومات/, 'Discounts'], [/Settings|الإعدادات/, 'Settings'],
  ]
  for (const [pattern, tab] of TABS) {
    const button = ap.getByRole('button', { name: pattern }).first()
    if (!(await button.count())) { bad(`the ${tab} tab exists`); continue }
    await button.click()
    await ap.waitForTimeout(700)
    // "Loading…" forever is the shape this bug takes: the request never fires,
    // so the screen never resolves and never reports anything either.
    const text = await ap.locator('main').innerText()
    is(!/^\s*\w+\s*Loading…\s*$/.test(text), `the ${tab} screen finishes loading`)
  }
  is(screenErrors.length === 0, 'no admin screen throws', screenErrors.join(' | ') || 'clean')
  await admin.close()
}

// ---------------------------------------------------------------------------
// A SALE AND A COUPON, THROUGH THE REAL CHECKOUT.
//
// The unit tests prove the arithmetic; this proves the shopper can reach it.
// Both numbers are the SERVER's — the page shows what it was told and the
// order records what was charged, and if those two ever differ the customer
// sees the shop change its price at the last step.
// ---------------------------------------------------------------------------
{
  await sql("update products set sale_price = 7.500 where slug = 'cloudsoft-jacket-army-green'; " +
    "insert into discounts (kind, code, label, type, value, min_order, active) " +
    "values ('code','E2E10','e2e ten percent','percent',10,0,1)")

  const shop = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  const sp = await shop.newPage()
  const shopErrors = []
  sp.on('pageerror', (e) => shopErrors.push(e.message))
  await sp.route('**/knet/pay.php*', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<title>bank</title>gateway' }))

  await sp.goto(en(`/product/cloudsoft-jacket-army-green`), { waitUntil: 'networkidle' })
  const priceText = await sp.locator('main').innerText()
  is(/7\.500/.test(priceText), 'the product page shows the sale price')

  await sp.locator('[role="group"][aria-label="Size"] button:not([disabled])').first().click()
  await sp.getByRole('button', { name: 'Add', exact: true }).click()
  await sp.goto(en(`/checkout`), { waitUntil: 'networkidle' })

  await sp.getByLabel('Discount code').fill('e2e10')
  await sp.getByRole('button', { name: 'Apply' }).click()
  await sp.waitForTimeout(900)
  const summary = await sp.locator('main').innerText()
  is(/0\.750/.test(summary), 'a lowercase code is accepted and priced against the SALE price', '10% of 7.500')

  await sp.locator('#f-name').fill('Coupon Customer')
  await sp.locator('#f-phone').fill('99887766')
  await sp.locator('#f-governorate').selectOption('hawalli')
  for (const [id, v] of [['area', 'Salmiya'], ['block', '4'], ['street', '12'], ['building', '5']]) {
    await sp.locator(`#f-${id}`).fill(v)
  }
  await sp.getByRole('button', { name: /Pay with KNET/ }).first().click()
  await sp.waitForURL('**/knet/pay.php*', { timeout: 15000 })

  const paid = (await sql('select subtotal, discount_amount, discount_code, amount from orders order by id desc limit 1')).split('\t')
  // 7.500 goods − 0.750 discount + 1.000 delivery = 7.750. The discount takes
  // nothing off the courier.
  is(paid.join('/') === '7.500/0.750/E2E10/7.750',
     'and MySQL records subtotal, discount and the charged amount', paid.join(' / '))
  is(shopErrors.length === 0, 'the checkout throws nothing', shopErrors.join(' | ') || 'clean')
  await shop.close()

  await sql("update products set sale_price = null; delete from discounts where code = 'E2E10'")
}

await ctx.close()
await browser.close()
console.log(fails ? `\n${fails} problem(s) in the native e2e` : '\nthe whole shop runs on the one backend')
process.exit(fails ? 1 : 0)
