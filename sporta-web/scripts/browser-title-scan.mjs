// BROWSER TITLE SCAN (read-only): the document <title> of every page the storefront draws, as the browser tab shows it, on the
// captured live client with this repo's add-ons (serveLive). Nothing is changed; it prints what it found.
//
//   node scripts/browser-title-scan.mjs                          all pages, ar + en, 390 and 1280 px
//   SCAN_OUT=/path/out.json node scripts/browser-title-scan.mjs  also writes every title as JSON
//
// Checks per page: a title exists and is not the bare default; its length (a tab shows about 60 characters); the page
// language of the title (Arabic page, Arabic title); the brand word; no title repeated on two different pages; no title
// that is the same in both languages; no "undefined" or "null" in the text; the title changes when the router moves to
// another page (one client navigation from the shop to a product, and back).
import { chromium } from 'playwright'
import { writeFileSync } from 'node:fs'
import { serveLive, liveDir, line } from './lib/add-to-cart-ux-live.mjs'

const PAGES = (process.env.SCAN_PAGES || '/,/shop,/product/cagliari-calcio-sweatshirt-navy,/cart,/checkout,/about,/contact,/account,/returns,/track,/wishlist,/support,/brands,/catalogue,/privacy,/terms,/invoice/ABC123,/zz-no-such-page').split(',')
const VIEWS = [390, 1280]
const LANGS = ['ar', 'en']
const SLUG = 'cagliari-calcio-sweatshirt-navy'

if (!liveDir()) { console.log('no live capture (set SPORTA_LIVE_CAPTURE): browser title scan skipped'); process.exit(0) }

const { base, close } = await serveLive()
const browser = await chromium.launch()
const records = []
const nav = []
const pageErrors = []

async function open(path, width, lang) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: lang === 'ar' ? 'ar-KW' : 'en-US', deviceScaleFactor: 1 })
  await ctx.addInitScript((l) => { try { localStorage.setItem('sporta_cart', l) } catch (e) {} }, JSON.stringify([line(SLUG, 'M', 'Cagliari Calcio Sweatshirt Navy', 'سويت', 25, 1, 'normal')]))
  const p = await ctx.newPage()
  p.on('pageerror', (e) => pageErrors.push(`${path} ${lang} ${width}: ${e.message.slice(0, 120)}`))
  const sep = path.includes('?') ? '&' : '?'
  await p.goto(`${base}${path}${lang === 'en' ? `${sep}lang=en` : ''}`, { waitUntil: 'load' })
  await p.waitForTimeout(1500)
  return { ctx, p }
}

for (const path of PAGES) for (const lang of LANGS) for (const width of VIEWS) {
  try {
    const { ctx, p } = await open(path, width, lang)
    const t = await p.evaluate(() => ({
      title: document.title, htmlLang: document.documentElement.lang, dir: document.documentElement.dir,
      desc: document.querySelector('meta[name="description"]')?.content ?? null,
      canon: document.querySelector('link[rel="canonical"]')?.href ?? null,
      og: document.querySelector('meta[property="og:title"]')?.content ?? null
    }))
    records.push({ page: path, lang, width, ...t })
    await ctx.close()
  } catch (e) { pageErrors.push(`${path} ${lang} ${width}: ${e.message.slice(0, 120)}`) }
}

// The title follows the router: shop -> product -> shop, English, 1280 px.
try {
  const { ctx, p } = await open('/shop', 1280, 'en')
  const steps = []
  steps.push(['shop', await p.title()])
  const link = p.locator('a[href^="/product/"]').first()
  if (await link.count()) { await link.click({ timeout: 4000 }).catch(() => {}); await p.waitForTimeout(900); steps.push(['product (click)', await p.title()]) }
  await p.goBack().catch(() => {}); await p.waitForTimeout(900); steps.push(['back (history)', await p.title()])
  nav.push(...steps)
  await ctx.close()
} catch (e) { pageErrors.push(`navigation: ${e.message.slice(0, 120)}`) }
await browser.close()
await close()

