// The home features band rules (the last section of public/sporta-home-trim.css), proven on the live markup.
//
//   npm run test:home-features      (no sandbox needed: a fixture, the live rules, the add-on CSS)
//
// Each assertion is geometry, at every width from 1280 down to 320 and in both directions (Arabic, RTL,
// is the default language; English is LTR):
//
//   from 720px   three cards in a row, equal width and height, the title and its sub on ONE line each
//                (the live layout broke "الدفع عند الاستلام" onto two lines at 720-800px)
//   720-959px    each card stacked: tile on top, title and sub centred under it
//   960px up     one row: tile on the start side, group centred in the card (the live build pins it to
//                the start edge below 1024px, leaving the other half of the card empty)
//   sizes        tile 2.875rem, title 1rem / 800, sub .875rem; the sub keeps 4.5:1 contrast
//   under 720    one card per row (FEATURES BAND 1119, 2026-11-19): the group centred in the card (the live build pinned it to the start edge and
//                left 43-72% of every card empty), the three tiles in ONE column, tile 2.625rem as the live build has it, the card no taller than before
//   rows         wherever the card is a row (under 720 and from 960px) the title and the sub share the start edge of their block. CENTER-1118 of
//                sporta-shadows.css centres both lines, which floated the title 13-25px in from the sub; the rule is loaded from the real file here
//   always       nothing overflows sideways
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { page } from './fixtures/home-features.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const ADDON = readFileSync(join(ROOT, 'public/sporta-home-trim.css'), 'utf8')
// the REAL CENTER-1118 rule that centres the title and the sub (public/sporta-shadows.css [center-1]), and the wrappers it is scoped to
const SHADOWS = readFileSync(join(ROOT, 'public/sporta-shadows.css'), 'utf8')
const CENTER = SHADOWS.slice(SHADOWS.indexOf('/* [center-1] */'), SHADOWS.indexOf('/* [center-2]'))
if (!/home-feature-title/.test(CENTER) || CENTER.length < 200) { console.log('FAIL could not read the CENTER-1118 [center-1] rule from sporta-shadows.css'); process.exit(1) }
const html = (lang, css) => page(lang, css).replace('<body>', '<body><div class="storefront-root"><main>').replace('</body>', '</main></div></body>')

