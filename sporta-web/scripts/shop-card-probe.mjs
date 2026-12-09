// READ-ONLY. For the first product cards on the LIVE /shop (phone, Arabic): the size of each card and of its photo frame
// at the first paint and after the photos have loaded, and how the frame is sized (aspect ratio, img loading, skeleton).
//   BASE=https://www.sporta.com.kw node scripts/shop-card-probe.mjs      (run on the VPS in the Playwright image)
import { chromium } from 'playwright'
const B = process.env.BASE || 'https://www.sporta.com.kw'
const b = await chromium.launch({ args: ['--no-sandbox'] })
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' })
const p = await ctx.newPage()
await p.goto(B + '/shop', { waitUntil: 'domcontentloaded', timeout: 60000 })
const snap = (label) => p.evaluate((label) => {
  const cards = [...document.querySelectorAll('.storefront-root .product-grid-card')].slice(0, 3)
  return { label, cards: cards.map((c) => {
    const f = c.querySelector(':scope > .catalog-card-image') || c.querySelector('.catalog-card-image')
    const img = f && f.querySelector('img')
    const cs = f ? getComputedStyle(f) : null
    const r = f ? f.getBoundingClientRect() : null
    const cr = c.getBoundingClientRect()
    return {
      card: Math.round(cr.height), frame: r ? Math.round(r.height) : null,
      frameStyle: cs ? { aspect: cs.aspectRatio, pad: cs.paddingTop, pos: cs.position, display: cs.display } : null,
      img: img ? { loading: img.getAttribute('loading'), complete: img.complete, nw: img.naturalWidth, h: Math.round(img.getBoundingClientRect().height),
        style: img.getAttribute('style') || '', cls: String(img.className).slice(0, 80) } : null,
      skeleton: !!(f && f.querySelector('.image-loading-skeleton'))
    }
  }) }
}, label)
const out = []
out.push(await snap('dom'))
await p.waitForTimeout(600); out.push(await snap('600ms'))
await p.waitForLoadState('load').catch(() => {})
await p.waitForTimeout(3000); out.push(await snap('loaded'))
for (const o of out) console.log(JSON.stringify(o))
await b.close()
