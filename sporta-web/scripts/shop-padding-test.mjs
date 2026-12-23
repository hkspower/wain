// PRODUCTS PADDING 1220 (2026-12-17, owner: "make padding products page"): the spacing of the products grid page (/shop, and its
// category and brand views, the same component). See PRODUCTS PADDING 1220 in CLAUDE.md for the numbers and the reasons.
//
//   npm run test:shop-padding        (needs the rig: bash scripts/sandbox.sh, or BASE= any server of the build)
//
// The spec, measured on the built page (every value is in rem: the root font size follows the viewport):
//   side gutter     1rem at every width (unchanged). It is the edge of the header's logo and bag, so the grid, the count row
//                   and the header's content row all sit on it. A wider gutter from 1280 px was tried and REJECTED: it pulled
//                   the grid 16 px inside the header, and the header and the grid stopped lining up.
//   column gap      1rem at every width (a phone was 0.75rem). A wider column gap from 768 px was tried and REJECTED: the cards
//                   got narrower and more product names were cut short (measured: 1024 px, 2 of 24 names to 6 of 24).
//   row gap         2.5rem at every width (was 2rem).
//   top and bottom  3rem below 1024 px (unchanged), 4rem from 1024 px (a laptop gets room above and below the grid).
// Also asserted: the count row and the grid and the header's content row share their outer edges; the grid runs between the
// gutters and its first row reaches both of them (either reading direction); no sideways scroll; at 1280 and 1440 px no product
// name is cut short (only when the page has names to check).
//
// MUTATION: the rejected changes and the old values, injected over the real page, must each turn their own check red.
import { chromium } from 'playwright'

const BASE = process.env.BASE || 'http://127.0.0.1:8096'
// the widths on both sides of every breakpoint the spacing uses (640, 768, 1024, 1280) and the phone extremes
const WIDTHS = [320, 390, 640, 767, 768, 1023, 1024, 1199, 1200, 1279, 1280, 1440, 1600, 1920]

let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })

async function open(w, lang, css = '') {
  const ctx = await browser.newContext({ viewport: { width: w, height: 844 }, deviceScaleFactor: 1, isMobile: w < 800, hasTouch: w < 800 })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(e.message.slice(0, 140)))
  await page.route(/typekit|fonts\.googleapis|gstatic/, (r) => r.abort())
  await page.goto(`${BASE}/shop?lang=${lang}`, { waitUntil: 'networkidle' })
  await page.evaluate(() => {
    const sec = document.querySelector('main section')
    if (sec) { sec.id = 'shop-s'; const g = [...sec.querySelectorAll(':scope > div')].find((d) => d.className.includes('grid')); if (g) g.id = 'shop-g' }
  })
  if (css) await page.addStyleTag({ content: css })
  await page.waitForFunction(() => document.querySelectorAll('#shop-g > *').length >= 4, null, { timeout: 15000 })
  await page.waitForTimeout(300)
  return { ctx, page, errs }
}

// `screenW` is the width the test asked for. It is NOT window.innerWidth: in mobile emulation the layout viewport widens to
// fit an overflowing page, so innerWidth follows the overflow and would hide it (measured: a 110vw grid on a 390 px screen
// reported innerWidth 445).
const measure = (page, screenW) => page.evaluate((W) => {
  const sec = document.getElementById('shop-s'), grid = document.getElementById('shop-g')
  const g = getComputedStyle(grid), s = getComputedStyle(sec)
  const cards = [...grid.children]
  const h3 = [...grid.querySelectorAll('h3')]
  const gb = grid.getBoundingClientRect(), sb = sec.getBoundingClientRect()
  const countRow = sec.firstElementChild.getBoundingClientRect()
  // the header's content row: its first and last items are the outer edges the page's own content must share
  // (outer extremes, not the first and last DOM items: Arabic lays the row out right to left)
  // (the row is marked: the header's <nav> is the menu row since TOP BAR 1223, and its tabs stand on a narrower gutter)
  const hdrRow = document.querySelector('.app-header [data-top-row]') ?? document.querySelector('.app-header nav')?.firstElementChild
  const hdrKids = hdrRow ? [...hdrRow.children].map((k) => k.getBoundingClientRect()).filter((r) => r.width > 0) : []
  const hdrL = hdrKids.length ? Math.min(...hdrKids.map((r) => r.left)) : null
  const hdrR = hdrKids.length ? Math.max(...hdrKids.map((r) => r.right)) : null
  // the first row, whichever way the page reads (Arabic lays the first card on the right)
  const top0 = cards[0].getBoundingClientRect().top
  const row = cards.map((c) => c.getBoundingClientRect()).filter((r) => Math.abs(r.top - top0) < 2)
  return {
    vw: W,
    rem: parseFloat(getComputedStyle(document.documentElement).fontSize) || 16,
    padL: parseFloat(s.paddingLeft), padR: parseFloat(s.paddingRight),
    padT: parseFloat(s.paddingTop), padB: parseFloat(s.paddingBottom),
    secL: sb.left, secR: sb.right,
    gridL: gb.left, gridR: gb.right,
    colGap: parseFloat(g.columnGap), rowGap: parseFloat(g.rowGap),
    firstL: Math.min(...row.map((r) => r.left)), lastR: Math.max(...row.map((r) => r.right)),
    countL: countRow.left, countR: countRow.right,
    hdrL, hdrR,
    widestR: Math.max(...cards.map((c) => c.getBoundingClientRect().right)),
    docW: document.documentElement.scrollWidth,
    cut: h3.filter((e) => e.scrollHeight > e.clientHeight + 2).length,
    names: h3.length,
  }
}, screenW)

