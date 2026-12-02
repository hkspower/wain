// ADMIN CATEGORIES (owner, 2026-12-02: "make catogories setup at backends"; the contract is CATEGORIES-1202.md): the last block of
// public/sporta-admin-brands.js, and its one hook in ADMIN PRODUCT EDITOR 1202 (the Category box suggests the set-up categories),
// proved on the REAL compiled /backends Catalogue screen (the live capture served by scripts/lib/add-to-cart-ux-live.mjs). admin.php is
// answered inside the browser by a small model of the contract's three routes (GET categories, POST categories_save, POST
// categories_move) over a fixed catalogue; nothing reaches a server. The suite SKIPs without the capture (scripts/live-mirror.mjs).
//
//   npm run test:admin-categories        (or: node scripts/admin-categories-test.mjs)
//
// Asserted, in English and Arabic, at 1280 and 390 px, light and dark:
//   - the Catalogue header gets ONE "Categories" button right after Prices (and Fabric), the Prices button's height and the .75rem radius;
//   - the dialog: role dialog, aria-modal, named "Categories", focus inside, one GET; the set-up rows in the owner's order with both names,
//     the web address, "Built-in" on the shop's own four (no Remove for them), product counts, "Show in shop"; the words products carry
//     that are not set up, with Add (refused for a word that cannot be a web address) and Move products;
//   - editing: rename, Up / Down (focus stays on the moved row), Show in shop off, Add category (the web address follows the English name
//     until it is typed in, and is made url-safe), Remove (only a category of the owner's own with no product); Save sends the whole list,
//     trimmed, in order; the server's answer replaces the screen; "Saved.";
//   - the server's rules before Save: an empty name, "all", a duplicate address, a name over 40, more than the maximum: no request, the
//     box marked and focused, a sentence at the foot;
//   - refusals (409 category_in_use, an unknown token, 401, no network): a sentence, the draft kept;
//   - Move products: refused while the list has unsaved changes; asked first; POST categories_move {from, to}; the counts follow;
//     Cancel / Escape close the panel only; a refusal is said;
//   - closing: nothing changed = closes at once and focus returns to the button; changed = "Discard your changes?" (Keep editing keeps
//     everything, Escape keeps, Discard closes, nothing is sent); leaving the page asks; Tab stays in the dialog;
//   - before the server release (404 not_found): a sentence, nothing to edit; a failed read: Try again; a stored list that lost a built-in:
//     it is put back and said;
//   - the product editor suggests the set-up categories first (by web address, named in both languages), a set-up name is not "new";
//     with no categories route its suggestions are as before and the route is asked once;
//   - ADMIN LIVE DATA does not poll the categories read; no page error; every word drawn reads at 4.5:1; nothing sticks out on a phone;
//     every control is 44 px tall on a phone.
//   - MUTATIONS: each rule cut from a copy of the file turns its check red (the list at the end).
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { serveLive, liveDir, PUB } from './lib/add-to-cart-ux-live.mjs'

