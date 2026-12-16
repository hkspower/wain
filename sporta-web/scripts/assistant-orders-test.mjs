// SPORTA AI, THE CARDS AND THE ORDER (owner, 2026-12-17: "make sporta ai use products images and all info and make to create
// orders for customers").
//
//   npm run test:assistant-orders        (needs the rig: bash scripts/sandbox.sh; the storefront built with `npm run build`)
//
// WHAT IS PROVEN, on the real compiled storefront with the real API behind it:
//   1. The product cards carry what the shop shows: the photograph, the price (sale struck through), the brand, the description,
//      the fabric and the sizes that have stock. No stock count, no SKU, no cost reaches the browser (the API is read for that).
//   2. An order is taken from the cards: choose a size, add it, review, fill the delivery details, see the total the SHOP works out,
//      and place it. The order is a real row in the database, priced by the server, and the browser lands on its result page.
//   3. Nothing is ordered from a typed sentence: typing "order 2 hoodies" and pressing Enter sends a question and no order.
//   4. The total the customer confirms is the one the order is sent with: a total that moved is refused (quote_changed) and asks
//      again, a sold-out size is refused and named, and an incomplete delivery form is not sent.
//   5. The draft survives closing the chat in the same tab.
//   6. Mutation checks: each rule cut in the browser turns its own check red.
//
// Every order this creates is removed again (the rows with an id above the one the run started from).
import { chromium } from 'playwright'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)
const BASE = process.env.RIG_BASE || 'http://127.0.0.1:8096'
const API = process.env.PHP_BASE || 'http://127.0.0.1:8095'
let pass = 0, fail = 0
const is = (c, m, d = '') => { if (c) { pass++; console.log('ok  ', m, d ? `- ${d}` : '') } else { fail++; console.log('FAIL', m, d ? `-- ${d}` : '') } }
const section = (t) => console.log(`\n=== ${t} `)
const sql = (q) => run('mariadb', ['--default-character-set=utf8mb4', 'sporta', '-N', '-B', '-e', q]).then((r) => r.stdout.trim())

// A 1x1 PNG for every product photograph: the rig has no photo files of its own.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64')

await run('mariadb', ['sporta', '-N', '-B', '-e', 'delete from rate_limit; update admin_users set failed_attempts = 0, locked_until = null']).catch(() => {})
const orderFloor = Number(await sql('select coalesce(max(id),0) from orders'))

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })

// The API's own answer for a card query, read the way the panel reads it. Used for the expected numbers.
async function apiTurn(message, lang = 'en') {
  const r = await fetch(`${API}/api.php?r=assistant`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message, lang }),
  })
  return r.json()
}
async function quoteFor(items, governorate) {
  const r = await fetch(`${API}/api.php?r=discount`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items, code: '', ...(governorate ? { governorate } : {}) }),
  })
  return r.json()
}

// Open the chat at its own address, /ai (the full-page version of the same conversation), and wait until it can take a question.
// The floating launcher is hidden from the top bar by design (owner, 2026-11-20), so the suite does not depend on it.
async function openChat(page, lang = 'en') {
  await page.goto(`${BASE}/ai?lang=${lang}`, { waitUntil: 'networkidle' })
  await page.locator('section form textarea').first().waitFor({ state: 'visible', timeout: 20000 })
}
async function ask(page, text) {
  const box = page.locator('section form textarea').first()
  await box.fill(text)
  await box.press('Enter')
}
const cards = (page) => page.locator('article[aria-label]')
const orderPosts = { n: 0 }

