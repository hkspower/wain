// ADMIN LAYOUT 1216 — what the /backends scan of 2026-12-16 found about the admin's own layout and wording.
//
//   npm run test:admin-layout-1216      (needs the rig: bash scripts/sandbox.sh)
//
// Each check is one confirmed finding of BACKENDS-SCAN-2026-12-16.md:
//   desktop-1 / phone-5  the Orders table was wider than its container at 1024px, so the PAGE scrolled sideways, the
//                        Fulfilment heading was cut off, and in Arabic the sidebar was pushed off the edge.
//   desktop-4            the sidebar scrolled away with the page; on Catalogue (5,896px at 1280) the owner could not
//                        change screen or sign out without scrolling all the way back up.
//   desktop-5 / phone-4  every inactive navigation label was #acb8c4 on white, 2.02:1, on all ten screens.
//   desktop-8 / phone-6  money tiles broke inside the number: "KWD 250,792" / ".000"; counts had no thousands mark.
//   code-1               the phone tab bar never showed which screen was open: its CSS selected aria-current='true'
//                        while the markup renders aria-current='page'.
//   desktop-10/forms-14  "On sale" meant "shown on the shop" in the Catalogue and "has a sale price" in Promotions.
//   states-8             a search that matched nothing said "No orders here yet", on a shop with 27 orders.
// and one found while measuring those: ThemeProvider forced data-theme="dark" on EVERY page, overwriting boot.js's
// own rule that /backends follows the device — so the admin had no light theme at all to get the contrast right in.
import { chromium } from 'playwright'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)
const BASE = process.env.RIG_BASE || 'http://127.0.0.1:8096'
let pass = 0, fail = 0
const is = (c, m, d = '') => { if (c) { pass++; console.log('ok  ', m, d ? `- ${d}` : '') } else { fail++; console.log('FAIL', m, d ? `-- ${d}` : '') } }
const section = (t) => console.log(`\n=== ${t} `)

// This suite signs in once per context: clear the rig's sign-in limiter first.
await run('mariadb', ['sporta', '-N', '-B', '-e', 'delete from rate_limit; update admin_users set failed_attempts = 0, locked_until = null']).catch(() => {})

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })

async function openAdmin({ width = 1280, height = 900, theme = 'light', lang = 'en' } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height }, isMobile: width < 768, hasTouch: width < 768, colorScheme: theme,
  })
  const page = await ctx.newPage()
  page.setDefaultTimeout(20000)
  await page.goto(`${BASE}/backends?lang=${lang}`, { waitUntil: 'networkidle' })
  await page.locator('#admin-email').fill('qa-admin@sporta.test')
  await page.locator('#admin-password').fill('correct-horse-battery-kw')
  await page.getByRole('button', { name: lang === 'ar' ? /تسجيل الدخول/ : 'Sign in' }).click()
  await page.waitForTimeout(2300)
  return { ctx, page }
}

async function openScreen(page, name) {
  const re = new RegExp(`^${name}$`)
  for (const v of await page.locator('button', { hasText: re }).all()) {
    if (await v.isVisible()) { await v.click(); await page.waitForTimeout(1300); return true }
  }
  const menu = page.locator('.m-tabbar__item').filter({ hasText: /Menu/i }).first()
  if (!(await menu.count())) return false
  await menu.click(); await page.waitForTimeout(700)
  for (const v of await page.locator('button', { hasText: re }).all()) {
    if (await v.isVisible()) { await v.click(); await page.waitForTimeout(1400); return true }
  }
  return false
}

// A contrast ratio read from real pixels: the build's palette is lab()/oklch(), so the colour string cannot be parsed.
const ratioOf = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s)
  if (!el) return null
  const paint = (colour) => {
    const c = document.createElement('canvas'); c.width = c.height = 1
    const ctx = c.getContext('2d'); ctx.fillStyle = colour; ctx.fillRect(0, 0, 1, 1)
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
    return [r, g, b]
  }
  const lum = (rgb) => {
    const a = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 })
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]
  }
  // The nearest ancestor that actually paints a background.
  let bgEl = el, bg = 'rgba(0, 0, 0, 0)'
  while (bgEl && /rgba\(0, 0, 0, 0\)|transparent/.test(bg = getComputedStyle(bgEl).backgroundColor)) bgEl = bgEl.parentElement
  const L1 = lum(paint(bg || '#fff')), L2 = lum(paint(getComputedStyle(el).color))
  return { ratio: +(((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)).toFixed(2)), fg: getComputedStyle(el).color, bg }
}, sel)

