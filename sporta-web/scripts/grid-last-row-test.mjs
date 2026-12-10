// GRID LAST ROW 1210 of public/sporta-shadows.css (owner, 2026-12-10: "improve grids layout").
//   npm run test:grid-last-row     (rig-free: a fixture of the shop grid's markup with the real CSS sections; no network)
//
// From 1600px the shop grid is five across (FULL WIDTH 1220). A page of 32 products used to end with two cards on the left.
// The GRID LAST ROW 1210 section makes the grid a wrapping row whose last row is centred. On the fixture, at 1920 px:
//   [last-0] at 1440 px the grid is still a grid (four across, nothing of the new section applies)
//   [last-1] every card is the same width (one fifth of the row less the 20px gutters)
//   [last-2] every full row is five cards, with a 20px gutter between cards
//   [last-3] the last row is centred: the space left of its first card equals the space right of its last card (within 1px)
//   [last-4] no card leaves the grid (its box is inside the grid's box)
//   [last-5] a page of five or more cards with a last row of one, two, three or four: every count centres its last row
// MUTATION: the section cut out; the last row left-aligned; the gutter changed to 40px; the card width changed to a quarter.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CSS = readFileSync(path.join(ROOT, 'public/sporta-shadows.css'), 'utf8')
const START = '/* ==== GRID LAST ROW 1210'
const END = '/* ==== end GRID LAST ROW 1210 */'
const s = CSS.indexOf(START), e = CSS.indexOf(END)
if (s < 0 || e < s) throw new Error('GRID LAST ROW 1210 section not found in public/sporta-shadows.css')
const SECTION = CSS.slice(s, e + END.length)
// A mutant must change the section: a replacement that finds nothing would leave the real rule in place and pass for a survivor.
const mutate = (from, to) => {
  if (!SECTION.includes(from)) throw new Error('mutant text not in the section: ' + from)
  return SECTION.replaceAll(from, to)
}
const FULL_START = CSS.indexOf('/* ==== FULL WIDTH 1220')
const FULL_END = CSS.indexOf('/* ==== end FULL WIDTH 1220 */')
if (FULL_START < 0 || FULL_END < FULL_START) throw new Error('FULL WIDTH 1220 section not found')
const FULL = CSS.slice(FULL_START, FULL_END + '/* ==== end FULL WIDTH 1220 */'.length)

// The grid as the live build draws it before the full-width rules: four columns, a 20px gutter, cards of a photo and a name.
const BASE = '.product-grid.grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 20px; }'
  + ' .product-grid-card { min-width: 0; } .product-grid-card > div { height: 500px; background: #ccc; }'
const page = (n) => '<!doctype html><html lang="en"><head><meta charset="utf-8"></head><body style="margin:0">'
  + '<div class="storefront-root"><main class="catalog-page"><div class="product-grid grid">'
  + Array.from({ length: n }, (_, i) => '<article class="product-grid-card"><div>' + i + '</div></article>').join('')
  + '</div></main></div></body></html>'

async function measure(browser, css, n, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' })
  const pg = await ctx.newPage()
  await pg.route('https://grid.fixture.test/**', (route) => {
    const u = new URL(route.request().url())
    if (u.pathname === '/grid.css') return route.fulfill({ status: 200, contentType: 'text/css', body: BASE + ' ' + css })
    return route.fulfill({ status: 200, contentType: 'text/html', body: page(n).replace('<head>', '<head><link rel="stylesheet" href="https://grid.fixture.test/grid.css">') })
  })
  await pg.goto('https://grid.fixture.test/shop', { waitUntil: 'load' })
  await pg.waitForTimeout(150)
  const data = await pg.evaluate(() => {
    const grid = document.querySelector('.product-grid.grid')
    const g = grid.getBoundingClientRect()
    const cards = [...grid.children].map((c) => c.getBoundingClientRect())
    const tops = [...new Set(cards.map((c) => Math.round(c.top)))]
    return {
      display: getComputedStyle(grid).display, g: [g.left, g.right],
      cards: cards.map((c) => [c.left, c.right, c.top, c.bottom, c.width]),
      rows: tops.map((t) => cards.filter((c) => Math.round(c.top) === t).map((c) => [c.left, c.right, c.width])),
    }
  })
  await ctx.close()
  return data
}

function checks(d, n, width) {
  const out = []
  const ok = (name, cond) => out.push([name, !!cond])
  if (width === 1440) { ok('[last-0] at 1440 px the grid is still a grid', d.display === 'grid'); return out }
  const want = (d.g[1] - d.g[0] - 80) / 5
  ok('[last-1] every card is one fifth of the row less the gutters', d.cards.every((c) => Math.abs(c[4] - want) <= 0.6))
  const fullRows = d.rows.slice(0, -1)
  ok('[last-2] every full row is five cards, 20px apart', fullRows.every((r) => r.length === 5 && r.every((c, i) => i === 0 || Math.abs(c[0] - r[i - 1][1] - 20) <= 0.6)))
  const last = d.rows[d.rows.length - 1]
  const left = last[0][0] - d.g[0], right = d.g[1] - last[last.length - 1][1]
  ok('[last-3] the last row is centred (' + last.length + ' cards)', last.length === 5 || Math.abs(left - right) <= 1)
  ok('[last-4] no card leaves the grid', d.cards.every((c) => c[0] >= d.g[0] - 0.5 && c[1] <= d.g[1] + 0.5))
  return out
}

const CASES = [[32, 1920], [24, 1920], [25, 1920], [21, 1920], [6, 1920], [3, 1920], [32, 1440]]

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
  let pass = 0, fail = 0
  const run = async (css) => {
    const res = []
    for (const [n, w] of CASES) {
      const d = await measure(browser, css, n, w)
      for (const [name, ok] of checks(d, n, w)) res.push([`${name} [${n} cards at ${w}px]`, ok])
    }
    return res
  }
  try {
    const base = await run(FULL + ' ' + SECTION)
    for (const [name, ok] of base) { if (ok) pass++; else { fail++; console.log('FAIL ' + name) } }
    console.log('control (the real sections): ' + base.filter(([, ok]) => ok).length + ' ok of ' + base.length)

    const mutants = [
      ['the section cut out', FULL],
      ['the last row left-aligned', FULL + ' ' + mutate('justify-content: center;', 'justify-content: flex-start;')],
      ['the gutter 40px', FULL + ' ' + mutate('gap: 20px;', 'gap: 40px;')],
      ['the cards a quarter wide', FULL + ' ' + mutate('calc((100% - 80px) / 5)', '25%')],
    ]
    let survived = 0
    for (const [name, css] of mutants) {
      let red = 0
      try { red = (await run(css)).filter(([, ok]) => !ok).length } catch (err) { red = 1 }
      if (red === 0) { survived++; console.log('MUTANT SURVIVED ' + name) }
    }
    console.log('mutants: ' + (mutants.length - survived) + ' of ' + mutants.length + ' turned a check red')
    if (survived) fail++
  } finally {
    await browser.close()
  }
  console.log('grid-last-row: ' + pass + ' ok, ' + fail + ' FAIL')
  process.exit(fail ? 1 : 0)
}

main().catch((err) => { console.error(err); process.exit(1) })
