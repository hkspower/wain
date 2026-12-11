// AI FULL 1210 of public/sporta-ui-colours.css (owner, 2026-12-10: "make sporta ai full layout ajax").
//
//   npm run test:ai-full-layout     (needs the capture of the live storefront, SPORTA_LIVE_CAPTURE=<dir>; without it: SKIP, exit 0)
//
// The Sporta AI panel, the compiled build's own, opened the way a person opens it (its launcher is in the page, hidden from the top bar):
//   [full-1] phone 390 x 844 and 320 x 568: the panel is the whole screen (0,0 to the viewport), square corners
//   [full-2] phone: the answers and the starter questions are at least 16px / 44px; the box is 16px (no zoom on focus) and 44px tall
//   [full-3] phone: the conversation takes at least 45% of the panel, and the box and Send sit inside the screen
//   [full-4] desktop 1280 x 900: one centred sheet, 56rem wide at most, 48rem tall at most, 20px corners, the answers at 16px
//   [full-5] desktop: the room for the conversation (strip to box) takes at least 60% of the sheet; the box and Send are inside it
//   [full-6] no sideways scroll at 320, 390 and 1280
//   [ajax-1] a question sent from the box is posted to api.php?r=assistant once, the answer appears in the panel, the box is cleared
//   [ajax-2] the page does not navigate for it (no new document, the address unchanged)
//   [ajax-3] Escape and the close button both close the panel
// MUTATION: the section cut; the phone rule that fills the screen; the desktop breakpoint; the box's 16px; the answer type; the starter
// size; the desktop width. Each must turn at least one check red.
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { PUB, serveLive, liveDir } from './lib/add-to-cart-ux-live.mjs'

if (!liveDir()) { console.log('SKIP: no capture of the live storefront on this machine (set SPORTA_LIVE_CAPTURE=<dir>); nothing was measured'); process.exit(0) }
const CHROME = process.env.CHROMIUM_PATH || (existsSync('/opt/pw-browsers/chromium-1243/chrome-linux64/chrome') ? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' : '/opt/pw-browsers/chromium')
const CSS_F = 'sporta-ui-colours.css'
const CSS = readFileSync(join(PUB, CSS_F), 'utf8')
const START = '/* ==== AI FULL 1210'
const END = '/* ==== end AI FULL 1210 */'
const s = CSS.indexOf(START), e = CSS.indexOf(END)
if (s < 0 || e < s) throw new Error('AI FULL 1210 section not found in public/sporta-ui-colours.css')
const WITHOUT = CSS.slice(0, s) + CSS.slice(e + END.length)

const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const DIALOG = '.app-header [role="dialog"].fixed.bottom-24'

// The answer the local server gives to the assistant's POST (no network, no model): the test reads it back in the panel.
const ANSWER = 'Test answer from the shop.'
function onPost(counter) {
  return (q, r, u) => {
    if (u.pathname === '/api/api.php' && u.searchParams.get('r') === 'assistant') {
      counter.n += 1
      r.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      return r.end(JSON.stringify({ reply: ANSWER, data: null, speak: null }))
    }
    r.writeHead(404, { 'content-type': 'application/json' })
    return r.end('{"error":"not_found"}')
  }
}

async function open(srv, { w, h = 900, lang = 'en', counter = { n: 0 } }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 500, hasTouch: w < 500, serviceWorkers: 'block' })
  const p = await ctx.newPage()
  const errs = []
  p.on('pageerror', (ex) => errs.push(ex.message))
  let navs = 0
  await p.goto(`${srv.base}/?lang=${lang}`, { waitUntil: 'load' })
  await p.waitForSelector('.navbar-ai', { state: 'attached', timeout: 15000 }).catch(() => {})
  await p.waitForTimeout(1000)
  p.on('framenavigated', (f) => { if (f === p.mainFrame()) navs += 1 })
  await p.evaluate(() => document.querySelector('.navbar-ai').click())
  await p.waitForSelector(DIALOG, { timeout: 8000 }).catch(() => {})
  await p.waitForTimeout(500)
  return { ctx, p, errs, counter, navsNow: () => navs }
}

const MEASURE = () => {
  const d = document.querySelector('.app-header [role="dialog"].fixed.bottom-24')
  if (!d) return null
  const r = d.getBoundingClientRect(), cs = getComputedStyle(d)
  const msgs = d.querySelector('.overflow-y-auto')
  const bubbles = [...d.querySelectorAll('[class*="max-w-[85%]"]')].map((b) => parseFloat(getComputedStyle(b).fontSize))
  const input = d.querySelector('input')
  const send = [...d.querySelectorAll('button')].find((b) => b.type === 'submit')
  const chips = [...d.querySelectorAll('button.rounded-full')].map((b) => b.getBoundingClientRect().height)
  return {
    box: [r.x, r.y, r.width, r.height], radius: parseFloat(cs.borderTopLeftRadius),
    vw: innerWidth, vh: innerHeight,
    // AI LAYOUT 1211: the conversation area is as tall as its content, so the room it has is what lies between the strip and the box
    msgsH: msgs && d.querySelector('form') && d.querySelector('header') ? d.querySelector('form').getBoundingClientRect().top - d.querySelector('header').getBoundingClientRect().bottom : 0,
    bubbleFs: bubbles, inputFs: input ? parseFloat(getComputedStyle(input).fontSize) : 0, inputH: input ? input.getBoundingClientRect().height : 0,
    chipH: chips, sendBottom: send ? send.getBoundingClientRect().bottom : null, sendTop: send ? send.getBoundingClientRect().top : null,
    inputBottom: input ? input.getBoundingClientRect().bottom : null,
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }
}

