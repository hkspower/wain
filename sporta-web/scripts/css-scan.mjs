// CSS SCAN (read-only): every add-on stylesheet in public/ (the admin one too), parsed with lightningcss, then measured against the pages.
//
//   node scripts/css-scan.mjs [--json] [--no-coverage]      (coverage needs the capture of the live storefront: SPORTA_LIVE_CAPTURE=<dir>)
//
//   1. PARSE      every file goes through lightningcss; each warning or error is listed (a rule the browser would drop silently)
//   2. SIZE       bytes, gzip bytes, rules, declarations, !important count and share
//   3. DUPLICATES the same selector with the same declarations written twice (in one file or two): dead weight
//   4. CONFLICTS  one selector + property set by more than one file (an override war: which file wins is load order and specificity)
//   5. COVERAGE   (Chromium rule-usage tracking) which rules matched an element on 8 pages x 2 widths x ar/en; unused rules per file.
//                 "Unused" means unused on THOSE pages (the admin file only runs on /backends; the checkout file on /checkout); it is a list to
//                 look at, never a list to delete.
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { transform } from 'lightningcss'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), PUB = join(ROOT, 'public')
const json = process.argv.includes('--json'), noCov = process.argv.includes('--no-coverage')
const files = readdirSync(PUB).filter((f) => /^sporta-.*\.css$/.test(f)).sort()
const out = { files: {}, dup: [], conflicts: [], coverage: null }

