// READ-ONLY. Measures layout shift on the LIVE /shop pages (phone and desktop, Arabic) and names the
// elements that moved, so a fix can target the real cause. Loads pages and reads them; clicks nothing.
//   BASE=https://www.sporta.com.kw node scripts/shop-cls-probe.mjs      (run on the VPS in the Playwright image)
import { chromium } from 'playwright'
const B = process.env.BASE || 'https://www.sporta.com.kw'
const PAGES = ['/shop', '/shop?category=men', '/shop?category=accessories']
const b = await chromium.launch({ args: ['--no-sandbox'] })
for (const path of PAGES) {
  for (const [label, vp, mobile] of [['phone', { width: 390, height: 844 }, true], ['desk', { width: 1280, height: 900 }, false]]) {
    const ctx = await b.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile, locale: 'ar-KW' })
    const p = await ctx.newPage()
    await p.addInitScript(() => {
      window.__shifts = []
      const short = (n) => {
        if (!n || !n.tagName) return '?'
        const c = typeof n.className === 'string' ? n.className.split(' ').filter(Boolean).slice(0, 3).join('.') : ''
        return n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + (c ? '.' + c : '')
      }
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) {
          if (e.hadRecentInput) continue
          window.__shifts.push({ v: e.value, t: Math.round(e.startTime), src: (e.sources || []).map((s) =>
            short(s.node) + ' y ' + Math.round(s.previousRect.top) + '->' + Math.round(s.currentRect.top) +
            ' h ' + Math.round(s.previousRect.height) + '->' + Math.round(s.currentRect.height)) })
        }
      }).observe({ type: 'layout-shift', buffered: true })
    })
    await p.goto(B + path, { waitUntil: 'load', timeout: 60000 })
    await p.waitForTimeout(4000)
    const r = await p.evaluate(() => ({ total: window.__shifts.reduce((a, s) => a + s.v, 0),
      top: window.__shifts.slice().sort((a, b) => b.v - a.v).slice(0, 4).map((s) => ({ v: +s.v.toFixed(3), t: s.t, src: s.src.slice(0, 4) })) }))
    console.log(`${path} ${label} cls ${r.total.toFixed(3)}`)
    for (const s of r.top) console.log('   ' + s.v + ' @' + s.t + 'ms ' + s.src.join(' | '))
    await ctx.close()
  }
}
await b.close()