const run = async (css, o, fn) => {
  const counter = { n: 0 } // ONE counter, shared by the POST handler and the page under test
  const srv = await serveLive({ css: css ? { [CSS_F]: css } : {}, onPost: onPost(counter) })
  try {
    const t = await open(srv, { ...o, counter })
    try { return await fn(t) } finally { await t.ctx.close() }
  } finally { await srv.close() }
}

// The checks, as functions of what was measured. Each returns [name, ok].
function layoutChecks(phone, phone320, desk) {
  const out = []
  const near = (a, b, tol) => Math.abs(a - b) <= tol
  if (phone) {
    const [x, y, w, h] = phone.box
    out.push(['[full-1] phone 390: the panel is the whole screen', near(x, 0, 1) && near(y, 0, 1) && near(w, phone.vw, 1) && near(h, phone.vh, 1)])
    out.push(['[full-1] phone 390: square corners', phone.radius === 0])
    out.push(['[full-2] phone 390: the answers are at least 16px', phone.bubbleFs.length > 0 && phone.bubbleFs.every((f) => f >= 15.5)])
    out.push(['[full-2] phone 390: the box is at least 16px (no zoom on focus)', phone.inputFs >= 15.5])
    out.push(['[full-2] phone 390: the box is at least 44px tall', phone.inputH >= 43.5])
    out.push(['[full-2] phone 390: every starter question is at least 44px tall', phone.chipH.length >= 4 && phone.chipH.every((hh) => hh >= 43.5)])
    out.push(['[full-3] phone 390: the room for the conversation (strip to box) takes at least 45% of the screen', phone.msgsH >= 0.45 * phone.vh])
    out.push(['[full-3] phone 390: the box and Send are inside the screen', phone.inputBottom <= phone.vh + 1 && phone.sendBottom <= phone.vh + 1])
    out.push(['[full-6] phone 390: no sideways scroll', phone.overflowX === 0])
  }
  if (phone320) {
    const [x, y, w, h] = phone320.box
    out.push(['[full-1] phone 320: the panel is the whole screen', near(x, 0, 1) && near(y, 0, 1) && near(w, phone320.vw, 1) && near(h, phone320.vh, 1)])
    out.push(['[full-6] phone 320: no sideways scroll', phone320.overflowX === 0])
    out.push(['[full-3] phone 320: the box and Send are inside the screen', phone320.inputBottom <= phone320.vh + 1 && phone320.sendBottom <= phone320.vh + 1])
  }
  if (desk) {
    const [x, y, w, h] = desk.box
    const cx = x + w / 2, cy = y + h / 2
    out.push(['[full-4] desktop 1280: one centred sheet', near(cx, 640, 2) && near(cy, 450, 2)])
    out.push(['[full-4] desktop 1280: 56rem wide at most, and wider than the old card', w >= 800 && w <= 1232])
    out.push(['[full-4] desktop 1280: 48rem tall at most, and taller than the old card', h >= 640 && h <= 852])
    out.push(['[full-4] desktop 1280: 20px corners', desk.radius >= 19])
    out.push(['[full-4] desktop 1280: the answers are at least 16px', desk.bubbleFs.length > 0 && desk.bubbleFs.every((f) => f >= 15.5)])
    out.push(['[full-4] desktop 1280: every starter question is at least 44px tall', desk.chipH.length >= 4 && desk.chipH.every((hh) => hh >= 43.5)])
    out.push(['[full-5] desktop 1280: the room for the conversation (strip to box) takes at least 60% of the sheet', desk.msgsH >= 0.6 * h])
    out.push(['[full-5] desktop 1280: the box and Send are inside the sheet', desk.inputBottom <= y + h + 1 && desk.sendBottom <= y + h + 1])
    out.push(['[full-6] desktop 1280: no sideways scroll', desk.overflowX === 0])
  }
  return out
}

