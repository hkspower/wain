#!/usr/bin/env node
// SHOP FRONT 1223 (2026-12-23, owner: "improve topbar ux ui", "improve promtion ux ui", "improve ux ui all icons").
// The React storefront's top bar, its promotions and its icons, on a fresh build of THIS tree.
//
//   npm run test:shop-front-1223
//
// It builds the storefront into a folder of its own (never dist/), starts a private shop (MariaDB + PHP, race-rig),
// gives it a product on sale, a discount code, an automatic rule, free delivery from 20 KWD and an announcement line,
// and measures the real pages in Arabic and English, on a phone and on a desktop.
//
// THE TOP BAR      the announcement line is one 28px line that honours what the owner set (tone, dot, alignment, link;
//                  an address off the site is never a link); the logo is on the screen's centre line; the language and
//                  bag buttons and every tab are 44px; the menu fits a 360px phone and scrolls only below that; the
//                  bag button says how many pieces it holds; a hidden header comes back the moment something in it is
//                  focused, and the page does not jump.
// PROMOTIONS       a sale is drawn one way (the price, the old price struck through, "-20%") beside the price and never
//                  on the photograph; the product page says what is saved; the bag, the drawer and the checkout show
//                  the SERVER's figures (subtotal, each discount, delivery, total) and what is left for free delivery;
//                  a stale stored price is corrected; the discount code box says what happened, in words that can be read.
// ICONS            the shop's drawings are the masters (brand/iconset); every icon is one of the scale's sizes and
//                  square; the arrows, the truck and the return point the other way in Arabic and nothing flips them
//                  twice; an icon-only control has a name and is 44px to a finger; the bin removes a line, the cross closes.
//
// MUTATION: each rule is cut in turn (CSS over the real page, a script before the app, or a rebuilt storefront with one
// line changed) and its own check must go red.
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { startRig, WEB } from './lib/race-rig.mjs'

let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + String(detail).slice(0, 300) : '')) } }
const near = (a, b, by = 1) => Math.abs(a - b) <= by

