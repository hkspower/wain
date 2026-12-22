// READ-ONLY live check of the four category tiles: the served artwork equals the commit's files, and the rendered home page shows it
// (light tile, dark title, picture loaded) in both languages. GET only: any other request the page makes is aborted.
//   REF=<full commit sha> node live-tiles-probe.mjs      (needs playwright; run in the Playwright image on the server)
import { createHash } from 'node:crypto'
import { chromium } from 'playwright'

const REF = process.env.REF
const SITE = 'https://www.sporta.com.kw'
const RAW = 'https://raw.githubusercontent.com/hkspower/wain/' + REF + '/sporta-web/public'
let bad = 0
const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) bad++ }
const sha = (b) => createHash('sha256').update(Buffer.from(b)).digest('hex')

let same = 0
let count = 0
for (const size of ['desktop', 'mobile']) {
  for (const id of ['men', 'women', 'accessories', 'outlet']) {
    for (const name of [id, id + '-rtl']) {
      for (const ext of ['jpg', 'webp']) {
        const path = '/cats/' + size + '/art-' + name + '.' + ext
        const live = await fetch(SITE + path + '?v=white-1')
        const want = await fetch(RAW + path)
        count++
        if (live.ok && want.ok && sha(await live.arrayBuffer()) === sha(await want.arrayBuffer())) same++
        else console.log('differs ' + path + ' ' + live.status + ' ' + want.status)
      }
    }
  }
}
check(same === count && count === 32, 'served artwork equals the commit: ' + same + '/' + count)

const browser = await chromium.launch()
for (const [width, lang] of [[390, 'ar'], [390, 'en'], [768, 'en'], [1280, 'ar'], [1280, 'en']]) {
  const page = await browser.newPage({ viewport: { width, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const aborted = []
  await page.route('**/*', (route) => {
    const r = route.request()
    if (r.method() === 'GET') return route.continue()
    aborted.push(r.method() + ' ' + new URL(r.url()).pathname)
    return route.abort()
  })
  await page.goto(SITE + '/?lang=' + lang, { waitUntil: 'networkidle' })
  if (!(await page.waitForSelector('a.tile-outlet', { state: 'attached', timeout: 20000 }).catch(() => null))) {
    check(false, width + ' ' + lang + ' no tiles: ' + JSON.stringify(await page.evaluate(() => ({ url: location.pathname + location.search, lang: document.documentElement.lang, h: [...document.querySelectorAll('h1,h2')].map((e) => e.textContent.trim().slice(0, 40)), text: document.body.innerText.slice(0, 200) }))) + ' errors ' + errors.join(' | ').slice(0, 300) + ' aborted ' + aborted.join(' '))
    await page.close()
    continue
  }
  for (const tone of ['men', 'women', 'acc', 'outlet']) await page.evaluate((t) => document.querySelector('a.tile-' + t).scrollIntoView({ block: 'center' }), tone)
  await page.waitForTimeout(2500)
  const seen = await page.evaluate(() => ({
    wide: document.documentElement.scrollWidth - window.innerWidth,
    tiles: [...document.querySelectorAll('a.tile-men, a.tile-women, a.tile-acc, a.tile-outlet')].map((a) => {
      const img = a.querySelector('picture img')
      return {
        light: a.classList.contains('cat-tile--light'),
        ink: getComputedStyle(a.querySelector('h3')).color,
        file: img ? img.currentSrc.split('/cats/')[1] : '',
        loaded: !!img && img.complete && img.naturalWidth > 0,
      }
    }),
  }))
  const good = seen.tiles.length === 4 && seen.tiles.every((t) => t.light && t.loaded && t.ink === 'rgb(23, 26, 30)' && /art-.*v=white-1/.test(t.file))
  check(good, width + ' ' + lang + ' four light tiles with the new artwork: ' + seen.tiles.map((t) => t.file + (t.loaded ? '' : ' NOT LOADED')).join(' '))
  check(seen.wide <= 0, width + ' ' + lang + ' no sideways scroll (' + seen.wide + ')')
  check(errors.length === 0, width + ' ' + lang + ' no page error ' + errors.join(' | ').slice(0, 200))
  if (aborted.length) console.log('note ' + width + ' ' + lang + ' aborted ' + aborted.join(' '))
  await page.close()
}
await browser.close()
console.log(bad ? 'LIVE_TILES_FAIL ' + bad : 'LIVE_TILES_OK')
