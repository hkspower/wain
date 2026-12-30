#!/usr/bin/env node
// MINIFY THE ADD-ON SCRIPT IN dist/ (the copy the site serves). Postbuild, like minify-addon-css.mjs.
//
//   node scripts/minify-addon-js.mjs [distDir]
//
// WHY. public/sporta-features.js is 458 kB of source, a third of it comments, and every shopper page loads it. Its readable
// source stays in public/ (every suite reads it). The build writes a minified copy over the same name in dist/.
//
// WHAT IT CHANGES, AND ONLY THAT. Comments, indentation and dead code go. Names are NOT mangled: the file is a classic
// script, so its top-level names are globals other scripts can read; keeping them keeps that behaviour. Strings are not
// touched. Without a copy in dist/ the step does nothing (it never writes an empty or partial file).
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { minifySync } from 'rolldown/utils'

const DIST = resolve(process.argv[2] || 'dist')
const FILE = 'sporta-features.js'
const path = join(DIST, FILE)
if (!existsSync(path)) { console.log(`minify-addon-js: no ${FILE} in ${DIST}, nothing to do`); process.exit(0) }
const src = readFileSync(path, 'utf8')
const out = minifySync(FILE, src, { compress: true, mangle: false })
const code = out.code
if (!code || code.length < 1000) { console.error(`minify-addon-js: the minified ${FILE} is empty or too short; refusing to write`); process.exit(1) }
writeFileSync(path, code)
console.log(`minify-addon-js: ${FILE} ${src.length} -> ${code.length} bytes`)
