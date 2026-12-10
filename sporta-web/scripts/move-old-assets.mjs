#!/usr/bin/env node
// MOVE OLD ASSETS — one-shot job for the live web root (owner, 2026-12-10: "move").
//
// Moves the unreferenced files that scripts/old-files-inventory.mjs reported on the
// live server on 2026-12-10 (26 files: 25 hashed chunks of the 31 October build and
// fonts/OFL.txt) OUT of the web root, into /sporta/backups/old-assets-<stamp>/ with
// the same relative paths. Nothing is deleted. Two of the chunks carry a cost table
// (the probe's [cost_table] marker), which is why they are being taken off the web.
//
// SAFETY, IN ORDER.
//   1. Each file is checked before anything moves: it must exist, be a regular file
//      (not a symlink) and hash to the first 12 hex characters the probe printed.
//      A file that changed since the probe is skipped, never moved.
//   2. Only with --apply does anything move. Without it the job prints the plan.
//   3. The moved files are written to MANIFEST.txt in the backup folder with their
//      full SHA-256, size and mtime, so the move can be undone (--restore).
//   4. After the move the live site is read (GET only): /, /shop and /sw.js must
//      answer 200, the moved files must not be named by index.html or sw.js, and
//      each moved URL is reported with its status. A failed check exits 1 and
//      prints the restore command. Nothing is changed by a check.
//
// USAGE (on the VPS, one-shot compose job, /docker/sporta mounted rw as /sporta):
//   node move-old-assets.mjs                 plan only (nothing moves)
//   node move-old-assets.mjs --apply         move the verified files, then check the live site
//   node move-old-assets.mjs --restore <stamp>   move the files of a backup folder back
// Local tests: OLD_ASSETS_ROOT=<fake root> node move-old-assets.mjs --apply --no-live
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'

const ROOT = process.env.OLD_ASSETS_ROOT || '/sporta'
const SITE = path.join(ROOT, 'site')
const BACKUPS = path.join(ROOT, 'backups')
const ORIGIN = 'https://www.sporta.com.kw'
const argv = process.argv.slice(2)
const APPLY = argv.includes('--apply')
const LIVE = !argv.includes('--no-live')
const RESTORE = argv.includes('--restore') ? argv[argv.indexOf('--restore') + 1] : null

// [path under site/, first 12 hex of sha256, as scripts/old-files-inventory.mjs printed it on 2026-12-10]
const FILES = [
  ['assets/About-D7ZCeOoz.js', '4adfd7007494'],
  ['assets/AdminApp-CDOspmkB.js', '263cb04b9679'],
  ['assets/AssistantPanel-DjqVja05.js', 'fbd6c258936a'],
  ['assets/bidi-aEAFfM9w.js', '2d2f9386b716'],
  ['assets/Cart-BLnHVEcS.js', 'a2cf53bac57c'],
  ['assets/Checkout-11I7lE3k.js', '8617ea4263a4'],
  ['assets/checkout-BoiqMkmD.js', '6972c8ab57ee'],
  ['assets/CheckoutSteps-BABdRF-i.js', 'b00df475e62f'],
  ['assets/Contact-BxuY28eG.js', 'f0efcb9d5249'],
  ['assets/index-BpLmiM9Q.js', '38e6f1cd21ba'],
  ['assets/index-Btd5LtPi.css', 'a50774d2635e'],
  ['assets/Invoice-DTZ1zRYy.js', 'c8193aa0b277'],
  ['assets/LegalPage-_CHHeL79.js', '609892590cfb'],
  ['assets/NotFound-wMSwVkVv.js', '4208361d6265'],
  ['assets/PaymentResult-DRNyzEox.js', '60212e2f2eaf'],
  ['assets/Privacy-BK7xCL_U.js', '6e8ca9133315'],
  ['assets/ProductDetail-CzZ_Pvnj.js', '56a93945bd36'],
  ['assets/react-vendor-CMgvnOJB.js', '3f36bbb7b4c6'],
  ['assets/Returns-DrMRxpsJ.js', '83f538d8bd7c'],
  ['assets/Review-s7uRBuon.js', '7c9ee4ea6981'],
  ['assets/rolldown-runtime-QTnfLwEv.js', '5db5ba82eef0'],
  ['assets/Shop-CUyd8KOm.js', '297161d066a6'],
  ['assets/Terms-Cj7TWOu1.js', 'cf99912d6b98'],
  ['assets/TrackOrder-D_QTXVog.js', '8c651ce3f33c'],
  ['assets/Wishlist-C9LCVkKL.js', 'e9c8977ea373'],
  ['fonts/OFL.txt', '30811992c022'],
]

