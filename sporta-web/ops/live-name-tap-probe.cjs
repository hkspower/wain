// READ-ONLY rendered check of the live shop's product-name tap areas (GET only; nothing is clicked).
// For each name link, it measures how far the link still answers a hit above and below its box, so the tap height is
// the box plus those hits. Phone: at least 44px expected. Desktop: unchanged (the extension is off from 640px).
const { chromium } = require('playwright')
const cases = [[390, 844, '/shop'], [390, 844, '/shop?lang=en'], [1280, 800, '/shop']]
;(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] })
  for (const [w, h, p] of cases) {
    const c = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 500, hasTouch: w < 500 })
    const pg = await c.newPage()
    const errs = []
    pg.on('pageerror', (e) => errs.push(String(e.message).slice(0, 120)))
    await pg.goto('https://www.sporta.com.kw' + p, { waitUntil: 'networkidle', timeout: 60000 })
    await pg.waitForTimeout(1500)
    const r = await pg.evaluate(() => {
      const links = [...document.querySelectorAll('a[href*="/product/"]')].filter((a) => a.querySelector('h3'))
      const taps = links.map((a) => {
        const rc = a.getBoundingClientRect()
        const x = rc.left + rc.width / 2
        const hit = (y) => { const el = document.elementFromPoint(x, y); return !!(el && (el === a || a.contains(el))) }
        let up = 0, down = 0
        while (up < 30 && hit(rc.top - up - 1)) up++
        while (down < 30 && hit(rc.bottom + down + 1)) down++
        return Math.round(rc.height + up + down)
      })
      return { names: links.length, tapHeights: taps.slice(0, 12), docW: document.documentElement.scrollWidth, vw: innerWidth }
    })
    console.log(JSON.stringify({ w, p, ...r, pageErrors: errs.length }))
    await c.close()
  }
  await b.close()
})().catch((e) => { console.log('RENDER_FAIL ' + e.message.slice(0, 200)); process.exit(1) })