// ------------------------------------------------- 1. the admin has a light theme again
section('the admin theme follows the device, as boot.js says it does')
for (const [scheme, want] of [['light', 'light'], ['dark', 'dark']]) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: scheme })
  const page = await ctx.newPage()
  await page.goto(`${BASE}/backends?lang=en`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  const got = await page.evaluate(() => document.documentElement.dataset.theme)
  is(got === want, `a ${scheme}-mode device opens the admin in the ${want} theme`, `data-theme=${got}`)
  await ctx.close()
}
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' })
  const page = await ctx.newPage()
  await page.goto(`${BASE}/backends?lang=en`, { waitUntil: 'domcontentloaded' })
  await page.evaluate(() => { try { localStorage.setItem('sporta_theme', 'light') } catch { /* private */ } })
  await page.reload({ waitUntil: 'networkidle' })
  await page.waitForTimeout(600)
  const got = await page.evaluate(() => document.documentElement.dataset.theme)
  is(got === 'light', 'a saved choice outranks the device', `data-theme=${got}`)
  await ctx.close()
}
// and the shop itself is still dark only
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light' })
  const page = await ctx.newPage()
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' })
  await page.waitForTimeout(500)
  const got = await page.evaluate(() => document.documentElement.dataset.theme)
  is(got === 'dark', 'the SHOP is still dark only, whatever the device says', `data-theme=${got}`)
  await ctx.close()
}

// ------------------------------------------------- 2. nothing pushes the page sideways
section('no screen scrolls the page sideways, and the sidebar stays put')
for (const [w, lang] of [[1024, 'en'], [1024, 'ar'], [1280, 'en'], [768, 'en']]) {
  const { ctx, page } = await openAdmin({ width: w, height: 768, lang })
  for (const screen of ['Orders', 'Catalogue', 'Inventory']) {
    if (!(await openScreen(page, lang === 'ar' ? { Orders: 'الطلبات', Catalogue: 'المنتجات', Inventory: 'المخزون' }[screen] : screen))) continue
    const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))
    is(m.sw <= m.cw + 1, `[${w} ${lang}] ${screen} does not push the page sideways`, `${m.sw} vs ${m.cw}`)
  }
  await ctx.close()
}
{
  const { ctx, page } = await openAdmin({ width: 1280, height: 800 })
  await openScreen(page, 'Catalogue')
  const tall = await page.evaluate(() => document.documentElement.scrollHeight)
  await page.evaluate(() => window.scrollTo(0, 800))
  await page.waitForTimeout(300)
  const side = await page.evaluate(() => {
    const a = document.querySelector('.admin-sidebar')
    if (!a) return null
    const r = a.getBoundingClientRect()
    const signOut = [...a.querySelectorAll('button')].find((b) => /sign out/i.test(b.textContent || ''))
    return { pos: getComputedStyle(a).position, top: Math.round(r.top), signOutTop: signOut ? Math.round(signOut.getBoundingClientRect().top) : null }
  })
  is(tall > 1600, 'the Catalogue screen really is long enough for this to matter', `${tall}px`)
  is(side && side.top >= -1 && side.top < 80, 'the sidebar is still on screen after scrolling 800px', JSON.stringify(side))
  is(side && side.signOutTop !== null && side.signOutTop < 800, 'and Sign out can still be reached', `top ${side?.signOutTop}`)
  await ctx.close()
}

// ------------------------------------------------- 3. the light theme reads
section('the light admin reads: no pale grey navigation on white')
{
  const { ctx, page } = await openAdmin({ width: 1280, theme: 'light' })
  const nav = await page.evaluate(() => {
    const items = [...document.querySelectorAll('.admin-sidebar button')].filter((b) => b.getClientRects().length && !/sign out/i.test(b.textContent || ''))
    return items.map((b, i) => ({ i, t: (b.textContent || '').trim().slice(0, 14) }))
  })
  is(nav.length >= 8, 'the sidebar lists the screens', `${nav.length} items`)
  let worst = { ratio: 99, t: '' }
  for (const item of nav) {
    const r = await ratioOf(page, `.admin-sidebar button:nth-of-type(${item.i + 1})`)
    if (r && r.ratio < worst.ratio) worst = { ...r, t: item.t }
  }
  is(worst.ratio >= 4.5, 'every navigation label reads at 4.5:1 or better', `worst ${worst.ratio}:1 on "${worst.t}" (${worst.fg} on ${worst.bg})`)
  await ctx.close()
}

