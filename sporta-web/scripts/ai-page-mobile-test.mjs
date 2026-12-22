// AI FULL SCREEN 1222 (2026-12-22, owner: "make sporta ai full screen"; before it AI PAGE MOBILE 1218, 2026-12-18, "make sporta
// ai layout full mobile"): /ai is one screen, at every size.
//
//   npm run test:ai-page-mobile        (needs the rig: bash scripts/sandbox.sh, or BASE= any server of the build)
//
//   - the chat is the whole window, edge to edge: no shop header, no menu and no footer on this page only, and the page does not
//     scroll (its height is the screen's);
//   - its question box stands at the bottom edge, and the conversation gives way to the rest;
//   - above it one slim bar: the way back (to the page the shopper came from, or home), who is answering, the sound, the language;
//   - the chat's height is what the shopper can see (--ai-h, the visual viewport): an on-screen keyboard shortens it, a pinch zoom
//     does not. Where the chat's floor (the room the bar, the bag, the order tray and a readable conversation need) is taller than
//     the screen, the PAGE moves by that difference and no more, so the question box is never cut off;
//   - on a wide screen what is read stands in one column in the middle.
//
// MUTATION: the footer rule, cut from the REAL built stylesheet, turns the checks red. The `min-height: 0` of `.min-h-screen` is
// for iOS, where 100vh is taller than the visible screen (this headless Chromium has no such toolbar): it is checked for presence
// in the built CSS. The on-screen keyboard is a stand-in (a visual viewport made 300px shorter).
import { chromium } from 'playwright'

const BASE = process.env.BASE || 'http://127.0.0.1:8096'
const REPLY = 'Delivery is within 24 hours for 1 KWD. Returns are accepted within the window shown on the returns page.'
const RULE = {
  footer: 'body:has([data-ai-page]) .app-footer{display:none}',
  wrap: '.min-h-screen:has([data-ai-page]){min-height:0}',
  height: '[data-ai-page]{height:var(--ai-h,100dvh)!important}',
}

let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }

// The built stylesheet, read the way the browser gets it: each rule must be there exactly once, or a cut proves nothing.
const html = await (await fetch(BASE + '/ai')).text()
const cssHref = (html.match(/assets\/index-[^"']+\.css/) || [])[0]
if (!cssHref) { console.log('FAIL no built stylesheet at ' + BASE + ' (start the rig: bash scripts/sandbox.sh)'); process.exit(1) }
const CSS = await (await fetch(BASE + '/' + cssHref)).text()
for (const [name, rule] of Object.entries(RULE)) {
  const n = CSS.split(rule).length - 1
  if (n !== 1) { console.log(`FAIL the AI FULL SCREEN 1222 rule "${name}" is in the built CSS exactly once (found ${n})`); process.exit(1) }
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })

async function open(w, h, lang, { css, init, from } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: w < 800, hasTouch: w < 800 })
  const page = await ctx.newPage()
  if (init) await page.addInitScript(init)
  const errs = []
  page.on('pageerror', (e) => errs.push(e.message.slice(0, 140)))
  await page.route(/typekit|fonts\.googleapis|gstatic/, (r) => r.abort())
  if (css) {
    await page.route(/\/assets\/index-[^/]*\.css$/, async (route) => {
      const res = await route.fetch()
      route.fulfill({ response: res, body: css(await res.text()) })
    })
  }
  // a fixed answer, so the words on the screen do not depend on what the rule engine says today
  await page.route('**/api/api.php?r=assistant*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ reply: REPLY, products: [] }) }))
  if (from) { await page.goto(`${BASE}${from}?lang=${lang}`, { waitUntil: 'networkidle' }); await page.locator('.app-header a[href="/ai"]').first().click() } else await page.goto(`${BASE}/ai?lang=${lang}`, { waitUntil: 'networkidle' })
  await page.waitForSelector('[data-ai-page] textarea', { timeout: 20000 })
  await page.waitForTimeout(400)
  return { ctx, page, errs }
}

const measure = (page) => page.evaluate(() => {
  const box = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, h: b.height, left: b.left, right: b.right } }
  const panel = document.querySelector('[data-ai-page]')
  const foot = document.querySelector('.app-footer')
  return {
    vh: window.innerHeight,
    vw: window.innerWidth,
    sideways: document.documentElement.scrollWidth > window.innerWidth,
    docH: document.documentElement.scrollHeight,
    sy: Math.round(window.scrollY),
    header: box(document.querySelector('.app-header')),
    panel: box(panel),
    panelHeader: box(panel && panel.querySelector(':scope > header')),
    form: box(panel && panel.querySelector('form')),
    log: box(document.querySelector('[data-ai-log]')),
    lastRow: box([...document.querySelectorAll('[data-ai-row]')].pop() || null),
    footer: foot ? getComputedStyle(foot).display : 'absent',
    aiH: panel ? panel.style.getPropertyValue('--ai-h') : '',
    floor: panel ? parseFloat(panel.style.getPropertyValue('--ai-floor')) || 0 : 0,
    // the card's cap is max-w-4xl, 56rem, and the root font size follows the viewport (about 16.8px at 1280)
    rem: parseFloat(getComputedStyle(document.documentElement).fontSize) || 16,
  }
})

