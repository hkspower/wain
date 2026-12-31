// READ-ONLY rendered review of the live shop (/shop) and one product page (GET only; nothing is clicked or added to the bag).
const { chromium } = require('playwright')
const cases = [
  [390, 844, '/shop'], [390, 844, '/shop?lang=en'], [1280, 800, '/shop'], [1280, 800, '/shop?lang=en'],
  [390, 844, '/product/sculpt-top-black'], [1280, 800, '/product/sculpt-top-black?lang=en'],
]
;(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] })
  for (const [w, h, p] of cases) {
    const c = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 500, hasTouch: w < 500 })
    const pg = await c.newPage()
    const errs = []
    pg.on('pageerror', (e) => errs.push(String(e.message).slice(0, 120)))
    const bad = []
    pg.on('response', (r) => { if (r.status() >= 400) bad.push(r.status() + ' ' + new URL(r.url()).pathname.slice(0, 60)) })
    await pg.goto('https://www.sporta.com.kw' + p, { waitUntil: 'networkidle', timeout: 60000 })
    await pg.waitForTimeout(1500)
    const r = await pg.evaluate(() => {
      const vis = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
      const imgs = [...document.images]
      const broken = imgs.filter((i) => i.complete && i.naturalWidth === 0 && vis(i)).length
      const smallTargets = [...document.querySelectorAll('a,button')].filter((el) => vis(el) && (el.getBoundingClientRect().height < 40 || el.getBoundingClientRect().width < 40)).map((el) => (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30)).filter(Boolean)
      const cards = [...document.querySelectorAll('a[href*="/product/"]')].filter(vis)
      const cardH = cards.map((a) => Math.round(a.getBoundingClientRect().height))
      const names = cards.map((a) => a.textContent.trim().slice(0, 40))
      return { h1: (document.querySelector('h1') || {}).textContent?.slice(0, 50), cards: cards.length, cardHeights: [...new Set(cardH)].slice(0, 6), sampleNames: names.slice(0, 3), brokenImages: broken, smallTargets: smallTargets.slice(0, 8), smallTargetCount: smallTargets.length, docW: document.documentElement.scrollWidth, vw: innerWidth }
    })
    console.log(JSON.stringify({ w, p, ...r, pageErrors: errs.length, errors: errs.slice(0, 2), http4xx: bad.slice(0, 4) }))
    await c.close()
  }
  await b.close()
})().catch((e) => { console.log('RENDER_FAIL ' + e.message.slice(0, 200)); process.exit(1) })
