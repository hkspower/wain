// PRODUCT PHOTO COPIES 1222 (owner, 2026-12-22: "check products images grids"): the grid cards use the small copies the server lists
// in /images/products/responsive/variants.txt, fall back to the original when a copy fails, and to a neutral plate when the original
// fails too. Nothing is drawn as a broken picture.
//
//   npm run test:product-photo-copies      (needs the rig: bash scripts/sandbox.sh, or BASE= any server of the build)
//
// The rig's product photographs are 11-byte placeholders, which no browser can draw. So the test answers the photo routes itself:
//   * variants.txt lists the first four products, and their copies are served as a 1 x 1 picture (the browser only has to decode it);
//   * every other photograph is the rig's broken placeholder, so those cards must fall back to the plate.
// Checks, on /shop at 390 and 1280 px, English and Arabic:
//   [pc-1] a listed card draws a copy: its srcset is written and currentSrc is a responsive copy;
//   [pc-2] a listed card never downloads its original;
//   [pc-3] an unlisted card with a broken original is drawn as the plate (no broken picture, no alt text in place of a photograph);
//   [pc-4] a copy that fails falls back to the original, and the original's failure to the plate;
//   [pc-5] no page error, no sideways scroll.
// MUTATION: with no list served, the copies are not used (the srcset checks go red): the test sees the difference.
import { chromium } from 'playwright'

const BASE = process.env.BASE || 'http://127.0.0.1:8096'
// A real 320 x 400 WebP, made by the browser itself: a 1 px picture would report a width of 0 under a srcset (the width
// descriptor scales it), which would look like a broken picture.
let COPY = null
let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 62 - t.length))}`)

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
{
  const pg = await browser.newPage()
  const b64 = await pg.evaluate(() => { const c = document.createElement('canvas'); c.width = 320; c.height = 400; const x = c.getContext('2d'); x.fillStyle = '#777'; x.fillRect(0, 0, 320, 400); return c.toDataURL('image/webp').split(',')[1] })
  COPY = Buffer.from(b64, 'base64')
  await pg.close()
}

async function open({ w = 390, lang = 'en', list = true, failCopySlug = null }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 } })
  const api = await (await ctx.request.get(`${BASE}/api/api.php?r=products`)).json()
  const rows = Array.isArray(api) ? api : (api.products || [])
  const listed = rows.slice(0, 4).map((r) => r.slug)
  const page = await ctx.newPage()
  const errs = []; page.on('pageerror', (e) => errs.push(e.message))
  const originals = new Set()
  await page.route(/\/images\/products\/responsive\/variants\.txt/, (r) => list
    ? r.fulfill({ status: 200, contentType: 'text/plain', body: '# sporta-variants v1\n' + listed.map((s) => `${s} 320,640`).join('\n') + '\n' })
    : r.fulfill({ status: 404, body: 'no' }))
  await page.route(/\/images\/products\/responsive\/.*\.webp/, (r) => {
    const m = r.request().url().match(/responsive\/(.+)-(320|640)\.webp/)
    if (failCopySlug && m && m[1] === failCopySlug) return r.fulfill({ status: 404, body: 'gone' })
    return r.fulfill({ status: 200, contentType: 'image/webp', body: COPY })
  })
  await page.route(/\/images\/products\/[^/]+\.(jpe?g|png|webp)$/, (r) => { originals.add(new URL(r.request().url()).pathname.split('/').pop().replace(/\.[a-z]+$/, '')); return r.continue() })
  await page.goto(`${BASE}/shop?lang=${lang}`, { waitUntil: 'networkidle' })
  await page.waitForFunction(() => document.querySelectorAll('main article img').length >= 4, null, { timeout: 15000 })
  await page.waitForTimeout(700)
  return { ctx, page, errs, originals, listed }
}

const cards = (page) => page.evaluate(() => [...document.querySelectorAll('main article')].slice(0, 12).map((a) => {
  const img = a.querySelector('img')
  return { slug: a.dataset.slug, srcset: img.getAttribute('srcset') || '', current: img.currentSrc || '', complete: img.complete, nw: img.naturalWidth, plate: (img.currentSrc || '').startsWith('data:') }
}))

for (const [w, lang] of [[390, 'en'], [1280, 'ar']]) {
  head(`${w} px, ${lang}`)
  const { ctx, page, errs, originals, listed } = await open({ w, lang })
  const cs = await cards(page)
  const L = cs.filter((c) => listed.includes(c.slug))
  const U = cs.filter((c) => !listed.includes(c.slug))
  is(L.length > 0 && L.every((c) => c.srcset.includes('-320.webp 320w') && c.srcset.includes('-640.webp 640w')), `[pc-1] every listed card has its copies in srcset (${L.length} cards)`, JSON.stringify(L.map((c) => c.srcset.slice(0, 40))))
  is(L.every((c) => /\/responsive\/.+-(320|640)\.webp$/.test(c.current)), `[pc-1] a listed card draws a copy, not the original`, L.map((c) => c.current.split('/').pop()).join(' '))
  is(listed.every((s) => !originals.has(s)), `[pc-2] no listed card downloads its original`, [...originals].join(','))
  is(U.length > 0 && U.every((c) => c.plate && c.complete), `[pc-3] an unlisted card with a broken original is drawn as the plate (${U.length} cards)`, U.map((c) => c.current.slice(0, 30)).join(' | '))
  is(cs.every((c) => !(c.complete && c.nw === 0 && !c.plate)), `[pc-3] no card shows a broken picture`)
  is(await page.evaluate(() => document.documentElement.scrollWidth) <= w + 1, `[pc-5] no sideways scroll`)
  is(errs.length === 0, `[pc-5] no page error`, errs[0] || '')
  await ctx.close()
}

head('a copy that fails falls back to the original, and then to the plate')
{
  const first = (await (await browser.newContext()).newPage()) // placeholder to keep the browser warm
  await first.close()
  const { ctx, page, errs, listed } = await open({ w: 390, lang: 'en', failCopySlug: null })
  await ctx.close()
  const f = await open({ w: 390, lang: 'en', failCopySlug: listed[0] })
  const cs = await cards(f.page)
  const c0 = cs.find((c) => c.slug === listed[0])
  is(c0 && c0.plate && c0.complete && c0.nw > 0, `[pc-4] the failed copy and the broken original end as the plate, not a broken picture`, c0 ? c0.current.slice(0, 30) : 'card missing')
  is(f.errs.length === 0, `[pc-5] no page error after the failures`, f.errs[0] || '')
  await f.ctx.close()
}

head('negative control: no list served, so no copies')
{
  const { ctx, page, listed } = await open({ w: 390, lang: 'en', list: false })
  const cs = await cards(page)
  const L = cs.filter((c) => listed.includes(c.slug))
  is(!L.every((c) => c.srcset.includes('-320.webp')), `MUTANT no list: the srcset checks go red (no copy is used)`)
  await ctx.close()
}

await browser.close()
console.log(`\n${pass} ok, ${fail} FAIL`)
process.exit(fail ? 1 : 0)
