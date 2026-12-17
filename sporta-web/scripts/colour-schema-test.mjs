// COLOUR SCHEMA — the palette is one orange and charcoal, the same value in every place the code keeps it.
//
// WHY THIS EXISTS. The shop's colours are written in several places: the design tokens (src/styles/theme.css), the add-on that
// fixes the tokens on every page (public/sporta-brand-theme.css), the constants the API answers the Theme screen and the public
// theme with (dropin/php-store/store.php), the e-mail buttons, the first paint of index.html and the error page. They drifted:
// the defaults and the e-mail buttons were the retired terracotta and beige (#c76a42, #99452b, #e2dbce), and the Theme screen
// could save colours the shop never read. Fixed on 2026-12-17 ("fix colors schema"). This suite holds the palette to one value
// and keeps the retired colours out of code. Comments may still name them: a comment is history, not a colour anything paints.
//
//   1. the palette agrees: the design tokens, the add-on, the PHP constants, tailwind's charcoal and the page's theme colour
//   2. the API answers the palette, whatever a saved row holds (store_theme_palette(), run by the php CLI)
//   3. the theme defaults, the public theme and the Theme save use the palette, and the save reads no colour from the request
//   4. no retired colour in the code of the files that paint the shop, the e-mails, the admin's share card and its toggles
//   5. mutation checks: each rule fails on a copy of its input with one value put back
//
// npm run test:colour-schema        (no browser, no rig; needs the php CLI; PHP=/path/to/php picks the binary)

