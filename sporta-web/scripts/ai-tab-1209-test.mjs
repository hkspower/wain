// AI TAB 1209 (owner, 2026-12-09: "add sport ai to main manu"):
//   the main menu row gets a last tab, سبورتا AI, that opens the Sporta assistant. The top bar's own AI button is not shown (TOPBAR ACCOUNT 1120,
//   [tacc-1] of public/sporta-shadows.css), so without this nobody could open the assistant. The block is AI TAB 1209 at the end of
//   public/sporta-features.js (one file, no CSS file, no API).
//
//   npm run test:ai-tab-1209     (rig-free; needs the capture of the live storefront, SPORTA_LIVE_CAPTURE=<dir>; without it: SKIP, exit 0)
//
// On the REAL compiled storefront (the capture) with the add-ons of this repo:
//   LAYOUT      /, /shop, /about, /contact, /cart, /account at 390 and 1280 px, Arabic and English: ONE tab, the LAST of the row, a button named
//               "سبورتا AI" (the assistant's own name, the same in both languages), the six tabs before it unchanged (words, links, order), all seven on
//               one line, 44px or more, the "AI" in the logo orange and the word readable on the header; no sideways scroll; the header is exactly as
//               tall as without the block. 360 / 375 / 414 px: the row holds all seven without scrolling; 340 and 320 px: it scrolls inside itself
//               and the last tab can be brought fully on screen. The product page has no menu (PRODUCT BACK 1120): no tab is shown. /backends: none.
//   OPEN        a click opens the build's own panel (the compiled launcher is pressed, not copied), aria-expanded follows it, its own close button closes it (the full-screen panel covers the tab while open),
//               the panel's own close button closes it and the tab follows; a panel opened by the launcher itself is reflected on the tab.
//   KEYBOARD    Tab reaches it right after Account, the focus ring is the menu row's own (the same 3px ring as the Account tab beside it), Enter opens, Space closes.
//   RESILIENCE  the language toggle (React re-renders the header), a removed tab (it comes back and works), a second tab (removed), moving between
//               pages with the router (still one), a missing launcher (a click does nothing, no error).
//   MUTATION    each rule of the block is cut in turn and the matching check must fail.
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { PUB, serveLive, liveDir } from './lib/add-to-cart-ux-live.mjs'

if (!liveDir()) { console.log('SKIP: no capture of the live storefront on this machine (set SPORTA_LIVE_CAPTURE=<dir>); nothing was measured'); process.exit(0) }
const CHROME = process.env.CHROMIUM_PATH || (existsSync('/opt/pw-browsers/chromium-1243/chrome-linux64/chrome') ? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' : '/opt/pw-browsers/chromium')
const FEAT_F = 'sporta-features.js'
const FEAT = readFileSync(join(PUB, FEAT_F), 'utf8')
let pass = 0, fail = 0
setTimeout(() => { console.log('FAIL watchdog: the suite did not finish in 25 minutes'); process.exit(1) }, 25 * 60 * 1000).unref()
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 70 - t.length))}`)
const holds = (check, ...a) => { try { return check(...a) === true } catch (e) { return false } }
const limit = (ms, what) => new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out after ${ms / 1000} s`)), ms).unref())
const closeQuietly = (ctx) => Promise.race([ctx.close().catch(() => {}), new Promise((r) => setTimeout(r, 10000).unref())])

// the capture lacks two lazy stylesheets (the account and returns pages): an empty one lets those pages mount (the header is what is measured)
const STAND_IN = { 'assets/Account-DqFbZs-H.css': '', 'assets/Returns-DHmag5QD.css': '' }
const NAME = 'سبورتا AI'
const HREFS = ['/', '/shop', '/catalogue', '/about', '/contact', '/account']
const WORDS = { en: ['Home', 'Shop', 'Catalogue', 'About', 'Contact', 'Account'], ar: ['الرئيسية', 'المتجر', 'الكتالوج', 'من نحن', 'اتصل بنا', 'حسابي'] }
const PAGES = ['/', '/shop', '/about', '/contact', '/cart', '/account']
const PANEL = '.app-header [role="dialog"].fixed.bottom-24'
const ORANGE = 'rgb(255, 123, 23)'
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const withServer = async (opts, fn) => { const srv = await serveLive({ ...opts, css: { ...STAND_IN, ...(opts.css || {}) } }); try { return await fn(srv) } finally { await srv.close() } }

