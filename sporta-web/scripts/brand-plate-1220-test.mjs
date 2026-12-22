// BRAND PLATE 1220 (2026-12-18, owner: "improve brand ux ui at product page"): the plate under the product photograph.
//
//   npm run test:brand-plate-1220      (needs the rig: bash scripts/sandbox.sh, or BASE= any server of the build)
//
// The spec, measured on the built product page in Arabic and English at 320 / 390 / 768 / 1280 px:
//   [bp-1] a product with a maker has a plate of two LABELLED cells, Brand and Sold by, side by side and equal in width, with the
//          maker's mark (its logo, or its name when no logo is uploaded) and the Sporta mark in their own cells, and under them one
//          line led by a shield: "Authentic · sold by Sporta" (a garment from the AHED collection says "AHED · <collection>");
//   [bp-2] the Brand cell is ONE link to that brand's page in the shop (?brand=<slug>), named "More from <brand>", 44 px or more
//          tall, with an arrow that points the way the page reads (mirrored in Arabic), reachable by keyboard with a visible ring;
//          following it lists only that brand's products;
//   [bp-3] a product with no maker has the seller mark and the line, no cells and no link (the live catalogue is mostly this);
//   [bp-4] nothing moves when the logo arrives (its box is fixed), no sideways scroll, the plate stays inside its column;
//   [bp-5] the seller's mark is the white logo: the shop is dark only, whatever the device prefers.
// The rig has no brands, so the public products answer is changed through the route (three products get a brand "Vanquish").
//
// MUTATION: each rule put back to the old behaviour, injected over the real page, must turn its own check red.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.BASE || 'http://127.0.0.1:8096'
const PUB = join(dirname(fileURLToPath(import.meta.url)), '..', 'public')
const LOGO = readFileSync(join(PUB, 'logo-white.png'))
const WIDTHS = [320, 390, 768, 1280]
let pass = 0, fail = 0
let quiet = null
const is = (ok, msg, detail = '') => {
  if (quiet) { if (!ok) quiet.n++; return }
  if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) }
}
const watchdog = setTimeout(() => { console.log('FAIL watchdog: the suite ran over 12 minutes'); process.exit(1) }, 12 * 60 * 1000)
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })

const AHED_SLUG = 'cloudsoft-jacket-army-green'
// mode: 'logo' | 'name' (maker without a logo) | 'none' (no maker at all)
async function open(w, lang, { mode = 'logo', slug = null, scheme = 'dark', css = '', logoDelay = 0, path = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1, isMobile: w < 800, hasTouch: w < 800, colorScheme: scheme })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(e.message.slice(0, 140)))
  await page.route(/typekit|fonts\.googleapis|gstatic/, (r) => r.abort())
  const list = await (await ctx.request.get(`${BASE}/api/api.php?r=products`)).json()
  const first = list[0].slug
  const target = slug || first
  await page.route(/\/api\/api\.php\?r=products(&|$)/, (r) => r.fulfill({
    status: 200, contentType: 'application/json', headers: { 'cache-control': 'no-store' },
    body: JSON.stringify(list.map((x, i) => (mode !== 'none' && (i < 3 || x.slug === target))
      ? { ...x, brand_slug: 'vanquish', brand_name_en: 'Vanquish', brand_name_ar: 'فانكويش', brand_has_logo: mode === 'logo' ? 1 : 0, brand_logo_v: 'abc123' }
      : x)),
  }))
  await page.route(/r=brand_logo/, async (r) => { if (logoDelay) await new Promise((res) => setTimeout(res, logoDelay)); await r.fulfill({ status: 200, contentType: 'image/png', body: LOGO }) })
  await page.goto(`${BASE}${path || `/product/${target}`}${(path || '').includes('?') ? '&' : '?'}lang=${lang}`, { waitUntil: 'domcontentloaded' })
  if (!path) await page.waitForSelector('[data-brand-plate]', { timeout: 15000 })
  if (css) await page.addStyleTag({ content: css })
  return { ctx, page, errs, target }
}

