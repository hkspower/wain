// TRACK INPUT 1121 (owner, 2026-12-11: "improve order page text input"): the order-number box of the compiled /track page, proven on
// the REAL compiled storefront (the capture of the live build) with this repo's add-ons (sporta-features.js, sporta-shadows.css).
//
//   npm run test:track-input-1121     (rig-free; needs the capture of the live storefront, SPORTA_LIVE_CAPTURE=<dir>; without it: SKIP, exit 0)
//
//   LABEL      a visible "Order number" / "رقم الطلب" is the form's FIRST child, linked to the box (for = its id), and the box's
//              accessible name is the same words (its aria-label was the placeholder example, "e.g. SP1A2B3C")
//   BOX        the box's edge 4.5:1 or more against the panel behind it (the compiled light edge is 3.7:1; the dark edge was about
//              1.3:1), the text 16px or more, the box 44px tall or more, the placeholder 4.5:1 or more on the box, the focus ring
//              3px (#B34D00 in light, #FF7B17 in dark) 3:1 or more against the panel
//   LAYOUT     desktop (1280): the label on its own row above, the box and the button on one row, the box 200px or wider;
//              phone (390): the label above the box and the button under it; no sideways scroll at either width
//   HELP       the help line under the box is 14px or more
//   RESULTS    the results area is aria-live polite; a search with no match puts "No order found" in it; a found order keeps the
//              label first and the help line in place
//   LANG       the label and the box name follow <html lang> (English, then back to Arabic)
//   DARK       the label is near white in the dark theme
//   SCOPE      the label and the help line are on /track only (not on /about)
//   ERRORS     no uncaught page error on /track
//   MUTATION   each rule of the TRACK INPUT 1121 section and each step of the block is cut in turn; a check must fail
//              (the block's <html lang> guard is the one exception: the page's own re-render covers it, so it is a noted guard)
import { chromium } from 'playwright'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { PUB, serveLive, liveDir } from './lib/add-to-cart-ux-live.mjs'

if (!liveDir()) { console.log('SKIP: no capture of the live storefront on this machine (set SPORTA_LIVE_CAPTURE=<dir>); nothing was measured'); process.exit(0) }
const CHROME = process.env.CHROMIUM_PATH || (existsSync('/opt/pw-browsers/chromium-1243/chrome-linux64/chrome') ? '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' : '/opt/pw-browsers/chromium')
const CSS_SRC = readFileSync(join(PUB, 'sporta-shadows.css'), 'utf8')
const JS_SRC = readFileSync(join(PUB, 'sporta-features.js'), 'utf8')

