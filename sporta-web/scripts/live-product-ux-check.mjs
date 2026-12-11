// READ-ONLY UX checks of the LIVE product page: what the existing live-product-audit.mjs does not measure. Run on the VPS in the
// Playwright image, after live-product-audit.mjs (same picks, same widths). Keyboard and reading only: Tab and Shift+Tab, no Enter,
// no click, no typing, no submit. GET requests only.
//   FOCUS   the first 30 Tab stops of the page: a stop with no visible focus (no outline of 2px or more and no box-shadow) is listed
//   NAMES   a visible control that has no name a screen reader can say (no text, aria-label, title, alt or label)
//   SIZES   the size buttons: how many expose a pressed or checked state, how many are disabled, and whether a sold-out size says so
//           in words (its name, title or label) or only by colour
//   HEAD    one h1 on the page, and no skipped heading level
//   BAR     the fixed buy bar at the bottom: does it cover the last footer link when the page is scrolled to its end
//   ERRORS  uncaught page errors, console errors, and same-origin answers of 400 or more
// Output is compact on purpose: the job log is capped at 300 entries.
import { chromium } from 'playwright'
const B = process.env.BASE || 'https://www.sporta.com.kw'
const j = await (await fetch(B + '/api/api.php?r=products')).json()
const list = Array.isArray(j) ? j : (j.products || [])
const slugs = (process.env.SLUGS || '').split(',').map((s) => s.trim()).filter(Boolean)
const pick = slugs.length ? slugs : [
  list.find((p) => /shirt|jacket|hood|short|pant|legging/i.test(p.slug)),
  list.find((p) => p.on_sale),
  list[0],
].filter(Boolean).map((p) => p.slug).filter((s, i, a) => a.indexOf(s) === i)
console.log('UX_PICKS ' + pick.join(','))

const browser = await chromium.launch({ args: ['--no-sandbox'], ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) })

// Everything a page reports is read here, in the page, in one call.
const inPage = () => {
  // (defined here: this function runs in the page, where module-level constants do not exist)
  const SIZE_RE = /^(XS|S|M|L|XL|2XL|3XL|4XL|5XL|ONE|\d{1,2})$/i
  const SOLD_RE = /sold|out of stock|نفذ|غير متوفر|غير متاح/i
  const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' }
  const short = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 40)
  const controls = [...document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, [role=button]')].filter((e) => vis(e) && !e.closest('[aria-hidden=true]'))
  const unnamed = controls.filter((e) => {
    const name = e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || e.getAttribute('title') || e.textContent || (e.querySelector('img[alt]') || {}).alt || ''
    const labelled = e.labels && e.labels.length > 0
    return !name.trim() && !labelled && !(e.tagName === 'INPUT' && e.getAttribute('placeholder'))
  }).map((e) => e.tagName.toLowerCase() + ' ' + short(e.getAttribute('href') || e.className))
  const sizes = [...document.querySelectorAll('button')].filter((e) => vis(e) && SIZE_RE.test(e.textContent.trim()))
  const sizeFacts = {
    n: sizes.length,
    exposed: sizes.filter((e) => e.hasAttribute('aria-pressed') || e.hasAttribute('aria-checked') || e.getAttribute('role') === 'radio').length,
    disabled: sizes.filter((e) => e.disabled || e.getAttribute('aria-disabled') === 'true').length,
    soldWords: sizes.filter((e) => (e.disabled || e.getAttribute('aria-disabled') === 'true') && SOLD_RE.test((e.getAttribute('aria-label') || '') + ' ' + (e.getAttribute('title') || '') + ' ' + (e.parentElement ? e.parentElement.textContent : ''))).length,
  }
  sizeFacts.colourOnly = sizeFacts.disabled - sizeFacts.soldWords
  const heads = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(vis).map((h) => +h.tagName[1])
  let skips = 0
  for (let i = 1; i < heads.length; i++) if (heads[i] - heads[i - 1] > 1) skips++
  return { unnamed, sizeFacts, h1: heads.filter((l) => l === 1).length, levels: heads.slice(0, 14).join(''), skips }
}

const focusInfo = () => {
  const el = document.activeElement
  if (!el || el === document.body) return null
  const cs = getComputedStyle(el)
  const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2) || (cs.boxShadow && cs.boxShadow !== 'none')
  const name = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('title') || el.id || el.tagName).replace(/\s+/g, ' ').trim().slice(0, 36)
  return { tag: el.tagName.toLowerCase(), name, ring }
}

