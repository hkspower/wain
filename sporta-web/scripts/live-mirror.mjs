// READ-ONLY mirror of the live compiled client, for the real-app suites (scripts/lib/add-to-cart-ux-live.mjs reads it from
// SPORTA_LIVE_CAPTURE, default scratchpad/scan-words/live). A fresh session container has no copy, and every suite that proves
// an add-on on the real compiled storefront or /backends SKIPs without one.
//
// Runs on the VPS (node:24-alpine, fetch only, GET only, no cookie, no sign-in): the shell `/` (index.html), every `/assets/*`
// file reachable from it (the Vite chunk names found in each file are followed until nothing new turns up), the add-on files
// the shell links, and the PUBLIC api answers the storefront reads (`api/api.php?r=<route>` saved as `api/<route>.json`).
//
// Output: "CAP mirror.<k>of<n>.json <i>/<m> <base64 of gzip>" lines of 6000 characters, then MIRROR_DONE. The job log API keeps
// 300 entries and drops the OLDEST lines once its answer passes about 1 MB, so the files are split into PART=k/n (file k, k+n,
// k+2n ... of the crawl): one run per part, each part a self-contained payload. Unpack every part's log together with:
//   node scripts/live-mirror.mjs --unpack <log of part 1> <log of part 2> ... <out-dir>
import { gzipSync, gunzipSync } from 'node:zlib'

if (process.argv[2] === '--unpack') {
  const { readFileSync, writeFileSync, mkdirSync } = await import('node:fs')
  const { join, dirname } = await import('node:path')
  const args = process.argv.slice(3), out = args.pop()
  if (!args.length || !out) { console.error('usage: live-mirror.mjs --unpack <log> [<log> ...] <out-dir>'); process.exit(2) }
  // every part is its own payload: complete it by its chunk numbers, check its hash, then write its files
  const text = args.map((f) => readFileSync(f, 'utf8')).join('\n')
  const { createHash } = await import('node:crypto')
  const sha = new Map([...text.matchAll(/MIRROR_PART (\S+) files \d+ bytes \d+ chunks \d+ sha256 ([0-9a-f]{64})/g)].map((m) => [m[1], m[2]]))
  const groups = new Map()
  for (const m of text.matchAll(/CAP mirror\.(\d+of\d+)\.json (\d+)\/(\d+) ([A-Za-z0-9+/=]+)/g)) {
    const g = groups.get(m[1]) || { n: Number(m[3]), parts: new Map() }; g.parts.set(Number(m[2]), m[4]); groups.set(m[1], g)
  }
  if (!groups.size) { console.error('no mirror chunks in the logs'); process.exit(1) }
  const want = Number([...groups.keys()][0].split('of')[1])
  for (let k = 1; k <= want; k++) if (!groups.has(k + 'of' + want)) { console.error('part ' + k + 'of' + want + ' is missing'); process.exit(1) }
  const bundles = []
  for (const [name, g] of groups) {
    for (let i = 1; i <= g.n; i++) if (!g.parts.has(i)) { console.error('part ' + name + ': missing chunk ' + i + '/' + g.n); process.exit(1) }
    const payload = Buffer.from([...Array(g.n)].map((_, i) => g.parts.get(i + 1)).join(''), 'base64')
    if (sha.has(name) && createHash('sha256').update(payload).digest('hex') !== sha.get(name)) { console.error('part ' + name + ': hash does not match'); process.exit(1) }
    bundles.push(JSON.parse(gunzipSync(payload).toString('utf8')))
  }
  const bundle = { at: bundles.map((b) => b.at).join(','), files: Object.assign({}, ...bundles.map((b) => b.files)) }
  let count = 0
  for (const [name, b64] of Object.entries(bundle.files)) {
    if (name.includes('..') || name.startsWith('/')) continue
    const f = join(out, name); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, Buffer.from(b64, 'base64')); count++
  }
  console.log(`unpacked ${count} files into ${out} (captured ${bundle.at})`)
  process.exit(0)
}

const B = process.env.BASE || 'https://www.sporta.com.kw'
const ROUTES = (process.env.ROUTES || 'products,stock,brands,slides,content,settings,topbar,promo,checkout_config,text_style,catalogue,categories,theme,site_content').split(',')
const files = {}
let bytes = 0
const get = async (path) => {
  const r = await fetch(B + path, { redirect: 'manual', headers: { 'user-agent': 'sporta-mirror/1 (read-only)' } })
  if (r.status !== 200) return null
  return Buffer.from(await r.arrayBuffer())
}
const keep = (name, buf) => { files[name] = buf.toString('base64'); bytes += buf.length }

const shell = await get('/')
if (!shell) { console.log('MIRROR_FAIL no shell'); process.exit(1) }
keep('index.html', shell)
const queue = [], seen = new Set()
const scan = (text) => {
  for (const m of text.matchAll(/(?:\/?assets\/|\.\/)([A-Za-z0-9_][A-Za-z0-9_.-]*?\.(?:js|css))/g)) {
    const n = m[1]; if (!seen.has(n)) { seen.add(n); queue.push(n) }
  }
}
const html = shell.toString('utf8')
scan(html)
// the add-ons the shell links (root files with a ?v= query)
for (const m of html.matchAll(/(?:href|src)="\/([A-Za-z0-9_.-]+\.(?:js|css))(?:\?[^"]*)?"/g)) {
  const buf = await get('/' + m[1]); if (buf) keep(m[1], buf)
}
while (queue.length) {
  const n = queue.shift()
  const buf = await get('/assets/' + n)
  if (!buf) continue
  keep('assets/' + n, buf)
  if (/\.js$/.test(n)) scan(buf.toString('utf8'))
}
for (const r of ROUTES) {
  const buf = await get('/api/api.php?r=' + encodeURIComponent(r))
  if (buf && /^\s*[[{]/.test(buf.toString('utf8', 0, 64))) keep('api/' + r + '.json', buf)
}
const [part, of] = (process.env.PART || '1/1').split('/').map(Number)
const mine = Object.fromEntries(Object.entries(files).filter((_, i) => i % of === part - 1))
const payload = gzipSync(Buffer.from(JSON.stringify({ at: new Date().toISOString(), base: B, files: mine }), 'utf8'), { level: 9 })
const { createHash } = await import('node:crypto')
const b64 = payload.toString('base64')
const n = Math.ceil(b64.length / 6000)
const name = part + 'of' + of
console.log(`MIRROR_PART ${name} files ${Object.keys(mine).length} bytes ${bytes} chunks ${n} sha256 ${createHash('sha256').update(payload).digest('hex')}`)
for (let i = 0; i < n; i++) console.log('CAP mirror.' + name + '.json ' + (i + 1) + '/' + n + ' ' + b64.slice(i * 6000, (i + 1) * 6000))
console.log(`MIRROR_DONE ${Object.keys(files).length} ${bytes}`)