// ---------------------------------------------------------------------------------------------------------------- in-page measurement
const FACTS = () => {
  const root = document.documentElement
  const ul = document.querySelector('.navbar-secondary ul'), items = ul ? [...ul.children] : []
  const all = [...document.querySelectorAll('[data-sporta-ai-tab]')], li = all[0] || null, b = li ? li.firstElementChild : null
  const r = (e) => { if (!e) return null; const x = e.getBoundingClientRect(); return { l: x.left, r: x.right, t: x.top, b: x.bottom, w: x.width, h: x.height } }
  const shown = (e) => { if (!e) return false; const x = e.getBoundingClientRect(), cs = getComputedStyle(e); return x.width > 0 && x.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden' }
  const ai = b ? b.querySelector('.sporta-ai-tab__ai') : null
  const links = items.filter((x) => !x.hasAttribute('data-sporta-ai-tab')).map((x) => x.querySelector('a')).filter(Boolean)
  return {
    path: location.pathname, lang: root.lang,
    count: all.length, last: !!li && ul.lastElementChild === li, tag: b ? b.tagName.toLowerCase() : null, type: b ? b.getAttribute('type') : null,
    text: b ? b.textContent.replace(/\s+/g, ' ').trim() : null, popup: b ? b.getAttribute('aria-haspopup') : null, expanded: b ? b.getAttribute('aria-expanded') : null,
    shown: shown(b), rect: r(b), items: items.length,
    words: links.map((a) => a.textContent.trim()), hrefs: links.map((a) => a.getAttribute('href')),
    tops: items.map((x) => { const y = x.firstElementChild && x.firstElementChild.getBoundingClientRect(); return y ? [Math.round(y.top), Math.round(y.height)] : null }),
    rowOverflow: ul ? ul.scrollWidth - ul.clientWidth : null, ulW: ul ? ul.clientWidth : null,
    aiColor: ai ? getComputedStyle(ai).color : null, labelColor: b ? getComputedStyle(b).color : null,
    header: r(document.querySelector('.app-header')), scrollX: root.scrollWidth - root.clientWidth,
    panel: !!document.querySelector('.app-header [role="dialog"].fixed.bottom-24'),
  }
}

const open = async (srv, { path = '/shop', lang = 'en', w = 390, h = 800, on = true } = {}) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 500, hasTouch: w < 500, serviceWorkers: 'block' })
  await ctx.addInitScript((l) => { try { localStorage.setItem('lang', l) } catch (e) { /* no storage */ } }, lang)
  // the tab is HELD on the shop: it is on only where the config says so (window.SPORTA_CONFIG.aiTab). config.js assigns the whole object,
  // so the flag is added at assignment; `on: false` leaves the shop's own config alone (the tab must not appear).
  // 2026-12-11 ("add sport ai"): the tab is ON unless the config says aiTab: false, so `on: false` now sets exactly that.
  await ctx.addInitScript((flag) => { let v; Object.defineProperty(window, 'SPORTA_CONFIG', { configurable: true, get() { return v }, set(x) { v = Object.assign({}, x, { aiTab: flag }) } }) }, !!on)
  const p = await ctx.newPage(); const errs = []
  p.setDefaultTimeout(12000)
  p.on('pageerror', (e) => errs.push(e.message))
  await p.goto(srv.base + path, { waitUntil: 'load' })
  await p.waitForSelector('.app-header .navbar-cart', { state: 'attached', timeout: 20000 }).catch(() => {})
  await p.waitForSelector('[data-sporta-ai-tab]', { state: 'attached', timeout: 6000 }).catch(() => {})
  await p.waitForTimeout(900)
  return { ctx, p, errs }
}
const run = (opts, o) => withServer(opts, async (srv) => Promise.race([(async () => {
  const t = await open(srv, o)
  const m = await t.p.evaluate(FACTS)
  await closeQuietly(t.ctx)
  return { m, errs: t.errs }
})(), limit(120000, 'a page run')]))
const cache = new Map()
const real = (o) => { const k = JSON.stringify(o); if (!cache.has(k)) cache.set(k, run({}, o)); return cache.get(k) }
const flowOnce = (body, opts, o) => withServer(opts, async (srv) => {
  const f = { errs: [] }
  try { await Promise.race([body(srv, f, o), limit(90000, 'the flow')]) } catch (e) { f.error = String((e && e.message) || e).split('\n')[0] }
  if (f.t) { f.errs = f.t.errs; await closeQuietly(f.t.ctx); delete f.t }
  return f
})
const flow = (body) => async (opts, o = {}) => { const f = await flowOnce(body, opts, o); return f.error ? flowOnce(body, opts, o) : f }

