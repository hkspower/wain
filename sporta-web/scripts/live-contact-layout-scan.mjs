// READ-ONLY layout scan of the LIVE /contact page (the four support cards, the page heading and lead, the glyph tiles). Arabic and
// English at 320, 390, 768, 1024 and 1280 px. GET only: the page is loaded and measured, nothing is clicked, typed, posted or signed in.
//
// Per view it reports: sideways scroll; the heading and lead boxes; every card's box, the number of columns and whether the cards of a
// row share one height; tap targets under 44px inside the page; text boxes wider than their box; the smallest font size of the page's
// body copy; the glyph tile of each card (size and whether it is drawn); page errors and failed requests.
//
//   node scripts/live-contact-layout-scan.mjs   (run it on the VPS in the Playwright image, the same job pattern as the other live scans)
import { chromium } from 'playwright'

const B = process.env.CONTACT_BASE || 'https://www.sporta.com.kw'
const browser = await chromium.launch()

for (const lang of ['ar', 'en']) for (const w of [320, 390, 768, 1024, 1280]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1, locale: lang === 'ar' ? 'ar-KW' : 'en-US' })
  const p = await ctx.newPage()
  const errors = []
  const failed = []
  p.on('pageerror', (e) => errors.push(e.message.slice(0, 80)))
  p.on('requestfailed', (r) => failed.push(r.url().replace(B, '').slice(0, 60)))
  await p.route('**/*', (r) => (['GET', 'HEAD', 'OPTIONS'].includes(r.request().method()) ? r.continue() : r.abort()))
  await p.goto(B + '/contact' + (lang === 'en' ? '?lang=en' : ''), { waitUntil: 'networkidle' }).catch(() => {})
  await p.waitForTimeout(1200)
  const d = await p.evaluate(() => {
    const R = (e) => { const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) } }
    const main = document.querySelector('main') || document.body
    const h1 = main.querySelector('h1')
    const lead = h1 ? h1.nextElementSibling : null
    const cards = [...main.querySelectorAll('.support-card')]
    const lefts = [...new Set(cards.map((c) => Math.round(c.getBoundingClientRect().left)))]
    const rows = {}
    for (const c of cards) { const r = c.getBoundingClientRect(); const k = Math.round(r.top + scrollY); (rows[k] = rows[k] || []).push(Math.round(r.height)) }
    const equalRows = Object.values(rows).every((hs) => hs.every((x) => x === hs[0]))
    const small = [...main.querySelectorAll('a, button, [role=button], input, select, textarea')].filter((e) => {
      const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (r.height < 44 || r.width < 44)
    }).map((e) => (e.textContent || e.getAttribute('aria-label') || e.tagName).trim().slice(0, 24) + ' ' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height))
    const clipped = [...main.querySelectorAll('*')].filter((e) => {
      if (e.children.length > 0 && e.tagName !== 'P' && e.tagName !== 'A') return false
      return e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible'
    }).length
    const texts = [...main.querySelectorAll('p, li, a, span, h2, h3, label')].filter((e) => e.textContent.trim() && e.getBoundingClientRect().width > 0)
    const sizes = texts.map((e) => parseFloat(getComputedStyle(e).fontSize))
    const minFont = sizes.length ? Math.min(...sizes) : null
    // a card's glyph is either its own svg (WhatsApp, the truck) or its ::before mask (the envelope, the support bubble): measure both
    const tiles = cards.map((c) => {
      const t = c.querySelector(':scope > svg')
      if (t && t.getBoundingClientRect().width > 0) {
        const r = t.getBoundingClientRect()
        return 'svg ' + Math.round(r.width) + 'x' + Math.round(r.height)
      }
      const pb = getComputedStyle(c, '::before')
      return 'before ' + pb.width + 'x' + pb.height + (pb.content && pb.content !== 'none' ? '' : ' no-content')
    })
    return {
      dir: document.documentElement.dir,
      sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      h1: h1 ? R(h1) : null,
      h1Size: h1 ? getComputedStyle(h1).fontSize : null,
      lead: lead ? R(lead) : null,
      cards: cards.map((c) => R(c)),
      columns: lefts.length,
      equalRows,
      small: small.slice(0, 6),
      smallCount: small.length,
      clipped,
      minFont,
      tiles,
    }
  })
  const cardLine = d.cards.map((c) => `${c.l},${c.t} ${c.w}x${c.h}`).join(' | ')
  console.log(`== ${lang} ${w} dir=${d.dir} sideways=${d.sideways} h1=${d.h1 ? d.h1.w + 'x' + d.h1.h + ' ' + d.h1Size : 'none'} cards=${d.cards.length} columns=${d.columns} equalRows=${d.equalRows} clipped=${d.clipped} minFont=${d.minFont}`)
  console.log(`   cards: ${cardLine}`)
  console.log(`   glyph tiles: ${d.tiles.join(' | ')}`)
  console.log(`   under 44px: ${d.smallCount}${d.small.length ? ' e.g. ' + d.small.join('; ') : ''}`)
  console.log(`   page errors: ${errors.length}${errors.length ? ' ' + errors.slice(0, 3).join(' ; ') : ''}  failed requests: ${failed.length}${failed.length ? ' ' + failed.slice(0, 3).join(' ; ') : ''}`)
  await ctx.close()
}
await browser.close()
console.log('CONTACT_LAYOUT_DONE')
