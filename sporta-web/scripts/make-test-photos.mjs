#!/usr/bin/env node
// TEST RIG ONLY. The shop lists a product only with a name, a price and a PHOTO (dropin/php-store/product-listable.php),
// and the photo is a file named after the slug in images/products beside the api folder. The rig has no product
// photographs, so this writes a placeholder per active product, in the folders the rig's API reads: dropin/images
// (served on :8095) and dist/images (served on :8096 and :8188). A file that already exists is left alone, so a
// real photo is never overwritten. Nothing here reaches a bundle or a deploy: the folders are git-ignored and the
// bundler copies only dropin/php-store.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'

// A real, small PNG (800 x 1000, flat grey) so the photo frame draws something. The older placeholder was the text
// "placeholder", which a browser cannot draw: the product page showed a broken image and its layout was wrong.
function testPng(width = 800, height = 1000) {
  const crc = (buf) => {
    let c, out = 0xffffffff
    for (let n = 0; n < buf.length; n++) {
      c = (out ^ buf[n]) & 0xff
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      out = (out >>> 8) ^ c
    }
    return (out ^ 0xffffffff) >>> 0
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const crcBuf = Buffer.alloc(4); crcBuf.writeUInt32BE(crc(body))
    return Buffer.concat([len, body, crcBuf])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8; ihdr[9] = 2 // 8-bit RGB
  const row = Buffer.alloc(1 + width * 3, 0x9a) // filter byte 0 (the first byte), then grey pixels
  row[0] = 0
  const raw = Buffer.concat(Array.from({ length: height }, () => row))
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ])
}
const PNG = testPng()

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const slugs = execFileSync('mariadb', ['sporta', '-N', '-B', '-e', 'select slug from products where active = 1'], { encoding: 'utf8' })
  .split('\n').map((s) => s.trim()).filter(Boolean)
const targets = [join(root, 'dropin', 'images', 'products')]
if (existsSync(join(root, 'dist'))) targets.push(join(root, 'dist', 'images', 'products'))

let made = 0
for (const dir of targets) {
  mkdirSync(dir, { recursive: true })
  for (const slug of slugs) {
    const file = join(dir, `${slug}.jpg`)
    // A real photo is left alone; a file that is only the old text placeholder is replaced with the PNG.
    if (existsSync(file) && readFileSync(file).length !== 11) continue
    writeFileSync(file, PNG)
    made++
  }
}
console.log(`test photos: ${slugs.length} products, ${made} placeholder file(s) written`)