// ---------------------------------------------------------------------------------------------------------------- the checks
const lum = (c) => { const m = String(c).match(/[\d.]+/g).map(Number), f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]) }
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
const CHECK = {
  one: (m) => m.count === 1 && m.last && m.tag === 'button' && m.type === 'button' && m.text === NAME && m.popup === 'dialog' && m.shown,
  others: (m, lang) => JSON.stringify(m.words) === JSON.stringify(WORDS[lang]) && JSON.stringify(m.hrefs) === JSON.stringify(HREFS) && m.items === 7,
  box: (m) => m.rect.h >= 43.5 && m.rect.w >= 43.5,
  line: (m) => m.tops.every((t) => t && Math.abs(t[0] - m.tops[0][0]) <= 1 && Math.abs(t[1] - m.tops[0][1]) <= 1),
  fits: (m) => m.rowOverflow <= 0,
  colour: (m) => m.aiColor === ORANGE && ratio(m.labelColor, 'rgb(23, 26, 30)') >= 4.5,
  // the account page is mounted with an EMPTY stand-in stylesheet, so its own form may be wider than the phone: there only the header is measured
  noScroll: (m, errs) => (m.path === '/account' || m.scrollX <= 0) && errs.length === 0,
}

// ============================================================================================================ 1. layout, real file
head('held: with the shop\'s own config the tab is not added (the menu row is what it was)')
{
  const f = await withServer({}, async (srv) => {
    const t = await open(srv, { w: 390, on: false })
    const shown = await t.p.evaluate(() => !!document.querySelector('[data-sporta-ai-tab]'))
    await t.ctx.close()
    return { shown }
  })
  is(!f.shown, 'with window.SPORTA_CONFIG.aiTab false, no AI tab is added to the menu row')
}
head('the real file on the real compiled storefront')
for (const [w, lang] of [[390, 'en'], [390, 'ar'], [1280, 'en'], [1280, 'ar']]) {
  for (const path of PAGES) {
    const { m, errs } = await real({ path, lang, w })
    const tag = `${path} ${lang} ${w}px`
    is(holds(CHECK.one, m), `${tag}: ONE tab, the last of the row, a button named "${NAME}" that opens a dialog`, JSON.stringify([m.count, m.last, m.tag, m.text, m.popup, m.shown]))
    is(holds(CHECK.others, m, lang), `${tag}: the six tabs before it are as they were (words, links, order)`, JSON.stringify([m.words, m.hrefs, m.items]))
    is(holds(CHECK.box, m) && holds(CHECK.line, m), `${tag}: all seven on one line, the new one ${Math.round(m.rect.w)} x ${Math.round(m.rect.h)} px`, JSON.stringify(m.tops))
    is(holds(CHECK.colour, m), `${tag}: "AI" is the logo orange, the word reads ${m.labelColor ? ratio(m.labelColor, 'rgb(23, 26, 30)').toFixed(1) : '?'}:1 on the header`, JSON.stringify([m.aiColor, m.labelColor]))
    is(holds(CHECK.noScroll, m, errs), `${tag}: no sideways scroll, no page error`, `${m.scrollX}px ${errs.join(' | ')}`)
    if (w < 500) is(holds(CHECK.fits, m), `${tag}: the row holds all seven without scrolling`, `overflow ${m.rowOverflow}px`)
  }
}

