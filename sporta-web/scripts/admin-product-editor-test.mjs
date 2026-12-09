// ADMIN PRODUCT EDITOR 1202 (owner, 2026-12-02: "improve product editor"): the last block of public/sporta-admin-brands.js, proved on
// the REAL compiled /backends Catalogue editor (the live mirror served by scripts/lib/add-to-cart-ux-live.mjs; admin.php answered by
// route interception, nothing reaches a server). Rebuild the mirror with scripts/live-mirror.mjs when it is missing; the suite SKIPs
// without it.
//
//   npm run test:admin-product-editor
//
// Asserted, in English and Arabic, at 1280 and 390 px, light and dark:
//   - the modal is a dialog (role, aria-modal, its title), focus moves into it and comes back to the Edit button when it closes, Tab stays in it;
//   - the listed switch replaces the "On sale" pill, says what it is, presses the compiled box (the saved `active` follows), 44 px;
//   - the band says why a switched-on product is hidden (hidden_reasons), "Go to photos" goes there; a new product is told what it needs;
//   - descriptions: a counter; over 280 and changed = Save stops at the box (no request); a long text saved earlier and left alone passes;
//     emoji count as one character each (PHP mb_strlen);
//   - web name: a change warns (new address, the photo found by the old name), "Keep" puts it back; another product's web name, one over
//     80 characters, none at all: Save stops;
//   - category suggestions from the catalogue, a note for a new one; sale price >= regular, a bad image path, featured order 1.5: Save stops;
//   - sale dates typed in Kuwait time reach the server 3 hours earlier; stored dates show 3 hours later; end before start stops Save; a status
//     line (ended / running / scheduled / none); Clear dates; no sale price = the dates are off;
//   - a refused Save: the notice comes into view and a raw token gets a sentence and "Show the field"; a token the screen already explains
//     gets nothing more;
//   - Cancel / close / Escape with changes ask "Discard your changes?" (the fields named); Keep editing keeps them; Discard closes; no
//     changes = closes at once; leaving the page with changes asks; Ctrl+S saves;
//   - the block writes nothing (its only own request is a GET of products_all when no copy was seen) and leaves the Brands editor alone;
//   - no sideways scroll on a phone, contrast of every note 4.5:1 in both themes, no page error.
//   - MUTATIONS: each rule cut in turn (a list below) must turn its check red.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { serveLive, liveDir, PUB } from './lib/add-to-cart-ux-live.mjs'