let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  — ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 60 - t.length))}`)

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' })

const measure = () => {
  const root = parseFloat(getComputedStyle(document.documentElement).fontSize)
  const rtl = getComputedStyle(document.documentElement).direction === 'rtl'
  const cards = [...document.querySelectorAll('.home-feature-item')].map((c) => {
    const r = (e) => e.getBoundingClientRect()
    const icon = c.querySelector('.home-feature-icon'), box = c.querySelector(':scope > div')
    const title = c.querySelector('.home-feature-title'), sub = c.querySelector('.home-feature-sub')
    const lines = (e) => { const g = document.createRange(); g.selectNodeContents(e); return new Set([...g.getClientRects()].map((x) => Math.round(x.top))).size }
    const textRect = (e) => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect() }
    const cs = getComputedStyle(c), ts = getComputedStyle(title), ss = getComputedStyle(sub), is_ = getComputedStyle(icon)
    const tr = textRect(title), sr = textRect(sub)
    const textLeft = Math.min(tr.left, sr.left), textRight = Math.max(tr.right, sr.right)
    return {
      card: r(c), icon: r(icon), title: tr, sub: sr, textLeft, textRight,
      titleLines: lines(title), subLines: lines(sub),
      dir: cs.flexDirection, justify: cs.justifyContent, textAlign: cs.textAlign, titleAlign: ts.textAlign, subAlign: ss.textAlign,
      iconPx: parseFloat(is_.width), titlePx: parseFloat(ts.fontSize), titleW: ts.fontWeight, subPx: parseFloat(ss.fontSize),
      subColor: ss.color, bg: cs.backgroundColor, boxLeft: r(box).left, boxRight: r(box).right,
    }
  })
  return { root, rtl, cards, over: document.documentElement.scrollWidth - innerWidth }
}
const lum = (rgb) => { const [r, g, b] = rgb.match(/[\d.]+/g).slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

for (const lang of ['ar', 'en']) {
  for (const w of [1280, 1100, 1024, 960, 959, 900, 800, 720, 719, 600, 390, 360, 320]) {
    head(`${lang} ${w}px`)
    const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, locale: lang === 'ar' ? 'ar-KW' : 'en-US' })
    const pg = await ctx.newPage()
    await pg.setContent(html(lang, CENTER + '\n' + ADDON))
    const m = await pg.evaluate(measure)
    const C = m.cards, c0 = C[0]
    const near = (a, b, t) => Math.abs(a - b) <= t
    is(C.length === 3, 'three cards')
    is(m.over <= 0, 'nothing overflows sideways', `${m.over}px`)
    const lefts = new Set(C.map((c) => Math.round(c.card.left)))
    if (w >= 720) {
      is(lefts.size === 3, 'three cards side by side', `${lefts.size} columns`)
      is(C.every((c) => near(c.card.width, c0.card.width, 1.5) && near(c.card.height, c0.card.height, 1)), 'equal width and height', C.map((c) => Math.round(c.card.width) + 'x' + Math.round(c.card.height)).join(' '))
      is(C.every((c) => c.titleLines === 1 && c.subLines === 1), 'every title and sub is on one line', C.map((c) => c.titleLines + '/' + c.subLines).join(' '))
      is(C.every((c) => near(c.iconPx, 2.875 * m.root, 0.6)), 'tile is 2.875rem', C.map((c) => c.iconPx).join(' '))
      is(C.every((c) => near(c.titlePx, m.root, 0.3) && c.titleW === '800' && near(c.subPx, 0.875 * m.root, 0.3)), 'title 1rem / 800, sub .875rem', `${c0.titlePx}/${c0.titleW}/${c0.subPx}`)
      is(C.every((c) => ratio(c.subColor, c.bg) >= 4.5), 'the sub keeps 4.5:1 contrast', C.map((c) => ratio(c.subColor, c.bg).toFixed(1)).join(' '))
      const mid = (c) => (c.card.left + c.card.right) / 2
      if (w < 960) {
        is(C.every((c) => c.dir === 'column'), 'stacked: tile on top')
        is(C.every((c) => c.icon.bottom <= Math.min(c.title.top, c.sub.top) + 1), 'the tile sits above the title')
        is(C.every((c) => near((c.icon.left + c.icon.right) / 2, mid(c), 1.5)), 'the tile is centred in the card', C.map((c) => ((c.icon.left + c.icon.right) / 2 - mid(c)).toFixed(1)).join(' '))
        is(C.every((c) => near((c.title.left + c.title.right) / 2, mid(c), 2) && near((c.sub.left + c.sub.right) / 2, mid(c), 2)), 'title and sub are centred under it', C.map((c) => ((c.title.left + c.title.right) / 2 - mid(c)).toFixed(1)).join(' '))
      } else {
        is(C.every((c) => c.dir === 'row'), 'one row: tile beside the text')
        const gl = (c) => Math.min(c.icon.left, c.textLeft), gr = (c) => Math.max(c.icon.right, c.textRight)
        is(C.every((c) => near(gl(c) - c.card.left, c.card.right - gr(c), 2)), 'the group is centred in the card', C.map((c) => (gl(c) - c.card.left).toFixed(1) + '|' + (c.card.right - gr(c)).toFixed(1)).join('  '))
        is(C.every((c) => (m.rtl ? c.icon.left >= c.textRight - 1 : c.icon.right <= c.textLeft + 1)), 'the tile is on the start side', m.rtl ? 'rtl' : 'ltr')
        is(C.every((c) => near((c.icon.top + c.icon.bottom) / 2, (Math.min(c.title.top, c.sub.top) + Math.max(c.title.bottom, c.sub.bottom)) / 2, 2.5)), 'the tile is level with the text block')
      }
    } else {
      is(lefts.size === 1, 'one card per row', `${lefts.size} lefts`)
      is(C.every((c) => c.dir === 'row' && c.justify === 'center'), 'a row with the group centred in the card', `${c0.dir}/${c0.justify}`)
      is(C.every((c) => near(c.iconPx, 2.625 * m.root, 0.6)), 'tile is 2.625rem, as the live build has it', C.map((c) => c.iconPx).join(' '))
      const gl = (c) => Math.min(c.icon.left, c.boxLeft), gr = (c) => Math.max(c.icon.right, c.boxRight)
      is(C.every((c) => near(gl(c) - c.card.left, c.card.right - gr(c), 1.5)), 'the group (tile + text block) is centred: equal room on both sides', C.map((c) => (gl(c) - c.card.left).toFixed(1) + '|' + (c.card.right - gr(c)).toFixed(1)).join('  '))
      is(C.every((c) => near(c.icon.left, c0.icon.left, 1.5)), 'the three tiles stand in one column', C.map((c) => c.icon.left.toFixed(1)).join(' '))
      if (lang === 'ar') {
        // FEATURES BAND 1202 [fb-4]: the words and tile together (not the box) sit centred in the card for the widest row
        const off = (c) => (Math.min(c.icon.left, c.textLeft) - c.card.left - (c.card.right - Math.max(c.icon.right, c.textRight))) / 2
        is(C.some((c) => Math.abs(off(c)) <= 3), 'Arabic: the widest row (tile + words) is centred in its card to within 3px', C.map((c) => off(c).toFixed(1)).join(' '))
      }
      is(C.every((c) => c.card.height <= 5.25 * m.root), 'no card is taller than one row (no growth, no layout shift)', C.map((c) => Math.round(c.card.height)).join(' '))
      is(C.every((c) => c.titleLines === 1 && c.subLines === 1), 'every title and sub is on one line', C.map((c) => c.titleLines + '/' + c.subLines).join(' '))
    }
    // a row layout (under 720 and from 960): the two lines share the start edge of their block
    if (w < 720 || w >= 960) {
      const edge = (c) => (m.rtl ? c.title.right - c.sub.right : c.title.left - c.sub.left)
      is(C.every((c) => c.titleAlign === 'start' && c.subAlign === 'start'), 'row: title and sub are start-aligned (CENTER-1118 does not centre them here)', `${c0.titleAlign}/${c0.subAlign}`)
      is(C.every((c) => near(edge(c), 0, 1.5)), 'row: the title and the sub share the start edge', C.map((c) => edge(c).toFixed(1)).join(' '))
    } else {
      is(C.every((c) => c.titleAlign === 'center' && c.subAlign === 'center'), 'stacked: title and sub stay centred (CENTER-1118)', `${c0.titleAlign}/${c0.subAlign}`)
    }
    await ctx.close()
  }
}

// ---------------------------------------------------------------- mutations: each FEATURES BAND 1119 rule has to matter
head('mutations: with a rule cut, the matching check fails')
{
  const cut = (anchor) => { if (!ADDON.includes(anchor)) throw new Error('mutation anchor missing: ' + anchor); return ADDON.replace(anchor, '') }
  const run = async (lang, css) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, locale: lang === 'ar' ? 'ar-KW' : 'en-US' })
    const pg = await ctx.newPage(); await pg.setContent(html(lang, CENTER + '\n' + css)); const m = await pg.evaluate(measure); await ctx.close(); return m
  }
  for (const lang of ['ar', 'en']) {
    const m1 = await run(lang, cut('.campaign-home .home-feature-item { justify-content: center; }'))
    is(m1.cards.some((c) => c.justify !== 'center'), `MUTANT [fb-1] cut (${lang}): the group is back at the start edge (so the centred-group check can fail)`)
    const m2 = await run(lang, cut(':root .campaign-home .home-feature-item :is(.home-feature-title, .home-feature-sub) { text-align: start; }'))
    const edge = (c) => (m2.rtl ? c.title.right - c.sub.right : c.title.left - c.sub.left)
    is(m2.cards.some((c) => Math.abs(edge(c)) > 1.5), `MUTANT [fb-2] cut (${lang}): the title floats off the sub's start edge again (so the shared-edge check can fail)`, m2.cards.map((c) => edge(c).toFixed(1)).join(' '))
    const FB4 = ':root[lang="ar"] .campaign-home .home-feature-item > div { min-width: 8.25rem; }'
    const m3css = cut('.campaign-home .home-feature-item > div { min-width: 9.25rem; }')
    const m3 = await run(lang, lang === 'ar' ? m3css.replace(FB4, '') : m3css)
    is(m3.cards.some((c) => Math.abs(c.icon.left - m3.cards[0].icon.left) > 1.5), `MUTANT [fb-3] cut (${lang}): the tiles zig-zag again (so the one-column check can fail)`, m3.cards.map((c) => c.icon.left.toFixed(1)).join(' '))
    if (lang === 'ar') {
      const m4 = await run(lang, cut(FB4))
      const off4 = (c) => (Math.min(c.icon.left, c.textLeft) - c.card.left - (c.card.right - Math.max(c.icon.right, c.textRight))) / 2
      is(m4.cards.every((c) => Math.abs(off4(c)) > 3), 'MUTANT [fb-4] cut (ar): every Arabic row sits off the card centre again (so the centred-words check can fail)', m4.cards.map((c) => off4(c).toFixed(1)).join(' '))
    }
  }
}