// ---------- a build of this tree, in a folder of its own
const out = mkdtempSync(join(tmpdir(), 'sporta-shopfront-'))
execFileSync('npx', ['vite', 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'], { cwd: WEB, stdio: 'inherit' })
const rig = await startRig({ workers: 6 })
if (rig.skip) { console.log(`${rig.broken ? 'NOT RUN' : 'SKIP'} shop-front-1223: ${rig.skip}`); rmSync(out, { recursive: true, force: true }); process.exit(rig.broken ? 1 : 0) }
const stage = (dir) => cpSync(dir, rig.STAGE, { recursive: true })
stage(out)

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
const mutants = []
try {
  // ---------- the shop's data
  rig.rewriteApiConfig({ order_cooldown_seconds: 0, hide_products_without_photo: false, hide_products_without_sku: false })
  await rig.adminSignIn()
  await rig.sql('update products set active = 1')
  await rig.sql('update product_variants set stock = 60')
  const rows = (await rig.sql("select p.slug, p.price, min(v.size) from products p join product_variants v on v.slug = p.slug where p.price >= 6 and p.price <= 12 and v.size in ('S','M','L','XL') group by p.slug, p.price order by p.slug limit 2")).split('\n').map((l) => l.split('\t'))
  const [A, B] = rows.map(([slug, price, size]) => ({ slug, list: Number(price), size }))
  if (!A || !B) throw new Error('the seed has no two products priced between 6 and 12 KWD')
  await rig.sql('update products set sale_price = null, sale_starts_at = null, sale_ends_at = null')
  await rig.sql(`update products set sale_price = round(price * 0.8, 3) where slug = '${A.slug}'`)
  A.price = Math.round(A.list * 800) / 1000; B.price = B.list
  await rig.sql('delete from discounts')
  await rig.sql(`insert into discounts (kind, code, label, type, value, min_order, category, starts_at, ends_at, usage_limit, used_count, active) values
    ('code','WELCOME10','Welcome 10%','percent',10,0,null,null,null,0,0,1), ('auto',null,'Over 40 KWD: 5 KWD off','fixed',5,40,null,null,null,0,0,1)`)
  const ship = (await rig.admin('shipping')).body ?? {}
  const saved = await rig.admin('shipping_save', { method: 'POST', body: { v: ship.v ?? 0, flat_fee_fils: 1000, free_over_fils: 20000, zones: ship.zones ?? {} } })
  const BAR = { enabled: true, text_en: 'Delivery within 24 hours in Kuwait · Cash on delivery', text_ar: 'توصيل خلال ٢٤ ساعة داخل الكويت · الدفع نقدًا عند الاستلام', href: '/shop' }
  await rig.admin('settings_save', { method: 'POST', body: { name: 'promo_bar', value: BAR } })
  const pub = await (await fetch(`${rig.SITE}/api/api.php?r=shipping`)).json()
  is(saved.status === 200 && pub.free_over_fils === 20000 && pub.base_fee_fils === 1000, 'setup: delivery is 1 KWD and free from 20 KWD', JSON.stringify({ s: saved.status, pub }).slice(0, 200))
  const list = await (await fetch(`${rig.SITE}/api/api.php?r=products`)).json()
  const liveA = list.find((p) => p.slug === A.slug)
  is(liveA?.on_sale === true && near(liveA.price, A.price, 0.001), 'setup: one product is on sale at 20% off', JSON.stringify(liveA ?? {}).slice(0, 160))
  const names = Object.fromEntries(list.map((p) => [p.slug, { en: p.name_en ?? p.name?.en ?? p.slug, ar: p.name_ar ?? p.name?.ar ?? p.slug }]))

  const line = (p, qty, stored = p.price) => ({ key: `${p.slug}__${p.size}__-`, slug: p.slug, size: p.size, fit: null, sku: null, name: names[p.slug] ?? { en: p.slug, ar: p.slug }, price: stored, image: '', qty })
  const qFor = (kwd, p) => Math.ceil(kwd / p.price)
  const BAGS = {
    small: [line(A, 1)],                                   // under 20 KWD: a fee, and something left to free delivery
    free: [line(A, qFor(20.5, A)), line(B, 1)],            // over 20 KWD: delivery is free
    rule: [line(A, qFor(41, A)), line(B, 1)],              // over 40 KWD: the automatic rule takes 5 KWD off
    stale: [line(A, 2, A.list)],                           // the browser remembers the price from before the sale
  }
  const pieces = (bag) => bag.reduce((n, l) => n + l.qty, 0)

  // ---------- one page
  const H = { 320: 568, 360: 740, 390: 844, 1280: 800 }
  async function open(path, w, lang, { bag = null, bar = null, css = '', init = '', keep = null, slow = false } = {}) {
    const ctx = keep ?? await browser.newContext({ viewport: { width: w, height: H[w] ?? 844 }, deviceScaleFactor: 1, hasTouch: w < 1024 })
    if (bag && !keep) await ctx.addInitScript((b) => { try { if (!localStorage.getItem('sporta_cart')) localStorage.setItem('sporta_cart', b) } catch {} }, JSON.stringify(bag))
    if (init && !keep) await ctx.addInitScript(init)
    const page = await ctx.newPage()
    const errs = []
    page.on('pageerror', (e) => errs.push(e.message.slice(0, 160)))
    await page.route(/typekit|fonts\.googleapis|gstatic|google-analytics|googletagmanager/, (r) => r.abort())
    if (bar) await page.route('**/api/api.php?r=slides*', async (route) => { const res = await route.fetch(); const j = await res.json(); j.promo_bar = { ...j.promo_bar, ...bar }; await route.fulfill({ response: res, json: j }) })
    const quotes = []
    page.on('response', async (res) => { if (/r=discount/.test(res.url()) && res.request().method() === 'POST') { try { quotes.push(await res.json()) } catch {} } })
    await page.goto(`${rig.SITE}${path}${lang === 'en' ? (path.includes('?') ? '&' : '?') + 'lang=en' : ''}`, { waitUntil: 'networkidle' })
    if (css) await page.addStyleTag({ content: css })
    await page.waitForTimeout(slow ? 1200 : 600)
    return { ctx, page, errs, quotes, close: () => ctx.close() }
  }
  const mutant = (name, run) => mutants.push({ name, run })
  const num = (s) => { const m = String(s ?? '').replace(/,/g, '').match(/\d+\.\d{3}/); return m ? Number(m[0]) : NaN }

  // =====================================================================================================
  // 1. THE TOP BAR
  // =====================================================================================================
  const head = (page, W) => page.evaluate((W) => {
    const R = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom } }
    const hd = document.querySelector('.app-header'), ann = document.querySelector('.tb-ann'), txt = document.querySelector('.tb-ann__text')
    const tabs = document.querySelector('.tb-tabs'), logo = document.querySelector('.tb-logo')
    const bg = (el) => { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.fillStyle = getComputedStyle(el).backgroundColor; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3).join(',') }
    return {
      header: R(hd), hidden: hd?.classList.contains('is-hidden') ?? null, ann: R(ann), annTag: ann?.tagName ?? '', annHref: ann?.getAttribute('href') ?? '', annBg: ann ? bg(ann) : '',
      annText: R(txt), annCut: txt ? txt.scrollWidth > txt.clientWidth + 1 : false, tone: ann?.dataset.tone ?? '', align: ann?.dataset.align ?? '',
      dot: !!document.querySelector('.tb-ann__dot'), annArrow: !!ann?.querySelector('svg[data-icon="arrow-right"]'), annInX: R(document.querySelector('.tb-ann__in > :first-child')),
      logoMid: logo ? R(logo).x + R(logo).w / 2 : null, lang: R(document.querySelector('.tb-lang')), bag: R(document.querySelector('.tb-bag')), bagName: document.querySelector('.tb-bag')?.getAttribute('aria-label') ?? '',
      badge: document.querySelector('.tb-badge')?.textContent.trim() ?? '', tabs: tabs ? { sw: tabs.scrollWidth, cw: tabs.clientWidth, more: tabs.dataset.more ?? '' } : null,
      tabBoxes: [...document.querySelectorAll('.tb-tab')].map((t) => R(t)), current: document.querySelector('.tb-tab[aria-current="page"]') ? R(document.querySelector('.tb-tab[aria-current="page"]')) : null,
      sideways: document.documentElement.scrollWidth - W, scrollY: Math.round(scrollY), rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
    }
  }, W)

  for (const lang of ['ar', 'en']) {
    for (const w of [320, 360, 390, 1280]) {
      const s = await open('/shop', w, lang, { bag: BAGS.free })
      const m = await head(s.page, w)
      const at = `${lang} ${w}px`
      is(s.errs.length === 0, `${at}: the shop opens without an error`, s.errs[0])
      is(m.sideways <= 0, `${at}: no sideways scroll`, m.sideways)
      // (the root font size follows the viewport: 1.75rem is 28px on a phone and 29.5px at 1280)
      is(m.ann && near(m.ann.h, 1.75 * m.rem, 0.6) && m.annText && m.annText.h <= 1.75 * m.rem + 1, `${at}: the announcement is one line, 1.75rem high (28px on a phone)`, JSON.stringify([m.ann?.h, m.annText?.h, m.rem]))
      is(m.lang?.h >= 43.5 && m.lang?.w >= 43.5 && m.bag?.h >= 43.5 && m.bag?.w >= 43.5, `${at}: language and bag are 44px targets`, JSON.stringify([m.lang, m.bag]))
      is(m.tabBoxes.length >= 5 && m.tabBoxes.every((t) => t.w >= 43.5 && t.h >= 43.5), `${at}: every tab is a 44px target`, JSON.stringify(m.tabBoxes.map((t) => [Math.round(t.w), Math.round(t.h)])))
      if (w >= 360) {
        is(near(m.logoMid, w / 2, 1), `${at}: the logo is on the screen's centre line`, `${m.logoMid} of ${w}`)
        is(m.tabs.sw <= m.tabs.cw + 1 && m.tabs.more === '', `${at}: the menu fits, nothing is cut`, JSON.stringify(m.tabs))
      } else {
        is(m.tabs.sw > m.tabs.cw && m.tabs.more !== '', `${at}: the menu scrolls and its cut edge fades`, JSON.stringify(m.tabs))
      }
      is(m.current && m.current.x >= -0.5 && m.current.r <= w + 0.5, `${at}: the current page's tab is on the screen`, JSON.stringify(m.current))
      is(m.badge === String(pieces(BAGS.free)) && new RegExp(`${pieces(BAGS.free)}|[٠-٩]`).test(m.bagName), `${at}: the bag shows and says its ${pieces(BAGS.free)} pieces`, `${m.badge} / ${m.bagName}`)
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

  // what the owner set for the announcement line
  const LONG = 'Free delivery over 20 KWD this week only, on every order placed before Thursday midnight, across all six governorates of Kuwait, cash or KNET'
  for (const [what, bar, test] of [
    ['tone ink', { tone: 'ink' }, (m) => m.annBg === '11,13,16' && m.tone === 'ink'],
    ['tone silver', { tone: 'silver' }, (m) => m.annBg === '232,234,237' && m.tone === 'silver'],
    ['tone brand', { tone: 'brand' }, (m) => m.annBg === '255,123,23'],
    ['no dot', { show_dot: false }, (m) => m.dot === false],
    ['a dot', { show_dot: true }, (m) => m.dot === true],
    ['aligned to the start', { alignment: 'start' }, (m) => m.align === 'start' && m.annInX && m.annInX.x <= 24],
    ['a link with its arrow', { href: '/shop?category=men' }, (m) => m.annTag === 'A' && m.annHref.startsWith('/shop?category=men') && m.annArrow],
    ['no link: plain words, no arrow', { href: '' }, (m) => m.annTag === 'P' && !m.annArrow],
    ['an address off the site is not a link', { href: '//evil.example/x' }, (m) => m.annTag === 'P'],
    ['an absolute address is not a link', { href: 'https://evil.example/' }, (m) => m.annTag === 'P'],
  ]) {
    const s = await open('/about', 390, 'en', { bar })
    const m = await head(s.page, 390)
    is(test(m), `announcement: ${what}`, JSON.stringify({ bg: m.annBg, tone: m.tone, dot: m.dot, align: m.align, tag: m.annTag, href: m.annHref, x: m.annInX?.x }))
    await s.close()
  }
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
  // switched off: a visitor who has been here before gets the header at its final height from the first paint
  {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })
    const first = await open('/about', 390, 'en', { bar: { enabled: false, live: false }, keep: ctx })
    const m1 = await head(first.page, 390)
    is(m1.ann === null, 'announcement off: no line once the shop has answered', JSON.stringify(m1.ann))
    await first.page.close()
    const page = await ctx.newPage()
    await page.route('**/api/api.php?r=slides*', async (route) => { await new Promise((r) => setTimeout(r, 900)); const res = await route.fetch(); const j = await res.json(); j.promo_bar = { ...j.promo_bar, enabled: false, live: false }; await route.fulfill({ response: res, json: j }) })
    await page.goto(`${rig.SITE}/contact?lang=en`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.app-header [data-top-row]')
    const early = await page.evaluate(() => ({ h: document.querySelector('.app-header').getBoundingClientRect().height, ann: !!document.querySelector('.tb-ann') }))
    await page.waitForTimeout(1600)
    const late = await page.evaluate(() => ({ h: document.querySelector('.app-header').getBoundingClientRect().height, ann: !!document.querySelector('.tb-ann') }))
    is(!early.ann && !late.ann && near(early.h, late.h, 0.5), 'announcement off: on the next visit the header does not change height when the answer lands', JSON.stringify({ early, late }))
    await ctx.close()
  }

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

  // the product page's slim bar
  for (const lang of ['ar', 'en']) {
    const s = await open(`/product/${A.slug}`, 390, lang, { bag: BAGS.small })
    const m = await s.page.evaluate(() => {
      const back = document.querySelector('.tb-back'), r = back?.getBoundingClientRect()
      return { h: document.querySelector('.app-header')?.getBoundingClientRect().height, back: r ? [r.width, r.height] : null, href: back?.getAttribute('href') ?? '', badge: document.querySelector('.tb-badge')?.textContent.trim() ?? '',
        a: document.querySelector('.tb-back svg')?.getScreenCTM().a ?? 0, icon: document.querySelector('.tb-back svg')?.dataset.icon }
    })
    is(m.back && m.back[1] >= 43.5 && m.href.startsWith('/shop') && m.badge === '1', `${lang}: the product page's bar is Back (44px, to the shop) and the bag with its count`, JSON.stringify(m))
    is(m.icon === 'arrow-left' && (lang === 'ar' ? m.a < 0 : m.a > 0), `${lang}: Back points against the way the page reads`, JSON.stringify([m.icon, m.a]))
    await s.close()
  }

  // =====================================================================================================
  // 2. PROMOTIONS
  // =====================================================================================================
  for (const lang of ['ar', 'en']) {
    for (const w of [390, 1280]) {
      const s = await open('/shop', w, lang)
      const m = await s.page.evaluate((slug) => {
        const card = document.querySelector(`article[data-slug="${slug}"]`)
        const tag = card?.querySelector('[data-sale-tag]'), was = card?.querySelector('s.sale-was__price'), img = card?.querySelector('img, picture, svg[viewBox]')
        const hit = (a, b) => a && b && !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom)
        return { card: !!card, tag: tag?.textContent.trim() ?? '', dir: tag ? getComputedStyle(tag).direction : '', was: was?.textContent ?? '', sr: card?.querySelector('.sale-was .sr-only')?.textContent ?? '',
          onPhoto: hit(tag?.getBoundingClientRect(), img?.getBoundingClientRect()), tags: document.querySelectorAll('[data-sale-tag]').length, sideways: document.documentElement.scrollWidth - innerWidth }
      }, A.slug)
      const at = `${lang} ${w}px`
      is(m.card && m.tag === '-20%' && m.dir === 'ltr', `${at}: the card of a product on sale carries "-20%", minus first`, JSON.stringify(m))
      is(near(num(m.was), A.list, 0.001) && /20/.test(m.sr.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))), `${at}: the old price is struck through, and said in words to a screen reader`, `${m.was} / ${m.sr}`)
      is(m.onPhoto === false, `${at}: the sale mark stands beside the price, never on the photograph`)
      is(m.tags === 1, `${at}: only the product on sale carries a mark`, m.tags)
      await s.close()
    }
  }
  mutant('the sale mark follows the page direction ("20%-" in Arabic)', async () => {
    const s = await open('/shop', 390, 'ar', { css: '[data-sale-tag]{direction:rtl!important}' })
    const d = await s.page.evaluate(() => getComputedStyle(document.querySelector('[data-sale-tag]')).direction); await s.close(); return d === 'ltr'
  })
  for (const lang of ['ar', 'en']) {
    for (const w of [320, 360, 1280]) {
      const s = await open(`/product/${A.slug}`, w, lang)
      const m = await s.page.evaluate(() => ({ tag: document.querySelector('main [data-sale-tag]')?.textContent.trim() ?? '', save: document.querySelector('[data-sale-save]')?.textContent ?? '', sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth }))
      is(m.tag === '-20%' && near(num(m.save), A.list - A.price, 0.001), `${lang} ${w}px: the product page shows the cut and what is saved`, JSON.stringify(m))
      is(m.sideways <= 0, `${lang} ${w}px: the product page does not scroll sideways`, m.sideways)
      await s.close()
    }
  }

  // the bag: the server's figures
  const bagFacts = (page) => page.evaluate(() => {
    const T = (sel) => document.querySelector(sel)?.textContent.replace(/\s+/g, ' ').trim() ?? null
    const fd = document.querySelector('[data-bag-summary] [data-free-delivery]') ?? document.querySelector('[data-free-delivery]')
    const amt = document.querySelector('[data-bag-discount] .amount')
    const linesOf = (el) => { if (!el) return null; const r = document.createRange(); r.selectNodeContents(el); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size }
    return { summary: !!document.querySelector('[data-bag-summary]'), subtotal: T('[data-bag-subtotal]'), discounts: [...document.querySelectorAll('[data-bag-discount]')].map((d) => d.textContent.replace(/\s+/g, ' ').trim()),
      delivery: T('[data-bag-delivery]'), saved: T('[data-bag-saved]'), total: T('[data-bag-total]'), free: fd?.dataset.freeDelivery ?? null, freeText: fd?.textContent.replace(/\s+/g, ' ').trim() ?? '',
      lineTotals: [...document.querySelectorAll('[data-line-total]')].map((d) => d.textContent.trim()), amountLines: linesOf(amt),
      trash: document.querySelectorAll('main svg[data-icon="trash"]').length, cross: document.querySelectorAll('main svg[data-icon="close"]').length, lines: document.querySelectorAll('[data-line-total]').length,
      removeIn: [...document.querySelectorAll('main svg[data-icon="trash"]')].every((s) => { const r = s.closest('button').getBoundingClientRect(); return r.left >= -0.5 && r.right <= document.documentElement.clientWidth + 0.5 && r.width >= 43.5 && r.height >= 43.5 }),
      steps: [...document.querySelectorAll('[data-line-total]')].map((d) => [...d.closest('li').querySelectorAll('button')].filter((b) => /minus|plus/.test(b.querySelector('svg')?.dataset.icon ?? '')).map((b) => { const r = b.getBoundingClientRect(); return Math.min(r.width, r.height) })).flat(),
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth }
  })
  for (const lang of ['ar', 'en']) {
    for (const [name, w] of [['small', 390], ['free', 390], ['rule', 320], ['rule', 1280]]) {
      const s = await open('/cart', w, lang, { bag: BAGS[name], slow: true })
      const m = await bagFacts(s.page), q = s.quotes.at(-1) ?? {}
      const at = `${lang} ${w}px, the ${name} bag`
      is(s.errs.length === 0 && m.summary, `${at}: the bag page opens (a line with a size used to crash it)`, s.errs[0])
      is(near(num(m.subtotal), Number(q.subtotal), 0.001) && near(num(m.total), Number(q.total), 0.001), `${at}: subtotal and total are the server's`, JSON.stringify({ page: [m.subtotal, m.total], server: [q.subtotal, q.total] }))
      is(m.discounts.length === (q.applied ?? []).length && m.discounts.every((d, i) => near(num(d), Number(q.applied[i].amount), 0.001)), `${at}: every discount the server applied has its own row`, JSON.stringify({ page: m.discounts, server: q.applied }))
      if (name === 'small') {
        is(q.delivery_free !== true && near(num(m.delivery), Number(q.delivery), 0.001) && m.free === 'left' && near(num(m.freeText), 20 - Number(q.subtotal) + Number(q.discount ?? 0), 0.001), `${at}: a delivery fee, and what is left for free delivery`, JSON.stringify({ d: m.delivery, f: m.free, t: m.freeText, q: [q.delivery, q.subtotal] }))
      } else {
        is(q.delivery_free === true && Number.isNaN(num(m.delivery)) && m.free === 'reached', `${at}: delivery is free and the page says so`, JSON.stringify({ d: m.delivery, f: m.free, q: q.delivery_free }))
      }
      const savedWant = BAGS[name].filter((l) => l.slug === A.slug).reduce((n, l) => n + (A.list - A.price) * l.qty, 0) + Number(q.discount ?? 0)
      is(near(num(m.saved), savedWant, 0.002), `${at}: "You save" adds the sale and the discounts`, `${m.saved} want ${savedWant.toFixed(3)}`)
      is(m.trash === m.lines && m.cross === 0 && m.removeIn, `${at}: each line is removed by the bin, a 44px button inside the screen`, JSON.stringify([m.trash, m.lines, m.cross, m.removeIn]))
      is(m.steps.length === m.lines * 2 && m.steps.every((v) => v >= 43.5), `${at}: + and - are 44px`, JSON.stringify(m.steps))
      is(m.sideways <= 0, `${at}: no sideways scroll`, m.sideways)
      if (name === 'rule') is(m.amountLines === 1, `${at}: a discount's amount stays on one line`, m.amountLines)
      await s.close()
    }
  }
  mutant('amounts allowed to break after the minus', async () => {
    const s = await open('/cart', 320, 'en', { bag: BAGS.rule, slow: true, css: '.amount{white-space:normal!important;overflow-wrap:anywhere!important;display:inline-block;max-width:3ch}' })
    const m = await bagFacts(s.page); await s.close(); return m.amountLines === 1
  })
  {
    const s = await open('/cart', 390, 'en', { bag: BAGS.stale, slow: true })
    const m = await bagFacts(s.page)
    is(near(num(m.lineTotals[0]), A.price * 2, 0.001), 'a price the browser remembered from before the sale is corrected to the shop\'s', `${m.lineTotals[0]} want ${(A.price * 2).toFixed(3)}`)
    await s.close()
  }
  {
    // the page never says "free" while the server charges a fee
    const s = await open('/cart', 390, 'en', { bag: BAGS.free })
    await s.page.route('**/api/api.php?r=discount*', async (route) => { const res = await route.fetch(); const j = await res.json(); await route.fulfill({ response: res, json: { ...j, delivery_free: false, delivery: 1, total: Number(j.total) + 1 } }) })
    await s.page.reload({ waitUntil: 'networkidle' }); await s.page.waitForTimeout(1200)
    const m = await bagFacts(s.page)
    is(m.free !== 'reached' && near(num(m.delivery), 1, 0.001), 'the bag never says delivery is free while the server charges a fee', JSON.stringify([m.free, m.delivery]))
    await s.close()
  }
  // the drawer
  for (const lang of ['ar', 'en']) {
    const s = await open('/shop', 390, lang, { bag: BAGS.free })
    await s.page.click('.tb-bag'); await s.page.waitForTimeout(1500)
    const q = s.quotes.at(-1) ?? {}
    const m = await s.page.evaluate(() => { const d = document.querySelector('.cart-drawer'); return { total: d.querySelector('[data-drawer-total]')?.textContent ?? '', free: d.querySelector('[data-free-delivery]')?.dataset.freeDelivery ?? '', close: d.querySelector('header button svg')?.dataset.icon, trash: d.querySelectorAll('svg[data-icon="trash"]').length, lines: d.querySelectorAll('li').length } })
    is(near(num(m.total), Number(q.total), 0.001) && m.free === 'reached', `${lang}: the bag drawer shows the server's total and the free delivery`, JSON.stringify({ m, q: q.total }))
    is(m.close === 'close' && m.trash === m.lines && m.lines > 0, `${lang}: in the drawer the cross closes and the bin removes`, JSON.stringify(m))
    await s.close()
  }
  // the checkout and its discount code box
  const coupon = async (lang, code, w = 390, css = '') => {
    const s = await open('/checkout', w, lang, { bag: BAGS.free, slow: true, css })
    const box0 = await s.page.evaluate(() => ({ label: !!document.querySelector('label[for="f-coupon"]'), box: !!document.querySelector('[data-coupon="box"]') }))
    await s.page.fill('#f-coupon', code)
    await s.page.locator('[data-coupon="box"] button').first().click(); await s.page.waitForTimeout(1300)
    const m = await s.page.evaluate(() => {
      const px = (col) => { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3).join(',') }
      const on = document.querySelector('[data-coupon="applied"]'), err = document.getElementById('e-coupon'), inp = document.getElementById('f-coupon')
      const rm = on?.querySelector('button')?.getBoundingClientRect()
      return { applied: !!on, appliedText: on?.textContent.replace(/\s+/g, ' ').trim() ?? '', remove: rm ? [rm.width, rm.height] : null, err: err?.textContent.trim() ?? '', errRole: err?.getAttribute('role') ?? '', errCol: err ? px(getComputedStyle(err).color) : '',
        invalid: inp?.getAttribute('aria-invalid') ?? '', describedBy: inp?.getAttribute('aria-describedby') ?? '', rows: [...document.querySelectorAll('[data-checkout-discount]')].map((d) => d.textContent.replace(/\s+/g, ' ').trim()),
        delivery: document.querySelector('[data-checkout-delivery]')?.textContent.replace(/\s+/g, ' ').trim() ?? '', saved: document.querySelector('[data-checkout-saved]')?.textContent ?? '', sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth }
    })
    return { s, m, box0 }
  }
  for (const lang of ['ar', 'en']) {
    const { s, m, box0 } = await coupon(lang, 'WELCOME10')
    const q = s.quotes.at(-1) ?? {}
    is(box0.label && box0.box, `${lang}: the discount code box has a visible label`)
    is(m.applied && /WELCOME10/.test(m.appliedText) && m.remove && m.remove[0] >= 43.5 && m.remove[1] >= 43.5, `${lang}: an accepted code is shown with a 44px Remove`, JSON.stringify(m))
    is(m.rows.some((r) => /WELCOME10/.test(r)) && m.rows.length === (q.applied ?? []).length, `${lang}: the checkout lists the code as its own row with its amount`, JSON.stringify({ rows: m.rows, q: q.applied }))
    is(m.sideways <= 0, `${lang}: the checkout does not scroll sideways`, m.sideways)
    await s.page.locator('[data-coupon="applied"] button').click(); await s.page.waitForTimeout(900)
    is(await s.page.evaluate(() => !!document.querySelector('[data-coupon="box"]') && !document.querySelector('[data-coupon="applied"]')), `${lang}: Remove brings the box back`)
    await s.close()
    const bad = await coupon(lang, 'NOPE')
    is(!bad.m.applied && bad.m.err.length > 4 && bad.m.errRole === 'alert' && bad.m.invalid === 'true' && bad.m.describedBy === 'e-coupon', `${lang}: a refused code says why, tied to the box`, JSON.stringify(bad.m))
    is(bad.m.errCol === '255,123,23', `${lang}: the refusal is the logo orange on the dark shop (6.3:1), not the dark step (3.1:1)`, bad.m.errCol)
    await bad.s.close()
  }
  mutant('the refusal in the dark orange step', async () => {
    const { s, m } = await coupon('en', 'NOPE', 390, '#e-coupon{color:#b34d00!important}'); await s.close(); return m.errCol === '255,123,23'
  })

  // =====================================================================================================
  // 3. ICONS
  // =====================================================================================================
  const chk = spawnSync('node', ['scripts/build-shop-icons.mjs', '--check'], { cwd: WEB, encoding: 'utf8' })
  is(chk.status === 0, "the shop's drawings are the masters' (build-shop-icons --check)", (chk.stdout + chk.stderr).slice(0, 200))
  const set = readFileSync(join(WEB, 'src/components/iconset.js'), 'utf8'), jsx = readFileSync(join(WEB, 'src/components/icons.jsx'), 'utf8')
  const inSet = [...set.matchAll(/^  '([a-z-]+)':/gm)].map((m) => m[1])
  is(inSet.length >= 25 && inSet.every((n) => jsx.includes(`'${n}'`)), 'every master the shop ships is drawn by an icon', inSet.filter((n) => !jsx.includes(`'${n}'`)).join(' '))

  const icons = (page) => page.evaluate(() => {
    const vis = (el) => { const r = el.getBoundingClientRect(), cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && +cs.opacity > 0.05 }
    const out = { icons: [], unnamed: [], small: [] }
    const drawer = document.querySelector('.cart-drawer')
    for (const svg of document.querySelectorAll('svg[data-icon]')) {
      if (!vis(svg) || (drawer && drawer.contains(svg) && !drawer.className.includes('translate-x-0'))) continue
      const r = svg.getBoundingClientRect(), m = svg.getScreenCTM()
      out.icons.push({ n: svg.dataset.icon, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10, a: m.a, d: m.d, sw: Number(svg.getAttribute('stroke-width')), size: Number(svg.getAttribute('width')), ai: !!svg.closest('[data-ai-page], .ai-bar, [data-ai-log]') })
    }
    for (const c of document.querySelectorAll('a, button')) {
      if (!vis(c) || c.getAttribute('aria-hidden') === 'true' || !c.querySelector('svg') || (drawer && drawer.contains(c) && !drawer.className.includes('translate-x-0'))) continue
      if ((c.textContent || '').trim()) continue
      const r = c.getBoundingClientRect(), what = (c.getAttribute('aria-label') || c.getAttribute('title') || '').trim()
      if (!what) out.unnamed.push(c.outerHTML.slice(0, 120))
      if (r.width < 43.5 || r.height < 43.5) out.small.push(`${what || c.className.slice(0, 40)} ${Math.round(r.width)}x${Math.round(r.height)}`)
    }
    return out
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
  mutant('directional icons no longer mirror in Arabic', async () => {
    const s = await open('/', 390, 'ar', { css: 'svg[data-icon]{scale:none!important}' }); const j = judge(await icons(s.page), 'ar'); await s.close(); return j.wrongWay.length === 0
  })
  mutant('a tile arrow flipped by its disc as well (flipped twice)', async () => {
    const s = await open('/', 390, 'ar', { css: ':root[dir="rtl"] span:has(> svg[data-icon="arrow-up-right"]){scale:-1 1!important}' }); const j = judge(await icons(s.page), 'ar'); await s.close(); return j.wrongWay.length === 0
  })
  mutant('an 18px icon', async () => {
    const s = await open('/cart', 390, 'en', { bag: BAGS.free, css: 'svg[data-icon="trash"]{width:18px!important;height:18px!important}' }); const j = judge(await icons(s.page), 'en'); await s.close(); return j.offScale.length === 0
  })
  {
    const s = await open(`/product/${A.slug}`, 390, 'en')
    const m = await s.page.evaluate(() => {
      const px = (col) => { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.fillStyle = col; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3).join(',') }
      return ['truck', 'lock', 'returns'].map((n) => { const el = document.querySelector(`main svg[data-icon="${n}"]`); return el ? px(getComputedStyle(el).color) : 'missing' })
    })
    is(m.every((c) => c === '255,123,23'), 'delivery, payment and returns icons are the logo orange on the dark shop', m.join(' '))
    const g = await s.page.evaluate(() => { const b = [...document.querySelectorAll('main button')].find((x) => x.querySelector('svg[data-icon="ruler"]')); return b ? b.getBoundingClientRect().height : 0 })
    is(g >= 43.5, 'the size guide link carries the ruler and is 44px', g)
    await s.close()
  }

  // =====================================================================================================
  // MUTATION
  // =====================================================================================================
  for (const m of mutants) { let ok; try { ok = await m.run() } catch (e) { ok = `threw ${e.message.slice(0, 80)}` } is(ok === false, `MUTANT ${m.name}: its check goes red`, ok === true ? 'the check still passed' : ok) }

  // two rules live in the script: the storefront is rebuilt with one line changed
  const { build } = await import('vite')
  const rebuilt = async (file, from, to) => {
    const dir = mkdtempSync(join(tmpdir(), 'sporta-shopfront-m-'))
    let hit = 0
    await build({ root: WEB, logLevel: 'silent', build: { outDir: dir, emptyOutDir: true }, plugins: [{ name: 'one-line', enforce: 'pre', transform(code, id) { if (id.split('?')[0].endsWith(file) && code.includes(from)) { hit++; return code.replace(from, to) } } }] })
    stage(dir); rmSync(dir, { recursive: true, force: true })
    return hit
  }
  {
    const hit = await rebuilt('/src/pages/Cart.jsx', '{t.size.label}', '{t.spec.size.label}')
    const s = await open('/cart', 390, 'en', { bag: BAGS.free, slow: true })
    const m = await bagFacts(s.page); await s.close()
    is(hit === 1 && (!m.summary || s.errs.length > 0), 'MUTANT the bag page reads a label that does not exist: the page breaks and its check goes red', JSON.stringify([hit, m.summary, s.errs.length]))
  }
  {
    const hit = await rebuilt('/src/components/Navbar.jsx', "? b.href : ''", '? b.href : String(b.href ?? "")')
    const s = await open('/about', 390, 'en', { bar: { href: '//evil.example/x' } })
    const m = await head(s.page, 390); await s.close()
    is(hit === 1 && m.annTag === 'A', 'MUTANT the announcement takes any address: an address off the site becomes a link and its check goes red', JSON.stringify([hit, m.annTag, m.annHref]))
  }
  stage(out)
} catch (e) { fail++; console.log('FAIL the run stopped:', e.stack) } finally { await browser.close(); rig.stop(); rmSync(out, { recursive: true, force: true }) }

console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
