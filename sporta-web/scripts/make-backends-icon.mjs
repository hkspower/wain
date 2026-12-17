// Writes public/backends-apple-touch-icon.png: the admin's home-screen icon for iPhone and iPad, 180 x 180, from
// public/backends-icon.svg. iOS rounds the corners itself and shows a transparent corner as black, so the square is
// drawn full bleed (the SVG's own 112-unit corner radius is set to 0 here; the rounded SVG stays the manifest's icon).
// It uses the Playwright Chromium the suites use. Run it after an edit to the SVG:
//
//   node scripts/make-backends-icon.mjs
import { chromium } from 'playwright'
import { readFileSync, writeFileSync } from 'node:fs'

const SOURCE = new URL('../public/backends-icon.svg', import.meta.url)
const OUT = new URL('../public/backends-apple-touch-icon.png', import.meta.url)
const SIZE = 180

const svg = readFileSync(SOURCE, 'utf8').replace(/\brx="[^"]*"/, 'rx="0"')
const uri = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64')

const browser = await chromium.launch({ args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 1 })
  await page.setContent(
    `<!doctype html><html><body style="margin:0;background:#171a1e"><img src="${uri}" width="${SIZE}" height="${SIZE}" style="display:block" alt=""></body></html>`,
  )
  await page.waitForFunction(() => document.images[0] && document.images[0].complete)
  const png = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: SIZE, height: SIZE } })
  writeFileSync(OUT, png)
  console.log(`wrote ${OUT.pathname} (${SIZE} x ${SIZE}, ${png.length} bytes)`)
} finally {
  await browser.close()
}
