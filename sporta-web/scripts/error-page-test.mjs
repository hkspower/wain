#!/usr/bin/env node
// ERROR PAGE (2026-12-30, owner: "make error page"). When a page cannot open (its code chunk fails to load,
// for example after a deploy, or a render error), the shop shows a recovery screen inside its own chrome, in
// both languages, with Try again, Back to home and Back to shop. It used to show nothing: SiteErrorBoundary was
// never mounted.
//
// Run against a built site (the rig serves dist on 8096, or BASE=...):  npm run test:error-page
import { chromium } from 'playwright'

const BASE = (process.env.BASE || 'http://127.0.0.1:8096').replace(/\/$/, '')
let pass = 0, fail = 0
const ok = (cond, label, detail = '') => {
  if (cond) { pass++; console.log(`ok   ${label}`) }
  else { fail++; console.log(`FAIL ${label}${detail ? `  — ${detail}` : ''}`) }
}

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
try {
  for (const lang of ['en', 'ar']) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: lang === 'en' ? 'en-US' : 'ar-KW' })
    const page = await ctx.newPage()
    await page.goto(`${BASE}/?lang=${lang}`, { waitUntil: 'networkidle' })
    // Block every script chunk, then move to /shop client-side: its page chunk cannot load.
    await page.route('**/assets/*.js', (r) => r.abort())
    await page.evaluate(() => { history.pushState({}, '', '/shop'); dispatchEvent(new PopStateEvent('popstate')) })
    const alert = page.locator('[role="alert"]').first()
    await alert.waitFor({ timeout: 15000 }).catch(() => {})
    const shown = await alert.count()
    ok(shown === 1, `${lang}: the recovery screen appears when the page chunk fails`)
    if (shown) {
      const text = (await alert.innerText()).trim()
      const want = lang === 'en' ? 'This page could not load' : 'تعذّر تحميل الصفحة'
      ok(text.includes(want), `${lang}: the title is the translated words`, text.slice(0, 80))
      ok(await page.locator('[role="alert"] button', { hasText: lang === 'en' ? 'Try again' : 'حاول مرة أخرى' }).count() === 1, `${lang}: a Try again button`)
      const dir = await page.evaluate(() => document.documentElement.dir)
      ok(dir === (lang === 'ar' ? 'rtl' : 'ltr'), `${lang}: the page direction is right (${dir})`)
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      ok(overflow <= 0, `${lang}: no sideways scroll on the recovery screen (${overflow}px)`)
      // The chrome stays: the navbar is still on the page.
      ok(await page.locator('header').count() >= 1, `${lang}: the shop's header is still shown`)
      // Recovery: leave the broken state through the home link once the chunks load again.
      await page.unroute('**/assets/*.js')
      await page.locator('[role="alert"] a[href="/"]').first().click()
      await page.waitForURL((u) => new URL(u).pathname === '/', { timeout: 15000 }).catch(() => {})
      await page.waitForTimeout(800)
      ok(await page.locator('[role="alert"]').count() === 0, `${lang}: Back to home clears the recovery screen`)
    }
    await ctx.close()
  }
} finally {
  await browser.close()
}

console.log(`\n${pass} ok, ${fail} FAIL`)
process.exit(fail ? 1 : 0)