// ------------------------------------------------- 4. the phone tab bar says where you are
section('the phone tab bar marks the screen that is open')
{
  const { ctx, page } = await openAdmin({ width: 390, theme: 'light' })
  const marked = await page.evaluate(() => {
    const items = [...document.querySelectorAll('.m-tabbar__item')]
    const cur = items.find((b) => b.getAttribute('aria-current'))
    if (!cur) return { none: true }
    const other = items.find((b) => b !== cur)
    const seen = (el) => ({ colour: getComputedStyle(el).color, weight: getComputedStyle(el).fontWeight, pill: getComputedStyle(el, '::before').backgroundColor })
    return { cur: seen(cur), other: seen(other), label: cur.textContent.trim() }
  })
  is(!marked.none, 'one tab is marked as the current screen')
  if (!marked.none) {
    is(marked.cur.colour !== marked.other.colour, `the open tab (${marked.label}) is drawn differently from the others`,
      `${marked.cur.colour} vs ${marked.other.colour}`)
  }
  await ctx.close()
}

// ------------------------------------------------- 5. figures are not broken in half
section('a money figure is never broken across lines')
for (const w of [390, 1024]) {
  const { ctx, page } = await openAdmin({ width: w, theme: 'light' })
  await openScreen(page, 'Inventory')
  const tiles = await page.evaluate(() => [...document.querySelectorAll('p')]
    .filter((p) => /font-extrabold/.test(p.className) && /\d/.test(p.textContent))
    .slice(0, 6)
    .map((p) => {
      const line = parseFloat(getComputedStyle(p).lineHeight) || 20
      return { v: p.textContent.trim().slice(0, 20), ws: getComputedStyle(p).whiteSpace, lines: Math.round(p.getBoundingClientRect().height / line) }
    }))
  is(tiles.length > 0, `[${w}] the Inventory tiles are on screen`, `${tiles.length}`)
  is(tiles.every((t) => t.ws === 'nowrap'), `[${w}] every tile figure is set not to wrap`, JSON.stringify(tiles.map((t) => t.ws)))
  is(tiles.every((t) => t.lines <= 1), `[${w}] and each one is on a single line`, JSON.stringify(tiles))
  const grouped = tiles.find((t) => /^\d{4,}$/.test(t.v))
  is(!grouped, `[${w}] a count of four digits or more is written with thousands marks`, grouped ? grouped.v : 'all grouped')
  await ctx.close()
}

// ------------------------------------------------- 6. words that mean one thing
section('"On sale" means a sale price, and nothing else')
{
  const { ctx, page } = await openAdmin({ width: 1280, theme: 'light' })
  await openScreen(page, 'Catalogue')
  const words = await page.evaluate(() => {
    const text = document.querySelector('.admin-content')?.textContent || ''
    return {
      onSale: /\bon sale\b/i.test(text),
      shown: /\bshown\b/i.test(text),
      heading: [...document.querySelectorAll('th')].map((t) => t.textContent.trim()),
    }
  })
  is(!words.onSale, 'the Catalogue no longer says "on sale" about a product being listed', words.heading.join(' | '))
  is(words.shown, 'it says "shown" instead')
  await ctx.close()
}

