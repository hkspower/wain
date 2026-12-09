// Proof for LOGO TRIM 1220 (public/sporta-features.js): a brand logo with a wide margin is trimmed on a PRODUCT page, and only there.
//
// Runs the REAL block from the file (between its begin and end markers) in a page served by Playwright routes, so no shop server,
// no database and no sign-in are needed. The pictures are made in the browser (canvas), so their margins are exact:
//   - "padded": a white 320 x 240 picture with a 200 x 60 dark wordmark in its middle (the NBA case);
//   - "transp": a 400 x 300 picture with a transparent margin and a 160 x 80 block in it;
//   - "tight":  a picture whose ink fills the canvas (nothing to trim, so its src must stay as it is);
//   - "missing": the logo route answers 404 (its src must stay, and no error may reach the page).
// Checks: the trimmed size, the untouched tight and missing logos, one fetch per logo (cache), a logo added later on the same
// page, and that a non-product page is not touched. Then mutants: each rule cut in turn must make its check fail.
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PUB } from './lib/add-to-cart-ux-live.mjs'

const SRC = readFileSync(join(PUB, 'sporta-features.js'), 'utf8')
const B0 = SRC.indexOf('/* ===== LOGO TRIM 1220 - begin'), B1 = SRC.indexOf('/* ===== LOGO TRIM 1220 - end')
if (B0 < 0 || B1 < 0) { console.log('FAIL the LOGO TRIM 1220 block is in public/sporta-features.js'); process.exit(1) }
const BLOCK = SRC.slice(B0, B1)