head('the header is as tall as it was, and the row at other phone widths')
for (const [w, lang] of [[390, 'en'], [1280, 'ar']]) {
  const off = await run({ js: { [FEAT_F]: FEAT.replace("window.__sportaAiTab = true", 'window.__sportaAiTab = true; return') } }, { path: '/shop', lang, w })
  const cur = (await real({ path: '/shop', lang, w })).m
  is(off.m.count === 0 && off.m.header.h === cur.header.h, `${lang} ${w}px: the header is ${cur.header.h}px high with the tab and ${off.m.header.h}px without it`, JSON.stringify([off.m.count, off.m.header.h, cur.header.h]))
}
for (const lang of ['en', 'ar']) {
  for (const w of [360, 375, 414]) {
    const { m } = await real({ path: '/shop', lang, w })
    is(holds(CHECK.one, m) && holds(CHECK.line, m) && holds(CHECK.fits, m) && m.scrollX <= 0, `${lang} ${w}px: seven tabs on one line, the row does not scroll (${m.rowOverflow}px over)`, JSON.stringify([m.count, m.rowOverflow, m.scrollX]))
  }
  for (const w of [340, 320]) {
    const { m } = await real({ path: '/shop', lang, w })
    is(holds(CHECK.one, m) && holds(CHECK.line, m) && m.scrollX <= 0, `${lang} ${w}px: still one line and no page scroll (the row scrolls inside itself by ${m.rowOverflow}px, as the five-tab row did at 320)`, JSON.stringify([m.count, m.rowOverflow, m.scrollX]))
  }
}
// at 320 px the last tab can be brought fully into view by scrolling the row
const reach = flow(async (srv, f, o) => {
  f.t = await open(srv, o)
  f.reach = await f.t.p.evaluate(() => {
    const b = document.querySelector('[data-sporta-ai-tab] button')
    b.scrollIntoView({ inline: 'nearest', block: 'nearest' })
    const x = b.getBoundingClientRect(), vw = document.documentElement.clientWidth
    return { aiIn: x.left >= -0.5 && x.right <= vw + 0.5, left: Math.round(x.left), right: Math.round(x.right), vw }
  })
})
for (const lang of ['en', 'ar']) {
  const f = await reach({}, { lang, w: 320 })
  is(!f.error && f.reach.aiIn, `${lang} 320px: scrolling the row brings the last tab fully on screen`, f.error || JSON.stringify(f.reach))
}

head('the product page has no menu; /backends has no tab')
{
  const f = await flow(async (srv, g, o) => {
    g.t = await open(srv, o)
    g.m = await g.t.p.evaluate(FACTS)
  })({}, { path: '/product/cagliari-calcio-sweatshirt-navy', lang: 'en', w: 390 })
  is(!f.error && f.m.shown && f.m.count === 1, 'the product page: the header is back (BACK 1120 was removed 2026-12-11), so the tab is drawn once', f.error || JSON.stringify([f.m.count, f.m.shown]))
  const g = await flow(async (srv, h, o) => {
    h.t = await open(srv, o)
    h.n = await h.t.p.evaluate(() => document.querySelectorAll('[data-sporta-ai-tab]').length)
  })({}, { path: '/backends', lang: 'en', w: 1280 })
  is(!g.error && g.n === 0 && g.errs.length === 0, '/backends: no tab, no page error', g.error || JSON.stringify([g.n, g.errs]))
}

