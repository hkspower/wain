// ICONS SCAN (read-only): every icon the storefront draws, measured as it renders, on the captured live client with this
// repo's add-ons (scripts/lib/add-to-cart-ux-live.mjs serveLive). Nothing is changed; it prints what it found.
//
//   node scripts/icons-scan.mjs                 all pages, ar + en, 390 and 1280 px  (writes the JSON to SCAN_OUT when set)
//   SCAN_PAGES=/shop,/cart node scripts/icons-scan.mjs
//   SCAN_BASE=https://www.sporta.com.kw node scripts/icons-scan.mjs   the LIVE site (page loads only, read-only)
//
// Per icon: its rendered box, the stroke it paints with (px, on the first shape), whether it is a set icon (class sporta-icon),
// its accessible name (aria-label, title, or the name of the button / link it sits in), and the size of that control.
// Text glyphs that stand in for icons (✓ ✕ × ▲ ! → and friends, outside any svg) are listed separately.
// Needs a capture: SPORTA_LIVE_CAPTURE=<dir> (default: the session scratchpad); without it the scan says so and exits 0.
import { chromium } from 'playwright'
import { writeFileSync } from 'node:fs'
import { serveLive, liveDir, line } from './lib/add-to-cart-ux-live.mjs'

const PAGES = (process.env.SCAN_PAGES || '/,/shop,/product/cagliari-calcio-sweatshirt-navy,/cart,/checkout,/about,/contact,/account,/returns,/track,/wishlist,/support,/brands,/catalogue,/privacy').split(',')
const VIEWS = [390, 1280]
const LANGS = ['ar', 'en']
const GLYPHS = ['✓', '✔', '✕', '✗', '×', '▲', '!', '→', '←', '↑', '↓', '›', '‹', '•', '✗']
const SLUG = 'cagliari-calcio-sweatshirt-navy'

// SCAN_BASE=https://www.sporta.com.kw: scan the live site instead of the capture (page loads only; nothing is posted)
const LIVE = (process.env.SCAN_BASE || '').replace(/\/$/, '')
if (!LIVE && !liveDir()) { console.log('no live capture (set SPORTA_LIVE_CAPTURE): icons scan skipped'); process.exit(0) }

const { base, close } = LIVE ? { base: LIVE, close: async () => {} } : await serveLive()
const browser = await chromium.launch()
const records = []
const glyphs = []
const pageErrors = []

