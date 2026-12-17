// LIVE UX PROBE (read-only): the bag, the brand strip, the category tiles and the footer as the browser draws them.
//
//   BASE=https://www.sporta.com.kw node scripts/live-ux-probe.mjs
//
// GET requests only. The bag is filled by writing ONE line into this browser's own localStorage (key sporta_cart): nothing is
// sent to the server, no order is placed. For every page, language and width it reports the sideways overflow, the boxes of the
// sections it names, every visible link or button under 44 px in either direction (with its text), and overlapping boxes among
// the page's controls. Output: JSON on stdout.
import { chromium } from 'playwright'

const BASE = process.env.BASE || 'https://www.sporta.com.kw'
const WIDTHS = (process.env.WIDTHS || '320,390,1280').split(',').map(Number)
const LANGS = (process.env.LANGS || 'ar,en').split(',')
const PRODUCT = process.env.PRODUCT || 'sculpt-jacket-black'
const PAGES = [['/', 'home'], ['/shop', 'shop'], ['/cart', 'bag']]
const out = { base: BASE, runs: [] }

const measure = () => {
  const box = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) } }
  const vis = (el) => { const b = el.getBoundingClientRect(); const s = getComputedStyle(el); return b.width > 0 && b.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' }
  const txt = (el) => (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40)
  const scope = document.querySelector('main') || document.body
  const fOt = document.querySelector('footer')
  const ctrls = [...scope.querySelectorAll('a[href], button'), ...(fOt ? [...fOt.querySelectorAll('a[href], button')] : [])].filter(vis)
  const small = ctrls.map((el) => ({ t: txt(el), tag: el.tagName, b: box(el) })).filter((c) => c.b.w < 44 || c.b.h < 44).slice(0, 25)
  const ov = []
  for (let i = 0; i < ctrls.length; i++) for (let k = i + 1; k < ctrls.length; k++) {
    const a = ctrls[i].getBoundingClientRect(), b = ctrls[k].getBoundingClientRect()
    if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5 && !ctrls[i].contains(ctrls[k]) && !ctrls[k].contains(ctrls[i])) ov.push(txt(ctrls[i]) + ' / ' + txt(ctrls[k]))
  }
  const sections = {}
  const brand = document.querySelector('section[aria-labelledby="brand-strip-title"]')
  if (brand) sections.brands = { box: box(brand), h2: getComputedStyle(brand.querySelector('h2')).fontSize, links: [...brand.querySelectorAll('a')].map((a) => ({ t: txt(a), b: box(a), img: !!a.querySelector('img') })) }
  const cats = [...scope.querySelectorAll('a[href="/shop"]')].filter((a) => a.querySelector('h2,h3') && vis(a))
  if (cats.length) sections.categories = cats.map((a) => ({ t: txt(a).slice(0, 28), b: box(a), h3: a.querySelector('h2,h3') ? getComputedStyle(a.querySelector('h2,h3')).fontSize : null }))
  if (fOt) sections.footer = { box: box(fOt), h2: [...fOt.querySelectorAll('h2')].map((h) => ({ t: txt(h), fs: getComputedStyle(h).fontSize })), cols: getComputedStyle(fOt.querySelector('div.grid') || fOt).gridTemplateColumns }
  const bagLines = [...scope.querySelectorAll('li')].filter((li) => li.querySelector('a[href*="/product/"]') && vis(li))
  if (bagLines.length) sections.bag = { lines: bagLines.length, lineBoxes: bagLines.map((li) => box(li)), total: (scope.innerText.match(/(KWD|د\.ك)[^\n]{0,20}/g) || []).slice(0, 6) }
  return {
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    headerH: box(document.querySelector('header')) ? box(document.querySelector('header')).h : null,
    controls: ctrls.length, small, overlaps: ov.slice(0, 12), sections,
    h1: (scope.querySelector('h1') || {}).textContent || null,
  }
}

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] })
for (const lang of LANGS) for (const w of WIDTHS) for (const [path, name] of PAGES) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 844 }, serviceWorkers: 'block' })
  await ctx.addInitScript(([l, p]) => {
    try { localStorage.setItem('lang', l) } catch (e) { /* none */ }
    if (location.pathname === '/cart') {
      try { localStorage.setItem('sporta_cart', JSON.stringify([{ key: p + '__M__-', slug: p, size: 'M', fit: null, sku: null, name: { en: 'Sculpt Jacket - Black', ar: 'جاكيت سكلبت - أسود' }, price: 40, image: null, qty: 1 }])) } catch (e) { /* none */ }
    }
  }, [lang, PRODUCT])
  const page = await ctx.newPage()
  await page.goto(BASE + path + '?lang=' + lang, { waitUntil: 'load', timeout: 60000 }).catch(() => {})
  await page.waitForTimeout(2500)
  const r = await page.evaluate(measure)
  out.runs.push({ lang, width: w, page: name, ...r })
  await ctx.close()
}
await browser.close()
console.log(JSON.stringify(out))
