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
//
// BROUGHT UP TO THE BACK OFFICE OF 2026-12-23 (ADMIN UX 1223: top bar, grouped menu with counts, rebuilt Orders,
// Inventory and Catalogue list). The findings above are the same; where each one is READ changed, and every such
// place says so beside it: a screen is opened by its id, Sign out is looked for where it is drawn (the top bar), a
// tile's figure is `.ax-tile__value`, the menu's group headings are held to the same contrast, and "On sale" is
// allowed as the tab that counts sale prices and nowhere else. Run on the merged code before this update the suite
// stopped at its fifth check (the Orders menu item carries a count, so `^Orders$` matched nothing).
import { chromium } from 'playwright'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(execFile)
const BASE = process.env.RIG_BASE || 'http://127.0.0.1:8096'
let pass = 0, fail = 0
const is = (c, m, d = '') => { if (c) { pass++; console.log('ok  ', m, d ? `- ${d}` : '') } else { fail++; console.log('FAIL', m, d ? `-- ${d}` : '') } }
const section = (t) => console.log(`\n=== ${t} `)

// This suite signs in once per context: clear the rig's sign-in limiter first. And before EVERY sign-in, not once: the
// server allows one client twenty sign-ins in fifteen minutes (store.php, admin_login_ip), the suite makes more than
// that since it grew (2026-12-23), and a refused sign-in looks like a screen that will not open (the twenty-second
// sign-in of the first long run failed that way).
const resetLimiter = () => run('mariadb', ['sporta', '-N', '-B', '-e', 'delete from rate_limit; update admin_users set failed_attempts = 0, locked_until = null']).catch(() => {})
await resetLimiter()
// The rig's deep test shelf (scripts/sandbox.sh sets it; test:native leaves sizes at zero). The tile checks below need
// the long money figures it gives ("KWD 250,779.448"): a figure of nine characters fits any tile and proves nothing.
await run('mariadb', ['sporta', '-N', '-B', '-e', 'update product_variants set stock = 1000']).catch(() => {})

const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })

async function openAdmin({ width = 1280, height = 900, theme = 'light', lang = 'en' } = {}) {
  await resetLimiter()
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

// A SCREEN IS OPENED BY ITS ID, NOT BY ITS WORDS (ADMIN UX 1223, 2026-12-23). The menu used to be found by its label
// (`^Orders$`); a menu item now carries an icon and, when something is waiting, a count ("Orders 3"), and the Arabic
// label of the Catalogue is «الكتالوج» where this suite had «المنتجات», so that one screen was silently never opened.
// data-tab is the sidebar (and the phone's drawer, which is the same element); data-mtab is the phone's bottom bar.
// A screen that does not open is a FAIL here: it used to be skipped without a word.
const SCREEN_ID = { Overview: 'overview', Orders: 'orders', Catalogue: 'catalog', Inventory: 'stock', Brands: 'brands', Slides: 'slides', Promotions: 'promos', Discounts: 'discounts', Settings: 'settings' }
async function openScreen(page, name) {
  const id = SCREEN_ID[name]
  if (!id) throw new Error(`this suite does not know a screen called ${name}`)
  try {
    const side = page.locator(`.admin-sidebar [data-tab="${id}"]`)
    const bar = page.locator(`.m-tabbar [data-mtab="${id}"]`)
    if (await side.isVisible()) await side.click()
    else if (await bar.isVisible()) await bar.click()
    else {
      await page.locator('.m-tabbar [data-mtab="more"]').click({ timeout: 5000 }) // the phone's Menu opens the drawer
      await side.click({ timeout: 5000 })
    }
    // the address names the open screen (?tab=orders; Overview has none)
    await page.waitForFunction((want) => (new URLSearchParams(location.search).get('tab') ?? 'overview') === want, id, { timeout: 10000 })
    await page.waitForTimeout(1300)
    return true
  } catch (e) {
    is(false, `the ${name} screen opens`, String(e.message).split('\n')[0])
    return false
  }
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
// The page's width against the screen's, and the widest table against its own frame (so the log says whether the
// frame had anything to hold back: a table narrower than its frame proves nothing about the frame).
const sideways = (page) => page.evaluate(() => {
  const frames = [...document.querySelectorAll('.admin-table-wrap')].filter((f) => f.getClientRects().length)
  const widest = frames.map((f) => ({ table: f.querySelector('table')?.scrollWidth ?? 0, frame: f.clientWidth })).sort((a, b) => (b.table - b.frame) - (a.table - a.frame))[0]
  return { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, table: widest?.table ?? null, frame: widest?.frame ?? null }
})
for (const [w, lang] of [[1024, 'en'], [1024, 'ar'], [1280, 'en'], [768, 'en']]) {
  const { ctx, page } = await openAdmin({ width: w, height: 768, lang })
  for (const screen of ['Orders', 'Catalogue', 'Inventory']) {
    if (!(await openScreen(page, screen))) continue // openScreen has already said FAIL
    const m = await sideways(page)
    is(m.sw <= m.cw + 1, `[${w} ${lang}] ${screen} does not push the page sideways`, `${m.sw} vs ${m.cw}; widest table ${m.table} in a frame of ${m.frame}`)
  }
  await ctx.close()
}
// Where the way out is. Until ADMIN UX 1223 "Sign out" was the sidebar's last button; on a desktop it is in the top bar
// now (the sidebar keeps a copy for the phone's drawer, hidden from 768px). The old check read the sidebar's copy, and
// a hidden element reports top 0, so it would have passed with no Sign out on screen at all. It now asks for a Sign out
// that is drawn, inside the window, and is what a click at its centre lands on.
const signOutReach = (page) => page.evaluate(() => {
  const seen = [...document.querySelectorAll('.admin-shell button')].filter((b) => /^(sign out|تسجيل الخروج)$/i.test((b.textContent || '').trim()) && b.getClientRects().length)
  if (!seen.length) return { drawn: 0 }
  const b = seen[0]
  const r = b.getBoundingClientRect()
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
  return {
    drawn: seen.length, top: Math.round(r.top), bottom: Math.round(r.bottom), height: innerHeight,
    inWindow: r.top >= 0 && r.bottom <= innerHeight, own: !!hit && (hit === b || b.contains(hit)),
    where: b.closest('.ax-top') ? 'top bar' : b.closest('.admin-sidebar') ? 'sidebar' : 'elsewhere',
  }
})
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
    return { pos: getComputedStyle(a).position, top: Math.round(r.top), scrolled: Math.round(scrollY) }
  })
  const out = await signOutReach(page)
  is(tall > 1600, 'the Catalogue screen really is long enough for this to matter', `${tall}px`)
  is(side && side.scrolled >= 800 && side.top >= -1 && side.top < 80, 'the sidebar is still on screen after scrolling 800px', JSON.stringify(side))
  is(out.drawn >= 1 && out.inWindow && out.own, 'and Sign out can still be reached', JSON.stringify(out))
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
  let measured = 0
  for (const item of nav) {
    const r = await ratioOf(page, `.admin-sidebar nav button:nth-of-type(${item.i + 1})`)
    if (r) measured++
    if (r && r.ratio < worst.ratio) worst = { ...r, t: item.t }
  }
  // ADMIN UX 1223 grouped the menu under four small headings (Sales, Products, Marketing, Store). They are navigation
  // words on the same white, so they are held to the same floor as the items under them.
  const heads = await page.evaluate(() => [...document.querySelectorAll('.admin-sidebar nav > p')].filter((p) => p.getClientRects().length).map((p, i) => ({ i, t: (p.textContent || '').trim() })))
  for (const h of heads) {
    const r = await ratioOf(page, `.admin-sidebar nav > p:nth-of-type(${h.i + 1})`)
    if (r) measured++
    if (r && r.ratio < worst.ratio) worst = { ...r, t: h.t }
  }
  // The count on a menu item (orders waiting) is drawn only when something waits; when it is drawn it is a label too.
  const badge = await ratioOf(page, '.admin-sidebar nav .ax-badge')
  if (badge && badge.ratio < worst.ratio) worst = { ...badge, t: 'the count on a menu item' }
  is(measured === nav.length + heads.length && worst.ratio >= 4.5, 'every navigation label reads at 4.5:1 or better',
    `worst ${worst.ratio}:1 on "${worst.t}" (${worst.fg} on ${worst.bg}); ${nav.length} items and ${heads.length} group headings measured, ${badge ? `a count at ${badge.ratio}:1` : 'no count drawn'}`)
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
// ADMIN UX 1223: a tile's figure is `.ax-tile__value` (it was a Tailwind `font-extrabold` paragraph, which is what this
// read, so the rebuilt Inventory showed it no tiles at all). Same three rules, and one more that `nowrap` makes
// necessary: a figure that may not wrap must not run out of its tile either.
const TILE_FIGURES = () => [...document.querySelectorAll('.ax-tile__value')]
  .filter((p) => p.getClientRects().length && /\d/.test(p.textContent))
  .map((p) => {
    const line = parseFloat(getComputedStyle(p).lineHeight) || 20
    const tile = p.closest('.ax-tile').getBoundingClientRect()
    const range = document.createRange(); range.selectNodeContents(p)
    const ink = range.getBoundingClientRect()
    return {
      v: p.textContent.trim().slice(0, 20), ws: getComputedStyle(p).whiteSpace, lines: Math.round(p.getBoundingClientRect().height / line),
      inside: ink.left >= tile.left - 0.5 && ink.right <= tile.right + 0.5,
      px: Math.round(parseFloat(getComputedStyle(p).fontSize) * 10) / 10, ink: Math.round(ink.width), tile: Math.round(tile.width),
      over: Math.round(Math.max(tile.left - ink.left, ink.right - tile.right, 0)),
    }
  })
