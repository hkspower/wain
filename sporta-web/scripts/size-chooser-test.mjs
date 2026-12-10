// SIZE CHOOSER 1210 of public/sporta-product-fix.css (owner, 2026-12-10: "improve size choicer layout ux ui").
//   npm run test:size-chooser     (rig-free: a fixture of the live size card, the repo's real CSS; no network)
//
// The size chips' section changes LOOK only. On the fixture, with the real CSS, light and dark, 390 and 1280 px:
//   [chip-0] the chips' boxes are identical with the section and with it cut out (no line moves, nothing is re-measured)
//   [chip-1] an unselected chip's outline is at least 3:1 against its card (WCAG 1.4.11), in light and dark; its words are ink, weight 600
//   [chip-2] the selected chip is the logo orange with ink words at least 4.5:1, weight 700
//   [chip-3] a sold-out chip (disabled, and the live stock read's data-sporta-gone) has a grey fill, a dashed outline, and muted words
//            that are at least 4.5:1 on that fill and differ from the unselected words
//   [chip-4] the dark theme's sold-out chip reads at least 4.5:1 on its fill
// MUTATION: the section cut; the outline lightened; the sold-out words back to ink; the selected weight removed; the dark outline removed;
// a padding change (the box grows). Each must turn at least one check red.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CSS = readFileSync(path.join(ROOT, 'public/sporta-product-fix.css'), 'utf8')
const START = '/* ==== SIZE CHOOSER 1210'
const END = '/* ==== end SIZE CHOOSER 1210 */'
const s = CSS.indexOf(START), e = CSS.indexOf(END)
if (s < 0 || e < s) throw new Error('SIZE CHOOSER 1210 section not found in public/sporta-product-fix.css')
const SECTION = CSS.slice(s, e + END.length)
const WITHOUT = CSS.slice(0, s) + CSS.slice(e + END.length)

const CHIPS = ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL']
const CARD_LIGHT = 'rgb(255, 255, 255)' // the fixture's card: white on the white page
const CARD_DARK = 'rgb(27, 32, 38)'     // the dark card the shop draws (#1b2026)
const CARD = '<div class="storefront-root"><main><section><div id="product-size-options" class="rounded-2xl border p-4">'
  + '<div class="flex"><span>Size</span></div>'
  + '<div role="group" aria-label="Size" class="grid">'
  + '<button type="button" disabled aria-pressed="false">S</button>'
  + '<button type="button" aria-pressed="true">M</button>'
  + '<button type="button" aria-pressed="false">L</button>'
  + '<button type="button" aria-pressed="false">XL</button>'
  + '<button type="button" aria-pressed="false" data-sporta-gone="" aria-disabled="true">2XL</button>'
  + '<button type="button" aria-pressed="false">3XL</button>'
  + '<button type="button" aria-pressed="false">4XL</button>'
  + '<button type="button" aria-pressed="false">5XL</button>'
  + '</div></div></section></main></div>'
// The compiled build paints the selected chip orange and its words ink (a rule this section does not own); the fixture carries those two
// declarations inline so the section is tested on top of the colours it really sits on.
const PAGE = '<!doctype html><html lang="en" dir="ltr"><head><meta charset="utf-8"><title>fixture</title></head><body style="margin:0;background:#fff">'
  + CARD.replace('<button type="button" aria-pressed="true">M</button>', '<button type="button" aria-pressed="true" style="background-color:#FF7B17;color:#171a1e">M</button>')
  + '</body></html>'

function luminance(rgb) {
  const [r, g, b] = rgb.map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4) })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
function parseRgb(v) { const m = /rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/.exec(v || ''); return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null }
function contrast(a, b) {
  const x = parseRgb(a), y = parseRgb(b)
  if (!x || !y) return 0
  const [hi, lo] = [luminance(x), luminance(y)].sort((p, q) => q - p)
  return (hi + 0.05) / (lo + 0.05)
}