let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 62 - t.length))}`)

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const PRODUCT_HTML = '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>tee</title></head><body>' +
  '<img id="a" alt="" src="/api/api.php?r=brand_logo&slug=padded&v=1">' +
  '<img id="b" alt="" src="/api/api.php?r=brand_logo&slug=transp&v=1">' +
  '<img id="c" alt="" src="/api/api.php?r=brand_logo&slug=tight&v=1">' +
  '<img id="d" alt="" src="/api/api.php?r=brand_logo&slug=missing&v=1">' +
  '</body></html>'

// Runs the block on one page. `from` = the path the page is on; `mutated` = the block text to run instead (mutants only).
async function scenario({ path = '/product/tee', code = BLOCK, extra = false }, check) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  const errs = []
  page.on('pageerror', (e) => errs.push(e.message.slice(0, 160)))
  const hits = {}, pics = { value: null }
  await page.route('https://shop.test/**', (route) => {
    const u = new URL(route.request().url())
    if (u.pathname === '/api/api.php') {
      const slug = u.searchParams.get('slug') || ''
      hits[slug] = (hits[slug] || 0) + 1
      if (slug === 'missing' || !pics.value || !pics.value[slug]) return route.fulfill({ status: 404, contentType: 'text/plain', body: 'missing' })
      return route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from(pics.value[slug], 'base64') })
    }
    if (u.pathname === '/blank') return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>blank</title>' })
    return route.fulfill({ status: 200, contentType: 'text/html', body: PRODUCT_HTML })
  })
  await page.goto('https://shop.test/blank')
  pics.value = await page.evaluate(() => {
    const mk = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); return c.toDataURL('image/png').split(',')[1] }
    return {
      padded: mk(320, 240, (g) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, 320, 240); g.fillStyle = '#1d428a'; g.fillRect(60, 90, 200, 60) }),
      transp: mk(400, 300, (g) => { g.fillStyle = 'rgba(255,0,0,1)'; g.fillRect(120, 110, 160, 80) }),
      tight: mk(200, 100, (g) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, 200, 100); g.fillStyle = '#111111'; g.fillRect(4, 4, 192, 92) }),
    }
  })
  await page.goto('https://shop.test' + path)
  await page.evaluate(code)
  await sleep(900)
  if (extra) {
    extra.before = { ...hits }
    await page.evaluate(() => { const i = document.createElement('img'); i.id = 'e'; i.alt = ''; i.src = '/api/api.php?r=brand_logo&slug=padded&v=1'; document.body.appendChild(i) })
    await sleep(900)
    extra.after = { ...hits }
  }
  const info = await page.evaluate(() => ['a', 'b', 'c', 'd', 'e'].map((id) => {
    const i = document.getElementById(id)
    return i ? { id, src: i.getAttribute('src') || '', w: i.naturalWidth, h: i.naturalHeight, done: i.getAttribute('data-sporta-logo-trim') } : null
  }).filter(Boolean))
  const out = await check({ info, hits, errs, page, extra })
  await ctx.close()
  return out
}
const byId = (info, id) => info.find((x) => x.id === id) || { src: '', w: 0, h: 0 }

// ===================================================================================================== 1. the trim on a product page
head('The brand logo is trimmed on a product page, and only there')
await scenario({}, ({ info, hits, errs }) => {
  const a = byId(info, 'a'), b = byId(info, 'b'), c = byId(info, 'c'), d = byId(info, 'd')
  is(a.src.startsWith('data:image/png') && a.w >= 200 && a.w <= 230 && a.h >= 60 && a.h <= 90, 'a white margin around the wordmark is trimmed: the picture is now the wordmark and a 2% margin', JSON.stringify({ w: a.w, h: a.h, src: a.src.slice(0, 22) }))
  is(b.src.startsWith('data:image/png') && b.w >= 160 && b.w <= 180 && b.h >= 80 && b.h <= 100, 'a transparent margin is trimmed too', JSON.stringify({ w: b.w, h: b.h }))
  is(!c.src.startsWith('data:') && c.src.indexOf('slug=tight') >= 0, 'a logo whose ink fills the picture keeps its own src (nothing to trim, no re-encode)', c.src.slice(0, 80))
  is(!d.src.startsWith('data:') && d.src.indexOf('slug=missing') >= 0, 'a logo that cannot be loaded keeps its own src, and no error reaches the page', d.src.slice(0, 80))
  is(hits.padded === 1 && hits.transp === 1, 'each logo is fetched once', JSON.stringify(hits))
  is(errs.length === 0, 'no page errors', errs.join(' | '))
})

// ===================================================================================================== 2. a logo added later on the same page
head('A logo that React draws later on the same page is trimmed too, from the cache')
await scenario({ extra: {} }, ({ info, hits, extra }) => {
  const e = byId(info, 'e')
  is(e.src.startsWith('data:') && e.w < 240, 'a logo added after the first pass is trimmed', JSON.stringify({ w: e.w, src: e.src.slice(0, 22) }))
  is(extra.after.padded === extra.before.padded, 'the same logo added later is not fetched again (the cache answers)', JSON.stringify({ before: extra.before, after: extra.after }))
})

// ===================================================================================================== 3. other pages are not touched
head('Other pages keep their logos (home brand tiles, the shop, the admin)')
await scenario({ path: '/shop' }, ({ info, hits }) => {
  const a = byId(info, 'a')
  // (the page's own <img> still fetches the logo, so the request count proves nothing here: only the src is checked)
  is(!a.src.startsWith('data:'), 'on /shop the block changes the logo: it keeps its own picture', JSON.stringify({ src: a.src.slice(0, 60) }))
})

// ===================================================================================================== 4. mutations
head('MUTATIONS: each rule cut, its check goes red')
const mutate = (from, to) => {
  const n = BLOCK.split(from).length - 1
  if (n !== 1) return null
  return BLOCK.replace(from, to)
}
const MUTANTS = [
  ['the trim is never applied', "        if (!url || img.getAttribute('src') !== src) return", '        return',
    async (code) => scenario({ code }, ({ info }) => !byId(info, 'a').src.startsWith('data:'))],
  ['the product-page rule is dropped', "      if (location.pathname.indexOf('/product/') !== 0) return", '',
    async (code) => scenario({ code, path: '/shop' }, ({ info }) => byId(info, 'a').src.startsWith('data:'))],
  ['a logo that fills its picture is re-encoded', 'if (sw >= w * 0.92 && sh >= h * 0.92) return resolve(null)', '',
    async (code) => scenario({ code }, ({ info }) => byId(info, 'c').src.startsWith('data:'))],
]
for (const [name, from, to, run] of MUTANTS) {
  const code = mutate(from, to)
  if (!code) { is(false, `MUTANT ${name}: its text is in the block exactly once`, from.slice(0, 60)); continue }
  let caught = false
  try { caught = await run(code) } catch (e) { caught = false; console.log('  (mutant run error: ' + e.message.slice(0, 120) + ')') }
  is(caught, `MUTANT ${name}: the check goes red`)
}

await browser.close()
console.log(`\n${pass} ok, ${fail} failed`)
process.exit(fail ? 1 : 0)
