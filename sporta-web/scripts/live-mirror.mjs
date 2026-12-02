// READ-ONLY mirror of the live compiled client, for the real-app suites (scripts/lib/add-to-cart-ux-live.mjs reads it from
// SPORTA_LIVE_CAPTURE, default scratchpad/scan-words/live). A fresh session container has no copy, and every suite that proves
// an add-on on the real compiled storefront or /backends SKIPs without one.
//
// Runs on the VPS (node:24-alpine, fetch only, GET only, no cookie, no sign-in): the shell `/` (index.html), every `/assets/*`
// file reachable from it (the Vite chunk names found in each file are followed until nothing new turns up), the add-on files
// the shell links, and the PUBLIC api answers the storefront reads (`api/api.php?r=<route>` saved as `api/<route>.json`).
//
// Output: "CAP mirror.json <i>/<n> <base64 of gzip>" lines of 6000 characters (the Hostinger job log keeps 300 entries), then
// MIRROR_DONE <files> <bytes>. Unpack with:  node scripts/live-mirror.mjs --unpack <log> [<log of the next CHUNKS range> ...] <out-dir>
import { gzipSync, gunzipSync } from 'node:zlib'

if (process.argv[2] === '--unpack') {
  const { readFileSync, writeFileSync, mkdirSync } = await import('node:fs')
  const { join, dirname } = await import('node:path')
  const args = process.argv.slice(3), out = args.pop()
  if (!args.length || !out) { console.error('usage: live-mirror.mjs --unpack <log> [<log> ...] <out-dir>'); process.exit(2) }
  // several logs (one per CHUNKS range) are joined only when every run printed the same payload hash
  const text = args.map((f) => readFileSync(f, 'utf8')).join('\n')
  const shas = new Set([...text.matchAll(/MIRROR_FILES \d+ bytes \d+ chunks \d+ sha256 ([0-9a-f]{64})/g)].map((m) => m[1]))
  if (shas.size > 1) { console.error('the logs are from different payloads: ' + [...shas].join(' ')); process.exit(1) }
  const parts = new Map(); let n = 0
  for (const m of text.matchAll(/CAP mirror\.json (\d+)\/(\d+) ([A-Za-z0-9+/=]+)/g)) { n = Number(m[2]); parts.set(Number(m[1]), m[3]) }
  if (!n) { console.error('no mirror chunks in the logs'); process.exit(1) }
  for (let i = 1; i <= n; i++) if (!parts.has(i)) { console.error('missing chunk ' + i + '/' + n); process.exit(1) }
  const payload = Buffer.from([...Array(n)].map((_, i) => parts.get(i + 1)).join(''), 'base64')
  const { createHash } = await import('node:crypto')
  if (shas.size === 1 && createHash('sha256').update(payload).digest('hex') !== [...shas][0]) { console.error('payload hash does not match'); process.exit(1) }
  const bundle = JSON.parse(gunzipSync(payload).toString('utf8'))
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
// The job log API also drops the OLDEST lines once the answer passes about 1 MB, so a large mirror is read in parts:
// CHUNKS=1-100 in one run, CHUNKS=101-207 in the next. The payload is deterministic (the date only, files in fetch order,
// gzip level 9), and every run prints its sha256, so two runs can be joined only when they printed the same one.
const payload = gzipSync(Buffer.from(JSON.stringify({ at: new Date().toISOString().slice(0, 10), base: B, files }), 'utf8'), { level: 9 })
const { createHash } = await import('node:crypto')
const b64 = payload.toString('base64')
const n = Math.ceil(b64.length / 6000)
const [lo, hi] = (process.env.CHUNKS || '1-' + n).split('-').map(Number)
console.log(`MIRROR_FILES ${Object.keys(files).length} bytes ${bytes} chunks ${n} sha256 ${createHash('sha256').update(payload).digest('hex')}`)
for (let i = Math.max(0, lo - 1); i < Math.min(n, hi); i++) console.log('CAP mirror.json ' + (i + 1) + '/' + n + ' ' + b64.slice(i * 6000, (i + 1) * 6000))
console.log(`MIRROR_DONE ${Object.keys(files).length} ${bytes}`)