async function measure(browser, css, width, dark) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  await page.route('https://sizes.fixture.test/**', (route) => {
    const u = new URL(route.request().url())
    if (u.pathname === '/chooser.css') return route.fulfill({ status: 200, contentType: 'text/css', body: css })
    return route.fulfill({ status: 200, contentType: 'text/html', body: PAGE })
  })
  await page.goto('https://sizes.fixture.test/product/x', { waitUntil: 'load' })
  await page.evaluate(() => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://sizes.fixture.test/chooser.css'; document.head.appendChild(l) })
  await page.waitForFunction(() => [...document.styleSheets].length > 0)
  await page.waitForTimeout(250)
  if (dark) await page.evaluate(() => { document.documentElement.dataset.theme = 'dark' })
  await page.waitForTimeout(120)
  const data = await page.evaluate(() => {
    const card = document.getElementById('product-size-options')
    const pick = (b) => {
      const cs = getComputedStyle(b), box = b.getBoundingClientRect(), card2 = getComputedStyle(card)
      return { text: b.textContent.trim(), rect: [Math.round(box.x), Math.round(box.y), Math.round(box.width), Math.round(box.height)],
        border: cs.borderTopColor, bstyle: cs.borderTopStyle, bg: cs.backgroundColor, fg: cs.color, weight: cs.fontWeight, opacity: cs.opacity, card: card2.backgroundColor }
    }
    return { card: card.getBoundingClientRect().height, chips: [...card.querySelectorAll('[role="group"] > button')].map(pick) }
  })
  await ctx.close()
  return data
}

function evaluateChecks(light, dark, withSection) {
  const out = []
  const check = (name, ok) => out.push([name, !!ok])
  const ch = (d, text) => d.chips.find((c) => c.text === text)
  if (withSection) {
    // [chip-1] unselected: outline vs the card (white in light, dark card in dark), ink words, weight 600
    const un = ch(light, 'L'), unDark = ch(dark, 'L')
    check('[chip-1] an unselected chip outline is at least 3:1 against the white card', contrast(un.border, CARD_LIGHT) >= 3)
    check('[chip-1] an unselected chip reads ink (#171a1e) at weight 600', un.fg === 'rgb(23, 26, 30)' && un.weight === '600')
    check('[chip-1] dark: an unselected outline is at least 3:1 against the dark card', contrast(unDark.border, CARD_DARK) >= 3)
    // [chip-2] selected
    const sel = ch(light, 'M')
    check('[chip-2] the selected chip is the logo orange', sel.bg === 'rgb(255, 123, 23)')
    check('[chip-2] the selected chip reads ink on orange at least 4.5:1, weight 700', contrast(sel.fg, sel.bg) >= 4.5 && sel.weight === '700')
    // [chip-3] sold out (disabled and the stock read's mark)
    const dis = ch(light, 'S'), gone = ch(light, '2XL')
    for (const [name, c] of [['disabled', dis], ['stock-marked', gone]]) {
      check('[chip-3] a sold-out chip (' + name + ') has the grey fill', c.bg === 'rgb(241, 242, 244)')
      check('[chip-3] a sold-out chip (' + name + ') has a dashed outline', c.bstyle === 'dashed')
      check('[chip-3] a sold-out chip (' + name + ') reads at least 4.5:1 on its fill', contrast(c.fg, c.bg) >= 4.5)
      check('[chip-3] a sold-out chip (' + name + ') reads muted, not ink', c.fg !== un.fg)
      check('[chip-3] a sold-out chip (' + name + ') is not faded (opacity 1): the muted words carry the state', c.opacity === '1')
    }
    // [chip-4] dark sold out
    const darkDis = ch(dark, 'S')
    check('[chip-4] dark: a sold-out chip reads at least 4.5:1 on its dark fill', contrast(darkDis.fg, darkDis.bg) >= 4.5)
  }
  return out
}

