#!/usr/bin/env node
// The shop's app and tab icons, all drawn from ONE vector: brand/logo/s-mark.svg, the S traced from the master logo (99.6% the same
// pixels). The icons before 2026-12-23 were cut from a copy whose S was flat on its right side, and small inside its tile.
//   node scripts/make-app-icons.mjs        writes public/favicon*.png, favicon.ico, apple-touch-icon.png, backends-icon.svg, backends-apple-touch-icon.png
//                                          and, for the phone apps, the launcher icons and the picture of the iPhone launch screen
// Run it after a change to the mark. The colours are the palette's: #FF7B17 on charcoal #171A1E.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..'), PUB = join(WEB, 'public'), ROOT = join(WEB, '..')
const PATH = /d="([^"]+)"/.exec(readFileSync(join(ROOT, 'brand/logo/s-mark.svg'), 'utf8'))[1]
const W = 146.8, H = 219.3, ORANGE = '#ff7b17', INK = '#171a1e'

/** The S in a square of 512 units: `tall` = its share of the height, centred (dx, dy move it). */
const mark = (tall, dx = 0, dy = 0) => { const k = (512 * tall) / H; return `<path fill="${ORANGE}" transform="translate(${(256 - (W * k) / 2 + dx).toFixed(1)} ${(256 - (H * k) / 2 + dy).toFixed(1)}) scale(${k.toFixed(4)})" d="${PATH}"/>` }
const svg = (inner, attrs = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"${attrs}>${inner}</svg>`
const tile = (tall) => svg(`<rect width="512" height="512" fill="${INK}"/>${mark(tall)}`)
// the admin's icon: the same S, moved aside for a lock, so the two apps are told apart on a home screen
const lock = `<circle cx="384" cy="384" r="86" fill="#f8fafc"/><path d="M357 376v-20a28 28 0 0 1 56 0v20" fill="none" stroke="${INK}" stroke-width="16" stroke-linecap="round"/><rect x="341" y="372" width="86" height="64" rx="14" fill="${INK}"/><path d="M384 398v13" stroke="${ORANGE}" stroke-width="13" stroke-linecap="round"/>`
const admin = (rx) => svg(`<rect width="512" height="512" rx="${rx}" fill="${INK}"/>${mark(0.66, -34, -22)}${lock}`, ' role="img" aria-label="Sporta Admin"')
// the small Sporta AI app: the same S with a spark beside it, so it is not taken for the shop's app
const spark = (cx, cy, r) => { const k = r * 0.2; return `<path fill="#f8fafc" d="M${cx} ${cy - r}Q${cx + k} ${cy - k} ${cx + r} ${cy}Q${cx + k} ${cy + k} ${cx} ${cy + r}Q${cx - k} ${cy + k} ${cx - r} ${cy}Q${cx - k} ${cy - k} ${cx} ${cy - r}Z"/>` }
const ai = () => svg(`<rect width="512" height="512" fill="${INK}"/>${mark(0.66, -22, 10)}${spark(392, 126, 62)}${spark(452, 212, 26)}`)
const ICON = { 'sporta-app': () => tile(0.66), 'sporta-ai-app': ai, 'sporta-admin-app': () => admin(0) }
writeFileSync(join(PUB, 'backends-icon.svg'), admin(112) + '\n')

const local = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome'
const browser = await chromium.launch(existsSync(local) ? { executablePath: local } : {})
const page = await browser.newPage({ deviceScaleFactor: 1 })
/** An SVG as a PNG of this many pixels. `clear`: a transparent ground; otherwise the file has no alpha channel at all (iOS and the App Store want that). */
const png = async (source, size, clear = false) => {
  await page.setViewportSize({ width: size, height: size })
  await page.setContent(`<body style="margin:0"><img src="data:image/svg+xml;base64,${Buffer.from(source).toString('base64')}" width="${size}" height="${size}" style="display:block">`)
  await page.waitForFunction(() => document.images[0].complete && document.images[0].naturalWidth > 0)
  return page.screenshot({ omitBackground: clear })
}
const save = async (file, ...a) => { const b = await png(...a); writeFileSync(file, b); console.log(file.replace(ROOT + '/', ''), b.length) }
await save(join(PUB, 'favicon-32.png'), svg(mark(0.94)), 32, true)          // the browser tab
await save(join(PUB, 'favicon.png'), svg(mark(0.86)), 512, true)            // the mark on its own
await save(join(PUB, 'favicon-192.png'), tile(0.68), 192)                   // the installed app, Google, Sporta AI
await save(join(PUB, 'apple-touch-icon.png'), tile(0.66), 180)              // iPhone home screen (iOS rounds it)
for (const n of [192, 512]) await save(join(PUB, `favicon-maskable-${n}.png`), tile(0.62), n)     // Android cuts a circle of 80%: the S stays inside
await save(join(PUB, 'backends-apple-touch-icon.png'), admin(0), 180)

// favicon.ico: three PNGs in one file
const sizes = [16, 32, 48], pics = []
for (const n of sizes) pics.push(await png(svg(mark(0.94)), n, true))
const head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4)
let at = head.length
sizes.forEach((n, i) => { const o = 6 + 16 * i; head[o] = n; head[o + 1] = n; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(pics[i].length, o + 8); head.writeUInt32LE(at, o + 12); at += pics[i].length })
writeFileSync(join(PUB, 'favicon.ico'), Buffer.concat([head, ...pics])); console.log('sporta-web/public/favicon.ico', at)

// the phone apps keep their file names and sizes; only the picture changes
const { readdirSync } = await import('node:fs')
for (const app of Object.keys(ICON)) {
  const dirs = ['ios/Runner/Assets.xcassets/AppIcon.appiconset', ...['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'].map((d) => `android/app/src/main/res/mipmap-${d}`)].map((d) => join(ROOT, app, d)).filter(existsSync)
  for (const d of dirs) for (const f of readdirSync(d).filter((x) => x.endsWith('.png'))) {
    const now = readFileSync(join(d, f)), size = now.readUInt32BE(16)
    if (size === now.readUInt32BE(20)) writeFileSync(join(d, f), await png(ICON[app](), size))
  }
  // the iPhone launch screen (LaunchScreen.storyboard, charcoal): the S alone on a clear ground, 128 points square
  const launch = join(ROOT, app, 'ios/Runner/Assets.xcassets/LaunchImage.imageset')
  if (app !== 'sporta-admin-app' && existsSync(launch)) for (const [k, name] of [[1, ''], [2, '@2x'], [3, '@3x']]) writeFileSync(join(launch, `LaunchImage${name}.png`), await png(svg(mark(0.94)), 128 * k, true))
  console.log(app, dirs.length, 'icon folders')
}
await browser.close()
