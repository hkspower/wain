// The REGCONTACT section of public/sporta-shadows.css (register form on /account, and /contact), proven on the LIVE
// markup under the LIVE rules (scripts/fixtures/register, captured 2026-11-11; scripts/lib/register-page.mjs builds the
// page). Every check compares the page with the file up to the section ("off") and the whole file ("on"), Arabic and
// English, at 320, 390, 768 and 1280px.
//
//   npm run test:register-contact
//
// MUTATION: the section's checks are run once more with the section removed as "on"; at least 30 of them must fail
// (a suite that passes without the CSS proves nothing).
// CONTACT ICONS 1213 (a later section, 2026-12-10): the contact cards' glyph tiles, checked on their own at the end (ar + en, 320 / 390 /
// 1280px, dark), each of its three blocks cut in turn.
import { chromium } from 'playwright'
import { open, SHADOWS } from './lib/register-page.mjs'

const MARK = '/* ==== REGCONTACT:'
if (!SHADOWS.includes(MARK)) { console.error('no REGCONTACT section in public/sporta-shadows.css'); process.exit(1) }
const OFF = SHADOWS.split(MARK)[0]
// CONTACT ICONS 1213 (a later section) puts each card's glyph in a 48px tile and so moves every card's heading 22px down: the REGCONTACT
// checks compare against the file without it (RC_ON), and that section is proven on its own at the end (CI checks + mutants).
const CI_START = '/* ==== CONTACT ICONS 1213', CI_END = '/* ==== end CONTACT ICONS 1213 */'
const ciAt = SHADOWS.indexOf(CI_START), ciEnd = SHADOWS.indexOf(CI_END)
if (ciAt < 0 || ciEnd < ciAt || SHADOWS.indexOf(CI_START, ciAt + 1) >= 0) { console.error('no single CONTACT ICONS 1213 section in public/sporta-shadows.css'); process.exit(1) }
const RC_ON = SHADOWS.slice(0, ciAt) + SHADOWS.slice(ciEnd + CI_END.length)
let pass = 0, fail = 0, silent = false
const is = (ok, msg, detail = '') => { if (ok) { pass++; if (!silent) console.log('ok   ' + msg) } else { fail++; if (!silent) console.log('FAIL ' + msg + (detail ? '  — ' + detail : '')) } }
const head = (t) => { if (!silent) console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 60 - t.length))}`) }
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' })

async function account(lang, w, css) {
  const { p, ctx } = await open(browser, 'account', lang, w, css)
  const m = await p.evaluate(() => {
    const q = (s) => document.querySelector(s)
    const R = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top + scrollY, b: b.bottom + scrollY, w: b.width, h: b.height } }
    const cs = (e) => getComputedStyle(e)
    const bday = q('.sporta-bday'), email = q('#customer-email').closest('.customer-account__field')
    const name = q('#customer-name').closest('.customer-account__field')
    const sw = q('.customer-account__switch'), sup = q('.customer-account__support'), card = q('.customer-account__card')
    const sel = [...document.querySelectorAll('.sporta-bday select')]
    // links inside a sentence (Terms, Privacy policy) are exempt from the 44px target rule (WCAG 2.5.8, inline)
    const taps = [...document.querySelectorAll('.customer-account button, .customer-account a:not(.customer-account__terms a), .customer-account input, .customer-account select')].map((e) => ({ n: (e.textContent || e.id || '').trim().slice(0, 20), h: e.getBoundingClientRect().height }))
    return {
      overflow: document.documentElement.scrollWidth - innerWidth,
      gapAfterBday: R(email).t - R(bday).b, gapAfterName: R(bday).t - R(name).b,
      sel: sel.map((e) => R(e).h), input: R(q('#customer-name')).h, inputs: [...document.querySelectorAll('.customer-account__field input')].map((e) => Math.round(R(e).h)),
      selBorder: sel.map((e) => cs(e).borderTopColor + ' ' + cs(e).borderTopLeftRadius), inputBorder: cs(q('#customer-name')).borderTopColor + ' ' + cs(q('#customer-name')).borderTopLeftRadius,
      selRow: sel.map((e) => [Math.round(R(e).t), Math.round(R(e).l), Math.round(R(e).r)]), bdayRow: R(q('.sporta-bday__row')),
      swBorder: cs(sw).borderTopWidth + ' ' + cs(sw).borderTopStyle, swGap: R(sw).t - R(q('.customer-account__submit')).b,
      sup: { td: cs(sup).textDecorationLine, fs: parseFloat(cs(sup).fontSize), swFs: parseFloat(cs(sw).fontSize), h: R(sup).h, c: cs(sup).color },
      card: R(card), taps,
    }
  })
  await p.focus('#customer-email'); await p.waitForTimeout(250)
  const focus = await p.evaluate(() => { const c = getComputedStyle(document.activeElement); return { style: c.outlineStyle, width: parseFloat(c.outlineWidth), color: c.outlineColor } })
  await ctx.close()
  return { ...m, focus }
}

async function contact(lang, w, css) {
  const { p, ctx } = await open(browser, 'contact', lang, w, css, 2400)  // tall enough that every card is on screen (the fixture page does not scroll)
  const m = await p.evaluate(() => {
    const R = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top + scrollY, b: b.bottom + scrollY, w: b.width, h: b.height } }
    const cs = (e) => getComputedStyle(e)
    const sec = document.querySelector('.editorial-page')
    const cards = [...document.querySelectorAll('.support-card')]
    const div = cards.filter((c) => c.tagName === 'DIV')
    // a tap 14px in from each corner of every card: what does it land on?
    const hits = cards.map((c) => {
      const b = c.getBoundingClientRect(), link = c.querySelector(':scope > a:last-child')
      return [[b.left + 14, b.top + 14], [b.right - 14, b.bottom - 14]].map(([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && (e === link || link.contains(e)) })
    })
    const icon = (c) => { const svg = c.querySelector(':scope > svg'), bf = getComputedStyle(c, '::before'); return { svg: svg ? cs(svg).display : 'none', mask: (bf.maskImage || bf.webkitMaskImage || '') + '', w: parseFloat(bf.width), bg: bf.backgroundColor, svgColor: svg ? cs(svg).color : '' } }
    const mail = cards.find((c) => c.querySelector(':scope > a[href^="mailto:"]')), sup = cards.find((c) => c.querySelector(':scope > a[href="/support"]')), wa = cards.find((c) => c.querySelector(':scope > a[href^="https://wa.me/"]'))
    return {
      overflow: document.documentElement.scrollWidth - innerWidth, sec: R(sec),
      cards: cards.map(R), div: div.map(R), hits,
      first: [...document.querySelectorAll('.support-cards > .support-card')].map(R),
      heads: ['.page-eyebrow', 'h1', '.page-lead', '.support-cards'].map((s) => R(sec.querySelector(s))),
      mail: icon(mail), sup: icon(sup), wa: icon(wa),
      fw: [...document.querySelectorAll('.support-card > a:not(.btn)')].map((a) => +cs(a).fontWeight),
      linkH: [...document.querySelectorAll('.support-card > a')].map((a) => R(a).h),
      texts: cards.map((c) => c.innerText.replace(/\s+/g, ' ').trim()),
    }
  })
  // keyboard focus on a card's link outlines the card
  await p.focus('.support-card > a[href^="mailto:"]'); await p.waitForTimeout(250)
  const ring = await p.evaluate(() => { const c = getComputedStyle(document.activeElement.closest('.support-card')); return { style: c.outlineStyle, width: parseFloat(c.outlineWidth) } })
  await ctx.close()
  return { ...m, ring }
}

async function checks() {
  for (const lang of ['ar', 'en']) {
    head(`register form (${lang})`)
    for (const w of [320, 390, 768, 1280]) {
      const off = await account(lang, w, OFF), on = await account(lang, w, SHADOWS)
      const fieldGap = on.gapAfterName
      is(off.gapAfterBday < 4 && Math.abs(on.gapAfterBday - fieldGap) < 1, `${w}px [rc-1]: the birthday hint is followed by the same gap as every field (it touched the Email label)`, `${off.gapAfterBday.toFixed(1)} -> ${on.gapAfterBday.toFixed(1)}, field gap ${fieldGap.toFixed(1)}`)
      is(off.sel.some((h) => Math.abs(h - off.input) > 1) && on.sel.every((h) => Math.abs(h - on.input) < 1), `${w}px [rc-2]: the three birthday dropdowns are as tall as the text boxes (they were taller)`, `${off.sel.map((h) => h.toFixed(1)).join('/')} vs ${off.input.toFixed(1)} -> ${on.sel.map((h) => h.toFixed(1)).join('/')} vs ${on.input.toFixed(1)}`)
      is(on.sel.every((h) => h >= 44) && new Set(on.selRow.map((r) => r[0])).size === 1 && on.selRow.every((r) => r[1] >= on.bdayRow.l - 0.5 && r[2] <= on.bdayRow.r + 0.5), `${w}px [rc-2]: still one row, inside the field, every dropdown at least 44px`, JSON.stringify(on.selRow))
      is(off.focus.style === 'none' && on.focus.style === 'solid' && on.focus.width >= 2, `${w}px [rc-3]: a focused text box gets a 2px ring like the dropdowns (it had none)`, `${off.focus.style} -> ${on.focus.style} ${on.focus.width}px ${on.focus.color}`)
      is(off.swBorder.startsWith('0px') && on.swBorder === '1px solid' && on.swGap >= off.swGap, `${w}px [rc-4]: a hairline separates the form from "sign in / guest / help"`, `${off.swBorder} -> ${on.swBorder}, gap ${off.swGap.toFixed(0)} -> ${on.swGap.toFixed(0)}`)
      is(off.sup.td === 'none' && on.sup.td === 'underline' && Math.abs(on.sup.fs - on.sup.swFs) < 0.5 && on.sup.h >= 44, `${w}px [rc-4]: "Need help signing in?" is underlined, as large as the line above it, 44px tall`, `${off.sup.td}/${off.sup.fs} -> ${on.sup.td}/${on.sup.fs}, h ${on.sup.h}`)
      // REGCONTACT leaves the card width alone; from 1024px the card is wider on purpose (REGISTER LAYOUT 1213, 36rem, proven by
      // test:register-layout-1213), so there it may only be wider, never narrower
      const cardOk = w >= 1024 ? on.card.w >= off.card.w - 0.5 : Math.abs(on.card.w - off.card.w) < 0.5
      is(on.overflow <= 0 && on.inputs.join() === off.inputs.join() && cardOk, `${w}px: no sideways scroll, text boxes unchanged, card width unchanged (wider from 1024px)`, `overflow ${on.overflow}, inputs ${on.inputs.join('/')}`)
      const small = on.taps.filter((t) => t.h < 43.5 && t.n)
      is(small.length === 0, `${w}px: every control on the form is at least 44px tall`, small.map((t) => t.n + ' ' + t.h.toFixed(0)).join(', '))
    }
    head(`contact (${lang})`)
    for (const w of [320, 390, 768, 1280]) {
      const off = await contact(lang, w, OFF), on = await contact(lang, w, RC_ON)
      const [a, b] = on.div, [a0, b0] = off.div
      const offTouch = Math.abs(b0.t - a0.b) < 1 && Math.abs(b0.l - a0.l) < 1
      if (w < 768) {
        is(offTouch && b.t - a.b >= 19.5, `${w}px [rc-5]: "Track order" and "Support centre" have 1.25rem between them (they touched)`, `${(b0.t - a0.b).toFixed(1)} -> ${(b.t - a.b).toFixed(1)}`)
        is(Math.abs(a.w - a0.w) < 0.5 && Math.abs(b.w - b0.w) < 0.5, `${w}px [rc-5]: one column, card widths unchanged`)
      } else {
        const gapX = lang === 'ar' ? a.l - b.r : b.l - a.r
        is(offTouch && Math.abs(a.t - b.t) < 0.5 && Math.abs(a.h - b.h) < 0.5 && gapX >= 19.5, `${w}px [rc-5]: the two cards sit side by side, same top, same height, 1.25rem apart (they were full width and touching)`, `top ${a.t.toFixed(0)}/${b.t.toFixed(0)} h ${a.h.toFixed(0)}/${b.h.toFixed(0)} gap ${gapX.toFixed(1)}`)
        const [f1, f2] = on.first
        is(Math.abs(a.w - f1.w) < 1 && Math.abs(b.w - f2.w) < 1 && Math.abs(Math.min(a.l, b.l) - Math.min(f1.l, f2.l)) < 1 && Math.abs(Math.max(a.r, b.r) - Math.max(f1.r, f2.r)) < 1, `${w}px [rc-5]: they line up with the WhatsApp / Email cards above (same columns)`, `${a.w.toFixed(0)}/${b.w.toFixed(0)} vs ${f1.w.toFixed(0)}/${f2.w.toFixed(0)}`)
        is(lang === 'ar' ? a.r > b.r : a.l < b.l, `${w}px [rc-5]: "Track order" comes first in the reading direction`)
      }
      is(on.heads.every((h, i) => Math.abs(h.t - off.heads[i].t) < 0.5 && Math.abs(h.w - off.heads[i].w) < 0.5) && on.first.every((c, i) => Math.abs(c.t - off.first[i].t) < 0.5 && Math.abs(c.w - off.first[i].w) < 0.5), `${w}px [rc-5]: heading, intro and the first row of cards are exactly where they were`)
      is(off.hits.every((h) => h.join() === 'false,false') && on.hits.every((h) => h.join() === 'true,true'), `${w}px [rc-6]: a tap anywhere on each of the four cards opens its link (only the link text did)`, `off ${JSON.stringify(off.hits)} on ${JSON.stringify(on.hits)}`)
      is(off.ring.style === 'none' && on.ring.style === 'solid' && on.ring.width >= 2, `${w}px [rc-6]: keyboard focus on a card's link outlines the whole card`, `${off.ring.style} -> ${on.ring.style}`)
      is(on.linkH.every((h, i) => Math.abs(h - off.linkH[i]) < 0.5) && on.texts.join('|') === off.texts.join('|'), `${w}px [rc-6]: no link changes size, no text changes`)
      is(off.fw.every((x) => x < 600) && on.fw.every((x) => x >= 600), `${w}px [rc-7]: the WhatsApp number and the e-mail address are semibold`, `${off.fw.join('/')} -> ${on.fw.join('/')}`)
      is(off.mail.svg !== 'none' && on.mail.svg === 'none' && /rect/.test(decodeURIComponent(on.mail.mask)) && Math.abs(on.mail.w - 26) < 0.5 && on.mail.bg === off.mail.svgColor, `${w}px [rc-8]: the Email card shows an envelope (not the arrow), 26px, in the arrow's orange`, `${on.mail.svg} ${on.mail.w} ${on.mail.bg} vs ${off.mail.svgColor}`)
      // [rc-8] draws its own bubble; the ICON SET section after it swaps in the Sporta set's bubble (data-glyph='chat'): either is a bubble
      is(off.sup.svg !== 'none' && on.sup.svg === 'none' && /M13 8H7|data-glyph='chat'/.test(decodeURIComponent(on.sup.mask)) && Math.abs(on.sup.w - 26) < 0.5, `${w}px [rc-8]: the support-centre card shows a speech bubble (not the arrow)`)
      is(on.wa.svg !== 'none' && !on.wa.mask.includes('url'), `${w}px [rc-8]: the WhatsApp card keeps its own icon`)
      is(on.overflow <= 0, `${w}px: no sideways scroll`, String(on.overflow))
    }
  }
}

