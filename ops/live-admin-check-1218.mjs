// READ-ONLY admin check for the 2026-12-18 admin release: the admin stylesheet the shop serves is this build's, and the
// /backends sign-in screen draws its focus ring in the admin indigo (src/admin/AdminApp.jsx class admin-signin,
// src/styles/admin-mobile.css). Run ON the VPS in the Playwright image (npm i playwright@1.49.0 in a fresh folder, then this
// file with CHECK_BASE and EXPECT_CSS_SHA set). GET only: every other method is aborted; nothing signs in, no field is typed
// into, and no request changes anything.
//
//   1  /sporta-admin-knet.css answers 200 and its sha256 is EXPECT_CSS_SHA;
//   2  /backends in Arabic and English, at 390 and 1280 px: 200, no page error, no sideways scroll, the sign-in screen shown;
//   3  the email field, focused, has a 2 px solid focus ring in the admin indigo (rgb(79, 70, 229)).
//
// Prints ok / FAIL lines and ends with ADMIN_CHECK_DONE bad=<n>.
import { chromium } from 'playwright'
import { createHash } from 'node:crypto'

const B = process.env.CHECK_BASE || 'https://www.sporta.com.kw'
const EXPECT_CSS_SHA = process.env.EXPECT_CSS_SHA || ''
const INDIGO = 'rgb(79, 70, 229)'
let bad = 0
const ok = (name, cond, extra = '') => {
  if (cond) console.log('ok   ' + name + (extra ? ' ' + extra : ''))
  else { bad++; console.log('FAIL ' + name + (extra ? ' ' + extra : '')) }
}

// 1. the stylesheet the shop serves is this build's
{
  const r = await fetch(B + '/sporta-admin-knet.css', { cache: 'no-store' })
  const sha = createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex')
  ok('served admin stylesheet answers 200', r.status === 200, String(r.status))
  if (EXPECT_CSS_SHA) ok('served admin stylesheet is this build', sha === EXPECT_CSS_SHA, sha.slice(0, 16))
}

const browser = await chromium.launch()

for (const vw of [390, 1280]) {
  for (const lang of ['ar', 'en']) {
    const tag = `${lang}, ${vw}px`
    const ctx = await browser.newContext({ viewport: { width: vw, height: vw === 390 ? 844 : 800 }, deviceScaleFactor: 1, locale: lang === 'en' ? 'en-US' : 'ar-KW' })
    const page = await ctx.newPage()
    const errs = []
    page.on('pageerror', (e) => errs.push(e.message.slice(0, 120)))
    await page.route('**/*', (route) => (route.request().method() === 'GET' ? route.continue() : route.abort()))
    let status = 0
    try {
      const resp = await page.goto(B + '/backends' + (lang === 'en' ? '?lang=en' : ''), { waitUntil: 'networkidle', timeout: 60000 })
      status = resp ? resp.status() : 0
      await page.waitForTimeout(800)
    } catch (e) {
      errs.push('navigation: ' + String(e.message).slice(0, 120))
    }
    const measure = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      iw: window.innerWidth,
      title: document.title,
      signin: !!document.querySelector('.admin-signin #admin-email'),
    })).catch(() => ({ sw: 0, iw: 0, title: '', signin: false }))
    ok(`backends (${tag}): 200, no page error, no sideways scroll`,
      status === 200 && errs.length === 0 && measure.sw <= measure.iw + 1, errs.join(' | ').slice(0, 160))
    ok(`backends (${tag}): the sign-in screen is shown`, measure.signin, measure.title)
    // Programmatic focus on the email field, then read the ring the browser draws for it.
    await page.focus('#admin-email').catch(() => {})
    const ring = await page.evaluate(() => {
      const el = document.activeElement
      const cs = getComputedStyle(el)
      return { id: el.id, focusVisible: el.matches(':focus-visible'), style: cs.outlineStyle, width: cs.outlineWidth, color: cs.outlineColor }
    })
    ok(`backends (${tag}): focus ring on the email field is the admin indigo`,
      ring.id === 'admin-email' && ring.focusVisible && ring.style === 'solid' && ring.width === '2px' && ring.color === INDIGO,
      JSON.stringify(ring))
    await ctx.close()
  }
}

await browser.close()
console.log('ADMIN_CHECK_DONE bad=' + bad)
process.exitCode = bad ? 1 : 0