// ============================================================================================================ 2. open / close, keyboard
const opened = (p) => p.evaluate((sel) => ({ panel: !!document.querySelector(sel), expanded: document.querySelector('[data-sporta-ai-tab] button').getAttribute('aria-expanded'), color: getComputedStyle(document.querySelector('[data-sporta-ai-tab] button')).color, launcher: (document.querySelector('.app-header .navbar-ai') || {}).getAttribute ? document.querySelector('.app-header .navbar-ai').getAttribute('aria-expanded') : null }), PANEL)
const settle = (p) => p.waitForTimeout(650)
const openFlow = flow(async (srv, f, o) => {
  f.t = await open(srv, o); const p = f.t.p
  f.start = await opened(p)
  await p.click('[data-sporta-ai-tab] button'); await p.waitForSelector(PANEL, { timeout: 8000 }).catch(() => {}); await settle(p)
  f.open = await opened(p)
  // the panel is full-screen on a phone and a large sheet on a desktop (AI FULL 1210): it covers the tab row while open, so it is closed
  // by its own button here; the tab's state is read after the close, as before
  await p.click(PANEL + ' > header > button'); await settle(p)
  f.closed = await opened(p)
  // the panel opened by the build's own launcher (a script presses it): the tab must show it
  await p.evaluate(() => document.querySelector('.app-header .navbar-ai').click()); await p.waitForSelector(PANEL, { timeout: 8000 }).catch(() => {}); await settle(p)
  f.byLauncher = await opened(p)
  // and closed by the panel's own button
  await p.click(PANEL + ' > header > button'); await settle(p)
  f.byClose = await opened(p)
  if (o.w >= 1024) {
    await p.hover('[data-sporta-ai-tab] button'); await p.waitForTimeout(350)
    f.hover = await p.evaluate(() => getComputedStyle(document.querySelector('[data-sporta-ai-tab] button')).color)
  }
})
const OPEN = {
  start: (f) => !f.error && f.start.panel === false && f.start.expanded === 'false',
  opens: (f) => !f.error && f.open.panel === true && f.open.expanded === 'true' && f.open.launcher === 'true' && f.open.color === ORANGE,
  closes: (f) => !f.error && f.closed.panel === false && f.closed.expanded === 'false' && f.closed.launcher === 'false',
  hover: (f) => !f.error && f.hover === ORANGE,
  follows: (f) => !f.error && f.byLauncher.panel === true && f.byLauncher.expanded === 'true' && f.byClose.panel === false && f.byClose.expanded === 'false',
}
head('a click opens the build\'s own panel, its own close button closes it (the full-screen panel covers the tab while open), the tab follows the panel')
for (const [w, lang] of [[390, 'en'], [390, 'ar'], [1280, 'en'], [1280, 'ar']]) {
  const f = await openFlow({}, { path: '/shop', lang, w })
  const tag = `${lang} ${w}px`
  is(holds(OPEN.start, f), `${tag}: closed at first: aria-expanded false`, f.error || JSON.stringify(f.start))
  is(holds(OPEN.opens, f), `${tag}: a click opens the assistant panel; the tab says expanded and turns the logo orange; the compiled launcher says the same`, f.error || JSON.stringify(f.open))
  is(holds(OPEN.closes, f), `${tag}: its own close button closes it (the full-screen panel covers the tab while open)`, f.error || JSON.stringify(f.closed))
  is(holds(OPEN.follows, f), `${tag}: a panel opened by the launcher shows on the tab, and the panel's own close button clears it`, f.error || JSON.stringify([f.byLauncher, f.byClose]))
  if (w >= 1024) is(!f.error && f.hover === ORANGE, `${tag}: hover turns the word the logo orange`, f.error || String(f.hover))
  is(f.errs.length === 0, `${tag}: no page error while it opens and closes`, f.errs.join(' | '))
}

