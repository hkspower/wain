// READ-ONLY scan of the storefront at phone widths, run on the local rig (BASE, default http://127.0.0.1:8096).
//
//   node scripts/storefront-mobile-scan.mjs
//   ONLY=product,cart SIZES=390x844 LANGS=en node scripts/storefront-mobile-scan.mjs
//
// It opens each page with GET only (no click, no typing, no form, no sign-in), waits for the app to settle with the
// motion switched off (reduced motion), and measures what a thumb and a narrow screen actually meet (the checks are in
// scripts/lib/layout-measure.mjs): sideways scroll, controls under 44 px, text under 12 px, text cut off by its box,
// form fields under 16 px (iOS zooms the page when one is focused), and page errors.
// Every page opens with one line in the bag (the rig's first men's or women's product, size M), so the cart and the
// checkout are measured with content. Output: one line per page, width and language, then every issue kind grouped by
// element, most frequent first. It prints numbers and examples; it asserts nothing and exits 0.
import { chromium } from 'playwright'
import { measure } from './lib/layout-measure.mjs'

const BASE = process.env.BASE || 'http://127.0.0.1:8096'
const SIZES = (process.env.SIZES || '320x568,360x740,390x844,412x915,768x1024').split(',').map((s) => s.split('x').map(Number))
const LANGS = (process.env.LANGS || 'ar,en').split(',')
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null

// The rig's own catalogue decides the product and category pages (GET of the public list, nothing else).
async function catalogue() {
  const raw = await (await fetch(BASE + '/api/api.php?r=products')).json()
  return Array.isArray(raw) ? raw : (raw.products || raw.data || [])
}

function pagesFor(list) {
  const sized = list.find((p) => p.category === 'men' || p.category === 'women') || list[0]
  return {
    sized,
    pages: [
      ['home', '/'],
      ['shop', '/shop'],
      ['shop-men', '/shop?category=men'],
      ['product', '/product/' + sized.slug],
      ['cart', '/cart'],
      ['checkout', '/checkout'],
      ['about', '/about'],
      ['contact', '/contact'],
      ['returns', '/returns'],
      ['terms', '/terms'],
      ['privacy', '/privacy'],
      ['wishlist', '/wishlist'],
      ['track', '/track'],
      ['ai', '/ai'],
      ['catalogue', '/catalogue'],
    ].filter(([id]) => !ONLY || ONLY.includes(id)),
  }
}

const KINDS = ['sideways', 'small', 'small-text', 'cut', 'zoom', 'error']
const issues = new Map()
const note = (kind, text, where) => {
  const key = kind + ' | ' + text
  const hit = issues.get(key) || { kind, text, count: 0, where: [] }
  hit.count++
  if (hit.where.length < 6) hit.where.push(where)
  issues.set(key, hit)
}

const list = await catalogue()
const { sized, pages } = pagesFor(list)
// The line has the shape the bag stores (src/lib/cart.jsx): the drawer and the cart read name[lang] and price, so a line without
// them throws on every page (the first run of this scan did that, and its numbers were void).
const bag = JSON.stringify([{ key: 'scan-seed', slug: sized.slug, size: 'M', fit: null, sku: null, name: { ar: sized.name_ar, en: sized.name_en }, price: sized.price, image: sized.image ?? null, qty: 1 }])
const browser = await chromium.launch({ args: ['--no-sandbox'] })
const rows = []
for (const lang of LANGS) {
  for (const [w, h] of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, reducedMotion: 'reduce', locale: lang === 'ar' ? 'ar-KW' : 'en-US' })
    // one line in the bag on every page (the storefront reads it from its own storage key, sporta_cart)
    await ctx.addInitScript((value) => { try { localStorage.setItem('sporta_cart', value) } catch (e) { /* storage blocked */ } }, bag)
    for (const [id, path] of pages) {
      const page = await ctx.newPage()
      const where = `${id} ${w}px ${lang}`
      const errors = []
      page.on('pageerror', (e) => errors.push('page: ' + e.message.split('\n')[0]))
      page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().split('\n')[0]) })
      const url = BASE + path + (lang === 'en' ? (path.includes('?') ? '&' : '?') + 'lang=en' : '')
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })
        await page.waitForLoadState('load', { timeout: 15000 }).catch(() => {})
        await page.waitForSelector('h1, article, main', { timeout: 8000 }).catch(() => {})
        await page.waitForTimeout(500)
        const m = await page.evaluate(measure)
        if (m.sideways > 0) { note('sideways', `page ${m.sideways}px wider than the screen`, where); for (const p of m.past) note('sideways', p.replace(/ right \d+$/, ''), where) }
        for (const s of m.small) note('small', s, where)
        for (const s of m.smallText) note('small-text', s, where)
        for (const s of m.cut) note('cut', s, where)
        for (const s of m.zoom) note('zoom', s, where)
        for (const e of errors) note('error', e, where)
        rows.push({ where, sideways: m.sideways, small: m.small.length, smallText: m.smallText.length, cut: m.cut.length, zoom: m.zoom.length, errors: errors.length })
      } catch (e) {
        rows.push({ where, failed: e.message.split('\n')[0] })
      }
      await page.close()
    }
    await ctx.close()
  }
}
await browser.close()

console.log(`storefront mobile scan on ${BASE}: ${rows.length} page loads (${pages.length} pages x ${SIZES.length} widths x ${LANGS.length} languages)`)
console.log('\nPAGE                      sideways  small  small-text  cut  zoom  errors')
for (const r of rows) {
  if (r.failed) { console.log(`${r.where.padEnd(26)} FAILED ${r.failed}`); continue }
  console.log(`${r.where.padEnd(26)} ${String(r.sideways).padStart(8)}  ${String(r.small).padStart(5)}  ${String(r.smallText).padStart(10)}  ${String(r.cut).padStart(3)}  ${String(r.zoom).padStart(4)}  ${String(r.errors).padStart(6)}`)
}
const grouped = [...issues.values()].sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || b.count - a.count)
console.log(`\nISSUES BY ELEMENT (${grouped.length} distinct; count = page loads it was seen on)`)
for (const k of KINDS) {
  const found = grouped.filter((g) => g.kind === k)
  if (!found.length) continue
  console.log(`\n## ${k}  (${found.reduce((n, g) => n + g.count, 0)})`)
  for (const g of found.slice(0, 25)) console.log(`  x${String(g.count).padEnd(3)} ${g.text}\n        e.g. ${g.where.slice(0, 3).join('; ')}`)
}
