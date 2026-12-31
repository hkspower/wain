// READ-ONLY rendered check of the live Contact page (GET only; nothing is clicked or submitted).
const { chromium } = require('playwright')
const cases = [[390, 844, '/contact'], [390, 844, '/contact?lang=en'], [1280, 800, '/contact?lang=en']]
;(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] })
  for (const [w, h, p] of cases) {
    const c = await b.newContext({ viewport: { width: w, height: h }, isMobile: w < 500, hasTouch: w < 500 })
    const pg = await c.newPage()
    const errs = []
    pg.on('pageerror', (e) => errs.push(String(e.message).slice(0, 120)))
    await pg.goto('https://www.sporta.com.kw' + p, { waitUntil: 'networkidle', timeout: 60000 })
    await pg.waitForTimeout(1500)
    const r = await pg.evaluate(() => ({
      h1: (document.querySelector('h1') || {}).textContent?.slice(0, 40),
      cards: [...document.querySelectorAll('.contact-card')].map((a) => ({ href: a.getAttribute('href'), h: Math.round(a.getBoundingClientRect().height) })),
      docW: document.documentElement.scrollWidth, vw: innerWidth,
    }))
    console.log(JSON.stringify({ w, p, ...r, pageErrors: errs.length }))
    await c.close()
  }
  await b.close()
})().catch((e) => { console.log('RENDER_FAIL ' + e.message.slice(0, 200)); process.exit(1) })
