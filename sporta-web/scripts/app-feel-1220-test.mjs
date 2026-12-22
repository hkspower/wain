// APP FEEL 1220 (2026-12-18, owner: "make dynamic switching layout and pages for app", app = the shop site):
//
//   npm run test:app-feel-1220      (needs the rig: bash scripts/sandbox.sh, or BASE= any server of the build)
//
//   A. LAYOUT SWITCH   the products grid has one 44 px button that names the layout it will switch to. Grid view (the default,
//                      nothing changes for a visitor who never touches it): 2 / 3 / 4 columns at phone / tablet / laptop. Large
//                      view: 1 / 2 / 3, with bigger words and no reserved second name line. The choice is remembered on the
//                      device (localStorage), survives a reload, survives storage that throws, and a saved value that is not one
//                      of the two reads as the grid. The button works from the keyboard, says the new layout once through a
//                      polite status line, and the toolbar (count, switch, sort) stays on one line from 360 px and never
//                      scrolls the page sideways.
//   B. GLIDE           a deliberate change (the switch, a new sort order) makes every card that moves glide from where it was to
//                      where it is (a translate that starts at exactly the old position), and a card that was not there fades
//                      in; nothing moves on load, on a window resize, or with reduced motion; every animation ends clean.
//   C. PAGE SWITCH     a route change starts a view transition: the old page fades out (140 ms), the new one rises and fades in
//                      (280 ms); a browser back is left to the browser; never on the first paint, never for a filter on the same page
//                      (the page is not remounted), not with reduced motion; the new page is captured at the top (scroll reset
//                      is instant, not smooth) and with the header showing; a browser with no View Transitions API still
//                      changes page.
//   D. MUTATION        each rule put back to the old behaviour, injected over the real page, must turn its own check red.
import { chromium } from 'playwright'

const BASE = process.env.BASE || 'http://127.0.0.1:8096'
const COLS = { 320: [2, 1], 390: [2, 1], 768: [3, 2], 1280: [4, 3] } // [grid, large] at md and lg are read below
let pass = 0, fail = 0
let quiet = null
const is = (ok, msg, detail = '') => {
  if (quiet) { if (!ok) quiet.n++; return }
  if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) }
}
const watchdog = setTimeout(() => { console.log('FAIL watchdog: the suite ran over 15 minutes'); process.exit(1) }, 15 * 60 * 1000)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })

async function open(w, lang, { path = '/shop', reduced = false, init = '', css = '', store = null, noVT = false } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: w, height: 800 }, deviceScaleFactor: 1, isMobile: w < 800, hasTouch: w < 800,
    reducedMotion: reduced ? 'reduce' : 'no-preference',
  })
  if (store) await ctx.addInitScript(([k, v]) => { try { if (!sessionStorage.getItem('__seeded')) { localStorage.setItem(k, v); sessionStorage.setItem('__seeded', '1') } } catch (e) { /* none */ } }, store)
  if (noVT) await ctx.addInitScript(() => { Object.defineProperty(document, 'startViewTransition', { value: undefined, configurable: true }) })
  if (init) await ctx.addInitScript(init)
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(e.message.slice(0, 140)))
  await page.route(/typekit|fonts\.googleapis|gstatic/, (r) => r.abort())
  await page.goto(`${BASE}${path}${path.includes('?') ? '&' : '?'}lang=${lang}`, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => document.querySelectorAll('main article h3').length >= 4, null, { timeout: 15000 }).catch(() => {})
  if (css) await page.addStyleTag({ content: css })
  await page.waitForTimeout(400)
  return { ctx, page, errs }
}

const cols = (page) => page.evaluate(() => getComputedStyle(document.querySelector('[data-card-layout]')).gridTemplateColumns.split(' ').length)
const positions = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-slug]')].map((e) => [e.dataset.slug, [e.offsetLeft, e.offsetTop]])))