const declsOf = (rule) => (rule.value && rule.value.declarations ? rule.value.declarations : null)
for (const f of files) {
  const code = readFileSync(join(PUB, f))
  const info = { bytes: code.length, gzip: gzipSync(code).length, rules: 0, decls: 0, important: 0, warnings: [], error: null }
  try {
    const r = transform({ filename: f, code, minify: false, errorRecovery: true, visitor: undefined })
    info.warnings = (r.warnings || []).map((w) => `${w.loc ? w.loc.line + ':' + w.loc.column + ' ' : ''}${w.message}`)
  } catch (e) { info.error = String(e.message).slice(0, 200) }
  const text = code.toString('utf8')
  info.important = (text.match(/!important/g) || []).length
  info.rules = (text.replace(/\/\*[\s\S]*?\*\//g, '').match(/\{/g) || []).length
  info.decls = (text.replace(/\/\*[\s\S]*?\*\//g, '').match(/;/g) || []).length
  out.files[f] = info
}

// duplicates and conflicts: a light flat parse (selector { declarations }) of the top level and of @media blocks, keyed with the media text
const flat = (f) => {
  const text = readFileSync(join(PUB, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
  const res = []
  const walk = (s, ctx) => {
    let i = 0
    while (i < s.length) {
      const o = s.indexOf('{', i); if (o < 0) break
      const head = s.slice(i, o).trim()
      let d = 1, j = o + 1
      while (j < s.length && d) { if (s[j] === '{') d++; else if (s[j] === '}') d--; j++ }
      const body = s.slice(o + 1, j - 1)
      if (head.startsWith('@media') || head.startsWith('@supports')) walk(body, ctx + head.replace(/\s+/g, ' ') + ' ')
      else if (!head.startsWith('@')) res.push({ sel: head.replace(/\s+/g, ' '), ctx, body: body.replace(/\s+/g, ' ').trim() })
      i = j
    }
  }
  walk(text, ''); return res
}
const seen = new Map(), prop = new Map()
for (const f of files) {
  for (const r of flat(f)) {
    const key = r.ctx + r.sel + '{' + r.body + '}'
    if (seen.has(key)) out.dup.push({ selector: r.sel.slice(0, 110), a: seen.get(key), b: f })
    else seen.set(key, f)
    for (const decl of r.body.split(';')) {
      const m = /^\s*([-\w]+)\s*:/.exec(decl); if (!m) continue
      const k = r.ctx + r.sel + ' || ' + m[1]
      if (!prop.has(k)) prop.set(k, new Map())
      const val = decl.slice(decl.indexOf(':') + 1).trim()
      const mm = prop.get(k); if (!mm.has(f)) mm.set(f, val)
    }
  }
}
for (const [k, mm] of prop) if (mm.size > 1) { const vals = new Set([...mm.values()]); out.conflicts.push({ key: k.slice(0, 140), files: [...mm.keys()], differ: vals.size > 1 }) }

if (!noCov) {
  const { chromium } = await import('playwright')
  const { serveLive, liveDir } = await import('./lib/add-to-cart-ux-live.mjs')
  if (!liveDir()) { out.coverage = 'SKIPPED: no capture of the live storefront (set SPORTA_LIVE_CAPTURE=<dir>)' } else {
    const srv = await serveLive()
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--no-sandbox'] })
    const PAGES = ['/', '/shop', '/product/cagliari-calcio-sweatshirt-navy', '/cart', '/about', '/contact', '/account', '/returns']
    const used = {}; for (const f of files) used[f] = new Set()
    const total = {}
    for (const lang of ['ar', 'en']) for (const [w, h] of [[390, 844], [1280, 900]]) for (const path of PAGES) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' })
      await ctx.addInitScript((l) => { try { localStorage.setItem('lang', l) } catch (e) { /* none */ } }, lang)
      const p = await ctx.newPage(); const cdp = await ctx.newCDPSession(p)
      const sheets = new Map()
      await cdp.send('DOM.enable'); await cdp.send('CSS.enable')
      cdp.on('CSS.styleSheetAdded', (e) => { if (e.header.sourceURL) sheets.set(e.header.styleSheetId, e.header.sourceURL) })
      await cdp.send('CSS.startRuleUsageTracking')
      await p.goto(srv.base + path + '?lang=' + lang, { waitUntil: 'load' }).catch(() => {}); await p.waitForTimeout(1500)
      await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight)).catch(() => {}); await p.waitForTimeout(300)
      const { ruleUsage } = await cdp.send('CSS.stopRuleUsageTracking')
      for (const r of ruleUsage) {
        const url = sheets.get(r.styleSheetId) || ''; const f = (url.match(/(sporta-[a-z-]+\.css)/) || [])[1]
        if (!f || !used[f]) continue
        total[f] = total[f] || new Set(); total[f].add(r.startOffset + ':' + r.endOffset)
        if (r.used) used[f].add(r.startOffset + ':' + r.endOffset)
      }
      await ctx.close()
    }
    await browser.close(); await srv.close()
    out.coverage = {}
    for (const f of files) { const n = flat(f).length; out.coverage[f] = { rules: n, used: Math.min(n, used[f].size), unusedPct: n && used[f].size ? Math.max(0, Math.round(100 * (1 - used[f].size / n))) : null } }
  }
}

if (json) { console.log(JSON.stringify(out, null, 1)); process.exit(0) }
const pct = (a, b) => (b ? Math.round((100 * a) / b) + '%' : '-')
console.log('CSS SCAN  (' + files.length + ' files in public/)\n')
console.log('file'.padEnd(28), 'bytes'.padStart(8), 'gzip'.padStart(7), 'rules'.padStart(6), '!imp'.padStart(6), '!imp/decl'.padStart(9), 'warn'.padStart(5), '  unused on the 8 pages')
for (const f of files) {
  const i = out.files[f], c = out.coverage && out.coverage[f]
  console.log(f.padEnd(28), String(i.bytes).padStart(8), String(i.gzip).padStart(7), String(i.rules).padStart(6), String(i.important).padStart(6), pct(i.important, i.decls).padStart(9), String(i.warnings.length + (i.error ? 1 : 0)).padStart(5), '  ' + (c && c.rules ? c.unusedPct + '% of ' + c.rules + ' rules' : typeof out.coverage === 'string' ? '' : '-'))
}
const tot = files.reduce((a, f) => a + out.files[f].bytes, 0), totz = files.reduce((a, f) => a + out.files[f].gzip, 0)
console.log('\nTOTAL', tot, 'bytes,', totz, 'gzip')
console.log('\nPARSE WARNINGS / ERRORS'); let any = false
for (const f of files) { const i = out.files[f]; if (i.error) { any = true; console.log(' ', f, 'ERROR', i.error) } for (const w of i.warnings.slice(0, 8)) { any = true; console.log(' ', f, w) } }
if (!any) console.log('  none')
console.log('\nEXACT DUPLICATE RULES (same selector, same declarations, same media):', out.dup.length)
for (const d of out.dup.slice(0, 15)) console.log('  ', d.a === d.b ? d.a : d.a + ' + ' + d.b, '  ', d.selector)
const wars = out.conflicts.filter((c) => c.differ)
for (const c of wars.slice(0, 8)) console.log('   conflict:', c.key, '<-', c.files.join(', '))
console.log('\nSAME SELECTOR + PROPERTY SET BY MORE THAN ONE FILE WITH DIFFERENT VALUES:', wars.length, '(identical values:', out.conflicts.length - wars.length + ')')
const byPair = {}; for (const c of wars) { const k = c.files.slice().sort().join(' vs '); byPair[k] = (byPair[k] || 0) + 1 }
for (const [k, n] of Object.entries(byPair).sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log('  ', String(n).padStart(4), k)
if (typeof out.coverage === 'string') console.log('\nCOVERAGE', out.coverage)