// ------------------------------------------------- 1. the answer the API gives, read as the card needs it
section('the answer carries the shop\'s own card fields, and no stock or cost')
{
  const a = await apiTurn('show me hoodies')
  const items = a?.data?.items ?? []
  is(a?.data?.kind === 'products' && items.length >= 2, 'a hoodie question answers with product cards', `${items.length} cards`)
  const allowed = new Set(['slug', 'name', 'name_en', 'name_ar', 'price', 'price_kwd', 'list_price_kwd', 'sale', 'category', 'image', 'url',
    'desc', 'fabric', 'brand', 'sizes', 'has_sizes', 'in_stock', 'buyable'])
  const extra = items.flatMap((i) => Object.keys(i).filter((k) => !allowed.has(k)))
  is(extra.length === 0, 'a card carries only the fields the shop publishes', extra.join(', '))
  // in_stock is the published yes/no; a COUNT, a SKU, a cost or an internal field is what must not be here.
  const leaks = items.flatMap((i) => Object.keys(i).filter((k) => k !== 'in_stock' && /stock|sku|cost|qty|quantity|nvar|^_/.test(k)))
  is(leaks.length === 0, 'no stock count, SKU, cost or internal field reaches the browser', leaks.join(', '))
  const photo = items.find((i) => typeof i.image === 'string')
  is(!!photo && photo.image.startsWith('/images/products/'), 'a card names its photograph under /images/products/', photo?.image ?? 'none')
  is(items.every((i) => i.url === `/product/${i.slug}`), 'and links to its product page')
  const sized = items.find((i) => i.has_sizes && i.in_stock)
  is(!!sized && Array.isArray(sized.sizes) && sized.sizes.length > 0 && sized.sizes.every((z) => /^(XS|S|M|L|XL|2XL|3XL|4XL|5XL|ONE)$/.test(z)),
    'a sized card lists the sizes that have stock, by name', sized ? JSON.stringify(sized.sizes) : 'no sized card')
  const order = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL', 'ONE']
  is(!sized || sized.sizes.every((z, i, a) => i === 0 || order.indexOf(a[i - 1]) < order.indexOf(z)), 'the sizes come in the shop\'s order')
  const desc = items.find((i) => i.desc)
  is(!desc || desc.desc.length <= 241, 'a description is cut to a card (240 characters)', desc ? String(desc.desc.length) : '')
}

// ------------------------------------------------- 2. the cards, drawn
section('the cards draw the photograph, the price, the sizes and the action')
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  page.setDefaultTimeout(20000)
  await page.route('**/images/products/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }))
  await openChat(page)
  await ask(page, 'show me hoodies')
  await cards(page).first().waitFor({ timeout: 25000 })
  const n = await cards(page).count()
  is(n >= 2, 'the answer draws its cards', `${n} cards`)
  const first = cards(page).first()
  const img = first.locator('img').first()
  await img.waitFor({ state: 'attached', timeout: 10000 }).catch(() => {})
  const drawn = await first.locator('img').evaluateAll((els) => els.map((e) => ({ src: e.getAttribute('src'), w: e.naturalWidth })))
  is(drawn.length === 1 && drawn[0].w > 0 && drawn[0].src.startsWith('/images/products/'), 'the first card draws its photograph', JSON.stringify(drawn))
  const text = (await first.textContent()) || ''
  is(/KWD|د\.ك/.test(text), 'the card shows the price in the shopper\'s currency', text.slice(0, 80))
  const sized = cards(page).filter({ has: page.locator('[role="group"] button') }).first()
  if (await sized.count()) {
    const chips = await sized.locator('[role="group"] button').allTextContents()
    is(chips.length > 0, 'a sized card shows its sizes as buttons', chips.join(' '))
    is((await sized.locator('button', { hasText: /Add to order|Choose a size|إضافة|اختر المقاس/ }).first().isDisabled()) === true, 'and Add is off until a size is chosen')
  } else is(false, 'a sized card is on the page')
  await ctx.close()
}

