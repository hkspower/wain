// Loyalty points, phase 1, the two screens:
//   - the storefront account card (public/sporta-features.js, block "LOYALTY 1204"): "Your points: N" on /account only,
//     for a signed-in customer with points switched on; nothing when switched off, on another page, or with no answer;
//   - the admin dialog (public/sporta-admin-brands.js, block "ADMIN LOYALTY 1204"): a button in the Settings header; the
//     rate is read, a whole number 0-100 is saved with loyalty_settings_save, a bad value is refused without a write.
//
//   npm run test:loyalty-ui   (no database, no PHP: route interception; the REAL blocks run in Chromium at 390 px)
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const FEATURES = readFileSync(join(ROOT, 'public/sporta-features.js'), 'utf8')
const ADMIN = readFileSync(join(ROOT, 'public/sporta-admin-brands.js'), 'utf8')
const slice = (src, a, b) => {
  const i = src.indexOf(a), j = src.indexOf(b)
  return i >= 0 && j > i ? src.slice(i, src.indexOf('\n', j) + 1) : ''
}
const CARD = slice(FEATURES, '/* ===== LOYALTY 1204 - begin', '/* ===== LOYALTY 1204 - end')
const CARD_ON = CARD.replace('var CARD_ON = false', 'var CARD_ON = true')  // the shipped card is off until the loyalty route is live
const ADMIN_BLOCK = slice(ADMIN, '/* ===== ADMIN LOYALTY 1204 - begin', '/* ===== ADMIN LOYALTY 1204 - end')
// The shipped block is OFF until the loyalty routes are live (LOYALTY_ON in the file). This suite tests the block itself, so it runs
// the block with the switch on; the default is checked below.
const ADMIN_ON = ADMIN_BLOCK.replace('var LOYALTY_ON = false', 'var LOYALTY_ON = true')

let pass = 0, fail = 0
function is(ok, msg, detail = '') {
  if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) }
}
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 62 - t.length))}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ---------------------------------------------------------------- the storefront card
async function account(browser, path, loyalty, status = 200) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ar-KW' })
  const page = await ctx.newPage()
  let asks = 0
  await page.route('https://shop.test/api/customer.php**', (route) => {
    const r = new URL(route.request().url()).searchParams.get('r')
    if (r !== 'loyalty') return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' })
    asks++
    return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(loyalty) })
  })
  await page.route('https://shop.test' + path, (route) => route.fulfill({ contentType: 'text/html; charset=utf-8',
    body: `<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8"></head><body><main><h1>My account</h1><p>dashboard</p></main></body></html>` }))
  await page.goto('https://shop.test' + path)
  await page.addScriptTag({ content: 'window.SPORTA_CONFIG={phpApiUrl:"https://shop.test/api"}' })
  await page.addScriptTag({ content: CARD_ON })
  await sleep(1400)
  return { ctx, page, asks }
}

async function storefront(browser) {
  head('1. the account card')
  {
    const { ctx, page, asks } = await account(browser, '/account', { enabled: true, earn_per_kwd: 1, balance: 19 })
    const text = await page.locator('[data-sporta-loyalty]').textContent().catch(() => null)
    is(text !== null && /19/.test(text), 'a signed-in customer sees the balance on /account', String(text))
    is(text !== null && /1 point/.test(text), 'the card says what earns points (1 point for each 1 KWD)', String(text))
    is(asks === 1, 'one read of the loyalty route for the page', String(asks))
    is((await page.locator('[data-sporta-loyalty]').count()) === 1, 'one card, not two')
    await ctx.close()
  }
  {
    const { ctx, page } = await account(browser, '/account', { enabled: false, earn_per_kwd: 1, balance: 19 })
    is((await page.locator('[data-sporta-loyalty]').count()) === 0, 'points switched off: no card')
    await ctx.close()
  }
  {
    const { ctx, page } = await account(browser, '/account', null)
    is((await page.locator('[data-sporta-loyalty]').count()) === 0, 'signed out (null answer): no card')
    await ctx.close()
  }
  {
    const { ctx, page } = await account(browser, '/account', { error: 'x' }, 500)
    is((await page.locator('[data-sporta-loyalty]').count()) === 0, 'a failed read: no card, the page is untouched')
    await ctx.close()
  }
  {
    const { ctx, page, asks } = await account(browser, '/shop', { enabled: true, earn_per_kwd: 1, balance: 19 })
    is((await page.locator('[data-sporta-loyalty]').count()) === 0 && asks === 0, 'on another page: no card and no read')
    await ctx.close()
  }
}

