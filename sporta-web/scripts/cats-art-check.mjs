#!/usr/bin/env node
// CATEGORY ART CHECK - read-only, on the VPS with /docker/sporta mounted read-only at /sporta, from a tarball of the released commit.
// Lists the artwork backups and compares what the LIVE SITE serves for every art file with the released bytes (GET only).
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, existsSync } from 'node:fs'

const SRC = '/work/sporta-web/public/cats'
const sha = (b) => createHash('sha256').update(b).digest('hex')
const backups = existsSync('/sporta/backups') ? readdirSync('/sporta/backups').filter((n) => n.startsWith('cats-art-')) : []
for (const b of backups) {
  const n = ['desktop', 'mobile'].reduce((t, d) => t + readdirSync('/sporta/backups/' + b + '/' + d).length, 0)
  console.log('backup ' + b + ': ' + n + ' files')
}
let same = 0
const bad = []
for (const d of ['desktop', 'mobile']) {
  for (const f of readdirSync(SRC + '/' + d).filter((x) => x.startsWith('art-'))) {
    const r = await fetch('https://www.sporta.com.kw/cats/' + d + '/' + f, { headers: { 'cache-control': 'no-cache' } })
    const live = Buffer.from(await r.arrayBuffer())
    if (r.status === 200 && sha(live) === sha(readFileSync(SRC + '/' + d + '/' + f))) same++
    else bad.push(d + '/' + f + ' ' + r.status + ' ' + live.length)
  }
}
console.log('live equals release: ' + same + ' files; different: ' + bad.length + (bad.length ? ' ' + bad.slice(0, 8).join(' | ') : ''))
console.log(bad.length ? 'CATS_CHECK_DIFF' : 'CATS_CHECK_OK')