let pass = 0, fail = 0
// a scenario that hangs must end the run with a failing line, not hold the release gate until its own timeout
setTimeout(() => { console.log('FAIL watchdog: the suite did not finish in 10 minutes'); process.exit(1) }, 10 * 60 * 1000).unref()
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 70 - t.length))}`)
const note = (t) => console.log('note ' + t)

// ---------------------------------------------------------------------------------------------------------------- fixtures and copy
const TX = { ar: 'رقم الطلب', en: 'Order number' }
const TRACK = 'SPT2611190042'
const NOT_FOUND_EN = 'No order found with that number.'
const STATUS = { payment_status: 'pending', payment_method: 'cod', fulfilment_status: 'packed', amount: 13.5, events: [{ status: 'unfulfilled', occurred_at: '2026-11-19 09:12:00' }, { status: 'packed', occurred_at: '2026-11-19 14:40:00' }] }
const BOX = 'input[aria-describedby="tracking-help"]'

// ---------------------------------------------------------------------------------------------------------------- colour maths
const parse = (s) => {
  const m = /rgba?\(([^)]+)\)/.exec(String(s || ''))
  if (!m) return null
  const p = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number)
  return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }
}
const lum = (c) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
  return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b)
}
// the contrast of a colour against the background it sits on (an alpha colour is blended over that background first)
const ratio = (fg, bg) => {
  if (!fg || !bg) return 0
  const m = { r: fg.a * fg.r + (1 - fg.a) * bg.r, g: fg.a * fg.g + (1 - fg.a) * bg.g, b: fg.a * fg.b + (1 - fg.a) * bg.b }
  const L1 = lum(m), L2 = lum(bg)
  return (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)
}

// ---------------------------------------------------------------------------------------------------------------- in the page
// everything the checks need, read once; the focus ring is read last because focusing the box is the only change made here
const FACTS = () => {
  const input = document.querySelector('input[aria-describedby="tracking-help"]')
  const form = input ? input.form : null
  const label = form ? form.querySelector('label.sporta-track-label') : null
  const help = document.getElementById('tracking-help')
  const results = help ? help.nextElementSibling : null
  const button = form ? form.querySelector('button') : null
  const box = (e) => {
    if (!e) return null
    const b = e.getBoundingClientRect()
    return { t: b.top + window.scrollY, b: b.bottom + window.scrollY, l: b.left, w: b.width, h: b.height }
  }
  return {
    hasInput: !!input,
    formFirstIsLabel: !!(form && label && form.firstElementChild === label),
    labelText: label ? label.textContent : null,
    labelFor: label ? label.getAttribute('for') : null,
    inputId: input ? input.id : null,
    ariaLabel: input ? input.getAttribute('aria-label') : null,
    liveResults: results ? results.getAttribute('aria-live') : null,
    labelWeight: label ? Number(getComputedStyle(label).fontWeight) : null,
    labelSize: label ? parseFloat(getComputedStyle(label).fontSize) : null,
    labelColor: label ? getComputedStyle(label).color : null,
    isDark: document.documentElement.matches(':is(.dark, [data-theme="dark"])'),
    labelBox: box(label),
    inputBox: box(input),
    buttonBox: box(button),
    formBox: box(form),
    // the row the label should span is the form's CONTENT box (the form has its own padding)
    formContentLeft: form ? form.getBoundingClientRect().left + parseFloat(getComputedStyle(form).paddingLeft) : null,
    formContentWidth: form ? form.clientWidth - parseFloat(getComputedStyle(form).paddingLeft) - parseFloat(getComputedStyle(form).paddingRight) : null,
    inputFont: input ? parseFloat(getComputedStyle(input).fontSize) : null,
    inputHeight: input ? input.getBoundingClientRect().height : null,
    borderColor: input ? getComputedStyle(input).borderTopColor : null,
    boxFill: input ? getComputedStyle(input).backgroundColor : null,
    // the first background behind the box that is not transparent: the panel the edge and the focus ring are measured against
    pageBehind: (() => {
      for (let e = input ? input.parentElement : null; e; e = e.parentElement) {
        const c = getComputedStyle(e).backgroundColor
        const m = /rgba?\(([^)]+)\)/.exec(c)
        if (m) { const p = m[1].split(/[\s,\/]+/).map(Number); if (p.length < 4 || p[3] > 0) return c }
      }
      return null
    })(),
    placeholderColor: input ? getComputedStyle(input, '::placeholder').color : null,
    helpSize: help ? parseFloat(getComputedStyle(help).fontSize) : null,
    sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    focus: (() => {
      if (!input) return null
      input.focus()
      const s = getComputedStyle(input)
      return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), color: s.outlineColor }
    })(),
  }
}

// ---------------------------------------------------------------------------------------------------------------- checks
const CHECKS = (f, lang, w, theme = 'light') => {
  const T = TX[lang]
  const out = []
  const add = (name, ok, detail = '') => out.push({ name, ok: ok === true, detail })
  add('the box is on the page', f.hasInput === true)
  add('the label is the first child of the form', f.formFirstIsLabel === true)
  add('the label reads the language\'s words', f.labelText === T, String(f.labelText))
  add('the label is linked to the box (for = its id)', !!f.labelFor && f.labelFor === f.inputId, String(f.labelFor))
  add('the box\'s accessible name is the same words', f.ariaLabel === T, String(f.ariaLabel))
  add('the label is bold and 14px or more', f.labelWeight >= 600 && f.labelSize >= 13.9, `${f.labelWeight} ${f.labelSize}`)
  add('the results area is aria-live polite', f.liveResults === 'polite', String(f.liveResults))
  add('the box edge is 4.5:1 or more against the panel behind it (the compiled light edge is 3.7:1)',
    ratio(parse(f.borderColor), parse(f.pageBehind)) >= 4.5, `${f.borderColor} on ${f.pageBehind}`)
  add('the placeholder is 4.5:1 or more on the box', ratio(parse(f.placeholderColor), parse(f.boxFill)) >= 4.5, `${f.placeholderColor} on ${f.boxFill}`)
  add('the box is 44px tall or more', f.inputHeight >= 44, String(f.inputHeight))
  add('the box text is 16px or more (iOS does not zoom on focus)', f.inputFont >= 16, String(f.inputFont))
  add('the help line is 14px or more', f.helpSize >= 13.9, String(f.helpSize))
  add('no sideways scroll', f.sideways <= 1, String(f.sideways))
  if (w >= 1000) {
    add('desktop: the label is above, the box and the button share a row',
      !!f.labelBox && !!f.inputBox && !!f.buttonBox && f.labelBox.b <= f.inputBox.t + 1 && Math.abs(f.inputBox.t - f.buttonBox.t) <= 3)
    add('desktop: the box is 200px or wider', !!f.inputBox && f.inputBox.w >= 200, String(f.inputBox && f.inputBox.w))
    add('desktop: the label spans the form row (its content width, from the same left edge)',
      !!f.labelBox && f.formContentWidth != null && Math.abs(f.labelBox.w - f.formContentWidth) <= 2 && Math.abs(f.labelBox.l - f.formContentLeft) <= 2,
      `label ${f.labelBox && f.labelBox.w} at ${f.labelBox && f.labelBox.l}, row ${f.formContentWidth} at ${f.formContentLeft}`)
  } else {
    add('phone: the label is above the box', !!f.labelBox && !!f.inputBox && f.labelBox.b <= f.inputBox.t + 1)
    add('phone: the button is under the box', !!f.buttonBox && !!f.inputBox && f.buttonBox.t >= f.inputBox.b - 1)
  }
  const ring = theme === 'dark' ? 'rgb(255, 123, 23)' : 'rgb(179, 77, 0)'
  add('focus: a 3px ring in ' + (theme === 'dark' ? '#FF7B17' : '#B34D00') + ' (3:1 or more against the panel)',
    !!f.focus && f.focus.style === 'solid' && f.focus.width >= 3 && f.focus.color === ring && ratio(parse(f.focus.color), parse(f.pageBehind)) >= 3,
    JSON.stringify(f.focus))
  add('the label and the box name follow <html lang> when it changes',
    !!f.switched && f.switched.label === f.switchedTo && f.switched.aria === f.switchedTo, JSON.stringify(f.switched))
  if (theme === 'dark') {
    const p = parse(f.labelColor)
    add('dark: the label is near white', !!p && (p.r + p.g + p.b) / 3 >= 200, String(f.labelColor))
    add('dark: the page really is in the dark theme', f.isDark === true)
  }
  return out
}

// ---------------------------------------------------------------------------------------------------------------- runner
let browser = null
const withServer = async (opts, fn) => { const srv = await serveLive(opts); try { return await fn(srv) } finally { await srv.close() } }
const open = async (srv, { path = '/track', lang = 'en', w = 1280, theme = 'light', waitFor = BOX } = {}) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1 })
  await ctx.addInitScript(([l, t]) => {
    try { localStorage.setItem('lang', l); localStorage.setItem('sporta_theme', t); localStorage.setItem('sporta_theme_explicit', '1') } catch (e) { /* no storage */ }
  }, [lang, theme])
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String((e && e.message) || e)))
  await page.goto(srv.base + path, { waitUntil: 'load' })
  await page.waitForSelector(waitFor, { timeout: 20000 })
  if (waitFor === BOX) await page.waitForSelector('label.sporta-track-label', { timeout: 8000 }).catch(() => {})
  return { ctx, page, errors }
}
const measure = async (srv, cfg) => {
  const theme = cfg.theme || 'light'
  const { ctx, page, errors } = await open(srv, { path: '/track', lang: cfg.lang, w: cfg.w, theme })
  try {
    const f = await page.evaluate(FACTS)
    // the label follows <html lang>: switch to the other language, then read the label and the box name again
    const other = cfg.lang === 'en' ? 'ar' : 'en'
    await page.evaluate((l) => { document.documentElement.lang = l }, other)
    await page.waitForTimeout(80)
    f.switched = await page.evaluate(() => {
      const l = document.querySelector('label.sporta-track-label')
      const i = document.querySelector('input[aria-describedby="tracking-help"]')
      return { label: l ? l.textContent : null, aria: i ? i.getAttribute('aria-label') : null }
    })
    f.switchedTo = TX[other]
    return { f, checks: CHECKS(f, cfg.lang, cfg.w, theme), errors }
  } finally { await ctx.close().catch(() => {}) }
}

const RUNS = [{ w: 390, lang: 'en' }, { w: 390, lang: 'ar' }, { w: 1280, lang: 'en' }, { w: 1280, lang: 'ar' }, { w: 1280, lang: 'ar', theme: 'dark' }]
const MUT_RUNS = [{ w: 390, lang: 'en' }, { w: 1280, lang: 'ar' }, { w: 1280, lang: 'ar', theme: 'dark' }]
const runName = (cfg) => `${cfg.w}px ${cfg.lang}${cfg.theme ? ' ' + cfg.theme : ''}`

const main = async () => {
  browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] })

  head('the label, the box and the layout (390 and 1280, Arabic and English, light, and the dark theme once)')
  for (const cfg of RUNS) {
    await withServer({}, async (srv) => {
      const { checks, errors } = await measure(srv, cfg)
      for (const c of checks) is(c.ok, `${runName(cfg)}: ${c.name}`, c.detail)
      is(errors.length === 0, `${runName(cfg)}: no uncaught page error on /track`, errors.join(' | '))
    })
  }

  head('the label follows the language')
  await withServer({}, async (srv) => {
    const { ctx, page } = await open(srv, { path: '/track', lang: 'ar', w: 1280 })
    try {
      const read = () => page.evaluate(() => {
        const l = document.querySelector('label.sporta-track-label')
        const i = document.querySelector('input[aria-describedby="tracking-help"]')
        return { label: l ? l.textContent : null, aria: i ? i.getAttribute('aria-label') : null }
      })
      const ar = await read()
      is(ar.label === TX.ar && ar.aria === TX.ar, 'Arabic: the label and the box name are رقم الطلب', JSON.stringify(ar))
      await page.evaluate(() => { document.documentElement.lang = 'en' })
      await page.waitForTimeout(80)
      const en = await read()
      is(en.label === TX.en && en.aria === TX.en, 'switched to English: the label and the box name follow', JSON.stringify(en))
      await page.evaluate(() => { document.documentElement.lang = 'ar' })
      await page.waitForTimeout(80)
      const back = await read()
      is(back.label === TX.ar && back.aria === TX.ar, 'and back to Arabic', JSON.stringify(back))
    } finally { await ctx.close().catch(() => {}) }
  })

  head('the dark theme')
  await withServer({}, async (srv) => {
    const { ctx, page } = await open(srv, { path: '/track', lang: 'ar', w: 1280, theme: 'dark' })
    try {
      const color = await page.evaluate(() => {
        const l = document.querySelector('label.sporta-track-label')
        return l ? getComputedStyle(l).color : null
      })
      const p = parse(color)
      is(!!p && (p.r + p.g + p.b) / 3 >= 200, 'dark: the label is near white', String(color))
      const isDark = await page.evaluate(() => document.documentElement.matches(':is(.dark, [data-theme="dark"])'))
      is(isDark === true, 'dark: the page really is in the dark theme', String(isDark))
    } finally { await ctx.close().catch(() => {}) }
  })

  head('a search: a found order keeps the label first, the results area stays live')
  await withServer({ api: { status: () => STATUS } }, async (srv) => {
    const { ctx, page } = await open(srv, { path: '/track', lang: 'en', w: 390 })
    try {
      await page.fill('#sporta-track-number', TRACK)
      await page.keyboard.press('Enter')
      await page.waitForSelector('.track-result', { timeout: 8000 }).catch(() => {})
      const after = await page.evaluate(() => {
        const form = document.querySelector('input[aria-describedby="tracking-help"]').form
        const label = form.querySelector('label.sporta-track-label')
        const help = document.getElementById('tracking-help')
        const results = help ? help.nextElementSibling : null
        return {
          found: !!document.querySelector('.track-result'),
          first: form.firstElementChild === label,
          text: label ? label.textContent : null,
          live: results ? results.getAttribute('aria-live') : null,
          help: !!help,
        }
      })
      is(after.found, 'a found order draws the result card', JSON.stringify(after))
      is(after.first && after.text === TX.en && after.live === 'polite' && after.help,
        'after the search the label is still first, the results area is still live, the help line is still there', JSON.stringify(after))
    } finally { await ctx.close().catch(() => {}) }
  })

  head('a search with no match: the answer is in the live area')
  await withServer({ api: { status: null } }, async (srv) => {
    const { ctx, page } = await open(srv, { path: '/track', lang: 'en', w: 1280 })
    try {
      await page.fill('#sporta-track-number', 'SPZZ0000000')
      await page.keyboard.press('Enter')
      await page.waitForFunction((t) => document.body.textContent.includes(t), NOT_FOUND_EN, { timeout: 8000 }).catch(() => {})
      const live = await page.evaluate(() => {
        const help = document.getElementById('tracking-help')
        const r = help ? help.nextElementSibling : null
        return { live: r ? r.getAttribute('aria-live') : null, text: r ? r.textContent.trim() : '' }
      })
      is(live.live === 'polite' && live.text.includes(NOT_FOUND_EN), 'no match: "No order found" is in the live area', JSON.stringify(live))
    } finally { await ctx.close().catch(() => {}) }
  })

  head('scope: the label and the help line are on /track only')
  await withServer({}, async (srv) => {
    const { ctx, page } = await open(srv, { path: '/about', lang: 'en', w: 390, waitFor: 'main' })
    try {
      await page.waitForTimeout(1500)
      const scope = await page.evaluate(() => ({ label: !!document.querySelector('label.sporta-track-label'), help: !!document.getElementById('tracking-help') }))
      is(!scope.label && !scope.help, '/about has neither the label nor the help line', JSON.stringify(scope))
    } finally { await ctx.close().catch(() => {}) }
  })

  head('mutation: each rule and each step is cut in turn, and at least one check must fail')
  const MUTANTS = [
    ['ti-1 the label rule', (c, j) => [c.replace('.sporta-track-form > .sporta-track-label {', '.sporta-track-form > .sporta-track-labelx {'), j]],
    ['ti-1 the label colour in the dark theme', (c, j) => [c.replace('> .sporta-track-label { color: #e8e9ec; }', '> .sporta-track-labelx { color: #e8e9ec; }'), j]],
    ['ti-2 the wrap from 640px', (c, j) => [c.replace('form.sporta-track-form { flex-wrap: wrap; }', 'form.sporta-track-formx { flex-wrap: wrap; }'), j]],
    ['ti-3 the box edge', (c, j) => [c.replace('form.sporta-track-form > input.flex-1 { border-color: #666666; }', 'form.sporta-track-form > input.flex-1x { border-color: #666666; }'), j]],
    ['ti-3b the dark box edge', (c, j) => [c.replace(':is(html.dark, html[data-theme="dark"]) form.sporta-track-form > input.flex-1 { border-color: #8b93a0 !important; }', ':is(html.dark, html[data-theme="dark"]) form.sporta-track-form > input.flex-1x { border-color: #8b93a0 !important; }'), j]],
    ['ti-4 the focus ring', (c, j) => [c.replace('form.sporta-track-form > input.flex-1:focus { outline: 3px solid #b34d00;', 'form.sporta-track-form > input.flex-1x:focus { outline: 3px solid #b34d00;'), j]],
    ['ti-4b the dark focus ring', (c, j) => [c.replace(':is(html.dark, html[data-theme="dark"]) form.sporta-track-form > input.flex-1:focus { outline-color: #ff7b17; }', ':is(html.dark, html[data-theme="dark"]) form.sporta-track-form > input.flex-1x:focus { outline-color: #ff7b17; }'), j]],
    ['js the label is never inserted', (c, j) => [c, j.replace('if (form.firstChild !== label) form.insertBefore(label, form.firstChild)', 'if (form.firstChild !== label) void 0')]],
    ['js the label is not linked to the box', (c, j) => [c, j.replace("if (label.getAttribute('for') !== input.id) label.setAttribute('for', input.id)", 'void 0')]],
    ['js the box name is not set', (c, j) => [c, j.replace("if (input.getAttribute('aria-label') !== name) input.setAttribute('aria-label', name)", 'void 0')]],
    ['js the results area is not live', (c, j) => [c, j.replace("results.setAttribute('aria-live', 'polite')", 'void 0')]],
  ]
  // NOT a mutant: the block's <html lang> observer is a guard. On the captured page a language change also mutates the body
  // (the page's own re-render reaches the body observer, which runs place() too), so cutting the guard does not change what a
  // shopper sees. The guard stays because a language change that mutates nothing would otherwise leave the label behind.
  note('the <html lang> observer of the block is a guard (the page re-renders on a language change too): not a mutant, see the source')
  for (const [name, mutate] of MUTANTS) {
    const [css2, js2] = mutate(CSS_SRC, JS_SRC)
    if (css2 === CSS_SRC && js2 === JS_SRC) { is(false, `mutant ${name}: the cut did not apply (its anchor is not in the file)`); continue }
    const failing = []
    await withServer({ css: { 'sporta-shadows.css': css2 }, js: { 'sporta-features.js': js2 } }, async (srv) => {
      for (const cfg of MUT_RUNS) {
        const r = await measure(srv, cfg).catch((e) => ({ checks: [{ name: 'the page ran (' + e.message + ')', ok: false }] }))
        failing.push(...r.checks.filter((c) => !c.ok).map((c) => `${runName(cfg)}: ${c.name}`))
      }
    })
    is(failing.length > 0, `mutant ${name}: caught by "${(failing[0] || 'nothing').replace(/^\S+ \S+: /, '')}"`, failing.length ? '' : 'no check failed')
  }

  await browser.close().catch(() => {})
  console.log(`\n${pass} ok, ${fail} FAIL`)
  process.exit(fail ? 1 : 0)
}

main().catch(async (e) => {
  console.log('FAIL the suite crashed: ' + (e && e.message ? e.message : e))
  if (browser) await browser.close().catch(() => {})
  process.exit(1)
})