import { readFileSync } from 'node:fs'
import { join, dirname, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..')
const PHP = process.env.PHP || 'php'
const read = (rel) => readFileSync(join(WEB, rel), 'utf8')

let passed = 0
let failed = 0
const ok = (label) => { passed++; console.log(`ok   ${label}`) }
const bad = (label, detail = '') => { failed++; console.log(`FAIL ${label}${detail ? `  - ${detail}` : ''}`) }
const is = (cond, label, detail = '') => (cond ? ok(label) : bad(label, detail))
const head = (title) => console.log(`\n=== ${title}`)

// ---------------------------------------------------------------- colour maths
// A CSS HSL triplet ("25.9 100% 54.5%") as [r, g, b] bytes, so the design tokens can be compared with the hex constants.
function hslToRgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s
  const hp = (((h % 360) + 360) % 360) / 60
  const x = c * (1 - Math.abs((hp % 2) - 1))
  const [r1, g1, b1] = hp < 1 ? [c, x, 0] : hp < 2 ? [x, c, 0] : hp < 3 ? [0, c, x] : hp < 4 ? [0, x, c] : hp < 5 ? [x, 0, c] : [c, 0, x]
  const m = l - c / 2
  return [r1 + m, g1 + m, b1 + m].map((v) => Math.round(v * 255))
}
const hslRgb = (token) => {
  const m = /^(\d[\d.]*)\s+(\d[\d.]*)%\s+(\d[\d.]*)%$/.exec(token || '')
  return m ? hslToRgb(Number(m[1]), Number(m[2]) / 100, Number(m[3]) / 100) : null
}
const hexRgb = (h) => { const n = parseInt(String(h).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }
const sameRgb = (a, b) => Boolean(a && b && a.every((v, i) => Math.abs(v - b[i]) <= 1))

// ---------------------------------------------------------------- the palette's sources
// Every place the palette is written, read out of the files that hold it. The helpers return null when a value is missing, so
// a deleted or renamed definition is a failure, not a silent pass.
function paletteValues(raw) {
  // The values are read from CODE: a comment that quotes a declaration ("--brand:#c76a42" in a note) is not a declaration.
  const s = {
    themeCss: codeOnly(raw.themeCss, 'css'),
    addonCss: codeOnly(raw.addonCss, 'css'),
    storePhp: codeOnly(raw.storePhp, 'php'),
    tailwind: codeOnly(raw.tailwind, 'js'),
    indexHtml: codeOnly(raw.indexHtml, 'html'),
  }
  const cssHex = (css, name) => {
    const m = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\s*(?:!important)?\\s*;`).exec(css)
    return m ? m[1].toLowerCase() : null
  }
  const cssHsl = (css, name, nth = 0) => {
    const all = [...css.matchAll(new RegExp(`${name}:\\s*(\\d[\\d.]*\\s+\\d[\\d.]*%\\s+\\d[\\d.]*%)\\s*(?:!important)?\\s*;`, 'g'))]
    return all[nth] ? all[nth][1] : null
  }
  const phpConst = (name) => {
    const m = new RegExp(`const ${name} = '(#[0-9a-fA-F]{6})';`).exec(s.storePhp)
    return m ? m[1].toLowerCase() : null
  }
  const lineHex = (re, text) => { const m = re.exec(text || ''); return m ? m[1].toLowerCase() : null }
  return {
    storeOrange: phpConst('STORE_BRAND_ORANGE'),
    storeDark: phpConst('STORE_BRAND_DARK'),
    storeCanvas: phpConst('STORE_BRAND_CANVAS'),
    themeBrand: cssHex(s.themeCss, '--brand'),
    themePrimary: cssHsl(s.themeCss, '--primary'),
    themeAccentLight: cssHsl(s.themeCss, '--accent-text', 0),
    themeAccentDark: cssHsl(s.themeCss, '--accent-text', 1),
    themeOnBrand: cssHsl(s.themeCss, '--on-brand'),
    addonBrand: cssHex(s.addonCss, '--brand'),
    addonBrandDeep: cssHex(s.addonCss, '--brand-deep'),
    addonPrimary: cssHsl(s.addonCss, '--primary'),
    addonAccentLight: cssHsl(s.addonCss, '--accent-text-light'),
    addonAccentDark: cssHsl(s.addonCss, '--accent-text-dark'),
    tailwindCanvas: lineHex(/sand:\s*\{\s*DEFAULT:\s*'(#[0-9a-fA-F]{6})'/, s.tailwind),
    pageThemeColour: lineHex(/name="theme-color"\s+content="(#[0-9a-fA-F]{6})"/, s.indexHtml),
  }
}

// Returns the list of disagreements; an empty list means the palette is one value everywhere.
export function paletteProblems(s) {
  const v = paletteValues(s)
  const P = []
  const O = v.storeOrange, D = v.storeDark, C = v.storeCanvas
  if (!O || !D || !C) return ['dropin/php-store/store.php does not define STORE_BRAND_ORANGE, STORE_BRAND_DARK and STORE_BRAND_CANVAS as #rrggbb']
  if (v.themeBrand !== O) P.push(`src/styles/theme.css --brand ${v.themeBrand} is not the palette orange ${O}`)
  if (!sameRgb(hslRgb(v.themePrimary), hexRgb(O))) P.push(`src/styles/theme.css --primary ${v.themePrimary} is not the palette orange ${O}`)
  if (!sameRgb(hslRgb(v.themeAccentLight), hexRgb(D))) P.push(`src/styles/theme.css --accent-text (light) ${v.themeAccentLight} is not the dark step ${D}`)
  if (!sameRgb(hslRgb(v.themeAccentDark), hexRgb(O))) P.push(`src/styles/theme.css --accent-text (dark) ${v.themeAccentDark} is not the orange ${O}`)
  if (!sameRgb(hslRgb(v.themeOnBrand), hexRgb(C))) P.push(`src/styles/theme.css --on-brand ${v.themeOnBrand} is not the charcoal ${C}`)
  if (v.addonBrand !== O) P.push(`public/sporta-brand-theme.css --brand ${v.addonBrand} is not the palette orange ${O}`)
  if (v.addonBrandDeep !== D) P.push(`public/sporta-brand-theme.css --brand-deep ${v.addonBrandDeep} is not the dark step ${D}`)
  if (!sameRgb(hslRgb(v.addonPrimary), hexRgb(O))) P.push(`public/sporta-brand-theme.css --primary ${v.addonPrimary} is not the palette orange ${O}`)
  if (!sameRgb(hslRgb(v.addonAccentLight), hexRgb(D))) P.push(`public/sporta-brand-theme.css --accent-text-light ${v.addonAccentLight} is not the dark step ${D}`)
  if (!sameRgb(hslRgb(v.addonAccentDark), hexRgb(O))) P.push(`public/sporta-brand-theme.css --accent-text-dark ${v.addonAccentDark} is not the orange ${O}`)
  if (v.tailwindCanvas !== C) P.push(`tailwind.config.js sand (the page) ${v.tailwindCanvas} is not the charcoal ${C}`)
  if (v.pageThemeColour !== C) P.push(`index.html theme-color ${v.pageThemeColour} is not the charcoal ${C}`)
  return P
}

// ---------------------------------------------------------------- the API's schema
// The shape the theme takes in the PHP: the defaults, the public theme and the Theme save. Returns the list of breaks.
export function schemaProblems(s) {
  const P = []
  const block = (text, from, to) => {
    const a = text.indexOf(from)
    if (a < 0) return null
    const b = to ? text.indexOf(to, a + from.length) : -1
    return text.slice(a, b < 0 ? undefined : b)
  }
  if (!/'theme' => \['brand' => STORE_BRAND_ORANGE, 'accent' => STORE_BRAND_DARK, 'canvas' => STORE_BRAND_CANVAS, 'radius' => '16', 'dark' => true,/.test(s.storePhp))
    P.push('store.php STORE_SETTING_DEFAULTS does not take the theme colours and dark switch from the palette constants')
  if (!/function store_theme_palette\(\): array \{\s*return \['brand' => STORE_BRAND_ORANGE, 'accent' => STORE_BRAND_DARK, 'canvas' => STORE_BRAND_CANVAS, 'dark' => true\];\s*\}/.test(s.storePhp))
    P.push('store.php store_theme_palette() is not the palette (brand, accent, canvas, dark)')
  const pub = block(s.storePhp, 'function store_theme_with_fonts(', '\nfunction ')
  if (!pub || !pub.includes('store_theme_palette()'))
    P.push('store.php store_theme_with_fonts() does not answer the palette (a saved row would show through)')
  const save = block(s.adminPhp, "elseif ($name === 'theme')", "elseif ($name === 'text_style')")
  if (!save) P.push("admin.php: the theme save (elseif ($name === 'theme')) is not where it was")
  else {
    if (!save.includes('...store_theme_palette()')) P.push('admin.php theme save does not store the palette')
    if (/\$hex\(|\$v\['(brand|accent|canvas|dark)'\]/.test(save)) P.push('admin.php theme save reads a colour or the dark switch from the request')
    if (!save.includes("'fonts' => $fonts") || !save.includes("$v['radius']")) P.push('admin.php theme save no longer keeps the radius and the fonts')
  }
  for (const [name, text] of [['admin.php', s.adminPhp], ['customer.php', s.customerPhp], ['customer-auth.php', s.customerAuthPhp]]) {
    if (!text.includes('STORE_BRAND_DARK')) P.push(`${name} e-mail button does not use the dark step (STORE_BRAND_DARK)`)
  }
  return P
}

// ---------------------------------------------------------------- retired colours in code
// The colours the shop used before the one-orange rule (2026-11-18). Comments may name them; code may not paint them.
const RETIRED = [
  [/#c76a42/i, 'the old brand terracotta'],
  [/#d28a69/i, 'the old light terracotta'],
  [/#99452b/i, 'the old deep terracotta'],
  [/#e0561c/i, 'the retired burnt orange'],
  [/#b8430f/i, 'the retired brick hover'],
  [/#bd7c5b/i, 'the retired muddy terracotta'],
  [/#a33a0a/i, 'the retired light-theme orange text'],
  [/#e2dbce/i, 'the retired beige'],
  [/rgba?\(\s*224\s*,\s*86\s*,\s*28\b/i, 'the retired burnt orange (rgb)'],
  [/rgba?\(\s*184\s*,\s*67\s*,\s*15\b/i, 'the retired brick hover (rgb)'],
]

// The text with its comments blanked (line breaks kept, so line numbers stay true). Strings are tracked for JS and PHP,
// so a "//" inside a URL or a quoted colour is not taken for a comment. CSS, HTML and SVG have no line comment.
export function codeOnly(text, kind) {
  const slash = kind === 'js' || kind === 'php'
  const strings = kind === 'js' || kind === 'php'
  const blank = (s) => s.replace(/[^\n]/g, ' ')
  let out = ''
  let i = 0
  let quote = null
  while (i < text.length) {
    const c = text[i]
    const d = text[i + 1]
    if (quote) {
      out += c
      if (c === '\\') { out += d ?? ''; i += 2; continue }
      if (c === quote) quote = null
      i++
      continue
    }
    if (c === '/' && d === '*') {
      const end = text.indexOf('*/', i + 2)
      const stop = end < 0 ? text.length : end + 2
      out += blank(text.slice(i, stop))
      i = stop
      continue
    }
    if (slash && c === '/' && d === '/' && text[i - 1] !== ':') {
      const end = text.indexOf('\n', i)
      const stop = end < 0 ? text.length : end
      out += blank(text.slice(i, stop))
      i = stop
      continue
    }
    if (kind === 'html' && text.startsWith('<!--', i)) {
      const end = text.indexOf('-->', i + 4)
      const stop = end < 0 ? text.length : end + 3
      out += blank(text.slice(i, stop))
      i = stop
      continue
    }
    if (strings && (c === '"' || c === "'" || c === '`')) quote = c
    out += c
    i++
  }
  return out
}

const kindOf = (name) => {
  const ext = extname(name)
  if (ext === '.js' || ext === '.jsx' || ext === '.mjs') return 'js'
  if (ext === '.php') return 'php'
  if (ext === '.html' || ext === '.svg') return 'html'
  return 'css'
}

// The retired colours that stand in code, as "file:line text". An empty list means none.
export function retiredHits(name, text) {
  const lines = codeOnly(text, kindOf(name)).split('\n')
  const hits = []
  lines.forEach((line, i) => {
    for (const [re, what] of RETIRED) {
      if (re.test(line)) hits.push(`${name}:${i + 1} ${what}: ${line.trim().slice(0, 110)}`)
    }
  })
  return hits
}

// ---------------------------------------------------------------- the real files
const SCANNED = [
  'src/styles/theme.css', 'src/styles/index.css', 'src/styles/support.css', 'src/lib/products.js', 'src/components/SiteErrorBoundary.jsx',
  'index.html', 'vite.config.js', 'tailwind.config.js',
  'public/sporta-account.html', 'public/product-photo-unavailable.svg', 'public/sporta-gov-autopick.js', 'public/sporta-brand-theme.css',
  'public/sporta-admin-brands.js', 'addons-src/sporta-admin-knet.css',
  'dropin/php-store/store.php', 'dropin/php-store/admin.php', 'dropin/php-store/customer.php', 'dropin/php-store/customer-auth.php',
]

const S = {
  themeCss: read('src/styles/theme.css'),
  addonCss: read('public/sporta-brand-theme.css'),
  storePhp: read('dropin/php-store/store.php'),
  adminPhp: read('dropin/php-store/admin.php'),
  customerPhp: read('dropin/php-store/customer.php'),
  customerAuthPhp: read('dropin/php-store/customer-auth.php'),
  tailwind: read('tailwind.config.js'),
  indexHtml: read('index.html'),
}

// ============================================ 1. the palette agrees
head('1. the palette is one value in the design tokens, the add-on, the PHP constants and the page')
{
  const v = paletteValues(S)
  is(v.storeOrange === '#ff7b17' && v.storeDark === '#b34d00' && v.storeCanvas === '#171a1e',
    'the palette constants are the logo orange #ff7b17, the dark step #b34d00 and the charcoal #171a1e', JSON.stringify(v))
  const probs = paletteProblems(S)
  is(probs.length === 0, 'the design tokens, the add-on, the PHP constants, tailwind and the page theme colour agree', probs.join(' | '))
}

// ============================================ 2. the API answers the palette
head('2. the public theme and the Theme screen answer the palette, whatever a saved row holds')
{
  const script = `require ${JSON.stringify(join(WEB, 'dropin/php-store/store.php'))}; echo json_encode(store_theme_palette());`
  const run = spawnSync(PHP, ['-r', script], { encoding: 'utf8' })
  if (run.status !== 0) {
    console.error(`php-cli is required (set PHP=/path/to/php): ${(run.stderr || run.error || '').toString().slice(0, 200)}`)
    process.exit(2)
  }
  let got = null
  try { got = JSON.parse(run.stdout.trim()) } catch { got = null }
  is(got && got.brand === '#ff7b17' && got.accent === '#b34d00' && got.canvas === '#171a1e' && got.dark === true,
    'store_theme_palette() answers brand #ff7b17, accent #b34d00, canvas #171a1e, dark on', run.stdout.trim().slice(0, 200))
}

// ============================================ 3. the schema
head('3. the theme defaults, the public theme and the Theme save use the palette')
{
  const sp = schemaProblems(S)
  is(sp.length === 0, 'the defaults, the public theme, the Theme save and the e-mail buttons take the palette', sp.join(' | '))
}

// ============================================ 4. no retired colour in code
head('4. no retired colour is painted by code (comments may name them)')
{
  const all = SCANNED.flatMap((name) => retiredHits(name, read(name)))
  is(all.length === 0, `no retired colour in the ${SCANNED.length} files that paint the shop, the e-mails, the share card and the toggles`, all.join(' | '))
}

// ============================================ 5. mutation checks
head('5. mutation checks: each rule fails when one value is put back')
{
  const mut = (label, s, rule) => {
    const hits = rule(s)
    is(hits.length > 0, `MUTANT ${label}: the rule fails`, 'nothing failed: the rule does not see the change')
  }
  mut('the design token --brand back to the retired orange', { ...S, themeCss: S.themeCss.replace('--brand: #ff7b17;', '--brand: #e0561c;') }, paletteProblems)
  mut('the PHP dark step back to the old deep terracotta', { ...S, storePhp: S.storePhp.replace("const STORE_BRAND_DARK = '#b34d00';", "const STORE_BRAND_DARK = '#99452b';") }, paletteProblems)
  mut('the add-on --brand-deep back to the old deep terracotta', { ...S, addonCss: S.addonCss.replace('--brand-deep: #b34d00 !important;', '--brand-deep: #99452b !important;') }, paletteProblems)
  mut('the page theme colour back to a non-palette value', { ...S, indexHtml: S.indexHtml.replace('content="#171A1E"', 'content="#1b2026"') }, paletteProblems)
  mut('store_theme_palette() back to a hard-coded terracotta', { ...S, storePhp: S.storePhp.replace('return [\'brand\' => STORE_BRAND_ORANGE,', 'return [\'brand\' => \'#c76a42\', \'x\' => ') }, schemaProblems)
  mut('the Theme save reads a colour from the request again', { ...S, adminPhp: S.adminPhp.replace('...store_theme_palette(),', "'brand' => $hex($v['brand'] ?? '', '#ff7b17'),\n            ...store_theme_palette(),") }, schemaProblems)
  mut('an e-mail button back to the retired terracotta', { ...S, customerPhp: S.customerPhp.replace('background:\' . STORE_BRAND_DARK . \';color:#fff', 'background:#99452b;color:#fff') }, schemaProblems)
  mut('a retired colour painted in an HTML style', { indexHtml: S.indexHtml + '\n<style>.x{color:#e0561c}</style>' }, (s) => retiredHits('index.html', s.indexHtml))
  mut('a retired colour in a JS string (strings are code)', 'const c = "#e0561c"\n', (s) => retiredHits('x.js', s))
  mut('a retired colour in a CSS value (rgb form)', '.a{box-shadow:0 0 0 3px rgba(224, 86, 28, .35)}', (s) => retiredHits('x.css', s))

  is(retiredHits('x.css', '/* was #e0561c */\n.y{color:#ff7b17}').length === 0, 'a retired colour in a CSS comment is history, not a hit')
  is(retiredHits('x.js', '// was #e0561c\nconst a = 1').length === 0, 'a retired colour in a JS line comment is history, not a hit')
  is(retiredHits('x.js', 'const u = "https://example.com/#e0561c"').length === 1, 'a retired colour inside a JS string is a hit even after a URL')
  is(retiredHits('x.html', '<!-- was #e0561c -->\n<p>ok</p>').length === 0, 'a retired colour in an HTML comment is history, not a hit')
  is(retiredHits('x.php', "// was #c76a42\n$x = '#c76a42';").length === 1, 'PHP: the comment is history, the string is a hit')
  mut('the PHP canvas constant one shade off the page colour', { ...S, storePhp: S.storePhp.replace("const STORE_BRAND_CANVAS = '#171a1e';", "const STORE_BRAND_CANVAS = '#1b2026';") }, paletteProblems)
}

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