const near = (a, b, tol) => a != null && b != null && Math.abs(a - b) <= tol

// What the spec says a page at this width must show: a list of faults, each starting with the name of its check.
function faults(m) {
  const bad = []
  const r = m.rem
  // rem-relative checks: the tolerance is a fraction of a rem (0.02 rem is well under half a pixel at 16 px)
  if (Math.abs(m.padL / r - 1) > 0.02 || Math.abs(m.padR / r - 1) > 0.02) bad.push(`gutter ${m.padL.toFixed(1)}/${m.padR.toFixed(1)} px, want ${r.toFixed(1)}`)
  const vert = m.vw >= 1024 ? 4 : 3
  if (Math.abs(m.padT / r - vert) > 0.02 || Math.abs(m.padB / r - vert) > 0.02) bad.push(`vertical padding ${m.padT.toFixed(1)}/${m.padB.toFixed(1)} px, want ${(vert * r).toFixed(1)}`)
  if (Math.abs(m.colGap / r - 1) > 0.02) bad.push(`column gap ${m.colGap.toFixed(1)} px, want ${r.toFixed(1)}`)
  if (Math.abs(m.rowGap / r - 2.5) > 0.02) bad.push(`row gap ${m.rowGap.toFixed(1)} px, want ${(2.5 * r).toFixed(1)}`)
  // alignment, in px: the grid is between its gutters; the count row and the header share the grid's outer edges
  if (!near(m.gridL, m.secL + m.padL, 1) || !near(m.gridR, m.secR - m.padR, 1)) bad.push(`grid runs ${m.gridL.toFixed(1)}-${m.gridR.toFixed(1)}, not between the gutters`)
  if (!near(m.firstL, m.gridL, 1) || !near(m.lastR, m.gridR, 1)) bad.push(`first row runs ${m.firstL.toFixed(1)}-${m.lastR.toFixed(1)}, grid ${m.gridL.toFixed(1)}-${m.gridR.toFixed(1)}`)
  if (!near(m.countL, m.gridL, 1) || !near(m.countR, m.gridR, 1)) bad.push(`count row runs ${m.countL.toFixed(1)}-${m.countR.toFixed(1)}, grid ${m.gridL.toFixed(1)}-${m.gridR.toFixed(1)}`)
  if (m.hdrL != null && (!near(m.hdrL, m.gridL, 1.5) || !near(m.hdrR, m.gridR, 1.5))) bad.push(`header row runs ${m.hdrL.toFixed(1)}-${m.hdrR.toFixed(1)}, grid ${m.gridL.toFixed(1)}-${m.gridR.toFixed(1)} (the header and the page must share their edges)`)
  if (m.docW > m.vw) bad.push(`the page is ${m.docW}px wide on a ${m.vw}px screen`)
  if (m.widestR > m.vw + 0.5) bad.push(`a card reaches ${m.widestR.toFixed(1)} on a ${m.vw}px screen`)
  return bad
}

