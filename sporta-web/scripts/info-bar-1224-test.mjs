#!/usr/bin/env node
// INFO BAR 1224 (owner, 2026-12-30: "improve info bar ux ui", option 2). A words-only announcement that is cut by the
// one-line ellipsis opens its full sentence on a tap, a click, Enter or Space, and closes the same way or with Escape.
// The panel is absolute: the header's height and the page's first line do not move. A bar that is not cut does nothing
// when tapped. The panel is visual only (aria-hidden): the full sentence is already in the bar for a screen reader.
//
// Run against a built site (the rig serves dist on 8096, or BASE=...):  npm run test:info-bar
import { chromium } from 'playwright'

const BASE = (process.env.BASE || 'http://127.0.0.1:8096').replace(/\/$/, '')
let pass = 0, fail = 0
const ok = (cond, label, detail = '') => {
  if (cond) { pass++; console.log(`ok   ${label}`) }
  else { fail++; console.log(`FAIL ${label}${detail ? `  — ${detail}` : ''}`) }
}

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
try {
  for (const [w, lang] of [[390, 'en'], [390, 'ar'], [1280, 'en']]) {
    const tag = `${w} ${lang}`
    const ctx = await browser.newContext({ viewport: { width: w, height: w === 390 ? 844 : 800 }, hasTouch: w === 390, isMobile: w === 390 })
    const page = await ctx.newPage()
    await page.goto(`${BASE}/?lang=${lang}`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(600)
    const bar = page.locator('.tb-ann').first()
    if (!(await bar.count())) { ok(false, `${tag}: the info bar is on the page`); await ctx.close(); continue }
    // Wait for the cut check (it runs after layout).
    await page.waitForTimeout(200)
    const state = await page.evaluate(() => {
      const t = document.querySelector('.tb-ann__text')
      return { cut: t.scrollWidth > t.clientWidth + 1, full: t.textContent, isButton: document.querySelector('.tb-ann')?.getAttribute('role') === 'button' }
    })
    ok(state.isButton === state.cut, `${tag}: the bar is a button exactly when its sentence is cut (cut ${state.cut})`)

    if (state.cut) {
      const headerBefore = await page.evaluate(() => document.querySelector('header').getBoundingClientRect().height)
      const mainTopBefore = await page.evaluate(() => document.querySelector('main').getBoundingClientRect().top)
      ok(await page.locator('.tb-ann-more').count() === 0, `${tag}: the full sentence is closed at first`)
      await bar.click()
      const panel = page.locator('.tb-ann-more')
      ok(await panel.count() === 1, `${tag}: a tap opens the full sentence`)
      if (await panel.count()) {
        const txt = (await panel.innerText()).trim()
        ok(txt === state.full.trim(), `${tag}: the panel holds the whole sentence`, txt.slice(0, 80))
        const box = await panel.boundingBox()
        const vw = w
        ok(box && box.x >= 0 && box.x + box.width <= vw + 0.5, `${tag}: the panel fits the width (x ${box?.x}, w ${box?.width})`)
        const pos = await panel.evaluate((el) => getComputedStyle(el).position)
        ok(pos === 'absolute', `${tag}: the panel is out of the flow (position ${pos})`)
      }
      ok(await bar.getAttribute('aria-expanded') === 'true', `${tag}: aria-expanded is true while open`)
      const headerOpen = await page.evaluate(() => document.querySelector('header').getBoundingClientRect().height)
      const mainTopOpen = await page.evaluate(() => document.querySelector('main').getBoundingClientRect().top)
      ok(Math.abs(headerOpen - headerBefore) < 0.5 && Math.abs(mainTopOpen - mainTopBefore) < 0.5,
        `${tag}: opening moves nothing (header ${headerBefore} -> ${headerOpen}, page top ${mainTopBefore} -> ${mainTopOpen})`)
      await bar.click()
      ok(await page.locator('.tb-ann-more').count() === 0, `${tag}: a second tap closes it`)
      await bar.focus()
      await page.keyboard.press('Enter')
      ok(await page.locator('.tb-ann-more').count() === 1, `${tag}: Enter opens it`)
      await page.keyboard.press('Escape')
      ok(await page.locator('.tb-ann-more').count() === 0, `${tag}: Escape closes it`)
      await bar.focus()
      await page.keyboard.press('Space')
      ok(await page.locator('.tb-ann-more').count() === 1, `${tag}: Space opens it`)
      await bar.click()
      ok(await page.locator('.tb-ann-more').count() === 0, `${tag}: closed again before the next check`)
      const ringed = await bar.evaluate((el) => getComputedStyle(el).outlineStyle)
      await bar.focus()
      await page.keyboard.press('Tab'); await page.keyboard.press('Shift+Tab')
      const focusRing = await bar.evaluate((el) => el.matches(':focus-visible') ? getComputedStyle(el).outlineStyle : 'none')
      ok(focusRing === 'solid', `${tag}: the focused bar has a visible ring (${focusRing}, before ${ringed})`)
    } else {
      await bar.click().catch(() => {})
      ok(await page.locator('.tb-ann-more').count() === 0, `${tag}: a bar that is not cut opens nothing`)
      ok(await bar.getAttribute('role') === null, `${tag}: a bar that is not cut is not a button`)
    }
    await ctx.close()
  }
} finally {
  await browser.close()
}

console.log(`\n${pass} ok, ${fail} FAIL`)
process.exit(fail ? 1 : 0)