await checks()
const P = pass, F = fail
head('mutation: without the section the checks must fail')
silent = true; pass = 0; fail = 0
const keep = SHADOWS
// "on" becomes the file without the section: the section's own checks must fail
const mod = await import('./lib/register-page.mjs')
Object.defineProperty(globalThis, '__rcMut', { value: true })
const saved = { account, contact }
const accountM = (lang, w) => saved.account(lang, w, OFF), contactM = (lang, w) => saved.contact(lang, w, OFF)
for (const lang of ['ar', 'en']) for (const w of [390, 1280]) {
  const off = await accountM(lang, w), on = await accountM(lang, w)
  is(Math.abs(on.gapAfterBday - on.gapAfterName) < 1, 'm rc-1'); is(on.sel.every((h) => Math.abs(h - on.input) < 1), 'm rc-2'); is(on.focus.style === 'solid', 'm rc-3'); is(on.swBorder === '1px solid', 'm rc-4'); is(on.sup.td === 'underline', 'm rc-4b')
  const c = await contactM(lang, w)
  is(c.div[1].t - c.div[0].b >= 19.5 || Math.abs(c.div[0].t - c.div[1].t) < 0.5, 'm rc-5'); is(c.hits.every((h) => h.join() === 'true,true'), 'm rc-6'); is(c.ring.style === 'solid', 'm rc-6b'); is(c.fw.every((x) => x >= 600), 'm rc-7'); is(c.mail.svg === 'none', 'm rc-8')
  void off; void keep; void mod
}
const mf = fail, mt = pass + fail
silent = false; pass = P; fail = F
is(mf === mt, `without the REGCONTACT section all ${mt} section checks fail`, `${mf} of ${mt} failed`)