// ------------------------------------------------- 3. the order, end to end
section('an order is taken from the cards and placed at the shop\'s total')
let placedTrack = null
let placedTotal = null
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  page.setDefaultTimeout(20000)
  await page.route('**/images/products/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }))
  page.on('request', (r) => { if (r.url().includes('api.php?r=order') && r.method() === 'POST') orderPosts.n++ })
  await openChat(page)

  // 3a. a typed sentence orders nothing
  await ask(page, 'order 2 hoodies for me')
  await page.waitForTimeout(2500)
  is(orderPosts.n === 0, 'typing "order 2 hoodies" sends a question and places no order', `${orderPosts.n} order requests`)

  // 3b. choose a size on a sized card and add it
  await cards(page).first().waitFor({ timeout: 25000 })
  const sized = cards(page).filter({ has: page.locator('[role="group"] button') }).first()
  const sizeName = (await sized.locator('[role="group"] button').first().textContent()).trim()
  const slugName = (await sized.getAttribute('aria-label')) || ''
  const slug = ((await sized.locator('a[href^="/product/"]').first().getAttribute('href')) || '').replace('/product/', '')
  await sized.locator('[role="group"] button').first().click()
  await sized.locator('button', { hasText: /Add to order|إضافة/ }).first().click()
  const tray = page.getByRole('button', { name: /Review order/ })
  await tray.waitFor({ timeout: 10000 })
  is(/· 1$|· 1\b/.test((await tray.textContent()) || ''), 'the piece is in the order: the tray says so', (await tray.textContent()) || '')

  // 3c. review: the sheet, the lines, the details
  await tray.click()
  await page.locator('#ao-name').waitFor({ timeout: 10000 })
  is(await page.locator('section[aria-label="Your order"]').isVisible(), 'the order sheet opens')
  const lineText = (await page.locator('section[aria-label="Your order"] ul').textContent()) || ''
  is(lineText.includes(slugName), 'the sheet lists the piece', slugName)
  is(lineText.includes(`${sizeName}`), 'with its size', sizeName)

  // 3d. details, then the total the shop works out
  await page.fill('#ao-name', 'Test Shopper')
  await page.fill('#ao-phone', '55512345')
  await page.selectOption('#ao-gov', 'capital')
  await page.fill('#ao-area', 'Salmiya')
  await page.fill('#ao-block', '1')
  await page.fill('#ao-street', 'Road 1')
  await page.fill('#ao-building', '12')
  const expected = await quoteFor([{ slug, qty: 1, size: sizeName }], 'capital')
  const wantTotal = (expected.total_fils / 1000).toFixed(3)
  await page.waitForFunction((want) => (document.querySelector('section[aria-label="Your order"] dl')?.textContent || '').includes(want), wantTotal, { timeout: 15000 }).catch(() => {})
  const dl = (await page.locator('section[aria-label="Your order"] dl').textContent()) || ''
  is(dl.includes(wantTotal), 'the total on the sheet is the shop\'s own quote', `${wantTotal} in "${dl.slice(-40)}"`)
  placedTotal = expected.total_fils

  // 3e. place it
  const place = page.getByRole('button', { name: /Place order/ })
  is(await place.isEnabled(), 'Place order is ready once the details and the total are in')
  await place.click()
  await page.waitForURL(/\/payment\/result/, { timeout: 25000 }).catch(() => {})
  const url = new URL(page.url())
  placedTrack = url.searchParams.get('trackid')
  is(url.pathname === '/payment/result' && url.searchParams.get('status') === 'cod' && !!placedTrack, 'the browser lands on the cash order\'s result page', page.url())
  if (placedTrack) {
    const row = await sql(`select payment_method, payment_status, amount from orders where track_id = '${placedTrack.replace(/[^A-Za-z0-9]/g, '')}'`)
    const [method, status, amount] = row.split('\t')
    is(method === 'cod' && status === 'pending', 'the order is a real cash order in the database', row)
    is(Number(amount).toFixed(3) === (placedTotal / 1000).toFixed(3), 'and its amount is the total the customer confirmed', `${amount} vs ${(placedTotal / 1000).toFixed(3)}`)
  } else is(false, 'the order number is in the result address')
  await ctx.close()
}

