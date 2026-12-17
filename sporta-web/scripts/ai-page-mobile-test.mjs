// AI PAGE MOBILE 1218 (2026-12-18, owner: "make sporta ai layout full mobile"): /ai is one screen on a phone.
//
//   npm run test:ai-page-mobile        (needs the rig: bash scripts/sandbox.sh, or BASE= any server of the build)
//
// Before this change the footer sat under the chat on a phone, so the page scrolled and the question box went off the
// bottom of the screen (measured: the box at 767-844 on a 390x844 screen, at 444-521 after a 400px scroll). Now, under 640px
// wide and in portrait:
//   - the page does not scroll (its height is the screen's) and the footer is out of the way on this page only;
//   - the chat ends at the bottom edge of the screen, its question box with it, and the conversation gives way to the rest;
//   - the chat's height is what the shopper can see (--ai-h, the visual viewport). Where the chat's floor (the room the
//     bar, the bag, the order tray and a readable conversation need) is taller than the screen, the PAGE moves by that
//     difference and no more, so the question box is never cut off.
// Desktop (1280 px) keeps its card and its footer; a landscape phone (844 px wide) keeps the footer too, because its screen
// is too short for a full-screen chat, and the page scrolls there as it always did.
//
// MUTATION: the footer rule, cut from the REAL built stylesheet, turns the phone checks red. Two rules are not mutated
// on purpose: the `min-height: 0` of `.min-h-screen` is for iOS, where 100vh is taller than the visible screen (this
// headless Chromium has no such toolbar), and the `height` that follows the visual viewport needs the on-screen keyboard,
// which a script cannot raise (the 390x500 screen has the same visible height as a keyboard-up phone, but not the same
// visual viewport). Both rules are checked for presence in the built CSS.
import { chromium } from 'playwright'

const BASE = process.env.BASE || 'http://127.0.0.1:8096'
const REPLY = 'Delivery is within 24 hours for 1 KWD. Returns are accepted within the window shown on the returns page.'
const RULE = {
  footer: 'body:has([data-ai-page]) .app-footer{display:none}',
  wrap: '.min-h-screen:has([data-ai-page]){min-height:0}',
  height: '[data-ai-page]{height:var(--ai-h,calc(100dvh - var(--ai-top,10.5rem)))!important}',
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
  if (n !== 1) { console.log(`FAIL the AI PAGE MOBILE 1218 rule "${name}" is in the built CSS exactly once (found ${n})`); process.exit(1) }
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })

async function open(w, h, lang, { css } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: w < 800, hasTouch: w < 800 })
  const page = await ctx.newPage()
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
  await page.goto(`${BASE}/ai?lang=${lang}`, { waitUntil: 'networkidle' })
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

// What a phone screen must show, returned as the list of things that are wrong (empty = all right).
const phoneFaults = (m) => {
  const bad = []
  if (m.docH > m.vh + 1) bad.push(`page is ${m.docH}px tall on a ${m.vh}px screen`)
  if (m.sy !== 0) bad.push(`page scrolled to ${m.sy}`)
  if (!m.panel || Math.abs(m.panel.bottom - m.vh) > 1.5) bad.push(`chat ends at ${m.panel && Math.round(m.panel.bottom)}, not ${m.vh}`)
  if (!m.form || Math.abs(m.form.bottom - m.vh) > 1.5) bad.push(`question box ends at ${m.form && Math.round(m.form.bottom)}, not ${m.vh}`)
  if (!m.header || Math.abs(m.header.top) > 1.5) bad.push(`header at ${m.header && Math.round(m.header.top)}`)
  if (m.footer !== 'none' && m.footer !== 'absent') bad.push(`footer shown (${m.footer})`)
  return bad
}

// ---- phones, portrait: the page is one screen
for (const [w, h, lang] of [[390, 844, 'ar'], [390, 844, 'en'], [360, 640, 'ar'], [320, 568, 'en']]) {
  const tag = `${w}x${h} ${lang}`
  const { ctx, page, errs } = await open(w, h, lang)
  const m = await measure(page)
  const bad = phoneFaults(m)
  is(bad.length === 0, `${tag}: the chat fills the screen, the question box at its bottom edge, no scroll`, bad.join('; '))
  is(m.header && m.panel && Math.abs(parseFloat(m.aiH) - m.panel.h) < 1.5, `${tag}: the chat's height is the one the page measured (--ai-h ${m.aiH})`, `panel ${m.panel && Math.round(m.panel.h)}`)
  // the chat's own title row stays small on a phone (it was 65px before the compact row)
  is(m.panelHeader && m.panelHeader.h <= 60, `${tag}: the chat's title row is 60px or less (${m.panelHeader && Math.round(m.panelHeader.h)}px)`)
  // a wheel over the page moves nothing: there is no room behind the screen
  await page.mouse.wheel(0, 400)
  await page.waitForTimeout(350)
  const after = await measure(page)
  is(after.sy === 0 && after.form && Math.abs(after.form.bottom - after.vh) < 1.5, `${tag}: a scroll over the page leaves the question box where it was`, `sy ${after.sy}, box ${after.form && Math.round(after.form.bottom)}`)
  is(errs.length === 0, `${tag}: no page errors`, errs.join(' | '))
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
  const bad = phoneFaults(m)
  is(bad.length === 0, `${tag}: still one screen, the box at the bottom`, bad.join('; '))
  is(m.lastRow && m.log && m.lastRow.bottom <= m.log.bottom + 1 && m.lastRow.bottom > m.log.top, `${tag}: the answer is in view above the box`, JSON.stringify(m.lastRow))
  is(errs.length === 0, `${tag}: no page errors`, errs.join(' | '))
  await ctx.close()
}

// ---- where the rule does NOT apply: desktop keeps its card and footer, a landscape phone keeps the footer
for (const [w, h, lang, why] of [[1280, 800, 'en', 'desktop'], [1280, 800, 'ar', 'desktop'], [844, 390, 'en', 'landscape phone']]) {
  const tag = `${w}x${h} ${lang} (${why})`
  const { ctx, page, errs } = await open(w, h, lang)
  const m = await measure(page)
  is(m.footer === 'block', `${tag}: the footer is shown`, m.footer)
  is(m.docH > m.vh, `${tag}: the page scrolls to the footer as before (${m.docH}px on ${m.vh}px)`)
  if (why === 'desktop') {
    is(m.panel && m.panel.bottom < m.vh && m.panel.left > 0 && m.panel.right - m.panel.left <= 56 * m.rem + 1, `${tag}: the chat is the card, with its margins (${m.panel && Math.round(m.panel.left)}-${m.panel && Math.round(m.panel.right)}, bottom ${m.panel && Math.round(m.panel.bottom)})`)
  }
  is(errs.length === 0, `${tag}: no page errors`, errs.join(' | '))
  await ctx.close()
}

// ---- other pages keep their footer on a phone
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page = await ctx.newPage()
  await page.route(/typekit|fonts\.googleapis|gstatic/, (r) => r.abort())
  await page.goto(`${BASE}/shop?lang=en`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(300)
  const m = await measure(page)
  is(m.footer === 'block', 'the shop keeps its footer on a phone (the rule is for /ai only)', m.footer)
  await ctx.close()
}

// ---- MUTATION: cut one rule from the real stylesheet; the phone checks must go red
async function mutantFaults(cut) {
  const { ctx, page } = await open(390, 844, 'en', { css: (css) => { const n = css.split(cut).length - 1; if (n !== 1) throw new Error('rule not found once'); return css.replace(cut, '') } })
  const m = await measure(page)
  const bad = phoneFaults(m)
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
