// READ-ONLY probe of the live home page hero (owner, 2026-12-30: "fix heros images quality").
// Renders the page at phone and desktop sizes and reports, for each hero photograph on screen:
// the stored size (naturalWidth/naturalHeight), the size it is drawn at in device pixels, the ratio
// between the two (below 1 means the photo is stretched and soft), its crop (object-fit and
// object-position), and the bytes that were downloaded for it. Only GET requests are made.
// Runs in the Playwright image on the VPS (see ops/release notes); prints one JSON line per view.
import { chromium } from 'playwright'

const BASE = 'https://www.sporta.com.kw'
const VIEWS = [
  { name: 'phone-390-ar', width: 390, height: 844, dpr: 2, path: '/' },
  { name: 'desktop-1280-ar', width: 1280, height: 800, dpr: 2, path: '/' },
  { name: 'desktop-1280-en', width: 1280, height: 800, dpr: 2, path: '/?lang=en' },
]
// A photograph is one of the slide_image routes or a static hero file.
const IMAGE_URL = /slide_image|\/hero\/|\.(webp|jpe?g|png|avif)(\?|$)/i

const report = []

const slidesRes = await fetch(`${BASE}/api/api.php?r=slides`)
const slidesJson = await slidesRes.json()
const slides = Array.isArray(slidesJson) ? slidesJson : (slidesJson.slides ?? [])
report.push({
  slidesStatus: slidesRes.status,
  count: slides.length,
  slides: slides.slice(0, 9).map((s) => ({
    id: s.id,
    sort: s.sort,
    url: String(s.image ?? '').replace(/v=[^&]+/, 'v=…').slice(0, 120),
    keys: Object.keys(s).filter((k) => k !== 'image').join(','),
  })),
})

const browser = await chromium.launch({ args: ['--no-sandbox'] })
try {
  for (const v of VIEWS) {
    const ctx = await browser.newContext({
      viewport: { width: v.width, height: v.height },
      deviceScaleFactor: v.dpr,
      isMobile: v.width < 500,
      hasTouch: v.width < 500,
    })
    const page = await ctx.newPage()
    const downloads = []
    page.on('response', async (r) => {
      const u = r.url()
      if (!IMAGE_URL.test(u)) return
      let bytes = null
      try { bytes = (await r.body()).length } catch { /* redirected or aborted: no body */ }
      downloads.push({
        url: u.replace(/v=[^&]+/, 'v=…').replace(BASE, '').slice(0, 140),
        status: r.status(),
        type: r.headers()['content-type'] ?? '',
        bytes,
      })
    })
    await page.goto(BASE + v.path, { waitUntil: 'networkidle', timeout: 90000 })
    await page.waitForTimeout(4000)

    const shown = await page.evaluate(() => {
      const dpr = window.devicePixelRatio
      const vw = window.innerWidth
      const vh = window.innerHeight
      return Array.from(document.images)
        .filter((img) => /slide_image|\/hero\//.test(img.currentSrc || img.src))
        .map((img) => {
          const r = img.getBoundingClientRect()
          const cs = getComputedStyle(img)
          const boxW = r.width * dpr
          const boxH = r.height * dpr
          // Ratio of stored pixels to drawn device pixels: below 1 = upscaled (soft).
          const scaleX = img.naturalWidth ? +(img.naturalWidth / boxW).toFixed(2) : null
          return {
            src: (img.currentSrc || img.src).replace(/v=[^&]+/, 'v=…').replace(location.origin, '').slice(0, 140),
            natural: `${img.naturalWidth}x${img.naturalHeight}`,
            drawnCss: `${Math.round(r.width)}x${Math.round(r.height)}`,
            drawnDevicePx: `${Math.round(boxW)}x${Math.round(boxH)}`,
            storedPerDrawnX: scaleX,
            objectFit: cs.objectFit,
            objectPosition: cs.objectPosition,
            hasSrcset: img.hasAttribute('srcset'),
            loading: img.loading,
            fetchPriority: img.fetchPriority,
            onScreen: r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw && cs.opacity !== '0',
            complete: img.complete,
          }
        })
    })
    report.push({ view: v.name, viewport: `${v.width}x${v.height}@${v.dpr}`, hero: shown.slice(0, 8), downloads: downloads.slice(0, 20) })
    await ctx.close()
  }
} finally {
  await browser.close()
}

for (const line of report) console.log(JSON.stringify(line))
console.log('HERO_PROBE_DONE')
