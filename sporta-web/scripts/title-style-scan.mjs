// TITLE STYLE SCAN (read-only): every heading the storefront draws, measured as it renders, on the captured live client with
// this repo's add-ons (serveLive, scripts/lib/add-to-cart-ux-live.mjs). Nothing is changed; it prints what it found.
//
//   node scripts/title-style-scan.mjs                       all pages, ar + en, 390 and 1280 px
//   SCAN_OUT=/path/out.json node scripts/title-style-scan.mjs   also writes every heading as JSON
//   SCAN_PAGES=/shop,/about node scripts/title-style-scan.mjs
//
// Per heading (h1-h4 and role=heading): level, text, font size and weight, line height, letter spacing, case, family, colour,
// alignment and width. The report groups them by level and by role, lists the styles that differ for the same level, and
// flags the structural problems: no single h1, a level skipped, an empty heading, headings set in capitals with wide tracking.
import { chromium } from 'playwright'
import { writeFileSync } from 'node:fs'
import { serveLive, liveDir, line } from './lib/add-to-cart-ux-live.mjs'

const PAGES = (process.env.SCAN_PAGES || '/,/shop,/product/cagliari-calcio-sweatshirt-navy,/cart,/checkout,/about,/contact,/account,/returns,/track,/wishlist,/support,/brands,/catalogue,/privacy').split(',')
const VIEWS = [390, 1280]
const LANGS = ['ar', 'en']
const SLUG = 'cagliari-calcio-sweatshirt-navy'

if (!liveDir()) { console.log('no live capture (set SPORTA_LIVE_CAPTURE): title style scan skipped'); process.exit(0) }

const { base, close } = await serveLive()
const browser = await chromium.launch()
const records = []
const pageErrors = []
const structure = []

async function scanPage(path, width, lang) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: lang === 'ar' ? 'ar-KW' : 'en-US', deviceScaleFactor: 1 })
  await ctx.addInitScript((l) => { try { localStorage.setItem('sporta_cart', l) } catch (e) {} }, JSON.stringify([line(SLUG, 'M', 'Cagliari Calcio Sweatshirt Navy', 'سويت', 25, 1, 'normal')]))
  const p = await ctx.newPage()
  p.on('pageerror', (e) => pageErrors.push(`${path} ${lang} ${width}: ${e.message.slice(0, 120)}`))
  const sep = path.includes('?') ? '&' : '?'
  await p.goto(`${base}${path}${lang === 'en' ? `${sep}lang=en` : ''}`, { waitUntil: 'load' })
  await p.waitForTimeout(1500)
  const out = await p.evaluate(() => {
    const main = document.querySelector('main') || document.body
    const nodes = [...main.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]')]
    const heads = nodes.map((el) => {
      const cs = getComputedStyle(el)
      const r = el.getBoundingClientRect()
      const level = el.tagName.match(/^H([1-6])$/) ? Number(el.tagName[1]) : (Number(el.getAttribute('aria-level')) || 0)
      const visible = r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'
      return {
        level, role: el.getAttribute('role') === 'heading' ? 'role' : 'tag', visible,
        text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 60),
        size: parseFloat(cs.fontSize), weight: cs.fontWeight, lh: cs.lineHeight, ls: cs.letterSpacing,
        transform: cs.textTransform, family: cs.fontFamily.split(',')[0].replace(/["']/g, '').trim(),
        color: cs.color, align: cs.textAlign, w: Math.round(r.width), cls: (el.getAttribute('class') || '').split(' ').slice(0, 3).join('.')
      }
    })
    return { heads, h1Count: document.querySelectorAll('main h1, h1').length }
  })
  for (const h of out.heads) records.push({ page: path, lang, width, ...h })
  structure.push({ page: path, lang, width, h1: out.h1Count, levels: out.heads.filter((h) => h.visible && h.level).map((h) => h.level) })
  await ctx.close()
}

for (const path of PAGES) for (const lang of LANGS) for (const width of VIEWS) {
  try { await scanPage(path, width, lang) } catch (e) { pageErrors.push(`${path} ${lang} ${width}: ${e.message.slice(0, 120)}`) }
}
await browser.close()
await close()

// ---- report
const vis = records.filter((r) => r.visible)
const key = (r) => `${r.size}px / ${r.weight} / ${r.family} / ${r.transform === 'none' ? '' : r.transform} / ${r.ls === 'normal' ? '' : r.ls}`
const byLevel = {}
for (const r of vis) { const L = r.level || 'role'; (byLevel[L] ||= []).push(r) }
console.log(`pages x langs x widths: ${PAGES.length} x ${LANGS.length} x ${VIEWS.length}`)
console.log(`headings drawn (visible): ${vis.length}`)
for (const L of Object.keys(byLevel).sort()) {
  const list = byLevel[L]
  const counts = {}
  for (const r of list) { const k = `${r.size}px w${r.weight} ${r.family}${r.transform !== 'none' ? ' ' + r.transform : ''}${r.ls !== 'normal' && r.ls !== '0px' ? ' ls ' + r.ls : ''}`; counts[k] = (counts[k] || 0) + 1 }
  console.log(`\nlevel ${L}: ${list.length} headings, ${Object.keys(counts).length} distinct styles`)
  for (const [k, v] of Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(`  ${String(v).padStart(4)} x ${k}`)
}
const emptyH = vis.filter((r) => !r.text)
console.log(`\nempty headings: ${emptyH.length}`)
for (const r of emptyH.slice(0, 5)) console.log(`  ${r.page} ${r.lang} ${r.width} level ${r.level} ${r.cls}`)
const caps = vis.filter((r) => r.transform === 'uppercase' && parseFloat(r.ls) > 1)
console.log(`uppercase headings with tracking over 1px: ${caps.length}`)
for (const r of [...new Set(caps.map((r) => `${r.level} ${r.size}px ${r.ls} "${r.text.slice(0, 30)}"`))].slice(0, 8)) console.log('  ' + r)
console.log('\nstructure (h1 count, heading levels in order) per page:')
const bad = structure.filter((s) => s.h1 !== 1 || skipped(s.levels))
function skipped(levels) { for (let i = 1; i < levels.length; i++) if (levels[i] > levels[i - 1] + 1) return true; return false }
console.log(`  pages with h1 count other than 1, or a skipped level: ${bad.length} of ${structure.length}`)
for (const s of bad.slice(0, 12)) console.log(`  ${s.page} ${s.lang} ${s.width}: h1=${s.h1} levels=${s.levels.join(',')}`)
console.log(`page errors: ${pageErrors.length}`)
for (const e of pageErrors.slice(0, 5)) console.log('  ' + e)
if (process.env.SCAN_OUT) writeFileSync(process.env.SCAN_OUT, JSON.stringify({ records, structure, pageErrors }, null, 1))