// What the screen must show, returned as the list of things that are wrong (empty = all right).
const faults = (m) => {
  const bad = []
  if (m.docH > m.vh + 1) bad.push(`page is ${m.docH}px tall on a ${m.vh}px screen`)
  if (m.sy !== 0) bad.push(`page scrolled to ${m.sy}`)
  if (m.sideways) bad.push('it scrolls sideways')
  if (!m.panel || Math.abs(m.panel.top) > 1 || Math.abs(m.panel.left) > 1 || Math.abs(m.panel.right - m.vw) > 1 || Math.abs(m.panel.bottom - m.vh) > 1.5) bad.push(`chat is ${m.panel && [m.panel.left, m.panel.top, m.panel.right, m.panel.bottom].map(Math.round)} on ${m.vw}x${m.vh}`)
  if (!m.form || Math.abs(m.form.bottom - m.vh) > 1.5) bad.push(`question box ends at ${m.form && Math.round(m.form.bottom)}, not ${m.vh}`)
  if (m.header) bad.push(`the shop's header is there, ${Math.round(m.header.h)}px`)
  if (m.footer !== 'none' && m.footer !== 'absent') bad.push(`footer shown (${m.footer})`)
  return bad
}

// ---- every screen: phones, tablets, a phone on its side, laptops and a wide monitor
for (const [w, h, lang] of [[390, 844, 'ar'], [390, 844, 'en'], [360, 640, 'ar'], [320, 568, 'en'], [768, 1024, 'ar'], [844, 390, 'en'], [1280, 800, 'ar'], [1280, 800, 'en'], [1920, 1080, 'en']]) {
  const tag = `${w}x${h} ${lang}`
  const { ctx, page, errs } = await open(w, h, lang)
  const m = await measure(page)
  const bad = faults(m)
  is(bad.length === 0, `${tag}: the chat is the whole screen, the question box at its bottom edge, no scroll`, bad.join('; '))
  is(m.panel && Math.abs(parseFloat(m.aiH) - m.panel.h) < 1.5, `${tag}: the chat's height is the one the page measured (--ai-h ${m.aiH})`, `panel ${m.panel && Math.round(m.panel.h)}`)
  is(m.panelHeader && m.panelHeader.h <= 3.5 * m.rem + 1.5 && Math.abs(m.panelHeader.right - m.vw) <= 1, `${tag}: the bar is as wide as the screen and one row high (${m.panelHeader && Math.round(m.panelHeader.h)}px)`)
  is(m.form.right - m.form.left <= 48 * m.rem + 1 && Math.abs((m.form.left + m.form.right) / 2 - m.vw / 2) <= 1, `${tag}: the question box is in the middle, 48rem wide at most`, `${Math.round(m.form.left)}-${Math.round(m.form.right)}`)
  // a wheel over the page moves nothing: there is no room behind the screen
  await page.mouse.wheel(0, 400)
  await page.waitForTimeout(250)
  const after = await measure(page)
  is(after.sy === 0 && after.form && Math.abs(after.form.bottom - after.vh) < 1.5, `${tag}: a scroll over the page leaves the question box where it was`, `sy ${after.sy}, box ${after.form && Math.round(after.form.bottom)}`)
  is(errs.length === 0, `${tag}: no page errors`, errs.join(' | '))
  await ctx.close()
}