// The fixed bar at the bottom of the viewport (the buy bar on a phone), and the last footer link, after the page is scrolled to its end.
const barCheck = () => {
  const short = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 30)
  const iv = window.innerHeight
  const bars = [...document.querySelectorAll('body *')].filter((e) => {
    const cs = getComputedStyle(e)
    const r = e.getBoundingClientRect()
    return cs.position === 'fixed' && cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0 &&
      cs.pointerEvents !== 'none' && r.height > 40 && r.height < 200 && r.bottom >= iv - 2 && r.top < iv && r.width >= window.innerWidth * 0.8
  })
  const bar = bars[bars.length - 1]
  const links = [...document.querySelectorAll('footer a[href]')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 })
  const last = links[links.length - 1]
  if (!bar || !last) return { bar: !!bar, text: last ? short(last.textContent) : '', overlap: false }
  const b = bar.getBoundingClientRect(), r = last.getBoundingClientRect()
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2
  const hit = document.elementFromPoint(cx, cy)
  const overlap = r.bottom > b.top + 1 && r.top < b.bottom - 1
  return { bar: true, barH: Math.round(b.height), overlap, covered: !!(hit && bar.contains(hit)), text: short(last.textContent) }
}

for (const slug of pick) for (const w of [390, 1280]) for (const lang of ['ar', 'en']) {
  const tag = `${slug} ${w} ${lang}`
  const ctx = await browser.newContext({ viewport: { width: w, height: w === 390 ? 844 : 800 }, deviceScaleFactor: 1 })
  await ctx.addInitScript((l) => { try { localStorage.setItem('lang', l); localStorage.setItem('sporta_theme', 'light'); localStorage.setItem('sporta_theme_explicit', '1') } catch (e) { /* none */ } }, lang)
  const page = await ctx.newPage()
  const pageErrors = [], consoleErrors = [], bad = []
  page.on('pageerror', (e) => pageErrors.push(String(e && e.message || e).slice(0, 80)))
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 80)) })
  page.on('response', (r) => { if (r.status() >= 400 && r.url().startsWith(B)) bad.push(r.status() + ' ' + r.url().replace(B, '').slice(0, 70)) })
  try {
    await page.goto(B + '/product/' + slug, { waitUntil: 'load', timeout: 60000 })
    await page.waitForSelector('h1', { timeout: 20000 }).catch(() => {})
    await page.waitForTimeout(800)
    // FOCUS: Tab only, thirty stops
    const stops = []
    for (let i = 0; i < 30; i++) { await page.keyboard.press('Tab'); const f = await page.evaluate(focusInfo); if (f) stops.push(f) }
    const noRing = stops.filter((s) => !s.ring)
    console.log(`PAGE ${tag} stops=${stops.length}`)
    console.log(`FOCUS_NO_RING ${tag}: ${noRing.length} of ${stops.length} stops show no ring${noRing.length ? '; first: ' + noRing.slice(0, 4).map((s) => s.tag + ' "' + s.name + '"').join(' | ') : ''}`)
    // NAMES, SIZES, HEADINGS (read only)
    const r = await page.evaluate(inPage)
    console.log(`NAMES ${tag}: ${r.unnamed.length} unnamed controls${r.unnamed.length ? '; first: ' + r.unnamed.slice(0, 4).join(' | ') : ''}`)
    const s = r.sizeFacts
    console.log(`SIZES ${tag}: ${s.n} size buttons; pressed state exposed on ${s.exposed}; disabled ${s.disabled} (sold-out words on ${s.soldWords}, colour only ${s.colourOnly})`)
    console.log(`HEAD ${tag}: h1=${r.h1} skips=${r.skips} levels=${r.levels}`)
    // BAR: scroll to the end, then see whether a fixed bar covers the last footer link
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await page.waitForTimeout(400)
    const bar = await page.evaluate(barCheck)
    console.log(`BAR ${tag}: ${bar.bar ? 'fixed bar barH=' + bar.barH : 'no fixed bar'} overlap=${bar.overlap ? 'Y' : 'N'} covered=${bar.covered ? 'Y' : 'N'}${bar.text ? ' last link "' + bar.text + '"' : ''}`)
    console.log(`ERRORS ${tag}: page errors ${pageErrors.length}, console errors ${consoleErrors.length}, answers 400+ ${bad.length}${pageErrors[0] ? ' first: ' + pageErrors[0] : ''}${bad[0] ? ' first: ' + bad[0] : ''}`)
  } catch (e) {
    console.log(`ERR ${tag} ${String(e.message || e).slice(0, 120)}`)
  } finally {
    await ctx.close().catch(() => {})
  }
}
await browser.close()
console.log('UX_CHECK_DONE')
