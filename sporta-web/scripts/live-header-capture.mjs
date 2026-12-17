// LIVE HEADER CAPTURE (read-only): the storefront header as the browser draws it (markup, stylesheets, matched rules, boxes). Kept for the next header check.
//
//   BASE=https://www.sporta.com.kw node scripts/live-header-capture.mjs > header-capture.json
//
// GET requests only, no form, no POST, no sign-in. For each language and width it records:
//   - the <header class="app-header"> outerHTML (markup, classes, order, aria attributes; SVG path data included)
//   - the stylesheets the page loaded (href, order) and every CSS rule that matches an element of the header
//     (selectorText, cssText, the media condition it sits under, the sheet it came from)
//   - the boxes of the brand row and tab row children (x, y, w, h), the header height, and sideways overflow.
// Run inside the Playwright image on the VPS (see ops/); needs no secrets. Output is JSON on stdout only.
import { chromium } from 'playwright'

const BASE = process.env.BASE || 'https://www.sporta.com.kw'
const WIDTHS = (process.env.WIDTHS || '390,1280').split(',').map(Number)
const LANGS = (process.env.LANGS || 'ar,en').split(',')
const out = { base: BASE, captured: new Date(0).toISOString(), runs: [] }

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox'] })
for (const lang of LANGS) for (const w of WIDTHS) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 844 }, serviceWorkers: 'block' })
  await ctx.addInitScript((l) => { try { localStorage.setItem('lang', l) } catch (e) { /* none */ } }, lang)
  const page = await ctx.newPage()
  await page.goto(BASE + '/?lang=' + lang, { waitUntil: 'load', timeout: 60000 }).catch(() => {})
  await page.waitForSelector('header.app-header', { timeout: 30000 }).catch(() => {})
  await page.waitForTimeout(1500)
  const run = await page.evaluate(() => {
    const header = document.querySelector('header.app-header')
    if (!header) return { error: 'no header.app-header' }
    const els = [header, ...header.querySelectorAll('*')]
    const sheets = [...document.styleSheets].map((s, i) => ({ i, href: s.href, rules: s.cssRules ? s.cssRules.length : null }))
    const rules = []
    const walk = (list, media, sheetIndex) => {
      for (const r of list) {
        if (r.cssRules && r.media) walk(r.cssRules, (media ? media + ' AND ' : '') + r.media.mediaText, sheetIndex)
        else if (r.cssRules && r.cssRules.length && !r.selectorText) walk(r.cssRules, media, sheetIndex)
        else if (r.selectorText) {
          let hit = false
          try { hit = els.some((el) => el.matches(r.selectorText)) } catch (e) { hit = false }
          if (hit) rules.push({ sheet: sheetIndex, media: media || '', selector: r.selectorText, css: r.style.cssText })
        }
      }
    }
    ;[...document.styleSheets].forEach((s, i) => { try { walk(s.cssRules, '', i) } catch (e) { /* cross-origin sheet: skipped, reported below */ } })
    const box = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: +b.x.toFixed(2), y: +b.y.toFixed(2), w: +b.width.toFixed(2), h: +b.height.toFixed(2) } }
    const row = header.querySelector('nav > div') || header
    return {
      headerHtml: header.outerHTML,
      headerBox: box(header),
      rowChildren: [...row.children].map((c) => ({ tag: c.tagName, cls: c.className && c.className.baseVal === undefined ? c.className : '', box: box(c) })),
      rowChildrenDeep: [...row.querySelectorAll('a, button')].map((c) => ({ tag: c.tagName, aria: c.getAttribute('aria-label') || '', href: c.getAttribute('href') || '', box: box(c) })),
      sheets,
      rules,
      docOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      dir: document.documentElement.dir, lang: document.documentElement.lang,
    }
  })
  out.runs.push({ lang, width: w, ...run })
  await ctx.close()
}
await browser.close()
console.log(JSON.stringify(out))
