// ADMIN CSS SCOPE (2026-12-18, owner: "1 and 2"): the admin stylesheet reaches /backends and nothing else.
//
//   npm run test:admin-css-scope         (needs the rig: bash scripts/sandbox.sh, or BASE= any server of the build)
//
// Before this change index.html linked sporta-admin-knet.css (104 kB, about 14 kB after gzip) on every page, so every shopper
// downloaded the admin's Payments screen styles before first paint. Now the shell does not link it, and boot.js adds it on
// /backends only, in the place it always had in the cascade (after cat-tiles, before returns-touch). Proved here on the real build:
//   1. no storefront page requests /sporta-admin-knet.css, and the served shell does not link it;
//   2. adding the sheet to a storefront page changes no computed style (html, body and every element, two widths): the sheet is
//      for the admin only, so taking it off the shop cannot change what a shopper sees;
//   3. /backends requests it once, and it keeps its place in the cascade.
// MUTATION: a shell that links the sheet again is seen by check 1 (the request is counted).
import { chromium } from 'playwright'

const BASE = process.env.BASE || 'http://127.0.0.1:8096'
let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' })
const EXTERNAL = /typekit|fonts\.googleapis|gstatic|connect\.facebook|analytics\.tiktok/
const ADMIN = /\/sporta-admin-knet\.css/

// the same reading as addon-css-minify-test.mjs: html, body and every element, one hash each, sorted
const FINGERPRINT = () => {
  for (const a of document.getAnimations()) { a.pause(); a.currentTime = 0 }
  const out = []
  for (const el of [document.documentElement, document.body, ...document.querySelectorAll('body *')]) {
    const cs = getComputedStyle(el)
    let s = ''
    for (let i = 0; i < cs.length; i++) {
      const p = cs[i]
      if (/^(transition|animation)/.test(p) || p.startsWith('--')) continue
      s += p + ':' + cs.getPropertyValue(p) + ';'
    }
    let h = 0x811c9dc5
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
    const cls = typeof el.className === 'string' ? el.className.slice(0, 40) : ''
    out.push(el.tagName.toLowerCase() + '.' + cls + ':' + h.toString(16))
  }
  return out.sort()
}

// the same way boot.js adds the sheet: before the returns-touch sheet, or at the end of the head
const ADD_SHEET = () => new Promise((done) => {
  const l = document.createElement('link')
  l.rel = 'stylesheet'
  l.href = '/sporta-admin-knet.css?v=1'
  l.onload = () => done(); l.onerror = () => done()
  const before = document.querySelector('link[href^="/sporta-returns-touch.css"]')
  if (before && before.parentNode) before.parentNode.insertBefore(l, before); else document.head.appendChild(l)
})

async function newPage(width, shellRoute) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  const seen = { admin: 0 }
  page.on('request', (r) => { if (ADMIN.test(r.url())) seen.admin++ })
  await page.route(EXTERNAL, (r) => r.abort())
  if (shellRoute) await page.route(/\/$/, shellRoute)
  return { ctx, page, seen }
}

// Check 1 and check 2 on one storefront page: requests made by the page itself, then the styles before and after the sheet is added.
async function storefront(path, width) {
  const { ctx, page, seen } = await newPage(width)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)))
  await page.goto(BASE + path, { waitUntil: 'networkidle' })
  await page.waitForTimeout(2500)
  const requested = seen.admin
  const before = await page.evaluate(FINGERPRINT)
  await page.evaluate(ADD_SHEET)
  await page.waitForTimeout(1500)
  const after = await page.evaluate(FINGERPRINT)
  await ctx.close()
  return { requested, before, after, errors }
}

const cat = await (await fetch(BASE + '/api/api.php?r=products')).json()
const list = Array.isArray(cat) ? cat : (cat.products || [])
const SLUG = list.find((p) => p && p.slug)?.slug || 'sample'
const PAGES = [['/', 'home'], ['/shop', 'shop'], ['/product/' + SLUG, 'product'], ['/cart', 'bag'], ['/about', 'about']]

// static: the served shell does not link the sheet, and boot.js does add it on /backends
const shell = await (await fetch(BASE + '/')).text()
is(!/href="\/sporta-admin-knet/.test(shell), 'the served shell does not link the admin sheet')
const boot = await (await fetch(BASE + '/boot.js?v=1')).text()
is(boot.includes("adminSheet.href = '/sporta-admin-knet.css?v=1'") && boot.includes('/sporta-returns-touch.css'), 'boot.js adds the admin sheet on /backends, before the returns-touch sheet')

for (const [path, label] of PAGES) {
  for (const w of [390, 768, 1280]) {
    const r = await storefront(path, w)
    is(r.requested === 0, `${label} at ${w} px: the storefront does not request the admin sheet`, 'requested ' + r.requested)
    const same = r.before.length === r.after.length && r.before.every((x, i) => x === r.after[i])
    const n = r.before.length
    is(same && n > 0, `${label} at ${w} px: adding the admin sheet changes no computed style (${n} elements)`, same ? '' : 'the sheet changes a style on the shop')
    if (r.errors.length) is(false, `${label} at ${w} px: no page error`, r.errors.join(' ; '))
  }
}

// check 3: /backends requests the sheet once, in the place it has in the cascade
{
  const { ctx, page, seen } = await newPage(1280)
  await page.goto(BASE + '/backends', { waitUntil: 'networkidle' })
  await page.waitForTimeout(1000)
  const order = await page.evaluate(() => [...document.querySelectorAll('link[rel="stylesheet"]')].map((l) => (l.getAttribute('href') || '').split('?')[0]))
  const iAdmin = order.indexOf('/sporta-admin-knet.css'), iCat = order.indexOf('/sporta-cat-tiles.css'), iRet = order.indexOf('/sporta-returns-touch.css')
  is(seen.admin === 1, '/backends requests the admin sheet exactly once', 'requested ' + seen.admin)
  is(order.filter((h) => h === '/sporta-admin-knet.css').length === 1 && iAdmin > iCat && iRet > iAdmin, 'the admin sheet keeps its place: after cat-tiles, before returns-touch, once', JSON.stringify(order))
  await ctx.close()
}

// MUTATION: a shell that links the sheet again must be counted by check 1.
{
  const shellWithLink = async (route) => {
    const res = await route.fetch()
    const body = (await res.text()).replace('</head>', '<link rel="stylesheet" href="/sporta-admin-knet.css?v=1" /></head>')
    await route.fulfill({ response: res, body })
  }
  const { ctx, page, seen } = await newPage(390, shellWithLink)
  await page.goto(BASE + '/', { waitUntil: 'networkidle' })
  await page.waitForTimeout(800)
  is(seen.admin > 0, 'MUTATION: a shell that links the admin sheet is counted by check 1 (the check can fail)', 'no request counted: check 1 is blind')
  await ctx.close()
}

await browser.close()
console.log(`\n${pass} ok, ${fail} FAIL`)
process.exit(fail ? 1 : 0)