// ---------------------------------------------------------------- A. LAYOUT SWITCH
for (const lang of ['en', 'ar']) {
  for (const w of [320, 390, 768, 1280]) {
    const tag = `${lang} ${w}`
    const { ctx, page, errs } = await open(w, lang)
    const btn = page.locator('[data-layout-switch]')
    const wantGrid = w < 640 ? 2 : w < 1024 ? 3 : 4
    const wantLarge = w < 640 ? 1 : w < 1024 ? 2 : 3
    is(await cols(page) === wantGrid, `${tag}: [A] the grid view is the default: ${wantGrid} columns (${await cols(page)})`)
    const box = await btn.boundingBox()
    is(box && box.width >= 44 && box.height >= 44, `${tag}: [A] the switch is a 44 px target (${box && Math.round(box.width)}x${box && Math.round(box.height)})`)
    const nameGrid = await btn.getAttribute('aria-label')
    is(nameGrid === (lang === 'ar' ? 'التبديل إلى العرض الكبير' : 'Switch to large view'), `${tag}: [A] it names the layout it will switch to (${nameGrid})`)
    is(await btn.locator('svg').count() === 1, `${tag}: [A] it shows one icon`)
    is((await page.locator('[role="status"]').first().textContent()).trim() === '', `${tag}: [A] nothing is announced on arrival`)
    is(await page.evaluate(() => document.querySelector('[data-card-layout]').dataset.cardLayout) === 'compact', `${tag}: [A] data-card-layout is compact`)
    const nameSize0 = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('main article h3')).fontSize))
    const minH0 = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('main article h3')).minHeight))

    await btn.click()
    await page.waitForTimeout(500)
    is(await cols(page) === wantLarge, `${tag}: [A] large view: ${wantLarge} columns (${await cols(page)})`)
    is(await page.evaluate(() => localStorage.getItem('sporta_grid_layout')) === 'large', `${tag}: [A] the choice is stored`)
    is((await btn.getAttribute('aria-label')) === (lang === 'ar' ? 'التبديل إلى العرض الشبكي' : 'Switch to grid view'), `${tag}: [A] the button now names the grid view`)
    is((await page.locator('[role="status"]').first().textContent()).trim() === (lang === 'ar' ? 'العرض الكبير' : 'Large view'), `${tag}: [A] the new layout is announced once`)
    const big = await page.evaluate(() => {
      const a = document.querySelector('main article'), cs = (s) => getComputedStyle(a.querySelector(s))
      return { name: parseFloat(cs('h3').fontSize), minH: parseFloat(cs('h3').minHeight), price: parseFloat(cs('.price-card').fontSize), desc: parseFloat(cs('p.line-clamp-1').fontSize) }
    })
    is(big.name > nameSize0 && big.name >= 16.5, `${tag}: [A] large view: the name is bigger (${nameSize0} -> ${big.name}px)`)
    is(!big.minH && !minH0, `${tag}: [A] no empty second name line is reserved in either view (${minH0}, ${big.minH})`)
    is(big.price >= 17.5 && big.desc >= 14.5, `${tag}: [A] large view: the price and the description grow (${big.price}px, ${big.desc}px)`)
    is(await page.evaluate(() => document.documentElement.scrollWidth) <= w + 1, `${tag}: [A] large view: no sideways scroll`)

    await page.reload({ waitUntil: 'networkidle' })
    await page.waitForFunction(() => document.querySelectorAll('main article h3').length >= 4)
    is(await cols(page) === wantLarge, `${tag}: [A] a reload keeps the large view`)
    is((await btn.getAttribute('aria-label')) === (lang === 'ar' ? 'التبديل إلى العرض الشبكي' : 'Switch to grid view'), `${tag}: [A] and the button says so`)

    await btn.click()
    await page.waitForTimeout(500)
    is(await cols(page) === wantGrid && await page.evaluate(() => localStorage.getItem('sporta_grid_layout')) === 'compact', `${tag}: [A] switching back restores the grid and stores it`)
    is(errs.length === 0, `${tag}: [A] no page error`, errs[0] || '')
    await ctx.close()
  }
}

// the toolbar on one line from 360 px, and never a sideways scroll, in both layouts
for (const lang of ['en', 'ar']) {
  for (const w of [360, 375, 390, 412, 768, 1280]) {
    const { ctx, page } = await open(w, lang)
    const oneLine = () => page.evaluate(() => { const kids = [...document.querySelector('main section > div').children].map((c) => c.getBoundingClientRect()); return Math.max(...kids.map((r) => r.top)) - Math.min(...kids.map((r) => r.top)) < 8 })
    is(await oneLine(), `${lang} ${w}: [A] the count, the switch and the sort are on one line`)
    await page.locator('[data-layout-switch]').click(); await page.waitForTimeout(450)
    is(await oneLine(), `${lang} ${w}: [A] and still in the large view`)
    is(await page.evaluate(() => document.documentElement.scrollWidth) <= w + 1, `${lang} ${w}: [A] no sideways scroll`)
    await ctx.close()
  }
}

