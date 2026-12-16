// READ-ONLY: the layout shifts of a few LIVE pages, with the element that moved and how far. Loads and reads; clicks nothing.
// Run on the VPS in the Playwright image (see live-site-scan.mjs). One line per shift, the 300-entry job log is plenty.
import { chromium } from 'playwright'
const B = process.env.BASE || 'https://www.sporta.com.kw'
const b = await chromium.launch()
for (const path of ['/', '/shop', '/shop?category=men']) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage()
  await p.addInitScript(() => {
    window.__ls = []
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) if (!e.hadRecentInput) {
        window.__ls.push({ v: +e.value.toFixed(4), t: Math.round(e.startTime), s: (e.sources || []).map((x) => { const n = x.node; return (n ? (n.tagName || '') + '.' + String(n.className || '').slice(0, 40) : '?') + ' ' + Math.round(x.previousRect.y) + '->' + Math.round(x.currentRect.y) + ' h' + Math.round(x.currentRect.height) }) })
      }
    }).observe({ type: 'layout-shift', buffered: true })
  })
  await p.goto(B + path, { waitUntil: 'networkidle' }).catch(() => {})
  await p.waitForTimeout(2500)
  const ls = await p.evaluate(() => window.__ls || [])
  console.log('PAGE ' + path + ' total ' + ls.reduce((a, x) => a + x.v, 0).toFixed(3) + ' shifts ' + ls.length)
  for (const x of ls.slice(0, 8)) console.log('  ' + x.v + ' @' + x.t + 'ms ' + x.s.slice(0, 3).join(' | '))
  await ctx.close()
}
await b.close()