// ---------------------------------------------------------------- FEATURES BLACK 1211: black band, orange icons, silver text
head('FEATURES BLACK 1211: the band is black, the icons orange, the text silver')
{
  const BLACK_START = ADDON.indexOf('/* ==== FEATURES BLACK 1211')
  const BLACK = ADDON.slice(BLACK_START)
  // the live band also holds a photo, its wash and a heading + line above the cards; the bundle's own colours for them and the dark-theme twin
  const LIVE_EXTRA = '.home-features__photo{display:block;width:100%;height:60px;background:#888}.home-features__wash{position:absolute;inset:0;background:#11141899}.sporta-features__banner{background:#171a1e}.home-features__heading h2{color:#fff;margin:0}.home-features__heading>p{color:#ffffffd9;margin:0}'
  const withExtras = (lang) => html(lang, CENTER + '\n' + ADDON.slice(0, BLACK_START) + '\n' + LIVE_EXTRA).replace('<div class="sporta-features__content home-features__content">', '<div class="sporta-features__content home-features__content"><img class="home-features__photo" alt=""><div class="home-features__wash"></div><div class="sporta-features__banner"><div class="home-features__heading"><h2>x</h2><p>y</p></div></div>')
  const probe = () => {
    const cs = (el) => getComputedStyle(el)
    const q = (sel) => document.querySelector(sel)
    const px = (el, prop) => { const c = document.createElement('canvas'); c.width = c.height = 1; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 1, 1); g.fillStyle = cs(el)[prop]; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3) }
    const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]) }
    const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
    const band = q('.home-features'), item = q('.home-feature-item'), icon = q('.home-feature-icon'), title = q('.home-feature-title'), sub = q('.home-feature-sub')
    const h2 = q('.home-features__heading h2'), p = q('.home-features__heading > p')
    const bg = px(band, 'backgroundColor'), banner = px(q('.sporta-features__banner'), 'backgroundColor'), itemBg = px(item, 'backgroundColor'), iconBg = px(icon, 'backgroundColor')
    return {
      bg, banner, itemBg, iconBg, icon: px(icon, 'color'), title: px(title, 'color'), sub: px(sub, 'color'), h2: px(h2, 'color'), p: px(p, 'color'),
      photo: cs(q('.home-features__photo')).display, wash: cs(q('.home-features__wash')).display,
      rTitle: ratio(px(title, 'color'), itemBg), rSub: ratio(px(sub, 'color'), itemBg), rH2: ratio(px(h2, 'color'), bg), rP: ratio(px(p, 'color'), bg), rIcon: ratio(px(icon, 'color'), iconBg),
    }
  }
  const eq = (a, b) => a.every((v, i) => v === b[i])
  for (const lang of ['ar', 'en']) {
    for (const w of [390, 800, 1280]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 800 }, locale: lang === 'ar' ? 'ar-KW' : 'en-US' })
      const pg = await ctx.newPage(); await pg.setContent(withExtras(lang) + '<style>' + BLACK + '</style>')
      const m = await pg.evaluate(probe); await ctx.close()
      const tag = `${lang} ${w}px`
      is(eq(m.bg, [0, 0, 0]) && eq(m.itemBg, [0, 0, 0]) && eq(m.banner, [0, 0, 0]), `${tag}: the band, its heading block and every card are black`, JSON.stringify([m.bg, m.banner, m.itemBg]))
      is(m.photo === 'none' && m.wash === 'none', `${tag}: the photo and its wash are off`)
      is(eq(m.icon, [255, 123, 23]), `${tag}: the icon is the logo orange`, JSON.stringify(m.icon))
      is(Math.abs(m.title[0] - m.title[2]) < 16 && m.title[0] > 170, `${tag}: the title is silver (grey, light)`, JSON.stringify(m.title))
      is(Math.abs(m.sub[0] - m.sub[2]) < 16 && m.sub[0] > 140 && m.h2[0] > 170, `${tag}: the sub and the heading are silver`, JSON.stringify([m.sub, m.h2]))
      is(m.rTitle >= 7 && m.rSub >= 7 && m.rH2 >= 7 && m.rP >= 7, `${tag}: silver text on black reads at 7:1 or better`, [m.rTitle, m.rSub, m.rH2, m.rP].map((v) => v.toFixed(1)).join(' '))
      is(m.rIcon >= 4.5, `${tag}: the orange glyph on its tile reads at 4.5:1 or better`, m.rIcon.toFixed(1))
    }
  }
  // mutants: without the section the band is the bundle's light one again; without the icon rule the glyph is not orange
  const run = async (css) => { const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } }); const pg = await ctx.newPage(); await pg.setContent(withExtras('en') + '<style>' + css + '</style>'); const m = await pg.evaluate(probe); await ctx.close(); return m }
  const mA = await run('')
  is(!eq(mA.bg, [0, 0, 0]) && mA.photo !== 'none', 'MUTANT section cut: the band is the bundle\'s light one with its photo (so the black checks can fail)')
  const mB = await run(BLACK.replace(/ {2}color: #ff7b17 !important;\n/, ''))
  is(!eq(mB.icon, [255, 123, 23]), 'MUTANT icon colour cut: the glyph is not orange (so the orange check can fail)')
  const mC = await run(BLACK.replace(/ {2}background: #000 !important;\n {2}border-color: #2c3035 !important;\n\}\n:root \.campaign-home \.home-features :is/, '  border-color: #2c3035 !important;\n}\n:root .campaign-home .home-features :is'))
  is(!eq(mC.bg, [0, 0, 0]), 'MUTANT band background cut: the band is not black (so the black check can fail)')
}

await browser.close()
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