// keyboard, storage that throws, a saved value that is not a layout
{
  const { ctx, page } = await open(390, 'en')
  const btn = page.locator('[data-layout-switch]')
  await btn.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(450)
  is(await cols(page) === 1, 'keyboard: [A] Enter switches')
  await btn.focus(); await page.keyboard.press('Space'); await page.waitForTimeout(450)
  is(await cols(page) === 2, 'keyboard: [A] Space switches back')
  await ctx.close()
}
{
  const { ctx, page, errs } = await open(390, 'en', { init: () => { const t = () => { throw new Error('storage blocked') }; Storage.prototype.getItem = t; Storage.prototype.setItem = t } })
  is(await cols(page) === 2, 'no storage: [A] the page renders the grid view')
  await page.locator('[data-layout-switch]').click(); await page.waitForTimeout(450)
  is(await cols(page) === 1, 'no storage: [A] switching still works for this page')
  is(errs.length === 0, 'no storage: [A] no page error', errs[0] || '')
  await ctx.close()
}
{
  const { ctx, page } = await open(390, 'en', { store: ['sporta_grid_layout', 'huge'] })
  is(await cols(page) === 2, 'garbage: [A] a saved value that is not a layout reads as the grid view')
  await ctx.close()
}

// the loading placeholders are the real text block, box for box (the swap moved every row by 23 px when this was a fixed height)
for (const [w, layout] of [[390, 'compact'], [1280, 'compact'], [390, 'large']]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, isMobile: w < 800, hasTouch: w < 800 })
  if (layout === 'large') await ctx.addInitScript(() => { try { localStorage.setItem('sporta_grid_layout', 'large') } catch (e) { /* none */ } })
  const page = await ctx.newPage()
  let release
  const gate = new Promise((r) => { release = r })
  await page.route(/\/api\/api\.php\?r=products(&|$)/, async (route) => { await gate; await route.continue() })
  await page.goto(`${BASE}/shop?lang=en`, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => document.querySelector('[data-card-layout]'), null, { timeout: 15000 })
  await page.waitForTimeout(300)
  const skel = await page.evaluate(() => [...document.querySelector('[data-card-layout]').children].slice(0, 4).map((c) => Math.round(c.getBoundingClientRect().height)))
  release()
  await page.waitForFunction(() => document.querySelectorAll('main article').length >= 4, null, { timeout: 15000 })
  await page.waitForTimeout(300)
  const real = await page.evaluate(() => [...document.querySelector('[data-card-layout]').children].slice(0, 4).map((c) => Math.round(c.getBoundingClientRect().height)))
  const tol = layout === 'large' ? 6 : 2
  is(skel.length === 4 && skel.every((h, i) => Math.abs(h - real[i]) <= tol), `${w} ${layout}: [A] a loading box is as tall as the card that replaces it (${skel.join('/')} -> ${real.join('/')})`)
  await ctx.close()
}