// ---- the bar: back to where the shopper came from, home on a direct visit, and the language in place
{
  const { ctx, page, errs } = await open(390, 844, 'en', { from: '/shop' })
  const back = page.locator('[data-ai-page] > header a')
  is((await back.getAttribute('aria-label')) === 'Back to the shop', 'the way back is named')
  await back.click()
  await page.waitForTimeout(600)
  is(new URL(page.url()).pathname === '/shop' && (await page.locator('.app-header').count()) === 1, 'from the shop it goes back to the shop, with its header', page.url())
  is(errs.length === 0, 'no page errors on the way', errs.join(' | '))
  await ctx.close()
  const d = await open(390, 844, 'ar')
  await d.page.locator('[data-ai-page] > header a').click()
  await d.page.waitForTimeout(600)
  is(new URL(d.page.url()).pathname === '/', 'from a direct visit it goes home', d.page.url())
  await d.ctx.close()
  const l = await open(390, 844, 'ar')
  await l.page.fill('[data-ai-page] textarea', 'half a question')
  await l.page.locator('[data-ai-page] > header button').last().click()
  await l.page.waitForTimeout(300)
  const got = await l.page.evaluate(() => ({ dir: document.documentElement.dir, path: location.pathname, draft: document.querySelector('[data-ai-page] textarea').value }))
  is(got.dir === 'ltr' && got.path === '/ai' && got.draft === 'half a question', 'the language changes in place: the same page, with what was being typed', JSON.stringify(got))
  await l.ctx.close()
}

// ---- the visual viewport: a keyboard shortens the chat, a pinch zoom does not
{
  const init = () => {
    const real = window.visualViewport
    const on = {}
    const v = { cut: 0, scale: 1, offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, get height() { return (window.innerHeight - v.cut) / v.scale }, get width() { return window.innerWidth / v.scale }, addEventListener: (t, f) => { (on[t] ||= []).push(f) }, removeEventListener() {} }
    window.__vv = { set: (o) => { Object.assign(v, o); (on.resize || []).forEach((f) => f()) } }
    if (real) Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => v })
  }
  const { ctx, page } = await open(768, 1024, 'en', { init })
  await page.evaluate(() => window.__vv.set({ cut: 300 }))
  await page.waitForTimeout(150)
  const up = await measure(page)
  is(up.form && Math.abs(up.form.bottom - 724) < 1.5, 'a tablet with its keyboard up (300px of 1024): the question box stands on the keyboard, not under it', `box ends at ${up.form && Math.round(up.form.bottom)}`)
  await page.evaluate(() => window.__vv.set({ cut: 0 }))
  await page.waitForTimeout(100)
  await page.evaluate(() => window.__vv.set({ scale: 2 }))
  await page.waitForTimeout(150)
  const zoomed = await measure(page)
  is(zoomed.panel && Math.abs(zoomed.panel.h - 1024) < 1.5, 'a page zoomed in with two fingers keeps the chat at its size', `${zoomed.panel && Math.round(zoomed.panel.h)}px`)
  await ctx.close()
}

