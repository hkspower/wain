// REGISTER LAYOUT 1213 (2026-12-09, owner: "improve register layout"): the section of public/sporta-shadows.css that lays out the
// registration card on /account (and its sign-in and reset twins, which share the card). Proved on the REAL compiled storefront
// (the live mirror served by scripts/lib/add-to-cart-ux-live.mjs) with this repo's add-on files; nothing is submitted and no account is
// made (every /api/customer call is answered with null).
//
//   npm run test:register-layout-1213      (SKIPs without the live mirror; scripts/live-mirror.mjs makes one)
//
// Asserted, Arabic and English, 390 and 1280 px:
//   [rl-1] the eyebrow, the title and the lead sentence are on ONE axis: all three centred, their centres on the card's centre;
//   [rl-2] "Continue as a guest" is an outlined 48px button (flex, a 1px edge, no underline); "Forgot password?" stays a link;
//   [rl-3] from 1024px the card is 36rem, the section pads 2.5rem, Full name and Email share a row, the password / terms / button
//          keep the full width, and Create account sits inside the first screen of an 800px-tall window; below 1024px everything
//          stays one column in the card's old 29rem cap;
//   guards: with the sign-up birthday picker present the form stays one column; sign-in takes the same card width as register (the
//          card does not jump when the mode switches); the dashboard card is not given the 36rem cap; no sideways scroll, no page error.
// MUTATION: each rule cut from the section on its own must turn its own checks red (the check is not decoration).
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { serveLive, liveDir, PUB } from './lib/add-to-cart-ux-live.mjs'

let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
if (!liveDir()) { console.log('SKIP no live capture (set SPORTA_LIVE_CAPTURE; scripts/live-mirror.mjs makes one)'); process.exit(0) }

const CSS = readFileSync(join(PUB, 'sporta-shadows.css'), 'utf8')
const A = CSS.indexOf('/* REGISTER LAYOUT 1213 (')
const B = CSS.indexOf('/* end REGISTER LAYOUT 1213 */')
if (A < 0 || B < A) { console.log('FAIL the REGISTER LAYOUT 1213 section is in sporta-shadows.css'); process.exit(1) }
const SECTION = CSS.slice(A, B)
// the text of one rule of the section, from its selector to its closing brace (a media block: to the end of the section)
const rule = (start) => { const i = SECTION.indexOf(start); if (i < 0) throw new Error('no rule: ' + start); const j = start.startsWith('@media') ? SECTION.length : SECTION.indexOf('\n}', i) + 2; return SECTION.slice(i, j) }
const cut = (piece) => { if (CSS.split(piece).length !== 2) throw new Error('the rule is not in the file exactly once: ' + piece.slice(0, 60)); return CSS.replace(piece, '') }
const HEADER = rule(':root .storefront-root .customer-account__card > :is(.customer-account__brand')
const GUEST = rule(':root .storefront-root .customer-account__card > a.customer-account__link {')
const DESKTOP = rule('@media (min-width: 1024px) {')

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' })

