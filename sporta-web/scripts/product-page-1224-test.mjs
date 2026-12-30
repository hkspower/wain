// PRODUCT PAGE 1224 (2026-12-23, owner: "fix product pages").
//
//   npm run test:product-page-1224      (needs the rig: bash scripts/sandbox.sh, or BASE= any server of the build)
//
//   [pp-1] a maker's logo can be seen on the dark plate: dark ink is drawn white, a part-dark one gets a light chip, a light one is
//          left alone, and a finished tile (no transparent ground) is never turned into a white block;
//   [pp-2] the notes of the option boxes start where their labels start (the live add-on CSS centres `mt-2.5 text-xs`);
//   [pp-3] the scarcity note is the bright orange (4.5:1 or more on the box);
//   [pp-4] quantity + Add fill one row, Buy now the next (from 768 px), nothing scrolls sideways;
//   [pp-5] one photograph and the plate under it have one width;
//   [pp-6] the related row is full at every width (4 on a phone) and a piece with no size left comes after those that can be bought;
//   [pp-7] on a laptop the full-screen photograph is over everything: its Close button is what a click there lands on.
// MUTATION: a rule put back must turn its own check red.
import { chromium } from 'playwright'

const BASE = process.env.BASE || 'http://127.0.0.1:8096'
let pass = 0, fail = 0
const is = (ok, msg, d = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + '  - ' + JSON.stringify(d)) } }
setTimeout(() => { console.log('FAIL watchdog'); process.exit(1) }, 5 * 60 * 1000).unref()
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
const list = await (await fetch(`${BASE}/api/api.php?r=products`)).json()
const slug = (list.find((p) => p.slug === 'cloudsoft-jacket-army-green') || list.find((p) => p.category !== 'accessories')).slug
const sizes = ['S', 'M', 'L']
// Every other product keeps stock except these two, which must fall to the end of the row.
const gone = list.filter((p) => p.slug !== slug).slice(0, 2).map((p) => p.slug)

const paint = await browser.newPage()
const png = async (kind) => Buffer.from((await paint.evaluate((k) => {
  const c = document.createElement('canvas'); c.width = 200; c.height = 50; const x = c.getContext('2d')
  if (k === 'tile') { x.fillStyle = '#101010'; x.fillRect(0, 0, 200, 50) }
  else { x.fillStyle = k === 'light' ? '#fff' : '#111'; x.fillRect(10, 10, 80, 30); x.fillStyle = k === 'dark' ? '#0b0b2a' : k === 'light' ? '#eee' : '#ff3300'; x.fillRect(100, 10, 80, 30) }
  return c.toDataURL('image/png')
}, kind)).split(',')[1], 'base64')
const LOGOS = {}; for (const k of ['dark', 'mixed', 'light', 'tile']) LOGOS[k] = await png(k)

async function open(w, lang, { logo = 'dark', css = '' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, isMobile: w < 700, hasTouch: w < 700 })
  const page = await ctx.newPage(); const errs = []
  page.on('pageerror', (e) => errs.push(e.message))
  await page.route(/typekit|fonts\.googleapis|gstatic/, (r) => r.abort())
  await page.route(/r=products(&|$)/, (r) => r.fulfill({ json: list.map((p) => (p.slug === slug ? { ...p, brand_slug: 'maker', brand_name_en: 'Maker', brand_name_ar: 'صانع', brand_has_logo: 1, brand_logo_v: logo } : p)) }))
  await page.route(/r=brand_logo/, (r) => r.fulfill({ contentType: 'image/png', body: LOGOS[logo] }))
  await page.route(/r=stock(&|$)/, (r) => r.fulfill({ json: list.flatMap((p) => sizes.map((size, i) => ({ slug: p.slug, sku: `${p.slug}-${size}`.slice(0, 30), size, stock: gone.includes(p.slug) ? 0 : i === 0 ? 1 : 9, in_stock: !gone.includes(p.slug) }))) }))
  await page.goto(`${BASE}/product/${slug}?lang=${lang}`); await page.waitForSelector('.brand-mark[data-tone]', { timeout: 15000 })
  if (css) await page.addStyleTag({ content: css })
  await page.waitForTimeout(500)
  return { page, ctx, errs }
}
const measure = (page) => page.evaluate(() => {
  const box = (e) => { const r = e.getBoundingClientRect(); return { x: r.left, r: r.right, w: r.width, y: r.top } }
  const start = (e) => { const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(); return document.documentElement.dir === 'rtl' ? innerWidth - r.right : r.left }
  const mark = document.querySelector('.brand-mark'), row = document.querySelector('.buy-row'), plate = document.querySelector('[data-brand-plate]')
  const note = [...document.querySelectorAll('main p')].filter((p) => /How the garment|شكل القطعة/.test(p.textContent))[0]
  const kids = [...row.children].filter((e) => e.offsetWidth).map(box)
  const cards = [...document.querySelectorAll('.related-grid > *')].filter((e) => e.offsetWidth)
  const stage = plate.previousElementSibling.querySelector('[class*="cursor-zoom-in"]')
  return {
    tone: mark.dataset.tone, filter: getComputedStyle(mark).filter, chip: getComputedStyle(mark).backgroundColor,
    noteOff: note ? Math.abs(start(note) - start(note.parentElement.querySelector('span'))) : null,
    row: box(row), kids, wide: document.documentElement.scrollWidth - innerWidth, stage: stage && box(stage), plate: box(plate),
    cards: cards.length, tops: new Set(cards.map((c) => Math.round(box(c).y))).size, perRow: getComputedStyle(document.querySelector('.related-grid')).gridTemplateColumns.split(' ').length,
    links: cards.map((c) => c.querySelector('a[href*="/product/"]')?.getAttribute('href').replace(/^\/product\/|\?.*$/g, '')),
  }
})
const rowOk = (m, w) => m.kids[0].w + m.kids[1].w + 14 >= m.row.w && (w < 768 ? m.kids.length === 2 : m.kids.length === 3 && Math.abs(m.kids[2].w - m.row.w) < 1)

