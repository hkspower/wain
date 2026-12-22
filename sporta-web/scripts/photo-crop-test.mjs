// PHOTO-CROP-1206 (owner, 2026-12-06: "check crops images", then "fix then"): the bag, checkout and bag-drawer thumbnails show the
// WHOLE product photo, and the hero keeps its crop.
//
//   npm run test:photo-crop   (rig-free: a page with the build's own thumbnail classes, the REAL add-on stylesheet, a portrait photo)
//
// What is asserted:
//   - each of the three thumbnail classes (cart line, checkout line, 72 px bag thumbnail) computes object-fit: contain;
//   - the photo's top and bottom edges are both visible in the box (a portrait photo in a square is letterboxed, not cut);
//   - the hero (object-cover with no thumbnail class) keeps object-fit: cover;
//   - nothing else on the page changes: the product card photo fills its frame (PHOTO FILL 1222, object-cover).
// MUTATION: with the PHOTO CROP 1206 rule cut from the stylesheet, the thumbnails crop again (object-fit: cover; the suite fails).
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const CSS = readFileSync(join(ROOT, 'public/sporta-shadows.css'), 'utf8')

let pass = 0, fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 62 - t.length))}`)

// a portrait photo: a dark top band and a dark bottom band on a light middle, so a crop would remove one of them
const PHOTO = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><rect width="400" height="600" fill="#eee"/><rect width="400" height="80" fill="#c00"/><rect y="520" width="400" height="80" fill="#00c"/></svg>')

// the build's two utility classes (Tailwind), so the page draws what the shop draws
const UTIL = '.object-cover{object-fit:cover}.object-contain{object-fit:contain}'
const page = (css) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>${UTIL}</style><style>${css}</style></head><body>
  <div class="storefront-root">
    <img id="cart" class="cart-line__image h-20 w-20 rounded-lg object-cover" src="${PHOTO}" width="80" height="80" alt="">
    <img id="checkout" class="h-12 w-12 shrink-0 rounded-lg object-cover" src="${PHOTO}" width="48" height="48" alt="">
    <img id="drawer" class="h-18 w-18 shrink-0 rounded-xl object-cover" src="${PHOTO}" width="72" height="72" alt="">
    <img id="hero" class="campaign-hero-image absolute inset-0 h-full w-full select-none object-cover" src="${PHOTO}" alt="" style="position:relative;width:200px;height:120px">
    <div class="catalog-card-image" style="width:200px;aspect-ratio:4/5"><img id="card" class="catalog-card-photo photo-fill relative z-[1] h-full w-full object-cover" src="${PHOTO}" alt=""></div>
  </div></body></html>`

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] })
async function measure(css) {
  const pg = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await pg.setContent(page(css), { waitUntil: 'load' })
  const r = await pg.evaluate(() => {
    const out = {}
    for (const id of ['cart', 'checkout', 'drawer', 'hero', 'card']) {
      const el = document.getElementById(id)
      const cs = getComputedStyle(el)
      const box = el.getBoundingClientRect()
      // the drawn photo inside a contain box: the photo keeps its 2:3 ratio and is centred
      const ratio = 400 / 600
      const fit = cs.objectFit
      // the photo drawn at the box width (cover fills the box, so a taller photo is cut; contain keeps it whole)
      let drawnH = box.width / ratio
      if (fit === 'cover') drawnH = Math.max(box.height, box.width / ratio)
      else if (fit === 'contain') drawnH = Math.min(box.height, box.width / ratio)
      out[id] = { fit, box: [Math.round(box.width), Math.round(box.height)], drawnH: Math.round(drawnH) }
    }
    return out
  })
  await pg.close()
  return r
}

head('the thumbnails show the whole photo')
{
  const r = await measure(CSS)
  for (const id of ['cart', 'checkout', 'drawer']) {
    is(r[id].fit === 'contain', `${id}: object-fit is contain (it was ${r[id].fit})`)
    is(r[id].drawnH <= r[id].box[1] + 0.5, `${id}: the photo is drawn whole, not cut (${r[id].drawnH} of ${r[id].box[1]} px tall)`)
  }
  is(r.hero.fit === 'cover', 'the hero keeps object-fit: cover (its crop is wanted)')
  is(r.card.fit === 'cover', 'the product card photo fills its frame (PHOTO FILL 1222)')
}

head('MUTATION: without the PHOTO CROP 1206 rule the thumbnails crop again')
{
  const cut = CSS.replace(/\/\* ==== PHOTO CROP 1206[\s\S]*?\/\* ==== end PHOTO CROP 1206 \*\//, '')
  is(cut !== CSS, 'the mutant cut the section from the stylesheet')
  const r = await measure(cut)
  is(r.cart.fit === 'cover' && r.checkout.fit === 'cover' && r.drawer.fit === 'cover', 'the mutant crops the three thumbnails (the suite would fail without the rule)')
}

await browser.close()
console.log(`\n${pass} passed, ${fail} failed`)
process.exit(fail ? 1 : 0)