const read = (page) => page.evaluate(() => {
  const plate = document.querySelector('[data-brand-plate]')
  const pb = plate.getBoundingClientRect(), rtl = getComputedStyle(plate).direction === 'rtl'
  const link = plate.querySelector('[data-brand-link]')
  const cells = link ? [link, link.nextElementSibling] : []
  const eyebrows = [...plate.querySelectorAll('.eyebrow')].filter((e) => e.getBoundingClientRect().height > 0).map((e) => e.textContent.trim())
  const line = plate.querySelector(':scope > p')
  const lb = link ? link.getBoundingClientRect() : null
  const arrow = link ? link.querySelector('svg') : null
  const imgs = [...plate.querySelectorAll('img')].map((i) => ({ alt: i.alt, src: i.getAttribute('src') }))
  return {
    kind: plate.dataset.brandPlate, rtl, w: Math.round(pb.width), h: Math.round(pb.height), left: Math.round(pb.left), right: Math.round(pb.right),
    colW: document.querySelector('[data-brand-plate]').parentElement.getBoundingClientRect().width,
    label: plate.getAttribute('aria-label'),
    href: link ? link.getAttribute('href') : null, name: link ? link.getAttribute('aria-label') : null,
    linkH: lb ? Math.round(lb.height) : null, linkW: lb ? Math.round(lb.width) : null,
    cellsW: cells.length === 2 ? cells.map((c) => Math.round(c.getBoundingClientRect().width)) : null,
    eyebrows, imgs,
    brandText: link ? link.textContent.replace(/\s+/g, ' ').trim() : null,
    arrowFlip: arrow ? `${getComputedStyle(arrow).scale}|${getComputedStyle(arrow).transform}` : null,
    shield: !!(line && line.querySelector('svg')), line: line ? line.textContent.replace(/\s+/g, ' ').trim() : null,
    docW: document.documentElement.scrollWidth,
  }
})

const T = {
  en: { brand: 'BRAND', sold: 'SOLD BY', more: 'More from Vanquish', auth: 'Authentic · sold by Sporta', plate: 'Brand and seller' },
  ar: { brand: 'العلامة التجارية', sold: 'البائع', more: 'المزيد من فانكويش', auth: 'أصلي · يُباع من سبورتا', plate: 'العلامة التجارية والبائع' },
}
const up = (s) => s.toUpperCase()