// ---------------------------------------------------------------- B. GLIDE
// Clicks, lets React's own microtask flush run (it renders and commits right after the handler returns, before any frame), then reads
// what the layout effect started. Reading straight after click() would see the old DOM: the flush has not run while this function is
// still on the stack.
const clickAndRead = (page, selector) => page.evaluate(async (sel) => {
  const before = Object.fromEntries([...document.querySelectorAll('[data-slug]')].map((e) => [e.dataset.slug, [e.offsetLeft, e.offsetTop]]))
  document.querySelector(sel).click()
  for (let i = 0; i < 3; i++) await new Promise((r) => queueMicrotask(r))
  const out = []
  for (const e of document.querySelectorAll('[data-slug]')) {
    const now = [e.offsetLeft, e.offsetTop], was = before[e.dataset.slug]
    const an = e.getAnimations()
    const kf = an[0] ? an[0].effect.getKeyframes()[0] : null
    out.push({ slug: e.dataset.slug, was, now, n: an.length, from: kf ? kf.transform : null, dur: an[0] ? an[0].effect.getTiming().duration : null })
  }
  return out
}, selector)
const endAnimations = (page) => page.evaluate(() => [...document.querySelectorAll('[data-slug]')].reduce((n, e) => n + e.getAnimations().length, 0))
const parseT = (s) => { const m = /translate\(\s*(-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(s || ''); return m ? [parseFloat(m[1]), parseFloat(m[2])] : null }

for (const lang of ['en', 'ar']) {
  for (const w of [390, 1280]) {
    const tag = `${lang} ${w}`
    const { ctx, page } = await open(w, lang)
    is(await endAnimations(page) === 0, `${tag}: [B] nothing is animating on load`)
    const r = await clickAndRead(page, '[data-layout-switch]')
    const moved = r.filter((c) => Math.abs(c.was[0] - c.now[0]) >= 1 || Math.abs(c.was[1] - c.now[1]) >= 1)
    is(moved.length >= 3, `${tag}: [B] the switch moves cards (${moved.length})`)
    is(moved.every((c) => c.n >= 1), `${tag}: [B] every card that moved is gliding the moment the switch lands`)
    is(moved.every((c) => { const t = parseT(c.from); return t && Math.abs(t[0] - (c.was[0] - c.now[0])) <= 1 && Math.abs(t[1] - (c.was[1] - c.now[1])) <= 1 }), `${tag}: [B] each glide starts exactly at the card's old position`,
      moved.slice(0, 2).map((c) => `${c.slug}: ${c.from} vs ${c.was.join(',')}->${c.now.join(',')}`).join(' | '))
    is(moved.every((c) => c.dur >= 250 && c.dur <= 400), `${tag}: [B] the glide lasts 250-400 ms (${moved[0]?.dur})`)
    await page.waitForTimeout(700)
    is(await endAnimations(page) === 0, `${tag}: [B] every animation has ended`)
    is(await page.evaluate(() => [...document.querySelectorAll('[data-slug]')].every((e) => getComputedStyle(e).transform === 'none')), `${tag}: [B] no card is left displaced`)
    // a sort change reorders the same cards
    const before = await positions(page)
    await page.evaluate(() => { const s = document.querySelector('main select'); s.value = 'priceDesc'; s.dispatchEvent(new Event('change', { bubbles: true })) })
    const sortAnim = await page.evaluate(() => [...document.querySelectorAll('[data-slug]')].filter((e) => e.getAnimations().length).length)
    await page.waitForTimeout(700)
    const after = await positions(page)
    const reordered = Object.keys(after).filter((k) => before[k] && (before[k][0] !== after[k][0] || before[k][1] !== after[k][1])).length
    is(reordered >= 3 && sortAnim >= 3, `${tag}: [B] a new sort order makes the cards that move glide (${reordered} moved, ${sortAnim} animated)`)
    is(await endAnimations(page) === 0, `${tag}: [B] and the sort glide ends clean`)
    await ctx.close()
  }
}
{
  // a resize moves cards too and is NOT animated
  const { ctx, page } = await open(1280, 'en')
  await page.setViewportSize({ width: 700, height: 800 })
  await page.waitForTimeout(150)
  is(await endAnimations(page) === 0, 'resize: [B] a window resize animates nothing')
  await page.locator('[data-layout-switch]').click(); await page.waitForTimeout(700)
  is(await endAnimations(page) === 0, 'resize: [B] and the next switch has no stale reading to glide from')
  await ctx.close()
}
{
  const { ctx, page } = await open(390, 'en', { reduced: true })
  const r = await clickAndRead(page, '[data-layout-switch]')
  is(r.every((c) => c.n === 0), 'reduced motion: [B] no card glides')
  is(await cols(page) === 1, 'reduced motion: [B] the layout still switches')
  await ctx.close()
}

// ---------------------------------------------------------------- C. PAGE SWITCH
// Records every view-transition animation the page runs after `action`, and the state of the page the moment the first one exists
// (that is the moment the new page is on screen, captured).
async function watchTransition(page, action, ms = 1100) {
  await page.evaluate(() => {
    window.__vt = { seen: {}, at: null }
    const t0 = performance.now()
    const tick = () => {
      for (const a of document.getAnimations()) {
        const pe = a.effect && a.effect.pseudoElement
        if (!pe || !/::view-transition-(old|new)\(_t_/.test(pe)) continue
        const key = pe.includes('-old(') ? 'old' : 'new'
        if (!window.__vt.seen[key]) {
          const tm = a.effect.getTiming()
          window.__vt.seen[key] = { name: a.animationName, dur: tm.duration, delay: tm.delay }
          if (!window.__vt.at) {
            const h = document.querySelector('.app-header'), r = h.getBoundingClientRect()
            window.__vt.at = { scrollY: Math.round(window.scrollY), headerHidden: h.classList.contains('is-hidden'), headerTop: Math.round(r.top), headerTransform: getComputedStyle(h).transform, path: location.pathname }
          }
        }
      }
      if (performance.now() - t0 < 1000) requestAnimationFrame(tick)
    }
    tick()
  })
  await action()
  await page.waitForTimeout(ms)
  return page.evaluate(() => window.__vt)
}

for (const lang of ['en', 'ar']) {
  const tag = `${lang} 390`
  const { ctx, page, errs } = await open(390, lang)
  // nothing on the first paint
  const idle = await page.evaluate(() => document.getAnimations().filter((a) => a.effect && /::view-transition/.test(a.effect.pseudoElement || '')).length)
  is(idle === 0, `${tag}: [C] no view transition on the first paint (${idle})`)
  await page.evaluate(() => window.scrollTo({ top: 300, behavior: 'instant' }))
  await page.waitForTimeout(250)
  is(await page.evaluate(() => document.querySelector('.app-header').classList.contains('is-hidden')), `${tag}: [C] (the header is hidden after scrolling down: the case the switch has to repair)`)
  // forward: the shop -> a product
  const fwd = await watchTransition(page, () => page.evaluate(() => document.querySelector('main article a').click()))
  is(page.url().includes('/product/'), `${tag}: [C] the click opened the product page`)
  is(!!fwd.seen.old && fwd.seen.old.name === 'sporta-page-out' && fwd.seen.old.dur === 140, `${tag}: [C] the old page fades out in 140 ms`, JSON.stringify(fwd.seen.old))
  is(!!fwd.seen.new && fwd.seen.new.name === 'sporta-page-rise' && fwd.seen.new.dur === 280, `${tag}: [C] the new page rises and fades in over 280 ms`, JSON.stringify(fwd.seen.new))
  is(fwd.at && fwd.at.scrollY === 0, `${tag}: [C] the new page is captured at the top, not at the old scroll (${fwd.at && fwd.at.scrollY})`)
  is(fwd.at && !fwd.at.headerHidden && fwd.at.headerTop === 0 && fwd.at.headerTransform === 'none', `${tag}: [C] the header is showing when the new page is captured`, JSON.stringify(fwd.at))
  await page.waitForTimeout(500)
  is(await page.evaluate(() => { const h = document.querySelector('.app-header'); return getComputedStyle(h).transition.includes('transform') && h.style.transition === '' }), `${tag}: [C] the header's slide is back afterwards`)
  is(await page.evaluate(() => { const m = document.getElementById('main'); return m && m.getAttribute('tabindex') === '-1' }), `${tag}: [C] <main id="main" tabindex="-1"> is intact`)
  // a related product: the same route with another slug is a page change too
  // back: left to the browser (React runs no view transition for a popstate), so the page changes at once and nothing is captured
  const back = await watchTransition(page, () => page.goBack())
  is(page.url().includes('/shop'), `${tag}: [C] back returned to the shop`)
  is(!back.seen.old && !back.seen.new, `${tag}: [C] a browser back is not animated by the page (the browser animates a swipe-back itself)`, JSON.stringify(back.seen))
  is(errs.length === 0, `${tag}: [C] no page error`, errs[0] || '')
  await ctx.close()
}
{
  // a filter or a sort on the same page is not a page change: the page is not remounted and nothing is captured
  const { ctx, page } = await open(390, 'en')
  await page.evaluate(() => { document.querySelector('.page-root').__mark = 1 })
  const r = await watchTransition(page, () => page.evaluate(() => { history.pushState({}, '', '/shop?q=cag'); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })) }), 900)
  is(await page.evaluate(() => document.querySelector('.page-root').__mark === 1), 'same page: [C] a change of ?q= keeps the page mounted')
  is(!r.seen.old && !r.seen.new, 'same page: [C] and starts no view transition', JSON.stringify(r.seen))
  await ctx.close()
}
{
  const { ctx, page } = await open(390, 'en', { reduced: true })
  const r = await watchTransition(page, () => page.evaluate(() => document.querySelector('main article a').click()))
  is(page.url().includes('/product/'), 'reduced motion: [C] the page still changes')
  is(!r.seen.old && !r.seen.new, 'reduced motion: [C] and nothing is animated', JSON.stringify(r.seen))
  await ctx.close()
}
{
  const { ctx, page, errs } = await open(390, 'en', { noVT: true })
  await page.evaluate(() => document.querySelector('main article a').click())
  await page.waitForFunction(() => location.pathname.startsWith('/product/'), null, { timeout: 8000 }).catch(() => {})
  await page.waitForTimeout(300)
  is(page.url().includes('/product/') && await page.locator('h1').count() > 0, 'no View Transitions API: [C] the page still changes at once')
  is(errs.length === 0, 'no View Transitions API: [C] no page error', errs[0] || '')
  await ctx.close()
}
{
  // the product page's fixed buy bar is not displaced by the switch (the snapshot layers are not the live page)
  const { ctx, page } = await open(390, 'en')
  await page.evaluate(() => document.querySelector('main article a').click())
  await page.waitForFunction(() => location.pathname.startsWith('/product/'))
  await page.waitForTimeout(700)
  const bar = await page.evaluate(() => { const b = [...document.querySelectorAll('*')].find((e) => getComputedStyle(e).position === 'fixed' && /Buy now|اشترِ الآن/.test(e.textContent || '') && e.getBoundingClientRect().height < 200); if (!b) return null; const r = b.getBoundingClientRect(); return { bottom: Math.round(r.bottom), vh: innerHeight, pos: getComputedStyle(b).position } })
  is(bar && bar.pos === 'fixed' && bar.bottom <= bar.vh + 1 && bar.bottom >= bar.vh - 40, 'buy bar: [C] stays fixed to the screen after a page switch', JSON.stringify(bar))
  await ctx.close()
}