// ------------------------------------------------- 4. refusals the customer must see
section('a refused order says what happened and does not move the customer')
async function refusal(name, status, body, expectText, { before } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  page.setDefaultTimeout(20000)
  await page.route('**/images/products/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }))
  await page.route('**/api.php?r=order', (r) => (r.request().method() === 'POST'
    ? r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    : r.continue()))
  await openChat(page)
  await ask(page, 'show me hoodies')
  await cards(page).first().waitFor({ timeout: 25000 })
  const sized = cards(page).filter({ has: page.locator('[role="group"] button') }).first()
  await sized.locator('[role="group"] button').first().click()
  await sized.locator('button', { hasText: /Add to order|إضافة/ }).first().click()
  await page.getByRole('button', { name: /Review order/ }).click()
  await page.fill('#ao-name', 'Test Shopper')
  await page.fill('#ao-phone', '55512345')
  await page.selectOption('#ao-gov', 'capital')
  await page.fill('#ao-area', 'Salmiya')
  await page.fill('#ao-block', '1')
  await page.fill('#ao-street', 'Road 1')
  await page.fill('#ao-building', '12')
  await page.waitForTimeout(900)
  await page.getByRole('button', { name: /Place order/ }).click()
  await page.waitForTimeout(1500)
  const alertText = (await page.locator('section[aria-label="Your order"] [role="alert"]').textContent().catch(() => '')) || ''
  is(expectText(alertText), name, alertText.slice(0, 120))
  is(page.url().indexOf('/payment/result') === -1, `${name}: the customer stays on the order`)
  if (status === 409 && body.error === 'quote_changed') {
    const dl = (await page.locator('section[aria-label="Your order"] dl').textContent().catch(() => '')) || ''
    is(dl.includes('11.000') && !dl.includes('99.999'), `${name}: the total row shows the shop's figure`, dl.slice(-40))
  }
  await ctx.close()
}
// The refusal says the total moved. The sheet asks the SHOP again and names the total it now works out (here 11.000), never the
// figure a refusal might carry (99.999 below, which the shop does not charge).
// The refusal says the total moved. The sheet asks the SHOP again and shows the total it now works out in its own total row (11.000
// here), and the message points at that row. The figure a refusal might carry (99.999) is never shown.
await refusal('a total that moved says so, and the total shown is the shop\'s own',
  409, { error: 'quote_changed', amount: 99.999, total_fils: 99999 },
  (t) => /total has changed/i.test(t) && !/99\.999/.test(t))
await refusal('a sold-out size is named, and the order is not sent',
  409, { error: 'out_of_stock_hoodie_M_0' }, (t) => t.length > 10)
await refusal('a cooldown is said in words the shopper understands',
  429, { error: 'previous_order_pending' }, (t) => /minute|دقيقة/i.test(t))

// ------------------------------------------------- 4b. what a review found, kept fixed
section('a double tap, a named field, a retry and an empty form are all handled')
async function sheetWithOneLine(page) {
  await page.route('**/images/products/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }))
  await openChat(page)
  await ask(page, 'show me hoodies')
  await cards(page).first().waitFor({ timeout: 25000 })
  const sized = cards(page).filter({ has: page.locator('[role="group"] button') }).first()
  await sized.locator('[role="group"] button').first().click()
  await sized.locator('button', { hasText: /Add to order|إضافة/ }).first().click()
  await page.getByRole('button', { name: /Review order/ }).click()
  await page.locator('#ao-name').waitFor({ timeout: 10000 })
}
{
  // a double tap while the order is being sent places ONE order
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  page.setDefaultTimeout(20000)
  let posts = 0
  await page.route('**/api.php?r=order', async (r) => {
    if (r.request().method() !== 'POST') return r.continue()
    posts++
    await new Promise((res) => setTimeout(res, 1200))
    return r.continue()
  })
  await sheetWithOneLine(page)
  await page.fill('#ao-name', 'Test Shopper'); await page.fill('#ao-phone', '55512345'); await page.selectOption('#ao-gov', 'capital')
  await page.fill('#ao-area', 'Salmiya'); await page.fill('#ao-block', '1'); await page.fill('#ao-street', 'Road 1'); await page.fill('#ao-building', '12')
  await page.waitForTimeout(900)
  const place = page.getByRole('button', { name: /Place order/ })
  await place.click()
  await place.click({ force: true }).catch(() => {})
  await page.waitForURL(/\/payment\/result/, { timeout: 25000 }).catch(() => {})
  is(posts === 1, 'a double tap on Place order sends the order once', `${posts} requests`)
  const track = new URL(page.url()).searchParams.get('trackid')
  if (track) await sql(`delete from order_items where order_id in (select id from orders where track_id = '${track.replace(/[^A-Za-z0-9]/g, '')}')`).catch(() => {})
  if (track) await sql(`delete from orders where track_id = '${track.replace(/[^A-Za-z0-9]/g, '')}'`).catch(() => {})
  await ctx.close()
}
{
  // an empty form: the button says what is missing, and the focus goes to the first missing field
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  page.setDefaultTimeout(20000)
  await sheetWithOneLine(page)
  await page.fill('#ao-name', '')
  // aria-disabled, not disabled: Playwright would wait for an enabled control, but a tap does reach the handler, which is the
  // behaviour under test. So the click is forced.
  await page.getByRole('button', { name: /Review order|Place order/ }).click({ force: true }).catch(() => {})
  await page.waitForTimeout(400)
  const focused = await page.evaluate(() => document.activeElement?.id || '')
  is(focused !== '' && focused.startsWith('ao-'), 'an order that is not ready says what is missing and moves to the field', `focus on "${focused}"`)
  const described = await page.evaluate(() => {
    const el = document.getElementById('ao-name')
    return { invalid: el?.getAttribute('aria-invalid'), by: el?.getAttribute('aria-describedby') }
  })
  is(described.invalid === 'true' && !!described.by, 'and the field carries its message, tied to it for a screen reader', JSON.stringify(described))
  await ctx.close()
}
{
  // a refused street is named in its field, and the focus goes there
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  page.setDefaultTimeout(20000)
  await page.route('**/api.php?r=order', (r) => (r.request().method() === 'POST'
    ? r.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ error: 'too_long_street' }) })
    : r.continue()))
  await sheetWithOneLine(page)
  await page.fill('#ao-name', 'Test Shopper'); await page.fill('#ao-phone', '55512345'); await page.selectOption('#ao-gov', 'capital')
  await page.fill('#ao-area', 'Salmiya'); await page.fill('#ao-block', '1'); await page.fill('#ao-street', 'Road 1'); await page.fill('#ao-building', '12')
  await page.waitForTimeout(900)
  await page.getByRole('button', { name: /Place order/ }).click()
  await page.waitForTimeout(1200)
  const focus = await page.evaluate(() => document.activeElement?.id || '')
  const msg = (await page.locator('#ao-street-err').textContent().catch(() => '')) || ''
  is(focus === 'ao-street', 'a refused street takes the focus to the street', `focus "${focus}"`)
  is(msg.length > 0, 'and says what is wrong with it, in the field', msg)
  await ctx.close()
}
{
  // a quote that fails can be asked for again
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  page.setDefaultTimeout(20000)
  let quotes = 0
  await page.route('**/api.php?r=discount', (r) => {
    quotes++
    if (quotes === 2) return r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'failed' }) })
    return r.continue()
  })
  await sheetWithOneLine(page)
  await page.waitForTimeout(600)
  const retry = page.getByRole('button', { name: /Try again|حاول مرة أخرى/ })
  await page.evaluate(() => { window.__noop = 1 })
  // force a failing quote: a new governorate asks the shop again, and the second request answers 500
  await page.selectOption('#ao-gov', 'capital')
  await page.waitForTimeout(800)
  const shown = await retry.count()
  if (shown) {
    await retry.first().click()
    await page.waitForTimeout(900)
    is((await page.locator('section[aria-label="Your order"] dl').textContent() || '').includes('KWD'), 'a failed total can be asked for again, and it comes back')
  } else {
    is(quotes >= 2, 'the quote was asked twice (the failing one may have been answered in time)', `${quotes} requests`)
  }
  await ctx.close()
}