// ---- a shorter screen with the keyboard up (390x500 stands in for it): the chat is the visible height or its floor,
// whichever is taller, and the page moves by the difference at most, so the question box is always reachable
{
  const tag = '390x500 en (keyboard up)'
  const { ctx, page, errs } = await open(390, 500, 'en')
  await page.focus('[data-ai-page] textarea')
  await page.waitForTimeout(300)
  const m = await measure(page)
  const want = Math.max(parseFloat(m.aiH), m.floor)
  is(m.panel && Math.abs(m.panel.h - want) < 1.5, `${tag}: the chat is ${Math.round(want)}px, the visible height or its floor, whichever is taller`, `panel ${m.panel && Math.round(m.panel.h)}, --ai-h ${m.aiH}, floor ${Math.round(m.floor)}`)
  const excess = Math.max(0, Math.round(m.floor - parseFloat(m.aiH)))
  await page.evaluate(() => window.scrollTo(0, 99999))
  await page.waitForTimeout(300)
  const end = await measure(page)
  is(end.sy <= excess + 1, `${tag}: the page moves no more than the floor needs (${end.sy}px, at most ${excess}px)`)
  is(end.form && end.form.bottom <= end.vh + 1 && end.form.top >= 0, `${tag}: scrolled to its end, the question box is on the screen`, `box ${end.form && Math.round(end.form.top)}-${end.form && Math.round(end.form.bottom)} on ${end.vh}px`)
  is(errs.length === 0, `${tag}: no page errors`, errs.join(' | '))
  await ctx.close()
}

// ---- a question and its answer on a phone: the conversation grows into the room, the screen does not move
{
  const tag = '390x844 en after a question'
  const { ctx, page, errs } = await open(390, 844, 'en')
  await page.fill('[data-ai-page] textarea', 'Do you deliver in one day?')
  await page.keyboard.press('Enter')
  await page.waitForFunction((t) => (document.querySelector('[data-ai-log]')?.textContent || '').includes(t), 'Delivery is within 24 hours', { timeout: 10000 })
  await page.waitForTimeout(900)
  const m = await measure(page)
  const bad = faults(m)
  is(bad.length === 0, `${tag}: still one screen, the box at the bottom`, bad.join('; '))
  is(m.lastRow && m.log && m.lastRow.bottom <= m.log.bottom + 1 && m.lastRow.bottom > m.log.top, `${tag}: the answer is in view above the box`, JSON.stringify(m.lastRow))
  is(errs.length === 0, `${tag}: no page errors`, errs.join(' | '))
  await ctx.close()
}

// ---- every other page keeps its header and its footer
for (const [w, h] of [[390, 844], [1280, 800]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 800, hasTouch: w < 800 })
  const page = await ctx.newPage()
  await page.route(/typekit|fonts\.googleapis|gstatic/, (r) => r.abort())
  await page.goto(`${BASE}/shop?lang=en`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(300)
  const m = await measure(page)
  is(m.footer === 'block' && m.header && m.header.h > 40, `${w}px: the shop keeps its header and its footer (this is for /ai only)`, `${m.footer} ${m.header && Math.round(m.header.h)}`)
  await ctx.close()
}

// ---- MUTATION: cut one rule from the real stylesheet; the checks must go red
async function mutantFaults(cut) {
  const { ctx, page } = await open(390, 844, 'en', { css: (css) => { const n = css.split(cut).length - 1; if (n !== 1) throw new Error('rule not found once'); return css.replace(cut, '') } })
  const m = await measure(page)
  const bad = faults(m)
  await ctx.close()
  return bad
}
{
  const bad = await mutantFaults(RULE.footer)
  is(bad.length > 0, `MUTANT without the footer rule the page scrolls and the footer shows: the check goes red (${bad.join('; ')})`)
}
console.log(`\n${pass} ok, ${fail} FAIL`)
await browser.close()
process.exit(fail ? 1 : 0)