// ---------------------------------------------------------------- the admin dialog
async function admin(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US' })
  const page = await ctx.newPage()
  const st = { enabled: true, earn_per_kwd: 1 }
  const writes = []
  await page.route('https://admin.test/api/admin.php**', (route) => {
    const req = route.request()
    const r = new URL(req.url()).searchParams.get('r')
    const json = (status, obj) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(obj) })
    if (r === 'loyalty_settings' && req.method() === 'GET') return json(200, { ...st, limits: { earn_per_kwd: [0, 100] } })
    if (r === 'loyalty_settings_save' && req.method() === 'POST') {
      const b = JSON.parse(req.postData() || '{}')
      writes.push(b)
      if (opts.refuse) return json(422, { error: 'invalid_loyalty_earn' })
      Object.assign(st, b)
      return json(200, { ...st })
    }
    return json(404, { error: 'not_found' })
  })
  await page.route('https://admin.test/backends**', (route) => route.fulfill({ contentType: 'text/html; charset=utf-8',
    body: `<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8"></head><body><div class="admin-shell"><main class="admin-content"><div class="admin-page"><div class="admin-page-header"><h1>Settings</h1></div></div></main></div></body></html>` }))
  await page.goto('https://admin.test/backends')
  await page.addScriptTag({ content: ADMIN_ON })
  await page.waitForSelector('[data-spt-loy-open]', { timeout: 5000 })
  return { ctx, page, st, writes }
}

async function adminDialog(browser) {
  head('2. the admin dialog (Settings)')
  {
    const { ctx, page, writes } = await admin(browser)
    await page.click('[data-spt-loy-open]')
    await page.waitForFunction(() => document.querySelector('[data-spt-loy="earn"]') && !document.querySelector('[data-spt-loy="earn"]').disabled, null, { timeout: 5000 })
    is((await page.locator('[data-spt-loy="earn"]').inputValue()) === '1', 'the dialog reads the current rate (1)')
    is(await page.locator('[data-spt-loy="enabled"]').isChecked(), 'the switch reads on')
    is(writes.length === 0, 'opening the dialog writes nothing')
    await page.fill('[data-spt-loy="earn"]', '5')
    await page.click('[data-spt-loy="save"]')
    await page.waitForFunction(() => /Saved/.test(document.querySelector('[data-spt-loy="status"]').textContent), null, { timeout: 5000 })
    is(writes.length === 1 && writes[0].earn_per_kwd === 5 && writes[0].enabled === true, 'saving sends loyalty_settings_save {enabled: true, earn_per_kwd: 5} once', JSON.stringify(writes))
    await ctx.close()
  }
  {
    const { ctx, page, writes } = await admin(browser)
    await page.click('[data-spt-loy-open]')
    await page.waitForFunction(() => document.querySelector('[data-spt-loy="earn"]') && !document.querySelector('[data-spt-loy="earn"]').disabled, null, { timeout: 5000 })
    await page.fill('[data-spt-loy="earn"]', '2.5')
    await page.click('[data-spt-loy="save"]')
    await page.waitForFunction(() => /whole number/.test(document.querySelector('[data-spt-loy="status"]').textContent), null, { timeout: 5000 })
    is(writes.length === 0, 'a fractional rate is refused in the browser, nothing is sent', JSON.stringify(writes))
    await ctx.close()
  }
  {
    const { ctx, page, writes } = await admin(browser, { refuse: true })
    await page.click('[data-spt-loy-open]')
    await page.waitForFunction(() => document.querySelector('[data-spt-loy="earn"]') && !document.querySelector('[data-spt-loy="earn"]').disabled, null, { timeout: 5000 })
    await page.fill('[data-spt-loy="earn"]', '50')
    await page.click('[data-spt-loy="save"]')
    await page.waitForFunction(() => /refused it/.test(document.querySelector('[data-spt-loy="status"]').textContent), null, { timeout: 5000 })
    is(writes.length === 1, 'a server refusal is shown, the request was sent once', String(writes.length))
    await ctx.close()
  }
  {
    const { ctx, page } = await admin(browser)
    await page.click('[data-spt-loy-open]')
    await page.waitForSelector('[data-spt-loy="root"]', { timeout: 5000 })
    await page.keyboard.press('Escape')
    await sleep(200)
    is((await page.locator('[data-spt-loy="root"]').count()) === 0, 'Escape closes the dialog')
    await ctx.close()
  }
}

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
try {
  is(/var CARD_ON = false/.test(CARD), 'the shipped storefront card is switched off (CARD_ON = false) until the loyalty route is live')
  if (!CARD) is(false, 'the LOYALTY 1204 block was found in the storefront file')
  else await storefront(browser)
  is(/var LOYALTY_ON = false/.test(ADMIN_BLOCK), 'the shipped admin block is switched off (LOYALTY_ON = false) until the loyalty routes are live')
  if (!ADMIN_BLOCK) is(false, 'the ADMIN LOYALTY 1204 block was found in the admin file')
  else await adminDialog(browser)
} catch (e) {
  is(false, 'the run completed', e.message)
} finally {
  await browser.close()
}
console.log(`\n${pass} ok, ${fail} FAIL`)
process.exitCode = fail ? 1 : 0
