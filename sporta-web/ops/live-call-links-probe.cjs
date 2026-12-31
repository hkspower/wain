// READ-ONLY check of every call link on the live shop (GET only; no link is followed).
const { chromium } = require('playwright')
const pages = ['/', '/contact', '/shop', '/about', '/returns']
;(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] })
  for (const p of pages) {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
    const pg = await c.newPage()
    await pg.goto('https://www.sporta.com.kw' + p, { waitUntil: 'networkidle', timeout: 60000 })
    await pg.waitForTimeout(1200)
    const r = await pg.evaluate(() => [...document.querySelectorAll('a[href^="tel:"]')].map((a) => {
      const rc = a.getBoundingClientRect()
      return { href: a.getAttribute('href'), text: a.textContent.trim().slice(0, 40), visible: rc.width > 0 && rc.height > 0, h: Math.round(rc.height) }
    }))
    console.log(JSON.stringify({ p, count: r.length, links: r }))
    await c.close()
  }
  await b.close()
})().catch((e) => { console.log('RENDER_FAIL ' + e.message.slice(0, 200)); process.exit(1) })
