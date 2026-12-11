// HERO SLIM 1211 (public/boot.js heroSizes; owner, 2026-12-11: "fix main hero slides too bulky").
//
//   npm run test:hero-slim-1211      (rig-free; needs the capture of the live storefront, SPORTA_LIVE_CAPTURE=<dir>; without it: SKIP, exit 0)
//
// The home hero was 540 px on a phone (64% of an 844 px screen) and 640 px on a desktop. On the captured storefront, ar + en, 390 and 1280 px,
// for each saved slider size (the admin's setting, kept in localStorage.sporta_hero_size):
//   [hs-1] short = 340 / 400 px (a desktop's is as tall as its copy needs, up to 440), tall (and no saved size) = 440 / 520 px, phone / desktop: the hero box measures exactly that
//   [hs-2] the order short < tall < full holds, so the setting still means what it says; "full" is capped: 560 px on a phone, 640 px on a desktop
//          (it was 85svh = 717 px on an 844 px phone: the live setting of 2026-12-11, so a returning visitor saw it)
//   [hs-3] the default hero leaves the brand strip and the first category tile starting on a phone's first screen (below 844 px)
//   [hs-4] no sideways scroll, and the copy (title, subtitle, button) is inside the hero box
// MUTATION: the old sizes put back: [hs-1] fails.
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { PUB, serveLive, liveDir } from './lib/add-to-cart-ux-live.mjs'

if (!liveDir()) { console.log('SKIP: no capture of the live storefront on this machine (set SPORTA_LIVE_CAPTURE=<dir>); nothing was measured'); process.exit(0) }
const CHROME = process.env.CHROMIUM_PATH || (existsSync('/opt/pw-browsers/chromium-1243/chrome-linux64/chrome') ? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' : '/opt/pw-browsers/chromium')
const BOOT = readFileSync(join(PUB, 'boot.js'), 'utf8')
const NEW = "short: ['340px', '400px'], tall: ['440px', '520px'], full: ['min(85svh, 560px)', 'min(90svh, 640px)']", OLD = "short: ['400px', '460px'], tall: ['540px', '640px'], full: ['85svh', '90svh']"
if (!BOOT.includes(NEW)) { console.log('FAIL the HERO SLIM 1211 sizes are not in public/boot.js'); process.exit(1) }
let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 70 - t.length))}`)
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })

const measure = async (srv, { w, h, lang, size }) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' })
  await ctx.addInitScript(([l, sz]) => { try { localStorage.setItem('lang', l); if (sz) localStorage.setItem('sporta_hero_size', sz) } catch (e) { /* none */ } }, [lang, size])
  const p = await ctx.newPage(); await p.goto(srv.base + '/', { waitUntil: 'load' })
  await p.waitForSelector('.campaign-photo-hero', { timeout: 15000 }); await p.waitForTimeout(1200)
  const m = await p.evaluate(() => {
    const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { y: b.y, h: b.height, bottom: b.bottom } }
    const hero = r('.campaign-photo-hero'), parts = ['.campaign-hero-title', '.campaign-hero-sub', '.campaign-hero-cta'].map(r)
    const tile = r('.home-category-grid > *'), strip = r('.brand-bar')
    return { hero, inside: parts.every((x) => x && x.y >= hero.y - 1 && x.bottom <= hero.bottom + 1), tileY: tile && tile.y, stripY: strip && strip.y, sx: document.documentElement.scrollWidth > innerWidth }
  })
  await ctx.close(); return m
}
const run = async (boot) => {
  const srv = await serveLive({ js: { 'boot.js': boot } }); const out = {}
  try { for (const [w, h] of [[390, 844], [1280, 900]]) for (const lang of ['ar', 'en']) for (const size of ['short', 'tall', '', 'full']) out[`${w}|${lang}|${size}`] = await measure(srv, { w, h, lang, size }) } finally { await srv.close() }
  return out
}
head('the real file')
{
  const res = await run(BOOT)
  for (const lang of ['ar', 'en']) for (const [w] of [[390], [1280]]) {
    const ph = w === 390, g = (s) => res[`${w}|${lang}|${s}`], t = `${lang} ${w}px`
    // a desktop's short hero is as tall as its copy block needs (415-430 px: the title, subtitle and button are taller than the 400 px floor)
    const sh = Math.round(g('short').hero.h)
    is((ph ? sh === 340 : sh >= 400 && sh <= 440) && Math.round(g('tall').hero.h) === (ph ? 440 : 520) && Math.round(g('').hero.h) === (ph ? 440 : 520), `${t}: short ${ph ? '340' : '400 (or what its copy needs, up to 440)'}, tall and the default ${ph ? 440 : 520} px`, [g('short').hero.h, g('tall').hero.h, g('').hero.h].map(Math.round).join(' / '))
    is(Math.round(g('full').hero.h) === (ph ? 560 : 640), `${t}: "full" is capped at ${ph ? 560 : 640} px`, String(Math.round(g('full').hero.h)))
    is(g('short').hero.h < g('tall').hero.h && g('tall').hero.h < g('full').hero.h, `${t}: short < tall < full`, [g('short').hero.h, g('tall').hero.h, g('full').hero.h].map(Math.round).join(' / '))
    is(!g('').sx && g('').inside && g('short').inside && g('tall').inside, `${t}: no sideways scroll, the copy is inside the hero`)
    if (ph) is(g('').stripY + 40 < 844 && g('').tileY < 844 + 100, `${t}: the brand strip and the first tile begin on the first screen`, `strip ${Math.round(g('').stripY)} tile ${Math.round(g('').tileY)}`)
  }
}
head('mutation: the old sizes put back')
{
  const res = await run(BOOT.replace(NEW, OLD))
  is(Math.round(res['390|ar|'].hero.h) === 540 && Math.round(res['1280|ar|'].hero.h) === 640 && Math.round(res['390|ar|full'].hero.h) > 600, 'MUTANT the old sizes: the default hero is 540 / 640 px and "full" is over 600 px on a phone again (so the size checks can fail)', [res['390|ar|'].hero.h, res['1280|ar|'].hero.h, res['390|ar|full'].hero.h].map(Math.round).join(' / '))
}
await browser.close()
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