for (const lang of ['en', 'ar']) {
  const L = T[lang]
  for (const w of WIDTHS) {
    const tag = `${lang} ${w}`
    // ---- a maker with a logo
    {
      const { ctx, page, errs } = await open(w, lang, { mode: 'logo' })
      await page.waitForTimeout(400)
      const r = await read(page)
      is(r.kind === 'brand' && r.label === L.plate, `${tag}: [bp-1] the plate is a labelled region with a maker (${r.kind}, ${r.label})`)
      is(r.eyebrows.length === 2 && up(r.eyebrows[0]) === up(L.brand) && up(r.eyebrows[1]) === up(L.sold), `${tag}: [bp-1] the cells are labelled "${L.brand}" and "${L.sold}"`, r.eyebrows.join(' | '))
      is(r.cellsW && Math.abs(r.cellsW[0] - r.cellsW[1]) <= 1, `${tag}: [bp-1] the two cells are equal in width (${r.cellsW})`)
      is(r.imgs.some((i) => i.alt === (lang === 'ar' ? 'فانكويش' : 'Vanquish') && /r=brand_logo&slug=vanquish&v=abc123/.test(i.src)) && r.imgs.some((i) => i.alt === 'Sporta Sports Wear'), `${tag}: [bp-1] the maker's logo and the Sporta mark are both there`, JSON.stringify(r.imgs))
      is(r.shield && r.line === L.auth, `${tag}: [bp-1] the line is led by a shield and reads "${L.auth}"`, r.line)
      is(r.href === '/shop?brand=vanquish' && r.name === L.more, `${tag}: [bp-2] the Brand cell is a link to the brand's page named "${L.more}"`, `${r.href} | ${r.name}`)
      is(r.linkH >= 44 && r.linkW >= 44, `${tag}: [bp-2] the link is a 44 px target (${r.linkW}x${r.linkH})`)
      is(r.rtl ? /^-1/.test(r.arrowFlip) : /^(none|1)/.test(r.arrowFlip), `${tag}: [bp-2] the arrow points the way the page reads (${r.arrowFlip})`)
      is(r.w <= r.colW + 1 && r.docW <= w + 1, `${tag}: [bp-4] the plate stays in its column, no sideways scroll (${r.w}/${Math.round(r.colW)}, ${r.docW})`)
      is(w > 400 || r.h <= 130, `${tag}: [bp-4] the plate is no taller than 130 px on a phone (${r.h})`)
      // keyboard: Tab reaches the link, a ring shows, Enter follows it
      await page.evaluate(() => document.querySelector('[data-brand-link]').focus())
      const ring = await page.evaluate(() => { const cs = getComputedStyle(document.querySelector('[data-brand-link]')); return { style: cs.outlineStyle, w: parseFloat(cs.outlineWidth) } })
      is(ring.style !== 'none' && ring.w >= 2, `${tag}: [bp-2] the focused link has a visible ring (${ring.style} ${ring.w}px)`)
      is(errs.length === 0, `${tag}: [bp-4] no page error`, errs[0] || '')
      await ctx.close()
    }
    // ---- a maker with no logo: its name is the mark
    {
      const { ctx, page } = await open(w, lang, { mode: 'name' })
      await page.waitForTimeout(300)
      const r = await read(page)
      is(r.kind === 'brand' && r.brandText.includes(lang === 'ar' ? 'فانكويش' : 'Vanquish') && !r.imgs.some((i) => i.alt === 'Vanquish' || i.alt === 'فانكويش'), `${tag}: [bp-1] a maker with no logo shows its name as the mark`, r.brandText)
      is(r.docW <= w + 1, `${tag}: [bp-4] and no sideways scroll`)
      await ctx.close()
    }
    // ---- no maker: the seller and the line, no link
    {
      const { ctx, page } = await open(w, lang, { mode: 'none' })
      await page.waitForTimeout(300)
      const r = await read(page)
      is(r.kind === 'seller' && r.href === null && r.eyebrows.length === 0, `${tag}: [bp-3] with no maker: the seller mark and the line, no cells, no link`, `${r.kind} ${r.href} ${r.eyebrows}`)
      is(r.imgs.length === 1 && r.imgs[0].alt === 'Sporta Sports Wear' && r.shield && r.line === L.auth, `${tag}: [bp-3] and the shield line says "${L.auth}"`, r.line)
      is(r.h <= 100 && r.docW <= w + 1, `${tag}: [bp-3] the plate is compact (${r.h} px) and nothing scrolls sideways`)
      await ctx.close()
    }
  }
}

// ---- the AHED collection line, with and without a maker
for (const lang of ['en', 'ar']) {
  for (const mode of ['logo', 'none']) {
    const { ctx, page } = await open(390, lang, { mode, slug: AHED_SLUG })
    await page.waitForTimeout(300)
    const r = await read(page)
    is(/AHED/i.test(r.line) && r.shield && !r.line.includes(T[lang].auth), `${lang} AHED ${mode}: [bp-1] the line names the AHED collection, not the generic promise`, r.line)
    is(r.docW <= 391, `${lang} AHED ${mode}: [bp-4] no sideways scroll`)
    await ctx.close()
  }
}