for (const lang of ['ar', 'en']) for (const w of [320, 390, 768, 1280]) {
  const { page, ctx, errs } = await open(w, lang); const m = await measure(page), at = `${lang} ${w}`
  is(m.tone === 'white' && /invert/.test(m.filter), `[pp-1] a dark logo is drawn white ${at}`, m.tone)
  is(m.noteOff !== null && m.noteOff < 2, `[pp-2] the note starts with its label ${at}`, m.noteOff)
  is(rowOk(m, w), `[pp-4] the buttons fill their rows ${at}`, m.kids)
  is(m.wide <= 0, `[pp-4] no sideways scroll ${at}`, m.wide)
  is(m.stage && Math.abs(m.stage.w - m.plate.w) < 2 && Math.abs(m.stage.x - m.plate.x) < 2, `[pp-5] photograph and plate share a width ${at}`, [m.stage, m.plate])
  is(m.cards % m.perRow === 0 && m.cards === (w < 768 ? 4 : m.perRow), `[pp-6] the related row is full ${at}`, [m.cards, m.perRow])
  is(!m.links.some((s) => gone.includes(s)), `[pp-6] no sold-out piece while others can be bought ${at}`, m.links)
  is(errs.length === 0, `no page error ${at}`, errs)
  if (w >= 768) {
    await page.locator('[class*="cursor-zoom-in"]').first().click(); await page.waitForSelector('[role=dialog][aria-modal=true]:not(.cart-drawer)')
    const hit = await page.evaluate(() => { const b = document.querySelector('[role=dialog][aria-modal=true]:not(.cart-drawer) button'); const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) })
    is(hit, `[pp-7] Close is on top of the full-screen photograph ${at}`)
  }
  await ctx.close()
}
for (const [logo, tone] of [['mixed', 'chip'], ['light', 'asis'], ['tile', 'asis']]) {
  const { page, ctx } = await open(390, 'en', { logo }); const m = await measure(page)
  is(m.tone === tone && m.filter === 'none' && (tone !== 'chip' || m.chip !== 'rgba(0, 0, 0, 0)'), `[pp-1] a ${logo} logo is ${tone}`, m); await ctx.close()
}
{
  const { page, ctx } = await open(390, 'en'); await page.getByRole('button', { name: 'S', exact: true }).click(); await page.waitForTimeout(200)
  const col = await page.evaluate(() => { const p = [...document.querySelectorAll('main p')].find((x) => /Last one/.test(x.textContent)); return p && getComputedStyle(p).color })
  is(col === 'rgb(255, 123, 23)', '[pp-3] "Last one" is the bright orange', col); await ctx.close()
}
// ---- mutations
for (const [name, css, w, broke] of [
  ['the logo as uploaded', '.brand-mark{filter:none!important}', 390, (m) => !/invert/.test(m.filter)],
  ['the note centred', 'main p{text-align:center!important}', 390, (m) => m.noteOff > 2],
  ['loose buttons', '.buy-row{display:flex!important}', 1280, (m) => !rowOk(m, 1280)],
  ['the plate as wide as the column', '.plate-narrow{width:auto!important}', 1280, (m) => Math.abs(m.stage.w - m.plate.w) > 2],
  ['four cards on three columns', '.related-grid>:nth-child(4){display:flex!important}', 768, (m) => m.cards % m.perRow !== 0],
]) { const { page, ctx } = await open(w, 'en', { css }); const m = await measure(page); is(broke(m), `MUTANT ${name} is noticed`, m); await ctx.close() }
await browser.close()
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
