#!/usr/bin/env node
// CATEGORY ART RELEASE - the shipped artwork in /cats, which the web server serves from the media mount, not from the site folder.
//
// vps-deploy.mjs never writes there (it holds the owner's own photographs), so the designed artwork (art-*.jpg / .webp) needs this.
// Run on the VPS as a one-shot job with /docker/sporta mounted at /sporta, from a tarball of a pushed commit:
//
//   MODE=plan  (default, read-only): every art file in the release against the media folder; other files there are listed, never touched.
//   MODE=apply CONFIRM=<full commit sha>: back up every art file that will change to /sporta/backups/, read the backup back, then copy
//             (written to a temporary name and renamed), keeping the replaced file's owner and mode, and verify every file by sha-256.
//
// Only names that match art-<name>.{jpg,webp} are ever written. An owner photograph (<id>.jpg) is never read into the release or changed.
import { createHash } from 'node:crypto'
import { chownSync, chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const MEDIA = process.env.CATS_MEDIA || '/sporta/private/media/cats'
const SRC = process.env.CATS_SRC || '/work/sporta-web/public/cats'
const MODE = process.env.MODE || 'plan'
const REF = process.env.REF || ''
const ART = /^art-[a-z-]+\.(jpg|webp)$/
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex')
const fail = (m) => { console.log('CATS_FAIL ' + m); process.exit(1) }

if (!existsSync(MEDIA)) fail(`no media folder at ${MEDIA}`)
if (!existsSync(SRC)) fail(`no release artwork at ${SRC}`)
if (!['plan', 'apply'].includes(MODE)) fail(`unknown MODE ${MODE}`)
if (MODE === 'apply' && (!/^[0-9a-f]{40}$/.test(REF) || process.env.CONFIRM !== REF)) fail('apply needs CONFIRM equal to the full commit sha')

const plan = []
for (const dir of ['desktop', 'mobile']) {
  if (!existsSync(join(MEDIA, dir))) fail(`no ${dir} folder in the media mount`)
  for (const name of readdirSync(join(SRC, dir)).filter((n) => ART.test(n)).sort()) {
    const from = join(SRC, dir, name), to = join(MEDIA, dir, name)
    const has = existsSync(to)
    const state = !has ? 'new' : sha(from) === sha(to) ? 'same' : 'changed'
    plan.push({ rel: `${dir}/${name}`, from, to, state, liveBytes: has ? statSync(to).size : 0, bytes: statSync(from).size })
  }
  const other = readdirSync(join(MEDIA, dir)).filter((n) => !ART.test(n))
  console.log(`${dir}: ${other.length} other files left alone: ${other.join(' ')}`)
}
const todo = plan.filter((p) => p.state !== 'same')
for (const p of todo) console.log(`${p.state} ${p.rel} ${p.liveBytes} -> ${p.bytes}`)
console.log(`${plan.length} art files: ${plan.filter((p) => p.state === 'same').length} same, ${plan.filter((p) => p.state === 'changed').length} changed, ${plan.filter((p) => p.state === 'new').length} new`)
if (MODE === 'plan') { console.log('CATS_PLAN_OK nothing was changed'); process.exit(0) }
if (!todo.length) { console.log('CATS_OK nothing to do'); process.exit(0) }

const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
const backup = `${process.env.CATS_BACKUPS || '/sporta/backups'}/cats-art-${stamp}-${REF.slice(0, 7)}`
mkdirSync(join(backup, 'desktop'), { recursive: true, mode: 0o700 })
mkdirSync(join(backup, 'mobile'), { recursive: true, mode: 0o700 })
for (const p of todo.filter((x) => x.state === 'changed')) {
  const b = join(backup, p.rel)
  copyFileSync(p.to, b)
  if (sha(b) !== sha(p.to)) fail(`backup of ${p.rel} does not match`)
}
writeFileSync(join(backup, 'MANIFEST.txt'), todo.map((p) => `${p.state} ${p.rel}`).join('\n') + '\n')
console.log(`backup ${backup}: ${todo.filter((x) => x.state === 'changed').length} files`)
for (const p of todo) {
  const ref = p.state === 'changed' ? statSync(p.to) : statSync(join(MEDIA, p.rel.split('/')[0]))
  const tmp = p.to + '.new'
  copyFileSync(p.from, tmp)
  chmodSync(tmp, p.state === 'changed' ? ref.mode & 0o777 : 0o644)
  chownSync(tmp, ref.uid, ref.gid)
  renameSync(tmp, p.to)
  if (sha(p.to) !== sha(p.from)) fail(`${p.rel} does not match after copy`)
}
console.log(`CATS_OK ${todo.length} files written. Undo: copy ${backup}/<dir>/<file> back, and delete the files the manifest lists as new.`)
