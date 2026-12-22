// ICON DESIGN 1212 (2026-12-09, owner: "scan icons then improve design"): the four blocks of the section of that name in
// public/sporta-shadows.css, measured on the captured live client with this repo's add-ons (scripts/lib/add-to-cart-ux-live.mjs).
//
//   npm run test:icons-design-1212      (rig-free: needs the capture, SPORTA_LIVE_CAPTURE or the session scratchpad; prints a
//                                        skip and exits 0 without it)
//
// What is proved, on /shop, /checkout and /catalogue, English and Arabic, 390 and 1280 px:
//   id-1  the bag drawer's set icons sit on the box scale (14 / 16 / 18 / 20 / 22 / 24 / 26 / 28 / 32 / 36: never 13 or 15) and draw
//         the 1.5px tier at 20px and under, 1.75px from 21px up
//   id-2  the top-bar clock's face draws 1.5px on every shape
//   id-3  the checkout's done step draws the check as a background (font-size 0, a data: image), not the text glyph
//   id-4  the catalogue's own icons draw the 1.5px tier at 20px
// Then each block is CUT from the stylesheet in turn: the check it guards must turn red, or the check is not checking anything.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { serveLive, liveDir, line, PUB } from './lib/add-to-cart-ux-live.mjs'

let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 62 - t.length))}`)

if (!liveDir()) { console.log('no live capture (set SPORTA_LIVE_CAPTURE): icon design suite skipped'); process.exit(0) }

const SLUG = 'cagliari-calcio-sweatshirt-navy'
const BOX = [14, 16, 18, 20, 22, 24, 26, 28, 32, 36]
const CSS = readFileSync(join(PUB, 'sporta-shadows.css'), 'utf8')
// Remove one block of the section: from its marker to the next block's marker (or the section's end marker).
const cut = (id) => CSS.replace(new RegExp(`/\\* \\[${id}\\][\\s\\S]*?(?=/\\* \\[id-|/\\* end ICON DESIGN 1212)`), '')

async function measure({ css = {}, pages, langs, widths }) {
  const { base, close } = await serveLive({ css })
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
  const out = { drawer: [], clock: [], done: [], scat: [], errors: [] }
  try {
    for (const path of pages) for (const lang of langs) for (const width of widths) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: lang === 'ar' ? 'ar-KW' : 'en-US' })
      await ctx.addInitScript((l) => { try { localStorage.setItem('sporta_cart', l) } catch (e) {} },
        JSON.stringify([line(SLUG, 'M', 'Cagliari Calcio Sweatshirt Navy', 'سويت كاليجاري كحلي', 25, 1, 'normal')]))
      const p = await ctx.newPage()
      p.on('pageerror', (e) => out.errors.push(`${path} ${lang} ${width}: ${e.message.slice(0, 100)}`))
      const sep = path.includes('?') ? '&' : '?'
      await p.goto(`${base}${path}${lang === 'en' ? `${sep}lang=en` : ''}`, { waitUntil: 'load' })
      await p.waitForTimeout(1200)
      const m = await p.evaluate(() => {
        const cs = (el) => getComputedStyle(el)
        return {
          drawer: [...document.querySelectorAll('.campaign-cart-drawer svg.sporta-icon')].map((s) => ({ w: parseFloat(cs(s).width), stroke: parseFloat(cs(s).strokeWidth) })),
          clock: [...document.querySelectorAll('.app-header .clock svg *')].filter((el) => el.matches('circle,path,line,rect,polyline,polygon,ellipse')).map((el) => parseFloat(cs(el).strokeWidth)),
          done: [...document.querySelectorAll('.purchase-steps__number.bg-brand')].map((el) => ({ fs: cs(el).fontSize, bg: cs(el).backgroundImage })),
          scat: [...document.querySelectorAll('.scat-ic')].map((el) => parseFloat(cs(el).strokeWidth))
        }
      })
      out.drawer.push(...m.drawer.map((x) => ({ ...x, where: `${path} ${lang} ${width}` })))
      out.clock.push(...m.clock)
      out.done.push(...m.done.map((x) => ({ ...x, where: `${path} ${lang} ${width}` })))
      out.scat.push(...m.scat)
      await ctx.close()
    }
  } finally { await browser.close(); await close() }
  return out
}

// The predicates: each reads one block's outcome. Empty evidence is a failure, never a pass.
const drawerBoxOk = (o) => o.drawer.length > 0 && o.drawer.every((x) => BOX.includes(x.w))
const drawerStrokeOk = (o) => o.drawer.length > 0 && o.drawer.every((x) => Math.abs(x.stroke - (x.w <= 20 ? 1.5 : 1.75)) < 0.02)
const clockOk = (o) => o.clock.length > 0 && o.clock.every((s) => Math.abs(s - 1.5) < 0.02)
const doneOk = (o) => o.done.length > 0 && o.done.every((x) => x.fs === '0px' && x.bg.includes('data:image/svg+xml'))
const scatOk = (o) => o.scat.length > 0 && o.scat.every((s) => Math.abs(s - 1.5) < 0.02)

const ALL = { pages: ['/shop', '/checkout', '/catalogue'], langs: ['en', 'ar'], widths: [390, 1280] }

head('the shipped section: every block as designed')
const full = await measure(ALL)
is(drawerBoxOk(full), 'id-1: the bag drawer icons sit on the box scale (no 13 or 15 px box)', JSON.stringify([...new Set(full.drawer.map((x) => x.w))]))
is(drawerStrokeOk(full), 'id-1: the drawer draws 1.5px at 20px and under, 1.75px from 21px', JSON.stringify([...new Set(full.drawer.map((x) => `${x.w}/${x.stroke.toFixed(2)}`))]))
is(clockOk(full), 'id-2: the top-bar clock draws 1.5px on every shape', JSON.stringify([...new Set(full.clock)]))
is(doneOk(full), 'id-3: the checkout done step draws its check as a background, not the glyph', JSON.stringify(full.done.slice(0, 1)).slice(0, 120))
is(scatOk(full), 'id-4: the catalogue icons draw 1.5px at 20px', JSON.stringify([...new Set(full.scat)]))
is(full.errors.length === 0, 'no page error on the three pages', full.errors.slice(0, 2).join(' | '))

head('each block cut from the stylesheet turns its own checks red')
const MUTANTS = [
  ['id-1', drawerBoxOk, drawerStrokeOk, 'the drawer box scale and stroke'],
  ['id-2', clockOk, null, 'the clock stroke'],
  ['id-3', doneOk, null, 'the checkout check'],
  ['id-4', scatOk, null, 'the catalogue stroke']
]
for (const [id, pred, pred2, what] of MUTANTS) {
  const cutCss = cut(id)
  is(cutCss.length < CSS.length, `${id} is found in the stylesheet and can be cut`)
  const o = await measure({ css: { 'sporta-shadows.css': cutCss }, pages: ALL.pages, langs: ['en'], widths: [1280] })
  is(!pred(o), `cutting ${id} turns ${what} red`, `still ${pred(o) ? 'green' : 'red'}`)
  if (pred2) is(!pred2(o), `cutting ${id} turns the second check of ${what} red`, `still ${pred2(o) ? 'green' : 'red'}`)
}

console.log(`\n${pass} ok, ${fail} FAIL`)
process.exit(fail ? 1 : 0)