const keyFlow = flow(async (srv, f, o) => {
  f.t = await open(srv, o); const p = f.t.p
  const ring = () => p.evaluate(() => { const a = document.activeElement, cs = getComputedStyle(a); return { isTab: !!a.closest('[data-sporta-ai-tab]'), ow: cs.outlineWidth, oc: cs.outlineColor, os: cs.outlineStyle, oo: cs.outlineOffset } })
  // focus() by script is not a keyboard focus: each ring is read after a real Tab (Contact -> Account -> the new tab)
  await p.focus('.navbar-secondary a[href="/contact"]'); await p.keyboard.press('Tab')
  f.account = await ring()
  await p.keyboard.press('Tab')
  f.focus = await ring()
  await p.keyboard.press('Enter'); await p.waitForSelector(PANEL, { timeout: 8000 }).catch(() => {}); await settle(p)
  f.enter = await opened(p)
  await p.focus('[data-sporta-ai-tab] button')
  await p.keyboard.press('Space'); await settle(p)
  f.space = await opened(p)
})
const KEYS = {
  // the ring is the menu row's own ([menu-5] of sporta-bag-touch.css, 3px inside the box): the same as the Account tab beside it, readable on the header
  reach: (f) => !f.error && f.focus.isTab && !f.account.isTab && f.focus.os === 'solid' && f.focus.ow === '3px' && f.focus.ow === f.account.ow && f.focus.oc === f.account.oc && f.focus.oo === f.account.oo && ratio(f.focus.oc, 'rgb(23, 26, 30)') >= 3,
  enter: (f) => !f.error && f.enter.panel === true && f.enter.expanded === 'true',
  space: (f) => !f.error && f.space.panel === false && f.space.expanded === 'false',
}
head('keyboard: Tab from Account, the menu row\'s own 3px ring, Enter opens, Space closes')
for (const [w, lang] of [[390, 'en'], [1280, 'ar']]) {
  const f = await keyFlow({}, { path: '/shop', lang, w })
  is(holds(KEYS.reach, f), `${lang} ${w}px: Tab from Account lands on the tab; the ring is the Account tab's own: solid, 3px, readable on the header`, f.error || JSON.stringify(f.focus))
  is(holds(KEYS.enter, f), `${lang} ${w}px: Enter opens the panel`, f.error || JSON.stringify(f.enter))
  is(holds(KEYS.space, f), `${lang} ${w}px: Space closes it`, f.error || JSON.stringify(f.space))
}