async function scanPage(path, width, lang) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: lang === 'ar' ? 'ar-KW' : 'en-US', deviceScaleFactor: 1 })
  await ctx.addInitScript((l) => { try { localStorage.setItem('sporta_cart', l) } catch (e) {} }, JSON.stringify([line(SLUG, 'M', 'Cagliari Calcio Sweatshirt Navy', 'سويت كاليجاري كحلي', 25, 1, 'normal')]))
  const p = await ctx.newPage()
  p.on('pageerror', (e) => pageErrors.push(`${path} ${lang} ${width}: ${e.message.slice(0, 120)}`))
  const sep = path.includes('?') ? '&' : '?'
  await p.goto(`${base}${path}${lang === 'en' ? `${sep}lang=en` : ''}`, { waitUntil: 'load' })
  await p.waitForTimeout(1500)
  const out = await p.evaluate(() => {
    const txt = (el) => (el?.getAttribute('aria-label') || el?.getAttribute('title') || '').trim()
    const named = (el) => {
      const own = txt(el) || el.querySelector('title')?.textContent?.trim() || ''
      if (own) return own
      const host = el.closest('button, a, [role="button"]')
      if (!host) return ''
      return (txt(host) || host.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60)
    }
    const svgs = [...document.querySelectorAll('svg')].filter((s) => {
      const r = s.getBoundingClientRect()
      const st = getComputedStyle(s)
      return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none'
    })
    const icons = svgs.map((s) => {
      const r = s.getBoundingClientRect()
      const host = s.closest('button, a, [role="button"]')
      const hr = host ? host.getBoundingClientRect() : null
      const shape = s.querySelector('path, circle, rect, line, polyline, polygon, ellipse')
      return {
        set: s.classList.contains('sporta-icon'),
        w: Math.round(r.width * 10) / 10,
        h: Math.round(r.height * 10) / 10,
        stroke: shape ? parseFloat(getComputedStyle(shape).strokeWidth) || 0 : 0,
        name: named(s),
        hostW: hr ? Math.round(hr.width) : null,
        hostH: hr ? Math.round(hr.height) : null,
        hostTag: host ? host.tagName.toLowerCase() : null,
        inText: !!s.closest('p, h1, h2, h3, h4, li, span, td') && !host,
        ah: s.closest('[aria-hidden="true"]') ? 1 : 0,
        root: s.closest('.storefront-root') ? 1 : 0,
        anc: [s.parentElement, s.parentElement?.parentElement, s.parentElement?.parentElement?.parentElement].map((e) => e ? (e.tagName.toLowerCase() + '.' + (typeof e.className === 'string' ? e.className : '').split(' ').slice(0, 3).join('.')) : '').join(' > ').slice(0, 180),
        href: host && host.getAttribute('href') ? host.getAttribute('href').slice(0, 40) : null,
        ident: (typeof s.getAttribute('class') === 'string' ? s.getAttribute('class') : '').slice(0, 60)
      }
    })
    const glyphs = []
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    const set = new Set(['✓', '✔', '✕', '✗', '×', '▲', '!', '→', '←', '↑', '↓', '›', '‹', '•'])
    let n
    while ((n = walker.nextNode())) {
      const t = n.textContent.trim()
      if (!t || !set.has(t)) continue
      const el = n.parentElement
      if (!el || el.closest('svg, script, style')) continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      glyphs.push({ g: t, tag: el.tagName.toLowerCase(), cls: (el.className && el.className.baseVal === undefined ? el.className : '').toString().slice(0, 60), name: named(el) })
    }
    return { icons, glyphs }
  })
  for (const i of out.icons) records.push({ page: path, lang, width, ...i })
  for (const g of out.glyphs) glyphs.push({ page: path, lang, width, ...g })
  await ctx.close()
}

for (const path of PAGES) for (const lang of LANGS) for (const width of VIEWS) {
  try { await scanPage(path, width, lang) } catch (e) { pageErrors.push(`${path} ${lang} ${width}: ${e.message.slice(0, 120)}`) }
}
await browser.close()
await close()

// ---- report
const set = records.filter((r) => r.set)
const other = records.filter((r) => !r.set)
const hist = (list, key) => list.reduce((m, r) => { const k = r[key]; m[k] = (m[k] || 0) + 1; return m }, {})
console.log(`pages x langs x widths: ${PAGES.length} x ${LANGS.length} x ${VIEWS.length}`)
console.log(`icons drawn: ${records.length} (set ${set.length}, other ${other.length})`)
console.log('set icon rendered sizes (w x h -> count):', JSON.stringify(hist(set.map((r) => ({ k: `${r.w}x${r.h}` })), 'k')))
console.log('set icon stroke (px -> count):', JSON.stringify(hist(set.map((r) => ({ k: r.stroke.toFixed(2) })), 'k')))
const unnamed = records.filter((r) => !r.name && (r.hostTag || !r.inText))
console.log(`icons inside a control with no name: ${unnamed.length}`)
const small = records.filter((r) => r.hostTag && (r.hostW < 44 || r.hostH < 44))
console.log(`icons in a control under 44 px: ${small.length}`)
const other2 = other.map((r) => `${r.w}x${r.h}`)
console.log('other svg sizes (w x h -> count):', JSON.stringify(other2.reduce((m, k) => ({ ...m, [k]: (m[k] || 0) + 1 }), {})))
console.log(`text glyphs standing in for icons: ${glyphs.length}`)
for (const g of [...new Set(glyphs.map((x) => `${x.g} <${x.tag}> ${x.cls} ${x.name ? '"' + x.name.slice(0, 30) + '"' : ''}`))].slice(0, 40)) console.log('  ' + g)
console.log(`page errors: ${pageErrors.length}`)
for (const e of pageErrors.slice(0, 10)) console.log('  ' + e)
if (process.env.SCAN_OUT) writeFileSync(process.env.SCAN_OUT, JSON.stringify({ records, glyphs, pageErrors }, null, 1))