const sha256 = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex')

// Undo: move every file named in a backup folder's MANIFEST.txt back into site/.
function restore(stamp) {
  const dir = path.join(BACKUPS, 'old-assets-' + stamp)
  const lines = fs.readFileSync(path.join(dir, 'MANIFEST.txt'), 'utf8').split('\n').filter((l) => l.includes('  sha256='))
  let back = 0
  for (const line of lines) {
    const rel = line.split('  sha256=')[0]
    const from = path.join(dir, rel)
    const to = path.join(SITE, rel)
    if (fs.existsSync(to)) { console.log('RESTORE_SKIP ' + rel + ' already in site/'); continue }
    fs.mkdirSync(path.dirname(to), { recursive: true })
    fs.renameSync(from, to)
    back++
    console.log('RESTORED ' + rel)
  }
  console.log('RESTORE_DONE ' + back + ' file(s) back in site/ from ' + dir)
}

async function live(p) {
  const r = await fetch(ORIGIN + p, { redirect: 'manual', cache: 'no-store' })
  return { status: r.status, type: r.headers.get('content-type') || '', text: await r.text() }
}

async function main() {
  if (RESTORE) { restore(RESTORE); return }
  if (!fs.existsSync(path.join(SITE, 'index.html'))) { console.log('MOVE_FAIL ' + SITE + ' has no index.html: wrong mount'); process.exit(1) }

  const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z'
  const dest = path.join(BACKUPS, 'old-assets-' + stamp)
  const verified = []
  const skipped = []
  for (const [rel, sha12] of FILES) {
    const src = path.join(SITE, rel)
    let st
    try { st = fs.lstatSync(src) } catch { skipped.push([rel, 'not found']); continue }
    if (!st.isFile()) { skipped.push([rel, 'not a regular file']); continue }
    const full = sha256(src)
    if (full.slice(0, 12) !== sha12) { skipped.push([rel, 'changed since the probe (now ' + full.slice(0, 12) + ')']); continue }
    verified.push({ rel, src, dst: path.join(dest, rel), size: st.size, mtime: st.mtime.toISOString(), full })
  }
  console.log('MOVE_PLAN listed=' + FILES.length + ' verified=' + verified.length + ' skipped=' + skipped.length + ' backup=' + dest)
  for (const [rel, why] of skipped) console.log('SKIP ' + rel + ' ' + why)
  if (!APPLY) { console.log('MOVE_PLAN_ONLY nothing moved; run with --apply'); return }

  fs.mkdirSync(dest, { recursive: true })
  const manifest = []
  for (const f of verified) {
    fs.mkdirSync(path.dirname(f.dst), { recursive: true })
    fs.renameSync(f.src, f.dst)
    manifest.push(f.rel + '  sha256=' + f.full + '  bytes=' + f.size + '  mtime=' + f.mtime)
    console.log('MOVED ' + f.rel)
  }
  fs.writeFileSync(path.join(dest, 'MANIFEST.txt'),
    'Moved out of site/ by scripts/move-old-assets.mjs (owner: "move"). Undo: node move-old-assets.mjs --restore ' + stamp + '\n' + manifest.join('\n') + '\n')
  console.log('MOVE_DONE ' + verified.length + ' file(s) moved to ' + dest)

  if (!LIVE) { console.log('LIVE_SKIPPED --no-live'); return }
  let failed = false
  const home = await live('/')
  const shop = await live('/shop')
  const sw = await live('/sw.js')
  console.log('LIVE / ' + home.status + ' · /shop ' + shop.status + ' · /sw.js ' + sw.status)
  if (home.status !== 200 || shop.status !== 200 || sw.status !== 200) failed = true
  const named = verified.filter((f) => home.text.includes(f.rel) || sw.text.includes(f.rel)).map((f) => f.rel)
  console.log('LIVE moved files named by index.html or sw.js: ' + named.length + (named.length ? ' ' + named.join(' ') : ''))
  if (named.length) failed = true
  for (const f of verified) {
    const r = await live('/' + f.rel)
    console.log('LIVE /' + f.rel + ' ' + r.status + ' ' + r.type)
  }
  if (failed) {
    console.log('MOVE_CHECK_FAILED: the live site did not answer as expected. Undo: node move-old-assets.mjs --restore ' + stamp)
    process.exitCode = 1
    return
  }
  console.log('MOVE_OK ' + verified.length + ' moved · live checks passed · undo: node move-old-assets.mjs --restore ' + stamp)
}

main().catch((err) => { console.log('MOVE_FAIL ' + (err && err.message ? err.message : err)); process.exitCode = 1 })