// ==== CONTACT ICONS 1213: each /contact card's glyph in a 48px tile (the card's own background image at its content corner), centred,
// in the brand's dark orange; the heading moves down by the tile, nothing else changes. "off" = the file without the section.
async function icons(lang, w, css, dark = false) {
  const { p, ctx } = await open(browser, 'contact', lang, w, css, 2400)
  if (dark) { await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark')); await p.waitForTimeout(800) }   // the build's icons ease their colour
  const m = await p.evaluate(() => {
    const rtl = getComputedStyle(document.documentElement).direction === 'rtl'
    return { overflow: document.documentElement.scrollWidth - innerWidth, cards: [...document.querySelectorAll('.support-card')].map((c) => {
      const cs = getComputedStyle(c), b = c.getBoundingClientRect(), n = (v) => parseFloat(v) || 0
      const box = { l: b.left + n(cs.borderLeftWidth) + n(cs.paddingLeft), r: b.right - n(cs.borderRightWidth) - n(cs.paddingRight), t: b.top + n(cs.borderTopWidth) + n(cs.paddingTop) }
      const svg = c.querySelector(':scope > svg'), shown = svg && getComputedStyle(svg).display !== 'none'
      let g
      if (shown) { const r = svg.getBoundingClientRect(); g = { start: rtl ? box.r - r.right : r.left - box.l, top: r.top - box.t, w: r.width, color: getComputedStyle(svg).color } }
      else { const bf = getComputedStyle(c, '::before'); g = { start: n(bf.marginInlineStart), top: n(bf.marginTop), w: n(bf.width), color: bf.backgroundColor } }
      const h = c.querySelector('strong').getBoundingClientRect()
      return { w: b.width, img: decodeURIComponent(cs.backgroundImage), origin: cs.backgroundOrigin, size: cs.backgroundSize, pos: cs.backgroundPosition, rtl, g, head: h.top - box.t, text: c.innerText.replace(/\s+/g, ' ').trim() }
    }) }
  })
  await ctx.close()
  return m
}
const rgbOf = (c) => (/rgba?\((\d+), (\d+), (\d+)/.exec(c) || []).slice(1).map(Number)
const lumOf = (rgb) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }; return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]) }
const contrastOf = (a, b) => { const x = lumOf(a), y = lumOf(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
const TILE_LIGHT = [255, 123, 23].map((v) => 255 * 0.9 + v * 0.1)   // 10% logo orange on the white card
const CI = {
  tile: (m, op) => m.cards.length === 4 && m.cards.every((c) => /<rect width='48' height='48' rx='12' fill='#FF7B17'/.test(c.img) && c.img.includes(`fill-opacity='${op}'`) && c.origin === 'content-box' && c.size === '48px 48px' && c.pos === (c.rtl ? '100% 0%' : '0% 0%')),
  centred: (m) => m.cards.every((c) => Math.abs(c.g.w - 26) < 0.5 && Math.abs(c.g.start - 11) < 0.6 && Math.abs(c.g.top - 11) < 0.6),
  below: (m) => m.cards.every((c) => c.head >= 48 + 8),
  colour: (m, rgb) => m.cards.every((c) => c.g.color === rgb),
}
head('CONTACT ICONS 1213: a tile behind every contact card glyph')
for (const lang of ['ar', 'en']) for (const w of [320, 390, 1280]) {
  const off = await icons(lang, w, RC_ON), on = await icons(lang, w, SHADOWS), tag = `${lang} ${w}px`
  is(!off.cards.some((c) => c.img.includes('rect')) && CI.tile(on, '.1'), `${tag} [ci-1]: every card has a 48px, 12px-corner tile of 10% logo orange at its content corner (${lang === 'ar' ? 'right' : 'left'} top)`, JSON.stringify(on.cards.map((c) => [c.pos, c.size, c.origin])))
  is(CI.centred(on) && !CI.centred(off), `${tag} [ci-2]: each glyph keeps its 26px and is centred in the tile (11px from its start and top edges)`, JSON.stringify(on.cards.map((c) => c.g)))
  is(CI.below(on) && on.cards.every((c, i) => Math.abs(c.head - off.cards[i].head - 22) < 0.6), `${tag} [ci-2]: each heading sits under the tile, 22px lower than before, nothing else moved`, JSON.stringify(on.cards.map((c, i) => [off.cards[i].head.toFixed(1), c.head.toFixed(1)])))
  is(CI.colour(on, 'rgb(179, 77, 0)') && on.cards.every((c) => contrastOf(rgbOf(c.g.color), TILE_LIGHT) >= 4.5), `${tag} [ci-3]: every glyph is the brand's dark orange #B34D00, 4.5:1 or more on its tile`, JSON.stringify(on.cards.map((c) => c.g.color)))
  is(on.overflow <= 0 && on.cards.every((c, i) => Math.abs(c.w - off.cards[i].w) < 0.5 && c.text === off.cards[i].text), `${tag}: no sideways scroll, card widths and words unchanged`, String(on.overflow))
}
{
  const on = await icons('en', 1280, SHADOWS, true)
  is(CI.tile(on, '.16') && CI.colour(on, 'rgb(255, 123, 23)'), 'dark theme: the tile is 16% logo orange and every glyph the logo orange', JSON.stringify(on.cards.map((c) => c.g.color)))
}
for (const [label, a, b, check] of [
  ['[ci-1] no tile', '/* [ci-1] */', '/* [ci-2] */', (m) => CI.tile(m, '.1')],
  ['[ci-2] glyph not centred', '/* [ci-2] */', '/* [ci-3] */', (m) => CI.centred(m) && CI.below(m)],
  ['[ci-3] glyph colour', '/* [ci-3] */', '/* ==== end CONTACT ICONS 1213 */', (m) => CI.colour(m, 'rgb(179, 77, 0)')],
]) {
  const i = SHADOWS.indexOf(a, ciAt), j = SHADOWS.indexOf(b, i + 1)
  if (i < 0 || j < 0 || j > ciEnd + CI_END.length) { is(false, `mutant "${label}": its block was found inside the section`); continue }
  const cut = SHADOWS.slice(0, i) + SHADOWS.slice(j)
  for (const lang of ['ar', 'en']) is(check(await icons(lang, 390, SHADOWS)) && !check(await icons(lang, 390, cut)), `mutant "${label}" (${lang}): the check passes on the real file and goes red with the block cut`)
}

await browser.close()
console.log(`\n${pass} passed, ${fail} failed`)
process.exitCode = fail ? 1 : 0
