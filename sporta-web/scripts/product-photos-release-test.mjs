#!/usr/bin/env node
// PRODUCT PHOTOS RELEASE - the swap tool against a copy of a media folder in a temporary directory, and the shipped sets themselves.
//   npm run test:product-photos-release      (no rig, no browser, no network)
import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inspect, displayed } from './make-image-variants.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const TOOL = join(HERE, 'product-photos-release.mjs')
const SETS = join(HERE, '..', 'ops', 'product-photos')
const sha = (b) => createHash('sha256').update(b).digest('hex')
let ok = 0, bad = 0
const check = (name, pass, got = '') => { pass ? ok++ : bad++; console.log(`${pass ? '  ok  ' : '  FAIL'} ${name}${pass ? '' : '  ' + got}`) }

console.log('\nThe shipped sets')
for (const set of readdirSync(SETS)) {
  const dir = join(SETS, set)
  const { files } = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))
  check(`${set}: every file matches its manifest`, files.every((f) => existsSync(join(dir, f.path)) && sha(readFileSync(join(dir, f.path))) === f.now))
  const onDisk = [...readdirSync(dir).filter((f) => /\.(jpe?g|png|webp)$/.test(f)), ...readdirSync(join(dir, 'responsive')).map((f) => 'responsive/' + f)].sort()
  check(`${set}: nothing in the folder is missing from the manifest`, JSON.stringify(onDisk) === JSON.stringify(files.map((f) => f.path).sort()), onDisk.join(' '))
  const size = (p) => { const i = inspect(readFileSync(join(dir, p))); return { ...displayed(i), kind: i.kind } }
  for (const f of files.filter((x) => !x.path.startsWith('responsive/'))) {
    const s = size(f.path), stem = f.path.replace(/\.\w+$/, '')
    const copies = files.filter((x) => new RegExp(`^responsive/${stem}-\\d+\\.webp$`).test(x.path))
    check(`${stem}: the extension says what the bytes are`, s.kind === 'jpeg' && /\.jpe?g$/.test(f.path), s.kind)
    check(`${stem}: ${copies.length} copies, each as wide as its name says and the same shape as the photo`, copies.length >= 2 && copies.every((c) => { const w = Number(/-(\d+)\.webp$/.exec(c.path)[1]), z = size(c.path); return z.kind === 'webp' && z.w === w && Math.abs(z.h - w * s.h / s.w) <= 1 }))
    check(`${stem}: a photo is under 300 kB and each copy under 80 kB`, statSync(join(dir, f.path)).size < 300 * 1024 && copies.every((c) => statSync(join(dir, c.path)).size < 80 * 1024))
  }
}

console.log('\nThe tool')
const T = mkdtempSync(join(tmpdir(), 'photos-release-'))
const REF = 'a'.repeat(40)
const OLD = { 'a-shirt.jpg': 'old photo', 'responsive/a-shirt-320.webp': 'old 320', 'responsive/a-shirt-640.webp': 'old 640' }
const NEW = { 'a-shirt.jpg': 'new photo!', 'responsive/a-shirt-320.webp': 'new 320!', 'responsive/a-shirt-640.webp': 'new 640!' }
const setup = () => {
  rmSync(join(T, 'm'), { recursive: true, force: true }); rmSync(join(T, 'b'), { recursive: true, force: true }); rmSync(join(T, 's'), { recursive: true, force: true })
  for (const d of ['m/responsive', 'b', 's/set-1/responsive']) mkdirSync(join(T, d), { recursive: true })
  for (const [p, c] of Object.entries(OLD)) writeFileSync(join(T, 'm', p), c)
  chmodSync(join(T, 'm', 'a-shirt.jpg'), 0o640)
  writeFileSync(join(T, 'm', 'other.jpg'), 'the owner\'s other photo')
  for (const [p, c] of Object.entries(NEW)) writeFileSync(join(T, 's/set-1', p), c)
  writeFileSync(join(T, 's/set-1/manifest.json'), JSON.stringify({ files: Object.keys(OLD).map((p) => ({ path: p, was: sha(OLD[p]), now: sha(NEW[p]) })) }))
}
const tree = () => execFileSync('sh', ['-c', 'cd "$0" && find . -type f | sort | xargs sha256sum', join(T, 'm')], { encoding: 'utf8' })
const run = (env, tool = TOOL) => { const r = spawnSync(process.execPath, [tool], { encoding: 'utf8', env: { PATH: process.env.PATH, PHOTOS_MEDIA: join(T, 'm'), PHOTOS_SRC: join(T, 's'), PHOTOS_BACKUPS: join(T, 'b'), SET: 'set-1', REF, ...env } }); return { code: r.status, out: r.stdout + r.stderr } }
const live = (p) => readFileSync(join(T, 'm', p), 'utf8')

