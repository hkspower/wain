// READ-ONLY rendered check of the live Sporta AI page (GET only; no question is sent, nothing is typed or submitted).
// Measures the starter chips' heights (they must be equal per row) and the horizontal overflow at a phone and a desktop width.
const { chromium } = require('playwright')
const cases = [[390, 844, '/ai'], [390, 844, '/ai?lang=en'], [1280, 800, '/ai?lang=en']]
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
      const chips = [...document.querySelectorAll('button')]
        .filter((b) => b.className.includes('rounded-xl') && b.className.includes('border-slate-300'))
        .map((b) => Math.round(b.getBoundingClientRect().height))
      return { chips, docW: document.documentElement.scrollWidth, vw: innerWidth }
    })
    console.log(JSON.stringify({ w, p, ...r, pageErrors: errs.length }))
    await c.close()
  }
  await b.close()
})().catch((e) => { console.log('RENDER_FAIL ' + e.message.slice(0, 200)); process.exit(1) })