const sizes = (tiles) => tiles.map((t) => `${t.v}: ${t.ink}px of ink at ${t.px}px in a ${t.tile}px tile${t.inside ? '' : `, OUT by ${t.over}px`}`).join('; ')
// 390 and 1024 are the two widths the finding was measured at. 320 and 1280 were added with the "runs out of its tile"
// rule: 1024 and 1280 are where the tiles go four across (the narrowest tile a desktop draws) and 320 is the narrowest
// phone. The rig's figures are long on purpose (a thousand pieces of every size: "KWD 250,779.448", fifteen characters).
for (const w of [320, 390, 1024, 1280]) {
  const { ctx, page } = await openAdmin({ width: w, theme: 'light' })
  await openScreen(page, 'Inventory')
  await page.locator('.ax-tile__value').first().waitFor({ timeout: 15000 }).catch(() => {})
  const tiles = await page.evaluate(TILE_FIGURES)
  is(tiles.length >= 3, `[${w}] the Inventory tiles are on screen`, `${tiles.length}`)
  is(tiles.length > 0 && tiles.every((t) => t.ws === 'nowrap'), `[${w}] every tile figure is set not to wrap`, JSON.stringify(tiles.map((t) => t.ws)))
  is(tiles.length > 0 && tiles.every((t) => t.lines <= 1), `[${w}] and each one is on a single line`, sizes(tiles))
  is(tiles.length > 0 && tiles.some((t) => t.v.length >= 13) && tiles.every((t) => t.inside), `[${w}] and none runs out of its tile`, sizes(tiles))
  const grouped = tiles.find((t) => /^\d{4,}$/.test(t.v))
  is(tiles.length > 0 && !grouped, `[${w}] a count of four digits or more is written with thousands marks`, grouped ? grouped.v : 'all grouped')
  // The Overview's tiles are the same component (revenue is its money figure).
  if (await openScreen(page, 'Overview')) {
    await page.locator('.ax-tile__value').first().waitFor({ timeout: 15000 }).catch(() => {})
    const over = await page.evaluate(TILE_FIGURES)
    is(over.length > 0 && over.every((t) => t.ws === 'nowrap' && t.lines <= 1 && t.inside), `[${w}] the Overview's figures are on one line and inside their tiles too`, sizes(over))
  }
  await ctx.close()
}