// ---------------------------------------------------------------- D. MUTATION
// Each mutant puts one rule back, over the real page; its checks are run quietly and must report at least one failure.
async function mutant(label, mk, run) {
  quiet = { n: 0 }
  try { const h = await mk(); await run(h); await h.ctx.close() } catch (e) { quiet.n++ }
  const n = quiet.n
  quiet = null
  is(n > 0, `MUTANT ${label}: ${n} checks fail with it in place`)
}
await mutant('the switch does not change the columns', () => open(390, 'en', { css: '[data-card-layout] { grid-template-columns: repeat(2, minmax(0, 1fr)) !important }' }), async ({ page }) => {
  await page.locator('[data-layout-switch]').click(); await page.waitForTimeout(450)
  is(await cols(page) === 1, 'mutant columns')
})
await mutant('cards jump instead of gliding', () => open(390, 'en', { init: () => { Element.prototype.animate = function () { return { cancel() {}, finish() {} } } } }), async ({ page }) => {
  const r = await clickAndRead(page, '[data-layout-switch]')
  is(r.filter((c) => c.was[1] !== c.now[1]).every((c) => c.n >= 1), 'mutant glide')
})
await mutant('the page change has no animation', () => open(390, 'en', { css: '::view-transition-new(.sporta-page-in), ::view-transition-old(.sporta-page-out) { animation: none !important }' }), async ({ page }) => {
  const r = await watchTransition(page, () => page.evaluate(() => document.querySelector('main article a').click()), 700)
  is(!!r.seen.new && r.seen.new.name === 'sporta-page-rise', 'mutant page animation')
})
await mutant('the scroll reset is smooth again', () => open(390, 'en', { init: () => { const o = window.scrollTo.bind(window); window.scrollTo = (a, b) => (typeof a === 'object' && a && a.behavior === 'instant') ? o({ top: a.top, left: a.left, behavior: 'smooth' }) : o(a, b) } }), async ({ page }) => {
  await page.evaluate(() => window.scrollTo({ top: 300, behavior: 'instant' }))
  await page.waitForTimeout(250)
  const r = await watchTransition(page, () => page.evaluate(() => document.querySelector('main article a').click()), 700)
  is(r.at && r.at.scrollY === 0, 'mutant scroll reset')
})
await mutant('the header is still hidden when the new page is captured', () => open(390, 'en', { css: '.app-header { transform: translateY(-100%) !important; transition: none !important }' }), async ({ page }) => {
  await page.evaluate(() => window.scrollTo({ top: 300, behavior: 'instant' }))
  await page.waitForTimeout(250)
  const r = await watchTransition(page, () => page.evaluate(() => document.querySelector('main article a').click()), 700)
  is(r.at && !r.at.headerHidden && r.at.headerTransform === 'none', 'mutant header')
})
await mutant('the layout choice is not stored', () => open(390, 'en', { init: () => { Storage.prototype.setItem = function () {} } }), async ({ page }) => {
  await page.locator('[data-layout-switch]').click(); await page.waitForTimeout(300)
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForFunction(() => document.querySelectorAll('main article h3').length >= 4)
  is(await cols(page) === 1, 'mutant storage')
})

await browser.close()
clearTimeout(watchdog)
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