// ---- the spec at every width, in both languages
for (const w of WIDTHS) for (const lang of ['en', 'ar']) {
  const tag = `${w} ${lang}`
  const { ctx, page, errs } = await open(w, lang)
  const m = await measure(page, w)
  const bad = faults(m)
  is(bad.length === 0, `${tag}: the products page spacing is the spec (gutter ${m.padL.toFixed(1)} px, column ${m.colGap.toFixed(1)} px, row ${m.rowGap.toFixed(1)} px)`, bad.join('; '))
  if (w === 1280 || w === 1440) {
    is(m.names >= 12 && m.cut === 0, `${tag}: no product name is cut short (${m.cut} of ${m.names} on the page)`, `${m.cut} of ${m.names}`)
  }
  is(errs.length === 0, `${tag}: no page errors`, errs.join(' | '))
  await ctx.close()
}

// ---- MUTATION: each rejected change and each old value, injected over the real page, turns its own check red.
// The mutant's own numbers travel with its result, so a failure says what was measured.
async function mutantFaults(css, w, lang = 'en') {
  const { ctx, page } = await open(w, lang, css)
  const m = await measure(page, w)
  const bad = faults(m)
  bad.push(`[measured: page ${m.docW}px wide on ${m.vw}px, widest card ${m.widestR.toFixed(0)}px]`)
  await ctx.close()
  return bad
}
const has = (bad, prefix) => bad.some((b) => b.startsWith(prefix))
{
  const bad = await mutantFaults('@media (min-width:1280px){#shop-s{padding-inline:2rem!important}}', 1280)
  is(has(bad, 'gutter') && has(bad, 'header row'), `MUTANT the rejected 2rem gutter from 1280 px: the gutter AND the header alignment go red (${bad.join('; ')})`)
}
{
  const bad = await mutantFaults('@media (min-width:1200px){#shop-s{padding-inline:2rem!important}}', 1200)
  is(has(bad, 'gutter'), `MUTANT a 2rem gutter from 1200 px (the breakpoint moved): the check at 1200 goes red (${bad.join('; ')})`)
}
{
  const bad = await mutantFaults('#shop-g{column-gap:.75rem!important}', 390)
  is(has(bad, 'column gap'), `MUTANT the phone's old 0.75rem column gap: the column check goes red (${bad.join('; ')})`)
}
{
  const bad = await mutantFaults('#shop-g{row-gap:2rem!important}', 768)
  is(has(bad, 'row gap'), `MUTANT the old 2rem rows: the row check goes red (${bad.join('; ')})`)
}
{
  const bad = await mutantFaults('@media (min-width:1024px){#shop-s{padding-top:3rem!important;padding-bottom:3rem!important}}', 1280)
  is(has(bad, 'vertical padding'), `MUTANT the old 3rem above and below the grid on a laptop: the vertical check goes red (${bad.join('; ')})`)
}
{
  const bad = await mutantFaults('#shop-g{margin-inline:8px!important}', 390)
  is(has(bad, 'grid runs') || has(bad, 'first row'), `MUTANT the grid pushed 8 px in from both gutters: the alignment check goes red (${bad.join('; ')})`)
}
{
  const bad = await mutantFaults('#shop-g{width:110vw!important}', 390)
  is(has(bad, 'the page is') || has(bad, 'a card reaches'), `MUTANT a grid wider than the screen: the sideways-scroll check goes red (${bad.join('; ')})`)
}
{
  const bad = await mutantFaults('#shop-s > div:first-child{margin-inline:12px!important}', 390)
  is(has(bad, 'count row'), `MUTANT the count row inset by 12 px on its own: the count row check goes red (${bad.join('; ')})`)
}
{
  // the name check is not in faults(): it is the cut count at 1280 and 1440, so the mutant is measured the same way
  const { ctx, page } = await open(1280, 'en', '#shop-g h3{max-width:5ch!important}')
  const m = await measure(page, 1280)
  await ctx.close()
  is(m.names >= 12 && m.cut > 0, `MUTANT the product names squeezed to 5 characters: the name check goes red (${m.cut} of ${m.names} cut)`)
}
{
  // the whole old spacing together: the three values the old page had, and each must be named
  const OLD = '#shop-g{column-gap:.75rem!important;row-gap:2rem!important}@media (min-width:1024px){#shop-s{padding-top:3rem!important;padding-bottom:3rem!important}}'
  const bad = await mutantFaults(OLD, 1440)
  is(has(bad, 'column gap') && has(bad, 'row gap') && has(bad, 'vertical padding'), `MUTANT the whole old spacing at 1440 px: the column, row and vertical checks all go red (${bad.map((b) => b.split(' ')[0]).join(', ')})`)
}

console.log(`\n${pass} ok, ${fail} FAIL`)
await browser.close()
process.exit(fail ? 1 : 0)