// ============================================================================================================ 3. resilience
const keepFlow = flow(async (srv, f, o) => {
  f.t = await open(srv, o); const p = f.t.p
  const read = () => p.evaluate(() => ({ n: document.querySelectorAll('[data-sporta-ai-tab]').length, last: (() => { const ul = document.querySelector('.navbar-secondary ul'); const li = document.querySelector('[data-sporta-ai-tab]'); return !!li && ul.lastElementChild === li })(), text: ((document.querySelector('[data-sporta-ai-tab] button') || {}).textContent || '').replace(/\s+/g, ' ').trim() }))
  f.start = await read()
  await p.click('.app-header .navbar-language'); await p.waitForTimeout(900)
  f.toggled = await read()
  await p.click('.app-header .navbar-language'); await p.waitForTimeout(900)
  f.toggledBack = await read()
  await p.click('.navbar-secondary a[href="/about"]'); await p.waitForTimeout(900)
  f.routed = await read()
  await p.evaluate(() => document.querySelector('[data-sporta-ai-tab]').remove()); await p.waitForTimeout(500)
  f.removed = await read()
  await p.click('[data-sporta-ai-tab] button'); await p.waitForSelector(PANEL, { timeout: 8000 }).catch(() => {}); await settle(p)
  f.backWorks = await opened(p)
  // the panel is full-screen on a phone and a large sheet on a desktop (AI FULL 1210): it covers the tab row while open, so it is closed
  // by its own button here; the tab's state is read after the close, as before
  await p.click(PANEL + ' > header > button'); await settle(p)
  await p.evaluate(() => { const li = document.querySelector('[data-sporta-ai-tab]'); li.parentNode.insertBefore(li.cloneNode(true), li) }); await p.waitForTimeout(500)
  f.cloned = await read()
  await p.click('[data-sporta-ai-tab] button'); await p.waitForSelector(PANEL, { timeout: 8000 }).catch(() => {}); await settle(p)
  f.clonedWorks = await opened(p)
  // the panel is full-screen on a phone and a large sheet on a desktop (AI FULL 1210): it covers the tab row while open, so it is closed
  // by its own button here; the tab's state is read after the close, as before
  await p.click(PANEL + ' > header > button'); await settle(p)
  await p.evaluate(() => document.querySelector('.app-header .navbar-ai').remove())
  const before = f.t.errs.length
  await p.click('[data-sporta-ai-tab] button'); await p.waitForTimeout(500)
  f.noLauncher = { n: (await read()).n, panel: (await opened(p)).panel, newErrors: f.t.errs.length - before }
})
const KEEP = {
  lang: (f) => !f.error && f.start.n === 1 && f.toggled.n === 1 && f.toggled.last && f.toggled.text === NAME && f.toggledBack.n === 1 && f.toggledBack.last && f.toggledBack.text === NAME,
  route: (f) => !f.error && f.routed.n === 1 && f.routed.last,
  back: (f) => !f.error && f.removed.n === 1 && f.removed.last && f.backWorks.panel === true,
  one: (f) => !f.error && f.cloned.n === 1 && f.clonedWorks.panel === true,
  noLauncher: (f) => !f.error && f.noLauncher.n === 1 && f.noLauncher.panel === false && f.noLauncher.newErrors === 0,
}
head('React re-rendering the header, the router, a removed tab, a second tab, a missing launcher')
{
  const f = await keepFlow({}, { path: '/shop', lang: 'en', w: 390 })
  if (f.error) console.log(`note: the flow stopped early - ${f.error}`)
  is(holds(KEEP.lang, f), 'the language toggle re-renders the header: still one tab, last, the same words in both languages', f.error || JSON.stringify([f.start, f.toggled, f.toggledBack]))
  is(holds(KEEP.route, f), 'moving to another page with the router: still one tab, last', f.error || JSON.stringify(f.routed))
  is(holds(KEEP.back, f), 'a tab taken out of the page is put back, last, and it works', f.error || JSON.stringify([f.removed, f.backWorks]))
  is(holds(KEEP.one, f), 'a second tab (a copy) is removed: one is left and it works', f.error || JSON.stringify([f.cloned, f.clonedWorks]))
  is(holds(KEEP.noLauncher, f), 'with the launcher gone a click does nothing, and nothing throws', f.error || JSON.stringify(f.noLauncher))
}