// ------------------------------------------------- 7. a search that finds nothing says so
section('a search that matches nothing does not read as an empty shop')
{
  const { ctx, page } = await openAdmin({ width: 1280, theme: 'light' })
  await openScreen(page, 'Orders')
  const box = page.locator('input[placeholder*="Track ID"]').first()
  is(await box.count() > 0, 'the search box is there')
  const ph = await box.getAttribute('placeholder')
  is(/name/i.test(ph || '') && /phone/i.test(ph || ''), 'and says it searches the name and phone too', ph || '')
  await box.fill('zzzznomatch')
  await page.waitForTimeout(1600)
  const empty = await page.evaluate(() => (document.querySelector('.admin-content')?.textContent || ''))
  is(/No orders match/i.test(empty), 'it says no orders MATCH, not that there are none')
  is(!/No orders here yet/i.test(empty), 'and does not claim the shop has no orders')
  const clear = page.locator('button', { hasText: /^Clear search$/ }).first()
  is(await clear.count() > 0, 'and offers to clear the search')
  if (await clear.count()) {
    await clear.click(); await page.waitForTimeout(1500)
    is((await box.inputValue()) === '', 'clearing it empties the box')
  }
  await ctx.close()
}

// ------------------------------------------------- 8. mutations
section('mutation checks: with each rule cut, its own check goes red')
async function mutant(name, { width = 1280, theme = 'light', screen, patch, probe }) {
  const { ctx, page } = await openAdmin({ width, theme })
  if (screen) await openScreen(page, screen)
  await page.evaluate(patch)
  await page.waitForTimeout(400)
  const red = await probe(page)
  is(red, `MUTANT ${name}: the check notices`, red ? '' : 'the suite would NOT notice this change')
  await ctx.close()
}

await mutant('the Orders table loses its frame', {
  width: 1024, screen: 'Orders',
  patch: () => {
    const s = document.createElement('style')
    s.textContent = '.admin-table-wrap{overflow-x:visible !important;contain:none !important}'
    document.head.appendChild(s)
  },
  probe: async (page) => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1),
})

await mutant('the sidebar goes back to scrolling away', {
  screen: 'Catalogue',
  patch: () => {
    const s = document.createElement('style')
    s.textContent = '@media (min-width:768px){.admin-sidebar{position:static !important}}'
    document.head.appendChild(s)
  },
  probe: async (page) => {
    await page.evaluate(() => window.scrollTo(0, 800))
    await page.waitForTimeout(250)
    return page.evaluate(() => Math.round(document.querySelector('.admin-sidebar').getBoundingClientRect().top) < -100)
  },
})

await mutant('the pale grey navigation comes back to the light theme', {
  patch: () => {
    const s = document.createElement('style')
    s.textContent = '.admin-shell .admin-sidebar button{color:#acb8c4 !important}'
    document.head.appendChild(s)
  },
  probe: async (page) => {
    const r = await ratioOf(page, '.admin-sidebar button:nth-of-type(2)')
    return !r || r.ratio < 4.5
  },
})

await mutant("the tab bar selects aria-current='true' again", {
  width: 390,
  patch: () => {
    const s = document.createElement('style')
    // Everything the [aria-current] rules give the open tab, taken back.
    // The open tab made to look exactly like the others: the same colour, weight and no pill behind it.
    const other = [...document.querySelectorAll('.m-tabbar__item')].find((b) => !b.getAttribute('aria-current'))
    const c = other ? getComputedStyle(other).color : 'rgb(100, 116, 139)'
    const w = other ? getComputedStyle(other).fontWeight : '600'
    s.textContent = `.m-tabbar__item[aria-current]{color:${c} !important;font-weight:${w} !important}.m-tabbar__item[aria-current]::before{background:transparent !important;box-shadow:none !important}`
    document.head.appendChild(s)
  },
  probe: async (page) => page.evaluate(() => {
    const items = [...document.querySelectorAll('.m-tabbar__item')]
    const cur = items.find((b) => b.getAttribute('aria-current'))
    const other = items.find((b) => b !== cur)
    if (!cur || !other) return true
    return getComputedStyle(cur).color === getComputedStyle(other).color
  }),
})

await mutant('a money figure is allowed to wrap again', {
  width: 390, screen: 'Inventory',
  patch: () => {
    document.querySelectorAll('p').forEach((p) => { if (/font-extrabold/.test(p.className)) p.style.whiteSpace = 'normal' })
  },
  probe: async (page) => page.evaluate(() => [...document.querySelectorAll('p')]
    .filter((p) => /font-extrabold/.test(p.className) && /\d/.test(p.textContent))
    .some((p) => getComputedStyle(p).whiteSpace !== 'nowrap')),
})

await browser.close()
console.log(`\n${pass} passed, ${fail} failed`)
process.exitCode = fail ? 1 : 0