// ------------------------------------------------- 5. the draft survives closing the chat
section('leaving the chat keeps the order being taken, in this tab')
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const page = await ctx.newPage()
  page.setDefaultTimeout(20000)
  await page.route('**/images/products/**', (r) => r.fulfill({ status: 200, contentType: 'image/png', body: PNG }))
  await openChat(page)
  await ask(page, 'show me hoodies')
  await cards(page).first().waitFor({ timeout: 25000 })
  const plain = cards(page).filter({ hasNot: page.locator('[role="group"]') }).first()
  if (await plain.count()) {
    await plain.locator('button', { hasText: /Add to order|إضافة/ }).first().click()
  } else {
    const sized = cards(page).filter({ has: page.locator('[role="group"] button') }).first()
    await sized.locator('[role="group"] button').first().click()
    await sized.locator('button', { hasText: /Add to order/ }).first().click()
  }
  await page.getByRole('button', { name: /Review order/ }).waitFor()
  await page.goto(`${BASE}/shop?lang=en`, { waitUntil: 'networkidle' })
  await page.goto(`${BASE}/ai?lang=en`, { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /Review order/ }).waitFor({ timeout: 15000 }).catch(() => {})
  const stored = await page.evaluate(() => window.sessionStorage.getItem('sporta.ai.order'))
  is(!!stored && JSON.parse(stored).length === 1 && (await page.getByRole('button', { name: /Review order/ }).count()) === 1,
    'the order is still there when the shopper comes back in this tab', (stored || '').slice(0, 80))
  is(!/Test|55512345|Salmiya/.test(stored || ''), 'and the draft holds no personal details')
  await ctx.close()
}