// ============================================================================================================ 4. mutants
head('mutants: with one rule cut, the matching check fails')
const sub = (text, from, to) => (text.includes(from) ? text.replace(from, to) : text)
// every cut is made INSIDE this block (the file has other blocks with lines that look alike)
const A = FEAT.indexOf('/* ===== AI TAB 1209 - begin'), Z = FEAT.indexOf('/* ===== AI TAB 1209 - end ===== */'), BLOCK = FEAT.slice(A, Z)
const FEATM2 = (pairs) => ({ js: { [FEAT_F]: FEAT.slice(0, A) + pairs.reduce((b, [from, to]) => sub(b, from, to), BLOCK) + FEAT.slice(Z) }, changed: A > 0 && Z > A && pairs.every(([from]) => BLOCK.includes(from)) })
const FEATM = (from, to) => FEATM2([[from, to]])
const asOpts = (m) => ({ js: m.js })
const MUT = [
  ['the block: no tab at all', FEATM('window.__sportaAiTab = true', 'window.__sportaAiTab = true; return'), { path: '/shop', lang: 'en', w: 390 }, ({ m }) => CHECK.one(m)],
  ['the tab is a link-less button of type button', FEATM("b.type = 'button'", "b.type = 'submit'"), { path: '/shop', lang: 'en', w: 390 }, ({ m }) => CHECK.one(m)],
  ['aria-haspopup is not set', FEATM("b.setAttribute('aria-haspopup', 'dialog'); ", ''), { path: '/shop', lang: 'en', w: 390 }, ({ m }) => CHECK.one(m)],
  ['the name: always the English words', FEATM("document.createTextNode('سبورتا ')", "document.createTextNode('Sporta ')"), { path: '/shop', lang: 'ar', w: 390 }, ({ m }) => CHECK.one(m)],
  ['the tab goes FIRST, not last', FEATM2([["        ul.appendChild(li)\n        // The phone row", "        ul.insertBefore(li, ul.firstChild)\n        // The phone row"], ['if (ul.lastElementChild !== li) ul.appendChild(li)', 'void 0']]), { path: '/shop', lang: 'en', w: 390 }, ({ m }) => CHECK.one(m) && CHECK.others(m, 'en')],
  ['the phone grid keeps five columns for seven tabs', FEATM("var n = String(ul.children.length)", "var n = '5'"), { path: '/shop', lang: 'en', w: 390 }, ({ m }) => CHECK.line(m) && CHECK.fits(m)],
  ['the small label stops at 359px (360-374px overflow)', FEATM('@media (max-width:374px)', '@media (max-width:300px)'), { path: '/shop', lang: 'en', w: 360 }, ({ m }) => CHECK.fits(m)],
  ['"AI" loses the logo orange', FEATM('[data-sporta-ai-tab] .sporta-ai-tab__ai,.storefront-root', '[data-sporta-ai-tab] .sporta-ai-tab__ai-x,.storefront-root'), { path: '/shop', lang: 'en', w: 390 }, ({ m }) => CHECK.colour(m)],
]
const FLOWMUT = [
  ['the click does nothing (the launcher is not pressed)', FEATM('if (l) l.click()', 'void 0'), openFlow, { path: '/shop', lang: 'en', w: 390 }, OPEN.opens],
  ['aria-expanded never follows the launcher', FEATM("if (b.getAttribute('aria-expanded') !== want) b.setAttribute('aria-expanded', want)", 'void 0'), openFlow, { path: '/shop', lang: 'en', w: 390 }, OPEN.opens],
  ['the open tab is not marked (colour)', FEATM('button[aria-expanded="true"]{color', 'button[aria-expanded="never"]{color'), openFlow, { path: '/shop', lang: 'en', w: 390 }, OPEN.opens],
  ['no hover colour', FEATM('@media (hover:hover)', '@media (hover:none)'), openFlow, { path: '/shop', lang: 'en', w: 1280 }, OPEN.hover],
  ['a second tab is kept', FEATM('else all[i].parentNode.removeChild(all[i])', 'else void 0'), keepFlow, { path: '/shop', lang: 'en', w: 390 }, KEEP.one],
  ['the observer (a removed tab is not put back)', FEATM("new MutationObserver(function () { try { schedule() } catch (e) { /* ignore */ } }).observe(document.documentElement, { childList: true, subtree: true })", 'void 0'), keepFlow, { path: '/shop', lang: 'en', w: 390 }, KEEP.back],
  ['a missing launcher throws', FEATM("try { var l = launcher(); if (l) l.click() } catch (e) { /* the shop is what it was */ }", 'var l = launcher(); l.click()'), keepFlow, { path: '/shop', lang: 'en', w: 390 }, KEEP.noLauncher],
]
for (const [label, m, o, check] of MUT) {
  if (!m.changed) { is(false, `mutant "${label}": the text to cut was found`); continue }
  is(holds(check, await real(o)), `mutant "${label}": the check passes on the real file`)
  is(!holds(check, await run(asOpts(m), o)), `mutant "${label}": and goes red with it cut`)
}
for (const [label, m, fl, o, check] of FLOWMUT) {
  if (!m.changed) { is(false, `mutant "${label}": the text to cut was found`); continue }
  const good = await fl({}, o)
  is(holds(check, good), `mutant "${label}": the check passes on the real file`, good.error || JSON.stringify(good).slice(0, 300))
  is(!holds(check, await fl(asOpts(m), o)), `mutant "${label}": and goes red with it cut`)
}

await browser.close()
console.log(`\n${pass} passed, ${fail} failed`)
process.exitCode = fail ? 1 : 0
