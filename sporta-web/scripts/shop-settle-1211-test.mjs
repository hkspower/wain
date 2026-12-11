// SHOP SETTLE 1211 (sporta-features.js block + sporta-grid.css section; owner, 2026-12-11: "update images live correct" -> the /shop layout shift).
//
//   npm run test:shop-settle-1211      (rig-free; needs the capture of the live storefront, SPORTA_LIVE_CAPTURE=<dir>; without it: SKIP, exit 0)
//
// The live /shop scored a layout shift of 0.54 (390 px) / 0.41 (1280 px): the compiled app draws its first twelve cards, then draws them
// again in another order about 150 ms later on a fast machine (670 ms at 4x slower CPU, 820 ms at 6x), so every card swaps places. On the
// real compiled storefront, ar + en, 390 and 1280 px, at CPU 1x / 4x / 6x:
//   [ss-1] the page's layout shift is under 0.1 (it was 0.41-0.54)
//   [ss-2] the grid is never left hidden: no .sporta-settling on it 3.5 s (7 s at 6x) after load, and it is visible
//   [ss-3] the grid is held for no longer than 1.9 s
//   [ss-4] a sort chosen by the visitor after the page has settled is not held (the grid stays visible)
//   [ss-5] home, a product page and the cart are untouched: nothing there is ever held
//   [ss-6] the largest paint of /shop stays under 2.5 s at CPU 1x and 4x (the grid is held for the re-sort, not longer)
// MUTATION: the script block cut, or the CSS rule cut: [ss-1] fails.
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { PUB, serveLive, liveDir } from './lib/add-to-cart-ux-live.mjs'

if (!liveDir()) { console.log('SKIP: no capture of the live storefront on this machine (set SPORTA_LIVE_CAPTURE=<dir>); nothing was measured'); process.exit(0) }
const CHROME = process.env.CHROMIUM_PATH || (existsSync('/opt/pw-browsers/chromium-1243/chrome-linux64/chrome') ? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' : '/opt/pw-browsers/chromium')
const JS_F = 'sporta-features.js', CSS_F = 'sporta-grid.css'
const JS = readFileSync(join(PUB, JS_F), 'utf8'), CSS = readFileSync(join(PUB, CSS_F), 'utf8')
const J0 = JS.indexOf('/* ===== SHOP SETTLE 1211 ('), J1 = JS.indexOf('/* ===== SHOP SETTLE 1211 - end')
const C0 = CSS.indexOf('/* ==== SHOP SETTLE 1211'), C1 = CSS.indexOf('/* ==== end SHOP SETTLE 1211 */')
if (J0 < 0 || J1 < 0 || C0 < 0 || C1 < 0) { console.log('FAIL the SHOP SETTLE 1211 block or section is missing'); process.exit(1) }
let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 70 - t.length))}`)
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })

const INIT = (l) => {
  try { localStorage.setItem('lang', l) } catch (e) { /* no storage */ }
  window.__cls = 0; window.__lcp = 0; window.__held = 0; window.__heldAt = 0
  new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__cls += e.value }).observe({ type: 'layout-shift', buffered: true })
  new PerformanceObserver((l2) => { const e = l2.getEntries().pop(); if (e) window.__lcp = e.startTime }).observe({ type: 'largest-contentful-paint', buffered: true })
  // how long a grid carries the hold class (a frame-level watcher, independent of the block under test)
  const tick = () => { const g = document.querySelector('.catalog-page .product-grid'); if (g && g.classList.contains('sporta-settling')) { if (!window.__heldAt) window.__heldAt = performance.now(); window.__held = performance.now() - window.__heldAt } requestAnimationFrame(tick) }
  requestAnimationFrame(tick)
}
const visit = async (srv, path, { w, lang, rate = 1, wait = 3500 }) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, serviceWorkers: 'block' })
  await ctx.addInitScript(INIT, lang)
  const p = await ctx.newPage()
  if (rate !== 1) { const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate }) }
  await p.goto(srv.base + path, { waitUntil: 'load' }); await p.waitForTimeout(wait * (rate > 2 ? 2 : 1))
  const m = await p.evaluate(() => { const g = document.querySelector('.catalog-page .product-grid'); return { cls: window.__cls, lcp: window.__lcp, held: window.__held, left: document.querySelectorAll('.sporta-settling').length, visible: g ? getComputedStyle(g).visibility : null } })
  return { ctx, p, m }
}

head('the real files')
{
  const srv = await serveLive()
  try {
    for (const rate of [1, 4, 6]) for (const w of [390, 1280]) for (const lang of ['ar', 'en']) {
      if (rate === 6 && lang === 'en') continue
      const { ctx, m } = await visit(srv, '/shop', { w, lang, rate }); const t = `${lang} ${w}px cpu x${rate}`
      is(m.cls < 0.1, `${t}: the layout shift is under 0.1`, m.cls.toFixed(4))
      is(m.left === 0 && m.visible === 'visible', `${t}: the grid is not left hidden`, JSON.stringify(m))
      is(m.held <= 1900, `${t}: the grid was held for at most 1.9 s`, Math.round(m.held) + ' ms')
      if (rate <= 4) is(m.lcp > 0 && m.lcp < 2500, `${t}: the largest paint is under 2.5 s`, Math.round(m.lcp) + ' ms')
      await ctx.close()
    }
    // a visitor's own sort is never held
    const { ctx, p } = await visit(srv, '/shop', { w: 390, lang: 'ar' })
    await p.selectOption('select.catalog-sort-select', { index: 1 }).catch(() => {})
    await p.waitForTimeout(40)
    const held = await p.evaluate(() => document.querySelectorAll('.sporta-settling').length)
    is(held === 0, 'a sort chosen by the visitor after the page settled is not held', String(held))
    await ctx.close()
    for (const path of ['/', '/product/cagliari-calcio-sweatshirt-navy', '/cart']) {
      const r = await visit(srv, path, { w: 390, lang: 'ar', wait: 2500 })
      is(r.m.held === 0 && r.m.left === 0, `${path}: nothing is ever held`, JSON.stringify(r.m))
      await r.ctx.close()
    }
  } finally { await srv.close() }
}

head('mutations: with a piece cut, the layout shift comes back')
for (const [name, css, js] of [
  ['the script block', CSS, JS.slice(0, J0) + JS.slice(J1)],
  ['the CSS rule', CSS.slice(0, C0) + CSS.slice(C1), JS],
]) {
  const srv = await serveLive({ css: { [CSS_F]: css }, js: { [JS_F]: js } })
  try { const { ctx, m } = await visit(srv, '/shop', { w: 390, lang: 'ar' }); is(m.cls > 0.25, `MUTANT ${name} cut: the layout shift is back (so the check can fail)`, m.cls.toFixed(4)); await ctx.close() } finally { await srv.close() }
}
await browser.close()
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