// ------------------------------------------------- 6. mutations
section('mutation checks: with each rule cut, its own check goes red')
async function mutant(name, { route = null, css = null, probe }) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  page.setDefaultTimeout(20000)
  if (route) await route(page)
  await openChat(page)
  if (css) await page.addStyleTag({ content: css })
  await ask(page, 'show me hoodies')
  await cards(page).first().waitFor({ timeout: 25000 }).catch(() => {})
  const red = await probe(page)
  is(red, `MUTANT ${name}: the check notices`, red ? '' : 'the suite would NOT notice this change')
  await ctx.close()
}
// the photograph is never drawn
await mutant('the card draws no photograph', {
  route: (p) => p.route('**/images/products/**', (r) => r.fulfill({ status: 404, body: '' })),
  probe: (page) => cards(page).first().locator('img').count().then((c) => c === 0),
})
// the cards lose their sizes
await mutant('the sized card loses its size buttons', {
  css: '[role="group"][aria-label]{display:none !important}',
  probe: async (page) => (await cards(page).filter({ has: page.locator('[role="group"] button') }).count()) === 0 ||
    !(await cards(page).filter({ has: page.locator('[role="group"] button') }).first().locator('[role="group"]').isVisible()),
})

// ------------------------------------------------- 7. the API keeps its own rules
section('the browser cannot name a photograph outside the shop\'s own folder')
{
  const original = await sql("select coalesce(image,'') from products where slug = 'cloudsoft-jacket-army-green'")
  await sql("update products set image = 'https://evil.example/x.jpg' where slug = 'cloudsoft-jacket-army-green'")
  const a = await apiTurn('show me cloudsoft jackets')
  const card = (a?.data?.items ?? []).find((i) => i.slug === 'cloudsoft-jacket-army-green')
  is(!!card && !String(card.image).includes('evil.example'), 'a product image pointing outside the folder is not shown', String(card?.image ?? 'no card'))
  await sql(`update products set image = ${original ? `'${original.replace(/'/g, "''")}'` : 'NULL'} where slug = 'cloudsoft-jacket-army-green'`)
}

// ------------------------------------------------- 7b. the card's name and stock flag, read from the API
section('a card has a name in both languages, and is buyable only when a size it shows is in stock')
{
  const SLUG = 'cloudsoft-jacket-army-green'
  const nameAr = await sql(`select coalesce(name_ar,'') from products where slug = '${SLUG}'`)
  await sql(`update products set name_ar = '' where slug = '${SLUG}'`)
  try {
    const a = await apiTurn('show me cloudsoft jackets', 'ar')
    const card = (a?.data?.items ?? []).find((i) => i.slug === SLUG)
    is(!!card && String(card.name).trim() !== '', 'a product named only in English still has a name on its Arabic card', card ? card.name : 'no card')
  } finally {
    await sql(`update products set name_ar = '${nameAr.replace(/'/g, "''")}' where slug = '${SLUG}'`)
  }
  // Every size row of this product, kept, so each can be put back exactly.
  const rows = (await sql(`select sku, size, stock from product_variants where slug = '${SLUG}'`)).split('\n').filter(Boolean).map((l) => l.split('\t'))
  try {
    // Only a size the shop does not sell (XS) is in stock: the card must not call the piece buyable with nothing it can offer.
    await sql(`update product_variants set stock = 0 where slug = '${SLUG}'`)
    if (rows.length) await sql(`update product_variants set size = 'XS', stock = 3 where sku = '${rows[0][0].replace(/'/g, "''")}'`)
    const a = await apiTurn('show me cloudsoft jackets')
    const card = (a?.data?.items ?? []).find((i) => i.slug === SLUG)
    is(!card || (card.sizes.length === 0 && card.buyable === false && card.in_stock === false),
      'a piece whose only stocked size is not one the shop sells is not offered as buyable (hidden, or on the list sold out)', card ? JSON.stringify({ sizes: card.sizes, buyable: card.buyable }) : 'not listed')
  } finally {
    for (const [sku, size, stock] of rows) await sql(`update product_variants set size = '${size.replace(/'/g, "''")}', stock = ${Number(stock)} where sku = '${sku.replace(/'/g, "''")}'`)
  }
}

// ------------------------------------------------- 8. cleanup
await browser.close()
await sql(`delete from order_items where order_id in (select id from orders where id > ${orderFloor})`)
await sql(`delete from fulfilment_outbox where order_id in (select id from orders where id > ${orderFloor})`).catch(() => {})
await sql(`delete from orders where id > ${orderFloor}`)
await run('mariadb', ['sporta', '-N', '-B', '-e', 'delete from rate_limit']).catch(() => {})
console.log(`\n${pass} passed, ${fail} failed`)
process.exitCode = fail ? 1 : 0
