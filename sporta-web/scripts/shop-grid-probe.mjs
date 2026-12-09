// READ-ONLY. What the LIVE /shop shows before the product cards arrive (phone, Arabic): the main column's blocks and heights
// at first paint, when the cards are drawn, and after the photos load. Names the placeholder that the grid replaces.
//   BASE=https://www.sporta.com.kw node scripts/shop-grid-probe.mjs      (run on the VPS in the Playwright image)
import { chromium } from 'playwright'
const B = process.env.BASE || 'https://www.sporta.com.kw'
const b = await chromium.launch({ args: ['--no-sandbox'] })
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ar-KW' })
const p = await ctx.newPage()
await p.goto(B + '/shop', { waitUntil: 'domcontentloaded', timeout: 60000 })
const snap = (label) => p.evaluate((label) => {
  const main = document.querySelector('.storefront-root main') || document.querySelector('main')
  const kids = main ? [...main.children].slice(0, 12).map((k) => ({
    tag: k.tagName.toLowerCase(), cls: String(k.className || '').split(' ').slice(0, 4).join('.'),
    h: Math.round(k.getBoundingClientRect().height), y: Math.round(k.getBoundingClientRect().top),
    cards: k.querySelectorAll('.product-grid-card').length, skel: k.querySelectorAll('[class*="animate-pulse"],[aria-busy="true"]').length,
    text: (k.textContent || '').trim().slice(0, 40)
  })) : []
  const body = [...document.body.children].slice(0, 14).map((k) => ({
    tag: k.tagName.toLowerCase(), id: k.id || '', cls: String(k.className || '').split(' ').slice(0, 3).join('.'),
    h: Math.round(k.getBoundingClientRect().height), y: Math.round(k.getBoundingClientRect().top),
    text: (k.textContent || '').trim().slice(0, 30)
  }))
  const grid = document.querySelector('.product-grid')
  return { label, cardsNow: document.querySelectorAll('.product-grid-card').length, gridH: grid ? Math.round(grid.getBoundingClientRect().height) : null,
    gridMinH: grid ? getComputedStyle(grid).minHeight : null, kids, body }
}, label)
const out = []
out.push(await snap('first'))
for (let i = 0; i < 12; i++) { await p.waitForTimeout(250); if ((await p.locator('.product-grid-card').count()) > 0) break }
out.push(await snap('cards drawn'))
await p.waitForLoadState('load').catch(() => {})
await p.waitForTimeout(2500); out.push(await snap('loaded'))
for (const o of out) console.log(JSON.stringify(o))
await b.close()