const MUTANTS = [
  ['the section cut out', (css) => WITHOUT],
  ['the outline lightened to #c8ccd1', (css) => css.replace('border-color: #7c838c;', 'border-color: #c8ccd1;')],
  ['the sold-out words back to ink', (css) => css.replace('  border-color: #9aa1aa;\n  color: #5b6573;', '  border-color: #9aa1aa;\n  color: #171a1e;')],
  ['the selected weight removed', (css) => css.replace('#product-size-options [role="group"] > button[aria-pressed="true"] {\n  font-weight: 700;\n}', '')],
  ['the dark outline removed', (css) => css.replace('html[data-theme="dark"] #product-size-options [role="group"] > button:not(:disabled):not([data-sporta-gone]):not([aria-pressed="true"]) {\n  border-color: #6e7782;', 'html[data-theme="dark"] #product-size-options [role="group"] > button:not(:disabled):not([data-sporta-gone]):not([aria-pressed="true"]) {\n  border-color: #1b2026;')],
  ['the live stock fade (opacity .45) back on a sold-out chip', (css) => css.replace('  color: #5b6573;\n  opacity: 1;\n}', '  color: #5b6573;\n  opacity: .45;\n}')],
  ['the dashed outline removed from sold-out chips', (css) => css.replace('  border-style: dashed;\n  border-color: #9aa1aa;', '  border-color: #9aa1aa;')],
  ['a padding change (the chip grows)',(css) => css.replace('  border-color: #7c838c;\n  color: #171a1e;\n  font-weight: 600;', '  border-color: #7c838c;\n  color: #171a1e;\n  font-weight: 600;\n  padding: .5rem .75rem;')],
]

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
  let pass = 0, fail = 0
  try {
    // [chip-0] the boxes do not move: with and without the section, light and dark, phone and desktop
    for (const width of [390, 1280]) {
      const withS = await measure(browser, CSS, width, false)
      const cut = await measure(browser, WITHOUT, width, false)
      const same = JSON.stringify(withS.chips.map((c) => c.rect)) === JSON.stringify(cut.chips.map((c) => c.rect)) && withS.card === cut.card
      if (same) pass++; else { fail++; console.log('FAIL [chip-0] boxes move at ' + width + 'px: ' + JSON.stringify(withS.chips.map((c) => c.rect)) + ' vs ' + JSON.stringify(cut.chips.map((c) => c.rect))) }
    }
    const light = await measure(browser, CSS, 390, false)
    const dark = await measure(browser, CSS, 390, true)
    const base = evaluateChecks(light, dark, true)
    for (const [name, ok] of base) { if (ok) pass++; else { fail++; console.log('FAIL ' + name) } }
    console.log('control (the real section): ' + base.filter(([, ok]) => ok).length + ' ok of ' + base.length)

    let survived = 0
    const boxesCut = JSON.stringify((await measure(browser, WITHOUT, 390, false)).chips.map((c) => c.rect))
    for (const [name, mutate] of MUTANTS) {
      const css = mutate(CSS)
      if (css === CSS) throw new Error('mutant did not change the CSS: ' + name)
      let red = 0
      try {
        const l = await measure(browser, css, 390, false)
        const d = await measure(browser, css, 390, true)
        const boxesMoved = JSON.stringify(l.chips.map((c) => c.rect)) !== boxesCut
        red = evaluateChecks(l, d, true).filter(([, ok]) => !ok).length + (boxesMoved ? 1 : 0)
      } catch (err) { red = 1 }
      if (red === 0) { survived++; console.log('MUTANT SURVIVED ' + name) }
    }
    console.log('mutants: ' + (MUTANTS.length - survived) + ' of ' + MUTANTS.length + ' turned a check red')
    if (survived) fail++
  } finally {
    await browser.close()
  }
  console.log('size-chooser: ' + pass + ' ok, ' + fail + ' FAIL')
  process.exit(fail ? 1 : 0)
}

main().catch((err) => { console.error(err); process.exit(1) })
