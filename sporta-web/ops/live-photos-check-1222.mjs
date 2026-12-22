// READ-ONLY live check of a product-photos set: every served file equals the commit's, and the site draws them (product pages and the shop grid,
// Arabic and English, phone and laptop). GET only: any other request a page makes is aborted. Run in the Playwright image on the server:
//   REF=<full commit sha> SET=2026-12-22 node live-photos-check-1222.mjs
import { createHash } from 'node:crypto'
import { chromium } from 'playwright'

const { REF, SET } = process.env
const SITE = 'https://www.sporta.com.kw'
const RAW = 'https://raw.githubusercontent.com/hkspower/wain/' + REF + '/sporta-web/ops/product-photos/' + SET + '/'
let bad = 0
const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) bad++ }
const sha = (b) => createHash('sha256').update(Buffer.from(b)).digest('hex')

const { files } = await (await fetch(RAW + 'manifest.json')).json()
let same = 0
for (const f of files) {
  const r = await fetch(SITE + '/images/products/' + f.path)
  const type = r.headers.get('content-type')
  if (r.ok && sha(await r.arrayBuffer()) === f.now && type === (f.path.endsWith('.webp') ? 'image/webp' : 'image/jpeg')) same++
  else console.log('differs ' + f.path + ' ' + r.status + ' ' + type)
}
check(same === files.length, 'served files equal the commit, with the right type: ' + same + '/' + files.length)

const slugs = files.filter((f) => !f.path.includes('/')).map((f) => f.path.replace('.jpg', ''))
const browser = await chromium.launch()
async function open(path, width, scale) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: scale, serviceWorkers: 'block' })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', (route) => (route.request().method() === 'GET' ? route.continue() : route.abort()))
  await page.goto(SITE + path, { waitUntil: 'load' })
  return { page, errors, ctx }
}
await Promise.all(slugs.flatMap((slug) => [['', 390, 3], ['?lang=en', 1280, 2]].map(async ([lang, width, scale]) => {
  const { page, errors, ctx } = await open('/product/' + slug + lang, width, scale)
  const sel = 'main img[src*="/' + slug + '.jpg"]'
  await page.waitForSelector(sel, { timeout: 30000 }).catch(() => {})
  await page.waitForFunction((s) => [...document.querySelectorAll(s)].some((i) => i.complete && i.naturalWidth && i.getBoundingClientRect().width > 200), sel, { timeout: 30000 }).catch(() => {})
  const got = await page.evaluate((s) => {
    const i = [...document.querySelectorAll(s)].sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0]
    return { w: i ? i.naturalWidth : 0, h: i ? i.naturalHeight : 0, box: i ? Math.round(i.getBoundingClientRect().width) : 0, side: document.documentElement.scrollWidth - window.innerWidth, h1: (document.querySelector('h1') || {}).textContent }
  }, sel)
  const want = slug.startsWith('cagliari') ? 1200 : 1400
  check(got.w === want && got.box > 200 && got.side <= 0 && !errors.length, 'product ' + slug + ' ' + width + ' px: photo ' + got.w + 'x' + got.h + ' drawn ' + got.box + ' px wide, sideways ' + got.side + ', errors ' + errors.length + ', h1 "' + got.h1 + '"')
  await ctx.close()
})))
for (const [path, width, scale] of [['/shop', 390, 3], ['/shop?lang=en', 1280, 2]]) {
  const { page, errors, ctx } = await open(path, width, scale)
  // the grid adds twelve products at a time as the end of it comes into view
  await page.waitForSelector('article[data-slug]', { timeout: 30000 }).catch(() => {})
  for (let n = 0; n < 30; n++) {
    const missing = await page.evaluate((all) => { window.scrollTo(0, document.body.scrollHeight); return all.filter((x) => !document.querySelector('article[data-slug="' + x + '"]')).length }, slugs)
    if (!missing) break
    await page.waitForTimeout(300)
  }
  for (const slug of slugs) {
    const card = page.locator('article[data-slug="' + slug + '"]').first()
    await card.waitFor({ timeout: 3000 }).catch(() => {})
    await card.scrollIntoViewIfNeeded().catch(() => {})
    const got = await card.evaluate(async (el) => { const i = el.querySelector('img'); for (let n = 0; n < 60 && !(i && i.complete && i.naturalWidth); n++) await new Promise((r) => setTimeout(r, 100)); return i ? { src: i.currentSrc.split('/').pop(), w: i.naturalWidth } : null }).catch(() => null)
    check(!!got && got.w > 0 && got.src.startsWith(slug), 'shop card ' + slug + ' ' + width + ' px: ' + (got ? got.src : 'no card'))
  }
  check(!errors.length, 'shop ' + width + ' px: no page error')
  await ctx.close()
}
await browser.close()
console.log(bad ? 'PHOTOS_CHECK_FAILED ' + bad : 'PHOTOS_CHECK_OK')