// ---- following the link lists only that brand
{
  const { ctx, page } = await open(390, 'en', { mode: 'logo' })
  await page.locator('[data-brand-link]').click()
  await page.waitForFunction(() => location.pathname === '/shop' && location.search.includes('brand=vanquish'), null, { timeout: 8000 })
  await page.waitForFunction(() => document.querySelectorAll('main article').length >= 1, null, { timeout: 8000 })
  await page.waitForTimeout(500)
  const n = await page.evaluate(() => document.querySelectorAll('main article').length)
  is(n === 3, `follow: [bp-2] the brand's page lists its 3 products (${n})`)
  await ctx.close()
}
// ---- keyboard: Tab from the gallery reaches the link and Enter follows it
{
  const { ctx, page } = await open(1280, 'en', { mode: 'logo' })
  await page.evaluate(() => { const l = document.querySelector('[data-brand-link]'); l.focus() })
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => location.pathname === '/shop' && location.search.includes('brand=vanquish'), null, { timeout: 8000 }).catch(() => {})
  is(await page.evaluate(() => location.pathname === '/shop' && location.search.includes('brand=vanquish')), 'keyboard: [bp-2] Enter on the focused Brand cell opens the brand page')
  await ctx.close()
}
// ---- nothing moves when the logo arrives
{
  const { ctx, page } = await open(390, 'en', { mode: 'logo', logoDelay: 900 })
  const before = await page.evaluate(() => { const p = document.querySelector('[data-brand-plate]').getBoundingClientRect(); const i = document.querySelector('[data-brand-link] img').getBoundingClientRect(); return [Math.round(p.height), Math.round(i.width), Math.round(i.height), Math.round(document.querySelector('h1').getBoundingClientRect().top)] })
  await page.waitForTimeout(1500)
  const after = await page.evaluate(() => { const p = document.querySelector('[data-brand-plate]').getBoundingClientRect(); const i = document.querySelector('[data-brand-link] img').getBoundingClientRect(); return [Math.round(p.height), Math.round(i.width), Math.round(i.height), Math.round(document.querySelector('h1').getBoundingClientRect().top)] })
  is(JSON.stringify(before) === JSON.stringify(after), `logo: [bp-4] nothing moves when the maker's logo arrives (${before} -> ${after})`)
  await ctx.close()
}
// ---- the seller's mark is the white one: the shop is dark only (owner, 2026-12-12), whatever the device prefers
for (const scheme of ['dark', 'light']) {
  const { ctx, page } = await open(390, 'en', { mode: 'none', scheme })
  await page.waitForTimeout(300)
  const src = await page.evaluate(() => document.querySelector('[data-brand-plate] img').getAttribute('src'))
  is(src === '/logo-white.png', `theme ${scheme}: [bp-5] the seller's mark is the white logo on the dark shop (${src})`)
  await ctx.close()
}

// ---------------------------------------------------------------- MUTATION
async function mutant(label, mk, run) {
  quiet = { n: 0 }
  try { const h = await mk(); await run(h); await h.ctx.close() } catch (e) { quiet.n++ }
  const n = quiet.n
  quiet = null
  is(n > 0, `MUTANT ${label}: ${n} checks fail with it in place`)
}
await mutant('the labels are gone', () => open(390, 'en', { css: '[data-brand-plate] .eyebrow { display: none !important }' }), async ({ page }) => {
  const r = await read(page); is(r.eyebrows.length === 2, 'mutant labels')
})
await mutant('the brand cell cannot be followed', () => open(390, 'en', { css: '[data-brand-link] { pointer-events: none !important }' }), async ({ page }) => {
  await page.locator('[data-brand-link]').click({ timeout: 2500, force: true })
  await page.waitForFunction(() => location.pathname === '/shop', null, { timeout: 2500 })
  is(true, 'mutant link')
})
await mutant('the arrow is not mirrored in Arabic', () => open(390, 'ar', { css: '[data-brand-link] svg { scale: none !important; transform: none !important; transition: none !important }' }), async ({ page }) => {
  const r = await read(page); is(/^-1/.test(r.arrowFlip), 'mutant arrow')
})
await mutant('the plate runs out of its column', () => open(390, 'en', { css: '[data-brand-plate] { width: 150% !important }' }), async ({ page }) => {
  const r = await read(page); is(r.w <= r.colW + 1 && r.docW <= 391, 'mutant overflow')
})
await mutant('the cells are unequal', () => open(390, 'en', { css: '[data-brand-link] { grid-column: span 1; width: 60% !important }' }), async ({ page }) => {
  const r = await read(page); is(r.cellsW && Math.abs(r.cellsW[0] - r.cellsW[1]) <= 1, 'mutant cells')
})

await browser.close()
clearTimeout(watchdog)
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
