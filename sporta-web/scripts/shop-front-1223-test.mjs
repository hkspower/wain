#!/usr/bin/env node
// SHOP FRONT 1223 (2026-12-23, owner: "improve topbar ux ui", "improve promtion ux ui", "improve ux ui all icons").
// The React storefront's top bar, its promotions, its totals and its icons, on a fresh build of THIS tree.
//
//   npm run test:shop-front-1223
//
// It builds the storefront into a folder of its own (never dist/), starts a private shop (MariaDB + PHP, race-rig),
// gives it a product on sale, a discount code, an automatic rule, free delivery from 20 KWD, a governorate with its own
// delivery fee and an announcement line, and measures the real pages in Arabic and English, on a phone and on a desktop.
//
// THE TOP BAR      the announcement line is one 28px line that honours what the owner set (tone, dot, alignment, link;
//                  an address off the site is never a link), and a finger gets 44px on it; the logo is on the screen's
//                  centre line; the language and bag buttons and every tab are 44px; the menu fits a 360px phone and
//                  scrolls only below that, fading on the side that has more and keeping the current page's tab in view;
//                  the bag button says how many pieces it holds; a hidden header comes back the moment something in it
//                  is focused, and the page does not jump; a header that holds the focus is not slid away; the line
//                  switched on or off since the last visit waits for the next page; the product page's bar is Back (to
//                  the listing the shopper came from) and the bag, and it is in its place from its first frame.
// PROMOTIONS       a sale is drawn one way (the price, the old price struck through, "-20%") beside the price and never
//                  on the photograph; the product page says what is saved; the bag, the drawer and both checkouts show
//                  the SERVER's figures (subtotal, each discount, delivery, total) and what is left for free delivery;
//                  a stale stored price is corrected; the discount code box says what happened, in words that can be
//                  read, asks one question at a time and keeps the focus; an amount is never broken or cut (the bag's
//                  rows, the drawer's lines on a 320px phone, the phone's pay bar).
// THE MONEY PATH   display only, and honest. A figure in a summary is the server's answer FOR THE BAG ON THE SCREEN, or
//                  it is a place holder: after a tap on "+" the old total leaves the page at once; an answer that comes
//                  late, or after a newer one, is dropped; when the server cannot answer nothing is called a total. The
//                  checkout asks with the governorate (itself: it does not lean on the old storefront's add-on script
//                  that adds one), so the fee is the order's own. No order is placed without a total
//                  the shopper has seen, and the order route is told that total (expected_total_fils). A saving is
//                  claimed only when the server's subtotal bears it out. The free-delivery amount and the fee are the
//                  shop's own, read on this page load, never a number in the source or in the browser's memory.
// NOTHING MOVES    the rows of a summary keep their places while an answer is on its way (and on the next visit to the
//                  same bag); the free-delivery line keeps its room on a first visit; the bag line's size row is there
//                  from the first paint; with "reduce motion" on, a place holder does not pulse and the bar does not slide.
// ICONS            the shop's drawings are the masters (brand/iconset); every icon is one of the scale's sizes and
//                  square, in the weight of its size; the arrows, the truck and the return point the other way in Arabic
//                  and nothing flips them twice; an icon-only control has a name and is 44px to a finger; the bin removes
//                  a line, the cross closes; the orange icons are the logo orange.
//
// THE RELEASE REVIEW  the announcement keeps its words beside the live add-on file; a signed-in new customer can order; a
//                  refusal says what it is, where the shopper is looking; the drawer on a sideways phone; the shop's bar on
//                  360px; the bag's size box; the full-screen photograph over everything; an order number in the address.
//
// MUTATION: each rule is cut in turn (CSS over the real page, a script before the app, an answer changed on its way, or
// a rebuilt storefront with one line changed) and its own check must go red.
//
// While working on it: SHOPFRONT_ONLY=top,promo,money,still,icons,review,rebuilt runs some parts, SHOPFRONT_BUILD=<folder> uses
// a build that is already made. A run with either is PARTIAL: it says so and exits 2, so it can never pass for the suite.
import { spawnSync, execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { startRig, WEB } from './lib/race-rig.mjs'
import { translations as TR } from '../src/i18n/translations.js'

let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + String(detail).slice(0, 360) : '')) } }
const near = (a, b, by = 1) => Math.abs(a - b) <= by
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const ONLY = (process.env.SHOPFRONT_ONLY || '').split(',').map((s) => s.trim()).filter(Boolean)
const PARTIAL = ONLY.length > 0 || !!process.env.SHOPFRONT_BUILD
const watchdog = setTimeout(() => { console.log('FAIL watchdog: the suite ran over 40 minutes'); process.exit(1) }, 40 * 60 * 1000)

// ---------- a build of this tree, in a folder of its own
const prebuilt = process.env.SHOPFRONT_BUILD && existsSync(join(process.env.SHOPFRONT_BUILD, 'index.html')) ? process.env.SHOPFRONT_BUILD : ''
const out = prebuilt || mkdtempSync(join(tmpdir(), 'sporta-shopfront-'))
if (!prebuilt) execFileSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'], { cwd: WEB, stdio: 'inherit' })
const rig = await startRig({ workers: 6 })
if (rig.skip) { console.log(`${rig.broken ? 'NOT RUN' : 'SKIP'} shop-front-1223: ${rig.skip}`); if (!prebuilt) rmSync(out, { recursive: true, force: true }); process.exit(rig.broken ? 1 : 0) }
const stage = (dir) => cpSync(dir, rig.STAGE, { recursive: true })
stage(out)

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
// A check and the way to break its rule, kept together. `run` answers true when the check STILL PASSES (which is the failure).
const mutants = []
const mutant = (name, run) => mutants.push({ name, run })
const runMutants = async () => {
  for (const m of mutants.splice(0)) { let ok; try { ok = await m.run() } catch (e) { ok = `threw ${e.message.slice(0, 120)}` } is(ok === false, `MUTANT ${m.name}: its check goes red`, ok === true ? 'the check still passed' : ok) }
}
// The rules that live in the script: the storefront is rebuilt with one line changed for each. Mutations that cannot
// touch each other's checks share a build (`group`); a mutation that would is given a build of its own.
const builds = new Map()
const inBuild = (group, mutation, name, run) => {
  if (!builds.has(group)) builds.set(group, { muts: [], cases: [] })
  const g = builds.get(group)
  if (mutation) g.muts.push(mutation)
  g.cases.push({ name, run })
}
const section = async (name, fn) => {
  if (ONLY.length && !ONLY.includes(name)) return
  console.log(`\n# ${name}`)
  await fn()
  await runMutants()
}

