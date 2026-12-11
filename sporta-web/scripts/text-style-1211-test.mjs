// TEXT STYLE 1211 (2026-12-11, owner: "improve product page text style css"): the product page's reading rhythm and wrapping. Proved on the
// REAL compiled storefront (the captured live build served by scripts/lib/add-to-cart-ux-live.mjs) with this repo's add-on files.
//
//   npm run test:text-style-1211        (SKIPs without the live capture; scripts/live-mirror.mjs makes one)
//
// Asserted, Arabic and English at 390 and 1280 px: the description's line-height (1.6, Arabic 1.7), the size hints' and feature lines'
// (1.5, Arabic 1.75), the brand tag's (1.4); the description is "pretty" (text-wrap); an English title on a phone is
// 22px and a three-word name takes two lines, an Arabic title keeps 24px; nothing scrolls sideways. MUTATIONS, each with the file text
// changed in the served copy only: the description's line-height, the Arabic hint line-height, the description's wrapping and the English phone
// size; each must turn its check red.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { serveLive, liveDir, PUB } from './lib/add-to-cart-ux-live.mjs'

let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
if (!liveDir()) { console.log('SKIP no live capture (set SPORTA_LIVE_CAPTURE; scripts/live-mirror.mjs makes one)'); process.exit(0) }
const CSS_F = 'sporta-product-fix.css'
const CSS = readFileSync(join(PUB, CSS_F), 'utf8')
const A = CSS.indexOf('/* ==== TEXT STYLE 1211'), B = CSS.indexOf('/* ==== end TEXT STYLE 1211 */')
if (A < 0 || B < A) { console.log('FAIL the TEXT STYLE 1211 section is in sporta-product-fix.css'); process.exit(1) }
const SECTION = CSS.slice(A, B)
const SLUG = 'cloudsoft-leggings-army-green'   // a three-word name, hints, features and a brand tag in the capture
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' })

async function read(css, { w, lang }) {
  const srv = await serveLive(css ? { css: { [CSS_F]: css } } : {})
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 } })
  await ctx.addInitScript((l) => { try { localStorage.setItem('lang', l); localStorage.setItem('sporta_theme', 'light'); localStorage.setItem('sporta_theme_explicit', '1') } catch (e) { /* none */ } }, lang)
  const page = await ctx.newPage()
  await page.route(/typekit|fonts\.googleapis|gstatic/, (r) => r.abort())
  try {
    await page.goto(srv.base + '/product/' + SLUG + (lang === 'en' ? '?lang=en' : ''), { waitUntil: 'load' })
    await page.waitForSelector('.catalog-product-title', { timeout: 20000 })
    await page.waitForTimeout(900)
    return await page.evaluate(() => {
      const q = (sel) => document.querySelector(sel)
      const lh = (e) => { if (!e) return null; const cs = getComputedStyle(e); return Math.round(parseFloat(cs.lineHeight) / parseFloat(cs.fontSize) * 100) / 100 }
      const feature = q('.catalog-product-page .text-slate-700.items-start > span')
      const title = q('.catalog-product-title'), rg = document.createRange(); rg.selectNodeContents(title)
      const lines = new Set([...rg.getClientRects()].map((r) => Math.round(r.top / 4))).size
      return {
        desc: lh(q('.catalog-product-description')), hint: lh(q('.catalog-product-options p.mt-2\\.5')), feature: lh(feature), eyebrow: lh(q('.campaign-brand-plate__detail .eyebrow')),
        wrapTitle: getComputedStyle(title).textWrap, wrapDesc: getComputedStyle(q('.catalog-product-description')).textWrap,
        titleSize: parseFloat(getComputedStyle(title).fontSize), lines, sx: document.documentElement.scrollWidth, vw: innerWidth,
      }
    })
  } finally { await ctx.close(); await srv.close() }
}

for (const lang of ['ar', 'en']) for (const w of [390, 1280]) {
  const m = await read(null, { w, lang }), c = `${lang} ${w}px`, ar = lang === 'ar'
  is(m.desc === (ar ? 1.7 : 1.6), `${c}: the description's line-height is ${ar ? 1.7 : 1.6}`, String(m.desc))
  is(m.hint === (ar ? 1.75 : 1.5) && m.feature === (ar ? 1.75 : 1.5), `${c}: the size hint and the feature lines are ${ar ? 1.75 : 1.5}`, JSON.stringify([m.hint, m.feature]))
  is(m.eyebrow === 1.4, `${c}: the brand tag's line-height is 1.4`, String(m.eyebrow))
  is(m.wrapDesc === 'pretty', `${c}: the description wraps "pretty"`, String(m.wrapDesc))
  is(m.sx <= m.vw, `${c}: nothing scrolls sideways`, m.sx + ' of ' + m.vw)
}
{
  const en = await read(null, { w: 390, lang: 'en' }), ar = await read(null, { w: 390, lang: 'ar' }), big = await read(null, { w: 1280, lang: 'en' })
  is(en.titleSize === 22 && en.lines <= 2, `en 390px: the title is 22px and takes ${en.lines} lines (a three-word name)`, JSON.stringify([en.titleSize, en.lines]))
  is(ar.titleSize === 24, 'ar 390px: the title keeps 24px', String(ar.titleSize))
  is(big.titleSize > 24, `en 1280px: the title is not shrunk (${big.titleSize}px)`)
}
const MUT = [
  ['the description line-height', 'line-height: 1.6;\n  text-wrap: pretty;', 'line-height: 1.55;\n  text-wrap: pretty;', { w: 390, lang: 'en' }, (m) => m.desc === 1.6],
  ['the Arabic hint line-height', 'line-height: 1.75;\n}\n:root .storefront-root .catalog-product-page .campaign-brand-plate__detail', 'line-height: 1.33;\n}\n:root .storefront-root .catalog-product-page .campaign-brand-plate__detail', { w: 390, lang: 'ar' }, (m) => m.hint === 1.75],
  ['the description wrapping', 'text-wrap: pretty;\n}\n:root:lang(ar) .storefront-root .catalog-product-page .catalog-product-description', 'text-wrap: wrap;\n}\n:root:lang(ar) .storefront-root .catalog-product-page .catalog-product-description', { w: 390, lang: 'en' }, (m) => m.wrapDesc === 'pretty'],
  ['the English phone title size', 'font-size: 1.375rem;', 'font-size: 1.5rem;', { w: 390, lang: 'en' }, (m) => m.titleSize === 22 && m.lines <= 2],
]
for (const [label, from, to, opt, ok] of MUT) {
  if (SECTION.split(from).length !== 2) { is(false, `mutant "${label}": the text to cut is in the section exactly once`); continue }
  const m = await read(CSS.slice(0, A) + SECTION.replace(from, to) + CSS.slice(B), opt)
  is(!ok(m), `mutant "${label}": the check goes red with it`, JSON.stringify(m))
}
await browser.close()
console.log(`${pass} ok, ${fail} failed`)
process.exit(fail ? 1 : 0)
