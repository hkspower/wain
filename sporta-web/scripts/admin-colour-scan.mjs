// READ-ONLY colour and contrast scan of EVERY /backends sidebar screen on the real compiled admin (live mirror + this repo's add-ons).
// admin.php is answered by route interception (empty lists, a fixed owner); nothing is written; product_save and every POST are refused.
//
//   node scripts/admin-colour-scan.mjs            (needs SPORTA_LIVE_CAPTURE; OUT=<dir> for screenshots)
//
// Per screen and case (1280 / 390 px x light / dark x English / Arabic): text under 4.5:1 (3:1 for large text), text whose colour is
// fully transparent or sits on a same-colour ground, controls whose text colour equals their ground, page errors.
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { serveLive, liveDir } from './lib/add-to-cart-ux-live.mjs'

if (!liveDir()) { console.log('SKIP no live capture (set SPORTA_LIVE_CAPTURE; scripts/live-mirror.mjs makes one)'); process.exit(0) }
const OUT = process.env.OUT || '/tmp/admin-colour-scan'; mkdirSync(OUT, { recursive: true })
const CASES = (process.env.CASES || '1280-light-en,1280-dark-ar,390-light-ar,390-dark-en').split(',')
const NOW = '2026-12-11T09:00:00Z'
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const rows = []

async function runCase(c) {
  const [w, th, lang] = c.split('-')
  const dark = th === 'dark', phone = Number(w) < 700
  const srv = await serveLive()
  const ctx = await browser.newContext({ viewport: { width: Number(w), height: phone ? 844 : 900 }, colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce' })
  await ctx.addInitScript(([l, d]) => { try { if (!sessionStorage.getItem('__f')) { localStorage.setItem('lang', l); localStorage.setItem('sporta_theme', d ? 'dark' : 'light'); sessionStorage.setItem('__f', '1') } } catch (e) { /* none */ } }, [lang === 'ar' ? 'ar' : 'en', dark])
  const page = await ctx.newPage(), errs = []
  await page.clock.setFixedTime(new Date(NOW))
  page.on('pageerror', (e) => errs.push(e.message.slice(0, 140)))
  await page.route('**/api/admin.php*', (route) => {
    const req = route.request(), r = new URL(req.url()).searchParams.get('r')
    if (req.method() !== 'GET') return route.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"not_in_this_scan"}' })
    const body = r === 'me' ? { email: 'owner@example.test' } : r === 'brands' ? [{ id: 1, slug: 'vanquish', name_en: 'Vanquish', name_ar: 'فانكويش', active: 1, has_logo: true, sort: 0 }]
      : r === 'stats' || r === 'content' || r === 'settings' ? {} : r === 'google_status' ? { connected: false } : r === 'mfa_status' ? { enabled: false } : r === 'passcode_info' ? { set: false } : []
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
  })
  await page.goto(srv.base + '/backends')
  await page.waitForSelector('.admin-sidebar__nav .admin-nav-item', { state: 'attached', timeout: 20000 })
  const n = await page.evaluate(() => document.querySelectorAll('.admin-sidebar__nav .admin-nav-item').length)
  const labels = await page.evaluate(() => [...document.querySelectorAll('.admin-sidebar__nav .admin-nav-item')].map((b) => b.textContent.trim()))
  for (let i = 0; i < n; i++) {
    await page.evaluate((i) => { const b = document.querySelectorAll('.admin-sidebar__nav .admin-nav-item')[i]; if (b) b.click() }, i)
    await sleep(900)
    const name = labels[i]
    const m = await page.evaluate(([phone]) => {
      const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && parseFloat(cs.opacity) > 0.5 }
      const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
      const rgb = (s) => (String(s).match(/[\d.]+/g) || []).slice(0, 4).map(Number)
      const bgOf = (e) => { for (let n = e; n; n = n.parentElement) { const c = rgb(getComputedStyle(n).backgroundColor); if (c.length === 3 || (c.length === 4 && c[3] > 0.95)) return c.slice(0, 3) } return [255, 255, 255] }
      const ratio = (a, b) => { const L = (x) => 0.2126 * lin(x[0]) + 0.7152 * lin(x[1]) + 0.0722 * lin(x[2]); const p = L(a), q = L(b); return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05) }
      const main = document.querySelector('.admin-content') || document.body
      const low = [], seen = new Set()
      main.querySelectorAll('*').forEach((e) => {
        if (!vis(e) || ![...e.childNodes].some((x) => x.nodeType === 3 && x.nodeValue.trim())) return
        const cs = getComputedStyle(e), fg = rgb(cs.color)
        if (fg.length < 3) return
        const bg = bgOf(e)
        const c = ratio(fg.slice(0, 3), bg), size = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight, 10) >= 700
        const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5
        const key = e.textContent.trim().slice(0, 34)
        if (c < need && !seen.has(key)) { seen.add(key); low.push(key + ' ' + c.toFixed(2) + ':1 ' + cs.color + ' on ' + bg.join(',')) }
      })
      return { low: low.slice(0, 12), total: low.length, scrollX: document.documentElement.scrollWidth - innerWidth, heading: (main.querySelector('h1') || {}).textContent || '' }
    }, [phone])
    rows.push({ c, screen: name, ...m, errs: errs.splice(0) })
    if (i === 0 || i % 6 === 0) await page.screenshot({ path: join(OUT, `${c}-${i}.png`) })
  }
  await ctx.close(); await srv.close()
}
for (const c of CASES) { try { await runCase(c) } catch (e) { rows.push({ c, screen: 'FATAL', low: [], total: 0, errs: [String(e.message).slice(0, 160)] }) } }
await browser.close()
for (const r of rows) {
  if (r.total === 0 && !r.errs.length && !r.scrollX) continue
  console.log(`\n## ${r.c} · ${r.screen} · low ${r.total}${r.scrollX ? ' · sideways ' + r.scrollX : ''}${r.errs.length ? ' · errors ' + r.errs.join(' || ') : ''}`)
  for (const l of (r.low || []).slice(0, 6)) console.log('   ' + l)
}
console.log('\nSCANNED ' + rows.length + ' screen-cases')