// MUTANTS: each is one cut of the section (or of one rule in it); the layout checks must turn red.
const MUTANTS = [
  ['the section cut out', () => WITHOUT],
  ['the phone rule that fills the screen cut', (c) => c.replace('  inset: 0 !important;\n  width: 100% !important;', '  width: 100% !important;')],
  ['the desktop breakpoint never reached', (c) => c.replace('@media (min-width: 640px) {\n  [role="dialog"]:has(> header > img[src$="favicon-192.png"]) {\n    inset: auto !important;', '@media (min-width: 99999px) {\n  [role="dialog"]:has(> header > img[src$="favicon-192.png"]) {\n    inset: auto !important;')],
  ['the answers back to 14px', (c) => c.replace('[class*="max-w-[85%]"] {\n  font-size: 1rem;', '[class*="max-w-[85%]"] {\n  font-size: .875rem;')],
  ['the starter questions back to their own height', (c) => c.replace('  min-height: 2.75rem;\n  display: inline-flex;', '  display: inline-flex;')],
  ['the desktop sheet as wide as the screen', (c) => c.replace('width: min(56rem, calc(100vw - 3rem)) !important;', 'width: 100% !important;')],
]

const results = []
const add = (name, ok) => results.push([name, !!ok])

await run(null, { w: 390, h: 844 }, async (t) => {
  // the control on the real file: the phone checks
  const phone = await t.p.evaluate(MEASURE)
  for (const [n, ok] of layoutChecks(phone, null, null)) add(n, ok)
})
{
  const phone320 = await run(null, { w: 320, h: 568 }, async (t) => t.p.evaluate(MEASURE))
  for (const [n, ok] of layoutChecks(null, phone320, null)) add(n, ok)
}
{
  const desk = await run(null, { w: 1280, h: 900 }, async (t) => t.p.evaluate(MEASURE))
  for (const [n, ok] of layoutChecks(null, null, desk)) add(n, ok)
}

// the AJAX part, on the phone: one POST, the answer in the panel, no navigation, both ways out
await run(null, { w: 390, h: 844 }, async (t) => {
  const before = t.navsNow()
  await t.p.fill(`${DIALOG} input`, 'Where is my order?')
  await t.p.keyboard.press('Enter')
  await t.p.waitForFunction((a) => (document.querySelector('.app-header [role="dialog"].fixed.bottom-24') || { textContent: '' }).textContent.includes(a), ANSWER, { timeout: 8000 }).catch(() => {})
  await t.p.waitForTimeout(300)
  const after = await t.p.evaluate((a) => {
    const d = document.querySelector('.app-header [role="dialog"].fixed.bottom-24')
    return { answered: !!d && d.textContent.includes(a), asked: !!d && d.textContent.includes('Where is my order?'), boxEmpty: !!d && d.querySelector('input').value === '' }
  }, ANSWER)
  add('[ajax-1] the question is posted to the assistant once', t.counter.n === 1)
  add('[ajax-1] the answer appears in the panel', after.answered)
  add('[ajax-1] the question stays in the panel as the visitor\'s own bubble, and the box is cleared', after.asked && after.boxEmpty)
  add('[ajax-2] the page does not navigate for it', t.navsNow() === before)
  add('[ajax-2] the address is unchanged', (await t.p.evaluate(() => location.pathname)) === '/')
  add('[ajax-3] Escape closes the panel', await (async () => {
    await t.p.keyboard.press('Escape'); await t.p.waitForTimeout(300)
    return (await t.p.$(DIALOG)) === null
  })())
  add('[ajax-3] the close button closes the panel', await (async () => {
    await t.p.evaluate(() => document.querySelector('.navbar-ai').click())
    await t.p.waitForSelector(DIALOG, { timeout: 8000 }).catch(() => {})
    await t.p.waitForTimeout(300)
    await t.p.click(`${DIALOG} > header > button`)
    await t.p.waitForTimeout(300)
    return (await t.p.$(DIALOG)) === null
  })())
})

const control = results.filter(([, ok]) => ok).length
console.log('control (the real section): ' + control + ' ok of ' + results.length)
for (const [n, ok] of results) if (!ok) console.log('FAIL ' + n)

// mutants: the layout checks only (the AJAX part is the same code with or without the section)
let survived = 0
for (const [name, mutate] of MUTANTS) {
  const css = mutate(CSS)
  if (css === CSS && name !== 'the section cut out') throw new Error('mutant did not change the CSS: ' + name)
  let red = 0
  try {
    const phone = await run(css, { w: 390, h: 844 }, async (t) => t.p.evaluate(MEASURE))
    const desk = await run(css, { w: 1280, h: 900 }, async (t) => t.p.evaluate(MEASURE))
    red = layoutChecks(phone, null, desk).filter(([, ok]) => !ok).length
  } catch (err) { red = 1 }
  if (red === 0) { survived++; console.log('MUTANT SURVIVED ' + name) }
}
console.log('mutants: ' + (MUTANTS.length - survived) + ' of ' + MUTANTS.length + ' turned a check red')
await browser.close()

const fail = results.filter(([, ok]) => !ok).length + survived
console.log('ai-full-layout: ' + control + ' ok, ' + (results.length - control + survived) + ' FAIL')
process.exit(fail ? 1 : 0)
