// READ-ONLY CAPTURE of the LIVE api/ source (owner, 2026-12-09: the accounts API release needs an exact picture of the live files;
// the baseline record in ops/release/live-baseline.json is out of date, and a snapshot built from it would roll newer live files back).
//
//   Capture (on the VPS, one-shot job, /docker/sporta mounted read-only at /sporta):
//     node sporta-web/scripts/api-source-capture.mjs
//     prints, for every regular file directly in /sporta/site/api:  FILE <name> bytes <n> sha256 <hex> chunks <k>
//     and then  CAP <name> <i>/<k> <base64 of gzip>  lines of 6000 characters, then CAPTURE_DONE.
//   Unpack (on the workstation, from the saved job log):
//     node scripts/api-source-capture.mjs --unpack <log> [<log> ...] <out-dir>
//     every file is rebuilt from its chunks and its sha256 and size are checked before it is written.
//
// Nothing is written on the server and nothing is sent anywhere: the job only reads the directory and prints.
import { gzipSync, gunzipSync } from 'node:zlib'

const CHUNK = 6000

if (process.argv[2] === '--unpack') {
  const { readFileSync, writeFileSync, mkdirSync } = await import('node:fs')
  const { join } = await import('node:path')
  const { createHash } = await import('node:crypto')
  const args = process.argv.slice(3)
  const out = args.pop()
  if (!args.length || !out) { console.error('usage: api-source-capture.mjs --unpack <log> [<log> ...] <out-dir>'); process.exit(2) }
  const text = args.map((f) => readFileSync(f, 'utf8')).join('\n')
  const files = new Map()
  for (const m of text.matchAll(/^FILE (\S+) bytes (\d+) sha256 ([0-9a-f]{64}) chunks (\d+)$/gm)) {
    files.set(m[1], { bytes: Number(m[2]), sha: m[3], chunks: Number(m[4]), parts: new Map() })
  }
  for (const m of text.matchAll(/^CAP (\S+) (\d+)\/(\d+) ([A-Za-z0-9+/=]+)$/gm)) {
    const f = files.get(m[1])
    if (f) f.parts.set(Number(m[2]), m[4])
  }
  if (!files.size) { console.error('no FILE lines in the logs'); process.exit(1) }
  mkdirSync(out, { recursive: true })
  let bad = 0
  for (const [name, f] of [...files.entries()].sort()) {
    const missing = []
    for (let i = 1; i <= f.chunks; i++) if (!f.parts.has(i)) missing.push(i)
    if (missing.length) { console.error(`MISSING ${name}: chunks ${missing.join(',')}`); bad++; continue }
    const gz = Buffer.from([...Array(f.chunks).keys()].map((i) => f.parts.get(i + 1)).join(''), 'base64')
    const buf = gunzipSync(gz)
    const sha = createHash('sha256').update(buf).digest('hex')
    if (buf.length !== f.bytes || sha !== f.sha) { console.error(`CHECK FAILED ${name}: bytes ${buf.length}/${f.bytes} sha ${sha === f.sha ? 'ok' : 'differs'}`); bad++; continue }
    writeFileSync(join(out, name), buf)
  }
  console.log(`unpacked ${files.size - bad} of ${files.size} files into ${out}`)
  process.exit(bad ? 1 : 0)
}

const { readdirSync, readFileSync, statSync } = await import('node:fs')
const { createHash } = await import('node:crypto')
const DIR = process.env.CAPTURE_DIR || '/sporta/site/api'
const names = readdirSync(DIR).filter((n) => statSync(DIR + '/' + n).isFile()).sort()
for (const name of names) {
  const buf = readFileSync(DIR + '/' + name)
  const b64 = gzipSync(buf).toString('base64')
  const chunks = []
  for (let i = 0; i < b64.length; i += CHUNK) chunks.push(b64.slice(i, i + CHUNK))
  const sha = createHash('sha256').update(buf).digest('hex')
  console.log(`FILE ${name} bytes ${buf.length} sha256 ${sha} chunks ${chunks.length}`)
  chunks.forEach((c, i) => console.log(`CAP ${name} ${i + 1}/${chunks.length} ${c}`))
}
console.log(`CAPTURE_DONE files ${names.length}`)