try {
  // ---------- the shop's data
  rig.rewriteApiConfig({ order_cooldown_seconds: 0, hide_products_without_photo: false, hide_products_without_sku: false })
  await rig.adminSignIn()
  await rig.sql('update products set active = 1')
  await rig.sql('update product_variants set stock = 60')
  const rows = (await rig.sql("select p.slug, p.price, min(v.size) from products p join product_variants v on v.slug = p.slug where p.price >= 6 and p.price <= 12 and v.size in ('S','M','L','XL') group by p.slug, p.price order by p.slug limit 2")).split('\n').map((l) => l.split('\t'))
  const [A, B] = rows.map(([slug, price, size]) => ({ slug, list: Number(price), size }))
  if (!A || !B) throw new Error('the seed has no two products priced between 6 and 12 KWD')
  const saleOn = () => rig.sql(`update products set sale_price = round(price * 0.8, 3) where slug = '${A.slug}'`)
  const saleOff = () => rig.sql(`update products set sale_price = null where slug = '${A.slug}'`)
  await rig.sql('update products set sale_price = null, sale_starts_at = null, sale_ends_at = null')
  await saleOn()
  A.price = Math.round(A.list * 800) / 1000; B.price = B.list
  await rig.sql('delete from discounts')
  await rig.sql(`insert into discounts (kind, code, label, type, value, min_order, category, starts_at, ends_at, usage_limit, used_count, active) values
    ('code','WELCOME10','Welcome 10%','percent',10,0,null,null,null,0,0,1), ('auto',null,'Over 40 KWD: 5 KWD off','fixed',5,40,null,null,null,0,0,1)`)
  // Delivery: 1 KWD, free from 20 KWD, and one governorate (Jahra) with a fee of its own.
  const JAHRA_FEE = 2500
  const setShipping = async ({ flat = 1000, free = 20000 } = {}) => {
    const now = (await rig.admin('shipping')).body ?? {}
    const zones = { ...(now.zones ?? {}) }
    zones.jahra = { enabled: true, time_en: '', time_ar: '', ...(zones.jahra ?? {}), fee_fils: JAHRA_FEE }
    return rig.admin('shipping_save', { method: 'POST', body: { v: now.v ?? 0, flat_fee_fils: flat, free_over_fils: free, zones } })
  }
  const saved = await setShipping()
  const BAR = { enabled: true, text_en: 'Delivery within 24 hours in Kuwait · Cash on delivery', text_ar: 'توصيل خلال ٢٤ ساعة داخل الكويت · الدفع نقدًا عند الاستلام', href: '/shop' }
  await rig.admin('settings_save', { method: 'POST', body: { name: 'promo_bar', value: BAR } })
  const pub = await (await fetch(`${rig.SITE}/api/api.php?r=shipping`)).json()
  is(saved.status === 200 && pub.free_over_fils === 20000 && pub.base_fee_fils === 1000 && pub.zones?.jahra?.fee_fils === JAHRA_FEE, 'setup: delivery is 1 KWD, free from 20 KWD, and 2.5 KWD to Jahra', JSON.stringify({ s: saved.status, pub }).slice(0, 240))
  const list = await (await fetch(`${rig.SITE}/api/api.php?r=products`)).json()
  const liveA = list.find((p) => p.slug === A.slug)
  is(liveA?.on_sale === true && near(liveA.price, A.price, 0.001), 'setup: one product is on sale at 20% off', JSON.stringify(liveA ?? {}).slice(0, 160))
  const names = Object.fromEntries(list.map((p) => [p.slug, { en: p.name_en ?? p.name?.en ?? p.slug, ar: p.name_ar ?? p.name?.ar ?? p.slug }]))
  // What the server says a bag comes to, asked directly (the page's figures are held to this).
  const ask = async (bag, code = '', governorate) => (await fetch(`${rig.SITE}/api/api.php?r=discount`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: bag.map((l) => ({ slug: l.slug, qty: l.qty, size: l.size })), code, ...(governorate ? { governorate } : {}) }) })).json()

  const line = (p, qty, stored = p.price) => ({ key: `${p.slug}__${p.size}__-`, slug: p.slug, size: p.size, fit: null, sku: null, name: names[p.slug] ?? { en: p.slug, ar: p.slug }, price: stored, image: '', qty })
  const qFor = (kwd, p) => Math.ceil(kwd / p.price)
  const BAGS = {
    small: [line(A, 1)],                                   // under 20 KWD: a fee, and something left to free delivery
    two: [line(A, 2)],                                     // 16 KWD: one more piece reaches free delivery
    free: [line(A, qFor(20.5, A)), line(B, 1)],            // over 20 KWD: delivery is free
    rule: [line(A, qFor(41, A)), line(B, 1)],              // over 40 KWD: the automatic rule takes 5 KWD off
    stale: [line(A, 2, A.list)],                           // the browser remembers the price from before the sale
  }
  const pieces = (bag) => bag.reduce((n, l) => n + l.qty, 0)
  const SAVED = { name: 'Fatima Al-Sabah', phone: '99887766', governorate: 'hawalli', area: 'Salmiya', block: '4', street: '12', building: '5', floor: '', flat: '', note: '' }

  // ---------- one page
  const H = { 320: 568, 360: 740, 390: 844, 1280: 800 }
  const QUOTE = /api\.php\?r=discount/, ORDER = /api\.php\?r=order/, SHIPPING = /api\.php\?r=shipping/, SLIDES = /api\.php\?r=slides/, STOCK = /api\.php\?r=stock/, PRODUCTS = /api\.php\?r=products/
  async function open(path, w, lang, { bag = null, bar = null, css = '', init = '', keep = null, slow = false, deliver = null, before = null, mobile = false, store = null, until = 'networkidle' } = {}) {
    const ctx = keep ?? await browser.newContext({ viewport: { width: w, height: H[w] ?? 844 }, deviceScaleFactor: 1, hasTouch: w < 1024, ...(mobile ? { isMobile: true } : {}) })
    // Seeded once for the whole context (a second tab must find the bag as the first one left it).
    if (!keep) await ctx.addInitScript(([b, d, st]) => { try { if (!localStorage.getItem('__seeded')) { localStorage.setItem('__seeded', '1'); if (b) localStorage.setItem('sporta_cart', b); if (d) localStorage.setItem('sporta.delivery', d); for (const [k, v] of Object.entries(st || {})) localStorage.setItem(k, v) } } catch {} }, [bag ? JSON.stringify(bag) : null, deliver ? JSON.stringify(deliver) : null, store])
    if (init && !keep) await ctx.addInitScript(init)
    const page = await ctx.newPage()
    const errs = []
    page.on('pageerror', (e) => errs.push(e.message.slice(0, 160)))
    await page.route(/typekit|fonts\.googleapis|gstatic|google-analytics|googletagmanager/, (r) => r.abort())
    if (bar) await page.route(SLIDES, async (route) => { const res = await route.fetch(); const j = await res.json(); j.promo_bar = { ...j.promo_bar, ...bar }; await route.fulfill({ response: res, json: j }) })
    // Every pricing question the page asks and every answer it gets, in order.
    const quotes = [], asked = [], orders = []
    page.on('request', (req) => { if (req.method() !== 'POST') return; try { if (QUOTE.test(req.url())) asked.push(JSON.parse(req.postData() || '{}')); if (ORDER.test(req.url())) orders.push(JSON.parse(req.postData() || '{}')) } catch {} })
    page.on('response', async (res) => { if (QUOTE.test(res.url()) && res.request().method() === 'POST') { try { quotes.push(await res.json()) } catch {} } })
    if (before) await before(page)
    // (a page that holds an answer back from its first request never falls quiet: it is waited for by what it draws)
    await page.goto(`${rig.SITE}${path}${lang === 'en' ? (path.includes('?') ? '&' : '?') + 'lang=en' : ''}`, { waitUntil: until })
    if (until !== 'networkidle') await page.waitForSelector('.app-header, [data-ai-page]', { timeout: 20000 }).catch(() => {})
    if (css) await page.addStyleTag({ content: css })
    await page.waitForTimeout(slow || until !== 'networkidle' ? 1200 : 600)
    return { ctx, page, errs, quotes, asked, orders, close: () => ctx.close() }
  }
  const num = (s) => { const m = String(s ?? '').replace(/,/g, '').match(/\d+\.\d{3}/); return m ? Number(m[0]) : NaN }
  // Answers held on their way back to the page, let go one at a time or all at once.
  const holder = () => { const waiting = []; return { hold: () => new Promise((r) => waiting.push(r)), count: () => waiting.length, release: (i) => { if (i === undefined) { waiting.splice(0).forEach((r) => r()) } else { const r = waiting[i]; waiting[i] = () => {}; r?.() } } } }
  const held = async (page, pattern, h, when = () => true) => page.route(pattern, async (route) => { if (when(route.request())) await h.hold(); try { await route.continue() } catch { /* the page has gone */ } })
  const plus = (page, n = 0) => page.locator('main li button:has(svg[data-icon="plus"])').nth(n)
  const ROOT = { bag: '[data-bag-summary]', drawer: '[data-drawer-summary]', checkout: '[data-checkout-sums]' }
  // Wait for a summary to be busy (an answer on its way) or settled, instead of guessing how long that takes.
  const busy = (page, where, yes = true) => page.waitForFunction(([sel, yes]) => { const el = document.querySelector(sel); return !!el && (el.getAttribute('aria-busy') === 'true') === yes }, [ROOT[where], yes], { timeout: 10000 }).catch(() => {})
  // Let go of everything that is held, and of what the page asks next, until it has its answer.
  const drain = async (page, h, where) => { for (let i = 0; i < 6; i++) { h.release(); await page.waitForTimeout(350) } await busy(page, where, false); await page.waitForTimeout(250) }

  // =====================================================================================================
  // 1. THE TOP BAR
  // =====================================================================================================
  const head = (page, W) => page.evaluate((W) => {
    const R = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom } }
    const hd = document.querySelector('.app-header'), ann = document.querySelector('.tb-ann'), txt = document.querySelector('.tb-ann__text')
    const tabs = document.querySelector('.tb-tabs'), logo = document.querySelector('.tb-logo'), dot = document.querySelector('.tb-ann__dot'), go = ann?.querySelector('svg[data-icon="arrow-right"]')
    const bg = (el) => { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.fillStyle = getComputedStyle(el).backgroundColor; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3).join(',') }
    const drawn = (el) => !!el && el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== 'hidden'
    const cs = tabs ? getComputedStyle(tabs) : null
    return {
      header: R(hd), hidden: hd?.classList.contains('is-hidden') ?? null, ann: R(ann), annTag: ann?.tagName ?? '', annHref: ann?.getAttribute('href') ?? '', annBg: ann ? bg(ann) : '',
      annText: R(txt), annCut: txt ? txt.scrollWidth > txt.clientWidth + 1 : false, tone: ann?.dataset.tone ?? '', align: ann?.dataset.align ?? '',
      dot: drawn(dot), annArrow: drawn(go), annInX: R(document.querySelector('.tb-ann__in > :first-child')),
      logoMid: logo ? R(logo).x + R(logo).w / 2 : null, lang: R(document.querySelector('.tb-lang')), bag: R(document.querySelector('.tb-bag')), bagName: document.querySelector('.tb-bag')?.getAttribute('aria-label') ?? '',
      badge: document.querySelector('.tb-badge')?.textContent.trim() ?? '', tabs: tabs ? { sw: tabs.scrollWidth, cw: tabs.clientWidth, more: tabs.dataset.more ?? '', left: Math.abs(tabs.scrollLeft), fade: (cs.maskImage && cs.maskImage !== 'none') || (cs.webkitMaskImage && cs.webkitMaskImage !== 'none') } : null,
      tabBoxes: [...document.querySelectorAll('.tb-tab')].map((t) => R(t)), current: document.querySelector('.tb-tab[aria-current="page"]') ? R(document.querySelector('.tb-tab[aria-current="page"]')) : null,
      sideways: document.documentElement.scrollWidth - W, scrollY: Math.round(scrollY), rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
    }
  }, W)
  const bagSays = (lang, n) => (n > 0 ? `${TR[lang].nav.cart}: ${TR[lang].checkout.itemsCount(n)}` : TR[lang].nav.cart)

  await section('top', async () => {
    const fits = (m, w) => m.lang?.h >= 43.5 && m.lang?.w >= 43.5 && m.bag?.h >= 43.5 && m.bag?.w >= 43.5
    const tabsFit = (m) => m.tabBoxes.length >= 5 && m.tabBoxes.every((t) => t.w >= 43.5 && t.h >= 43.5)
    for (const lang of ['ar', 'en']) {
      for (const w of [320, 360, 390, 1280]) {
        const s = await open('/shop', w, lang, { bag: BAGS.free })
        const m = await head(s.page, w)
        const at = `${lang} ${w}px`
        is(s.errs.length === 0, `${at}: the shop opens without an error`, s.errs[0])
        is(m.sideways <= 0, `${at}: no sideways scroll`, m.sideways)
        // (the root font size follows the viewport: 1.75rem is 28px on a phone and 29.5px at 1280)
        is(m.ann && near(m.ann.h, 1.75 * m.rem, 0.6) && m.annText && m.annText.h <= 1.75 * m.rem + 1, `${at}: the announcement is one line, 1.75rem high (28px on a phone)`, JSON.stringify([m.ann?.h, m.annText?.h, m.rem]))
        is(fits(m), `${at}: language and bag are 44px targets`, JSON.stringify([m.lang, m.bag]))
        is(tabsFit(m), `${at}: every tab is a 44px target`, JSON.stringify(m.tabBoxes.map((t) => [Math.round(t.w), Math.round(t.h)])))
        if (w >= 360) {
          is(near(m.logoMid, w / 2, 1), `${at}: the logo is on the screen's centre line`, `${m.logoMid} of ${w}`)
          is(m.tabs.sw <= m.tabs.cw + 1 && m.tabs.more === '' && !m.tabs.fade, `${at}: the menu fits, nothing is cut and nothing fades`, JSON.stringify(m.tabs))
        } else {
          is(m.tabs.sw > m.tabs.cw && m.tabs.more !== '' && m.tabs.fade, `${at}: the menu scrolls and its cut edge fades`, JSON.stringify(m.tabs))
        }
        is(m.current && m.current.x >= -0.5 && m.current.r <= w + 0.5, `${at}: the current page's tab is on the screen`, JSON.stringify(m.current))
        is(m.badge === String(pieces(BAGS.free)) && m.bagName === bagSays(lang, pieces(BAGS.free)), `${at}: the bag shows and says its ${pieces(BAGS.free)} pieces ("${bagSays(lang, pieces(BAGS.free))}")`, `${m.badge} / ${m.bagName}`)
        await s.close()
      }
      // one piece, and none: the name follows the bag, and an empty bag has no badge
      for (const [bag, n] of [[BAGS.small, 1], [[], 0]]) {
        const s = await open('/about', 390, lang, { bag })
        const m = await head(s.page, 390)
        is(m.bagName === bagSays(lang, n) && m.badge === (n ? String(n) : ''), `${lang}: with ${n} in the bag the button says "${bagSays(lang, n)}"${n ? '' : ' and carries no number'}`, `${m.badge} / ${m.bagName}`)
        await s.close()
      }
    }
    mutant('the old tab padding and type size (the menu no longer fits 360px)', async () => {
      const s = await open('/shop', 360, 'en', { css: '.tb-tab{padding-inline:.75rem!important}.tb-tabs{font-size:.875rem!important;padding-inline:1rem!important}' })
      const m = await head(s.page, 360); await s.close(); return m.tabs.sw <= m.tabs.cw + 1
    })
    mutant('the logo row laid out as start / rest / end (the logo leaves the centre line)', async () => {
      const s = await open('/shop', 390, 'en', { css: '[data-top-row]{grid-template-columns:auto minmax(0,1fr) auto!important}' })
      const m = await head(s.page, 390); await s.close(); return near(m.logoMid, 195, 1)
    })
    mutant('the language and bag buttons 36px', async () => {
      const s = await open('/shop', 390, 'en', { css: '.tb-tool{min-width:2.25rem!important;min-height:2.25rem!important}' })
      const m = await head(s.page, 390); await s.close(); return fits(m)
    })
    mutant('the tabs 32px high', async () => {
      const s = await open('/shop', 390, 'en', { css: '.tb-tab{min-height:2rem!important;min-width:0!important}' })
      const m = await head(s.page, 390); await s.close(); return tabsFit(m)
    })
    mutant('the cut edge of a scrolling menu not faded', async () => {
      const s = await open('/shop', 320, 'en', { css: '.tb-tabs[data-more]{-webkit-mask-image:none!important;mask-image:none!important}' })
      const m = await head(s.page, 320); await s.close(); return m.tabs.sw > m.tabs.cw && m.tabs.more !== '' && m.tabs.fade
    })
    inBuild('bar', { file: '/src/components/Navbar.jsx', from: 'aria-label={bagLabel}', to: 'aria-label={t.nav.cart}' }, 'the bag button no longer says how many pieces it holds', async () => {
      const s = await open('/about', 390, 'en', { bag: BAGS.free }); const m = await head(s.page, 390); await s.close(); return m.bagName === bagSays('en', pieces(BAGS.free))
    })

    // what the owner set for the announcement line
    const LONG = 'Free delivery over 20 KWD this week only, on every order placed before Thursday midnight, across all six governorates of Kuwait, cash or KNET'
    const barCase = async (bar, css = '') => { const s = await open('/about', 390, 'en', { bar, css }); const m = await head(s.page, 390); await s.close(); return m }
    const BARS = [
      ['tone ink', { tone: 'ink' }, (m) => m.annBg === '11,13,16' && m.tone === 'ink'],
      ['tone silver', { tone: 'silver' }, (m) => m.annBg === '232,234,237' && m.tone === 'silver'],
      ['tone brand', { tone: 'brand' }, (m) => m.annBg === '255,123,23'],
      ['no dot', { show_dot: false }, (m) => m.dot === false],
      ['a dot', { show_dot: true }, (m) => m.dot === true],
      // (a short sentence: the shop's own nearly fills a phone's line, and then both sides start at the same place)
      ['aligned to the start', { alignment: 'start', text_en: 'Free delivery' }, (m) => m.align === 'start' && m.annInX && m.annInX.x <= 24],
      ['centred', { alignment: 'center', text_en: 'Free delivery' }, (m) => m.align === 'center' && m.annInX && m.annInX.x > 90],
      ['a link with its arrow', { href: '/shop?category=men' }, (m) => m.annTag === 'A' && m.annHref.startsWith('/shop?category=men') && m.annArrow],
      ['no link: plain words, no arrow', { href: '' }, (m) => m.annTag === 'P' && !m.annArrow],
      ['an address off the site is not a link', { href: '//evil.example/x' }, (m) => m.annTag === 'P'],
      ['an absolute address is not a link', { href: 'https://evil.example/' }, (m) => m.annTag === 'P'],
    ]
    for (const [what, bar, test] of BARS) {
      const m = await barCase(bar)
      is(test(m), `announcement: ${what}`, JSON.stringify({ bg: m.annBg, tone: m.tone, dot: m.dot, align: m.align, tag: m.annTag, href: m.annHref, x: m.annInX?.x }))
    }
    const barTest = (what) => BARS.find((b) => b[0] === what)
    mutant('every tone drawn as the orange one', async () => { const [, bar, test] = barTest('tone ink'); return test(await barCase(bar, '.tb-ann--ink,.tb-ann--silver{background:#ff7b17!important}')) })
    mutant('the silver tone drawn as ink', async () => { const [, bar, test] = barTest('tone silver'); return test(await barCase(bar, '.tb-ann--silver{background:#0b0d10!important}')) })
    mutant('the dot not drawn', async () => { const [, bar, test] = barTest('a dot'); return test(await barCase(bar, '.tb-ann__dot{display:none!important}')) })
    mutant('the line centred whatever the owner chose', async () => { const [, bar, test] = barTest('aligned to the start'); return test(await barCase(bar, '.tb-ann__in{justify-content:center!important}')) })
    mutant('a link with no arrow', async () => { const [, bar, test] = barTest('a link with its arrow'); return test(await barCase(bar, '.tb-ann__go{display:none!important}')) })
    inBuild('bar', { file: '/src/components/Navbar.jsx', from: '{(bar ? bar.show_dot : true) && ', to: '{(bar ? true : true) && ' }, 'the dot drawn although the owner switched it off', async () => { const [, bar, test] = barTest('no dot'); return test(await barCase(bar)) })
    inBuild('bar', { file: '/src/components/Navbar.jsx', from: "? b.href : ''", to: '? b.href : String(b.href ?? "")' }, 'the announcement takes any address: an address off the site becomes a link', async () => { const [, bar, test] = barTest('an address off the site is not a link'); return test(await barCase(bar)) })

    for (const lang of ['ar', 'en']) {
      const s = await open('/about', 320, lang, { bar: { text_en: LONG, text_ar: 'توصيل مجاني للطلبات من ٢٠ د.ك هذا الأسبوع فقط لكل طلب قبل منتصف ليل الخميس في جميع محافظات الكويت الست نقدًا أو كي نت' } })
      const m = await head(s.page, 320)
      is(m.annText.h <= 1.75 * m.rem + 1 && m.annCut && near(m.ann.h, 1.75 * m.rem, 0.6) && m.sideways <= 0, `${lang} 320px: a long announcement stays one line and ends in an ellipsis`, JSON.stringify([m.annText.h, m.annCut, m.sideways]))
      await s.close()
    }
    mutant('the announcement allowed to wrap', async () => {
      const s = await open('/about', 320, 'en', { bar: { text_en: LONG }, css: '.tb-ann__text{white-space:normal!important}' })
      const m = await head(s.page, 320); await s.close(); return m.annText.h <= 1.75 * m.rem + 1
    })
    // A finger gets 44px on the line's link: the 16px under the 28px line take the tap too, and the row's own controls
    // keep their whole boxes.
    const tap = async (css = '') => {
      const s = await open('/about', 390, 'en', { mobile: true, css })
      const m = await s.page.evaluate(() => {
        const ann = document.querySelector('a.tb-ann'), r = ann.getBoundingClientRect(), bag = document.querySelector('.tb-bag').getBoundingClientRect()
        const at = (x, y) => document.elementFromPoint(x, y)
        return { coarse: matchMedia('(pointer: coarse)').matches, lineH: r.height, under: ann.contains(at(60, r.bottom + 13)), bagTop: !!at(bag.left + bag.width / 2, bag.top + 2)?.closest('.tb-bag'), logo: !!at(innerWidth / 2, r.bottom + 30)?.closest('.tb-logo') }
      })
      await s.close(); return m
    }
    {
      const m = await tap()
      is(m.coarse && m.under && m.lineH + 16 >= 43.5, 'on a touch screen the announcement link takes a tap up to 44px down', JSON.stringify(m))
      is(m.bagTop && m.logo, 'and the bag button and the logo under it keep their whole boxes', JSON.stringify(m))
    }
    mutant('the tap strip under the announcement link removed', async () => (await tap('a.tb-ann::after{display:none!important}')).under)
    mutant('the row\'s controls no longer drawn above the tap strip', async () => (await tap('.tb-tool,.tb-logo{position:static!important}a.tb-ann::after{height:2rem!important}')).bagTop)

    // switched off: a visitor who has been here before gets the header at its final height from the first paint
    const offVisit = async (init = '') => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
      const first = await open('/about', 390, 'en', { bar: { enabled: false, live: false }, keep: ctx })
      const m1 = await head(first.page, 390)
      await first.page.close()
      if (init) await ctx.addInitScript(init)
      const page = await ctx.newPage()
      await page.route(SLIDES, async (route) => { await sleep(900); const res = await route.fetch(); const j = await res.json(); j.promo_bar = { ...j.promo_bar, enabled: false, live: false }; await route.fulfill({ response: res, json: j }) })
      await page.goto(`${rig.SITE}/contact?lang=en`, { waitUntil: 'domcontentloaded' })
      await page.waitForSelector('.app-header [data-top-row]')
      const early = await page.evaluate(() => ({ h: document.querySelector('.app-header').getBoundingClientRect().height, ann: !!document.querySelector('.tb-ann') }))
      await page.waitForTimeout(1600)
      const late = await page.evaluate(() => ({ h: document.querySelector('.app-header').getBoundingClientRect().height, ann: !!document.querySelector('.tb-ann') }))
      await ctx.close()
      return { m1, early, late }
    }
    {
      const { m1, early, late } = await offVisit()
      is(m1.ann === null, 'announcement off: no line once the shop has answered', JSON.stringify(m1.ann))
      is(!early.ann && !late.ann && near(early.h, late.h, 0.5), 'announcement off: on the next visit the header does not change height when the answer lands', JSON.stringify({ early, late }))
    }
    mutant('the last answer about the line not remembered', async () => { const { early, late } = await offVisit("try { localStorage.removeItem('sporta_bar') } catch {}"); return !early.ann && !late.ann && near(early.h, late.h, 0.5) })
    // switched off since the last visit: the line the visitor remembers stays for this page (taking it away would move
    // everything under a reader) and is gone on the next one
    const switched = async () => {
      const remembered = JSON.stringify({ live: true, text_en: 'Remembered line', text_ar: 'سطر محفوظ', href: '', tone: 'brand', show_dot: true, alignment: 'center' })
      const s = await open('/contact', 390, 'en', { store: { sporta_bar: remembered }, before: (page) => page.route(SLIDES, async (route) => { await sleep(500); const res = await route.fetch(); const j = await res.json(); j.promo_bar = { ...j.promo_bar, enabled: false, live: false }; await route.fulfill({ response: res, json: j }) }) })
      await s.page.waitForTimeout(900)
      const same = await head(s.page, 390)
      await s.page.locator('.tb-tab', { hasText: 'About' }).click(); await s.page.waitForTimeout(700)
      const next = await head(s.page, 390)
      await s.close()
      return { same, next }
    }
    {
      const { same, next } = await switched()
      is(!!same.ann && next.ann === null, 'a line switched off since the last visit stays for this page and is gone on the next', JSON.stringify([!!same.ann, next.ann]))
    }
    inBuild('bar', { file: '/src/components/Navbar.jsx', from: 'if (!shown || shown.live === next.live) {', to: 'if (true) {' }, 'a line switched off is taken away under the reader', async () => !!(await switched()).same.ann)

    // hide on scroll; back at once, without a jump, when something in it is focused
    const hideAndFocus = async (init = '') => {
      const s = await open('/shop', 390, 'en', { init })
      await s.page.mouse.wheel(0, 900); await s.page.waitForTimeout(700)
      const before = await head(s.page, 390)
      await s.page.evaluate(() => document.querySelector('.tb-tab').focus()); await s.page.waitForTimeout(500)
      const after = await head(s.page, 390)
      await s.close()
      return { before, after }
    }
    {
      const { before, after } = await hideAndFocus()
      is(before.hidden === true, 'scrolling down hides the header', JSON.stringify(before.header))
      is(after.hidden === false && after.header.b >= 100, 'focus inside a hidden header brings it back at once', JSON.stringify([after.hidden, after.header.b]))
      is(near(after.scrollY, before.scrollY, 2), 'and the page does not jump', `${before.scrollY} -> ${after.scrollY}`)
    }
    mutant('the header never hears the focus', async () => {
      // (without the header's own handler the browser scrolls the page to the focused tab, which is what brings the header back)
      const { before, after } = await hideAndFocus("window.addEventListener('focusin', (e) => e.stopImmediatePropagation(), true)")
      return after.hidden === false && near(after.scrollY, before.scrollY, 2)
    })
    // a header that holds the focus is not slid away from under it
    const focusThenScroll = async () => {
      const s = await open('/shop', 390, 'en')
      await s.page.evaluate(() => document.querySelector('.tb-tab').focus())
      await s.page.mouse.wheel(0, 900); await s.page.waitForTimeout(700)
      const m = await head(s.page, 390); await s.close(); return m
    }
    {
      const m = await focusThenScroll()
      is(m.scrollY > 300 && m.hidden === false, 'a header that holds the keyboard\'s focus is not slid away on the way down', JSON.stringify([m.scrollY, m.hidden]))
    }
    inBuild('bar', { file: '/src/components/Navbar.jsx', from: 'setHidden(y > lastY.current && !headerRef.current?.contains(document.activeElement))', to: 'setHidden(y > lastY.current)' }, 'the header slides away with the focus in it', async () => (await focusThenScroll()).hidden === false)

    // the current page's tab is brought into view when the row scrolls (a large text setting on a small phone)
    const bigText = async () => {
      const s = await open('/contact', 320, 'en', { init: "(() => { const add = () => { const st = document.createElement('style'); st.textContent = 'html{font-size:22px!important}'; document.documentElement.appendChild(st) }; if (document.documentElement) add(); else new MutationObserver((_, o) => { if (document.documentElement) { o.disconnect(); add() } }).observe(document, { childList: true }) })()" })
      const m = await head(s.page, 320); await s.close(); return m
    }
    {
      const m = await bigText()
      is(m.tabs.sw > m.tabs.cw + 60 && m.tabs.left > 20 && m.current && m.current.x >= -0.5 && m.current.r <= 320.5, 'at a large text setting the row scrolls to the current page\'s tab', JSON.stringify([m.tabs, m.current]))
    }
    inBuild('bar', { file: '/src/components/Navbar.jsx', from: "row.scrollBy({ left: a.left + a.width / 2 - (r.left + r.width / 2), behavior: 'instant' })", to: 'void 0' }, 'the current page\'s tab left off the screen', async () => { const m = await bigText(); return !!m.current && m.current.x >= -0.5 && m.current.r <= 320.5 })

    // the product page's slim bar
    const slim = async (lang, css = '') => {
      const s = await open(`/product/${A.slug}`, 390, lang, { bag: BAGS.small, css })
      const m = await s.page.evaluate(() => {
        const back = document.querySelector('.tb-back'), r = back?.getBoundingClientRect()
        return { h: document.querySelector('.app-header')?.getBoundingClientRect().height, back: r ? [r.width, r.height] : null, href: back?.getAttribute('href') ?? '', badge: document.querySelector('.tb-badge')?.textContent.trim() ?? '',
          bagName: document.querySelector('.tb-bag')?.getAttribute('aria-label') ?? '', a: document.querySelector('.tb-back svg')?.getScreenCTM().a ?? 0, icon: document.querySelector('.tb-back svg')?.dataset.icon }
      })
      await s.close(); return m
    }
    const slimOk = (m) => m.back && m.back[1] >= 43.5 && m.href.startsWith('/shop') && m.badge === '1'
    const backWay = (m, lang) => m.icon === 'arrow-left' && (lang === 'ar' ? m.a < 0 : m.a > 0)
    for (const lang of ['ar', 'en']) {
      const m = await slim(lang)
      is(slimOk(m) && m.bagName === bagSays(lang, 1), `${lang}: the product page's bar is Back (44px, to the shop) and the bag with its count`, JSON.stringify(m))
      is(backWay(m, lang), `${lang}: Back points against the way the page reads`, JSON.stringify([m.icon, m.a]))
    }
    mutant('the product page\'s Back 30px high', async () => slimOk(await slim('en', '.tb-back{min-height:1.875rem!important}')))
    mutant('Back pointing the same way in Arabic as in English', async () => backWay(await slim('ar', '.tb-back svg{scale:none!important}'), 'ar'))
    // Back returns to the listing the shopper was looking at
    const wayBack = async () => {
      const s = await open('/shop?category=men', 390, 'en')
      await s.page.locator('main article a[href^="/product/"]').first().click()
      await s.page.waitForURL(/\/product\//, { timeout: 8000 }).catch(() => {})
      await s.page.waitForTimeout(500)
      const href = await s.page.evaluate(() => document.querySelector('.tb-back')?.getAttribute('href') ?? '')
      await s.close(); return href
    }
    {
      const href = await wayBack()
      is(/^\/shop\?category=men/.test(href), 'the product page\'s Back returns to the listing the shopper came from', href)
    }
    inBuild('bar', { file: '/src/components/Navbar.jsx', from: 'lastShop.current = `${pathname}${search}`', to: "lastShop.current = '/shop'" }, 'Back forgets the listing', async () => /^\/shop\?category=men/.test(await wayBack()))
    // The slim bar is in its place from the first frame of the product page. A phone that had scrolled down the grid
    // (header slid away) saw it come down from above the screen while the product page was already there.
    const slimArrives = async () => {
      const s = await open('/shop', 390, 'en')
      await s.page.evaluate(() => window.scrollTo({ top: 400, behavior: 'instant' })); await s.page.waitForTimeout(400)
      const hidden = await s.page.evaluate(() => document.querySelector('.app-header').classList.contains('is-hidden'))
      // every frame from the tap on: where the bar's top edge is, once it is the product page's bar
      await s.page.evaluate(() => {
        window.__tops = []
        const tick = () => { const h = document.querySelector('.app-header'); if (h && h.querySelector('.tb-back')) window.__tops.push(Math.round(h.getBoundingClientRect().top)); if (window.__tops.length < 24) requestAnimationFrame(tick) }
        requestAnimationFrame(tick)
        // (a card that is on the screen, pressed from inside the page: nothing scrolls first)
        const a = [...document.querySelectorAll('main article a[href^="/product/"]')].find((x) => { const r = x.getBoundingClientRect(); return r.top > 60 && r.bottom < innerHeight - 20 })
        a.click()
      })
      await s.page.waitForURL(/\/product\//, { timeout: 8000 }).catch(() => {})
      await s.page.waitForTimeout(900)
      const tops = await s.page.evaluate(() => window.__tops)
      await s.close(); return { hidden, tops }
    }
    const inPlaceAtOnce = (r) => r.hidden && r.tops.length >= 6 && r.tops.every((y) => y === 0)
    {
      const r = await slimArrives()
      is(inPlaceAtOnce(r), 'the product page\'s bar is in its place from its first frame, also when the header was slid away as the card was tapped', JSON.stringify({ hidden: r.hidden, tops: r.tops.slice(0, 10) }))
    }
    inBuild('bar', { file: '/src/components/Navbar.jsx', from: '<header ref={headerRef} className="app-header sticky top-0 z-30 border-b border-white/10 bg-ink/95 text-white backdrop-blur">', to: '<header className="app-header sticky top-0 z-30 border-b border-white/10 bg-ink/95 text-white backdrop-blur">' }, 'the product page\'s bar slides in from above the screen', async () => inPlaceAtOnce(await slimArrives()))
  })

  // =====================================================================================================
  // 2. PROMOTIONS
  // =====================================================================================================
  // What a summary says, read off the page. `where` is bag | drawer | checkout.
  const sums = (page, where) => page.evaluate((where) => {
    const el = document.querySelector({ bag: '[data-bag-summary]', drawer: '[data-drawer-summary]', checkout: '[data-checkout-sums]' }[where])
    if (!el) return null
    const T = (n) => (n ? n.textContent.replace(/\s+/g, ' ').trim() : null)
    const tot = el.querySelector(`[data-${where}-total]`), free = el.querySelector('[data-free-delivery]'), lab = tot?.previousElementSibling
    const linesOf = (n) => { if (!n) return null; const r = document.createRange(); r.selectNodeContents(n); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size }
    return {
      busy: el.getAttribute('aria-busy') === 'true', waits: el.querySelectorAll('[data-sum-wait]').length,
      label: lab ? (lab.firstChild?.nodeType === 3 ? lab.firstChild.nodeValue.trim() : T(lab)) : null,
      total: T(tot), subtotal: T(el.querySelector(`[data-${where}-subtotal]`)), delivery: T(el.querySelector(`[data-${where}-delivery]`)),
      discounts: [...el.querySelectorAll(`[data-${where}-discount]`)].map(T), saved: T(el.querySelector(`[data-${where}-saved]`)),
      free: free?.dataset.freeDelivery ?? null, freeText: T(free?.querySelector('.free-delivery__line')), said: T(free?.querySelector('[data-free-said]')),
      // every digit drawn in the rows (their names too), the total and the free-delivery line: none may be there while
      // an answer is on its way
      figures: [...el.querySelectorAll(`dl, [data-${where}-total], [data-free-delivery]`)].map((n) => n.textContent).join(' ').replace(/[^0-9\u0660-\u0669]/g, ''),
      amountLines: linesOf(el.querySelector(`[data-${where}-discount] .amount`)), noquote: T(el.querySelector('[data-checkout-noquote]')), text: el.innerText.replace(/\s+/g, ' ').trim(),
      goY: Math.round((el.querySelector('a.btn-primary') ?? document.querySelector('aside button[type=submit]'))?.getBoundingClientRect().top ?? -1),
    }
  }, where)
  // The bag page's lines.
  const bagLinesOf = (page) => page.evaluate(() => ({
    lineTotals: [...document.querySelectorAll('[data-line-total]')].map((d) => d.textContent.trim()), lines: document.querySelectorAll('[data-line-total]').length,
    trash: document.querySelectorAll('main svg[data-icon="trash"]').length, cross: document.querySelectorAll('main svg[data-icon="close"]').length,
    removeIn: [...document.querySelectorAll('main svg[data-icon="trash"]')].every((s) => { const r = s.closest('button').getBoundingClientRect(); return r.left >= -0.5 && r.right <= document.documentElement.clientWidth + 0.5 && r.width >= 43.5 && r.height >= 43.5 }),
    steps: [...document.querySelectorAll('[data-line-total]')].map((d) => [...d.closest('li').querySelectorAll('button')].filter((b) => /minus|plus/.test(b.querySelector('svg')?.dataset.icon ?? '')).map((b) => { const r = b.getBoundingClientRect(); return Math.min(r.width, r.height) })).flat(),
    stepY: Math.round(document.querySelector('main li button:has(svg[data-icon="plus"])')?.getBoundingClientRect().top ?? -1),
    sizeRows: document.querySelectorAll('main li select').length,
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }))

  await section('promo', async () => {
    const cardOf = (page) => page.evaluate((slug) => {
      const drawn = (el) => !!el && el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== 'hidden'
      const card = document.querySelector(`article[data-slug="${slug}"]`)
      const tag = card?.querySelector('[data-sale-tag]'), was = card?.querySelector('s.sale-was__price'), img = card?.querySelector('img, picture, svg[viewBox]')
      const hit = (a, b) => a && b && !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom)
      return { card: !!card, tag: drawn(tag) ? tag.textContent.trim() : '', dir: tag ? getComputedStyle(tag).direction : '', was: was?.textContent ?? '', struck: was ? getComputedStyle(was).textDecorationLine : '', sr: card?.querySelector('.sale-was .sr-only')?.textContent ?? '',
        onPhoto: hit(tag?.getBoundingClientRect(), img?.getBoundingClientRect()), photo: !!img, tags: [...document.querySelectorAll('[data-sale-tag]')].filter(drawn).length, sideways: document.documentElement.scrollWidth - innerWidth }
    }, A.slug)
    const off = (lang) => TR[lang].promo.off(20)
    for (const lang of ['ar', 'en']) {
      for (const w of [390, 1280]) {
        const s = await open('/shop', w, lang)
        const m = await cardOf(s.page)
        const at = `${lang} ${w}px`
        is(m.card && m.tag === '-20%' && m.dir === 'ltr', `${at}: the card of a product on sale carries "-20%", minus first`, JSON.stringify(m))
        is(near(num(m.was), A.list, 0.001) && /line-through/.test(m.struck) && m.sr.includes(off(lang)), `${at}: the old price is struck through, and said in words to a screen reader ("${off(lang)}")`, `${m.was} / ${m.struck} / ${m.sr}`)
        is(m.photo && m.onPhoto === false, `${at}: the sale mark stands beside the price, never on the photograph`)
        is(m.tags === 1, `${at}: only the product on sale carries a mark`, m.tags)
        await s.close()
      }
    }
    const cardWith = async (lang, css) => { const s = await open('/shop', 390, lang, { css }); const m = await cardOf(s.page); await s.close(); return m }
    mutant('the sale mark follows the page direction ("20%-" in Arabic)', async () => (await cardWith('ar', '[data-sale-tag]{direction:rtl!important}')).dir === 'ltr')
    mutant('the sale mark laid over the photograph', async () => (await cardWith('en', 'article{position:relative}[data-sale-tag]{position:absolute!important;top:3rem;inset-inline-start:1rem}')).onPhoto === false)
    mutant('the sale mark not drawn', async () => { const m = await cardWith('en', '[data-sale-tag]{display:none!important}'); return m.tag === '-20%' && m.tags === 1 })
    mutant('the old price not struck through', async () => /line-through/.test((await cardWith('en', 's.sale-was__price{text-decoration:none!important}')).struck))
    const productOf = async (lang, w, css = '') => {
      const s = await open(`/product/${A.slug}`, w, lang, { css })
      // (what is DRAWN: the innerText of an element that is not rendered is its whole text, so a hidden line would still "say" it)
      const m = await s.page.evaluate(() => { const drawn = (el) => !!el && el.getBoundingClientRect().width > 0 && getComputedStyle(el).visibility !== 'hidden'; const tag = document.querySelector('main [data-sale-tag]'), save = document.querySelector('[data-sale-save]'); return { tag: drawn(tag) ? tag.textContent.trim() : '', save: drawn(save) ? save.innerText : '', sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth } })
      await s.close(); return m
    }
    for (const lang of ['ar', 'en']) {
      for (const w of [320, 360, 1280]) {
        const m = await productOf(lang, w)
        is(m.tag === '-20%' && near(num(m.save), A.list - A.price, 0.001), `${lang} ${w}px: the product page shows the cut and what is saved`, JSON.stringify(m))
        is(m.sideways <= 0, `${lang} ${w}px: the product page does not scroll sideways`, m.sideways)
      }
    }
    mutant('the product page no longer says what is saved', async () => near(num((await productOf('en', 390, '[data-sale-save]{display:none!important}')).save), A.list - A.price, 0.001))
    mutant('the product page\'s price row not allowed to wrap', async () => (await productOf('en', 320, 'main p.text-accent{flex-wrap:nowrap!important}main p.text-accent *{flex:none!important}')).sideways <= 0)

    // the bag: the server's figures
    for (const lang of ['ar', 'en']) {
      for (const [name, w] of [['small', 390], ['free', 390], ['rule', 320], ['rule', 1280]]) {
        const s = await open('/cart', w, lang, { bag: BAGS[name], slow: true })
        const m = await sums(s.page, 'bag'), l = await bagLinesOf(s.page), q = s.quotes.at(-1) ?? {}
        const at = `${lang} ${w}px, the ${name} bag`
        is(s.errs.length === 0 && !!m, `${at}: the bag page opens (a line with a size used to crash it)`, s.errs[0])
        is(m && near(num(m.subtotal), Number(q.subtotal), 0.001) && near(num(m.total), Number(q.total), 0.001) && m.label === TR[lang].cart.total, `${at}: subtotal and total are the server's`, JSON.stringify({ page: [m?.subtotal, m?.total, m?.label], server: [q.subtotal, q.total] }))
        is(m && m.discounts.length === (q.applied ?? []).length && m.discounts.every((d, i) => near(num(d), Number(q.applied[i].amount), 0.001) && d.includes(q.applied[i].label)), `${at}: every discount the server applied has its own row, by name`, JSON.stringify({ page: m?.discounts, server: q.applied }))
        if (name === 'small') {
          is(q.delivery_free !== true && near(num(m.delivery), Number(q.delivery), 0.001) && m.free === 'left' && near(num(m.freeText), 20 - Number(q.subtotal) + Number(q.discount ?? 0), 0.001), `${at}: a delivery fee, and what is left for free delivery`, JSON.stringify({ d: m.delivery, f: m.free, t: m.freeText, q: [q.delivery, q.subtotal] }))
        } else {
          is(q.delivery_free === true && m.delivery === TR[lang].promo.free && m.free === 'reached' && m.freeText === TR[lang].promo.freeReached, `${at}: delivery is free and the page says so`, JSON.stringify({ d: m.delivery, f: m.free, q: q.delivery_free }))
        }
        const savedWant = BAGS[name].filter((x) => x.slug === A.slug).reduce((n, x) => n + (A.list - A.price) * x.qty, 0) + Number(q.discount ?? 0)
        is(near(num(m.saved), savedWant, 0.002), `${at}: "You save" adds the sale and the discounts`, `${m.saved} want ${savedWant.toFixed(3)}`)
        is(l.trash === l.lines && l.cross === 0 && l.removeIn, `${at}: each line is removed by the bin, a 44px button inside the screen`, JSON.stringify([l.trash, l.lines, l.cross, l.removeIn]))
        is(l.steps.length === l.lines * 2 && l.steps.every((v) => v >= 43.5), `${at}: + and - are 44px`, JSON.stringify(l.steps))
        is(l.sideways <= 0, `${at}: no sideways scroll`, l.sideways)
        if (name === 'rule') is(m.amountLines === 1, `${at}: a discount's amount stays on one line`, m.amountLines)
        await s.close()
      }
    }
    mutant('amounts allowed to break after the minus', async () => {
      const s = await open('/cart', 320, 'en', { bag: BAGS.rule, slow: true, css: '.amount{white-space:normal!important;overflow-wrap:anywhere!important;display:inline-block;max-width:3ch}' })
      const m = await sums(s.page, 'bag'); await s.close(); return m.amountLines === 1
    })
    mutant('the bag page\'s + and - 32px', async () => {
      const s = await open('/cart', 390, 'en', { bag: BAGS.small, css: 'main li button:has(svg[data-icon="plus"]),main li button:has(svg[data-icon="minus"]){min-width:2rem!important;min-height:2rem!important;padding:0!important}' })
      const l = await bagLinesOf(s.page); await s.close(); return l.steps.every((v) => v >= 43.5)
    })
    // The figures are whatever the server says, to the fils: an answer changed on its way is what the page draws.
    // (No sum made in the browser could come to these figures.)
    const odd = async (path, where, bag, opt = {}) => {
      // `q` is what the SERVER said (before the change on the way), so the page is held to "the server's figure plus the
      // odd fils", whatever the browser's own sums would come to.
      let server = null
      const s = await open(path, opt.w ?? 390, 'en', { bag, slow: true, deliver: opt.deliver ?? null, before: (page) => page.route(QUOTE, async (route) => { const res = await route.fetch(); const j = await res.json(); if (res.ok()) server = j; const k = { ...j, subtotal: j.subtotal + 0.123, total: j.total + 0.123 + 0.25, delivery: j.delivery + 0.25, total_fils: j.total_fils + 373 }; await route.fulfill({ response: res, json: res.ok() ? k : j }) }) })
      if (where === 'drawer') { await s.page.click('.tb-bag'); await s.page.waitForTimeout(1500) }
      const m = await sums(s.page, where), q = server ?? {}
      await s.close(); return { m, q }
    }
    const oddOk = ({ m, q }, sub = true) => !!m && (!sub || near(num(m.subtotal), q.subtotal + 0.123, 0.0005)) && near(num(m.total), q.total + 0.373, 0.0005) && near(num(m.delivery), q.delivery + 0.25, 0.0005)
    const ODD = [['the bag page', '/cart', 'bag', BAGS.small, {}, true], ['the bag drawer', '/shop', 'drawer', BAGS.small, {}, false], ['the checkout', '/checkout', 'checkout', BAGS.small, { w: 1280 }, true], ['the quick checkout', '/checkout', 'checkout', BAGS.small, { deliver: SAVED }, true]]
    for (const [what, path, where, bag, opt, sub] of ODD) {
      const r = await odd(path, where, bag, opt)
      is(oddOk(r, sub), `${what} draws the server's own figures, to the fils (an answer changed on its way is what it shows)`, JSON.stringify({ page: [r.m?.subtotal, r.m?.delivery, r.m?.total], server: [r.q.subtotal, r.q.delivery, r.q.total] }))
    }
    inBuild('sums', { file: '/src/components/OrderSums.jsx', from: '{quote ? formatKWD(quote.subtotal, lang) : waiting ? <Wait /> : formatKWD(total, lang)}', to: '{quote ? formatKWD(total, lang) : waiting ? <Wait /> : formatKWD(total, lang)}' }, 'the subtotal row prints the browser\'s own sum', async () => oddOk(await odd('/cart', 'bag', BAGS.small), true))
    inBuild('sums', { file: '/src/pages/Cart.jsx', from: '{quote ? formatKWD(quote.total, lang) : waiting ? <Wait w="6.5rem" /> : formatKWD(total, lang)}', to: '{quote ? formatKWD(Number(quote.subtotal) + 1, lang) : formatKWD(total, lang)}' }, 'the bag page adds its own total up (subtotal plus a fee from the source)', async () => { const r = await odd('/cart', 'bag', BAGS.small); return near(num(r.m.total), r.q.total + 0.373, 0.0005) })
    inBuild('sums', { file: '/src/components/CartDrawer.jsx', from: '{quote ? formatKWD(quote.total, lang) : waiting ? <Wait w="6rem" /> : formatKWD(total, lang)}', to: '{quote ? formatKWD(total, lang) : formatKWD(total, lang)}' }, 'the drawer prints the browser\'s own sum as the total', async () => { const r = await odd('/shop', 'drawer', BAGS.small); return near(num(r.m.total), r.q.total + 0.373, 0.0005) })
    inBuild('sums', { file: '/src/components/OrderSums.jsx', from: '{quote ? formatKWD(quote.total, lang) : waiting ? <Wait w="6rem" /> : formatKWD(total, lang)}', to: '{quote ? formatKWD(total, lang) : formatKWD(total, lang)}' }, 'both checkouts print the browser\'s own sum as the total', async () => { const a = await odd('/checkout', 'checkout', BAGS.small, { w: 1280 }), b = await odd('/checkout', 'checkout', BAGS.small, { deliver: SAVED }); return near(num(a.m.total), a.q.total + 0.373, 0.0005) || near(num(b.m.total), b.q.total + 0.373, 0.0005) })
    inBuild('sums', { file: '/src/components/OrderSums.jsx', from: '(quote.delivery > 0 ? formatKWD(quote.delivery, lang) :', to: '(quote.delivery > 0 ? formatKWD(1, lang) :' }, 'the delivery fee is a number in the source', async () => { const r = await odd('/cart', 'bag', BAGS.small); return near(num(r.m.delivery), r.q.delivery + 0.25, 0.0005) })

    {
      const s = await open('/cart', 390, 'en', { bag: BAGS.stale, slow: true })
      const l = await bagLinesOf(s.page)
      is(near(num(l.lineTotals[0]), A.price * 2, 0.001), 'a price the browser remembered from before the sale is corrected to the shop\'s', `${l.lineTotals[0]} want ${(A.price * 2).toFixed(3)}`)
      await s.close()
    }
    inBuild('sums', { file: '/src/lib/useBagQuote.js', from: 'if (rows.length) reprice(', to: 'if (rows.length < 0) reprice(' }, 'a remembered price is never corrected', async () => { const s = await open('/cart', 390, 'en', { bag: BAGS.stale, slow: true }); const l = await bagLinesOf(s.page); await s.close(); return near(num(l.lineTotals[0]), A.price * 2, 0.001) })
    // the page never says "free" while the server charges a fee
    const feeAfterAll = async () => {
      const s = await open('/cart', 390, 'en', { bag: BAGS.free, slow: true, before: (page) => page.route(QUOTE, async (route) => { const res = await route.fetch(); const j = await res.json(); await route.fulfill({ response: res, json: { ...j, delivery_free: false, delivery: 1, total: Number(j.total) + 1, total_fils: j.total_fils + 1000 } }) }) })
      const m = await sums(s.page, 'bag'); await s.close(); return m
    }
    {
      const m = await feeAfterAll()
      is(m.free !== 'reached' && m.freeText !== TR.en.promo.freeReached && near(num(m.delivery), 1, 0.001), 'the bag never says delivery is free while the server charges a fee ("reached" is the server\'s word)', JSON.stringify([m.free, m.freeText, m.delivery]))
    }
    inBuild('sums', { file: '/src/lib/useBagQuote.js', from: 'const reached = quote.delivery_free === true', to: 'const reached = leftFils === 0' }, '"free delivery" worked out in the browser', async () => { const m = await feeAfterAll(); return m.free !== 'reached' })

    // the drawer
    const drawer = async (lang, w, bag, css = '') => {
      const s = await open('/shop', w, lang, { bag })
      await s.page.click('.tb-bag'); await s.page.waitForTimeout(1500)
      if (css) { await s.page.addStyleTag({ content: css }); await s.page.waitForTimeout(200) }
      const q = s.quotes.at(-1) ?? {}
      const m = await sums(s.page, 'drawer')
      const d = await s.page.evaluate(() => { const d = document.querySelector('.cart-drawer'), box = d.getBoundingClientRect(); return { close: d.querySelector('header button svg')?.dataset.icon, trash: d.querySelectorAll('svg[data-icon="trash"]').length, lines: d.querySelectorAll('[data-drawer-line]').length,
        totals: [...d.querySelectorAll('[data-drawer-line-total]')].map((e) => { const r = e.getBoundingClientRect(); return { t: e.textContent, in: r.left >= box.left + 8 && r.right <= box.right - 8, lines: new Set([...e.getClientRects()].map((x) => Math.round(x.top))).size } }), wide: d.scrollWidth - d.clientWidth } })
      await s.close(); return { m, d, q }
    }
    const linesIn = (d) => d.lines > 0 && d.totals.length === d.lines && d.totals.every((x) => x.in && x.lines === 1) && d.wide <= 0
    for (const lang of ['ar', 'en']) {
      const { m, d, q } = await drawer(lang, 390, BAGS.free)
      is(near(num(m.total), Number(q.total), 0.001) && m.label === TR[lang].cart.total && m.free === 'reached' && m.delivery === TR[lang].promo.free, `${lang}: the bag drawer shows the server's total and the free delivery`, JSON.stringify({ m, q: q.total }))
      is(d.close === 'close' && d.trash === d.lines && d.lines > 0, `${lang}: in the drawer the cross closes and the bin removes`, JSON.stringify(d))
      for (const w of [320, 390]) {
        const r = w === 390 ? { d } : await drawer(lang, w, BAGS.rule)
        is(linesIn(r.d), `${lang} ${w}px: every line's total stands inside the drawer, on one line (it stood past the screen's edge at 320px)`, JSON.stringify(r.d.totals))
      }
    }
    mutant('the drawer\'s line laid out as one row again', async () => linesIn((await drawer('en', 320, BAGS.rule, '[data-drawer-line]{display:flex!important;flex-wrap:nowrap!important}[data-drawer-line]>div{flex:none!important}')).d))

    // the checkout and its discount code box
    const coupon = async (lang, code, w = 390, css = '') => {
      const s = await open('/checkout', w, lang, { bag: BAGS.free, slow: true, css })
      const box0 = await s.page.evaluate(() => ({ label: !!document.querySelector('label[for="f-coupon"]'), box: !!document.querySelector('[data-coupon="box"]'), off: document.querySelector('[data-coupon="box"] button')?.getAttribute('aria-disabled'), dis: document.querySelector('[data-coupon="box"] button')?.disabled }))
      await s.page.fill('#f-coupon', code)
      await s.page.locator('[data-coupon="box"] button').first().click(); await s.page.waitForTimeout(1500)
      const m = await s.page.evaluate(() => {
        const px = (col) => { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3).join(',') }
        const on = document.querySelector('[data-coupon="applied"]'), err = document.getElementById('e-coupon'), inp = document.getElementById('f-coupon')
        const rm = on?.querySelector('button')?.getBoundingClientRect(), a = document.activeElement
        return { applied: !!on, appliedText: on?.textContent.replace(/\s+/g, ' ').trim() ?? '', remove: rm ? [rm.width, rm.height] : null, err: err?.textContent.trim() ?? '', errRole: err?.getAttribute('role') ?? '', errCol: err ? px(getComputedStyle(err).color) : '',
          invalid: inp?.getAttribute('aria-invalid') ?? '', describedBy: inp?.getAttribute('aria-describedby') ?? '', edge: inp ? px(getComputedStyle(inp).borderTopColor) : '',
          focus: a === document.body ? 'BODY' : (a?.closest('[data-coupon]')?.dataset.coupon ?? a?.tagName ?? ''), sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth }
      })
      return { s, m, box0, sum: await sums(s.page, 'checkout') }
    }
    const removed = async (page) => {
      await page.locator('[data-coupon="applied"] button').click(); await page.waitForTimeout(900)
      return page.evaluate(() => ({ box: !!document.querySelector('[data-coupon="box"]') && !document.querySelector('[data-coupon="applied"]'), focus: document.activeElement?.closest('[data-coupon]')?.dataset.coupon ?? document.activeElement?.tagName }))
    }
    for (const lang of ['ar', 'en']) {
      const { s, m, box0, sum } = await coupon(lang, 'WELCOME10')
      const q = s.quotes.at(-1) ?? {}
      is(box0.label && box0.box, `${lang}: the discount code box has a visible label`)
      is(box0.off === 'true' && box0.dis === false, `${lang}: with nothing typed, Apply says it is off without being switched off (it can still hold the focus)`, JSON.stringify(box0))
      is(m.applied && /WELCOME10/.test(m.appliedText) && m.remove && m.remove[0] >= 43.5 && m.remove[1] >= 43.5, `${lang}: an accepted code is shown with a 44px Remove`, JSON.stringify(m))
      is(m.focus === 'applied', `${lang}: the focus goes to the applied row, not to the top of the page`, m.focus)
      is(sum.discounts.some((r) => r.includes(TR[lang].promo.code.replace('{code}', 'WELCOME10'))) && sum.discounts.length === (q.applied ?? []).length && near(num(sum.total), Number(q.total), 0.001), `${lang}: the checkout lists the code as its own row, in the page's language, and the total is the server's`, JSON.stringify({ rows: sum.discounts, total: sum.total, q: [q.applied, q.total] }))
      is(m.sideways <= 0, `${lang}: the checkout does not scroll sideways`, m.sideways)
      const back = await removed(s.page)
      is(back.box && back.focus === 'box', `${lang}: Remove brings the box back, and the focus with it`, JSON.stringify(back))
      await s.close()
      const bad = await coupon(lang, 'NOPE')
      is(!bad.m.applied && bad.m.err === TR[lang].checkout.err.discount_unknown && bad.m.errRole === 'alert' && bad.m.invalid === 'true' && bad.m.describedBy === 'e-coupon', `${lang}: a refused code says why ("${TR[lang].checkout.err.discount_unknown}"), tied to the box`, JSON.stringify(bad.m))
      is(bad.m.errCol === '255,123,23' && bad.m.edge === '255,123,23', `${lang}: the refusal and the box's edge are the logo orange on the dark shop (6.3:1), not the dark step (3.1:1) and not red`, `${bad.m.errCol} / ${bad.m.edge}`)
      is(bad.m.focus === 'box', `${lang}: after a refusal the focus is still in the box`, bad.m.focus)
      await bad.s.close()
    }
    mutant('the refusal in the dark orange step', async () => {
      const { s, m } = await coupon('en', 'NOPE', 390, '#e-coupon{color:#b34d00!important}'); await s.close(); return m.errCol === '255,123,23'
    })
    mutant('the applied row\'s Remove 20px high', async () => {
      const { s, m } = await coupon('en', 'WELCOME10', 390, '[data-coupon="applied"] button{min-height:1.25rem!important;padding-block:0!important}'); await s.close(); return m.remove && m.remove[1] >= 43.5
    })
    inBuild('sums', { file: '/src/pages/Checkout.jsx', from: "setState({ busy: false, error: t.checkout.err[err.token] ?? t.checkout.err.failed })\n    } finally {", to: "setState({ busy: false, error: t.checkout.err.failed })\n    } finally {" }, 'a refused code no longer says why', async () => { const { s, m } = await coupon('en', 'NOPE'); await s.close(); return m.err === TR.en.checkout.err.discount_unknown })
    inBuild('sums', { file: '/src/pages/Checkout.jsx', from: "aria-describedby={state.error ? 'e-coupon' : undefined}", to: 'aria-describedby={undefined}' }, 'the refusal is not tied to the box', async () => { const { s, m } = await coupon('en', 'NOPE'); await s.close(); return m.describedBy === 'e-coupon' })
    inBuild('code', { file: '/src/pages/Checkout.jsx', from: 'type="button" onClick={apply} aria-disabled={idle} aria-busy={state.busy}', to: 'type="button" onClick={apply} disabled={idle} aria-busy={state.busy}' }, 'Apply is switched off while it holds the focus (the focus falls to the top of the page)', async () => { const { s, m } = await coupon('en', 'NOPE'); await s.close(); return m.focus === 'box' })
    inBuild('code', { file: '/src/pages/Checkout.jsx', from: "moved.current = 'on'\n", to: "moved.current = ''\n" }, 'the focus is dropped when the box turns into the applied row', async () => { const { s, m } = await coupon('en', 'WELCOME10'); await s.close(); return m.focus === 'applied' })
    inBuild('code', { file: '/src/pages/Checkout.jsx', from: "moved.current = 'off'; setCoupon('')", to: "moved.current = ''; setCoupon('')" }, 'the focus is dropped when Remove brings the box back', async () => { const { s } = await coupon('en', 'WELCOME10'); const back = await removed(s.page); await s.close(); return back.box && back.focus === 'box' })

    // a code in a bag that is short of free delivery: the gap is measured on the goods AFTER the discount
    // adding `add` reaches 20 KWD after the same share of discount, and two fils less does not
    const enough = (add, q) => { const paid = (q.subtotal - q.discount) / q.subtotal; return (q.subtotal + add) * paid >= 20 - 1e-6 && (q.subtotal + add - 0.002) * paid < 20 }
    const shortWithCode = async () => {
      const s = await open('/checkout', 1280, 'en', { bag: BAGS.two, slow: true })
      await s.page.fill('#f-coupon', 'WELCOME10'); await s.page.locator('[data-coupon="box"] button').first().click(); await s.page.waitForTimeout(1500)
      const m = await sums(s.page, 'checkout'), q = s.quotes.at(-1) ?? {}
      await s.close(); return { m, q }
    }
    {
      const { m, q } = await shortWithCode()
      is(Number(q.discount) > 0 && m.free === 'left' && enough(num(m.freeText), q), 'what is left for free delivery is measured on the goods after the discount, and adding exactly that reaches it (the discount comes off the added goods too)', JSON.stringify({ t: m.freeText, q: [q.subtotal, q.discount] }))
    }
    inBuild('sums', { file: '/src/lib/useBagQuote.js', from: 'const goodsFils = Math.round((Number(quote.subtotal) - Number(quote.discount || 0)) * 1000)', to: 'const goodsFils = Math.round(Number(quote.subtotal) * 1000)' }, 'the gap to free delivery forgets the discount', async () => { const { m, q } = await shortWithCode(); return m.free === 'left' && enough(num(m.freeText), q) })
    inBuild('live1', { file: '/src/lib/useBagQuote.js', from: '? Math.ceil(leftFils / sharePaid) : leftFils', to: '? leftFils : leftFils' }, 'the gap forgets that the added goods are discounted too', async () => { const { m, q } = await shortWithCode(); return m.free === 'left' && enough(num(m.freeText), q) })

    // the quick checkout (a returning shopper): the same rows as the full form, and 44px to change anything
    const quick = async (lang, w, css = '') => {
      const s = await open('/checkout', w, lang, { bag: BAGS.rule, deliver: SAVED, slow: true, css })
      const m = await sums(s.page, 'checkout'), q = s.quotes.at(-1) ?? {}
      const t = await s.page.evaluate(() => [...document.querySelectorAll('main section button[type=button], main section h2 a')].map((c) => { const r = c.getBoundingClientRect(); return [c.textContent.trim(), Math.round(r.width), Math.round(r.height)] }))
      const sideways = await s.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      await s.close(); return { m, q, t, sideways }
    }
    const quickRows = ({ m, q }) => !!m && (q.applied ?? []).length > 0 && m.discounts.length === q.applied.length && m.discounts.every((d, i) => near(num(d), q.applied[i].amount, 0.001)) && near(num(m.subtotal), q.subtotal, 0.001) && near(num(m.total), q.total, 0.001)
    for (const lang of ['ar', 'en']) {
      const r = await quick(lang, 390)
      is(quickRows(r) && r.m.delivery === TR[lang].promo.free, `${lang}: the quick checkout lists every discount and the delivery, as the full form does (it showed the total alone)`, JSON.stringify({ page: [r.m?.subtotal, r.m?.discounts, r.m?.delivery, r.m?.total], server: [r.q.subtotal, r.q.applied, r.q.total] }))
      is(r.t.length >= 2 && r.t.every(([, w, h]) => w >= 43.5 && h >= 43.5) && r.sideways <= 0, `${lang}: on the quick checkout "Change" and "Edit bag" are 44px`, JSON.stringify(r.t))
    }
    mutant('"Change" and "Edit bag" at their old size', async () => { const r = await quick('en', 390, 'main section button[type=button],main section h2 a{min-height:0!important;min-width:0!important;padding:0!important}'); return r.t.every(([, w, h]) => w >= 43.5 && h >= 43.5) })
    inBuild('sums', { file: '/src/components/OrderSums.jsx', from: '{discounts && applied.map((a, n) => (', to: '{discounts && [].map((a, n) => (' }, 'the discounts have no rows', async () => { const { m, q } = await quick('en', 390); return (q.applied ?? []).length > 0 && m.discounts.length === q.applied.length })

    // the phone's pay bar: the total is never cut, whatever the button says
    const payBar = async (lang, w, css = '') => {
      const s = await open('/checkout', w, lang, { bag: BAGS.rule, slow: true })
      await s.page.locator('input[name=paymethod][value=cod]').check({ force: true }); await s.page.waitForTimeout(250)
      if (css) { await s.page.addStyleTag({ content: css }); await s.page.waitForTimeout(200) }
      const q = s.quotes.at(-1) ?? {}
      const m = await s.page.evaluate(() => { const bar = document.querySelector('[data-pay-bar]'), tot = bar.querySelector('[data-pay-bar-total]'), b = bar.querySelector('button'), r = tot.getBoundingClientRect(), br = b.getBoundingClientRect(), W = document.documentElement.clientWidth
        return { total: tot.textContent, whole: tot.scrollWidth <= tot.clientWidth + 1 && r.left >= 0 && r.right <= W && getComputedStyle(tot).textOverflow !== 'ellipsis', lines: new Set([...tot.getClientRects()].map((x) => Math.round(x.top))).size, label: b.textContent.trim(), labelIn: b.scrollWidth <= b.clientWidth + 1 && br.left >= 0 && br.right <= W && br.height >= 43.5, apart: r.right <= br.left + 0.5 || br.right <= r.left + 0.5 } })
      await s.close(); return { m, q }
    }
    const barOk = ({ m, q }) => m.whole && m.lines === 1 && m.labelIn && m.apart && near(num(m.total), Number(q.total), 0.001)
    for (const lang of ['ar', 'en']) for (const w of [320, 390]) {
      const r = await payBar(lang, w)
      is(barOk(r) && r.m.label === TR[lang].checkout.placeOrder, `${lang} ${w}px: the pay bar shows the whole total beside the cash button's whole label (the total ended in an ellipsis)`, JSON.stringify(r.m))
    }
    mutant('the pay bar\'s button on one line again', async () => barOk(await payBar('en', 320, '.pay-bar__go{white-space:nowrap!important}')))
  })

  // =====================================================================================================
  // 3. THE MONEY PATH
  // =====================================================================================================
  await section('money', async () => {
    // ---- the bag page and the drawer: one hook (lib/useBagQuote.js)
    // after a tap on "+" the old bag's figures leave the page at once; the new ones are the server's
    const slowPlus = async (where) => {
      const s = await open(where === 'drawer' ? '/shop' : '/cart', 390, 'en', { bag: BAGS.small, slow: true })
      if (where === 'drawer') { await s.page.click('.tb-bag'); await s.page.waitForTimeout(1500) }
      const first = await sums(s.page, where)
      const h = holder(); await held(s.page, QUOTE, h)
      await (where === 'drawer' ? s.page.locator('.cart-drawer button:has(svg[data-icon="plus"])').first() : plus(s.page)).click()
      await s.page.waitForTimeout(900)
      const mid = await sums(s.page, where), asks = h.count()
      await drain(s.page, h, where)
      const last = await sums(s.page, where), q = s.quotes.at(-1) ?? {}
      await s.close(); return { first, mid, last, q, asks }
    }
    const noOldTotal = ({ first, mid }) => mid.busy && mid.waits >= 2 && mid.figures === '' && num(first.total) > 0
    for (const where of ['bag', 'drawer']) {
      const r = await slowPlus(where)
      is(r.asks === 1 && noOldTotal(r), `${where}: after "+" the summary holds no figure of the old bag: place holders until the server answers for the new one`, JSON.stringify({ first: r.first.total, mid: [r.mid.busy, r.mid.waits, r.mid.figures, r.mid.total] }))
      is(near(num(r.last.total), Number(r.q.total), 0.001) && !r.last.busy && r.last.waits === 0 && num(r.last.total) > num(r.first.total), `${where}: then the server's total for the new bag`, JSON.stringify([r.first.total, r.last.total, r.q.total]))
    }
    inBuild('key', { file: '/src/lib/useBagQuote.js', from: 'answer && answer.ask === ask ? answer.quote : undefined', to: 'answer ? answer.quote : undefined' }, 'the old bag\'s total stays under "Total" until the next answer lands', async () => noOldTotal(await slowPlus('bag')))
    // an answer that arrives after a newer one is dropped
    const lateOlder = async () => {
      const s = await open('/cart', 390, 'en', { bag: BAGS.small, slow: true })
      const h = holder(); await held(s.page, QUOTE, h)
      await plus(s.page).click(); await s.page.waitForTimeout(600)      // the question about 2 pieces is out
      await plus(s.page).click(); await s.page.waitForTimeout(600)      // the question about 3 pieces is out
      const asks = h.count()
      h.release(1); await s.page.waitForTimeout(700)                    // the newer answer first
      const newer = await sums(s.page, 'bag')
      h.release(0); await s.page.waitForTimeout(700)                    // then the older one
      const after = await sums(s.page, 'bag')
      await s.close(); return { asks, newer, after, want: (await ask([line(A, 3)])).total }
    }
    {
      const r = await lateOlder()
      is(r.asks === 2 && near(num(r.newer.total), r.want, 0.001) && near(num(r.after.total), r.want, 0.001) && !r.after.busy, 'bag: an older answer that arrives after a newer one changes nothing', JSON.stringify({ asks: r.asks, newer: r.newer.total, after: [r.after.total, r.after.busy], want: r.want }))
    }
    inBuild('code', { file: '/src/lib/useBagQuote.js', from: '.then((q) => { if (alive) setAnswer({ ask, quote: soundQuote(q) ? q : null }) })', to: '.then((q) => { setAnswer({ ask, quote: soundQuote(q) ? q : null }) })' }, 'a late older answer takes the newer one\'s place', async () => { const r = await lateOlder(); return near(num(r.after.total), r.want, 0.001) && !r.after.busy })
    // three quick taps are one question
    const threeTaps = async () => {
      const s = await open('/cart', 390, 'en', { bag: BAGS.small, slow: true })
      const before = s.asked.length
      // (pressed from inside the page, 40ms apart: on a busy machine three presses through the test's own channel can be
      // further apart than a person's quick taps, and then they are honestly three questions)
      await s.page.evaluate(async () => { const plus = () => [...document.querySelectorAll('main li button')].find((x) => x.querySelector('svg[data-icon="plus"]')); for (let i = 0; i < 3; i++) { plus().click(); await new Promise((r) => setTimeout(r, 40)) } })
      await s.page.waitForTimeout(1300)
      const m = await sums(s.page, 'bag'), r = { asks: s.asked.length - before, last: s.asked.at(-1)?.items ?? [], total: m.total, want: s.quotes.at(-1)?.total }
      await s.close(); return r
    }
    const oneQuestion = (r) => r.asks === 1 && r.last[0]?.qty === 4 && near(num(r.total), Number(r.want), 0.001)
    {
      const r = await threeTaps()
      is(oneQuestion(r), 'bag: three quick taps on "+" are one question, about the bag as it ended up', JSON.stringify(r))
    }
    inBuild('bar', { file: '/src/lib/useBagQuote.js', from: '    }, first.current ? 0 : 180)', to: '    }, 0)' }, 'every tap on "+" is a question of its own', async () => oneQuestion(await threeTaps()))
    // the server cannot answer: nothing is called a total, and nothing is claimed
    const noAnswer = async (how) => {
      const s = await open('/cart', 390, 'en', { bag: BAGS.rule, slow: true, before: (page) => page.route(QUOTE, (route) => (how === 'down' ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"failed"}' }) : how === 'offline' ? route.abort() : route.fulfill({ status: 200, contentType: 'application/json', body: how })) ) })
      const m = await sums(s.page, 'bag'), l = await bagLinesOf(s.page)
      await s.close(); return { m, l }
    }
    const honest = ({ m, l }) => m.label === TR.en.cart.subtotal && m.delivery === TR.en.promo.atCheckout && m.discounts.length === 0 && m.saved === null && m.free !== 'reached' && m.free !== 'left' && !m.busy && near(num(m.total), l.lineTotals.reduce((n, t) => n + num(t), 0), 0.001)
    const WRONG = JSON.stringify({ subtotal: 56, discount: 5, delivery: 0, total: 99, applied: [] })
    // (the order is told the total in fils: an answer whose fils are not the total it draws would be confirmed at one
    // figure and shown at another)
    const MISFILS = JSON.stringify({ subtotal: 56, discount: 5, delivery: 0, total: 51, total_fils: 99000, applied: [] })
    for (const [what, how] of [['is down', 'down'], ['cannot be reached', 'offline'], ['answers something that is not a quote', '{"subtotal":"x"}'], ['answers sums that do not add up', WRONG], ['answers a total in fils that is not the total it names', MISFILS]]) {
      const r = await noAnswer(how)
      is(honest(r), `bag: when the server ${what}, the page shows the lines' own sum as "Subtotal", delivery "At checkout", and claims no discount, saving or free delivery`, JSON.stringify([r.m.label, r.m.total, r.m.delivery, r.m.discounts, r.m.saved, r.m.free]))
      if (how === WRONG) is(!/99\.000/.test(r.m.text), 'bag: a total that is not the sum of its own parts is never drawn', r.m.text.slice(0, 160))
    }
    inBuild('key', { file: '/src/pages/Cart.jsx', from: '<span className="font-bold text-slate-800">{quote || waiting ? t.cart.total : t.cart.subtotal}</span>', to: '<span className="font-bold text-slate-800">{t.cart.total}</span>' }, 'the lines\' own sum is called "Total" when the server cannot answer', async () => (await noAnswer('down')).m.label === TR.en.cart.subtotal)
    inBuild('key', { file: '/src/lib/useBagQuote.js', from: '  return fils(q.subtotal) - fils(q.discount ?? 0) + fils(q.delivery) === fils(q.total)', to: '  return true' }, 'sums that do not add up are drawn as the server\'s', async () => !/99\.000/.test((await noAnswer(WRONG)).m.text))
    inBuild('move', { file: '/src/lib/useBagQuote.js', from: '  if (q.total_fils !== undefined && q.total_fils !== fils(q.total)) return false\n', to: '' }, 'an answer whose fils are not its total is drawn (and would be confirmed at another figure)', async () => honest(await noAnswer(MISFILS)))
    // the drawer, when the server cannot answer: the same honesty
    const drawerNoAnswer = async () => {
      const s = await open('/shop', 390, 'en', { bag: BAGS.rule, before: (page) => page.route(QUOTE, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"failed"}' })) })
      await s.page.click('.tb-bag'); await s.page.waitForTimeout(1500)
      const m = await sums(s.page, 'drawer')
      const lines = await s.page.evaluate(() => [...document.querySelectorAll('.cart-drawer [data-drawer-line-total]')].map((e) => e.textContent))
      await s.close(); return { m, lines }
    }
    const drawerHonest = ({ m, lines }) => !!m && m.label === TR.en.cart.subtotal && m.delivery === null && m.saved === null && !m.busy && m.free !== 'reached' && m.free !== 'left' && lines.length > 0 && near(num(m.total), lines.reduce((n, t) => n + num(t), 0), 0.001)
    {
      const r = await drawerNoAnswer()
      is(drawerHonest(r), 'drawer: when the server is down, the drawer shows its lines\' own sum as "Subtotal", and no delivery, saving or free delivery is claimed', JSON.stringify([r.m?.label, r.m?.total, r.m?.delivery, r.m?.saved, r.m?.free]))
    }
    inBuild('key', { file: '/src/components/CartDrawer.jsx', from: '<span>{quote || waiting ? t.cart.total : t.cart.subtotal}</span>', to: '<span>{t.cart.total}</span>' }, 'the drawer calls its lines\' own sum "Total" when the server cannot answer', async () => drawerHonest(await drawerNoAnswer()))

    // a saving is claimed only when the server's subtotal bears it out (a sale that ended while the page was open)
    // The page has been open a while, the sale ends, and the shopper taps "+": the server now charges the full price for
    // both pieces, while the page still holds the sale's.
    const saleEnded = async () => {
      let lists = 0, over = false
      const s = await open('/cart', 390, 'en', { bag: BAGS.small, slow: true, before: async (page) => {
        page.on('request', (r) => { if (PRODUCTS.test(r.url())) lists++ })
        await page.route(QUOTE, async (route) => {
          const res = await route.fetch(); const j = await res.json()
          if (!over || !res.ok()) return route.fulfill({ response: res, json: j })
          const add = (A.list - A.price) * JSON.parse(route.request().postData()).items[0].qty
          await route.fulfill({ response: res, json: { ...j, subtotal: j.subtotal + add, total: j.total + add, total_fils: j.total_fils + Math.round(add * 1000) } })
        })
      } })
      // (public/boot.js hands a list read again within two seconds the same answer without asking: wait that out, so a
      // second look is a request that can be counted)
      await s.page.waitForTimeout(2300)
      const usual = await sums(s.page, 'bag'), before = lists
      over = true
      await plus(s.page).click(); await s.page.waitForTimeout(3200)
      const m = await sums(s.page, 'bag'); await s.close(); return { usual, m, lists: lists - before }
    }
    {
      const r = await saleEnded()
      is(near(num(r.usual.saved), A.list - A.price, 0.001) && r.m.saved === null && near(num(r.m.subtotal), A.list * 2, 0.001), 'bag: when the server charges the full price, "You save" does not promise the sale\'s cut', JSON.stringify([r.usual.saved, r.m.saved, r.m.subtotal]))
      is(r.lists === 1, 'and the shop\'s list is asked for once more (the prices on the page are out of date), not in a loop', r.lists)
    }
    inBuild('key', { file: '/src/lib/useBagQuote.js', from: '  if (Math.round(Number(quote.subtotal) * 1000) === linesFils(items)) {', to: '  if (items) {' }, '"You save" promises a cut the server did not give', async () => (await saleEnded()).m.saved === null)
    inBuild('key', { file: '/src/lib/useBagQuote.js', from: 'useEffect(() => { if (off) setRound((r) => r + 1) }, [off, quote])', to: 'useEffect(() => {}, [off, quote])' }, 'a list that is out of date is never asked for again', async () => (await saleEnded()).lists === 1)

    // the free-delivery amount: the shop's own, on this page load. A remembered one only keeps the line's room.
    const remembered = async () => {
      const h = holder()
      const s = await open('/cart', 390, 'en', { bag: BAGS.small, until: 'load', store: { sporta_free_over: '99000' }, before: (page) => held(page, SHIPPING, h) })
      await s.page.waitForFunction(() => /\d/.test(document.querySelector('[data-bag-total]')?.textContent ?? ''), null, { timeout: 10000 }).catch(() => {})
      await s.page.waitForTimeout(400)
      const mid = await sums(s.page, 'bag')
      h.release(); await s.page.waitForTimeout(900)
      const last = await sums(s.page, 'bag'); await s.close(); return { mid, last }
    }
    {
      const { mid, last } = await remembered()
      is(mid.free === 'pending' && !/9[19]/.test(mid.text) && num(mid.total) > 0, 'an amount remembered from another visit keeps the line\'s room and is never printed', JSON.stringify([mid.free, mid.freeText, mid.text.slice(0, 120)]))
      is(last.free === 'left' && near(num(last.freeText), 20 - A.price, 0.001), 'the figure is the one the shop gives on this page load', JSON.stringify([last.free, last.freeText]))
    }
    inBuild('key', { file: '/src/lib/useBagQuote.js', from: "  if (!over?.known) return over?.fils === 0 ? null : { pending: true }\n", to: '' }, 'a gap is printed from the browser\'s memory', async () => { const { mid } = await remembered(); return mid.free === 'pending' && !/9[19]/.test(mid.text) })
    // A first visit (nothing remembered): the line's room is kept while the shop's amount is on its way, so nothing
    // under it moves when it lands. A browser that was told "no free delivery" last time keeps no room.
    const firstVisit = async (store = null) => {
      const h = holder()
      // (a bag with no sale and no discount: its rows are the same before and after the answers)
      const s = await open('/cart', 390, 'en', { bag: [line(B, 1)], until: 'load', store, before: (page) => held(page, SHIPPING, h) })
      await busy(s.page, 'bag', false); await s.page.waitForTimeout(400)
      const mid = await sums(s.page, 'bag')
      h.release(); await s.page.waitForTimeout(900)
      const last = await sums(s.page, 'bag'); await s.close(); return { mid, last }
    }
    const roomKept = ({ mid, last }) => mid.free === 'pending' && last.free === 'left' && near(mid.goY, last.goY, 1)
    {
      const r = await firstVisit()
      is(roomKept(r) && !/20\.000/.test(r.mid.text), 'on a first visit the free-delivery line keeps its room until the shop says its amount: the total and the button do not move', JSON.stringify({ free: [r.mid.free, r.last.free], y: [r.mid.goY, r.last.goY] }))
      const none = await firstVisit({ sporta_free_over: '0' })
      is(none.mid.free === null && none.last.free === 'left', 'a browser that was told the shop has no free delivery keeps no room for the line (and shows it when the shop says otherwise)', JSON.stringify([none.mid.free, none.last.free]))
    }
    inBuild('code', { file: '/src/lib/useBagQuote.js', from: 'return over?.fils === 0 ? null : { pending: true }', to: 'return over?.fils > 0 ? { pending: true } : null' }, 'on a first visit the line arrives late and pushes the total down', async () => roomKept(await firstVisit()))
    // the amount and the fee follow the owner's settings (neither is a number in the source)
    const ownerSet = async () => {
      await setShipping({ flat: 1500, free: 30000 })
      const s = await open('/cart', 390, 'en', { bag: BAGS.small, slow: true }); const m = await sums(s.page, 'bag'); await s.close()
      await setShipping()
      return m
    }
    {
      const m = await ownerSet()
      is(near(num(m.delivery), 1.5, 0.001) && m.free === 'left' && near(num(m.freeText), 30 - A.price, 0.001) && near(num(m.total), A.price + 1.5, 0.001), 'the fee and the free-delivery amount are the owner\'s: set to 1.5 and 30 KWD, the bag says 1.500 and what is left to 30', JSON.stringify([m.delivery, m.freeText, m.total]))
    }
    inBuild('code', { file: '/src/lib/useBagQuote.js', from: 'answered && Number.isInteger(s.free_over_fils) && s.free_over_fils > 0 ? s.free_over_fils : 0', to: 'answered && Number.isInteger(s.free_over_fils) && s.free_over_fils > 0 ? 20000 : 0' }, 'the free-delivery amount is a number in the source', async () => { const m = await ownerSet(); return m.free === 'left' && near(num(m.freeText), 30 - A.price, 0.001) })

    // ---- the checkout
    const fill = async (page, gov = 'hawalli', area = 'Salmiya') => {
      await page.fill('#f-name', 'Test Shopper'); await page.fill('#f-phone', rig.freshPhone())
      await page.selectOption('#f-governorate', gov); await page.fill('#f-area', area)
      await page.fill('#f-block', '5'); await page.fill('#f-street', 'Salem Street'); await page.fill('#f-building', '12')
      await page.locator('input[name=paymethod][value=cod]').check({ force: true })
      await page.waitForTimeout(700)
    }
    const press = async (page) => { await page.locator('aside button[type=submit]').click(); await page.waitForTimeout(1500) }
    const alertOf = (page) => page.evaluate(() => document.querySelector('form [role="alert"]')?.textContent.trim() ?? '')
    // The governorate is part of the question: the fee on the page is the order's own before anything is pressed.
    // `alone` runs the page without public/sporta-features.js. That add-on (written for the old storefront, and still
    // loaded by this one) adds the governorate to a pricing request that carries none; the page must not lean on it.
    const ALONE = (page) => page.route(/\/sporta-features\.js/, (r) => r.abort())
    const toJahra = async (alone = false) => {
      const s = await open('/checkout', 1280, 'en', { bag: BAGS.small, slow: true, before: alone ? ALONE : null })
      const base = await sums(s.page, 'checkout')
      await s.page.selectOption('#f-governorate', 'jahra'); await s.page.waitForTimeout(900)
      const m = await sums(s.page, 'checkout'); const last = s.asked.at(-1) ?? {}
      await s.close(); return { base, m, last }
    }
    const jahraFee = ({ m }) => near(num(m.delivery), JAHRA_FEE / 1000, 0.001) && near(num(m.total), A.price + JAHRA_FEE / 1000, 0.001)
    {
      const r = await toJahra()
      is(near(num(r.base.delivery), 1, 0.001) && r.last.governorate === 'jahra' && jahraFee(r), 'checkout: choosing a governorate with its own fee asks again and shows that fee and total', JSON.stringify({ base: r.base.delivery, asked: r.last.governorate, m: [r.m.delivery, r.m.total] }))
      const own = await toJahra(true)
      is(own.last.governorate === 'jahra' && jahraFee(own), 'checkout: the page sends the governorate itself (it does not lean on the add-on script that adds one for the old storefront)', JSON.stringify({ asked: own.last.governorate, m: [own.m.delivery, own.m.total] }))
    }
    // back to "no governorate": the base fee again, whatever a script on the page remembers
    const cleared = async () => {
      const s = await open('/checkout', 1280, 'en', { bag: BAGS.small, slow: true })
      await s.page.selectOption('#f-governorate', 'jahra'); await s.page.waitForTimeout(900)
      const jahra = await sums(s.page, 'checkout')
      await s.page.selectOption('#f-governorate', ''); await s.page.waitForTimeout(900)
      const m = await sums(s.page, 'checkout'); const last = s.asked.at(-1) ?? {}
      await s.close(); return { jahra, m, last }
    }
    const baseAgain = (r) => near(num(r.jahra.delivery), JAHRA_FEE / 1000, 0.001) && near(num(r.m.delivery), 1, 0.001) && near(num(r.m.total), A.price + 1, 0.001)
    {
      const r = await cleared()
      is(baseAgain(r) && !r.last.governorate, 'checkout: with the governorate taken back to "choose", the fee is the base fee again (the add-on script that remembers the last governorate does not fill it in)', JSON.stringify({ jahra: r.jahra.delivery, now: [r.m.delivery, r.m.total], asked: r.last.governorate ?? null }))
    }
    inBuild('sums', { file: '/src/pages/Checkout.jsx', from: "phpDiscountCheck({ items: bagLines(items), code: coupon, governorate: govId || null })\n      .then(", to: "phpDiscountCheck({ items: bagLines(items), code: coupon, governorate: govId || undefined })\n      .then(" }, 'a governorate that was taken back is still priced (the add-on fills in the one it remembers)', async () => baseAgain(await cleared()))
    inBuild('key', { file: '/src/pages/Checkout.jsx', from: 'JSON.stringify([bagLines(items), coupon, govId]), [items, coupon, govId])', to: 'JSON.stringify([bagLines(items), coupon]), [items, coupon, govId])' }, 'a change of governorate asks nothing: the old fee stays on the page', async () => jahraFee(await toJahra()))
    inBuild('move', { file: '/src/pages/Checkout.jsx', from: "phpDiscountCheck({ items: bagLines(items), code: coupon, governorate: govId || null })\n      .then(", to: "phpDiscountCheck({ items: bagLines(items), code: coupon, governorate: undefined })\n      .then(" }, 'the summary is priced without the governorate (only the old storefront\'s add-on would add it)', async () => jahraFee(await toJahra(true)))
    // while its answer is on its way the checkout shows place holders, on the pay bar too
    {
      const h = holder()
      const s = await open('/checkout', 390, 'en', { bag: BAGS.small, until: 'load', before: (page) => held(page, QUOTE, h) })
      await s.page.waitForSelector('[data-checkout-sums]', { timeout: 10000 }).catch(() => {})
      const mid = await sums(s.page, 'checkout'), bar = await s.page.evaluate(() => document.querySelector('[data-pay-bar-total]').textContent.replace(/[^0-9]/g, ''))
      await drain(s.page, h, 'checkout')
      const last = await sums(s.page, 'checkout'), barLast = await s.page.evaluate(() => document.querySelector('[data-pay-bar-total]').textContent)
      is(mid.busy && mid.figures === '' && bar === '' && near(num(last.total), Number(s.quotes.at(-1).total), 0.001) && near(num(barLast), num(last.total), 0.0005), 'checkout: no figure stands in the summary or on the pay bar until the server has answered', JSON.stringify({ mid: [mid.busy, mid.figures, bar], last: [last.total, barLast] }))
      await s.close()
    }
    // the order is placed at the total on the screen, and the server is told that total
    const order = async () => {
      const s = await open('/checkout', 1280, 'en', { bag: BAGS.small, slow: true })
      await fill(s.page)
      const shown = await sums(s.page, 'checkout')
      await s.page.locator('aside button[type=submit]').click()
      await s.page.waitForURL(/payment\/result/, { timeout: 15000 }).catch(() => {})
      const url = s.page.url(), body = s.orders.at(-1) ?? null
      await s.close()
      return { shown, url, body, amount: Number(await rig.one('select amount from orders order by id desc limit 1')) }
    }
    {
      const r = await order()
      const fils = Math.round(num(r.shown.total) * 1000)
      is(/status=cod/.test(r.url) && r.body && r.body.expected_total_fils === fils && fils > 0, 'checkout: the order route is told the total the shopper was looking at (expected_total_fils)', JSON.stringify({ shown: r.shown.total, sent: r.body?.expected_total_fils, url: r.url.slice(-60) }))
      is(r.body && !('amount' in r.body) && !('total' in r.body) && r.body.items.every((i) => !('price' in i)) && near(r.amount, num(r.shown.total), 0.0005), 'and no price travels: the order the server wrote is for that total', JSON.stringify({ keys: Object.keys(r.body ?? {}), amount: r.amount }))
    }
    inBuild('key', { file: '/src/pages/Checkout.jsx', from: 'discountCode: coupon, expectedTotalFils: totalFils(fresh),', to: 'discountCode: coupon, expectedTotalFils: undefined,' }, 'the order is sent without the total the shopper saw', async () => { const r = await order(); return r.body?.expected_total_fils === Math.round(num(r.shown.total) * 1000) })
    // an order to a governorate with its own fee: the question asked on the press is the summary's own (the bag, the
    // code, the governorate), so the total confirmed is the total on the screen and the order goes through at it
    const orderToJahra = async () => {
      const s = await open('/checkout', 1280, 'en', { bag: BAGS.small, slow: true, before: ALONE })
      await fill(s.page, 'jahra', 'Jahra')
      const shown = await sums(s.page, 'checkout')
      await s.page.locator('aside button[type=submit]').click()
      await s.page.waitForURL(/payment\/result/, { timeout: 12000 }).catch(() => {})
      const url = s.page.url(), body = s.orders.at(-1) ?? null
      await s.close(); return { shown, url, body }
    }
    const jahraOrder = (r) => /status=cod/.test(r.url) && r.body?.expected_total_fils === Math.round(A.price * 1000) + JAHRA_FEE && r.body?.customer?.governorate === 'jahra' && near(num(r.shown.total), A.price + JAHRA_FEE / 1000, 0.001)
    {
      const r = await orderToJahra()
      is(jahraOrder(r), 'checkout: an order to a governorate with its own fee is placed at the total on the screen, fee included', JSON.stringify({ shown: r.shown.total, sent: r.body?.expected_total_fils, gov: r.body?.customer?.governorate, url: r.url.slice(-50) }))
    }
    inBuild('bar', { file: '/src/pages/Checkout.jsx', from: 'fresh = await phpDiscountCheck({ items: bagLines(items), code: coupon, governorate: govId || null })', to: 'fresh = await phpDiscountCheck({ items: bagLines(items), code: coupon, governorate: undefined })' }, 'the press asks a different question from the summary\'s (no governorate): the order does not go through', async () => jahraOrder(await orderToJahra()))
    // no total seen, no order
    const blind = async (how) => {
      let down = true
      const s = await open('/checkout', 1280, 'en', { bag: BAGS.small, slow: true, before: (page) => page.route(QUOTE, (route) => (down ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"failed"}' }) : route.continue())) })
      const before = await sums(s.page, 'checkout')
      await fill(s.page)
      if (how === 'back') down = false
      await press(s.page)
      const first = { orders: s.orders.length, alert: await alertOf(s.page), sum: await sums(s.page, 'checkout'), url: s.page.url() }
      let second = null
      if (how === 'back' && first.orders === 0 && /\/checkout/.test(first.url)) {
        await s.page.locator('aside button[type=submit]').click()
        await s.page.waitForURL(/payment\/result/, { timeout: 15000 }).catch(() => {})
        second = { orders: s.orders.length, url: s.page.url(), body: s.orders.at(-1) ?? null }
      }
      await s.close(); return { before, first, second }
    }
    {
      const r = await blind('down')
      is(r.before.label === TR.en.cart.subtotal && r.before.noquote?.includes(TR.en.checkout.quoteFailed) && r.before.discounts.length === 0, 'checkout: when the server cannot price the bag, nothing is called a total and the page says so, with a way to ask again', JSON.stringify([r.before.label, r.before.noquote]))
      is(r.first.orders === 0 && r.first.alert === TR.en.checkout.err.total_unknown && /\/checkout/.test(r.first.url), 'and pressing the button places no order: there is no total to confirm', JSON.stringify(r.first))
    }
    {
      const r = await blind('back')
      is(r.first.orders === 0 && r.first.alert === TR.en.checkout.err.total_shown && near(num(r.first.sum?.total), A.price + 1, 0.001) && r.first.sum?.label === TR.en.cart.total, 'checkout: a total the shopper has not seen is shown first, not charged: the press that finds it places no order', JSON.stringify({ orders: r.first.orders, alert: r.first.alert, total: r.first.sum?.total }))
      is(r.second?.orders === 1 && /status=cod/.test(r.second.url) && r.second.body?.expected_total_fils === Math.round((A.price + 1) * 1000), 'and the next press places it, at that total', JSON.stringify({ orders: r.second?.orders, sent: r.second?.body?.expected_total_fils }))
    }
    inBuild('code', { file: '/src/pages/Checkout.jsx', from: 'if (!quote || totalFils(fresh) !== totalFils(quote)) {', to: 'if (quote && totalFils(fresh) !== totalFils(quote)) {' }, 'an order is placed at a total nobody was shown', async () => (await blind('back')).first.orders === 0)
    inBuild('key', { file: '/src/pages/Checkout.jsx', from: 'fresh = await phpDiscountCheck({ items: bagLines(items), code: coupon, governorate: govId || null })', to: 'fresh = quote ?? { subtotal: total, discount: 0, delivery: 0, total, applied: [] }' }, 'the press does not ask the server: with no answer it puts up a total added up in the browser', async () => { const r = await blind('down'); return r.first.orders === 0 && r.first.alert === TR.en.checkout.err.total_unknown })
    // "Try again" asks again
    {
      let down = true
      const s = await open('/checkout', 1280, 'en', { bag: BAGS.small, slow: true, before: (page) => page.route(QUOTE, (route) => (down ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"failed"}' }) : route.continue())) })
      const b = await s.page.evaluate(() => { const b = document.querySelector('[data-checkout-noquote] button'); const r = b?.getBoundingClientRect(); return r ? [b.textContent.trim(), r.height] : null })
      down = false
      await s.page.locator('[data-checkout-noquote] button').click(); await s.page.waitForTimeout(900)
      const m = await sums(s.page, 'checkout')
      is(b && b[0] === TR.en.checkout.quoteRetry && b[1] >= 43.5 && m.noquote === null && near(num(m.total), A.price + 1, 0.001), 'checkout: "Try again" (44px) asks the server again and the total appears', JSON.stringify([b, m.total]))
      await s.close()
    }
    // the server names its reason: an item that is gone
    {
      await rig.sql(`update products set active = 0 where slug = '${B.slug}'`)
      let s, m
      try { s = await open('/checkout', 1280, 'en', { bag: [line(A, 1), line(B, 1)], slow: true }); m = await sums(s.page, 'checkout') } finally { await rig.sql(`update products set active = 1 where slug = '${B.slug}'`) }
      is(m.noquote?.includes(TR.en.checkout.err.unavailable) && m.noquote.includes(names[B.slug].en) && m.label === TR.en.cart.subtotal, 'checkout: when the server refuses the bag for an item that is gone, the summary names the item', m.noquote)
      await s.close()
    }
    // the price moves between the summary and the button
    const moved = async () => {
      const s = await open('/checkout', 1280, 'en', { bag: BAGS.small, slow: true })
      await fill(s.page)
      const shown = await sums(s.page, 'checkout')
      let after
      try {
        await saleOff()
        await press(s.page)
        after = { orders: s.orders.length, alert: await alertOf(s.page), sum: await sums(s.page, 'checkout') }
      } finally { await saleOn() }
      await s.close(); return { shown, after }
    }
    {
      const r = await moved()
      is(r.after.orders === 0 && r.after.alert === TR.en.checkout.err.quote_changed && near(num(r.after.sum?.total), A.list + 1, 0.001) && near(num(r.shown.total), A.price + 1, 0.001), 'checkout: when the price has moved since the summary was drawn, nothing is ordered: the new total is shown and the shopper is asked to look', JSON.stringify({ shown: r.shown.total, orders: r.after.orders, alert: r.after.alert, now: r.after.sum?.total }))
    }
    inBuild('move', { file: '/src/lib/useBagQuote.js', from: 'export const totalFils = (q) => (Number.isInteger(q.total_fils) ? q.total_fils : Math.round(q.total * 1000))', to: 'export const totalFils = () => 1' }, 'a moved price is not noticed: an order goes out without the shopper seeing the new total', async () => (await moved()).after.orders === 0)

    // the code box: one question at a time, and its answer is never drawn as another bag's figures
    const enters = async () => {
      const h = holder()
      const s = await open('/checkout', 1280, 'en', { bag: BAGS.free, slow: true })
      await held(s.page, QUOTE, h, (req) => !!JSON.parse(req.postData() || '{}').code)
      await s.page.fill('#f-coupon', 'welcome10')
      for (let i = 0; i < 3; i++) await s.page.locator('#f-coupon').press('Enter')
      await s.page.waitForTimeout(700)
      const n = h.count()
      await drain(s.page, h, 'checkout')
      const m = await sums(s.page, 'checkout'); await s.close(); return { n, m }
    }
    {
      const { n, m } = await enters()
      is(n === 1 && m.discounts.length === 1, 'code box: three presses of Enter while the first answer is out are one question', JSON.stringify([n, m.discounts]))
    }
    inBuild('move', { file: '/src/pages/Checkout.jsx', from: 'if (!entered || asking.current) return', to: 'if (!entered) return' }, 'Enter asks again while an answer is out', async () => (await enters()).n === 1)
    // (the checkout's own list of lines: the bag drawer, closed in the header, is an <aside> with a list too)
    const followed = (page, n) => page.waitForFunction((n) => document.querySelectorAll('main aside ul > li').length === n, n, { timeout: 15000 }).then(() => page.waitForTimeout(300)).catch(() => {})
    const otherTab = async () => {
      const h = holder()
      const s = await open('/checkout', 1280, 'en', { bag: BAGS.free, slow: true })
      const first = await sums(s.page, 'checkout')
      await held(s.page, QUOTE, h)
      await s.page.fill('#f-coupon', 'WELCOME10'); await s.page.locator('[data-coupon="box"] button').click(); await s.page.waitForTimeout(500)   // "is it good?" is out, for the bag of two lines
      const other = await s.ctx.newPage()
      await other.route(/typekit|fonts\.googleapis|gstatic/, (r) => r.abort())
      await other.goto(`${rig.SITE}/cart?lang=en`, { waitUntil: 'networkidle' })
      await other.locator('main li button:has(svg[data-icon="trash"])').nth(1).click()   // the second line goes, in another tab
      // (Chromium tells another tab of a write a moment later, and on a busy machine the moment can be long: wait for
      // this tab to have followed, instead of guessing how long that takes)
      await followed(s.page, 1)
      const linesLeft = await s.page.evaluate(() => document.querySelectorAll('main aside ul > li').length)
      h.release(0); await s.page.waitForTimeout(700)                    // the code's answer lands: it was about the old bag
      const mid = await sums(s.page, 'checkout')
      await drain(s.page, h, 'checkout')
      const last = await sums(s.page, 'checkout')
      await s.close()
      return { first, mid, last, linesLeft, want: await ask([BAGS.free[0]], 'WELCOME10') }
    }
    {
      const r = await otherTab()
      is(r.linesLeft === 1 && r.mid.figures === '' && r.mid.busy, 'code box: an answer about a bag that has since changed in another tab is not drawn: place holders until the server answers for this bag', JSON.stringify({ lines: r.linesLeft, mid: [r.mid.busy, r.mid.figures, r.mid.total], old: r.first.total }))
      is(near(num(r.last.total), r.want.total, 0.001) && r.last.discounts.length === r.want.applied.length && near(num(r.last.subtotal), r.want.subtotal, 0.001), 'then the figures are the server\'s for the bag as it is, with the code', JSON.stringify({ last: [r.last.subtotal, r.last.discounts, r.last.total], want: [r.want.subtotal, r.want.total] }))
    }
    inBuild('move', { file: '/src/pages/Checkout.jsx', from: 'const current = items.length && answer && answer.ask === ask ? answer : null', to: 'const current = items.length && answer ? answer : null' }, 'the old bag\'s total stays on the checkout while the new one is on its way', async () => (await otherTab()).mid.figures === '')
    // an older answer landing after a newer one, on the checkout
    const lateOnCheckout = async () => {
      const h = holder()
      const s = await open('/checkout', 1280, 'en', { bag: BAGS.small, slow: true })
      await held(s.page, QUOTE, h)
      await s.page.selectOption('#f-governorate', 'jahra'); await s.page.waitForTimeout(400)     // asked with Jahra (2.5)
      await s.page.selectOption('#f-governorate', 'hawalli'); await s.page.waitForTimeout(400)   // asked with Hawalli (1)
      h.release(1); await s.page.waitForTimeout(600)
      h.release(0); await s.page.waitForTimeout(700)
      const m = await sums(s.page, 'checkout'); await s.close(); return m
    }
    {
      const m = await lateOnCheckout()
      is(near(num(m.delivery), 1, 0.001) && near(num(m.total), A.price + 1, 0.001) && !m.busy, 'checkout: the answer for the governorate that was chosen first, arriving last, does not replace the one on the screen', JSON.stringify([m.delivery, m.total, m.busy]))
    }
    inBuild('code', { file: '/src/pages/Checkout.jsx', from: ".then((q) => { if (live) setAnswer(soundQuote(q) ? { ask, quote: q } : { ask, quote: null, token: 'failed' }) })", to: ".then((q) => { setAnswer(soundQuote(q) ? { ask, quote: q } : { ask, quote: null, token: 'failed' }) })" }, 'a late answer for another governorate takes the place of the one on the screen', async () => { const m = await lateOnCheckout(); return near(num(m.total), A.price + 1, 0.001) && !m.busy })
    // a code that stops qualifying when the bag changes is taken off, and the box says why
    {
      await rig.sql("insert into discounts (kind, code, label, type, value, min_order, category, starts_at, ends_at, usage_limit, used_count, active) values ('code','BIG30','Thirty','percent',10,30,null,null,null,0,0,1)")
      const s = await open('/checkout', 1280, 'en', { bag: BAGS.free, slow: true })
      await s.page.fill('#f-coupon', 'BIG30'); await s.page.locator('[data-coupon="box"] button').click(); await s.page.waitForTimeout(1400)
      const on = await s.page.evaluate(() => !!document.querySelector('[data-coupon="applied"]'))
      const other = await s.ctx.newPage()
      await other.goto(`${rig.SITE}/cart?lang=en`, { waitUntil: 'networkidle' })
      await other.locator('main li button:has(svg[data-icon="trash"])').first().click()
      await followed(s.page, 1); await s.page.waitForTimeout(1500)
      const m = await sums(s.page, 'checkout')
      const box = await s.page.evaluate(() => ({ back: !!document.querySelector('[data-coupon="box"]'), err: document.getElementById('e-coupon')?.textContent.trim() ?? '' }))
      is(on && box.back && box.err === TR.en.checkout.err.discount_min_order && m.discounts.length === 0 && near(num(m.total), (await ask([BAGS.free[1]])).total, 0.001), 'code box: a code the smaller bag no longer qualifies for is taken off, the box says why, and the total is the server\'s without it', JSON.stringify({ on, box, total: m.total }))
      await s.close()
      await rig.sql("delete from discounts where code = 'BIG30'")
    }
  })

  // =====================================================================================================
  // 4. NOTHING MOVES
  // =====================================================================================================
  await section('still', async () => {
    // the rows of a summary keep their places while an answer is on its way
    const during = async () => {
      const s = await open('/cart', 390, 'en', { bag: BAGS.rule, slow: true })
      const first = await sums(s.page, 'bag')
      const h = holder(); await held(s.page, QUOTE, h)
      await plus(s.page, 1).click(); await s.page.waitForTimeout(800)
      const mid = await sums(s.page, 'bag')
      await drain(s.page, h, 'bag')
      const last = await sums(s.page, 'bag'); await s.close(); return { first, mid, last }
    }
    const stays = ({ first, mid, last }) => mid.busy && mid.discounts.length === first.discounts.length && near(mid.goY, first.goY, 1) && near(last.goY, first.goY, 1)
    {
      const r = await during()
      is(stays(r) && r.mid.figures === '', 'bag: while the answer to "+" is on its way the rows keep their places (their amounts are place holders) and the checkout button does not move', JSON.stringify({ y: [r.first.goY, r.mid.goY, r.last.goY], rows: [r.first.discounts.length, r.mid.discounts.length], figures: r.mid.figures }))
    }
    inBuild('code', { file: '/src/pages/Cart.jsx', from: '<SumRows quote={quote} waiting={waiting} held={held} total={total}', to: '<SumRows quote={quote} waiting={waiting} held={null} total={total}' }, 'the rows close up while the answer is on its way (the button moves under the thumb)', async () => stays(await during()))
    // the same bag opened again is drawn with its rows already in place
    const again = async (init = '') => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
      const first = await open('/cart', 390, 'en', { bag: BAGS.rule, slow: true, keep: null }).then(async (s) => { const m = await sums(s.page, 'bag'); const st = await s.page.evaluate(() => ({ cart: localStorage.getItem('sporta_cart'), rows: localStorage.getItem('sporta_sum_rows'), over: localStorage.getItem('sporta_free_over') })); await s.close(); return { m, st } })
      await ctx.addInitScript(([st, init]) => { try { if (!localStorage.getItem('__seeded')) { localStorage.setItem('__seeded', '1'); for (const [k, v] of Object.entries({ sporta_cart: st.cart, sporta_sum_rows: st.rows, sporta_free_over: st.over })) if (v) localStorage.setItem(k, v) } if (init) localStorage.removeItem('sporta_sum_rows') } catch {} }, [first.st, init])
      const page = await ctx.newPage()
      const h = holder(); await held(page, QUOTE, h)
      await page.goto(`${rig.SITE}/cart?lang=en`, { waitUntil: 'domcontentloaded' })
      await page.waitForSelector('[data-bag-summary]'); await page.waitForTimeout(900)
      const mid = await sums(page, 'bag')
      await drain(page, h, 'bag')
      const last = await sums(page, 'bag')
      await ctx.close(); return { first: first.m, mid, last, kept: first.st.rows }
    }
    const inPlace = ({ mid, last }) => mid.busy && mid.figures === '' && mid.discounts.length === last.discounts.length && last.discounts.length === 1 && near(mid.goY, last.goY, 1)
    {
      const r = await again()
      is(!!r.kept && inPlace(r), 'bag: opened again, the same bag is drawn with its rows in place before the server has answered, and nothing moves when it does', JSON.stringify({ y: [r.mid.goY, r.last.goY], rows: [r.mid.discounts.length, r.last.discounts.length], kept: (r.kept ?? '').slice(0, 80) }))
      is(/^\{"ask":"\[.*\]","rows":\{"applied":\d,"saved":(true|false),"short":(true|false)\}\}$/.test(r.kept ?? ''), 'and what is remembered is the shape alone (how many rows): never a name, never a figure', (r.kept ?? '').slice(0, 200))
    }
    mutant('the rows of the last answer not remembered', async () => inPlace(await again('forget')))
    // the bag line's size row is there from the first paint
    const sizeRow = async () => {
      const h = holder()
      const s = await open('/cart', 390, 'en', { bag: BAGS.small, until: 'load', before: (page) => held(page, STOCK, h) })
      await busy(s.page, 'bag', false); await s.page.waitForTimeout(300)
      const early = await bagLinesOf(s.page)
      h.release(); await s.page.waitForFunction(() => (document.querySelector('main li select')?.options.length ?? 0) > 1, null, { timeout: 10000 }).catch(() => {}); await s.page.waitForTimeout(300)
      const late = await bagLinesOf(s.page)
      const opts = await s.page.evaluate(() => document.querySelector('main li select')?.options.length ?? 0)
      await s.close(); return { early, late, opts }
    }
    const steady = ({ early, late }) => early.sizeRows === 1 && late.sizeRows === 1 && near(early.stepY, late.stepY, 1)
    {
      const r = await sizeRow()
      is(steady(r) && r.opts > 1, 'bag: a line\'s size row is there before the shop\'s sizes arrive, so nothing under it moves when they do (it moved 52px)', JSON.stringify({ y: [r.early.stepY, r.late.stepY], rows: [r.early.sizeRows, r.late.sizeRows], options: r.opts }))
    }
    inBuild('code', { file: '/src/pages/Cart.jsx', from: '                {i.size && (\n                  <label className="mt-2 flex items-center gap-2 text-sm text-slate-700">', to: '                {i.size && sizeOptions(i).length > 0 && (\n                  <label className="mt-2 flex items-center gap-2 text-sm text-slate-700">' }, 'the size row arrives with the sizes and pushes the line down', async () => steady(await sizeRow()))
    // free delivery reached is said once to a screen reader, not after every tap
    const said = async () => {
      const s = await open('/cart', 390, 'en', { bag: BAGS.two, slow: true })
      await s.page.evaluate(() => { window.__said = []; new MutationObserver(() => { const t = document.querySelector('[data-bag-summary] [data-free-said]')?.textContent ?? ''; if (t && window.__said.at(-1) !== t) window.__said.push(t); if (!t) window.__said.push('') }).observe(document.querySelector('[data-bag-summary]'), { subtree: true, childList: true, characterData: true }) })
      const role = await s.page.evaluate(() => document.querySelector('[data-bag-summary] [data-free-said]')?.getAttribute('role'))
      await plus(s.page).click(); await s.page.waitForTimeout(1300)      // 24 KWD: reached
      const first = await s.page.evaluate(() => window.__said.filter(Boolean))
      await plus(s.page).click(); await s.page.waitForTimeout(1300)      // 32 KWD: still reached
      const second = await s.page.evaluate(() => window.__said.filter(Boolean))
      const m = await sums(s.page, 'bag'); await s.close(); return { role, first, second, m }
    }
    {
      const r = await said()
      is(r.role === 'status' && r.first.length === 1 && r.first[0] === TR.en.promo.freeReached && r.second.length === 1 && r.m.free === 'reached', 'bag: "You have free delivery" is said once when a "+" reaches it, and not again on the next tap', JSON.stringify(r))
    }
    inBuild('move', { file: '/src/components/FreeDelivery.jsx', from: '    if (text === last.current) return undefined\n', to: '' }, 'free delivery is announced after every tap', async () => (await said()).second.length === 1)
    // a visitor who asked for less motion: the place holders stand still and the bar does not slide
    const motion = async (reduce, css = '') => {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, ...(reduce ? { reducedMotion: 'reduce' } : {}) })
      await ctx.addInitScript((b) => { try { localStorage.setItem('sporta_cart', b) } catch {} }, JSON.stringify(BAGS.small))
      const h = holder()
      const s = await open('/cart', 390, 'en', { keep: ctx, until: 'load', css, before: (page) => held(page, QUOTE, h) })
      await s.page.waitForSelector('[data-bag-summary] [data-sum-wait]', { timeout: 10000 }).catch(() => {})
      await s.page.waitForFunction(() => !!document.querySelector('.free-delivery__fill'), null, { timeout: 10000 }).catch(() => {})
      const m = await s.page.evaluate(() => { const w = document.querySelector('[data-bag-summary] [data-sum-wait]'), f = document.querySelector('.free-delivery__fill'); return { asked: matchMedia('(prefers-reduced-motion: reduce)').matches, wait: w ? getComputedStyle(w).animationName : 'missing', fill: f ? getComputedStyle(f).transitionDuration : 'missing' } })
      await ctx.close(); return m
    }
    // (the shop's stylesheet turns every transition into 0.01ms for this visitor, not into 0: under a millisecond is standing still)
    const seconds = (v) => parseFloat(v)
    const still = (m) => m.asked && m.wait === 'none' && seconds(m.fill) < 0.001
    {
      const usual = await motion(false), calm = await motion(true)
      is(!usual.asked && usual.wait === 'sum-wait' && seconds(usual.fill) > 0.05 && still(calm), 'with "reduce motion" on, a place holder does not pulse and the free-delivery bar does not slide (they do otherwise)', JSON.stringify({ usual, calm }))
    }
    mutant('the place holders pulse and the bar slides whatever the visitor asked', async () => still(await motion(true, '.sum-wait{animation:sum-wait .9s ease-in-out infinite alternate!important}.free-delivery__fill{transition:inline-size .4s ease!important}')))
  })

  // =====================================================================================================
  // 5. ICONS
  // =====================================================================================================
  await section('icons', async () => {
    const chk = spawnSync('node', ['scripts/build-shop-icons.mjs', '--check'], { cwd: WEB, encoding: 'utf8' })
    is(chk.status === 0, "the shop's drawings are the masters' (build-shop-icons --check)", (chk.stdout + chk.stderr).slice(0, 200))
    const set = readFileSync(join(WEB, 'src/components/iconset.js'), 'utf8'), jsx = readFileSync(join(WEB, 'src/components/icons.jsx'), 'utf8')
    const inSet = [...set.matchAll(/^  '([a-z-]+)':/gm)].map((m) => m[1])
    is(inSet.length >= 25 && inSet.every((n) => jsx.includes(`'${n}'`)), 'every master the shop ships is drawn by an icon', inSet.filter((n) => !jsx.includes(`'${n}'`)).join(' '))
    mutant('a drawing that is not its master\'s', async () => {
      const dir = mkdtempSync(join(tmpdir(), 'sporta-icons-')), file = join(dir, 'iconset.js')
      writeFileSync(file, set.replace('M5 12.5l4.25 4.25L19 7', 'M5 12.5l4.25 4.25L19 8'))
      const r = spawnSync('node', ['scripts/build-shop-icons.mjs', '--check', file], { cwd: WEB, encoding: 'utf8' })
      rmSync(dir, { recursive: true, force: true })
      return set.includes('M5 12.5l4.25 4.25L19 7') ? r.status === 0 : 'the tick\'s path is not where this mutant expects it'
    })

    const icons = (page) => page.evaluate(() => {
      const vis = (el) => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && +cs.opacity > 0.05 }
      const o = { icons: [], unnamed: [], small: [] }
      const drawer = document.querySelector('.cart-drawer')
      for (const svg of document.querySelectorAll('svg[data-icon]')) {
        if (!vis(svg) || (drawer && drawer.contains(svg) && !drawer.className.includes('translate-x-0'))) continue
        const r = svg.getBoundingClientRect(), m = svg.getScreenCTM()
        o.icons.push({ n: svg.dataset.icon, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, a: m.a, d: m.d, sw: parseFloat(getComputedStyle(svg).strokeWidth), size: Number(svg.getAttribute('width')), ai: !!svg.closest('[data-ai-page], .ai-bar, [data-ai-log]') })
      }
      for (const c of document.querySelectorAll('a, button')) {
        if (!vis(c) || c.getAttribute('aria-hidden') === 'true' || !c.querySelector('svg') || (drawer && drawer.contains(c) && !drawer.className.includes('translate-x-0'))) continue
        if ((c.textContent || '').trim()) continue
        const r = c.getBoundingClientRect(), what = (c.getAttribute('aria-label') || c.getAttribute('title') || '').trim()
        if (!what) o.unnamed.push(c.outerHTML.slice(0, 120))
        if (r.width < 43.5 || r.height < 43.5) o.small.push(`${what || c.className.slice(0, 40)} ${Math.round(r.width)}x${Math.round(r.height)}`)
      }
      return o
    })
    const SCALE = [16, 20, 24, 40, 56], DIR = ['arrow-right', 'arrow-left', 'arrow-up-right', 'truck', 'returns']
    const weight = (size) => Math.round((1.5 + (Math.max(14, size) - 16) * 0.032) * (2400 / size)) / 100
    const judge = (f, lang) => ({
      offScale: f.icons.filter((i) => !i.ai && (!SCALE.includes(i.w) || i.w !== i.h)).map((i) => `${i.n} ${i.w}x${i.h}`),
      offWeight: f.icons.filter((i) => !i.ai && !near(i.sw, weight(i.size), 0.011) && !near(i.sw, Math.round(weight(i.size) * 120) / 100, 0.011)).map((i) => `${i.n} ${i.size}px ${i.sw}`),
      wrongWay: f.icons.filter((i) => (DIR.includes(i.n) ? (lang === 'ar' ? i.a > 0 : i.a < 0) : i.a < 0) || i.d < 0).map((i) => `${i.n} a=${i.a} d=${i.d}`),
    })
    const PAGES = ['/', '/shop', `/product/${A.slug}`, '/cart', '/checkout', '/contact', '/returns']
    for (const lang of ['ar', 'en']) {
      for (const w of [390, 1280]) {
        const all = { icons: [], unnamed: [], small: [] }
        for (const path of PAGES) {
          const s = await open(path, w, lang, { bag: BAGS.free })
          const f = await icons(s.page)
          for (const k of Object.keys(all)) all[k].push(...f[k].map((x) => (typeof x === 'string' ? `${path} ${x}` : x)))
          await s.close()
        }
        const j = judge(all, lang), at = `${lang} ${w}px`
        is(all.icons.length >= 30, `${at}: the pages draw icons (${all.icons.length} on ${PAGES.length} pages, ${new Set(all.icons.map((i) => i.n)).size} drawings)`)
        is(j.offScale.length === 0, `${at}: every icon is square and 16, 20, 24, 40 or 56px`, [...new Set(j.offScale)].join(' | '))
        is(j.offWeight.length === 0, `${at}: every icon has the weight of its size (a fifth heavier on an orange disc)`, [...new Set(j.offWeight)].join(' | '))
        is(j.wrongWay.length === 0, `${at}: arrows, the truck and the return point ${lang === 'ar' ? 'the other way in Arabic' : 'forward in English'}; nothing is flipped twice`, [...new Set(j.wrongWay)].join(' | '))
        is(all.unnamed.length === 0, `${at}: every icon-only control has a name`, all.unnamed[0])
        if (w === 390) is(all.small.length === 0, `${at}: every icon-only control is 44px to a finger`, [...new Set(all.small)].join(' | '))
        if (lang === 'ar') is(DIR.every((n) => n === 'arrow-left' || all.icons.some((i) => i.n === n)), `${at}: the pages hold each directional drawing`, DIR.filter((n) => !all.icons.some((i) => i.n === n)).join(' '))
      }
    }
    const one = async (path, lang, css) => { const s = await open(path, 390, lang, { bag: BAGS.free, css }); const f = await icons(s.page); await s.close(); return { f, j: judge(f, lang) } }
    mutant('directional icons no longer mirror in Arabic', async () => (await one('/', 'ar', 'svg[data-icon]{scale:none!important}')).j.wrongWay.length === 0)
    mutant('a tile arrow flipped by its disc as well (flipped twice)', async () => (await one('/', 'ar', ':root[dir="rtl"] span:has(> svg[data-icon="arrow-up-right"]){scale:-1 1!important}')).j.wrongWay.length === 0)
    mutant('an 18px icon', async () => (await one('/cart', 'en', 'svg[data-icon="trash"]{width:18px!important;height:18px!important}')).j.offScale.length === 0)
    mutant('an icon drawn with a heavier line than its size has', async () => (await one('/cart', 'en', 'svg[data-icon="trash"]{stroke-width:3!important}')).j.offWeight.length === 0)
    mutant('an icon-only control 36px to a finger', async () => (await one('/cart', 'en', 'main li button:has(svg[data-icon="trash"]){width:2.25rem!important;height:2.25rem!important;min-width:0!important;min-height:0!important}')).f.small.length === 0)
    inBuild('bar', { file: '/src/pages/Cart.jsx', from: 'aria-label={`${t.a11y.remove} — ${i.name[lang]}`}', to: '' }, 'the bag page\'s remove button has no name', async () => (await one('/cart', 'en', '')).f.unnamed.length === 0)
    inBuild('bar', { file: '/src/pages/Cart.jsx', from: '<IconTrash size={20} />', to: '<IconMinus size={20} />' }, 'the bag page removes a line with another drawing than the bin', async () => { const s = await open('/cart', 390, 'en', { bag: BAGS.free, slow: true }); const l = await bagLinesOf(s.page); await s.close(); return l.trash === l.lines && l.cross === 0 })
    inBuild('bar', { file: '/src/components/CartDrawer.jsx', from: '<IconTrash size={20} />', to: '<IconClose size={20} />' }, 'the drawer removes a line with the cross', async () => { const s = await open('/shop', 390, 'en', { bag: BAGS.free }); await s.page.click('.tb-bag'); await s.page.waitForTimeout(1500); const d = await s.page.evaluate(() => { const d = document.querySelector('.cart-drawer'); return [d.querySelectorAll('[data-drawer-line] svg[data-icon="trash"]').length, d.querySelectorAll('[data-drawer-line]').length] }); await s.close(); return d[0] === d[1] && d[1] > 0 })
    {
      const colours = async (css = '') => {
        const s = await open(`/product/${A.slug}`, 390, 'en', { css })
        const m = await s.page.evaluate(() => {
          const px = (col) => { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3).join(',') }
          const g = [...document.querySelectorAll('main button')].find((x) => x.querySelector('svg[data-icon="ruler"]'))
          return { cols: ['truck', 'lock', 'returns'].map((n) => { const el = document.querySelector(`main svg[data-icon="${n}"]`); return el ? px(getComputedStyle(el).color) : 'missing' }), guide: g ? g.getBoundingClientRect().height : 0 }
        })
        await s.close(); return m
      }
      const m = await colours()
      is(m.cols.every((c) => c === '255,123,23'), 'delivery, payment and returns icons are the logo orange on the dark shop', m.cols.join(' '))
      is(m.guide >= 43.5, 'the size guide link carries the ruler and is 44px', m.guide)
      mutant('the delivery icon in the dark orange step', async () => (await colours('main svg[data-icon="truck"]{color:#b34d00!important}')).cols.every((c) => c === '255,123,23'))
      mutant('the size guide link 24px high', async () => (await colours('main button:has(svg[data-icon="ruler"]){min-height:1.5rem!important;height:1.5rem!important;padding-block:0!important}')).guide >= 43.5)
    }
  })

  // =====================================================================================================
  // 5b. WHAT THE RELEASE REVIEW FOUND (2026-12-23): the page beside the live add-on file, refusals in words, narrow and
  //     sideways phones
  // =====================================================================================================
  await section('review', async () => {
    const fillIn = async (page, gov = 'hawalli', area = 'Salmiya') => {
      await page.fill('#f-name', 'Test Shopper'); await page.fill('#f-phone', rig.freshPhone())
      await page.selectOption('#f-governorate', gov); await page.fill('#f-area', area)
      await page.fill('#f-block', '5'); await page.fill('#f-street', 'Salem Street'); await page.fill('#f-building', '12')
      await page.locator('input[name=paymethod][value=cod]').evaluate((e) => e.click()); await page.waitForTimeout(700)
    }
    // ---- the announcement line keeps its words beside public/sporta-features.js (FIXES-1220C, fixTop), which takes out the
    // second div, span or p that holds exactly the shop's own sentence
    const LIVE_AR = 'التوصيل خلال ٢٤ ساعة داخل الكويت الدفع عند الاستلام', LIVE_EN = 'Delivery within 24 hours in Kuwait Cash on delivery'
    const lineWords = async (lang, w) => {
      const s = await open('/shop', w, lang, { bar: { text_ar: LIVE_AR, text_en: LIVE_EN, href: '/shop', tone: 'silver', show_dot: false }, slow: true })
      await s.page.waitForTimeout(3000)
      const first = await s.page.evaluate(() => [document.querySelector('.tb-ann')?.textContent.trim(), document.querySelector('.tb-ann__text')?.getBoundingClientRect().width ?? 0])
      await s.page.click('.tb-lang'); await s.page.waitForTimeout(2500)
      const after = await s.page.evaluate(() => document.querySelector('.tb-ann')?.textContent.trim())
      const file = await s.page.evaluate(() => !!window._sportaFixes1220c)
      await s.close(); return { first, after, file, ok: file && first[0] === (lang === 'ar' ? LIVE_AR : LIVE_EN) && first[1] > 100 && after === (lang === 'ar' ? LIVE_EN : LIVE_AR) }
    }
    for (const [lang, w] of [['ar', 390], ['en', 1280]]) { const r = await lineWords(lang, w); is(r.ok, `${lang} ${w}px: the shop's own announcement still has its words three seconds later, and after the language is switched, with the live add-on file on the page`, JSON.stringify(r)) }
    inBuild('live1', { file: '/src/components/Navbar.jsx', from: '<b className={`tb-ann__in', to: '<span className={`tb-ann__in' })
    inBuild('live1', { file: '/src/components/Navbar.jsx', from: 'className="tb-ann__go" />}\n    </b>', to: 'className="tb-ann__go" />}\n    </span>' })
    inBuild('live1', { file: '/src/components/Navbar.jsx', from: '<b className="tb-ann__text font-bold text-xs">{text}</b>', to: '<span className="tb-ann__text font-bold text-xs">{text}</span>' }, 'the announcement in two spans, one in the other: the add-on takes the words out', async () => (await lineWords('ar', 390)).ok)

    // ---- a signed-in new customer: the price asked and the order sent are for the same account
    let regs = 0
    const newCustomer = async () => {
      const s = await open('/checkout', 1280, 'en', { bag: BAGS.small, slow: true })
      const reg = await s.page.evaluate(async (n) => (await fetch('/api/customer.php?r=register', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-Sporta-Customer': '1' }, body: JSON.stringify({ name: 'New Customer', email: `new${n}@sporta.test`, password: 'a-long-password-12', phone: '99887711' }) })).status, `${Date.now()}${regs++}`)
      await s.page.reload({ waitUntil: 'networkidle' }); await fillIn(s.page)
      const sum = await sums(s.page, 'checkout'), before = await rig.num('select count(*) from orders')
      await s.page.locator('aside button[type=submit]').click(); await s.page.waitForURL(/payment\/result/, { timeout: 9000 }).catch(() => {})
      const r = { reg, total: num(sum.total), discount: sum.discounts, url: s.page.url().slice(-40), made: (await rig.num('select count(*) from orders')) - before, amount: Number(await rig.one('select amount from orders order by id desc limit 1')) }
      await s.close(); return r
    }
    const placed = (r) => r.discount.length > 0 && r.made === 1 && near(r.amount, r.total, 0.0005)
    {
      const r = await newCustomer()
      if (!r.discount.length) console.log(`note the new-customer offer is not in this server's answer (register ${r.reg}); the order is checked without it`)
      is(r.made === 1 && near(r.amount, r.total, 0.0005) && r.discount.length > 0, 'a signed-in new customer orders at the new-customer price on the first press (every press answered "The total has changed")', JSON.stringify(r))
    }
    inBuild('live1', { file: '/src/lib/backend.js', from: "    headers: { 'Content-Type': 'application/json', 'X-Sporta-Customer': '1' },\n    credentials: 'same-origin',", to: "    headers: { 'Content-Type': 'application/json' },\n    credentials: 'omit'," }, 'the order is sent without the session the price was asked with', async () => placed(await newCustomer()))

    // ---- a refusal says what it is
    const refused = async (lang, w, answer, { deliver = null, press = 1, down = false } = {}) => {
      let n = 0
      const s = await open('/checkout', w, lang, { bag: BAGS.small, slow: true, deliver, before: (page) => page.route(ORDER, (route) => { n++; return answer === 'lost' ? route.abort() : route.fulfill({ status: answer[0], contentType: 'application/json', body: JSON.stringify({ error: answer[1], retry_after: 40 }) }) }) })
      if (!deliver) await fillIn(s.page)
      const go = s.page.locator('form button[type=submit]:visible').first()
      await go.scrollIntoViewIfNeeded(); await go.click(); await s.page.waitForTimeout(1600)
      if (down) { await s.page.route(QUOTE, (r) => r.abort()); await go.click(); await s.page.waitForTimeout(1600) }
      const r = await s.page.evaluate(() => { const a = document.getElementById('checkout-problem'), b = a?.getBoundingClientRect(); return { text: a?.textContent.trim() ?? '', seen: !!b && b.top >= 0 && b.bottom <= innerHeight } })
      await s.close(); return { ...r, n }
    }
    const nameA = (lang) => names[A.slug][lang]
    const CASES = [
      ['a piece that ran short is named with how many are left', [409, `out_of_stock_${A.slug}_${A.size}_1`], (t, l) => t.includes(nameA(l)) && t.includes(A.size) && t === TR[l].checkout.err.stockLeft.replace('{item}', `${nameA(l)} (${A.size})`).replace('{n}', l === 'ar' ? '١' : '1')],
      ['a piece that sold out is named', [409, `out_of_stock_${A.slug}_${A.size}_0`], (t, l) => t.startsWith(TR[l].checkout.err.soldOut) && t.includes(nameA(l))],
      ['the one-minute wait is said', [429, 'previous_order_pending'], (t, l) => t === TR[l].checkout.err.previous_order_pending],
      ['a closed governorate is said', [409, 'governorate_unavailable'], (t, l) => t === TR[l].checkout.err.governorate_unavailable],
      ['too many open cash orders: no KNET is offered while the shop takes cash only', [409, 'too_many_open_cod'], (t, l) => t === TR[l].checkout.err.too_many_open_cod_cash && !/KNET|كي نت/.test(t)],
    ]
    const cashOnly = { json: async (route) => { const res = await route.fetch(); const j = await res.json(); await route.fulfill({ response: res, json: { ...j, methods: ['cod'], default_method: 'cod' } }) } }
    const words = async (lang, answer) => {
      const s = await open('/checkout', 390, lang, { bag: BAGS.small, slow: true, before: async (page) => { await page.route(/r=checkout_config/, cashOnly.json); await page.route(ORDER, (route) => route.fulfill({ status: answer[0], contentType: 'application/json', body: JSON.stringify({ error: answer[1], retry_after: 40 }) })) } })
      await fillIn(s.page); await s.page.locator('[data-pay-bar] button').click(); await s.page.waitForTimeout(1500)
      const r = await s.page.evaluate(() => { const a = document.getElementById('checkout-problem'), b = a?.getBoundingClientRect(); return { text: a?.textContent.trim() ?? '', seen: !!b && b.top >= 0 && b.bottom <= innerHeight } })
      await s.close(); return r
    }
    for (const lang of ['ar', 'en']) for (const [what, answer, test] of CASES) { const r = await words(lang, answer); is(test(r.text, lang) && r.seen, `${lang}: ${what}, where the shopper is looking`, JSON.stringify(r)) }
    inBuild('live1', { file: '/src/pages/Checkout.jsx', from: "if (token.startsWith('out_of_stock_')) {", to: "if (token.startsWith('zz_out_of_stock_')) {" }, 'a sold-out piece is "We could not start the payment" again', async () => { const [, a, test] = CASES[0]; return test((await words('en', a)).text, 'en') })
    inBuild('live1', { file: '/src/pages/Checkout.jsx', from: "if (!methods?.includes('knet') && t.checkout.err[`${token}_cash`]) return", to: 'if (false) return' }, 'KNET is offered by a shop that takes cash only', async () => { const [, a, test] = CASES[4]; return test((await words('en', a)).text, 'en') })
    // the reason a press placed no order is on the screen, on the long form and on the quick one
    const unseen = async (deliver) => {
      let down = true
      const s = await open('/checkout', 390, 'en', { bag: BAGS.small, slow: true, deliver, before: (page) => page.route(QUOTE, (r) => (down ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"failed"}' }) : r.continue())) })
      if (!deliver) await fillIn(s.page)
      await s.page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await s.page.waitForTimeout(500)
      down = false
      await s.page.locator('form button[type=submit]:visible').first().click(); await s.page.waitForTimeout(1700)
      const r = await s.page.evaluate(() => { const a = document.getElementById('checkout-problem'), b = a?.getBoundingClientRect(), g = [...document.querySelectorAll('form button[type=submit]')].find((x) => x.offsetParent)?.getBoundingClientRect(); return { text: a?.textContent.trim() ?? '', seen: !!b && b.top >= 0 && b.bottom <= innerHeight, button: !!g && g.top >= 0 && g.bottom <= innerHeight } })
      await s.close(); return { ...r, orders: s.orders.length }
    }
    for (const [what, deliver] of [['long form', null], ['quick checkout', SAVED]]) { const r = await unseen(deliver); is(r.orders === 0 && r.text === TR.en.checkout.err.total_shown && r.seen && r.button, `390px, ${what}: a press that places no order says so on the screen, with the button in reach (it was said a screen and a half above)`, JSON.stringify(r)) }
    inBuild('live1', { file: '/src/pages/Checkout.jsx', from: "document.getElementById('checkout-problem')?.scrollIntoView({ block: 'center' })", to: 'undefined' }, 'the reason stays at the top of the form, out of sight', async () => (await unseen(null)).seen)
    // an order whose answer was lost may exist: nothing says that nothing was ordered
    {
      const r = await refused('en', 1280, 'lost', { down: true })
      is(r.n === 1 && r.text === TR.en.checkout.quoteFailed, 'after an order whose answer never came, the page does not say "nothing was ordered"', JSON.stringify(r))
    }
    inBuild('live1', { file: '/src/pages/Checkout.jsx', from: "if (token === 'failed') lost.current = true", to: 'lost.current = false' }, 'a lost answer is taken for "nothing was ordered"', async () => (await refused('en', 1280, 'lost', { down: true })).text === TR.en.checkout.quoteFailed)

    // ---- a phone held sideways: the drawer's lines can be seen
    const sideways = async (css = '') => {
      const s = await open('/shop', 390, 'en', { bag: BAGS.rule })
      await s.page.setViewportSize({ width: 844, height: 390 }); await s.page.waitForTimeout(500)
      await s.page.locator('.tb-bag').click({ force: true }); await s.page.waitForTimeout(1500)
      if (css) { await s.page.addStyleTag({ content: css }); await s.page.waitForTimeout(200) }
      const r = await s.page.evaluate(async () => {
        const d = document.querySelector('.cart-drawer'), l = d.querySelector('[data-drawer-line]'), H = innerHeight
        const on = (e) => { const r = e.getBoundingClientRect(), p = e.closest('[data-drawer-lines]')?.getBoundingClientRect() ?? r; return Math.max(0, Math.min(r.bottom, p.bottom, H) - Math.max(r.top, p.top, 0)) }
        const line = on(l), close = d.querySelector('header button')
        d.scrollTo(0, 1e5); await new Promise((r) => setTimeout(r, 200))
        const go = d.querySelector('a.btn-primary').getBoundingClientRect(), c = close.getBoundingClientRect(), top = document.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2)
        return { line: Math.round(line), go: go.top >= 0 && go.bottom <= H, close: close.contains(top) }
      })
      await s.close(); return r
    }
    { const r = await sideways(); is(r.line >= 90 && r.go && r.close, '844x390: the drawer shows its lines, scrolls to the checkout button and keeps its cross (the list was 0px high)', JSON.stringify(r)) }
    mutant('the drawer keeps its fixed foot on a sideways phone', async () => (await sideways('.cart-drawer>[data-drawer-lines]{flex:1 1 0%!important;overflow-y:auto!important}')).line >= 90)

    // ---- the shop's bar on a 360px phone, with 32 products and the add-on that pads exactly those words
    const oneRow = async (lang, w) => {
      const s = await open('/shop', w, lang, { slow: true, before: (page) => page.route(PRODUCTS, async (route) => { const res = await route.fetch(); const j = await res.json(); await route.fulfill({ response: res, json: j.slice(0, 32) }) }) })
      await s.page.waitForTimeout(2500)
      const r = await s.page.evaluate(() => { const a = document.querySelector('[data-layout-switch]').getBoundingClientRect(), b = document.querySelector('main select').getBoundingClientRect(); return { count: document.querySelector('[data-layout-switch]').previousElementSibling.textContent, apart: Math.round(Math.abs(a.top - b.top)) } })
      await s.close(); return r
    }
    for (const [lang, w] of [['ar', 360], ['en', 360], ['en', 375]]) { const r = await oneRow(lang, w); is(/32|٣٢/.test(r.count) && r.apart <= 4, `${lang} ${w}px: the count, the layout switch and the sort box stand on one row`, JSON.stringify(r)) }
    inBuild('live1', { file: '/src/pages/Shop.jsx', from: '<b className="text-sm font-normal text-slate-600">{t.shop.count(sorted.length)}</b>', to: '<p className="text-sm text-slate-600">{t.shop.count(sorted.length)}</p>' }, 'the count in a paragraph: the add-on pads it and the sort box falls to a second row', async () => (await oneRow('ar', 360)).apart <= 4)

    // ---- the bag page: a size that sold out, and a size the shop no longer lists
    const bagSize = async (lang, w, how, css = '') => {
      const s = await open('/cart', w, lang, { bag: BAGS.small, slow: true, css, before: (page) => page.route(STOCK, async (route) => { const res = await route.fetch(); const j = await res.json(); await route.fulfill({ response: res, json: how === 'gone' ? j.filter((r) => r.slug !== A.slug || r.size !== A.size) : j.map((r) => (r.slug === A.slug && r.size === A.size ? { ...r, stock: 0, in_stock: false } : r)) }) }) })
      const r = await s.page.evaluate(() => { const e = document.querySelector('main li select'); return { value: e?.value, says: e?.selectedOptions[0]?.textContent, wide: document.documentElement.scrollWidth - document.documentElement.clientWidth } })
      await s.close(); return r
    }
    { const r = await bagSize('ar', 320, 'out'); is(r.says.includes(TR.ar.spec.soldOut) && r.wide <= 0, 'ar 320px: a sold-out size does not push the bag page sideways', JSON.stringify(r)) }
    { const r = await bagSize('en', 390, 'gone'); is(r.value === A.size && r.says.includes(TR.en.spec.soldOut), 'a size the shop no longer lists is still shown as the line\'s size, marked sold out (another size stood in the box)', JSON.stringify(r)) }
    inBuild('live1', { file: '/src/pages/Cart.jsx', from: 'return [...new Set([...Object.keys(rows), line.size])]', to: 'return [...Object.keys(rows)]' }, 'the box shows a size that is not the line\'s', async () => { const r = await bagSize('en', 390, 'gone'); return r.value === A.size && r.says.includes(TR.en.spec.soldOut) })
    mutant('the size box may not shrink', async () => (await bagSize('ar', 320, 'out', 'main li select{min-width:max-content!important;max-width:none!important}')).wide <= 0)

    // ---- the full-screen photograph on a laptop: nothing of the page stands over it
    const viewer = async (w) => {
      const s = await open(`/product/${A.slug}`, w, 'en', { slow: true })
      await s.page.locator('main .cursor-zoom-in, main [aria-roledescription="slide"]').filter({ visible: true }).first().click(); await s.page.waitForTimeout(600)
      const r = await s.page.evaluate((close) => {
        const d = [...document.querySelectorAll('[role="dialog"]')].find((x) => x.classList.contains('fixed') && x.querySelector('img') && !x.classList.contains('cart-drawer'))
        if (!d) return { open: false }
        const b = [...d.querySelectorAll('button')].find((x) => x.getAttribute('aria-label') === close).getBoundingClientRect(), hit = (x, y) => d.contains(document.elementFromPoint(x, y))
        const pts = []; for (let x = 0.05; x < 1; x += 0.1) for (let y = 0.05; y < 1; y += 0.1) pts.push(hit(innerWidth * x, innerHeight * y))
        return { open: true, close: hit(b.left + b.width / 2, b.top + b.height / 2), over: pts.filter((p) => !p).length }
      }, TR.en.a11y.close)
      if (r.open) { await s.page.keyboard.press('Escape'); await s.page.waitForTimeout(300); r.shut = await s.page.evaluate(() => ![...document.querySelectorAll('[role="dialog"]')].some((x) => x.classList.contains('fixed') && x.classList.contains('inset-0'))) }
      await s.close(); return r
    }
    for (const w of [390, 1280]) { const r = await viewer(w); is(r.open && r.close && r.over === 0 && r.shut, `${w}px: the full-screen photograph covers the page, its Close button can be pressed, Escape closes it`, JSON.stringify(r)) }
    inBuild('live1', { file: '/src/components/ProductGallery.jsx', from: "    document.body,\n  )", to: "    document.querySelector('main [class*=\"md:sticky\"]'),\n  )" }, 'the photograph opens inside the sticky column again', async () => { const r = await viewer(1280); return r.open && r.close && r.over === 0 })

    // ---- the heading the server writes for a search engine takes no room before the style files arrive
    const ssr = async (cut) => {
      const s = await open('/about', 390, 'en', { until: 'commit', before: async (page) => {
        await page.route(/\.css|\/assets\/.*\.js|sporta-.*\.js/, (r) => r.abort())
        await page.route(/\/about/, async (route) => { const res = await route.fetch(); let t = await res.text(); t = t.replace(/<div id="root">/, '<div id="root"><h1 class="sporta-ssr-h1">About Sporta, the sportswear shop of Kuwait</h1>'); if (cut) t = t.replace(/\.sporta-ssr-h1 ?\{[^}]*\}/, ''); await route.fulfill({ response: res, body: t }) })
      } })
      await s.page.waitForTimeout(300)
      const r = await s.page.evaluate(() => { const h = document.querySelector('.sporta-ssr-h1'), b = h?.getBoundingClientRect(); return { h: b?.height ?? -1, top: Math.round(document.body.getBoundingClientRect().top), pos: h && getComputedStyle(h).position } })
      await s.close(); return r
    }
    { const r = await ssr(false); is(r.h >= 0 && r.h <= 1 && r.pos === 'absolute' && r.top === 0, 'the server\'s heading takes no room before the style files arrive (it pushed the page down 21px)', JSON.stringify(r)) }
    mutant('the heading is hidden by the style file only', async () => { const r = await ssr(true); return r.h <= 1 && r.top === 0 })

    // ---- an order number in the address is looked up
    const track = async () => {
      const id = await rig.one('select track_id from orders order by id desc limit 1')
      const s = await open(`/track?id=${id}`, 390, 'en', { slow: true })
      const r = await s.page.evaluate((id) => ({ box: document.querySelector('main input')?.value, card: document.querySelector('main').innerText.includes(id) }), id)
      await s.close(); return { id, ...r }
    }
    { const r = await track(); is(r.id && r.box === r.id && r.card, '"Open full order" opens the order: the number in the address is in the box and its state is on the page', JSON.stringify(r)) }
    inBuild('live1', { file: '/src/pages/TrackOrder.jsx', from: 'if (id) submit()', to: 'if (false) submit()' }, 'the number in the address is not looked up', async () => (await track()).card)
  })

  // =====================================================================================================
  // 6. MUTATION, in the script: the storefront is rebuilt with one line changed for each rule
  // =====================================================================================================
  if (!ONLY.length || ONLY.includes('rebuilt')) {
    console.log('\n# rebuilt')
    const { build } = await import('vite')
    const rebuilt = async (muts) => {
      const dir = mkdtempSync(join(tmpdir(), 'sporta-shopfront-m-'))
      const hits = muts.map(() => 0)
      await build({ root: WEB, logLevel: 'silent', build: { outDir: dir, emptyOutDir: true }, plugins: [{ name: 'one-line', enforce: 'pre', transform(code, id) {
        const file = id.split('?')[0]; let next = code
        muts.forEach((m, i) => { if (file.endsWith(m.file) && next.includes(m.from)) { hits[i] += next.split(m.from).length - 1; next = next.replace(m.from, m.to) } })
        return next === code ? null : next
      } }] })
      stage(dir); rmSync(dir, { recursive: true, force: true })
      return hits
    }
    // the bag page's crash is a build of its own: the page it breaks is the page the other mutants need
    {
      const hits = await rebuilt([{ file: '/src/pages/Cart.jsx', from: '{t.size.label}', to: '{t.spec.size.label}' }])
      const s = await open('/cart', 390, 'en', { bag: BAGS.free, slow: true })
      const m = await sums(s.page, 'bag'); await s.close()
      is(hits[0] === 1 && (!m || s.errs.length > 0), 'MUTANT the bag page reads a label that does not exist: the page breaks and its check goes red', JSON.stringify([hits, !!m, s.errs.length]))
    }
    for (const [group, g] of builds) {
      const hits = await rebuilt(g.muts)
      is(hits.every((n) => n === 1), `build "${group}": each of its ${g.muts.length} one-line changes was made exactly once`, JSON.stringify(g.muts.map((m, i) => [m.from.slice(0, 40), hits[i]]).filter((x) => x[1] !== 1)))
      for (const c of g.cases) {
        if (!c.name) continue
        let ok; try { ok = await c.run() } catch (e) { ok = `threw ${e.message.slice(0, 120)}` }
        is(ok === false, `MUTANT ${c.name}: its check goes red`, ok === true ? 'the check still passed' : ok)
      }
    }
    stage(out)
  }
} catch (e) { fail++; console.log('FAIL the run stopped:', e.stack) } finally { clearTimeout(watchdog); await browser.close(); rig.stop(); if (!prebuilt) rmSync(out, { recursive: true, force: true }) }

console.log(`\n${pass} passed, ${fail} failed`)
if (PARTIAL) { console.log('PARTIAL RUN (SHOPFRONT_ONLY or SHOPFRONT_BUILD is set): this is not a result of the suite'); process.exit(2) }
process.exit(fail ? 1 : 0)
