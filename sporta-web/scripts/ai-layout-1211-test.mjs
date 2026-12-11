// AI LAYOUT 1211 of public/sporta-ui-colours.css (owner, 2026-12-11: "fix sporta ai layout issues").
//
//   npm run test:ai-layout-1211      (rig-free; needs the capture of the live storefront, SPORTA_LIVE_CAPTURE=<dir>; without it: SKIP, exit 0)
//
// The panel's conversation area was `flex-1`: with only the greeting in it, the four starter questions sat at the bottom of the screen, 450-500 px
// under the greeting. On the real compiled storefront, ar + en, 320 / 390 / 1280 px, with the panel open:
//   [ail-1/2] the starter questions follow the greeting within 40 px
//   [ail-3]   the box and Send stay on the bottom edge of the panel (its bottom within 1 px of the panel's inner bottom)
//   scroll    with 30 long messages in the conversation the area scrolls by itself, the panel does not grow past the screen, the starter row and
//             the box stay in view, and nothing scrolls sideways
// MUTATION: each of the three rules is cut in turn and the matching check must fail.
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { PUB, serveLive, liveDir } from './lib/add-to-cart-ux-live.mjs'

if (!liveDir()) { console.log('SKIP: no capture of the live storefront on this machine (set SPORTA_LIVE_CAPTURE=<dir>); nothing was measured'); process.exit(0) }
const CHROME = process.env.CHROMIUM_PATH || (existsSync('/opt/pw-browsers/chromium-1243/chrome-linux64/chrome') ? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' : '/opt/pw-browsers/chromium')
const F = 'sporta-ui-colours.css'
const CSS = readFileSync(join(PUB, F), 'utf8')
let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 70 - t.length))}`)
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })

const measure = async (srv, { w, h, lang, many = false }) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 500, hasTouch: w < 500, serviceWorkers: 'block' })
  const p = await ctx.newPage()
  await p.goto(`${srv.base}/?lang=${lang}`, { waitUntil: 'load' })
  await p.waitForSelector('.navbar-ai', { state: 'attached', timeout: 15000 }).catch(() => {})
  await p.waitForTimeout(1200)
  await p.evaluate(() => document.querySelector('.navbar-ai').click())
  await p.waitForSelector('[role="dialog"].fixed', { timeout: 8000 }).catch(() => {})
  await p.waitForTimeout(600)
  if (many) await p.evaluate(() => {
    const area = document.querySelector('[role="dialog"].fixed > .overflow-y-auto')
    for (let i = 0; i < 30; i++) { const b = document.createElement('div'); b.className = 'max-w-[85%] rounded-2xl bg-slate-100 px-3 py-2 text-sm'; b.textContent = 'Message ' + i + ' ' + 'x'.repeat(70); area.appendChild(b) }
  })
  await p.waitForTimeout(200)
  const m = await p.evaluate(() => {
    const d = document.querySelector('[role="dialog"].fixed'); if (!d) return null
    const area = d.querySelector(':scope > .overflow-y-auto'), chips = area && area.nextElementSibling, form = d.querySelector(':scope > form')
    const R = (e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: r.height } }
    const last = area.lastElementChild
    const dc = getComputedStyle(d), pb = parseFloat(dc.paddingBottom) + parseFloat(dc.borderBottomWidth)
    return { d: R(d), area: R(area), chips: R(chips), form: R(form), lastBottom: last ? R(last).bottom : 0, areaScrolls: area.scrollHeight > area.clientHeight + 1, innerBottom: d.getBoundingClientRect().bottom - pb, vh: innerHeight, sx: document.documentElement.scrollWidth > innerWidth }
  })
  await ctx.close(); return m
}
const CASES = [[320, 560], [390, 780], [1280, 800]]
const run = async (css, label) => {
  const srv = await serveLive({ css: { [F]: css } }); const res = []
  try { for (const [w, h] of CASES) for (const lang of ['ar', 'en']) res.push({ w, lang, a: await measure(srv, { w, h, lang }), b: await measure(srv, { w, h, lang, many: true }) }) } finally { await srv.close() }
  return res
}

head('the real file')
for (const r of await run(CSS, 'real')) {
  const t = `${r.lang} ${r.w}px`
  if (!r.a) { is(false, `${t}: the panel opens`); continue }
  const gap = r.a.chips.top - r.a.lastBottom
  is(gap >= 0 && gap <= 40, `${t}: the starter questions follow the greeting`, 'gap ' + gap.toFixed(0))
  is(Math.abs(r.a.form.bottom - r.a.innerBottom) <= 1, `${t}: the box stays on the bottom edge`, `${r.a.form.bottom.toFixed(0)} vs ${r.a.innerBottom.toFixed(0)}`)
  is(r.b.areaScrolls && r.b.d.bottom <= r.b.vh + 1 && r.b.chips.bottom <= r.b.form.top + 1 && r.b.form.bottom <= r.b.vh + 1 && !r.b.sx, `${t}: 30 messages scroll inside the area; panel, starter row and box stay on screen; no sideways scroll`, JSON.stringify({ sc: r.b.areaScrolls, d: r.b.d.bottom, vh: r.b.vh, f: r.b.form.bottom }))
}

head('mutations: with a rule cut, the matching check fails')
for (const [name, anchor] of [
  ['[ail-1]', '[role="dialog"]:has(> header > img[src$="favicon-192.png"]) > .overflow-y-auto { flex: 0 1 auto !important; }'],
  ['[ail-3]', '[role="dialog"]:has(> header > img[src$="favicon-192.png"]) > form { margin-top: auto; }'],
]) {
  if (!CSS.includes(anchor)) { is(false, `mutation anchor missing: ${name}`); continue }
  const res = await run(CSS.replace(anchor, ''), name)
  if (name === '[ail-1]') is(res.some((r) => r.a && r.a.chips.top - r.a.lastBottom > 40), `MUTANT ${name} cut: the starter questions are back at the bottom (so the gap check can fail)`)
  else is(res.some((r) => r.a && Math.abs(r.a.form.bottom - r.a.innerBottom) > 1), `MUTANT ${name} cut: the box floats up under the starter row (so the bottom-edge check can fail)`)
}
await browser.close()
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