let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 62 - t.length))}`)
if (!liveDir()) { console.log('SKIP no live capture (set SPORTA_LIVE_CAPTURE; scripts/live-mirror.mjs makes one)'); console.log('\n0 passed, 0 failed'); process.exit(0) }
const SRC = readFileSync(join(PUB, 'sporta-admin-brands.js'), 'utf8')
const B0 = SRC.indexOf('/* ===== ADMIN CATEGORIES - begin'), B1 = SRC.indexOf('/* ===== ADMIN CATEGORIES - end')
const E0 = SRC.indexOf('/* ===== ADMIN PRODUCT EDITOR 1202 - begin'), E1 = SRC.indexOf('/* ===== ADMIN PRODUCT EDITOR 1202 - end')
const L0 = SRC.indexOf('/* ===== ADMIN LIVE DATA - begin'), L1 = SRC.indexOf('/* ===== ADMIN LIVE DATA - end')
if (B0 < 0 || B1 < B0 || E0 < 0 || E1 < E0 || L0 < 0 || L1 < L0) { console.log('FAIL the ADMIN CATEGORIES, PRODUCT EDITOR 1202 or LIVE DATA block is not in the add-on file'); console.log('\n0 passed, 1 failed'); process.exit(1) }
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
// ONLY=1,7,m runs those sections (a development aid; the gate runs everything)
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null
const on = (k) => !ONLY || ONLY.includes(k)
const ISO = new RegExp('[' + String.fromCharCode(0x2066) + '-' + String.fromCharCode(0x2069) + ']', 'g')
const plain = (s) => String(s == null ? '' : s).replace(ISO, '')

// ------------------------------------------------------------------------------------------------------------- the catalogue
const prod = (id, slug, category, active = 1, listed = true, extra = {}) => ({ id, slug, name_en: slug.replace(/-/g, ' '), name_ar: 'منتج ' + id, desc_en: 'Text.', desc_ar: 'نص.', price: '10.000', sale_price: null, sale_starts_at: null, sale_ends_at: null, featured: 0, featured_sort: 0, category, brand_slug: null, image: '/images/products/' + slug + '.jpg', images: null, active, listed, hidden_reasons: listed ? [] : ['photo'], ...extra })
const PRODUCTS = () => [
  prod(1, 'women-tee', 'women'), prod(2, 'women-top', 'Women', 1, false), prod(3, 'men-tee', 'men'),
  prod(4, 'hoodie-one', 'Outerwear'), prod(5, 'jacket-one', 'outerwear', 0, false), prod(6, 'cap-one', 'accessories'),
  prod(7, 'sale-tee', 'Sale'), prod(8, 'tops-one', 'Tops'), prod(9, 'tops-two', 'tops'), prod(10, 'men-tops-one', 'men_tops'),
  prod(11, 'kids-tee', 'أطفال'),
]
const LIST = () => [
  { slug: 'women', name_en: 'Women', name_ar: 'نساء', hidden: false }, { slug: 'men', name_en: 'Men', name_ar: 'رجال', hidden: false },
  { slug: 'outerwear', name_en: 'Hoodies & Jackets', name_ar: 'هوديز وجواكيت', hidden: false }, { slug: 'accessories', name_en: 'Accessories', name_ar: 'إكسسوارات', hidden: false },
  { slug: 'sale', name_en: 'Sale', name_ar: 'تخفيضات', hidden: false }, { slug: 'kids', name_en: 'Kids', name_ar: 'أطفال', hidden: true },
]
const BUILTIN = ['women', 'men', 'outerwear', 'accessories']
// catalogue.php store_catalogue_category_slug
const fold = (c) => { let s = String(c == null ? '' : c).trim().toLowerCase(); s = s.replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, ''); return s === '' ? 'other' : s.slice(0, 40) }
const CTRL = /[\x00-\x1f\x7f-\x9f]/
// store_categories_admin, as the contract describes it
function adminRead(st) {
  const g = {}
  for (const p of st.products) { const s = fold(p.category); const x = g[s] || (g[s] = { total: 0, active: 0, listed: 0, sp: [] }); x.total++; if (Number(p.active) === 1) x.active++; if (p.listed) x.listed++; if (!x.sp.includes(p.category)) x.sp.push(p.category) }
  const counts = (s) => ({ total: g[s] ? g[s].total : 0, active: g[s] ? g[s].active : 0, listed: g[s] ? g[s].listed : 0 })
  const rows = st.list.filter((c) => !(st.drop || []).includes(c.slug)).map((c) => ({ ...c, set_up: true, builtin: BUILTIN.includes(c.slug), products: counts(c.slug), spellings: g[c.slug] ? g[c.slug].sp : [] }))
  const rest = Object.keys(g).filter((s) => !rows.some((c) => c.slug === s)).sort().map((s) => ({ slug: s, name_en: s, name_ar: s, hidden: false, set_up: false, builtin: false, products: counts(s), spellings: g[s].sp }))
  return { categories: [...rows, ...rest], limits: { max: st.max, name: 40, slug: 40 } }
}
function saveList(st, b) {
  if (!b || !Array.isArray(b.list)) return [400, { error: 'invalid_categories' }]
  const seen = {}, out = []
  for (const e of b.list) {
    if (!e || typeof e.slug !== 'string' || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(e.slug)) return [400, { error: 'invalid_category_slug' }]
    if (e.slug === 'all') return [400, { error: 'reserved_category' }]
    if (seen[e.slug]) return [400, { error: 'duplicate_category' }]
    seen[e.slug] = 1
    const en = String(e.name_en || '').trim(), ar = String(e.name_ar || '').trim()
    if (!en || !ar || [...en].length > 40 || [...ar].length > 40 || CTRL.test(en) || CTRL.test(ar)) return [400, { error: 'invalid_category_name' }]
    out.push({ slug: e.slug, name_en: en, name_ar: ar, hidden: e.hidden === true })
  }
  if (out.length > st.max) return [400, { error: 'too_many_categories' }]
  for (const s of BUILTIN) if (!seen[s]) return [409, { error: 'category_builtin' }]
  for (const c of st.list) if (!seen[c.slug] && st.products.some((p) => fold(p.category) === c.slug)) return [409, { error: 'category_in_use' }]
  st.list = out; st.drop = []
  return [200, adminRead(st)]
}
function moveList(st, b) {
  const from = b && b.from, to = b && b.to
  if (typeof from !== 'string' || !/^[a-z0-9_-]{1,80}$/.test(from) || typeof to !== 'string' || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(to)) return [400, { error: 'invalid_category_slug' }]
  if (from === to) return [400, { error: 'same_category' }]
  if (!st.list.some((c) => c.slug === to)) return [404, { error: 'unknown_category' }]
  let n = 0
  for (const p of st.products) if (fold(p.category) === from) { p.category = to; n++ }
  return [200, { moved: n, ...adminRead(st) }]
}

// ------------------------------------------------------------------------------------------------------------- the harness
// mode: 'ok' | 'missing' (404 not_found, the live server before the release) | 'fail-once' (500, then ok) | 'drop-men' (the stored list lost "men")
async function start({ w = 1280, lang = 'en', dark = false, js = null, mode = 'ok', max = 30, force = {}, live = null, delay = 0, slow = {} } = {}) {
  const S = { calls: [], posts: [], st: { products: PRODUCTS(), list: LIST(), max, drop: mode === 'drop-men' ? ['men'] : [] }, mode, force, failed: false, delay, slow }
  const srv = await serveLive({ js: js ? { 'sporta-admin-brands.js': js } : {} })
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 700 ? 844 : 900 }, colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce' })
  await ctx.addInitScript(([l, d, lv]) => {
    try { if (!sessionStorage.getItem('__f')) { localStorage.setItem('lang', l); localStorage.setItem('sporta_theme', d ? 'dark' : 'light'); sessionStorage.setItem('__f', '1') } } catch (e) { /* ignore */ }
    if (lv) window.__sportaLiveTiming = lv
  }, [lang, dark, live])
  const page = await ctx.newPage(), errs = []
  page.on('pageerror', (e) => errs.push(e.message.slice(0, 160)))
  await page.route('**/api/admin.php*', (route) => {
    const req = route.request(), u = new URL(req.url()), r = u.searchParams.get('r'), m = req.method()
    S.calls.push({ m, r, at: Date.now() })
    const send = (status, body) => { const go = () => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {}); if (S.slow[r]) setTimeout(go, S.slow[r]); else go() }
    let b = {}
    if (m !== 'GET') { try { b = JSON.parse(req.postData() || '{}') } catch (e) { /* not json */ } S.posts.push({ r, b }) }
    if (S.force[r] === 'abort') return route.abort('failed')
    if (S.force[r]) { const f = S.force[r]; return send(f[0], f[1]) }
    if (m !== 'GET') {
      if (r === 'categories_save') return send(...saveList(S.st, b))
      if (r === 'categories_move') return send(...moveList(S.st, b))
      return send(400, { error: 'not_in_this_test' })
    }
    if (r === 'categories') {
      if (S.delay) return setTimeout(() => { S.delay = 0; send(200, adminRead(S.st)) }, S.delay)
      if (S.mode === 'missing') return send(404, { error: 'not_found' })
      if (S.mode === 'fail-once' && !S.failed) { S.failed = true; return send(500, { error: 'server_error' }) }
      return send(200, adminRead(S.st))
    }
    const body = r === 'me' ? { email: 'owner@example.test' } : r === 'products_all' ? S.st.products
      : r === 'brands' ? [] : r === 'stats' ? {} : r === 'content' ? {} : r === 'google_status' ? { connected: false } : r === 'mfa_status' ? { enabled: false } : r === 'passcode_info' ? { set: false } : []
    send(200, body)
  })
  await page.goto(srv.base + '/backends')
  await page.waitForSelector('.admin-sidebar__nav .admin-nav-item', { state: 'attached', timeout: 20000 })
  await nav(page, 'Catalogue')
  await page.waitForFunction(() => /Every product in the database/i.test(document.body.textContent) && document.querySelectorAll('button').length > 5, null, { timeout: 20000 })
  await page.waitForSelector('[data-sporta-cat-open]', { timeout: 8000 }).catch(() => {})
  await sleep(300)
  return { S, page, errs, ctx, close: async () => { await ctx.close(); await srv.close() } }
}
const nav = (page, label) => page.evaluate((x) => { const b = [...document.querySelectorAll('.admin-sidebar__nav .admin-nav-item')].find((q) => q.textContent.trim() === x); if (b) b.click(); return !!b }, label)
async function scen(opts, fn) {
  const t = await start(opts)
  try { return await fn(t) } catch (e) { is(false, 'the scenario ran to its end', String(e && e.message || e).split('\n')[0].slice(0, 200)); return null } finally { await t.close() }
}
const gets = (t) => t.S.calls.filter((c) => c.m === 'GET' && c.r === 'categories').length
const posts = (t, r) => t.S.posts.filter((p) => p.r === r)
async function openDlg(t) {
  const b = t.page.locator('[data-sporta-cat-open]').first()
  if (!(await b.count())) return false
  await b.click()
  try { await t.page.waitForSelector('.scat-root [data-scat="list"], .scat-root [data-scat="missing"], .scat-root [data-scat-f="retry"]', { timeout: 5000 }) } catch (e) { return false }
  await sleep(150)
  return true
}
const row = (t, i) => t.page.locator('.scat-root [data-scat="list"] > li').nth(i)
const rowOf = (t, slug) => t.page.locator(`.scat-root [data-scat="list"] > li[data-scat-row="${slug}"]`)
const used = (t, slug) => t.page.locator(`.scat-root li[data-scat-used="${slug}"]`)
const foot = (t, f) => t.page.locator(`.scat-root .scat-foot [data-scat-f="${f}"]`)
async function press(loc) { await loc.click({ force: true }); await sleep(150) }
async function type(loc, v) { await loc.fill(v); await sleep(80) }
const D = (t) => t.page.evaluate(() => {
  const root = document.querySelector('.scat-root'); if (!root) return null
  const dlg = root.querySelector('[role="dialog"]'), q = (s) => root.querySelector(s), txt = (n) => (n ? n.textContent.trim() : '')
  const f = (li, x) => li.querySelector(`[data-scat-f="${x}"]`)
  return {
    role: dlg.getAttribute('role'), modal: dlg.getAttribute('aria-modal'), name: txt(document.getElementById(dlg.getAttribute('aria-labelledby'))), dir: dlg.getAttribute('dir'),
    active: document.activeElement === document.body ? 'body' : ((document.activeElement.closest('[data-scat-key]') || {}).getAttribute ? document.activeElement.closest('[data-scat-key]').getAttribute('data-scat-row') || document.activeElement.closest('[data-scat-key]').getAttribute('data-scat-used') : '') + '|' + (document.activeElement.getAttribute('data-scat-f') || document.activeElement.id || document.activeElement.tagName),
    inside: root.contains(document.activeElement),
    rows: [...root.querySelectorAll('[data-scat="list"] > li')].map((li) => ({
      slug: f(li, 'slug') ? f(li, 'slug').value : txt(li.querySelector('[data-scat="slug"]')), slugBox: !!f(li, 'slug'), name: txt(li.querySelector('.scat-name')),
      en: f(li, 'en').value, ar: f(li, 'ar').value, arDir: f(li, 'ar').getAttribute('dir'), show: f(li, 'show').checked, builtin: !!li.querySelector('[data-scat="builtin"]'), counts: txt(li.querySelector('[data-scat="counts"]')),
      msgs: [...li.querySelectorAll('[data-scat="msg"] p')].map((p) => p.className + ':' + p.textContent), rm: f(li, 'rm') ? (f(li, 'rm').disabled ? 'off' : 'on') : 'none',
      mv: f(li, 'mv') ? (f(li, 'mv').disabled ? 'off' : 'on') : 'none', up: !f(li, 'up').disabled, down: !f(li, 'down').disabled,
      invalid: ['slug', 'en', 'ar'].filter((x) => f(li, x) && f(li, x).getAttribute('aria-invalid') === 'true'), upLabel: f(li, 'up').getAttribute('aria-label'),
    })),
    used: [...root.querySelectorAll('li[data-scat-used]')].map((li) => ({ slug: li.getAttribute('data-scat-used'), counts: txt(li.querySelector('[data-scat="counts"]')), add: f(li, 'add-used') ? !f(li, 'add-used').disabled : null, mv: f(li, 'mv') ? (f(li, 'mv').disabled ? 'off' : 'on') : 'none', text: li.textContent })),
    status: txt(q('[data-scat="status"]')), alert: txt(q('[data-scat="alert"]')), summary: txt(q('[data-scat="summary"]')),
    save: q('[data-scat-f="save"]') && { hidden: q('[data-scat-f="save"]').hidden || !q('[data-scat-f="save"]').getClientRects().length, off: q('[data-scat-f="save"]').getAttribute('aria-disabled') === 'true' },
    add: q('[data-scat-f="add"]') ? !q('[data-scat-f="add"]').disabled : null, body: txt(q('[data-scat="body"]')), move: q('[data-scat="move"]') ? txt(q('[data-scat="move"]')) : null,
    cf: q('[role="alertdialog"]') ? txt(q('[role="alertdialog"]')) : null,
  }
})
const clean = (d) => d && JSON.parse(plain(JSON.stringify(d)))

// ===================================================================================================== 1. the button and the dialog
head('The Catalogue header button and the dialog')
if (on('1')) {
  await scen({}, async (t) => {
    // a click on the page lets the Fabric block put its button beside Prices too (it checks after a click)
    await t.page.mouse.click(5, 5); await sleep(1500)
    const h = await t.page.evaluate(() => {
      const b = document.querySelectorAll('[data-sporta-cat-open]'), x = b[0], p = document.querySelector('[data-sporta-prices-open]')
      if (!x) return null
      const prev = x.previousElementSibling, root = parseFloat(getComputedStyle(document.documentElement).fontSize), r = x.getBoundingClientRect()
      return { n: b.length, text: x.textContent, prev: prev && (prev.hasAttribute('data-sporta-fab-open') ? 'fabric' : prev.hasAttribute('data-sporta-prices-open') ? 'prices' : prev.textContent), fab: !!document.querySelector('[data-sporta-fab-open]'),
        h: r.height, ph: p ? p.getBoundingClientRect().height : 0, rad: parseFloat(getComputedStyle(x).borderTopLeftRadius) / root, inHeader: !!x.closest('.admin-page-header'), popup: x.getAttribute('aria-haspopup') }
    })
    is(h && h.n === 1 && h.text === 'Categories' && h.inHeader, 'one "Categories" button in the Catalogue header', JSON.stringify(h))
    is(h && (h.prev === 'fabric' || (h.prev === 'prices' && !h.fab)), 'it stands right after the add-on buttons it belongs with (Prices, then Fabric)', JSON.stringify(h && [h.prev, h.fab]))
    is(h && Math.abs(h.h - h.ph) < 0.6 && Math.abs(h.rad - 0.75) < 0.01 && h.popup === 'dialog', 'the height of Prices and the shared .75rem radius; it says it opens a dialog', JSON.stringify(h && [h.h, h.ph, h.rad]))
    // the header is drawn again by its own blocks: the next check puts the button back after Prices / Fabric
    await t.page.evaluate(() => { const x = document.querySelector('[data-sporta-cat-open]'); x.parentNode.appendChild(x) })
    await t.page.mouse.click(5, 5); await sleep(700)
    is(await t.page.evaluate(() => { const p = document.querySelector('[data-sporta-cat-open]').previousElementSibling; return !!p && (p.hasAttribute('data-sporta-fab-open') || p.hasAttribute('data-sporta-prices-open')) }), 'moved to the end of the header, the next check puts it back after Prices / Fabric')
    is(gets(t) === 0, 'nothing is read before the button is pressed', String(gets(t)))
    is(await openDlg(t), 'the button opens the dialog')
    const d = clean(await D(t))
    is(d.role === 'dialog' && d.modal === 'true' && d.name === 'Categories' && d.dir === 'ltr', 'a modal dialog named "Categories"', JSON.stringify([d.role, d.modal, d.name, d.dir]))
    is(d.inside && /scat-title/.test(d.active), 'focus moved into the dialog (its title)', d.active)
    is(gets(t) === 1, 'one GET of categories', String(gets(t)))
    is(d.rows.map((r) => r.slug).join(',') === 'women,men,outerwear,accessories,sale,kids', 'the set-up categories in the owner\'s order', d.rows.map((r) => r.slug).join(','))
    const w = d.rows[0]
    is(w.en === 'Women' && w.ar === 'نساء' && w.arDir === 'rtl' && !w.slugBox && w.builtin && w.rm === 'none' && w.show, 'a built-in row: both names in boxes (the Arabic one right to left), the web address as text, "Built-in", no Remove, shown', JSON.stringify(w))
    is(w.counts === '2 products · 1 shown in the shop' && d.rows[2].counts === '2 products · 1 shown in the shop' && d.rows[5].counts === 'No products yet', 'product counts per category (every spelling that folds to it), and how many the shop lists', [w.counts, d.rows[2].counts, d.rows[5].counts].join(' / '))
    is(d.rows[4].rm === 'off' && d.rows[4].msgs.some((m) => /move them to another category before you remove it/.test(m)) && d.rows[5].rm === 'on', 'a category of the owner\'s own with products cannot be removed (and says why); one with none can', JSON.stringify([d.rows[4].rm, d.rows[4].msgs, d.rows[5].rm]))
    is(!d.rows[5].show && d.rows[5].msgs.some((m) => /Hidden: no filter for it in the shop/.test(m)), 'a hidden category: "Show in shop" off and a line saying what that means', JSON.stringify(d.rows[5].msgs))
    is(!d.rows[0].up && d.rows[0].down && d.rows[5].up && !d.rows[5].down && d.rows[1].upLabel === 'Move Men up', 'Up / Down: off at the ends, named with the category', JSON.stringify([d.rows[0].up, d.rows[5].down, d.rows[1].upLabel]))
    is(d.used.map((u) => u.slug).join(',') === 'men_tops,other,tops', 'the words products carry that are not set up are listed', d.used.map((u) => u.slug).join(','))
    const tops = d.used.find((u) => u.slug === 'tops'), mt = d.used.find((u) => u.slug === 'men_tops')
    is(tops && tops.add === true && tops.mv === 'on' && /Written as: Tops, tops/.test(tops.text) && tops.counts === '2 products · 2 shown in the shop', '"tops": its spellings, its count, Add and Move products', JSON.stringify(tops))
    is(mt && mt.add === false && /cannot be a web address/.test(mt.text), '"men_tops" cannot be a web address: Add is off and it says to move its products instead', JSON.stringify(mt))
    is(d.summary === '6 categories · 5 shown in the shop' && d.save && !d.save.hidden && d.save.off, 'the foot: a summary, and Save off while nothing changed', JSON.stringify([d.summary, d.save]))
    await press(foot(t, 'save'))
    is(clean(await D(t)).status === 'No changes to save.' && posts(t, 'categories_save').length === 0, 'Save with nothing changed says so and sends nothing')
    is(t.errs.length === 0, 'no page errors', t.errs.join(' | '))
  })
}

// ===================================================================================================== 2. editing and saving
head('Rename, reorder, hide, add, remove, save')
if (on('2')) {
  await scen({}, async (t) => {
    await openDlg(t)
    await type(row(t, 0).locator('[data-scat-f="en"]'), '  Ladies  ')
    await press(row(t, 1).locator('[data-scat-f="up"]'))
    let d = clean(await D(t))
    is(d.rows.map((r) => r.slug).slice(0, 2).join(',') === 'men,women', 'Up moves Men above Women', d.rows.map((r) => r.slug).join(','))
    is(d.active === 'men|down', 'focus stays with the moved row (Up is now off, so Down)', d.active)
    is(d.status === 'Men is now number 1 of 6.', 'and the new place is said', d.status)
    is(d.rows[1].name === 'Ladies' && /Changed, not saved yet\./.test(d.summary) && !d.save.off, 'the row name follows the box; the foot says changed; Save is on', JSON.stringify([d.rows[1].name, d.summary]))
    await row(t, 2).locator('[data-scat-f="show"]').uncheck(); await sleep(100)
    d = clean(await D(t))
    is(!d.rows[2].show && d.rows[2].msgs.some((m) => /Hidden/.test(m)) && d.summary.startsWith('6 categories · 4 shown'), 'Show in shop off: said in the row and counted in the foot', d.summary)
    // add a category: the web address follows the English name
    await press(t.page.locator('.scat-root [data-scat-f="add"]'))
    d = clean(await D(t))
    is(d.rows.length === 7 && d.rows[6].slugBox && d.active.endsWith('|en') && d.status === 'A new category was added at the end of the list.', 'Add category: a new row at the end, the caret in its English name', JSON.stringify([d.rows.length, d.active]))
    await type(row(t, 6).locator('[data-scat-f="en"]'), 'Kids & Teens Wear')
    d = clean(await D(t))
    is(d.rows[6].slug === 'kids-teens-wear' && d.rows[6].counts === 'New: saved when you press Save', 'the web address is made from the English name', d.rows[6].slug)
    await type(row(t, 6).locator('[data-scat-f="slug"]'), 'Teen Wear')
    await row(t, 6).locator('[data-scat-f="slug"]').blur(); await sleep(100)
    await type(row(t, 6).locator('[data-scat-f="en"]'), 'Teens')
    d = clean(await D(t))
    is(d.rows[6].slug === 'teen-wear', 'a typed web address is made url-safe when the box is left, and stops following the name', d.rows[6].slug)
    // Save stops at the empty Arabic name
    await press(foot(t, 'save'))
    d = clean(await D(t))
    is(posts(t, 'categories_save').length === 0 && d.alert === 'Not saved: fix the marked boxes first.' && d.rows[6].invalid.includes('ar') && d.rows[6].msgs.some((m) => /Type the Arabic name\./.test(m)) && d.active.endsWith('|ar'), 'an empty Arabic name: no request, the box is marked and focused, a sentence at the foot', JSON.stringify([d.alert, d.rows[6], d.active]))
    await type(row(t, 6).locator('[data-scat-f="ar"]'), 'مراهقون')
    // remove "kids" (the owner's own, no products)
    await press(rowOf(t, 'kids').locator('[data-scat-f="rm"]'))
    d = clean(await D(t))
    is(!d.rows.some((r) => r.slug === 'kids') && /Kids was taken out of the list\. Press Save/.test(d.status), 'Remove takes it out of the list (nothing is written yet)', d.status)
    await press(foot(t, 'save'))
    const p = posts(t, 'categories_save').at(-1)
    const want = [['men', 'Men', 'رجال', false], ['women', 'Ladies', 'نساء', false], ['outerwear', 'Hoodies & Jackets', 'هوديز وجواكيت', true], ['accessories', 'Accessories', 'إكسسوارات', false], ['sale', 'Sale', 'تخفيضات', false], ['teen-wear', 'Teens', 'مراهقون', false]]
    is(p && JSON.stringify(p.b.list.map((x) => [x.slug, x.name_en, x.name_ar, x.hidden])) === JSON.stringify(want), 'Save sends the whole list: the order, the trimmed names, the hidden flag, the new one, without the removed one', JSON.stringify(p && p.b))
    d = clean(await D(t))
    is(d.status === 'Saved.' && d.save.off && !/Changed/.test(d.summary) && d.rows.map((r) => r.slug).join(',') === 'men,women,outerwear,accessories,sale,teen-wear' && !d.rows[5].slugBox, 'the stored list replaces the screen: "Saved.", the new web address is fixed now', JSON.stringify([d.status, d.rows.map((r) => r.slug)]))
    is(d.active.endsWith('|save'), 'focus stays on Save', d.active)
    is(t.errs.length === 0, 'no page errors', t.errs.join(' | '))
  })
}

if (on('2')) await scen({ slow: { categories_save: 1200 } }, async (t) => {
  await openDlg(t)
  await type(row(t, 0).locator('[data-scat-f="en"]'), 'Ladies')
  await press(foot(t, 'save'))
  const held = await t.page.evaluate(() => { const li = document.querySelector('.scat-root [data-scat="list"] > li:nth-child(2)'); return { ro: li.querySelector('[data-scat-f="en"]').readOnly && li.querySelector('[data-scat-f="ar"]').readOnly, show: li.querySelector('[data-scat-f="show"]').disabled, up: li.querySelector('[data-scat-f="up"]').disabled, down: li.querySelector('[data-scat-f="down"]').disabled, status: document.querySelector('.scat-root [data-scat="status"]').textContent } })
  is(held.ro && held.show && held.up && held.down && held.status === 'Saving…', 'while a save is on its way the rows are held (read-only boxes, no switch, no Up / Down): a word typed now would be replaced by the answer', JSON.stringify(held))
  await sleep(1500)
  const after = await t.page.evaluate(() => { const li = document.querySelector('.scat-root [data-scat="list"] > li:nth-child(2)'); return { ro: li.querySelector('[data-scat-f="en"]').readOnly, show: li.querySelector('[data-scat-f="show"]').disabled, status: document.querySelector('.scat-root [data-scat="status"]').textContent } })
  is(!after.ro && !after.show && after.status === 'Saved.', 'and free again once it is saved', JSON.stringify(after))
})

// ===================================================================================================== 3. the server's rules before Save
head('The server\'s rules, checked before Save')
if (on('3')) {
  await scen({ max: 7 }, async (t) => {
    await openDlg(t)
    await press(t.page.locator('.scat-root [data-scat-f="add"]'))
    let d = clean(await D(t))
    is(d.add === false && /7 categories is the most\./.test(d.body), 'at the maximum (7 here, from the server\'s limits) Add is off and says why', JSON.stringify([d.add]))
    await type(row(t, 6).locator('[data-scat-f="en"]'), 'All'); await type(row(t, 6).locator('[data-scat-f="ar"]'), 'الكل')
    await press(foot(t, 'save'))
    d = clean(await D(t))
    is(posts(t, 'categories_save').length === 0 && d.rows[6].msgs.some((m) => /"all" means every product/.test(m)) && d.rows[6].invalid.includes('slug'), '"all" as a web address: no request, said in the row', JSON.stringify(d.rows[6].msgs))
    await type(row(t, 6).locator('[data-scat-f="slug"]'), 'women')
    d = clean(await D(t))
    is(d.rows[6].msgs.some((m) => /Another category already has this web address/.test(m)), 'a web address another row has: said', JSON.stringify(d.rows[6].msgs))
    await type(row(t, 6).locator('[data-scat-f="slug"]'), 'party')
    await row(t, 6).locator('[data-scat-f="en"]').evaluate((n) => { n.value = 'x'.repeat(41); n.dispatchEvent(new Event('input', { bubbles: true })) })
    await press(foot(t, 'save'))
    d = clean(await D(t))
    is(posts(t, 'categories_save').length === 0 && d.rows[6].msgs.some((m) => /At most 40 characters/.test(m)), 'a name over 40 characters (code points, as the server counts): no request', JSON.stringify(d.rows[6].msgs))
    await type(row(t, 6).locator('[data-scat-f="en"]'), 'Party')
    await press(foot(t, 'save'))
    is(posts(t, 'categories_save').length === 1, 'once every box is right, Save sends it')
  })
}

// ===================================================================================================== 4. refusals
head('A refused save is said, the draft is kept')
if (on('4')) {
  for (const [name, force, re] of [
    ['409 category_in_use', [409, { error: 'category_in_use' }], /A category that still has products cannot be removed: move its products first\. Nothing was changed\./],
    ['an unknown token', [400, { error: 'weird_token' }], /Not done: the server answered weird_token\./],
    ['401', [401, { error: 'not_signed_in' }], /You were signed out\. Sign in again in another tab/],
    ['no network', 'abort', /The server could not be reached\. Nothing was changed\./],
  ]) {
    await scen({ force: { categories_save: force } }, async (t) => {
      await openDlg(t)
      await type(row(t, 0).locator('[data-scat-f="en"]'), 'Ladies')
      await press(foot(t, 'save')); await sleep(300)
      const d = clean(await D(t))
      is(re.test(d.alert) && d.rows[0].en === 'Ladies' && !d.save.off, `${name}: a sentence at the foot, the typed name kept, Save still on`, d.alert)
    })
  }
}

// ===================================================================================================== 5. words products carry, not set up
head('Words products carry: Add to the list')
if (on('5')) {
  await scen({}, async (t) => {
    await openDlg(t)
    await press(used(t, 'tops').locator('[data-scat-f="add-used"]'))
    let d = clean(await D(t))
    const r = d.rows.at(-1)
    is(r.slug === 'tops' && !r.slugBox && r.en === 'Tops' && r.ar === '' && d.active === 'tops|ar' && r.counts === 'New: 2 products already carry this word', '"tops" joins the list: its web address fixed, the English name from its spelling, the caret in the empty Arabic name', JSON.stringify([r, d.active]))
    is(!d.used.some((u) => u.slug === 'tops'), 'and it leaves the "not set up" list')
    await press(used(t, 'other').locator('[data-scat-f="add-used"]'))
    d = clean(await D(t))
    const o = d.rows.at(-1)
    is(o.slug === 'other' && o.ar === 'أطفال' && o.en === 'Other' && d.active === 'other|en', 'a word typed in Arabic (it folds to "other"): the Arabic name is offered from it, the caret goes to English', JSON.stringify([o, d.active]))
    await type(rowOf(t, 'tops').locator('[data-scat-f="ar"]'), 'بلايز')
    await press(foot(t, 'save'))
    const p = posts(t, 'categories_save').at(-1)
    is(p && p.b.list.some((x) => x.slug === 'tops' && x.name_en === 'Tops' && x.name_ar === 'بلايز'), 'Save sends it with its names', JSON.stringify(p && p.b.list.slice(-2)))
    d = clean(await D(t))
    is(d.rows.find((x) => x.slug === 'tops').counts === '2 products · 2 shown in the shop', 'after the save it is a category of its own, with its products', JSON.stringify(d.rows.map((x) => x.counts)))
  })
}

// ===================================================================================================== 6. move products
head('Move products')
if (on('6')) {
  await scen({}, async (t) => {
    await openDlg(t)
    await type(row(t, 0).locator('[data-scat-f="en"]'), 'Ladies')
    let d = clean(await D(t))
    is(d.rows[0].mv === 'off' && d.used.find((u) => u.slug === 'tops').mv === 'off' && /Save or cancel your changes before you move products\./.test(d.body), 'while the list has unsaved changes, Move products is off and a line says why', JSON.stringify([d.rows[0].mv]))
    await type(row(t, 0).locator('[data-scat-f="en"]'), 'Women')
    d = clean(await D(t))
    is(d.rows[0].mv === 'on' && d.save.off, 'typing the name back: nothing changed, Move products is on again')
    await press(used(t, 'tops').locator('[data-scat-f="mv"]'))
    d = clean(await D(t))
    is(d.move && /Move the 2 products of tops to/.test(d.move) && d.active === 'tops|mv-to', 'the panel under the row asks where to, the caret in the choice', JSON.stringify([d.move, d.active]))
    const opts = await t.page.locator('.scat-root [data-scat-f="mv-to"] option').allTextContents()
    is(opts.join('|') === 'Choose a category|Women|Men|Hoodies & Jackets|Accessories|Sale|Kids (hidden)', 'only the saved categories are offered, a hidden one marked', opts.join('|'))
    is(await t.page.locator('.scat-root [data-scat-f="mv-go"]').isDisabled(), '"Move…" is off until a category is chosen')
    await t.page.keyboard.press('Escape'); await sleep(200)
    d = clean(await D(t))
    is(d && !d.move && d.active === 'tops|mv', 'Escape closes the panel only: the dialog stays, focus back on Move products', JSON.stringify([!!d, d && d.move, d && d.active]))
    await press(used(t, 'tops').locator('[data-scat-f="mv"]'))
    await t.page.locator('.scat-root [data-scat-f="mv-to"]').selectOption('women'); await sleep(100)
    await press(t.page.locator('.scat-root [data-scat-f="mv-go"]'))
    d = clean(await D(t))
    is(/Move 2 products from tops to Women\? Their Category box will say women\. This is written at once\./.test(d.move) && d.active === 'tops|mv-yes' && posts(t, 'categories_move').length === 0, 'asked first, in a sentence (from, to, how many, the word written); nothing sent yet', d.move)
    await press(t.page.locator('.scat-root [data-scat-f="mv-yes"]')); await sleep(250)
    const p = posts(t, 'categories_move').at(-1)
    is(p && p.b.from === 'tops' && p.b.to === 'women', 'POST categories_move {from: tops, to: women}', JSON.stringify(p && p.b))
    d = clean(await D(t))
    is(d.status === 'Moved 2 products to Women.' && d.rows[0].counts === '4 products · 3 shown in the shop' && !d.used.some((u) => u.slug === 'tops'), 'said; Women\'s count follows; "tops" is gone from the list of words', JSON.stringify([d.status, d.rows[0].counts]))
    is(d.active === 'women|mv', 'focus on the category the products went to', d.active)
    // a refused move
    t.S.force.categories_move = [404, { error: 'unknown_category' }]
    await press(rowOf(t, 'sale').locator('[data-scat-f="mv"]'))
    await t.page.locator('.scat-root [data-scat-f="mv-to"]').selectOption('men'); await sleep(80)
    await press(t.page.locator('.scat-root [data-scat-f="mv-go"]')); await press(t.page.locator('.scat-root [data-scat-f="mv-yes"]')); await sleep(250)
    d = clean(await D(t))
    is(/The category to move to is not saved on the server\. Save it first, then move\./.test(d.alert) && !!d.move, 'a refused move: a sentence, the panel stays', d.alert)
    await press(t.page.locator('.scat-root [data-scat-f="mv-cancel"]'))
    d = clean(await D(t))
    is(!d.move && d.active === 'sale|mv', 'Cancel closes the panel, focus back on its button', d.active)
    is(t.errs.length === 0, 'no page errors', t.errs.join(' | '))
  })
}

// ===================================================================================================== 7. closing
head('Closing: the discard question, Escape, Tab, leaving the page')
if (on('7')) {
  await scen({}, async (t) => {
    await openDlg(t)
    await press(t.page.locator('.scat-root [data-scat-f="close"]'))
    is(await t.page.evaluate(() => !document.querySelector('.scat-root') && document.activeElement && document.activeElement.hasAttribute('data-sporta-cat-open')), 'nothing changed: Close closes at once and focus returns to the Categories button')
    await openDlg(t)
    await type(row(t, 1).locator('[data-scat-f="ar"]'), 'شباب'); await sleep(250)
    is(await t.page.evaluate(() => { const b = document.querySelector('[data-sporta-savebar]'); return !b || b.hidden || !b.getClientRects().length }), 'the admin\'s floating Save bar stays out of the dialog (it would cover the foot and its Cancel)')
    await press(foot(t, 'cancel'))
    let d = clean(await D(t))
    is(d.cf && /Discard your changes\?/.test(d.cf) && await t.page.evaluate(() => document.activeElement.textContent === 'Keep editing'), 'changed: Cancel asks "Discard your changes?", focus on Keep editing', JSON.stringify(d.cf))
    await t.page.keyboard.press('Tab'); await t.page.keyboard.press('Tab'); await t.page.keyboard.press('Tab')
    is(await t.page.evaluate(() => !!document.activeElement.closest('[role="alertdialog"]')), 'Tab stays inside the question')
    await t.page.keyboard.press('Escape'); await sleep(150)
    d = clean(await D(t))
    is(d && !d.cf && d.rows[1].ar === 'شباب' && d.active === '|cancel', 'Escape keeps editing: the change stays, focus back on Cancel', JSON.stringify([d && d.cf, d && d.rows[1].ar, d && d.active]))
    await t.page.keyboard.press('Escape'); await sleep(150)
    is(!!clean(await D(t)).cf, 'Escape in the dialog asks too')
    await press(t.page.locator('.scat-root [role="alertdialog"] .scat-danger'))
    is(await t.page.evaluate(() => !document.querySelector('.scat-root')) && t.S.posts.length === 0, '"Discard changes" closes; nothing was sent')
    // Tab is kept inside the dialog
    await openDlg(t)
    await t.page.keyboard.press('Shift+Tab'); await sleep(80)
    const inside1 = await t.page.evaluate(() => !!document.activeElement.closest('.scat-dlg'))
    for (let i = 0; i < 4; i++) await t.page.keyboard.press('Shift+Tab')
    is(inside1 && await t.page.evaluate(() => !!document.activeElement.closest('.scat-dlg')), 'Shift+Tab from the title stays in the dialog')
    // a route change (the browser's Back) while the dialog is open: no error
    await t.page.evaluate(() => { history.pushState({ x: 1 }, '', location.href); history.back() }); await sleep(400)
    is(t.errs.length === 0 && await t.page.evaluate(() => !!document.querySelector('.scat-root')), 'a route change (popstate) while the dialog is open raises no error', t.errs.join(' | '))
    // leaving the page with a change asks
    await type(row(t, 0).locator('[data-scat-f="en"]'), 'Ladies')
    let asked = false
    t.page.once('dialog', async (dd) => { asked = dd.type() === 'beforeunload'; await dd.dismiss() })
    await t.page.close({ runBeforeUnload: true }); await sleep(600)
    is(asked, 'closing the page with a change asks first (beforeunload)')
  })
}

// ===================================================================================================== 8. before the release, a failed read, a lost built-in
head('Before the server release, a failed read, a stored list that lost a built-in')
if (on('8')) {
  await scen({ mode: 'missing' }, async (t) => {
    await openDlg(t)
    const d = clean(await D(t))
    is(/The server does not have the categories setup yet/.test(d.body) && d.save.hidden && d.rows.length === 0, '404 not_found: one sentence, no list, no Save', JSON.stringify([d.body, d.save]))
    await press(foot(t, 'cancel'))
    is(await t.page.evaluate(() => !document.querySelector('.scat-root')), 'and Cancel closes it')
  })
  await scen({ mode: 'fail-once' }, async (t) => {
    await openDlg(t)
    let d = clean(await D(t))
    is(/Could not read the categories\./.test(d.body) && /Not done: the server answered server_error\./.test(d.alert), 'a failed read: said, with the server\'s answer', d.alert)
    await press(t.page.locator('.scat-root [data-scat-f="retry"]')); await sleep(300)
    d = clean(await D(t))
    is(d.rows.length === 6, 'Try again reads the list', String(d.rows.length))
  })
  await scen({ mode: 'drop-men' }, async (t) => {
    await openDlg(t)
    const d = clean(await D(t))
    const men = d.rows.at(-1)
    is(men.slug === 'men' && men.builtin && men.en === 'Men' && men.ar === 'رجال' && /The built-in category Men was missing from the saved list and is back\./.test(d.alert) && !d.save.off, 'a stored list that lost "men": it is put back with its default names, said, and Save is on', JSON.stringify([men, d.alert]))
    await press(foot(t, 'save'))
    const p = posts(t, 'categories_save').at(-1)
    is(p && p.b.list.some((x) => x.slug === 'men') && clean(await D(t)).status === 'Saved.', 'and the save passes (without it every save is refused category_builtin)', JSON.stringify(p && p.b.list.map((x) => x.slug)))
  })
}

// ===================================================================================================== 9. the product editor's suggestions
head('The product editor suggests the set-up categories')
const openEditor = async (t, slug) => {
  const ok = await t.page.evaluate((s) => {
    const rows = [...document.querySelectorAll('tr, article.m-row')].filter((r) => r.getClientRects().length && [...r.querySelectorAll('td, p, span')].some((n) => n.textContent.trim() === s))
    const b = rows.length && [...rows[0].querySelectorAll('button')].find((x) => /^Edit( product)?$/.test(x.textContent.trim()))
    if (b) b.click()
    return !!b
  }, slug)
  if (!ok) return false
  try { await t.page.waitForSelector('form.admin-editor-modal[data-spe-on]', { timeout: 5000 }) } catch (e) { return false }
  await sleep(600)
  return true
}
const catBox = (t) => t.page.locator('form.admin-editor-modal label:has(> span:text-is("Category")) input')
const sugg = (t) => t.page.evaluate(() => ({ opts: [...document.querySelectorAll('#spe-cats option')].map((o) => o.value + (o.label && o.label !== o.value ? '=' + o.label : '')), note: (() => { const n = document.querySelector('#spe-catnote'); return n && !n.hidden ? n.textContent : '' })() }))
if (on('9')) {
  await scen({}, async (t) => {
    is(await openEditor(t, 'tops-one'), 'the product editor opens')
    let s = await sugg(t)
    is(s.opts.slice(0, 6).join('|') === 'women=Women · نساء|men=Men · رجال|outerwear=Hoodies & Jackets · هوديز وجواكيت|accessories=Accessories · إكسسوارات|sale=Sale · تخفيضات|kids=Kids · أطفال', 'the set-up categories come first, in the owner\'s order, by web address, named in both languages (no typing needed: they arrive by themselves)', s.opts.join('|'))
    is(s.opts.slice(6).join('|') === 'Tops|men_tops|أطفال', 'then the catalogue\'s other words; "Women", "Outerwear", "Sale" are not offered twice', s.opts.slice(6).join('|'))
    is(gets(t) === 1, 'the categories are read once for the editor', String(gets(t)))
    await catBox(t).fill('نساء'); await sleep(200)
    is((await sugg(t)).note === '', 'a set-up category\'s Arabic name is not a "new category"')
    await catBox(t).fill('KIDS '); await sleep(200)
    is((await sugg(t)).note === '', 'nor its web address in other letters (kids has no product yet)')
    await catBox(t).fill('brandnew'); await sleep(200)
    is(/New category: no product uses "brandnew"/.test((await sugg(t)).note), 'a word that is neither is still pointed out', (await sugg(t)).note)
    is(gets(t) === 1, 'typing asks nothing more', String(gets(t)))
  })
  await scen({ delay: 1500 }, async (t) => {
    await openEditor(t, 'tops-one')
    const early = (await sugg(t)).opts.includes('women=Women · نساء')
    await sleep(2200)
    is(!early && (await sugg(t)).opts.includes('women=Women · نساء'), 'a list that arrives after the editor has settled is suggested at once (the "sporta:admin-categories" event), with no key pressed', JSON.stringify(early))
  })
  await scen({ mode: 'missing' }, async (t) => {
    await openEditor(t, 'tops-one')
    await catBox(t).fill('a'); await sleep(150); await catBox(t).fill('ab'); await sleep(150)
    const s = await sugg(t)
    is(s.opts.join('|') === 'Outerwear|Tops|women|accessories|men|men_tops|Sale|أطفال' && !s.opts.some((o) => o.includes('=')), 'no categories route (the live server today): the suggestions are the catalogue\'s words, as before', s.opts.join('|'))
    is(gets(t) === 1, 'and the route is asked once, not on every key', String(gets(t)))
  })
  await scen({}, async (t) => {
    await openDlg(t)
    await type(rowOf(t, 'kids').locator('[data-scat-f="en"]'), 'Children')
    await press(foot(t, 'save')); await press(t.page.locator('.scat-root [data-scat-f="close"]'))
    await openEditor(t, 'tops-one')
    const s = await sugg(t)
    is(s.opts.includes('kids=Children · أطفال') && gets(t) === 1, 'a save in the dialog reaches the editor\'s suggestions without another read', JSON.stringify([s.opts.slice(0, 6), gets(t)]))
  })
}

// ===================================================================================================== 10. LIVE DATA, Arabic, phone, dark
head('ADMIN LIVE DATA leaves the categories read alone')
if (on('10')) {
  // the Overview's two reads answer 404 here, so the Catalogue screen holds fewer than four polled reads and a categories read would be one
  await scen({ live: { every: 300, tick: 250, quiet: 0, writeQuiet: 0 }, force: { stats: [404, { error: 'not_found' }], revenue: [404, { error: 'not_found' }] } }, async (t) => {
    await openDlg(t); await press(t.page.locator('.scat-root [data-scat-f="close"]'))
    await t.page.mouse.move(400, 400); await sleep(3500)
    const polls = t.S.calls.filter((c) => c.m === 'GET' && c.r === 'products_all').length
    is(gets(t) === 1, 'with a 300 ms live-data poll, the categories read is not polled again (1 read in 3.5 s)', `categories ${gets(t)}, products_all ${polls}`)
  })
}
head('Arabic, a phone, dark: words, layout, contrast, 44 px')
const CONTRAST = () => {
  const rgb = (c) => { const cv = document.createElement('canvas'); cv.width = cv.height = 1; const x = cv.getContext('2d'); x.fillStyle = '#000'; x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data] }
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const bgOf = (n) => { for (let e = n; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c[3] > 200) return c } return [255, 255, 255, 255] }
  const out = []
  for (const n of document.querySelectorAll('.scat-root *')) {
    if (!n.getClientRects().length || n.closest('[disabled]') || ![...n.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) continue
    const fg = rgb(getComputedStyle(n).color), bg = bgOf(n), a = lum(fg), b = lum(bg)
    out.push({ cls: n.className || n.tagName, text: n.textContent.slice(0, 20), ratio: Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 100) / 100 })
  }
  return out
}
if (on('11')) for (const [w, lang, dark] of [[1280, 'en', false], [1280, 'en', true], [390, 'ar', false], [390, 'ar', true]]) {
  await scen({ w, lang, dark }, async (t) => {
    const tag = `${w} ${lang}${dark ? ' dark' : ''}`
    await openDlg(t)
    await press(t.page.locator('.scat-root [data-scat-f="add"]'))
    await press(foot(t, 'save'))
    await press(used(t, 'tops').locator('[data-scat-f="add-used"]'))
    const d = clean(await D(t))
    if (lang === 'ar') is(d.dir === 'rtl' && d.name === 'الفئات' && d.rows[0].counts === 'المنتجات: 2 · المعروضة في المتجر: 1' && /اكتب الاسم الإنجليزي/.test(JSON.stringify(d.rows[6].msgs)), `${tag}: Arabic words, right to left`, JSON.stringify([d.dir, d.name, d.rows[0].counts]))
    const lay = await t.page.evaluate(() => {
      const W = innerWidth, out = { over: [], small: [] }
      for (const n of document.querySelectorAll('.scat-root .scat-dlg *')) {
        if (!n.getClientRects().length) continue
        const r = n.getBoundingClientRect()
        if (r.right > W + 1 || r.left < -1) out.over.push((n.className || n.tagName) + ' ' + Math.round(r.left) + '..' + Math.round(r.right))
        if (n.matches('button, input:not([type="checkbox"]), select, label.scat-check') && r.height < 43.5) out.small.push((n.textContent || n.getAttribute('data-scat-f') || n.tagName).trim().slice(0, 20) + ' ' + r.height.toFixed(1))
      }
      const dl = document.querySelector('.scat-dlg').getBoundingClientRect()
      return { ...out, dlg: [Math.round(dl.left), Math.round(dl.right), W] }
    })
    is(lay.over.length === 0, `${tag}: nothing of the dialog sticks out sideways`, JSON.stringify(lay.over.slice(0, 4)) + ' ' + lay.dlg)
    if (w < 700) is(lay.small.length === 0, `${tag}: every button, box and switch label is 44 px tall or more`, JSON.stringify(lay.small.slice(0, 4)))
    const low = (await t.page.evaluate(CONTRAST)).filter((c) => c.ratio < 4.5)
    is(low.length === 0, `${tag}: every word the dialog draws reads at 4.5:1 or more`, JSON.stringify(low.slice(0, 4)))
    is(t.errs.length === 0, `${tag}: no page errors`, t.errs.join(' | '))
  })
}

// ===================================================================================================== 11. mutations
head('MUTATIONS: each rule cut, its check goes red')
const mutate = (b0, b1, from, to) => {
  const block = SRC.slice(b0, b1)
  if (block.split(from).length - 1 !== 1) return null
  return SRC.slice(0, b0) + block.replace(from, to) + SRC.slice(b1)
}
const M = (from, to) => mutate(B0, B1, from, to)
const MUTANTS = [
  ['the web address does not follow the English name', M("if (key === 'en' && d.auto && !d.locked) { d.slug = slugify(inp.value);", "if (false) { d.slug = slugify(inp.value);"),
    (js) => scen({ js }, async (t) => { await openDlg(t); await press(t.page.locator('.scat-root [data-scat-f="add"]')); await type(row(t, 6).locator('[data-scat-f="en"]'), 'Kids Wear'); return clean(await D(t)).rows[6].slug !== 'kids-wear' })],
  ['no name rule before Save', M('if (!v) e[p[0]] = t(p[1])', 'if (false) e[p[0]] = t(p[1])'),
    (js) => scen({ js }, async (t) => { await openDlg(t); await press(t.page.locator('.scat-root [data-scat-f="add"]')); await type(row(t, 6).locator('[data-scat-f="en"]'), 'Party'); await press(foot(t, 'save')); return posts(t, 'categories_save').length > 0 })],
  ['no duplicate rule', M("else if (Object.prototype.hasOwnProperty.call(seen, s)) e.slug = t('v_dup')", ''),
    (js) => scen({ js }, async (t) => { await openDlg(t); await press(t.page.locator('.scat-root [data-scat-f="add"]')); await type(row(t, 6).locator('[data-scat-f="en"]'), 'Women'); await type(row(t, 6).locator('[data-scat-f="ar"]'), 'نساء'); await press(foot(t, 'save')); return posts(t, 'categories_save').length > 0 })],
  ['"all" allowed', M("else if (s === 'all') e.slug = t('v_all')", ''),
    (js) => scen({ js }, async (t) => { await openDlg(t); await press(t.page.locator('.scat-root [data-scat-f="add"]')); await type(row(t, 6).locator('[data-scat-f="en"]'), 'All'); await type(row(t, 6).locator('[data-scat-f="ar"]'), 'الكل'); await press(foot(t, 'save')); return posts(t, 'categories_save').length > 0 })],
  ['a category with products can be removed', M('return !(d.saved && info && info.products.total > 0)', 'return true'),
    (js) => scen({ js }, async (t) => { await openDlg(t); return clean(await D(t)).rows[4].rm === 'on' })],
  ['Move products on while the list is changed', M('if (R.mv) R.mv.disabled = isDirty || S.busy', 'if (R.mv) R.mv.disabled = S.busy'),
    (js) => scen({ js }, async (t) => { await openDlg(t); await type(row(t, 0).locator('[data-scat-f="en"]'), 'Ladies'); return clean(await D(t)).rows[0].mv === 'on' })],
  ['no discard question', M("if (S.state === 'ready' && !S.busy && dirty()) { showConfirm(); return }", ''),
    (js) => scen({ js }, async (t) => { await openDlg(t); await type(row(t, 0).locator('[data-scat-f="en"]'), 'Ladies'); await press(foot(t, 'cancel')); return !(await t.page.evaluate(() => !!document.querySelector('.scat-root [role="alertdialog"]'))) })],
  ['the missing route read as a failure', M("function missingRoute(x) { return x.status === 404 && !!x.j && x.j.error === 'not_found' }", 'function missingRoute(x) { return false }'),
    (js) => scen({ js, mode: 'missing' }, async (t) => { await openDlg(t); return !/does not have the categories setup yet/.test(clean(await D(t)).body) })],
  ['refusal tokens not explained', M("if (code && Object.prototype.hasOwnProperty.call(STR.en, 'e_' + code)) return t('e_' + code)", ''),
    (js) => scen({ js, force: { categories_save: [409, { error: 'category_in_use' }] } }, async (t) => { await openDlg(t); await type(row(t, 0).locator('[data-scat-f="en"]'), 'Ladies'); await press(foot(t, 'save')); await sleep(200); return !/move its products first/.test(clean(await D(t)).alert) })],
  ['a lost built-in not put back', M('if (S.draft.some(function (d) { return d.slug === s })) return', 'return'),
    (js) => scen({ js, mode: 'drop-men' }, async (t) => { await openDlg(t); return !clean(await D(t)).rows.some((r) => r.slug === 'men') })],
  ['Escape in the move panel closes the dialog', M('if (S.moving) closeMove(); else requestClose()', 'requestClose()'),
    (js) => scen({ js }, async (t) => { await openDlg(t); await press(used(t, 'tops').locator('[data-scat-f="mv"]')); await t.page.keyboard.press('Escape'); await sleep(200); const d = await D(t); return !d || !!d.move })],
  ['focus not kept after Up', M("S.want = { k: String(d.k), f: dir < 0 ? 'up' : 'down', alt: dir < 0 ? 'down' : 'up' }", ''),
    (js) => scen({ js }, async (t) => { await openDlg(t); await press(row(t, 1).locator('[data-scat-f="up"]')); return clean(await D(t)).active !== 'men|down' })],
  ['Tab not kept in the dialog', M("if (e.key === 'Tab') trap(S.U.dlg, e)", ''),
    (js) => scen({ js }, async (t) => { await openDlg(t); for (let i = 0; i < 5; i++) await t.page.keyboard.press('Shift+Tab'); return !(await t.page.evaluate(() => !!document.activeElement.closest('.scat-dlg'))) })],
  ['names sent untrimmed', M('return { slug: d.slug, name_en: phpTrim(d.en), name_ar: phpTrim(d.ar), hidden: !!d.hidden }', 'return { slug: d.slug, name_en: d.en, name_ar: d.ar, hidden: !!d.hidden }'),
    (js) => scen({ js, force: { categories_save: [400, { error: 'x' }] } }, async (t) => { await openDlg(t); await type(row(t, 0).locator('[data-scat-f="en"]'), ' Ladies '); await press(foot(t, 'save')); const p = posts(t, 'categories_save').at(-1); return !p || p.b.list[0].name_en !== 'Ladies' })],
  ['the button appended at the end of the header', M("if (a) { if (a.nextSibling !== mine) head.insertBefore(mine, a.nextSibling) }", 'if (false) {}'),
    (js) => scen({ js }, async (t) => { await t.page.evaluate(() => { const x = document.querySelector('[data-sporta-cat-open]'); x.parentNode.appendChild(x) }); await t.page.mouse.click(5, 5); await sleep(700); return !(await t.page.evaluate(() => { const x = document.querySelector('[data-sporta-cat-open]'), p = x && x.previousElementSibling; return !!p && (p.hasAttribute('data-sporta-fab-open') || p.hasAttribute('data-sporta-prices-open')) })) })],
  ['no event when the list arrives', M('try { window.dispatchEvent(new CustomEvent(EVT)) } catch (e) {', 'try { void EVT } catch (e) {'),
    (js) => scen({ js, delay: 1500 }, async (t) => { await openEditor(t, 'tops-one'); await sleep(2200); return !(await sugg(t)).opts.includes('women=Women · نساء') })],
  ['the editor does not list the set-up categories', mutate(E0, E1, 'own.forEach(function (c) { var o = document.createElement(\'option\'); o.value = c.slug;', 'own.slice(0, 0).forEach(function (c) { var o = document.createElement(\'option\'); o.value = c.slug;'),
    (js) => scen({ js }, async (t) => { await openEditor(t, 'tops-one'); return !(await sugg(t)).opts.includes('women=Women · نساء') })],
  ['the editor calls a set-up name new', mutate(E0, E1, "if (isNewCat && own.some(function (c) { return low === c.slug || low === c.name_en.toLowerCase() || low === c.name_ar.toLowerCase() })) isNewCat = false", ''),
    (js) => scen({ js }, async (t) => { await openEditor(t, 'tops-one'); await catBox(t).fill('نساء'); await sleep(200); return (await sugg(t)).note !== '' })],
  ['the floating Save bar covers the foot', M("foot.setAttribute('data-sporta-nobar', '1')", 'void foot'),
    (js) => scen({ js }, async (t) => { await openDlg(t); await type(row(t, 1).locator('[data-scat-f="ar"]'), 'شباب'); await sleep(250); await press(foot(t, 'cancel')); return !(await t.page.evaluate(() => !!document.querySelector('.scat-root [role="alertdialog"]'))) })],
  ['a route change throws while the dialog is open', M('if (e && e.target && e.target.nodeType === 1 && S.root && S.root.contains(e.target)) return', 'if (e && e.target && S.root && S.root.contains(e.target)) return'),
    (js) => scen({ js }, async (t) => { await openDlg(t); await t.page.evaluate(() => { history.pushState({ x: 1 }, '', location.href); history.back() }); await sleep(400); return t.errs.length > 0 })],
  ['rows not held during a save', M('if (R[f]) R[f].readOnly = S.busy', ''),
    (js) => scen({ js, slow: { categories_save: 1200 } }, async (t) => { await openDlg(t); await type(row(t, 0).locator('[data-scat-f="en"]'), 'Ladies'); await press(foot(t, 'save')); return !(await t.page.evaluate(() => document.querySelector('.scat-root [data-scat="list"] > li:nth-child(2) [data-scat-f="en"]').readOnly)) })],
  ['LIVE DATA polls the categories read', mutate(L0, L1, '|catalogue|categories|inventory|', '|catalogue|inventory|'),
    (js) => scen({ js, live: { every: 300, tick: 250, quiet: 0, writeQuiet: 0 }, force: { stats: [404, { error: 'not_found' }], revenue: [404, { error: 'not_found' }] } }, async (t) => { await openDlg(t); await press(t.page.locator('.scat-root [data-scat-f="close"]')); await t.page.mouse.move(400, 400); await sleep(3500); return gets(t) > 1 })],
]
if (on('m')) for (const [name, js, run] of MUTANTS) {
  if (!js) { is(false, `MUTANT ${name}: its text is in the file exactly once`); continue }
  let caught = false
  try { caught = await run(js) } catch (e) { caught = false; console.log('  (mutant run error: ' + e.message.slice(0, 160) + ')') }
  is(caught, `MUTANT ${name}: the check goes red`)
}

await browser.close()
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