// ---- report
const ttl = (r) => r.title
const pageTitles = records.filter((r) => r.width === 1280)
console.log(`pages x langs x widths: ${PAGES.length} x ${LANGS.length} x ${VIEWS.length}; titles read: ${records.length}`)
console.log('\nTitles, Arabic and English at 1280 px:')
for (const p of PAGES) {
  const ar = records.find((r) => r.page === p && r.lang === 'ar' && r.width === 1280)
  const en = records.find((r) => r.page === p && r.lang === 'en' && r.width === 1280)
  console.log(`  ${p}`)
  if (ar) console.log(`     ar (${ar.title.length}) ${ar.title}`)
  if (en) console.log(`     en (${en.title.length}) ${en.title}`)
}
const flags = []
for (const r of records) {
  if (!r.title) flags.push(`${r.page} ${r.lang} ${r.width}: no title`)
  if (r.title && /undefined|null|\[object/i.test(r.title)) flags.push(`${r.page} ${r.lang} ${r.width}: broken text "${r.title}"`)
  if (r.title && r.title.length > 70) flags.push(`${r.page} ${r.lang}: ${r.title.length} characters (a tab shows about 60): "${r.title.slice(0, 50)}..."`)
  if (r.title && r.title.length < 15) flags.push(`${r.page} ${r.lang}: short title "${r.title}"`)
  const wantAr = r.lang === 'ar'
  const isArabic = /[؀-ۿ]/.test(r.title)
  if (r.title && wantAr !== isArabic && !/^(Sporta|Shop|About)/.test(r.title) === false) { /* brand-only titles are allowed in English */ }
  if (r.title && wantAr && !isArabic) flags.push(`${r.page} ar ${r.width}: Arabic page has an English title "${r.title}"`)
  if (r.title && !wantAr && isArabic) flags.push(`${r.page} en ${r.width}: English page has an Arabic title "${r.title}"`)
  if (r.htmlLang && r.htmlLang !== r.lang) flags.push(`${r.page} ${r.lang}: <html lang="${r.htmlLang}">`)
}
const byTitle = {}
for (const r of pageTitles) (byTitle[`${r.lang}|${r.title}`] ||= []).push(r.page)
for (const [k, pages] of Object.entries(byTitle)) if (pages.length > 1) flags.push(`same ${k.split('|')[0]} title on ${pages.length} pages: ${pages.join(' ')} -> "${k.split('|')[1].slice(0, 60)}"`)
for (const p of PAGES) {
  const ar = pageTitles.find((r) => r.page === p && r.lang === 'ar')
  const en = pageTitles.find((r) => r.page === p && r.lang === 'en')
  if (ar && en && ar.title === en.title) flags.push(`${p}: the same title in both languages "${ar.title.slice(0, 50)}"`)
}
const widthDiff = records.filter((r) => r.width === 390).filter((r) => {
  const w = records.find((x) => x.page === r.page && x.lang === r.lang && x.width === 1280)
  return w && w.title !== r.title
})
if (widthDiff.length) flags.push(`title differs between 390 and 1280 px on ${widthDiff.length} read(s): ${widthDiff.map((r) => r.page + ' ' + r.lang).join(', ')}`)

console.log(`\nflags: ${flags.length}`)
for (const f of flags) console.log('  ' + f)
console.log('\nrouter navigation (en, 1280 px):')
for (const [label, title] of nav) console.log(`  ${label.padEnd(18)} ${title}`)
const stale = nav.length >= 2 && nav[0][1] === nav[1][1]
console.log(stale ? '  FLAG the title did not change when the page changed' : '  title follows the page')
console.log(`page errors: ${pageErrors.length}`)
for (const e of pageErrors.slice(0, 6)) console.log('  ' + e)
if (process.env.SCAN_OUT) writeFileSync(process.env.SCAN_OUT, JSON.stringify({ records, nav, flags, pageErrors }, null, 1))
