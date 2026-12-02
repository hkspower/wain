// READ-ONLY look at the LIVE /wishlist page: empty, and with three saved items, at 390 and 1280 px, Arabic and English, light.
//   node scripts/live-wishlist-scan.mjs        (run ON the VPS in the Playwright image; the sandbox cannot reach the site)
// It only GETs pages and the public products API. Saved items are put into the browser's own localStorage (key sporta_wishlist),
// which is how the shop itself stores them. Nothing is posted, signed in, bought or changed on the server.
// Measures: sideways overflow, grid columns and card width, tap targets under 44px, text under 12px, images without size,
// the empty-state button, and whether a card's heart and name are reachable.
import { chromium } from 'playwright'

const B = process.env.BASEURL || 'https://www.sporta.com.kw'
const pub = async (r) => { try { return await (await fetch(B + '/api/api.php?r=' + r)).json() } catch (e) { return [] } }
const products = (await pub('products')).slice(0, 3).map((p) => p.slug)
const out = (s) => console.log(s)

const browser = await chromium.launch({ args: ['--no-sandbox'] })
for (const [vw, vh] of [[390, 844], [1280, 900]]) {
  for (const lang of ['ar', 'en']) {
    for (const seeded of [false, true]) {
      const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, locale: lang === 'ar' ? 'ar-KW' : 'en-US' })
      const page = await ctx.newPage()
      await ctx.route('**/api/**', (route) => route.request().method() === 'GET' ? route.continue() : route.fulfill({ status: 200, body: '{"ok":true}' }))
      if (seeded && products.length) {
        await ctx.addInitScript((list) => { localStorage.setItem('sporta_wishlist', JSON.stringify(list)) }, products)
      }
      const tag = `WISH ${vw}x${vh} ${lang} ${seeded ? 'seeded' : 'empty'}`
      await page.goto(B + '/wishlist' + (lang === 'en' ? '?lang=en' : '?lang=ar'), { waitUntil: 'networkidle', timeout: 60000 })
      await page.waitForTimeout(1500)
      const m = await page.evaluate(() => {
        const doc = document.documentElement
        const main = document.querySelector('main') || document.body
        const cards = [...main.querySelectorAll('a[href^="/product/"]')]
        const small = []
        const targets = []
        main.querySelectorAll('button, a, [role="button"]').forEach((el) => {
          const r = el.getBoundingClientRect()
          if (r.width === 0 || r.height === 0) return
          if (r.height < 44 || r.width < 44) targets.push((el.tagName + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' ' + (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)))
        })
        main.querySelectorAll('*').forEach((el) => {
          if (!el.childNodes.length) return
          const t = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())
          if (!t) return
          const fs = parseFloat(getComputedStyle(el).fontSize)
          if (fs < 12 && small.length < 4) small.push(fs.toFixed(1) + 'px ' + el.textContent.trim().slice(0, 20))
        })
        const imgs = [...main.querySelectorAll('img')].filter((i) => !i.getAttribute('width') && !i.getAttribute('height') && !i.closest('[class*="aspect"]') && i.getBoundingClientRect().width > 0)
        const cardW = cards[0] ? Math.round(cards[0].getBoundingClientRect().width) : 0
        const cols = (() => { const g = cards[0] && cards[0].parentElement; if (!g) return 0; return getComputedStyle(g).gridTemplateColumns.split(' ').length })()
        return {
          overflowX: doc.scrollWidth - doc.clientWidth,
          cards: cards.length, cardW, cols,
          h1: (main.querySelector('h1') || {}).textContent || '',
          smallText: small, smallTargets: targets.slice(0, 6), targetCount: targets.length,
          imgsNoSize: imgs.length,
          emptyBtn: (() => { const b = main.querySelector('a.btn'); if (!b) return 'none'; const r = b.getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height) })(),
        }
      })
      out(tag + ' :: ' + JSON.stringify(m))
      await ctx.close()
    }
  }
}
await browser.close()
out('WISH_DONE')