setup(); const before = tree()
let r = run({})
check('plan reads only: nothing changed, no backup made', r.code === 0 && /PHOTOS_PLAN_OK/.test(r.out) && tree() === before && !readdirSync(join(T, 'b')).length, r.out)
r = run({ MODE: 'apply' }); check('apply without the confirmation is refused', r.code === 1 && tree() === before, r.out)
r = run({ MODE: 'apply', CONFIRM: 'b'.repeat(40) }); check('apply with another commit as confirmation is refused', r.code === 1 && tree() === before, r.out)

writeFileSync(join(T, 'm', 'responsive/a-shirt-640.webp'), 'somebody uploaded this'); const changed = tree()
r = run({ MODE: 'apply', CONFIRM: REF })
check('a live photo that is not the one the set was made from stops the whole run', r.code === 1 && /REFUSED responsive\/a-shirt-640/.test(r.out) && tree() === changed && !readdirSync(join(T, 'b')).length, r.out)
const src = readFileSync(TOOL, 'utf8'), cut = src.replace('if (other.length) fail(', 'if (false) fail(')
const mutant = join(T, 'mutant.mjs'); writeFileSync(mutant, cut)
r = run({ MODE: 'apply', CONFIRM: REF }, mutant)
check('MUTANT without that rule swaps the rest of the set around the new upload', cut !== src && tree() !== changed, r.out)

setup(); writeFileSync(join(T, 's/set-1/a-shirt.jpg'), 'tampered')
r = run({ MODE: 'apply', CONFIRM: REF }); check('a set whose own file does not match its manifest is refused', r.code === 1 && tree() === before, r.out)
setup(); mkdirSync(join(T, 'm/responsive/.a-shirt-640.webp.new'))
r = run({ MODE: 'apply', CONFIRM: REF }); check('a failure half way puts the files already written back', r.code === 1 && /put back/.test(r.out) && tree() === before, r.out)

setup(); r = run({ MODE: 'apply', CONFIRM: REF })
const name = readdirSync(join(T, 'b'))[0] || ''
check('apply replaces the three files', r.code === 0 && /PHOTOS_OK 3 files/.test(r.out) && Object.entries(NEW).every(([p, c]) => live(p) === c), r.out)
check('the replaced files are in the backup', Object.entries(OLD).every(([p, c]) => readFileSync(join(T, 'b', name, p), 'utf8') === c))
check('the file keeps its mode, other photos are untouched, no temporary file is left', (statSync(join(T, 'm/a-shirt.jpg')).mode & 0o777) === 0o640 && live('other.jpg') === 'the owner\'s other photo' && !readdirSync(join(T, 'm')).concat(readdirSync(join(T, 'm/responsive'))).some((f) => f.startsWith('.')))
check('no copy is older than its photo (the copy maker would remake it)', ['320', '640'].every((w) => statSync(join(T, `m/responsive/a-shirt-${w}.webp`)).mtimeMs >= statSync(join(T, 'm/a-shirt.jpg')).mtimeMs))
const after = tree(); r = run({ MODE: 'apply', CONFIRM: REF }); check('a second run changes nothing', r.code === 0 && /nothing to do/.test(r.out) && tree() === after && readdirSync(join(T, 'b')).length === 1, r.out)
r = run({ MODE: 'undo', BACKUP: name }); check('undo without its confirmation is refused', r.code === 1 && tree() === after, r.out)
cpSync(join(T, 'm/a-shirt.jpg'), join(T, 'keep')); writeFileSync(join(T, 'm/a-shirt.jpg'), 'uploaded after the swap')
r = run({ MODE: 'undo', BACKUP: name, CONFIRM: name }); check('undo leaves a photo that was replaced since, and changes nothing', r.code === 1 && live('a-shirt.jpg') === 'uploaded after the swap' && live('responsive/a-shirt-320.webp') === 'new 320!', r.out)
cpSync(join(T, 'keep'), join(T, 'm/a-shirt.jpg'))
r = run({ MODE: 'undo', BACKUP: name, CONFIRM: name }); check('undo puts the old photos back', r.code === 0 && /PHOTOS_UNDONE 3/.test(r.out) && Object.entries(OLD).every(([p, c]) => live(p) === c), r.out)

rmSync(T, { recursive: true, force: true })
console.log(`\n${ok} passed, ${bad} failed`)
process.exit(bad ? 1 : 0)
