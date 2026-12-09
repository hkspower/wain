// Google shows a site's icon in search results only when it is square and a multiple of 48 px (Google's
// favicon guidance), and it looks for /favicon.ico at the root first. This checks the shipped files.
//
//   npm run test:favicon-google   (no browser, no database: reads the files in public/)
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const PUB = join(dirname(fileURLToPath(import.meta.url)), '..', 'public')
let pass = 0, fail = 0
const ok = (cond, msg) => { if (cond) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg) } }
const isMultiple48 = (n) => n >= 48 && n % 48 === 0

// ICO: a 6-byte header, then 16-byte entries; a width or height of 0 means 256.
const ico = readFileSync(join(PUB, 'favicon.ico'))
ok(ico.readUInt16LE(0) === 0 && ico.readUInt16LE(2) === 1, 'favicon.ico is an icon file')
const count = ico.readUInt16LE(4)
const sizes = []
for (let i = 0; i < count; i++) {
  const w = ico[6 + 16 * i] || 256, h = ico[7 + 16 * i] || 256
  sizes.push([w, h])
}
ok(sizes.every(([w, h]) => w === h), 'every image in favicon.ico is square: ' + JSON.stringify(sizes))
ok(sizes.some(([w]) => isMultiple48(w)), 'favicon.ico holds a 48, 96 or 144 px image (Google needs a multiple of 48): ' + JSON.stringify(sizes))

// The 192 px PNG the page and the manifest name must really be 192 px square.
const png = readFileSync(join(PUB, 'favicon-192.png'))
const w = png.readUInt32BE(16), h = png.readUInt32BE(20)
ok(w === 192 && h === 192 && isMultiple48(w), 'favicon-192.png is 192 x 192 (a multiple of 48)')

console.log(`\n${pass} ok, ${fail} FAIL`)
process.exitCode = fail ? 1 : 0
