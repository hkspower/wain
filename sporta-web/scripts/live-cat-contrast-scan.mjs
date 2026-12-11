// READ-ONLY contrast check of the LIVE home category tiles: the copy painted over each photo (the headline h3, the eyebrow line above it
// and the brief under it, where the page shows one) against what sits behind it. ar + en, 390 and 1280 px. GET only: nothing is posted,
// signed in or changed.
//
// How the background is measured: the element's own text is made transparent for one element screenshot, so the picture shows exactly
// what is painted under the copy (the photo, the scrim gradient, the tile's glow). The screenshot is decoded in the page with a canvas.
// For every pixel the text colour is composed over that pixel (an alpha colour such as white at 70% is blended with the pixel, an
// opaque colour is used as it is) and the WCAG 2.x ratio is taken. The 5th percentile of those ratios is reported: the worst 5% of the
// pixels under the copy, which is where a reader's eye falls on the brightest part of a photo. Thresholds: 4.5:1 for normal text, 3:1
// for large text (a bold 24px or 18.66px and up, or any 24px and up).
//
//   node scripts/live-cat-contrast-scan.mjs     (needs the Playwright browser; run it on the VPS in the Playwright image)
import { chromium } from 'playwright'

const B = process.env.CONTRAST_BASE || 'https://www.sporta.com.kw'
const browser = await chromium.launch()

// The page-side measurement, written out in full so no dynamic evaluation is needed (the live site's CSP forbids it).
const MEASURE = async (b64) => {
  const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4) }
  const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
  const img = new Image()
  img.src = 'data:image/png;base64,' + b64
  await img.decode()
  const c = document.createElement('canvas')
  c.width = img.width
  c.height = img.height
  const g = c.getContext('2d')
  g.drawImage(img, 0, 0)
  const d = g.getImageData(0, 0, c.width, c.height).data
  const ratios = []
  let bgSum = 0
  for (let k = 0; k < d.length; k += 4) {
    const br = d[k], bgc = d[k + 1], bb = d[k + 2]
    bgSum += lum(br, bgc, bb)
    const ta = window.__alpha
    const tr = window.__rgb[0] * ta + br * (1 - ta)
    const tg = window.__rgb[1] * ta + bgc * (1 - ta)
    const tb = window.__rgb[2] * ta + bb * (1 - ta)
    const l1 = lum(tr, tg, tb), l2 = lum(br, bgc, bb)
    ratios.push((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05))
  }
  ratios.sort((a, b) => a - b)
  return { p5: ratios[Math.floor(ratios.length * 0.05)], min: ratios[0], px: ratios.length }
}

const parseColor = (s) => {
  const m = s.match(/[\d.]+/g).map(Number)
  return { rgb: [m[0], m[1], m[2]], alpha: m.length > 3 ? m[3] : 1 }
}

const measureEl = async (p, el, label) => {
  const info = await el.evaluate((node) => {
    const cs = getComputedStyle(node)
    const r = node.getBoundingClientRect()
    return { text: node.textContent.trim().slice(0, 26), color: cs.color, size: cs.fontSize, weight: cs.fontWeight, w: r.width, h: r.height }
  })
  if (!info.w || !info.h) return null
  const col = parseColor(info.color)
  await el.evaluate((node) => {
    for (const e of [node, ...node.querySelectorAll('*')]) e.style.setProperty('color', 'transparent', 'important')
  })
  const png = await el.screenshot()
  await el.evaluate((node) => {
    for (const e of [node, ...node.querySelectorAll('*')]) e.style.removeProperty('color')
  })
  // the colour the copy paints with (alpha is composed per pixel inside MEASURE)
  await p.evaluate(([rgb, alpha]) => { window.__rgb = rgb; window.__alpha = alpha }, [col.rgb, col.alpha])
  const m = await p.evaluate(MEASURE, png.toString('base64'))
  const large = Number(info.weight) >= 700 ? parseFloat(info.size) >= 18.66 : parseFloat(info.size) >= 24
  const need = large ? 3 : 4.5
  const verdict = m.p5 >= need ? 'ok' : 'LOW'
  return `${label} "${info.text}" ${info.size} w${info.weight} ${info.color} | worst5% ${m.p5.toFixed(2)}:1 min ${m.min.toFixed(2)}:1 ${large ? '(large, need 3)' : '(normal, need 4.5)'} ${verdict} | px ${m.px}`
}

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
    const parts = [['h3', 'headline'], ['p.eyebrow', 'eyebrow'], ['.campaign-category__brief', 'brief']]
    for (const [sel, label] of parts) {
      const el = await t.$(sel)
      if (!el) { if (sel !== '.campaign-category__brief') console.log(`  tile ${i} ${label}: none`); continue }
      const line = await measureEl(p, el, `  tile ${i} ${label}`)
      if (line) console.log(line)
    }
  }
  await ctx.close()
}
await browser.close()
console.log('CONTRAST_DONE')
