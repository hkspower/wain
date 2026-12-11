// PRODUCT ACTIONS 1213, placement (2026-12-11): the row is put back in the same task as the change that took it out.
//
// Why: the row was placed one animation frame after React's commit brought the summary in. The browser had already laid the page out
// with the summary and no row, so the row's arrival moved the related products down by its own height. Measured live on 2026-12-11
// (cap, 768 px, English, scripts/live-pact-trace.mjs): the related grid moved 736 -> 797 px in the frame after the row was added
// (CLS 0.0154). The body watcher now runs sync() at once, as a microtask of the DOM change, so the row lands before the next layout.
//
// Proved on the REAL compiled storefront (the captured live build, served with this repo's add-ons by scripts/lib/add-to-cart-ux-live.mjs):
// the row is taken out of the document, the way a re-render takes it out, and one microtask turn later (no frame, no layout) it is the same
// node again, right after the reassurance panel. MUTATIONS, each with the file text changed in the served copy only: a body watcher that
// waits for a frame, and no body watcher at all; each must make the check fail.
//
//   npm run test:product-actions-place        (SKIPs without the live capture; scripts/live-mirror.mjs makes one)
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { serveLive, liveDir, PUB } from './lib/add-to-cart-ux-live.mjs'

let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
if (!liveDir()) { console.log('SKIP no live capture (set SPORTA_LIVE_CAPTURE; scripts/live-mirror.mjs makes one)'); process.exit(0) }

const FEAT_F = 'sporta-features.js'
const FEAT = readFileSync(join(PUB, FEAT_F), 'utf8')
const WATCH = 'try { new MutationObserver(place).observe(document.body'
if (FEAT.split(WATCH).length !== 2) { console.log('FAIL the body watcher runs place() (sync at once) exactly once in sporta-features.js'); process.exit(1) }
const SLUG = JSON.parse(readFileSync(join(liveDir(), 'api', 'products.json'), 'utf8')).find((p) => p && p.slug).slug
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' })

// Takes the row out of the summary and reads what is there one microtask turn later. No frame runs in between, so no layout does either.
async function putBack(js) {
  const srv = await serveLive(js ? { js: { [FEAT_F]: js } } : {})
  const ctx = await browser.newContext({ viewport: { width: 768, height: 1000 }, reducedMotion: 'reduce' })
  await ctx.addInitScript(() => {
    try { localStorage.setItem('lang', 'en'); localStorage.setItem('sporta_theme', 'light'); localStorage.setItem('sporta_theme_explicit', '1') } catch (e) { /* storage refused: the page's default look */ }
  })
  const page = await ctx.newPage()
  await page.route(/typekit|fonts\.googleapis|gstatic/, (r) => r.abort())
  try {
    await page.goto(srv.base + '/product/' + SLUG + '?lang=en', { waitUntil: 'load' })
    await page.waitForSelector('.sporta-pact', { timeout: 20000 })
    await page.waitForTimeout(1500)
    return await page.evaluate(async () => {
      const box = document.querySelector('.sporta-pact')
      if (!box) return { had: false, sameNode: false, afterList: false }
      const list = box.previousElementSibling
      box.remove()
      await null
      const back = document.querySelector('.sporta-pact')
      return { had: true, sameNode: back === box, afterList: !!back && back.previousElementSibling === list }
    })
  } finally {
    await ctx.close()
    await srv.close()
  }
}

const real = await putBack(null)
is(real.had, 'the row is on the product page before it is taken out')
is(real.sameNode && real.afterList, 'taken out and put back in the same task: the same node, right after the reassurance panel, before any frame', JSON.stringify(real))

for (const [label, from, to] of [
  ['the body watcher waits for a frame', WATCH, 'try { new MutationObserver(soon).observe(document.body'],
  ['there is no body watcher', WATCH, 'try { new MutationObserver(function () {}).observe(document.body'],
]) {
  const m = await putBack(FEAT.replace(from, to))
  is(!(m.had && m.sameNode && m.afterList), `mutant "${label}": the check goes red with it`, JSON.stringify(m))
}

await browser.close()
console.log(`${pass} ok, ${fail} failed`)
process.exit(fail ? 1 : 0)