// ------------------------------------------------- 6. words that mean one thing
section('"On sale" means a sale price, and nothing else')
// ADMIN UX 1223 gave the Catalogue's product list four tabs: All, Shown, Hidden and "On sale". So the words "On sale"
// are on this screen again, on purpose, and the old check (no "on sale" anywhere in the Catalogue's text) could not
// pass. The RULE it stood for is unchanged and is asked directly now: the column over the on/off switch and the switch
// itself say Shown / Hidden and never "on sale"; and the one "On sale" on the screen counts products that have a SALE
// PRICE (MySQL's own count), not products that are listed.
const CATALOGUE_WORDS = () => {
  const seen = (el) => el.getClientRects().length > 0
  const list = [...document.querySelectorAll('.admin-content table')].find((t) => seen(t) && t.querySelector('tr[data-slug]'))
  const heading = list ? [...list.querySelectorAll('thead th')].map((t) => t.textContent.trim()) : []
  const switches = list ? [...list.querySelectorAll('tbody label')].filter((l) => l.querySelector('input[type="checkbox"]')).map((l) => l.textContent.trim()) : []
  const saleTab = [...document.querySelectorAll('.ax-tab[data-tab-id="sale"]')].find(seen)
  // every run of text on the screen that says "on sale", wherever it sits, except the words of that one tab
  const elsewhere = []
  const walk = document.createTreeWalker(document.querySelector('.admin-content') ?? document.body, NodeFilter.SHOW_TEXT)
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement
    if (!el || !seen(el) || !/\bon sale\b/i.test(n.nodeValue || '') || el.closest('.ax-tab[data-tab-id="sale"]')) continue
    elsewhere.push(n.nodeValue.trim().slice(0, 40))
  }
  return {
    heading, switches: [...new Set(switches)], rows: switches.length,
    saleTab: saleTab ? { label: saleTab.childNodes[0]?.textContent?.trim() ?? '', n: Number(saleTab.querySelector('.ax-tab__n')?.textContent ?? NaN) } : null,
    shownTab: Number([...document.querySelectorAll('.ax-tab[data-tab-id="shown"]')].find(seen)?.querySelector('.ax-tab__n')?.textContent ?? NaN),
    elsewhere,
  }
}
const catalogueSays = (w) => ({
  listed: w.rows > 0 && w.heading.includes('Shown on the shop') && !w.heading.some((h) => /on sale/i.test(h))
    && w.switches.length > 0 && w.switches.every((s) => s === 'Shown' || s === 'Hidden') && w.elsewhere.length === 0,
  shown: w.heading.includes('Shown on the shop') && w.switches.some((s) => s === 'Shown' || s === 'Hidden'),
})
const sql = async (q) => (await run('mariadb', ['sporta', '-N', '-B', '-e', q])).stdout.trim()
// What the one "On sale" on the screen counts, against MySQL's own count of products with a sale price. At least one
// product must HAVE a sale price: "none in MySQL, and the tab says 0" is passed by a tab that counts nothing.
const saleTabReads = async (page) => {
  const words = await page.evaluate(CATALOGUE_WORDS)
  const [withSalePrice, listed] = (await sql('select (select count(*) from products where sale_price is not null and sale_price > 0), (select count(*) from products where active = 1)')).split('\t').map(Number)
  return {
    words, withSalePrice, listed,
    agrees: words.saleTab !== null && words.saleTab.label === 'On sale' && withSalePrice >= 1 && words.saleTab.n === withSalePrice
      && words.shownTab === listed && withSalePrice !== listed,
    said: `tab ${JSON.stringify(words.saleTab)}, MySQL: ${withSalePrice} with a sale price, ${listed} listed (the Shown tab says ${words.shownTab})`,
  }
}
// The rig's seed has no product on sale (the first run of this check compared 0 with 0). Three listed products are
// given a sale price for this section and lose it again in the `finally`, whatever happens in between.
const onSaleForNow = (await sql('select id from products where active = 1 and sale_price is null order by id limit 3')).split('\n').filter(Boolean).map(Number)
try {
  if (onSaleForNow.length) await sql(`update products set sale_price = round(price * 0.8, 3) where id in (${onSaleForNow.join(',')})`)
  {
    const { ctx, page } = await openAdmin({ width: 1280, theme: 'light' })
    await openScreen(page, 'Catalogue')
    await page.locator('.admin-content tr[data-slug]').first().waitFor({ timeout: 15000 }).catch(() => {})
    const words = await page.evaluate(CATALOGUE_WORDS)
    const says = catalogueSays(words)
    is(says.listed, 'the Catalogue no longer says "on sale" about a product being listed',
      `${words.heading.join(' | ')}; switches say ${words.switches.join(' / ')} on ${words.rows} rows; "on sale" elsewhere: ${words.elsewhere.join(' | ') || 'nowhere'}`)
    is(says.shown, 'it says "shown" instead')
    const tab = await saleTabReads(page)
    is(tab.agrees, 'and its one "On sale" counts the products with a sale price, not the listed ones', tab.said)
    await ctx.close()
  }
  // MUTANT: the screen is answered by a stand-in that says no product has a sale price, while MySQL still has three.
  // The tab then reads 0, and the check above has to say so (it compares the screen with the database, not with itself).
  {
    const { ctx, page } = await openAdmin({ width: 1280, theme: 'light' })
    await page.route('**/admin.php?r=products_all*', async (route) => {
      const res = await route.fetch()
      const rows = await res.json() // the route answers with the list itself (the first form of this mutant looked for
      for (const row of Array.isArray(rows) ? rows : []) row.sale_price = null // a `data` key, changed nothing, and FAILED)
      await route.fulfill({ response: res, json: rows })
    })
    await openScreen(page, 'Catalogue')
    await page.locator('.admin-content tr[data-slug]').first().waitFor({ timeout: 15000 }).catch(() => {})
    const tab = await saleTabReads(page)
    const red = !tab.agrees && tab.words.saleTab?.n === 0 && tab.withSalePrice >= 1
    is(red, 'MUTANT the screen is told that no product has a sale price: the check notices', red ? tab.said : `the suite would NOT notice this change (${tab.said})`)
    await ctx.close()
  }
} finally {
  if (onSaleForNow.length) await sql(`update products set sale_price = null where id in (${onSaleForNow.join(',')})`)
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

// The way out moved to the top bar (ADMIN UX 1223), so the rule that keeps it in reach is the bar's own `sticky`.
await mutant('the top bar goes back to scrolling away with the page', {
  screen: 'Catalogue',
  patch: () => {
    const s = document.createElement('style')
    s.textContent = '.admin-shell .ax-top{position:static !important}'
    document.head.appendChild(s)
  },
  probe: async (page) => {
    await page.evaluate(() => window.scrollTo(0, 800))
    await page.waitForTimeout(250)
    const out = await signOutReach(page)
    return !(out.drawn >= 1 && out.inWindow && out.own)
  },
})

await mutant('the pale grey navigation comes back to the light theme', {
  patch: () => {
    const s = document.createElement('style')
    s.textContent = '.admin-shell .admin-sidebar button{color:#acb8c4 !important}'
    document.head.appendChild(s)
  },
  probe: async (page) => {
    const r = await ratioOf(page, '.admin-sidebar nav button:nth-of-type(2)')
    return !!r && r.ratio < 4.5
  },
})

await mutant('a group heading of the menu goes pale', {
  patch: () => {
    const s = document.createElement('style')
    s.textContent = '.admin-shell .admin-sidebar nav > p{color:#acb8c4 !important}'
    document.head.appendChild(s)
  },
  probe: async (page) => {
    const r = await ratioOf(page, '.admin-sidebar nav > p:nth-of-type(1)')
    return !!r && r.ratio < 4.5
  },
})

await mutant('the column over the on/off switch is headed "On sale" again', {
  screen: 'Catalogue',
  patch: () => {
    for (const th of document.querySelectorAll('.admin-content thead th')) if (th.textContent.trim() === 'Shown on the shop') th.textContent = 'On sale'
  },
  probe: async (page) => !catalogueSays(await page.evaluate(CATALOGUE_WORDS)).listed,
})

await mutant('a listed product is called "On sale" beside its switch', {
  screen: 'Catalogue',
  patch: () => {
    const label = [...document.querySelectorAll('.admin-content tbody label')].find((l) => l.getClientRects().length && l.querySelector('input[type="checkbox"]'))
    if (label) label.lastChild.textContent = 'On sale'
  },
  probe: async (page) => !catalogueSays(await page.evaluate(CATALOGUE_WORDS)).listed,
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
    const s = document.createElement('style')
    s.textContent = '.admin-shell .ax-tile__value{white-space:normal !important}'
    document.head.appendChild(s)
  },
  probe: async (page) => {
    const tiles = await page.evaluate(TILE_FIGURES)
    return tiles.length > 0 && tiles.some((t) => t.ws !== 'nowrap')
  },
})

// The rule this suite found missing on 2026-12-23 (src/styles/admin.css: a figure is sized to its own tile, 11cqi). The
// mutant is the rule it replaced, word for word: sized to the window, 1.5rem from 1280px. At 1024px (four tiles across,
// each 174px) and on a 320px phone that ran "KWD 250,792.000" 22px and 10px out of its tile.
for (const w of [1024, 320]) {
  await mutant(`[${w}] a tile's figure is sized to the window again, not to its tile`, {
    width: w, screen: 'Inventory',
    patch: () => {
      const s = document.createElement('style')
      s.textContent = '.admin-shell .ax-tile__value{font-size:clamp(0.95rem, 4.2vw, 1.25rem) !important}@media (min-width:1280px){.admin-shell .ax-tile__value{font-size:1.5rem !important}}'
      document.head.appendChild(s)
    },
    probe: async (page) => {
      const tiles = await page.evaluate(TILE_FIGURES)
      return tiles.length > 0 && tiles.some((t) => !t.inside)
    },
  })
}

await browser.close()
console.log(`\n${pass} passed, ${fail} failed`)
process.exitCode = fail ? 1 : 0
