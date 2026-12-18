#!/usr/bin/env node
// MINIFY THE ADD-ON STYLESHEETS IN dist/ (the copies the site serves).
//
//   node scripts/minify-addon-css.mjs               (postbuild: npm run build runs it after split-admin-addon.mjs)
//   node scripts/minify-addon-css.mjs --dir <folder> (another build folder; the browser test uses it)
//
// WHY. The add-on sheets (sporta-shadows.css, sporta-product-fix.css, ...) are linked in <head> and block the first paint of every
// page. They were served as written: 584 kB of comments and indentation (2026-12-18 measurement: about 160 kB after gzip). The readable
// sources stay in public/, where the owner edits them and every test reads them. The build writes a minified copy over each top-level
// file that Vite copied from public/, so the site serves the small file under the same name.
//
// WHAT IT CHANGES, AND ONLY THAT. Lightning CSS 1.33.0 (the minifier Vite 8 itself uses for its CSS, pinned in package.json) removes
// comments and whitespace, drops a declaration that a later one in the same rule overrides, and merges shorthands and identical rules.
// It keeps every selector, every !important that still decides the cascade, and the order of every rule. Strings are not touched.
// npm run test:addon-css-minify proves it on the rendered pages: the computed style of every element is the same with the sources and
// with the minified copies.
//
// Hashed files (Vite's own bundle CSS, assets/*-HASH.css) are never at the top level of dist/, and are skipped if they ever are.
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { transform } from 'lightningcss'

const argAt = process.argv.indexOf('--dir')
const DIST = resolve(argAt >= 0 ? process.argv[argAt + 1] : 'dist')
if (!existsSync(DIST)) {
  console.error('minify-addon-css: no ' + DIST + ' (run npm run build first)')
  process.exit(1)
}

let sheets = 0, before = 0, after = 0
for (const name of readdirSync(DIST).sort()) {
  if (!name.endsWith('.css')) continue
  // a Vite hash is eight characters with no hyphen (index-CdcKvZhs.css); the add-on names have hyphens between words
  if (/-[A-Za-z0-9_]{8}\.css$/.test(name)) continue
  const file = join(DIST, name)
  const src = readFileSync(file)
  const out = transform({ filename: name, code: src, minify: true }).code
  if (src.length > 0 && out.length === 0) throw new Error('minify-addon-css: empty output for ' + name)
  writeFileSync(file, out)
  sheets++
  before += src.length
  after += out.length
}
const pct = before ? Math.round(100 * (1 - after / before)) : 0
console.log(`minify-addon-css: ${sheets} sheets, ${before} -> ${after} bytes (-${pct}%)`)
