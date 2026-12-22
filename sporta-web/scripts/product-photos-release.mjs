#!/usr/bin/env node
// PRODUCT PHOTOS RELEASE - swaps named product photographs (and their small card copies) in the media mount, with a backup and an undo.
//
// The photographs live in /docker/sporta/private/media/products (served as /images/products/), which vps-deploy.mjs never writes: it holds the
// owner's own pictures. A set of replacements is a folder ops/product-photos/<set>/ with a manifest.json that names, for every file, the
// sha-256 it replaces ("was") and the sha-256 it becomes ("now"). Run on the VPS as a one-shot job, /docker/sporta mounted at /sporta:
//
//   MODE=plan  (default, read-only): each file of the set against the live folder.
//   MODE=apply CONFIRM=<full commit sha>: back up, read the backup back, write (temporary name, then rename), verify; any failure puts the
//              files already written back.
//   MODE=undo  BACKUP=<folder name under backups> CONFIRM=<the same name>: put the backed-up files back.
//
// REFUSES everything when one live file is neither "was" nor "now": somebody uploaded a new photograph since the set was made, and a set built on
// the old one must not overwrite it. Only names in the manifest are ever read or written; a photograph is never deleted.
import { createHash } from 'node:crypto'
import { chmodSync, chownSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const env = process.env
const MEDIA = env.PHOTOS_MEDIA || '/sporta/private/media/products'
const SET = env.SET || ''
const SRC = env.PHOTOS_SRC || '/work/sporta-web/ops/product-photos'
const BACKUPS = env.PHOTOS_BACKUPS || '/sporta/backups'
const MODE = env.MODE || 'plan'
const REF = env.REF || ''
const NAME = /^(responsive\/)?[a-z0-9][a-z0-9-]*\.(jpg|jpeg|png|webp)$/
const sha = (f) => createHash('sha256').update(readFileSync(f)).digest('hex')
const fail = (m) => { console.log('PHOTOS_FAIL ' + m); process.exit(1) }

if (!['plan', 'apply', 'undo'].includes(MODE)) fail(`unknown MODE ${MODE}`)
if (!/^[a-z0-9-]+$/.test(SET)) fail('SET names the folder under ops/product-photos')
if (!existsSync(MEDIA)) fail(`no media folder at ${MEDIA}`)
if (!existsSync(join(SRC, SET, 'manifest.json'))) fail(`no manifest for set ${SET}`)
if (MODE === 'apply' && (!/^[0-9a-f]{40}$/.test(REF) || env.CONFIRM !== REF)) fail('apply needs CONFIRM equal to the full commit sha')

const files = JSON.parse(readFileSync(join(SRC, SET, 'manifest.json'), 'utf8')).files
if (!Array.isArray(files) || !files.length) fail('the manifest names no files')
for (const f of files) {
  if (!NAME.test(f.path) || !/^[0-9a-f]{64}$/.test(f.was) || !/^[0-9a-f]{64}$/.test(f.now)) fail(`bad manifest row ${f.path}`)
}
// the photograph first, its copies after it: make-image-variants.mjs remakes a copy that is OLDER than its original
const rows = [...files].sort((a, b) => Number(a.path.startsWith('responsive/')) - Number(b.path.startsWith('responsive/')) || a.path.localeCompare(b.path))
  .map((f) => ({ ...f, to: join(MEDIA, f.path) }))

/** Put `from` at `to` under the replaced file's owner and mode; the web server can never send a half-written file. */
function put(from, to, want) {
  const ref = statSync(to)
  const tmp = to.replace(/([^/]+)$/, '.$1.new')
  copyFileSync(from, tmp)
  chmodSync(tmp, ref.mode & 0o777)
  chownSync(tmp, ref.uid, ref.gid)
  renameSync(tmp, to)
  if (sha(to) !== want) throw new Error(`${to} does not match after the copy`)
}

for (const r of rows) {
  if (!existsSync(r.to)) fail(`${r.path} is not in the live folder: nothing was changed`)
  const live = sha(r.to)
  r.state = live === r.now ? 'new' : live === r.was ? 'old' : 'other'
  r.liveBytes = statSync(r.to).size
}

if (MODE === 'undo') {
  if (!/^product-photos-[0-9A-Za-z-]+$/.test(env.BACKUP || '') || env.CONFIRM !== env.BACKUP) fail('undo needs BACKUP and CONFIRM, both the backup folder name')
  const dir = join(BACKUPS, env.BACKUP)
  const kept = rows.filter((r) => existsSync(join(dir, r.path)))       // what that run replaced
  if (!kept.length) fail(`no files of this set in ${dir}: nothing was changed`)
  for (const r of kept) if (sha(join(dir, r.path)) !== r.was) fail(`the backup of ${r.path} is not the photograph the set replaced: nothing was changed`)
  const since = kept.filter((r) => r.state === 'other')
  if (since.length) fail(`replaced by somebody since: ${since.map((r) => r.path).join(' ')}: nothing was changed`)
  const back = kept.filter((r) => r.state === 'new')
  for (const r of back) put(join(dir, r.path), r.to, r.was)
  console.log(`PHOTOS_UNDONE ${back.length} files put back from ${dir}`)
  process.exit(0)
}

for (const r of rows) {
  r.from = join(SRC, SET, r.path)
  if (!existsSync(r.from) || sha(r.from) !== r.now) fail(`the set's own ${r.path} does not match its manifest: nothing was changed`)
  console.log(`${{ old: 'replace', new: 'same', other: 'REFUSED' }[r.state]} ${r.path} ${r.liveBytes} -> ${statSync(r.from).size}`)
}
const other = rows.filter((r) => r.state === 'other')
if (other.length) fail(`${other.length} live file(s) are not the photograph this set was made from: ${other.map((r) => r.path).join(' ')}: nothing was changed`)
const todo = rows.filter((r) => r.state === 'old')
console.log(`${rows.length} files: ${todo.length} to replace, ${rows.length - todo.length} already in place`)
if (MODE === 'plan') { console.log('PHOTOS_PLAN_OK nothing was changed'); process.exit(0) }
if (!todo.length) { console.log('PHOTOS_OK nothing to do'); process.exit(0) }

const name = `product-photos-${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')}-${REF.slice(0, 7)}`
const backup = join(BACKUPS, name)
mkdirSync(join(backup, 'responsive'), { recursive: true, mode: 0o700 })
for (const r of todo) {
  copyFileSync(r.to, join(backup, r.path))
  if (sha(join(backup, r.path)) !== r.was) fail(`the backup of ${r.path} does not match: nothing was changed`)
}
writeFileSync(join(backup, 'MANIFEST.txt'), todo.map((r) => `${r.was} ${r.path}`).join('\n') + '\n')
console.log(`backup ${backup}: ${todo.length} files, read back`)

const done = []
try {
  for (const r of todo) { done.push(r); put(r.from, r.to, r.now) }
} catch (e) {
  for (const r of done) { rmSync(r.to.replace(/([^/]+)$/, '.$1.new'), { force: true, recursive: true }); if (sha(r.to) !== r.was) put(join(backup, r.path), r.to, r.was) }
  fail(`${e.message}; the ${done.length} file(s) touched were put back`)
}
console.log(`PHOTOS_OK ${todo.length} files replaced. Undo: MODE=undo SET=${SET} BACKUP=${name} CONFIRM=${name}`)
