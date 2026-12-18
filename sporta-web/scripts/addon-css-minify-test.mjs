// ADD-ON CSS MINIFY (2026-12-18, owner: "1 and 2"): the minified copies the build writes over the add-on stylesheets draw exactly
// what the readable sources draw.
//
//   npm run test:addon-css-minify        (needs the rig: bash scripts/sandbox.sh, or BASE= any server of the build)
//
// The build (scripts/minify-addon-css.mjs, Lightning CSS) cuts the 15 top-level add-on sheets from 585 kB to 285 kB and removes every
// comment. This test proves that cut changes nothing on screen. For each page and each screen width the computed style of every
// element is read twice: once with the add-on sheets served from public/ (the sources, comments and all) and once with the copies the
// build serves from dist/. Transitions and animations are left out of the reading (they are timing, not style). The two lists must be
// identical, element for element. Pages: home, shop (both languages), a product, the bag, about, contact, returns and the admin sign-in.
// Screens: 390 and 1280 px.
//
// MUTATION: the same comparison with one extra rule added to the minified copy of sporta-shadows.css must show a difference. A
// comparison that could never fail would prove nothing.
import { chromium } from 'playwright'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = process.env.BASE || 'http://127.0.0.1:8096'
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const PUB = join(ROOT, 'public')
const DIST = join(ROOT, 'dist')
let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }

// The top-level add-on sheets: the sources in public/ and the copies the build wrote into dist/.
const SHEETS = readdirSync(PUB).filter((f) => f.endsWith('.css')).sort()
const CSS_URL = /\/(sporta-[a-z0-9-]+|backends-offline)\.css(\?|$)/

// The served sheets are the minified ones: no comment survives and each one is smaller than its source.
let smaller = 0
for (const f of SHEETS) {
  const served = await (await fetch(BASE + '/' + f + '?v=1')).text()
  const src = readFileSync(join(PUB, f), 'utf8')
  if (!served.includes('/*') && served.length < src.length) smaller++
  else console.log('     ' + f + ': served ' + served.length + ' bytes, source ' + src.length + ' bytes, comment left: ' + served.includes('/*'))
}
is(smaller === SHEETS.length, `the rig serves the minified copy of all ${SHEETS.length} add-on sheets (no comment, smaller than the source)`, `${smaller} of ${SHEETS.length}`)
const built = readFileSync(join(DIST, 'sporta-shadows.css'))
is(built.length === statSync(join(DIST, 'sporta-shadows.css')).size && !built.toString('utf8').includes('/*') && built.length < readFileSync(join(PUB, 'sporta-shadows.css')).length, 'dist/sporta-shadows.css is the minified copy the build wrote (smaller, no comment)')

// A product slug for the product page (the rig's catalogue).
const cat = await (await fetch(BASE + '/api/api.php?r=products')).json()
const list = Array.isArray(cat) ? cat : (cat.products || [])
const SLUG = list.find((p) => p && p.slug)?.slug || 'sample'

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium' })

// Every element's computed style, one hash per element (FNV-1a over the property list, transitions and animations left out).
const FINGERPRINT = () => {
  // Freeze every running animation at its start, so both loads are read in the same state (a decorative rotation is timing).
  for (const a of document.getAnimations()) { a.pause(); a.currentTime = 0 }
  const out = []
  for (const el of [document.documentElement, document.body, ...document.querySelectorAll('body *')]) {
    const cs = getComputedStyle(el)
    let s = ''
    for (let i = 0; i < cs.length; i++) {
      const p = cs[i]
      // transitions and animations are timing; a custom property is read through the properties that use it (the minifier writes
      // #ffffff as #fff inside one, which is the same colour, and every property that uses it is compared)
      if (/^(transition|animation)/.test(p) || p.startsWith('--')) continue
      s += p + ':' + cs.getPropertyValue(p) + ';'
    }
    let h = 0x811c9dc5
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0 }
    const cls = typeof el.className === 'string' ? el.className.slice(0, 40) : ''
    out.push(el.tagName.toLowerCase() + '.' + cls + ':' + h.toString(16))
  }
  return out
}

// One page load. `serve` decides where the add-on sheets come from: 'source' (public/) or 'build' (dist/, the rig's own copy),
// or 'mutant' (dist/ plus one injected rule).
async function load(path, width, serve) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 640 ? 844 : 800 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)))
  await page.route(/typekit|fonts\.googleapis|gstatic|connect\.facebook|analytics\.tiktok/, (r) => r.abort())
  if (serve !== 'build') {
    await page.route(CSS_URL, (route) => {
      const name = new URL(route.request().url()).pathname.slice(1)
      if (serve === 'source' && SHEETS.includes(name)) return route.fulfill({ status: 200, contentType: 'text/css', body: readFileSync(join(PUB, name)) })
      if (serve === 'mutant' && name === 'sporta-shadows.css') {
        const extra = '\nbody{background-color:#010203!important}'
        return route.fulfill({ status: 200, contentType: 'text/css', body: readFileSync(join(DIST, name), 'utf8') + extra })
      }
      return route.continue()
    })
  }
  await page.goto(BASE + path, { waitUntil: 'networkidle' })
  // the add-on scripts insert a few elements a moment after load (a live region, the bag drawer): let them settle first
  await page.waitForTimeout(2500)
  const fp = await page.evaluate(FINGERPRINT)
  await ctx.close()
  return { fp, errors }
}

// The two lists are compared as sorted multisets: the same elements with the same styles, whatever their order in the document.
function diff(a, b) {
  if (a.length !== b.length) return `${a.length} elements against ${b.length}`
  const sa = [...a].sort(), sb = [...b].sort()
  const bad = []
  for (let i = 0; i < sa.length && bad.length < 3; i++) if (sa[i] !== sb[i]) bad.push(sa[i] + ' vs ' + sb[i])
  return bad.length ? bad.join(' | ') : ''
}

const PAGES = [
  ['/', 'home (ar)'], ['/?lang=en', 'home (en)'], ['/shop', 'shop (ar)'], ['/shop?lang=en', 'shop (en)'],
  ['/product/' + SLUG, 'product'], ['/cart', 'bag'], ['/about', 'about'], ['/contact', 'contact'], ['/returns', 'returns'],
  ['/backends', 'admin sign-in'],
]
const WIDTHS = [390, 768, 1280]
let compared = 0
for (const [path, label] of PAGES) {
  for (const w of WIDTHS) {
    const a = await load(path, w, 'source')
    const b = await load(path, w, 'build')
    const d = diff(a.fp, b.fp)
    compared += a.fp.length
    is(d === '' && a.fp.length > 0, `${label} at ${w} px: the same style on all ${a.fp.length} elements, source and minified`, d)
    if (a.errors.length || b.errors.length) is(false, `${label} at ${w} px: no page error`, [...a.errors, ...b.errors].join(' ; '))
  }
}
is(compared > 0, `compared ${compared} element styles in total`)

// Mutation: one injected rule must be seen by the comparison.
const base = await load('/', 390, 'build')
const mut = await load('/', 390, 'mutant')
is(diff(base.fp, mut.fp) !== '', 'MUTATION: a rule added to the minified sheet changes the compared styles (the check can fail)', 'no difference: the comparison is blind')

await browser.close()
console.log(`\n${pass} ok, ${fail} FAIL`)
process.exit(fail ? 1 : 0)
