// READ-ONLY contrast check of the LIVE home category tiles: the white headline (h3) against the photo or artwork painted behind it.
// ar + en, 390 and 1280 px. GET only. Nothing is posted, signed in or changed.
//
// How the background is measured: the headline's own text is made transparent for one element screenshot (so the picture shows
// exactly what sits under the copy: the photo, the scrim gradient and the tile's glow), the screenshot is decoded in the page with a
// canvas, and the 95th-percentile relative luminance is taken: the BRIGHTEST background under the copy is the worst case for white
// text. The ratio is WCAG 2.x against the headline's computed colour. Large text (a bold 24px or 18.66px and up) needs 3:1.
//
//   node scripts/live-cat-contrast-scan.mjs     (needs the Playwright browser; run on the VPS, see ops/LOAD-CACHE-PROBE.md for the job pattern)
import { chromium } from 'playwright'

const B = process.env.CONTRAST_BASE || 'https://www.sporta.com.kw'
const browser = await chromium.launch()

const LUM = `(r, g, b) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4) }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }`

for (const lang of ['ar', 'en']) for (const w of [390, 1280]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1, locale: lang === 'ar' ? 'ar-KW' : 'en-US' })
  const p = await ctx.newPage()
  await p.route('**/*', (r) => (['GET', 'HEAD', 'OPTIONS'].includes(r.request().method()) ? r.continue() : r.abort()))
  await p.goto(B + '/' + (lang === 'en' ? '?lang=en' : ''), { waitUntil: 'networkidle' }).catch(() => {})
  await p.waitForTimeout(1200)
  const tiles = await p.$$('.campaign-category')
  console.log(`== ${lang} ${w} tiles=${tiles.length}`)
  for (const [i, t] of tiles.entries()) {
    await t.scrollIntoViewIfNeeded()
    await p.waitForTimeout(500)
    const h = await t.$('h3')
    if (!h) { console.log(`  tile ${i}: no h3`); continue }
    const info = await h.evaluate((el) => {
      const cs = getComputedStyle(el)
      return { text: el.textContent.trim().slice(0, 28), color: cs.color, size: cs.fontSize, weight: cs.fontWeight }
    })
    await h.evaluate((el) => {
      el.dataset.probe = '1'
      for (const e of [el, ...el.querySelectorAll('*')]) e.style.setProperty('color', 'transparent', 'important')
    })
    const png = await h.screenshot()
    await h.evaluate((el) => {
      for (const e of [el, ...el.querySelectorAll('*')]) e.style.removeProperty('color')
      delete el.dataset.probe
    })
    const bg = await p.evaluate(async (b64) => {
      const L = (r, g, b) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4) }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
      const img = new Image()
      img.src = 'data:image/png;base64,' + b64
      await img.decode()
      const c = document.createElement('canvas')
      c.width = img.width
      c.height = img.height
      const g = c.getContext('2d')
      g.drawImage(img, 0, 0)
      const d = g.getImageData(0, 0, c.width, c.height).data
      const vals = []
      for (let k = 0; k < d.length; k += 4) vals.push(L(d[k], d[k + 1], d[k + 2]))
      vals.sort((a, b) => a - b)
      const at = (q) => vals[Math.min(vals.length - 1, Math.floor(vals.length * q))]
      return { p05: at(0.05), p50: at(0.5), p95: at(0.95), px: vals.length }
    }, png.toString('base64'))
    const m = info.color.match(/[\d.]+/g).map(Number)
    const L = new Function('return ' + LUM)()
    const textLum = L(m[0], m[1], m[2])
    const worst = (Math.max(textLum, bg.p95) + 0.05) / (Math.min(textLum, bg.p95) + 0.05)
    const large = Number(info.weight) >= 700 ? parseFloat(info.size) >= 18.66 : parseFloat(info.size) >= 24
    const verdict = worst >= (large ? 3 : 4.5) ? 'ok' : 'LOW'
    console.log(`  tile ${i} "${info.text}" ${info.size} w${info.weight} text ${info.color} | bg p50 ${bg.p50.toFixed(3)} p95 ${bg.p95.toFixed(3)} | worst ${worst.toFixed(2)}:1 ${large ? '(large)' : '(normal)'} ${verdict} | px ${bg.px}`)
  }
  await ctx.close()
}
await browser.close()
console.log('CONTRAST_DONE')