async function measure(css, w, lang, { birthday = false, signin = false, dashboard = false } = {}) {
  const srv = await serveLive(css ? { css: { 'sporta-shadows.css': css } } : {})
  const ctx = await browser.newContext({ viewport: { width: w, height: w < 700 ? 844 : 800 }, reducedMotion: 'reduce' })
  await ctx.addInitScript((l) => { try { if (!sessionStorage.getItem('__f')) { localStorage.setItem('lang', l); sessionStorage.setItem('__f', '1') } } catch (e) { /* ignore */ } }, lang)
  const page = await ctx.newPage(), errs = []
  page.on('pageerror', (e) => errs.push(e.message.slice(0, 120)))
  await page.route(/typekit|fonts\.googleapis|gstatic/, (r) => r.abort())
  await page.route('**/api/customer.php**', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: 'null' }))
  await page.goto(srv.base + '/account')
  await page.waitForSelector('input[autocomplete="new-password"]', { timeout: 20000 })
  await page.waitForTimeout(500)
  if (birthday) await page.evaluate(() => { const f = document.querySelector('#customer-name').closest('.customer-account__field'); const b = document.createElement('div'); b.className = 'customer-account__field sporta-bday'; b.textContent = 'birthday'; f.parentNode.insertBefore(b, f.nextSibling) })
  if (signin) { await page.locator('.customer-account__switch button').first().click(); await page.waitForTimeout(500) }
  if (dashboard) await page.evaluate(() => document.querySelector('.customer-account__card').classList.add('customer-account__card--dashboard'))
  await page.waitForTimeout(200)
  const r = await page.evaluate(() => {
    const q = (s) => document.querySelector(s)
    const b = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top + scrollY, b: r.bottom + scrollY, w: r.width, h: r.height, cx: (r.left + r.right) / 2 } }
    const card = q('.customer-account__card')
    const kid = (s) => card.querySelector(':scope > ' + s)
    const brand = kid('.customer-account__brand'), h1 = kid('h1'), intro = kid('.customer-account__intro')
    const guest = kid('a.customer-account__link'), forgot = kid('button.customer-account__link')
    const cs = (e, p) => (e ? getComputedStyle(e)[p] : null)
    const fieldset = card.querySelector('fieldset')
    return {
      root: parseFloat(getComputedStyle(document.documentElement).fontSize),
      card: b(card), maxW: cs(card, 'maxWidth'), secPad: parseFloat(cs(card.closest('.customer-account'), 'paddingTop')),
      ta: { brand: cs(brand, 'textAlign'), h1: cs(h1, 'textAlign'), intro: cs(intro, 'textAlign') },
      cx: { brand: b(brand) && b(brand).cx, h1: b(h1) && b(h1).cx, intro: b(intro) && b(intro).cx },
      guest: guest ? { display: cs(guest, 'display'), h: b(guest).h, bw: cs(guest, 'borderTopWidth'), td: cs(guest, 'textDecorationLine'), w: b(guest).w } : null,
      forgotTd: forgot ? cs(forgot, 'textDecorationLine') : null,
      name: b(q('#customer-name')), email: b(q('#customer-email')), pw: b(q('#customer-password')), submit: b(card.querySelector('.customer-account__submit')),
      grid: fieldset ? cs(fieldset, 'display') : null,
      hscroll: document.documentElement.scrollWidth > innerWidth + 1,
    }
  })
  await ctx.close(); await srv.close()
  return { ...r, errs }
}

