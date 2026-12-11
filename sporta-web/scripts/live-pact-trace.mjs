// Read-only timeline of the PRODUCT ACTIONS row (sporta-features.js, PRODUCT ACTIONS 1120 / 1213) while a product page loads.
//
// For each run it records, in page time: every time the row is added to or removed from the document; every frame in which the row's
// box, the reassurance list above it or the title changed (sync() draws the row only while the list and the title are in the summary,
// and removes it when they are not); and every layout shift above 0.002 with the nodes that moved. Nothing is clicked, typed, submitted
// or signed in: it loads the product page and reads.
//
// Usage: node scripts/live-pact-trace.mjs [slug:lang:width ...]
//   default runs: denver-nuggets-cap-navy:en:768, cagliari-calcio-sweatshirt-navy:en:768, denver-nuggets-cap-navy:ar:390
//   BASE=https://www.sporta.com.kw (the default), or the address of a local copy of the build
//   CHROMIUM_PATH=... for a local Chromium binary (optional)
// Prints one summary line per run (rows added and removed, shifts, frames with no list or no title), then the timeline (70 lines a run).
import { chromium } from 'playwright'

const B = (process.env.BASE || 'https://www.sporta.com.kw').replace(/\/$/, '')
const argv = process.argv.slice(2)
const DEFAULT_RUNS = ['denver-nuggets-cap-navy:en:768', 'cagliari-calcio-sweatshirt-navy:en:768', 'denver-nuggets-cap-navy:ar:390']
const runs = (argv.length ? argv : DEFAULT_RUNS).map((s) => {
  const [slug, lang, width] = s.split(':')
  return { slug, lang: lang === 'ar' ? 'ar' : 'en', width: Number(width) || 768 }
})

// Runs inside the page before the app starts. Keeps its log in window.__pact.
function instrument(lang) {
  try {
    localStorage.setItem('lang', lang)
    localStorage.setItem('sporta_theme', 'light')
    localStorage.setItem('sporta_theme_explicit', '1')
  } catch (e) { /* storage refused: the page still loads in its default look */ }
  window.__pact = { log: [], adds: 0, removes: 0, shifts: 0 }
  const now = () => Math.round(performance.now())
  const put = (s) => { if (window.__pact.log.length < 3000) window.__pact.log.push(now() + ' ' + s) }
  const short = (n) => {
    if (!n || n.nodeType !== 1) return '?'
    const c = typeof n.className === 'string' && n.className ? '.' + n.className.trim().split(/\s+/)[0] : ''
    return n.nodeName.toLowerCase() + c
  }
  const isRow = (n) => !!n && n.nodeType === 1 && (n.matches('.sporta-pact') || !!n.querySelector('.sporta-pact'))
  // Document-level, so it sees the row however the app inserts or replaces the summary around it.
  new MutationObserver((muts) => {
    for (const m of muts) {
      for (const n of m.addedNodes) if (isRow(n)) { window.__pact.adds++; put('ADD row into ' + short(m.target)) }
      for (const n of m.removedNodes) if (isRow(n)) { window.__pact.removes++; put('REMOVE row from ' + short(m.target)) }
    }
  }).observe(document, { childList: true, subtree: true })
  // One line whenever the row's box, the list above it or the title changes (read before each paint).
  let last = ''
  const frame = () => {
    try {
      const summary = '.catalog-product-page .catalog-product-summary'
      const box = document.querySelector('.sporta-pact')
      const r = box ? box.getBoundingClientRect() : null
      const list = !!document.querySelector(summary + ' > .catalog-product-reassurance')
      const title = !!document.querySelector(summary + ' .catalog-product-title')
      const key = (box ? 'row y' + Math.round(r.y) + ' h' + Math.round(r.height) + (box.isConnected ? '' : ' DETACHED') : 'no row') +
        ' | list ' + (list ? 'yes' : 'NO') + ' | title ' + (title ? 'yes' : 'NO')
      if (key !== last) { put('frame ' + key); last = key }
    } catch (e) { /* the page is mid-change: try the next frame */ }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.hadRecentInput || e.value <= 0.002) continue
        window.__pact.shifts++
        const src = (e.sources || []).map((s) => short(s.node) + ' y' + Math.round((s.previousRect || {}).y || 0) + '>' + Math.round((s.currentRect || {}).y || 0)).join(' | ')
        put('SHIFT ' + e.value.toFixed(4) + ' ' + src)
      }
    }).observe({ type: 'layout-shift', buffered: true })
  } catch (e) { /* no layout-shift API in this browser */ }
}

const browser = await chromium.launch({ args: ['--no-sandbox'], ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) })
try {
  for (const run of runs) {
    const ctx = await browser.newContext({ viewport: { width: run.width, height: 1000 } })
    try {
      await ctx.addInitScript(instrument, run.lang)
      const page = await ctx.newPage()
      await page.goto(B + '/product/' + run.slug, { waitUntil: 'load', timeout: 60000 })
      await page.waitForSelector('.catalog-product-page', { timeout: 40000 }).catch(() => {})
      await page.waitForTimeout(4000)
      const out = await page.evaluate(() => window.__pact || { log: [], adds: 0, removes: 0, shifts: 0 })
      const frames = out.log.filter((l) => l.indexOf(' frame ') >= 0)
      const noList = frames.filter((l) => / list NO/.test(l)).length
      const noTitle = frames.filter((l) => / title NO/.test(l)).length
      const noRow = frames.filter((l) => /no row/.test(l)).length
      console.log('== ' + run.slug + ' ' + run.width + ' ' + run.lang + ': row added ' + out.adds + ', removed ' + out.removes +
        ', shifts over 0.002: ' + out.shifts + ', changes with no list: ' + noList + ', with no title: ' + noTitle + ', with no row: ' + noRow)
      for (const l of out.log.slice(0, 70)) console.log('  ' + l.slice(0, 260))
      if (out.log.length > 70) console.log('  ... ' + (out.log.length - 70) + ' more lines')
    } catch (e) {
      console.log('== ' + run.slug + ' ' + run.width + ' ' + run.lang + ': FAILED ' + String(e && e.message || e).slice(0, 200))
    } finally {
      await ctx.close()
    }
  }
} finally {
  await browser.close()
}
console.log('TRACE_DONE')