let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 62 - t.length))}`)
if (!liveDir()) { console.log('SKIP no live capture (set SPORTA_LIVE_CAPTURE; scripts/live-mirror.mjs makes one)'); process.exit(0) }
const SRC = readFileSync(join(PUB, 'sporta-admin-brands.js'), 'utf8')
const B0 = SRC.indexOf('/* ===== ADMIN PRODUCT EDITOR 1202 - begin'), B1 = SRC.indexOf('/* ===== ADMIN PRODUCT EDITOR 1202 - end')
if (B0 < 0 || B1 < 0) { console.log('FAIL the ADMIN PRODUCT EDITOR 1202 block is not in the add-on file'); process.exit(1) }
const BLOCK = SRC.slice(B0, B1)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const NOW = '2026-12-02T09:00:00Z'   // a fixed clock: the status lines are dated

const LONG = ('A long description that product_save would cut at 280 characters. ').repeat(5).slice(0, 300)
const ROWS = () => [
  { id: 6, slug: 'vanquish-tee-white', name_en: 'Vanquish Tee White', name_ar: 'تيشيرت فانكويش أبيض', desc_en: 'Soft cotton tee.', desc_ar: 'قطن ناعم.', price: '9.500', sale_price: null, sale_starts_at: null, sale_ends_at: null, featured: 0, featured_sort: 0, category: 'tops', brand_slug: 'vanquish', image: null, images: null, active: 1, listed: false, hidden_reasons: ['photo', 'sku'] },
  { id: 5, slug: 'air-max-90', name_en: 'Air Max 90', name_ar: 'اير ماكس ٩٠', desc_en: 'Running shoe.', desc_ar: 'حذاء جري.', price: '42.000', sale_price: '35.500', sale_starts_at: '2026-11-01 00:00:00', sale_ends_at: '2026-11-30 23:59:00', featured: 1, featured_sort: 3, category: 'shoes', brand_slug: 'nike', image: '/images/products/air-max-90-old0000001.jpg', images: '/images/products/air-max-90-old0000002.jpg', active: 1, listed: true, hidden_reasons: [] },
  { id: 4, slug: 'air-max', name_en: 'Air Max', name_ar: 'اير ماكس', desc_en: null, desc_ar: null, price: '39.000', sale_price: '30.000', sale_starts_at: '2026-12-10 15:00:00', sale_ends_at: null, featured: 0, featured_sort: 0, category: 'shoes', brand_slug: null, image: null, images: null, active: 1, listed: true, hidden_reasons: [] },
  { id: 3, slug: 'long-desc-hoodie', name_en: 'Team Hoodie', name_ar: 'هودي الفريق', desc_en: LONG, desc_ar: 'وصف.', price: '24.000', sale_price: null, sale_starts_at: null, sale_ends_at: null, featured: 0, featured_sort: 0, category: 'tops', brand_slug: null, image: null, images: null, active: 1, listed: true, hidden_reasons: [] },
  { id: 2, slug: 'hidden-cap', name_en: 'Team Cap', name_ar: 'قبعة مخفية', desc_en: 'Cap.', desc_ar: 'قبعة.', price: '5.000', sale_price: null, sale_starts_at: null, sale_ends_at: null, featured: 0, featured_sort: 0, category: 'caps', brand_slug: null, image: null, images: null, active: 0, listed: false, hidden_reasons: ['photo'] },
  { id: 1, slug: 'run-shorts', name_en: 'Run Shorts', name_ar: 'شورت الجري', desc_en: 'Light shorts.', desc_ar: 'شورت خفيف.', price: '11.250', sale_price: null, sale_starts_at: null, sale_ends_at: null, featured: 0, featured_sort: 0, category: 'men tops', brand_slug: null, image: null, images: '/images/products/run-shorts-aaaa000001.jpg', active: 1, listed: true, hidden_reasons: [] },
  { id: 7, slug: 'evening-tee', name_en: 'Evening Tee', name_ar: 'تيشيرت المساء', desc_en: 'One evening only.', desc_ar: 'مساء واحد.', price: '12.000', sale_price: '9.000', sale_starts_at: '2026-12-10 15:00:00', sale_ends_at: '2026-12-10 20:59:00', featured: 0, featured_sort: 0, category: 'tops', brand_slug: null, image: '/images/products/evening-tee.jpg', images: null, active: 1, listed: true, hidden_reasons: [] },
]

// ------------------------------------------------------------------------------------------------------------- the harness
async function start({ w = 1280, lang = 'en', dark = false, js = null, save = null, rows = ROWS(), variants = [], variantsStatus = 200 } = {}) {
  const S = { calls: [], posts: [], rows, variants, variantsStatus, save: save || { status: 200, body: (b) => ({ ...rows.find((r) => r.id === b.id), ...b }) } }
  const srv = await serveLive({ js: js ? { 'sporta-admin-brands.js': js } : {} })
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 700 ? 844 : 900 }, colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce' })
  await ctx.addInitScript(([l, d]) => { try { if (!sessionStorage.getItem('__f')) { localStorage.setItem('lang', l); localStorage.setItem('sporta_theme', d ? 'dark' : 'light'); sessionStorage.setItem('__f', '1') } } catch (e) { /* ignore */ } }, [lang, dark])
  const page = await ctx.newPage(), errs = []
  await page.clock.setFixedTime(new Date(NOW))
  page.on('pageerror', (e) => errs.push(e.message.slice(0, 160)))
  await page.route('**/api/admin.php*', (route) => {
    const req = route.request(), u = new URL(req.url()), r = u.searchParams.get('r'), m = req.method()
    S.calls.push({ m, r, at: Date.now() })
    if (m !== 'GET') {
      let b = {}; try { b = JSON.parse(req.postData() || '{}') } catch (e) { /* not json */ }
      S.posts.push({ r, b })
      if (r === 'product_save') {
        const body = typeof S.save.body === 'function' ? S.save.body(b) : S.save.body
        return route.fulfill({ status: S.save.status, contentType: 'application/json', body: JSON.stringify(body) })
      }
      return route.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"not_in_this_test"}' })
    }
    if (r === 'variants' && S.variantsStatus !== 200) return route.fulfill({ status: S.variantsStatus, contentType: 'application/json', body: '{"error":"boom"}' })
    const body = r === 'me' ? { email: 'owner@example.test' } : r === 'products_all' ? S.rows : r === 'variants' ? S.variants
      : r === 'brands' ? [{ id: 1, slug: 'vanquish', name_en: 'Vanquish', name_ar: 'فانكويش', active: 1, has_logo: true, sort: 0 }, { id: 2, slug: 'nike', name_en: 'Nike', name_ar: 'نايكي', active: 1, has_logo: false, sort: 1 }]
      : r === 'stats' ? {} : r === 'content' ? {} : r === 'google_status' ? { connected: false } : r === 'mfa_status' ? { enabled: false } : r === 'passcode_info' ? { set: false } : []
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  })
  await page.goto(srv.base + '/backends')
  await page.waitForSelector('.admin-sidebar__nav .admin-nav-item', { state: 'attached', timeout: 20000 })
  await nav(page, 'Catalogue')
  await page.waitForFunction(() => /Every product in the database/i.test(document.body.textContent) && document.querySelectorAll('button').length > 5, null, { timeout: 20000 })
  await sleep(500)
  return { S, page, errs, ctx, close: async () => { await ctx.close(); await srv.close() } }
}
const nav = (page, label) => page.evaluate((x) => { const b = [...document.querySelectorAll('.admin-sidebar__nav .admin-nav-item')].find((q) => q.textContent.trim() === x); if (b) b.click(); return !!b }, label)
// the visible Edit button of the row that shows this web name (the table on a desktop, the card list on a phone)
async function openEditor(t, slug) {
  const ok = await t.page.evaluate((s) => {
    const rows = [...document.querySelectorAll('tr, article.m-row')].filter((r) => r.getClientRects().length && [...r.querySelectorAll('td, p, span')].some((n) => n.textContent.trim() === s))
    const b = rows.length && [...rows[0].querySelectorAll('button')].find((x) => /^Edit( product)?$/.test(x.textContent.trim()))
    if (b) { b.setAttribute('data-test-opener', s); b.click() }
    return !!b
  }, slug)
  if (!ok) return false
  try { await t.page.waitForSelector('form.admin-editor-modal[data-spe-on]', { timeout: 5000 }) } catch (e) { return false }
  await sleep(250)
  return true
}
async function openNew(t) {
  await t.page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Add a product' && x.getClientRects().length); if (b) { b.setAttribute('data-test-opener', 'new'); b.click() } })
  await t.page.waitForSelector('form.admin-editor-modal[data-spe-on]', { timeout: 5000 })
  await sleep(250)
}
// a compiled box by its label words
const box = (t, label) => t.page.evaluateHandle((l) => { const s = [...document.querySelectorAll('form.admin-editor-modal label > span')].find((x) => x.textContent.trim() === l); return s && s.parentNode.querySelector('input, textarea, select') }, label)
async function fill(t, label, value) { const h = await box(t, label); await h.asElement().fill(value); await sleep(120) }
const posts = (t) => t.S.posts.filter((p) => p.r === 'product_save')
// Save as the owner presses it (button.click() runs the browser's own validation, like a pointer click); true when a request went out
async function save(t) {
  const before = posts(t).length
  await t.page.evaluate(() => document.querySelector('form.admin-editor-modal .admin-editor-actions button[type="submit"]').click())
  await sleep(700)
  return posts(t).length > before
}
const F = (t) => t.page.evaluate(() => {
  const f = document.querySelector('form.admin-editor-modal'); if (!f) return null
  const q = (s) => f.querySelector(s), all = (s) => [...f.querySelectorAll(s)]
  const lab = (l) => { const s = [...f.querySelectorAll('label > span')].find((x) => x.textContent.trim() === l); return s && s.parentNode.querySelector('input, textarea, select') }
  const sw = q('.spe-listed'), ov = f.parentElement
  return {
    role: ov.getAttribute('role'), modal: ov.getAttribute('aria-modal'), labelledby: ov.getAttribute('aria-labelledby'), title: (document.getElementById(ov.getAttribute('aria-labelledby') || 'x') || {}).textContent,
    active: document.activeElement === document.body ? 'body' : (document.activeElement.id || document.activeElement.tagName) + '|' + (document.activeElement.getAttribute('data-test-opener') || '') + '|' + document.activeElement.textContent.trim().slice(0, 30),
    sw: sw && { checked: sw.getAttribute('aria-checked'), role: sw.getAttribute('role'), text: sw.textContent.trim(), h: Math.round(sw.getBoundingClientRect().height), w: Math.round(sw.getBoundingClientRect().width) },
    pillShown: all('.admin-editor-status').some((n) => getComputedStyle(n).display !== 'none'),
    box: !!(lab('Name (English)') && [...f.querySelectorAll(':scope > label input[type="checkbox"]')][0] && [...f.querySelectorAll(':scope > label input[type="checkbox"]')][0].checked),
    band: (() => { const b = q('.spe-band'); return b && !b.hidden ? { text: b.textContent, tone: b.getAttribute('data-tone'), btn: !!b.querySelector('button') } : null })(),
    onHint: (() => { const h = q('#spe-onhint'); const cb = [...f.querySelectorAll(':scope > label input[type="checkbox"]')][0]; return h && cb && (cb.getAttribute('aria-describedby') || '').includes('spe-onhint') ? h.textContent : '' })(),
    cntEn: (q('#spe-cnt-en') || {}).textContent, cntEnState: q('#spe-cnt-en') && q('#spe-cnt-en').getAttribute('data-state'),
    descEnMsg: lab('Description (English)').validationMessage,
    slugNote: (() => { const n = q('#spe-slugnote'); return n && !n.hidden ? { text: n.textContent, tone: n.getAttribute('data-tone') } : null })(),
    slugMsg: lab('Web name').validationMessage, slug: lab('Web name').value,
    cats: all('#spe-cats option').map((o) => o.value), catList: lab('Category').getAttribute('list'),
    catNote: (() => { const n = q('#spe-catnote'); return n && !n.hidden ? n.textContent : '' })(),
    priceNote: (() => { const n = q('#spe-pricenote'); return n && !n.hidden ? n.textContent : '' })(), saleMsg: lab('Sale price (KWD)').validationMessage,
    linkNote: (() => { const n = q('#spe-linknote'); return n && !n.hidden ? n.textContent : '' })(), imageMsg: lab('Main image path').validationMessage,
    sortStep: lab('Featured order').getAttribute('step'), sortMax: lab('Featured order').getAttribute('max'), sortValid: lab('Featured order').validity.valid,
    kwFrom: q('#spe-dfrom') && q('#spe-dfrom').value, kwTo: q('#spe-dto') && q('#spe-dto').value, kwOff: q('#spe-dfrom') && q('#spe-dfrom').disabled,
    utcFrom: lab('Sale starts').value, utcTo: lab('Sale ends').value,
    utcShown: [lab('Sale starts'), lab('Sale ends')].some((n) => n.getClientRects().length > 0),
    dStat: (q('#spe-dstat') || {}).textContent, dTone: q('#spe-dstat') && q('#spe-dstat').getAttribute('data-tone'), dHint: (q('#spe-dhint') || {}).textContent, kwToMsg: q('#spe-dto') && q('#spe-dto').validationMessage,
    errHelp: (() => { const n = q('.spe-errhelp'); return n ? { text: n.textContent, btn: !!n.querySelector('button') } : null })(),
    valid: f.checkValidity(),
    // what this block draws stays inside the form's box (the compiled header and action row already stick out 4 px at 1280 with no add-on at all)
    overflow: (() => { const r = f.getBoundingClientRect(), right = r.left + f.clientLeft + f.clientWidth; let worst = 0; for (const n of f.querySelectorAll('[data-spe]')) { if (!n.getClientRects().length) continue; const b = n.getBoundingClientRect(); worst = Math.max(worst, b.right - right, r.left + f.clientLeft - b.left) } return Math.round(worst) })(),
    dir: (q('.spe-band') || q('#spe-cnt-en') || {}).getAttribute && (q('#spe-cnt-en').getAttribute('dir') || ''),
  }
})
async function scen(opts, fn) { const t = await start(opts); try { return await fn(t) } finally { await t.close() } }

// ===================================================================================================== 1. opening, the switch, the band
head('Opening: a dialog, focus, the listed switch, the band')
{
  await scen({}, async (t) => {
    is(await openEditor(t, 'vanquish-tee-white'), 'the editor opens on the real compiled Catalogue (and the block finds it)')
    let f = await F(t)
    is(f.role === 'dialog' && f.modal === 'true' && f.title === 'Edit product', 'the modal is a dialog named by its title', JSON.stringify([f.role, f.modal, f.title]))
    is(/^spe-title\|/.test(f.active), 'focus moved into the dialog (its title)', f.active)
    is(f.sw && f.sw.role === 'switch' && f.sw.checked === 'true' && f.sw.text === 'Listed in the shop' && f.sw.h >= 44, 'the listed switch: role switch, on, says "Listed in the shop", 44 px tall', JSON.stringify(f.sw))
    is(!f.pillShown, 'the compiled "On sale" pill is hidden (the switch says it)')
    is(f.band && /no photo, no size \(SKU\) in Inventory/.test(f.band.text) && f.band.btn, 'the band says why the shop hides this switched-on product, with "Go to photos"', JSON.stringify(f.band))
    is(/"On sale" means listed in the shop/.test(f.onHint), 'the bottom "On sale" box says what it means (and the box is described by it)', f.onHint)
    await t.page.click('.spe-band button'); await sleep(400)
    is(await t.page.evaluate(() => document.activeElement === [...document.querySelectorAll('form.admin-editor-modal label > span')].find((s) => s.textContent.trim() === 'Main image path').parentNode.querySelector('input')), '"Go to photos" puts the caret in Main image path')
    // the switch presses the compiled box: the saved `active` follows
    await t.page.click('.spe-listed'); await sleep(250)
    f = await F(t)
    is(f.sw.checked === 'false' && !f.box && !f.band, 'pressing the switch turns the compiled box off (and the hidden band goes: it is not about an off product)', JSON.stringify([f.sw.checked, f.box, !!f.band]))
    await t.page.keyboard.press('Control+s'); await sleep(800)
    const p = posts(t).at(-1)
    is(p && (p.b.active === false || p.b.active === 0 || p.b.active === '0'), 'Ctrl+S saves, and the product goes out switched off', JSON.stringify(p && p.b.active))
    is(t.errs.length === 0, 'no page errors', t.errs.join(' | '))
  })
  await scen({}, async (t) => {
    await openEditor(t, 'air-max-90')
    const f = await F(t)
    is(f.band === null, 'a listed product gets no band')
  })
  await scen({}, async (t) => {
    await openEditor(t, 'hidden-cap')
    let f = await F(t)
    is(f.sw.checked === 'false' && f.band === null, 'a switched-off product: no band while it stays off')
    await t.page.click('.spe-listed'); await sleep(250)
    f = await F(t)
    is(f.band && /After you save, shoppers will still not see this product: no photo/.test(f.band.text), 'switching it ON here: told that the shop will still hide it (no photo)', JSON.stringify(f.band))
    await t.page.evaluate(() => document.querySelector('.admin-editor-actions button[type="button"]').click()); await sleep(300)
    const c = await t.page.evaluate(() => (document.querySelector('.spe-cf') || {}).textContent || '')
    is(/You changed: Listed in the shop\./.test(c), 'the discard question names the switch as the owner sees it ("Listed in the shop", not "On sale")', c)
  })
  await scen({}, async (t) => {
    await t.page.keyboard.press('Escape')   // nothing open: the key does nothing
    await openNew(t)
    const f = await F(t)
    is(f.band && f.band.tone === 'info' && /a photo and at least one size/.test(f.band.text), 'a new product is told what the shop needs to list it', JSON.stringify(f.band))
    is(/^INPUT\|/.test(f.active) && await t.page.evaluate(() => document.activeElement === [...document.querySelectorAll('form.admin-editor-modal label > span')].find((s) => s.textContent.trim() === 'Name (English)').parentNode.querySelector('input')), 'a new product: the caret starts in Name (English)', f.active)
  })
}

// ===================================================================================================== 1b. no sale price
head('A product with no sale price saves (the compiled form read null as 0)')
{
  await scen({}, async (t) => {
    await openEditor(t, 'vanquish-tee-white')
    is(await save(t), 'Save with nothing changed: the request goes out (the compiled form alone refuses: "Enter a sale price greater than 0.000 KWD")')
    const b = (posts(t).at(-1) || {}).b || {}
    is(b.sale_price === null && b.sale_starts_at === null && b.sale_ends_at === null && b.active === 1, 'and it carries no sale price, no sale dates, the product still switched on', JSON.stringify([b.sale_price, b.sale_starts_at, b.sale_ends_at, b.active]))
  })
}

// ===================================================================================================== 2. descriptions
head('Descriptions: the 280-character rule of product_save')
{
  await scen({}, async (t) => {
    await openEditor(t, 'vanquish-tee-white')
    let f = await F(t)
    is(f.cntEn === '16 / 280 characters' && f.cntEnState === 'ok', 'a counter under the English description', f.cntEn)
    await fill(t, 'Description (English)', 'x'.repeat(300))
    f = await F(t)
    is(f.cntEnState === 'bad' && /20 too many/.test(f.cntEn) && /280 characters or less/.test(f.descEnMsg), 'over 280: the counter says how many too many, and the box is invalid', f.cntEn + ' / ' + f.descEnMsg)
    is(!(await save(t)), 'Save stops at the box: no request reaches product_save')
    await fill(t, 'Description (English)', '😀'.repeat(280))
    f = await F(t)
    is(f.cntEn === '280 / 280 characters' && !f.descEnMsg, 'an emoji is one character, as PHP mb_strlen counts (280 emoji pass)', f.cntEn)
    await fill(t, 'Description (English)', '  short  ')
    is(await save(t), 'a short description saves')
  })
  await scen({}, async (t) => {
    await openEditor(t, 'long-desc-hoodie')
    let f = await F(t)
    is(f.cntEnState === 'kept' && /saved before the 280 limit/.test(f.cntEn) && !f.descEnMsg, 'a long description saved earlier and left alone: told, not refused (the server passes it unchanged)', f.cntEn)
    await fill(t, 'Sale price (KWD)', '20')
    is(await save(t), 'an unrelated edit of that product saves')
  })
  await scen({}, async (t) => {
    await openEditor(t, 'long-desc-hoodie')
    await fill(t, 'Description (English)', LONG + '!')
    const f = await F(t)
    is(f.cntEnState === 'bad' && !(await save(t)), 'the same long text, once edited, must come down to 280', f.cntEn)
  })
}

// ===================================================================================================== 3. web name and category
head('Web name and category')
{
  await scen({}, async (t) => {
    await openEditor(t, 'vanquish-tee-white')
    let f = await F(t)
    is(f.cats.join('|') === 'tops|shoes|caps|men tops' && f.catList === 'spe-cats', 'the category box suggests the categories the catalogue uses, most used first', f.cats.join('|'))
    is(f.slugNote === null, 'no web-name note while it is unchanged')
    await fill(t, 'Web name', 'vanquish-tee-white-2')
    f = await F(t)
    is(f.slugNote && f.slugNote.tone === 'warn' && /from \/product\/vanquish-tee-white to \/product\/vanquish-tee-white-2/.test(f.slugNote.text), 'changing it warns: the old address and the new one', JSON.stringify(f.slugNote))
    is(!/the shop will hide the product/.test(f.slugNote.text), 'no "photo found by the web name" sentence for a product that has no photo at all (hidden_reasons has "photo")')
    is(await t.page.evaluate(() => document.querySelector('#spe-slugnote button').textContent) === 'Keep /product/vanquish-tee-white', 'the note offers the old web name back')
    await t.page.click('#spe-slugnote button'); await sleep(200)
    f = await F(t)
    is(f.slug === 'vanquish-tee-white' && f.slugNote === null, '"Keep /product/..." puts the old web name back', f.slug)
    await fill(t, 'Web name', 'Air Max 90')
    f = await F(t)
    is(/already uses the web name air-max-90/.test(f.slugMsg) && f.slugNote && f.slugNote.tone === 'bad', 'another product\'s web name (as the form sends it, air-max-90): invalid', f.slugMsg)
    is(!(await save(t)), 'and Save stops there')
    await fill(t, 'Web name', '')
    await fill(t, 'Name (English)', 'A very long English product name that goes on and on well past the eighty characters a web name may have')
    f = await F(t)
    is(/at most 80 characters/.test(f.slugMsg), 'an empty web name made from a long English name is over 80: invalid', f.slugMsg)
    await fill(t, 'Name (English)', 'قميص')
    f = await F(t)
    is(/English letters or numbers/.test(f.slugMsg), 'an English name with no Latin letter makes no web name: invalid', f.slugMsg)
    await fill(t, 'Name (English)', 'Vanquish Tee White'); await fill(t, 'Web name', 'vanquish-tee-white')
    await fill(t, 'Category', 'Mens')
    f = await F(t)
    is(/New category: no product uses "Mens"/.test(f.catNote), 'a new category word is pointed out', f.catNote)
    await fill(t, 'Category', 'SHOES')
    f = await F(t)
    is(f.catNote === '', 'a known one in other letters is not (the database matches it without case)')
    await fill(t, 'Category', 'Mén Tops  ')
    f = await F(t)
    is(f.catNote === '', 'nor one with an accent and trailing spaces (the column\'s collation ignores both)', f.catNote)
    await fill(t, 'Category', 'men  tops')
    f = await F(t)
    is(/New category: no product uses "men  tops"/.test(f.catNote), 'two spaces inside the word ARE a new category (the collation counts them)', f.catNote)
    await fill(t, 'Category', 'tops')
  })
  await scen({}, async (t) => {
    await openEditor(t, 'air-max')
    await fill(t, 'Web name', 'air-max-classic')
    const f = await F(t)
    is(f.slugNote && /\(air-max\.jpg and so on; no main image path is set\), so the shop will hide the product until a photo is set below/.test(f.slugNote.text), 'a product whose photo is a file named after its web name: renaming it warns that the shop will hide it', JSON.stringify(f.slugNote))
    await fill(t, 'Main image path', '/images/products/air-max.jpg')
    is(!/the shop will hide the product/.test((await F(t)).slugNote.text), 'and the warning goes once a main image path is given in the same edit')
  })
}

// ===================================================================================================== 4. prices, image paths, featured order
head('Prices, image paths, featured order')
{
  await scen({}, async (t) => {
    await openEditor(t, 'vanquish-tee-white')
    await fill(t, 'Sale price (KWD)', '9.500')
    let f = await F(t)
    is(/lower than the regular price \(9\.500 KWD\)/.test(f.priceNote) && /lower than the regular price/.test(f.saleMsg), 'a sale price equal to the regular price: a line under it, and the box is invalid', f.priceNote)
    is(!(await save(t)), 'Save stops at the sale price')
    await fill(t, 'Sale price (KWD)', '8')
    f = await F(t)
    is(f.priceNote === '' && !f.saleMsg, 'a lower sale price is fine')
    await fill(t, 'Main image path', '/images/products/my photo.jpg')
    f = await F(t)
    is(/no spaces/.test(f.linkNote) && f.imageMsg, 'an image path with a space: a line under it and invalid (the server pattern)', f.linkNote)
    is(!(await save(t)), 'Save stops at the path')
    await fill(t, 'Main image path', '/images/products/vanquish-tee-white.jpg')
    f = await F(t)
    is(f.sortStep === '1' && f.sortMax === '100000', 'featured order takes whole numbers 0-100000 (step 1, max 100000)')
    await fill(t, 'Featured order', '1.5')
    f = await F(t)
    is(!f.sortValid && !(await save(t)), 'featured order 1.5: Save stops (the server answers invalid_featured_sort)')
    await fill(t, 'Featured order', '5.0')
    f = await F(t)
    is(f.sortValid, 'featured order 5.0 is fine: the form sends the number 5')
    is(await save(t), 'with every box right, Save sends the product')
    is(posts(t).at(-1).b.featured_sort === 5, 'and featured_sort goes out as the whole number 5', JSON.stringify(posts(t).at(-1).b.featured_sort))
  })
}

// ===================================================================================================== 5. sale dates in Kuwait time
head('Sale dates in Kuwait time')
{
  await scen({}, async (t) => {
    await openEditor(t, 'air-max-90')
    let f = await F(t)
    is(f.kwFrom === '2026-11-01T03:00' && f.kwTo === '2026-12-01T02:59', 'stored UTC dates show in Kuwait time (3 hours later)', f.kwFrom + ' ' + f.kwTo)
    is(!f.utcShown, 'the compiled UTC boxes are hidden')
    is(f.dTone === 'warn' && /This sale ended Tue, 1 Dec 2026, 02:59/.test(f.dStat), 'a sale that ended says so, in Kuwait time', f.dStat)
    await t.page.fill('#spe-dfrom', '2026-12-10T18:00'); await sleep(150)
    await t.page.fill('#spe-dto', '2026-12-09T18:00'); await sleep(150)
    f = await F(t)
    is(f.utcFrom === '2026-12-10T15:00', 'a start typed at 18:00 Kuwait goes into the form as 15:00 UTC', f.utcFrom)
    is(f.dTone === 'bad' && /end after it starts/.test(f.kwToMsg), 'an end before the start: said, and the end box is invalid', f.dStat)
    is(!(await save(t)), 'Save stops at the end date')
    await t.page.fill('#spe-dto', '2026-12-12T23:59'); await sleep(150)
    f = await F(t)
    is(f.dTone === 'ok' && /Scheduled: the sale runs from Thu, 10 Dec 2026, 18:00 to Sat, 12 Dec 2026, 23:59/.test(f.dStat), 'a future window: scheduled, both ends in Kuwait time', f.dStat)
    is(await save(t), 'Save sends it')
    const b = posts(t).at(-1).b
    is(b.sale_starts_at === '2026-12-10T15:00' && b.sale_ends_at === '2026-12-12T20:59', 'the server receives UTC: 15:00 and 20:59', JSON.stringify([b.sale_starts_at, b.sale_ends_at]))
  })
  await scen({}, async (t) => {
    await openEditor(t, 'air-max-90')
    await t.page.click('#spe-dates-clear').catch(() => t.page.click('.spe-clear')); await sleep(200)
    let f = await F(t)
    is(f.kwFrom === '' && f.kwTo === '' && f.utcFrom === '' && f.utcTo === '' && /No dates/.test(f.dStat), 'Clear dates empties both (and the form\'s)', JSON.stringify([f.utcFrom, f.utcTo, f.dStat]))
    await fill(t, 'Sale price (KWD)', '')
    f = await F(t)
    is(f.kwOff && /Add a sale price first/.test(f.dHint), 'no sale price: the dates are off and say why', f.dHint)
  })
  await scen({}, async (t) => {
    await openEditor(t, 'evening-tee')
    await t.page.fill('#spe-dfrom', '2026-12-10T17:00'); await sleep(200)
    const f = await F(t)
    is(f.dTone === 'ok' && f.kwTo === '2026-12-10T23:59', 'a one-evening sale stored in the database format: only its start is moved (to 17:00 Kuwait)', f.dStat)
    is(await save(t), 'Save sends it (the compiled form compared "2026-12-10 20:59:00" with "2026-12-10T14:00" as text and refused it)')
    const b = (posts(t).at(-1) || {}).b || {}
    is(b.sale_starts_at === '2026-12-10T14:00' && b.sale_ends_at === '2026-12-10T20:59', 'both dates go out in one format, the end unchanged', JSON.stringify([b.sale_starts_at, b.sale_ends_at]))
    is(await t.page.evaluate(() => !document.querySelector('form.admin-editor-modal .admin-notice--error')), 'no "Not saved" notice')
  })
  await scen({}, async (t) => {
    await openEditor(t, 'air-max')
    const f = await F(t)
    is(f.kwFrom === '2026-12-10T18:00' && f.dTone === 'ok' && /Scheduled: the sale starts Thu, 10 Dec 2026, 18:00/.test(f.dStat), 'a start with no end: scheduled', f.dStat)
  })
}

// ===================================================================================================== 6. a refused Save
head('A refused Save is shown and explained')
{
  await scen({ save: { status: 400, body: { error: 'too_long_category' } } }, async (t) => {
    await openEditor(t, 'vanquish-tee-white')
    await t.page.evaluate(() => { const f = document.querySelector('form.admin-editor-modal'); f.scrollTop = f.scrollHeight })
    await save(t); await sleep(600)
    const f = await F(t)
    is(f.errHelp && /The category is longer than 40 characters/.test(f.errHelp.text) && f.errHelp.btn, 'a raw token gets a sentence and "Show the field"', JSON.stringify(f.errHelp))
    is(await t.page.evaluate(() => document.querySelector('.spe-errhelp').getAttribute('role') === 'alert'), 'and that sentence is an alert (a screen reader hears it after "Not saved")')
    const seen = await t.page.evaluate(() => { const f = document.querySelector('form.admin-editor-modal'), n = f.querySelector('.admin-notice--error'); const a = f.getBoundingClientRect(), b = n.getBoundingClientRect(); return b.top >= a.top - 1 && b.bottom <= a.bottom + 1 })
    is(seen, 'the "Not saved" notice is brought into view (it is drawn at the top, Save at the bottom)')
    await t.page.click('.spe-errhelp button'); await sleep(400)
    is(await t.page.evaluate(() => document.activeElement === [...document.querySelectorAll('form.admin-editor-modal label > span')].find((s) => s.textContent.trim() === 'Category').parentNode.querySelector('input')), '"Show the field" puts the caret in Category')
  })
  await scen({ save: { status: 400, body: { error: 'slug_taken' } } }, async (t) => {
    await openEditor(t, 'vanquish-tee-white')
    await save(t); await sleep(500)
    const f = await F(t)
    is(f.errHelp === null && await t.page.evaluate(() => /Another product already uses that web name/.test(document.querySelector('form.admin-editor-modal .admin-notice--error').textContent)), 'a token the screen already explains gets nothing more')
  })
}

// ===================================================================================================== 7. unsaved changes
head('Unsaved changes, Escape, Tab, leaving the page')
{
  await scen({}, async (t) => {
    await openEditor(t, 'vanquish-tee-white')
    await t.page.click('.admin-editor-actions button[type="button"]').catch(() => t.page.evaluate(() => document.querySelector('.admin-editor-actions button[type="button"]').click()))
    await sleep(300)
    is(await t.page.evaluate(() => !document.querySelector('form.admin-editor-modal') && !document.querySelector('.spe-cf')), 'no changes: Cancel closes at once, no question')
    is(await t.page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-test-opener') === 'vanquish-tee-white'), 'focus comes back to the Edit button that opened it')
    await openEditor(t, 'vanquish-tee-white')
    await t.page.keyboard.press('Escape'); await sleep(300)
    is(await t.page.evaluate(() => !document.querySelector('form.admin-editor-modal')), 'Escape closes an unchanged editor')
  })
  await scen({}, async (t) => {
    await openEditor(t, 'vanquish-tee-white')
    await fill(t, 'Sale price (KWD)', '8'); await fill(t, 'Description (English)', 'New words.')
    await t.page.evaluate(() => document.querySelector('.admin-editor-actions button[type="button"]').click()); await sleep(300)
    let c = await t.page.evaluate(() => { const d = document.querySelector('.spe-cf'); return d && { text: d.textContent, role: d.getAttribute('role'), focus: document.activeElement.textContent } })
    is(c && c.role === 'alertdialog' && /You changed: Description \(English\), Sale price \(KWD\)\. They are not saved\./.test(c.text) && c.focus === 'Keep editing', 'Cancel with changes asks, names the changed fields, focus on "Keep editing"', JSON.stringify(c))
    await t.page.keyboard.press('Tab'); await t.page.keyboard.press('Tab')
    is(await t.page.evaluate(() => document.activeElement.textContent === 'Keep editing'), 'Tab stays inside the question')
    await t.page.keyboard.press('Escape'); await sleep(200)
    is(await t.page.evaluate(() => !document.querySelector('.spe-cf') && !!document.querySelector('form.admin-editor-modal') && document.activeElement.textContent.trim() === 'Cancel'), 'Escape keeps editing: the form and its changes stay, focus back on Cancel')
    is(await t.page.evaluate(() => [...document.querySelectorAll('form.admin-editor-modal label > span')].find((s) => s.textContent.trim() === 'Sale price (KWD)').parentNode.querySelector('input').value === '8'), 'the change is still there')
    // the close button and Escape take the same road
    await t.page.click('form.admin-editor-modal header button[aria-label="Close"]'); await sleep(250)
    is(await t.page.evaluate(() => !!document.querySelector('.spe-cf')), 'the close button asks too')
    await t.page.click('.spe-cf-keep'); await sleep(150)
    await t.page.focus('#spe-dfrom').catch(() => {})
    await t.page.evaluate(() => [...document.querySelectorAll('form.admin-editor-modal label > span')].find((s) => s.textContent.trim() === 'Name (English)').parentNode.querySelector('input').focus())
    await t.page.keyboard.press('Escape'); await sleep(250)
    is(await t.page.evaluate(() => !!document.querySelector('.spe-cf')), 'Escape in the editor asks too')
    await t.page.click('.spe-cf-drop'); await sleep(400)
    is(await t.page.evaluate(() => !document.querySelector('form.admin-editor-modal') && !document.querySelector('.spe-cf')), '"Discard changes" closes the editor')
    is(posts(t).length === 0, 'and nothing was saved')
    // Tab is kept inside the editor
    await openEditor(t, 'vanquish-tee-white')
    await t.page.keyboard.press('Shift+Tab'); await sleep(100)
    const inside = await t.page.evaluate(() => document.querySelector('form.admin-editor-modal').parentElement.contains(document.activeElement))
    is(inside, 'Shift+Tab from the title stays inside the dialog')
    // leaving the page with a change asks (beforeunload)
    await fill(t, 'Category', 'tops2')
    let asked = false
    t.page.once('dialog', async (d) => { asked = d.type() === 'beforeunload'; await d.dismiss() })
    await t.page.close({ runBeforeUnload: true }); await sleep(600)
    is(asked, 'closing the page with a change asks first (beforeunload)')
  })
}

head('Keys: Escape in a box with a pop-up, Keep editing, Ctrl+S on the Arabic layout, a hidden editor, focus after a save')
{
  await scen({}, async (t) => {
    await openEditor(t, 'vanquish-tee-white')
    await fill(t, 'Name (English)', 'Vanquish Tee White 2')
    // Escape in Category (it has suggestions): the box keeps the key, the editor neither closes nor asks
    await t.page.evaluate(() => [...document.querySelectorAll('form.admin-editor-modal label > span')].find((s) => s.textContent.trim() === 'Category').parentNode.querySelector('input').focus())
    await t.page.keyboard.press('Escape'); await sleep(250)
    is(await t.page.evaluate(() => !!document.querySelector('form.admin-editor-modal') && !document.querySelector('.spe-cf')), 'Escape in Category (a box with suggestions) is left to the box: no question, the editor stays')
    // Escape from a name box with changes: the question; Keep editing brings the caret back to that box
    await t.page.evaluate(() => [...document.querySelectorAll('form.admin-editor-modal label > span')].find((s) => s.textContent.trim() === 'Name (English)').parentNode.querySelector('input').focus())
    await t.page.keyboard.press('Escape'); await sleep(250)
    await t.page.click('.spe-cf-keep'); await sleep(200)
    is(await t.page.evaluate(() => document.activeElement === [...document.querySelectorAll('form.admin-editor-modal label > span')].find((s) => s.textContent.trim() === 'Name (English)').parentNode.querySelector('input')), '"Keep editing" after Escape puts the caret back in the box being typed in (not on Cancel)')
    // Ctrl+S with the Arabic layout: e.key is the Arabic letter, the key is KeyS
    const r = await t.page.evaluate(() => { const ev = new KeyboardEvent('keydown', { key: 'س', code: 'KeyS', keyCode: 83, ctrlKey: true, bubbles: true, cancelable: true }); document.activeElement.dispatchEvent(ev); return ev.defaultPrevented })
    await sleep(800)
    is(r && posts(t).length === 1, 'Ctrl+S with the Arabic keyboard layout saves (and the browser\'s "Save page as" is held back)', JSON.stringify([r, posts(t).length]))
  })
  await scen({ save: { status: 400, body: { error: 'not_in_this_test' } } }, async (t) => {
    await openEditor(t, 'vanquish-tee-white')
    await fill(t, 'Sale price (KWD)', '8')
    await nav(t.page, 'Orders'); await sleep(700)
    const hidden = await t.page.evaluate(() => { const f = document.querySelector('form.admin-editor-modal'); return !!f && f.getClientRects().length === 0 })
    await t.page.evaluate(() => document.body.focus())
    await t.page.keyboard.press('Control+s'); await sleep(700)
    await t.page.keyboard.press('Escape'); await sleep(300)
    is(hidden && posts(t).length === 0 && !(await t.page.evaluate(() => !!document.querySelector('.spe-cf'))), 'an editor left behind on another screen (mounted, hidden) takes no key: Ctrl+S saves nothing, Escape asks nothing', JSON.stringify([hidden, posts(t).length]))
  })
  await scen({}, async (t) => {
    await openEditor(t, 'vanquish-tee-white')
    await fill(t, 'Sale price (KWD)', '8')
    await t.page.keyboard.press('Control+s')
    await t.page.waitForFunction(() => !document.querySelector('form.admin-editor-modal'), null, { timeout: 5000 }).catch(() => {})
    let ok = false
    for (let i = 0; i < 30 && !ok; i++) { await sleep(200); ok = await t.page.evaluate(() => { const a = document.activeElement, r = a && a.closest('tr, article.m-row'); return !!r && /^Edit( product)?$/.test(a.textContent.trim()) && [...r.querySelectorAll('td, p, span')].some((n) => n.textContent.trim() === 'vanquish-tee-white') }) }
    is(ok, 'after a successful save (the list is drawn again) focus lands on the saved product\'s new Edit button', await t.page.evaluate(() => document.activeElement.tagName + ' ' + document.activeElement.textContent.trim().slice(0, 30)))
  })
  await scen({}, async (t) => {
    await openEditor(t, 'vanquish-tee-white')
    const live = await t.page.evaluate(() => ['#spe-cnt-en', '#spe-slugnote', '#spe-dstat'].map((s) => { const n = document.querySelector(s); return n && n.getAttribute('aria-live') }))
    is(live.every((x) => x === null), 'the counters, the web-name note and the sale line are not live regions (they changed with every key)', JSON.stringify(live))
    const undo0 = await t.page.evaluate(() => document.querySelector('#spe-slugnote button').textContent)
    is(undo0 === '', 'the hidden web-name note gives the box no words ("Keep /product/..." only while it shows)', JSON.stringify(undo0))
    await fill(t, 'Description (English)', 'x'.repeat(279)); await sleep(150)
    await fill(t, 'Description (English)', 'x'.repeat(281)); await sleep(300)
    const said = await t.page.evaluate(() => document.querySelector('form.admin-editor-modal .spe-sr[role="status"]').textContent)
    is(/Shorten this description to 280 characters or less \(it has 281\)/.test(said), 'one status voice says it once, when the description goes over 280', said)
  })
  await scen({ lang: 'ar' }, async (t) => {
    await openEditor(t, 'vanquish-tee-white')
    await fill(t, 'Web name', 'vanquish-new')
    const txt = await t.page.evaluate(() => document.querySelector('#spe-slugnote .spe-ntext').textContent)
    is(txt.includes('\u2066/product/vanquish-tee-white\u2069') && txt.includes('\u2066/product/vanquish-new\u2069'), 'Arabic: each path is one left-to-right unit (the "/" stays at its start)', JSON.stringify(txt.slice(0, 80)))
  })
}

// ===================================================================================================== 8. writes nothing, Brands left alone
head('The block writes nothing, and leaves other editors alone')
{
  await scen({}, async (t) => {
    await openEditor(t, 'air-max-90')
    await fill(t, 'Description (English)', 'x'.repeat(400)); await fill(t, 'Web name', 'whatever')
    await t.page.evaluate(() => document.querySelector('.admin-editor-actions button[type="button"]').click()); await sleep(200)
    await t.page.click('.spe-cf-drop'); await sleep(300)
    const own = t.S.calls.filter((c) => c.m !== 'GET')
    is(own.length === 0, 'no request other than GET while editing, asking and discarding', JSON.stringify(own))
    await nav(t.page, 'Brands'); await sleep(900)
    await t.page.evaluate(() => { const b = [...document.querySelectorAll('button')].find((x) => /^(Add a brand|New brand)$/.test(x.textContent.trim()) && x.getClientRects().length); if (b) b.click() }); await sleep(600)
    const brand = await t.page.evaluate(() => { const f = document.querySelector('form.admin-brand-editor'); return f ? { on: f.hasAttribute('data-spe-on'), nodes: f.querySelectorAll('[data-spe]').length } : null })
    is(brand !== null && !brand.on && brand.nodes === 0, 'the Brands editor (the same modal class) is not touched', JSON.stringify(brand))
    is(t.errs.length === 0, 'no page errors', t.errs.join(' | '))
  })
}

// ===================================================================================================== 9. Arabic, phone, dark, contrast
head('Arabic, a phone, dark: words, layout, contrast')
const CONTRAST = () => {
  const rgb = (c) => { const cv = document.createElement('canvas'); cv.width = cv.height = 1; const x = cv.getContext('2d'); x.fillStyle = '#000'; x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data] }
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const bgOf = (n) => { for (let e = n; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c[3] > 200) return c } return [255, 255, 255, 255] }
  const out = []
  for (const n of document.querySelectorAll('form.admin-editor-modal [data-spe], .spe-cf [data-spe]')) {
    if (!n.getClientRects().length || !n.childNodes.length || ![...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) continue
    const fg = rgb(getComputedStyle(n).color), bg = bgOf(n), a = lum(fg), b = lum(bg)
    out.push({ cls: n.className, ratio: Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100 })
  }
  return out
}
for (const [w, lang, dark] of [[1280, 'en', false], [1280, 'en', true], [390, 'ar', false], [390, 'ar', true]]) {
  await scen({ w, lang, dark }, async (t) => {
    await openEditor(t, 'vanquish-tee-white')
    await fill(t, 'Web name', 'vanquish-new'); await fill(t, 'Description (English)', 'x'.repeat(290)); await fill(t, 'Sale price (KWD)', '12'); await fill(t, 'Category', 'newcat')
    const f = await F(t)
    const tag = `${w} ${lang}${dark ? ' dark' : ''}`
    if (lang === 'ar') is(/زيادة 10/.test(f.cntEn) && f.dir === 'rtl' && /تغيير اسم الرابط/.test(f.slugNote.text) && f.sw.text === 'معروض في المتجر', `${tag}: the words are Arabic and read right to left`, f.cntEn)
    is(f.overflow <= 0, `${tag}: nothing this block draws sticks out of the editor (no sideways scroll of its own)`, String(f.overflow))
    const low = (await t.page.evaluate(CONTRAST)).filter((c) => c.ratio < 4.5)
    is(low.length === 0, `${tag}: every word this block draws reads at 4.5:1 or more`, JSON.stringify(low))
    is(t.errs.length === 0, `${tag}: no page errors`, t.errs.join(' | '))
  })
}

// ===================================================================================================== 9b. item codes (SKU-SHOW-1220)
head('Item codes of a product: read only, its own sizes, read once per visit')
const VARIANTS = () => [
  { sku: 'AIRMAX90-M', slug: 'air-max-90', size: 'M', stock: 4, cost_aed: null },
  { sku: 'AIRMAX90-S', slug: 'air-max-90', size: 'S', stock: 0, cost_aed: null },
  { sku: 'VANTEE-M', slug: 'vanquish-tee-white', size: 'M', stock: 9, cost_aed: null },
]
const codesOf = (t) => t.page.evaluate(() => {
  const s = document.querySelector('form.admin-editor-modal .spe-codes')
  if (!s) return null
  return { hidden: s.hidden, text: s.textContent, codes: [...s.querySelectorAll('li code')].map((c) => c.textContent),
    sizes: [...s.querySelectorAll('li .spe-size')].map((c) => c.textContent), stock: [...s.querySelectorAll('li .spe-stock')].map((c) => c.textContent),
    controls: s.querySelectorAll('input, textarea, select, button').length }
})
{
  await scen({ variants: VARIANTS() }, async (t) => {
    await openEditor(t, 'air-max-90')
    await sleep(300)
    const c = await codesOf(t)
    is(c && !c.hidden && JSON.stringify(c.codes) === JSON.stringify(['AIRMAX90-S', 'AIRMAX90-M']), 'the item codes of this product are listed, its sizes in order (S before M)', JSON.stringify(c))
    is(c && !c.text.includes('VANTEE-M'), "another product's item code is not listed", c && c.text)
    is(c && JSON.stringify(c.stock) === JSON.stringify(['Stock 0', 'Stock 4']), 'each size shows its count', JSON.stringify(c && c.stock))
    is(c && c.controls === 0, 'the list has no box or button: nothing in it can change a code', String(c && c.controls))
    // (the Catalogue screen's other blocks read the same route too, so the check is on the reopening: it adds no read)
    const reads = () => t.S.calls.filter((x) => x.r === 'variants').length
    const first = reads()
    await t.page.evaluate(() => document.querySelector('.admin-editor-actions button[type="button"]').click()); await sleep(200)
    await openEditor(t, 'air-max-90'); await sleep(300)
    const c2 = await codesOf(t)
    is(reads() === first && c2 && JSON.stringify(c2.codes) === JSON.stringify(['AIRMAX90-S', 'AIRMAX90-M']), 'a second opening within 20 seconds uses the list already read (no new read)', `${first} then ${reads()}`)
    is(t.errs.length === 0, 'no page errors', t.errs.join(' | '))
  })
  await scen({ variants: VARIANTS() }, async (t) => {
    await openNew(t); await sleep(300)
    const c = await codesOf(t)
    is(c === null || c.hidden === true, 'a new product (no sizes yet) gets no item-code list', JSON.stringify(c))
  })
  await scen({ variantsStatus: 500 }, async (t) => {
    await openEditor(t, 'air-max-90'); await sleep(400)
    const c = await codesOf(t)
    is(c && !c.hidden && /could not be read \(http 500\)/.test(c.text), 'when the list cannot be read the editor says so and changes nothing', c && c.text)
  })
  await scen({ lang: 'ar', w: 390, variants: VARIANTS() }, async (t) => {
    await openEditor(t, 'air-max-90'); await sleep(300)
    const c = await codesOf(t)
    is(c && /رموز الأصناف/.test(c.text) && c.codes.length === 2, 'Arabic on a phone: the heading and both codes show', c && c.text.slice(0, 90))
  })
  await scen({ variants: VARIANTS() }, async (t) => {
    await openEditor(t, 'air-max-90'); await sleep(300)
    await fill(t, 'Sale price (KWD)', '30')
    await save(t); await sleep(400)
    const p = posts(t)[0]
    is(!!p && !('sku' in p.b) && !JSON.stringify(p.b).includes('AIRMAX90'), 'saving the product sends no item code', p ? Object.keys(p.b).join(',') : 'no save went out')
  })
}

// ===================================================================================================== 10. mutations
head('MUTATIONS: each rule cut, its check goes red')
const mutate = (from, to) => {
  const n = BLOCK.split(from).length - 1
  if (n !== 1) return null
  return SRC.slice(0, B0) + BLOCK.replace(from, to) + SRC.slice(B1)
}
const MUTANTS = [
  ['category matched after squeezing its spaces', "var typed = phpTrim(F.cat.value), isNewCat = typed && !count[catKey(typed)]", "var typed = phpTrim(F.cat.value), isNewCat = typed && !count[catKey(typed.replace(/ +/g, ' '))]", async (js) => scen({ js }, async (t) => { await openEditor(t, 'vanquish-tee-white'); await fill(t, 'Category', 'men  tops'); return (await F(t)).catNote === '' })],
  ['featured order read as typed text', 'invalid(F.sort, sv !== \'\' && !(Number.isInteger(sn) && sn >= 0 && sn <= SORT_MAX)', "invalid(F.sort, sv !== '' && !(/^\\d{1,6}$/.test(sv) && sn <= SORT_MAX)", async (js) => scen({ js }, async (t) => { await openEditor(t, 'vanquish-tee-white'); await fill(t, 'Featured order', '5.0'); return !(await F(t)).sortValid })],
  ['dates left in the database format', ";['from', 'to'].forEach(function (k) { var ms = parseDT(F[k].value); if (ms != null) { setValue(F[k], ''); setValue(F[k], fmtDT(ms)) } })", '', async (js) => scen({ js }, async (t) => { await openEditor(t, 'evening-tee'); await t.page.fill('#spe-dfrom', '2026-12-10T17:00'); await sleep(200); return !(await save(t)) })],
  ['Ctrl+S by the letter only', "(k === 's' || k === 'S' || (!/^[A-Za-z]$/.test(k) && (e.code === 'KeyS' || e.keyCode === 83)))", "(k === 's' || k === 'S')", async (js) => scen({ js }, async (t) => { await openEditor(t, 'vanquish-tee-white'); await fill(t, 'Sale price (KWD)', '8'); await t.page.evaluate(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'س', code: 'KeyS', keyCode: 83, ctrlKey: true, bubbles: true, cancelable: true }))); await sleep(700); return posts(t).length === 0 })],
  ['no focus after a save', ';[150, 500, 1200, 2500, 5000].forEach(function (ms) { setTimeout(refocus, ms) })', '', async (js) => scen({ js }, async (t) => { await openEditor(t, 'vanquish-tee-white'); await fill(t, 'Sale price (KWD)', '8'); await t.page.keyboard.press('Control+s'); await sleep(3000); return !(await t.page.evaluate(() => /^Edit( product)?$/.test(document.activeElement.textContent.trim()))) })],
  ['Escape taken from a box with a pop-up', "if (tag === 'SELECT' || (tag === 'INPUT' && (tg.hasAttribute('list') || /^(date|datetime-local|time|month|week)$/.test(tg.type)))) return", '', async (js) => scen({ js }, async (t) => { await openEditor(t, 'vanquish-tee-white'); await t.page.evaluate(() => [...document.querySelectorAll('form.admin-editor-modal label > span')].find((s) => s.textContent.trim() === 'Category').parentNode.querySelector('input').focus()); await t.page.keyboard.press('Escape'); await sleep(300); return !(await t.page.evaluate(() => !!document.querySelector('form.admin-editor-modal'))) })],
  ['no warning when switching on a hidden product', "else if (on && row && Array.isArray(row.hidden_reasons) && row.hidden_reasons.length) {", "else if (on && row && Number(row.active) === 1 && Array.isArray(row.hidden_reasons) && row.hidden_reasons.length) {", async (js) => scen({ js }, async (t) => { await openEditor(t, 'hidden-cap'); await t.page.click('.spe-listed'); await sleep(250); return (await F(t)).band === null })],
  ['keys taken by a hidden editor', 'if (!E.form.isConnected || !shown(E.form)) return', 'if (!E.form.isConnected) return', async (js) => scen({ js, save: { status: 400, body: { error: 'not_in_this_test' } } }, async (t) => { await openEditor(t, 'vanquish-tee-white'); await fill(t, 'Sale price (KWD)', '8'); await nav(t.page, 'Orders'); await sleep(700); await t.page.evaluate(() => document.body.focus()); await t.page.keyboard.press('Control+s'); await sleep(700); return posts(t).length > 0 })],
  ['no custom validity (Save is not stopped)', "try { c.setCustomValidity(msg) } catch (e) { /* not a form control */ }", '', async (js) => scen({ js }, async (t) => { await openEditor(t, 'vanquish-tee-white'); await fill(t, 'Description (English)', 'x'.repeat(300)); return await save(t) })],
  ['the empty sale box left as null', "if (F.sale.value === '') { setValue(F.sale, '1'); setValue(F.sale, '') }", '', async (js) => scen({ js }, async (t) => { await openEditor(t, 'vanquish-tee-white'); return !(await save(t)) })],
  ['no Kuwait offset', 'KW = 3 * 3600000', 'KW = 0', async (js) => scen({ js }, async (t) => { await openEditor(t, 'air-max-90'); await t.page.fill('#spe-dfrom', '2026-12-10T18:00'); await sleep(200); return (await F(t)).utcFrom !== '2026-12-10T15:00' })],
  ['no discard question', 'showConfirm(E, b, list)\n', 'return\n', async (js) => scen({ js }, async (t) => { await openEditor(t, 'vanquish-tee-white'); await fill(t, 'Sale price (KWD)', '8'); await t.page.evaluate(() => document.querySelector('.admin-editor-actions button[type="button"]').click()); await sleep(300); return !(await t.page.evaluate(() => !!document.querySelector('.spe-cf'))) })],
  ['no help for a raw token', 'notice.parentNode.insertBefore(help, notice.nextSibling)', 'void help', async (js) => scen({ js, save: { status: 400, body: { error: 'too_long_category' } } }, async (t) => { await openEditor(t, 'vanquish-tee-white'); await save(t); await sleep(500); return (await F(t)).errHelp === null })],
  ['no web-name warning', "if (!E.isNew && E.origSlug && slug && slug !== E.origSlug && !msg) move = true", '', async (js) => scen({ js }, async (t) => { await openEditor(t, 'vanquish-tee-white'); await fill(t, 'Web name', 'vanquish-tee-white-2'); return (await F(t)).slugNote === null })],
  ['a stored long description is refused too', "kept = now === phpTrim(E.origDesc[l])", 'kept = false', async (js) => scen({ js }, async (t) => { await openEditor(t, 'long-desc-hoodie'); await fill(t, 'Sale price (KWD)', '20'); return !(await save(t)) })],
  ['not a dialog', "ov.setAttribute('role', 'dialog'); ", '', async (js) => scen({ js }, async (t) => { await openEditor(t, 'vanquish-tee-white'); return (await F(t)).role !== 'dialog' })],
  ['focus not given back', 'if (!a || a === document.body || !a.isConnected || (E.overlay && !E.overlay.isConnected)) E.opener.focus()', '', async (js) => scen({ js }, async (t) => { await openEditor(t, 'vanquish-tee-white'); await t.page.evaluate(() => document.querySelector('.admin-editor-actions button[type="button"]').click()); await sleep(300); return !(await t.page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-test-opener') === 'vanquish-tee-white')) })],
  ['the switch presses nothing', 'if (S.E && S.E.F.active.isConnected) S.E.F.active.click()', '', async (js) => scen({ js }, async (t) => { await openEditor(t, 'vanquish-tee-white'); await t.page.click('.spe-listed'); await sleep(250); return (await F(t)).box === true })],
  ['no hidden band', "if (rs.length) { bandText =", "if (false) { bandText =", async (js) => scen({ js }, async (t) => { await openEditor(t, 'vanquish-tee-white'); return (await F(t)).band === null })],
  ['the slug is not checked against the catalogue', 'else if (S.rows && slug !== E.origSlug && rowBySlug(slug)) msg', 'else if (false) msg', async (js) => scen({ js }, async (t) => { await openEditor(t, 'vanquish-tee-white'); await fill(t, 'Web name', 'air-max-90'); return await save(t) })],
  ['no image-path rule', "var bad = v !== '' && !LINK.test(v)", 'var bad = false', async (js) => scen({ js }, async (t) => { await openEditor(t, 'vanquish-tee-white'); await fill(t, 'Main image path', '/images/products/my photo.jpg'); return await save(t) })],
  ['dates written as typed (no UTC)', 'var utc = kw === \'\' ? \'\' : (ms == null ? null : fmtDT(ms - KW))', 'var utc = kw', async (js) => scen({ js }, async (t) => { await openEditor(t, 'air-max-90'); await t.page.fill('#spe-dfrom', '2026-12-10T18:00'); await sleep(200); return (await F(t)).utcFrom === '2026-12-10T18:00' })],
  ['another product\'s item codes listed', 'if (r && r.slug === slug && clean(r.sku)) out.push', 'if (r && clean(r.sku)) out.push', async (js) => scen({ js, variants: VARIANTS() }, async (t) => { await openEditor(t, 'air-max-90'); await sleep(300); const c = await codesOf(t); return !!c && c.text.includes('VANTEE-M') })],
  ['sizes not put in order', 'out.sort(function (a, b) { return sizeRank(a.size) - sizeRank(b.size) || (a.sku < b.sku ? -1 : a.sku > b.sku ? 1 : 0) })', '', async (js) => scen({ js, variants: VARIANTS() }, async (t) => { await openEditor(t, 'air-max-90'); await sleep(300); const c = await codesOf(t); return !!c && JSON.stringify(c.codes) !== JSON.stringify(['AIRMAX90-S', 'AIRMAX90-M']) })],
]
for (const [name, from, to, run] of MUTANTS) {
  const js = mutate(from, to)
  if (!js) { is(false, `MUTANT ${name}: its text is in the block exactly once`, from); continue }
  let caught = false
  try { caught = await run(js) } catch (e) { caught = false; console.log('  (mutant run error: ' + e.message.slice(0, 120) + ')') }
  is(caught, `MUTANT ${name}: the check goes red`)
}

await browser.close()
console.log(`\n${pass} ok, ${fail} failed`)
process.exit(fail ? 1 : 0)
