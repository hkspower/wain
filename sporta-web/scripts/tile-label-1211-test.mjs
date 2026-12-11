// TILE LABEL 1211 of public/sporta-cat-tiles.css (owner, 2026-12-11: "improve catogries layout ux ui css").
//
//   npm run test:tile-label-1211      (rig-free; needs the capture of the live storefront, SPORTA_LIVE_CAPTURE=<dir>; without it: SKIP, exit 0)
//
// The home category tiles' orange kicker was 12px text straight on the photo. On the captured home page, ar + en, 390 and 1280 px, with the
// kicker's text hidden and the pixels behind its box sampled (95th percentile of their luminance):
//   [tl-1] the kicker's orange reads at least 4.5:1 against what is behind it, on every tile (it read 1.0-3.0:1 on three phone tiles before)
//   [tl-2] the title reads at least 4.5:1 and the brief at least 4.5:1 (nothing here made them worse)
//   [tl-3] on a phone the label is centred on the title's axis (within 2px); on a desktop it is drawn on the tiles that carry one
//   [tl-4] the tiles keep their height (197px at 390, all four equal) and nothing scrolls sideways
// MUTATION: the section cut: [tl-1] fails; the phone rule cut: [tl-3] fails.
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { PUB, serveLive, liveDir } from './lib/add-to-cart-ux-live.mjs'

