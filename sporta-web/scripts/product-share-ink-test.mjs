// SHARE 1202 (2026-12-02, owner: "check product page alligment"): the product page's black Share / Copy link button must show its words.
// Proved on the REAL compiled storefront (the live mirror served by scripts/lib/add-to-cart-ux-live.mjs) with this repo's add-on files.
//
//   npm run test:product-share-ink        (SKIPs without the live mirror; scripts/live-mirror.mjs makes one)
//
// Asserted, Arabic and English, 390 and 1280 px: the button is drawn (black), its label is the button's own light colour (its icon the logo
// orange since PRODUCT ACTIONS 1213, the WhatsApp icon the dark orange), the
// label reads at 4.5:1 or more on the fill, the WhatsApp button beside it is unchanged (dark ink on white). MUTATION: without the SHARE 1202
// rule the label is dark on black again (the live defect), and the check goes red.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { serveLive, liveDir, PUB } from './lib/add-to-cart-ux-live.mjs'

let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
if (!liveDir()) { console.log('SKIP no live capture (set SPORTA_LIVE_CAPTURE; scripts/live-mirror.mjs makes one)'); process.exit(0) }
const CSS = readFileSync(join(PUB, 'sporta-product-fix.css'), 'utf8')
const RULE = ':root .sporta-pact__btn[data-sporta-pact="share"] :is(.sporta-pact__label, .sporta-pact__icon) { color: inherit !important; }'
if (CSS.split(RULE).length !== 2) { console.log('FAIL the SHARE 1202 rule is in sporta-product-fix.css exactly once'); process.exit(1) }
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' })
const SLUG = JSON.parse(readFileSync(join(liveDir(), 'api', 'products.json'), 'utf8')).find((p) => p && p.slug).slug

async function measure(css, w, lang) {
  const srv = await serveLive(css ? { css: { 'sporta-product-fix.css': css } } : {})
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage(), errs = []
  page.on('pageerror', (e) => errs.push(e.message.slice(0, 120)))
  await page.route(/typekit|fonts\.googleapis|gstatic/, (r) => r.abort())
  await page.goto(srv.base + '/product/' + SLUG + (lang === 'en' ? '?lang=en' : ''))
  await page.waitForSelector('.sporta-pact__btn', { timeout: 15000 })
  await page.waitForTimeout(400)
  const r = await page.evaluate(() => {
    const rgb = (c) => { const cv = document.createElement('canvas'); cv.width = cv.height = 1; const x = cv.getContext('2d'); x.fillStyle = '#000'; x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data] }
    const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
    const ratio = (a, b) => { const x = lum(rgb(a)), y = lum(rgb(b)); return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100 }
    const btns = [...document.querySelectorAll('.sporta-pact__btn')]
    const sh = btns.find((b) => b.getAttribute('data-sporta-pact') === 'share'), wa = btns.find((b) => b !== sh)
    const one = (b) => { if (!b) return null; const c = getComputedStyle(b), lb = b.querySelector('.sporta-pact__label'), ic = b.querySelector('.sporta-pact__icon')
      return { shown: b.getClientRects().length > 0, bg: c.backgroundColor, color: c.color, label: getComputedStyle(lb).color, icon: getComputedStyle(ic).backgroundColor, text: lb.textContent.trim(), contrast: ratio(getComputedStyle(lb).color, c.backgroundColor === 'rgba(0, 0, 0, 0)' ? '#fff' : c.backgroundColor) } }
    return { share: one(sh), wa: one(wa) }
  })
  await ctx.close(); await srv.close()
  return { ...r, errs }
}

for (const [w, lang] of [[390, 'ar'], [390, 'en'], [1280, 'ar'], [1280, 'en']]) {
  const r = await measure(null, w, lang), tag = `${w} ${lang}`
  is(r.share && r.share.shown && r.share.bg === 'rgb(0, 0, 0)', `${tag}: the Share / Copy link button is drawn, black`, JSON.stringify(r.share && r.share.bg))
  is(r.share && r.share.label === r.share.color && r.share.color === 'rgb(255, 255, 255)', `${tag}: its label takes the button's white`, JSON.stringify(r.share))
  // PRODUCT ACTIONS 1213 [pa-3]: the icon is the logo orange on the black button (the Buy now pill's pair), no longer the label's white
  is(r.share && r.share.icon === 'rgb(255, 123, 23)', `${tag}: its icon is the logo orange (PRODUCT ACTIONS 1213)`, JSON.stringify(r.share && r.share.icon))
  is(r.wa && r.wa.icon === 'rgb(179, 77, 0)', `${tag}: the WhatsApp icon is the brand's dark orange (PRODUCT ACTIONS 1213)`, JSON.stringify(r.wa && r.wa.icon))
  is(r.share && r.share.contrast >= 4.5, `${tag}: its words "${r.share && r.share.text}" read at ${r.share && r.share.contrast}:1 (4.5 needed)`)
  is(r.wa && r.wa.label === 'rgb(23, 26, 30)' && r.wa.contrast >= 4.5, `${tag}: the WhatsApp button beside it keeps its dark ink`, JSON.stringify(r.wa))
  is(r.errs.length === 0, `${tag}: no page errors`, r.errs.join(' | '))
}
{
  const r = await measure(CSS.replace(RULE, ''), 390, 'en')
  is(r.share && r.share.contrast < 1.5, `MUTANT without the SHARE 1202 rule the words are dark on black again (${r.share && r.share.contrast}:1): the check goes red`)
}

await browser.close()
console.log(`\n${pass} ok, ${fail} failed`)
process.exit(fail ? 1 : 0)