const near = (a, b, t = 1) => Math.abs(a - b) <= t
for (const [w, lang] of [[390, 'ar'], [390, 'en'], [1280, 'ar'], [1280, 'en']]) {
  const r = await measure(null, w, lang), tag = `${w} ${lang}`
  is(r.ta.brand === 'center' && r.ta.h1 === 'center' && r.ta.intro === 'center' && [r.cx.brand, r.cx.h1, r.cx.intro].every((c) => near(c, r.card.cx, 1.5)), `${tag} [rl-1]: eyebrow, title and lead are centred on the card's axis`, JSON.stringify({ ta: r.ta, cx: r.cx, card: r.card.cx }))
  is(r.guest && r.guest.display === 'flex' && r.guest.h >= 47.5 && r.guest.bw === '1px' && r.guest.td === 'none', `${tag} [rl-2]: "Continue as a guest" is an outlined button, 48px tall, no underline`, JSON.stringify(r.guest))
  if (w >= 1024) {
    is(near(r.card.w, 36 * r.root, 1.5), `${tag} [rl-3]: the card is 36rem (${(36 * r.root).toFixed(0)}px)`, `${r.card.w.toFixed(1)}`)
    is(near(r.secPad, 2.5 * r.root, 1), `${tag} [rl-3]: the section pads 2.5rem, not 4rem`, `${r.secPad}`)
    is(near(r.name.t, r.email.t, 1) && Math.abs(r.name.l - r.email.l) > 100, `${tag} [rl-3]: Full name and Email share a row, side by side`, `name ${r.name.t.toFixed(0)}/${r.name.l.toFixed(0)}, email ${r.email.t.toFixed(0)}/${r.email.l.toFixed(0)}`)
    is(r.pw.w > r.name.w * 1.8 && near(r.submit.w, r.pw.w, 1) && r.pw.t > r.name.b, `${tag} [rl-3]: the password and the button keep the full width, under the row`, `pw ${r.pw.w.toFixed(0)}, button ${r.submit.w.toFixed(0)}, name ${r.name.w.toFixed(0)}`)
    is(r.submit.b <= 800, `${tag} [rl-3]: Create account is inside the first screen of an 800px-tall window (bottom ${r.submit.b.toFixed(0)})`)
  } else {
    is(r.card.w <= 29 * r.root + 1, `${tag} [rl-3]: the card keeps its 29rem cap on a phone`, `${r.card.w.toFixed(1)}`)
    is(r.email.t > r.name.b - 1 && near(r.name.w, r.email.w, 1) && near(r.pw.w, r.name.w, 1), `${tag} [rl-3]: the three fields stay stacked, one full-width column`, `name ${r.name.w.toFixed(0)}, email ${r.email.w.toFixed(0)}`)
  }
  is(!r.hscroll && r.errs.length === 0, `${tag}: no sideways scroll, no page error`, r.errs.join(' | '))
}

{
  const reg = await measure(null, 1280, 'en')
  const bday = await measure(null, 1280, 'en', { birthday: true })
  is(bday.grid !== 'grid' && bday.email.t > bday.name.b - 1, 'guard: with the sign-up birthday picker the form stays one column (the shape REGCONTACT was proven in)', `${bday.grid}, email ${bday.email.t.toFixed(0)} name-bottom ${bday.name.b.toFixed(0)}`)
  const sign = await measure(null, 1280, 'en', { signin: true })
  is(near(sign.card.w, reg.card.w, 0.5), 'guard: sign-in takes the same card width as register (the card does not jump when the mode switches)', `${sign.card.w.toFixed(1)} vs ${reg.card.w.toFixed(1)}`)
  is(sign.forgotTd === 'underline' && sign.guest && sign.guest.bw === '1px', 'guard: on sign-in "Forgot password?" stays an underlined link and the guest button is outlined', `${sign.forgotTd} / ${sign.guest && sign.guest.bw}`)
  const dash = await measure(null, 1280, 'en', { dashboard: true })
  is(parseFloat(dash.maxW) > 36 * dash.root + 5, 'guard: the dashboard card is not given the 36rem cap', dash.maxW)
}

// MUTATION: each rule cut on its own must turn its own checks red
{
  const m1 = await measure(cut(HEADER), 390, 'en')
  is(m1.ta.brand !== 'center', 'MUTANT without [rl-1] the eyebrow is back on the start edge: the header check goes red', m1.ta.brand)
  const m2 = await measure(cut(GUEST), 390, 'en')
  is(m2.guest && m2.guest.bw !== '1px', 'MUTANT without [rl-2] the guest link is a bare link again: the button check goes red', JSON.stringify(m2.guest))
  const m3 = await measure(cut(DESKTOP), 1280, 'en')
  is(!near(m3.name.t, m3.email.t, 1) && m3.submit.b > 800 && !near(m3.card.w, 36 * m3.root, 1.5), 'MUTANT without the 1024px block the fields stack, the card is narrow and the button is below the first screen: the checks go red', `name ${m3.name.t.toFixed(0)} email ${m3.email.t.toFixed(0)} button ${m3.submit.b.toFixed(0)} card ${m3.card.w.toFixed(0)}`)
}

await browser.close()
console.log(`\n${pass} ok, ${fail} failed`)
process.exit(fail ? 1 : 0)