if (!liveDir()) { console.log('SKIP: no capture of the live storefront on this machine (set SPORTA_LIVE_CAPTURE=<dir>); nothing was measured'); process.exit(0) }
const CHROME = process.env.CHROMIUM_PATH || (existsSync('/opt/pw-browsers/chromium-1243/chrome-linux64/chrome') ? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' : '/opt/pw-browsers/chromium')
const F = 'sporta-cat-tiles.css'
const CSS = readFileSync(join(PUB, F), 'utf8')
const START = CSS.indexOf('/* ==== TILE LABEL 1211')
if (START < 0) { console.log('FAIL the TILE LABEL 1211 section is missing'); process.exit(1) }
let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 70 - t.length))}`)
const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })
const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
const L = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
const dec = await (await browser.newContext()).newPage()
const HIDE = ':root:root .storefront-root .home-category-grid .campaign-category :is(.campaign-category__kicker,.campaign-category__badge,.campaign-category__brief,.campaign-category__title){color:transparent!important;text-shadow:none!important;-webkit-text-fill-color:transparent!important}:root:root .storefront-root .home-category-grid .campaign-category :is(.campaign-category__kicker,.campaign-category__badge)::after{background:transparent!important}'

const measure = async (srv, w, h, lang) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' })
  await ctx.addInitScript((l) => { try { localStorage.setItem('lang', l) } catch (e) { /* no storage */ } }, lang)
  const p = await ctx.newPage(); await p.goto(srv.base + '/', { waitUntil: 'load' })
  await p.waitForSelector('.home-category-grid', { timeout: 15000 }); await p.waitForTimeout(1500)
  const geo = await p.evaluate(() => [...document.querySelectorAll('.home-category-grid > *')].map((t) => {
    const r = t.getBoundingClientRect(), lab = t.querySelector('.campaign-category__kicker') || t.querySelector('.campaign-category__badge'), ti = t.querySelector('.campaign-category__title')
    const c = (e) => { const b = e.getBoundingClientRect(); return b.x - r.x + b.width / 2 }
    return { h: Math.round(r.height), tileW: r.width, labelC: lab ? c(lab) : null, titleC: ti ? c(ti) : null, labelX: lab ? lab.getBoundingClientRect().x - r.x : null, labelR: lab ? lab.getBoundingClientRect().right - r.x : null }
  }))
  const sx = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  await p.addStyleTag({ content: HIDE })
  const rows = []
  for (const t of await p.$$('.home-category-grid > *')) {
    await t.scrollIntoViewIfNeeded(); await p.waitForTimeout(250)
    const boxes = await t.evaluate((el) => { const r = el.getBoundingClientRect(); const q = (s) => { const e = el.querySelector(s); if (!e) return null; const rg = document.createRange(); rg.selectNodeContents(e); const tb = rg.getBoundingClientRect(); return [tb.x - r.x, tb.y - r.y, tb.width, tb.height] }; return { kicker: q('.campaign-category__kicker') || q('.campaign-category__badge'), title: q('.campaign-category__title'), brief: q('.campaign-category__brief') } })
    const shot = (await t.screenshot()).toString('base64')
    const px = await dec.evaluate(async ({ shot, boxes }) => { const img = new Image(); img.src = 'data:image/png;base64,' + shot; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); const o = {}; for (const [k, bx] of Object.entries(boxes)) { if (!bx) continue; const [x, y, ww, hh] = bx.map((v) => Math.max(0, Math.round(v))); const d = g.getImageData(x, y, Math.max(1, Math.min(ww, img.width - x)), Math.max(1, Math.min(hh, img.height - y))).data; const ls = []; for (let i = 0; i < d.length; i += 4) ls.push([d[i], d[i + 1], d[i + 2]]); o[k] = ls } return o }, { shot, boxes })
    const row = {}
    for (const [k, arr] of Object.entries(px)) { const lums = arr.map((a) => L(...a)).sort((x, y) => x - y); const p95 = lums[Math.floor(lums.length * 0.95)]; row[k] = ratio(k === 'kicker' ? L(255, 123, 23) : k === 'brief' ? L(201, 202, 205) : 1, p95) }
    rows.push(row)
  }
  await ctx.close(); return { geo, rows, sx }
}
const CASES = [[390, 844], [1280, 900]]
const run = async (css) => {
  const srv = await serveLive({ css: { [F]: css } }); const res = []
  try { for (const [w, h] of CASES) for (const lang of ['ar', 'en']) res.push({ w, lang, ...(await measure(srv, w, h, lang)) }) } finally { await srv.close() }
  return res
}

head('the real file')
for (const r of await run(CSS)) {
  const t = `${r.lang} ${r.w}px`
  is(r.rows.every((x) => x.kicker >= 4.5), `${t}: the kicker reads at least 4.5:1 on every tile`, r.rows.map((x) => x.kicker.toFixed(1)).join(' '))
  is(r.rows.every((x) => (x.title || 99) >= 4.5 && (x.brief || 99) >= 4.5), `${t}: the title and the brief read at least 4.5:1`, r.rows.map((x) => `${(x.title || 0).toFixed(1)}/${(x.brief || 0).toFixed(1)}`).join(' '))
  if (r.w < 768) is(r.geo.every((g) => g.labelC == null || Math.abs(g.labelC - g.titleC) <= 2), `${t}: the label is centred on the title's axis`, r.geo.map((g) => (g.labelC - g.titleC).toFixed(1)).join(' '))
  else is(r.geo.filter((g) => g.labelX != null).length >= 3, `${t}: the label is drawn on the tiles that have one`)
  is(!r.sx && new Set(r.geo.map((g) => g.h)).size === 1 && (r.w >= 768 || r.geo[0].h <= 200), `${t}: the tiles are equal and keep their height, no sideways scroll`, JSON.stringify(r.geo.map((g) => g.h)))
}

head('mutations: with the section cut, the matching check fails')
{
  const noSection = CSS.slice(0, START)
  const a = await run(noSection)
  is(a.some((r) => r.rows.some((x) => x.kicker < 4.5)), 'MUTANT section cut: a kicker is back under 4.5:1 (so the contrast check can fail)')
  const PH = CSS.indexOf('/* a phone\'s copy block is centred'), PE = CSS.indexOf('/* ==== end TILE LABEL 1211 */')
  if (PH < 0 || PE < 0) is(false, 'mutation anchor missing: the phone rule')
  else {
    const b = await run(CSS.slice(0, PH) + CSS.slice(PE))
    is(b.filter((r) => r.w < 768).some((r) => r.geo.some((g) => g.labelC != null && Math.abs(g.labelC - g.titleC) > 2)), 'MUTANT phone rule cut: the label is off the title\'s axis (so the centring check can fail)')
  }
}
await browser.close()
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
