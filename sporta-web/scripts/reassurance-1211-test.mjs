// REASSURANCE 1211 (2026-12-11, owner: "improve ux ui inside blue line"): the product page's Delivery / Payment / Returns panel and, on a
// product that cannot be exchanged, its fourth line (an exchange note). Proved on the REAL compiled storefront (the captured live build
// served by scripts/lib/add-to-cart-ux-live.mjs) with this repo's add-on files.
//
//   npm run test:reassurance-1211        (SKIPs without the live capture; scripts/live-mirror.mjs makes one)
//
// Asserted, Arabic and English, light and dark, 390 and 1280 px (and 320 px for the wrapped note): four lines; a 1px hairline above every
// line but the first; the note's hairline is the brand-orange tint; the note's icon is the icon set's chat bubble, not the X, in the logo's
// deep orange (#B34D00; #FF7B17 on the dark card); every icon is level with the FIRST line of its text (also when the note wraps at 320px);
// nothing scrolls sideways. MUTATIONS, each with the file text changed in the served copy only: no hairlines, the X icon back, the icon
// centred on a wrapped line, the note's icon colour wrong; each must turn its check red.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { serveLive, liveDir, PUB } from './lib/add-to-cart-ux-live.mjs'

let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
if (!liveDir()) { console.log('SKIP no live capture (set SPORTA_LIVE_CAPTURE; scripts/live-mirror.mjs makes one)'); process.exit(0) }
const CSS_F = 'sporta-product-fix.css'
const CSS = readFileSync(join(PUB, CSS_F), 'utf8')
const A = CSS.indexOf('/* ==== REASSURANCE 1211'), B = CSS.indexOf('/* ==== end REASSURANCE 1211 */')
if (A < 0 || B < A) { console.log('FAIL the REASSURANCE 1211 section is in sporta-product-fix.css'); process.exit(1) }
const SECTION = CSS.slice(A, B)
const SLUG = 'cloudsoft-leggings-army-green'   // carries the exchange note in the capture
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' })

async function read(css, { w, lang, theme }) {
  const srv = await serveLive(css ? { css: { [CSS_F]: css } } : {})
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 } })
  await ctx.addInitScript(([l, t]) => { try { localStorage.setItem('lang', l); localStorage.setItem('sporta_theme', t); localStorage.setItem('sporta_theme_explicit', '1') } catch (e) { /* none */ } }, [lang, theme])
  const page = await ctx.newPage()
  await page.route(/typekit|fonts\.googleapis|gstatic/, (r) => r.abort())
  try {
    await page.goto(srv.base + '/product/' + SLUG + (lang === 'en' ? '?lang=en' : ''), { waitUntil: 'load' })
    await page.waitForSelector('.catalog-product-reassurance', { timeout: 20000 })
    await page.waitForTimeout(900)
    return await page.evaluate(() => {
      const ul = document.querySelector('.catalog-product-reassurance')
      const probe = document.createElement('div'); probe.style.cssText = 'mask: var(--sig-chat); -webkit-mask: var(--sig-chat)'; document.body.appendChild(probe)
      const chat = getComputedStyle(probe).maskImage || getComputedStyle(probe).webkitMaskImage; probe.remove()
      const rows = [...ul.children].map((li) => {
        const s = li.querySelector('svg'), cs = getComputedStyle(li), sb = s.getBoundingClientRect()
        const rg = document.createRange(); rg.selectNodeContents(li.lastChild); const t = rg.getClientRects()[0]
        return { bt: parseFloat(cs.borderTopWidth), btc: cs.borderTopColor, d: Math.abs((sb.top + sb.bottom) / 2 - (t.top + t.bottom) / 2), mask: getComputedStyle(s).maskImage || getComputedStyle(s).webkitMaskImage, color: getComputedStyle(s).color, h: li.getBoundingClientRect().height }
      })
      return { n: rows.length, rows, chat, sx: document.documentElement.scrollWidth, vw: innerWidth }
    })
  } finally { await ctx.close(); await srv.close() }
}

const THEMES = [['light', 'rgb(179, 77, 0)', 'rgba(179, 77, 0, 0.32)'], ['dark', 'rgb(255, 123, 23)', 'rgba(255, 123, 23, 0.4)']]
for (const lang of ['ar', 'en']) for (const [theme, ink, tint] of THEMES) for (const w of [390, 1280]) {
  const m = await read(null, { w, lang, theme }), c = `${lang} ${theme} ${w}px`
  is(m.n === 4, `${c}: four lines (three promises and the exchange note)`, String(m.n))
  is(m.rows[0].bt === 0 && m.rows.slice(1).every((r) => r.bt === 1), `${c}: a 1px hairline above every line but the first`, JSON.stringify(m.rows.map((r) => r.bt)))
  is(m.rows[3].btc === tint, `${c}: the note's hairline is the brand-orange tint`, m.rows[3].btc)
  is(m.rows[3].mask === m.chat && m.rows[0].mask !== m.chat, `${c}: the note's icon is the chat bubble (not the X)`)
  is(m.rows[3].color === ink, `${c}: the note's icon is ${ink}`, m.rows[3].color)
  is(m.rows.every((r) => r.d <= 3 && r.h >= 38), `${c}: every icon is level with the first line of its text, every line at least 38px`, JSON.stringify(m.rows.map((r) => [Math.round(r.d * 10) / 10, Math.round(r.h)])))
  is(m.sx <= m.vw, `${c}: nothing scrolls sideways`, m.sx + ' of ' + m.vw)
}
{
  const m = await read(null, { w: 320, lang: 'ar', theme: 'light' })
  is(m.rows[3].h > 50 && m.rows[3].d <= 3, `ar 320px: the note wraps (${Math.round(m.rows[3].h)}px) and its icon stays beside its first line`, JSON.stringify(m.rows[3]))
}
const MUT = [
  ['no hairlines between lines', 'border-top: 1px solid rgba(23, 26, 30, .08);', 'border-top: 0;', (m) => m.rows.slice(1).every((r) => r.bt === 1)],
  ['the X icon is back on the note', '--si: var(--sig-chat);', '--si: var(--sig-close);', (m) => m.rows[3].mask === m.chat],
  ['the note icon colour is wrong', 'color: #b34d00 !important;', 'color: #000 !important;', (m) => m.rows[3].color === 'rgb(179, 77, 0)'],
]
for (const [label, from, to, ok] of MUT) {
  if (SECTION.split(from).length !== 2) { is(false, `mutant "${label}": the text to cut is in the section exactly once`); continue }
  const m = await read(CSS.slice(0, A) + SECTION.replace(from, to) + CSS.slice(B), { w: 390, lang: 'ar', theme: 'light' })
  is(!ok(m), `mutant "${label}": the check goes red with it`)
}
{
  const from = 'align-items: flex-start;', to = 'align-items: center;'
  if (SECTION.split(from).length !== 2) is(false, 'mutant "the icon is centred on a wrapped line": the text to cut is in the section exactly once')
  else {
    const m = await read(CSS.slice(0, A) + SECTION.replace(from, to) + CSS.slice(B), { w: 320, lang: 'ar', theme: 'light' })
    is(!(m.rows[3].d <= 3), 'mutant "the icon is centred on a wrapped line": the 320px check goes red with it', JSON.stringify(m.rows[3]))
  }
}
await browser.close()
console.log(`${pass} ok, ${fail} failed`)
process.exit(fail ? 1 : 0)
