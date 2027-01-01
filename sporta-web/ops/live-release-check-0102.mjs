// Read-only check of the live shop after the storefront release of 2027-01-01 (commit 06121df3): filtered shop addresses are noindex,
// /shop itself is indexable, the shop renders at phone and desktop width in both languages with no page error or sideways scroll, and
// brand names on the product cards are English. GET only: no sign-in, no bag, no order, no question to Sporta AI.
//   BASE=https://www.sporta.com.kw (default)
const BASE = process.env.BASE || 'https://www.sporta.com.kw'
const { chromium } = require('playwright')
const results = []
const ok = (cond, name, detail = '') => { results.push([cond ? 'ok  ' : 'FAIL', name, detail]) }

;(async () => {
  const browser = await chromium.launch()
  try {
    for (const [lang, q] of [['ar', ''], ['en', '&lang=en']]) {
      for (const [w, h] of [[390, 844], [1280, 860]]) {
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 700, hasTouch: w < 700, locale: lang === 'en' ? 'en-GB' : 'ar-KW' })
        const page = await ctx.newPage()
        const errors = []
        page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)))
        await page.goto(`${BASE}/shop?x=1${q}`, { waitUntil: 'networkidle', timeout: 60000 }).catch((e) => errors.push('goto ' + e.message.slice(0, 80)))
        await page.waitForTimeout(800)
        const m = await page.evaluate(() => ({
          robots: document.querySelector('meta[name="robots"]')?.getAttribute('content') || '',
          over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          cards: document.querySelectorAll('main a[href^="/product/"]').length,
          brandText: [...document.querySelectorAll('main a[href^="/product/"]')].map((a) => a.textContent).join(' '),
        }))
        ok(/index/.test(m.robots) && !/noindex/.test(m.robots), `/shop ${lang} ${w}: indexable`, m.robots)
        ok(m.over === 0, `/shop ${lang} ${w}: no sideways scroll`, String(m.over))
        ok(m.cards > 0, `/shop ${lang} ${w}: products listed`, String(m.cards))
        ok(errors.length === 0, `/shop ${lang} ${w}: no page error`, errors.join(' | '))
        if (lang === 'en') ok(!/[\u0600-\u06FF]{2,}/.test(m.brandText.split(/NEW|Sold out|Add to bag/)[0] || ''), `/shop en ${w}: card names are not Arabic`, '')
        for (const f of ['category=men', 'q=hoodie', 'sale=1', 'brand=vanquish']) {
          const fp = await ctx.newPage()
          await fp.goto(`${BASE}/shop?${f}${q}`, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => {})
          await fp.waitForTimeout(500)
          const r = await fp.evaluate(() => document.querySelector('meta[name="robots"]')?.getAttribute('content') || '')
          const can = await fp.evaluate(() => !!document.querySelector('link[rel="canonical"]'))
          ok(/noindex/.test(r) && !can, `/shop?${f} ${lang} ${w}: noindex, no canonical`, r)
          await fp.close()
        }
        await ctx.close()
      }
    }
  } finally {
    await browser.close()
  }
  const fails = results.filter((r) => r[0] === 'FAIL').length
  for (const r of results) console.log(r.join('  '), r[2] ? '— ' + r[2].slice(0, 160) : '')
  console.log(`\n${results.length - fails} ok, ${fails} FAIL`)
  process.exit(fails ? 1 : 0)
})().catch((e) => { console.log('ERR', e.message.slice(0, 300)); process.exit(1) })
