#!/usr/bin/env node
// CALL LOG API, PATCHED IN PLACE ON THE LIVE SERVER (owner, 2026-12-31: "update api").
//
// Why not a release. The live api/ is a mix of snapshots that match no commit (see ops/release/live-baseline.json and the
// 2026-12-31 plan: a whole-file release from HEAD would replace 12 live files and shrink assistant-faq.php by about 20 kB).
// So this copies ONLY the call log into the live bytes: one new file (calls.php, not served: it is an include) and two
// insertions in the live admin.php. Each insertion's old text MUST occur exactly once in the live file, or the run stops
// before anything is written. The same method as scripts/invoice-api-inplace.mjs.
//
// Modes (the job runs this from the downloaded tarball of a pushed commit):
//   plan   --live /sporta/site/api --src <repo root>                 read-only: prints every check, writes nothing
//   apply  --live /sporta/site/api --src <repo root> --backup DIR   backs up admin.php, writes, php -l, restores on failure
//   undo   --live /sporta/site/api --backup DIR                     puts the backed-up admin.php back, removes calls.php if this run added it
//
// The routes are admin-only and sit after the admin gate. The write guards (X-Sporta-Admin, JSON, Sec-Fetch-Site) are the
// ones the CRM uses. The call table is created by the migration set `calls` (applied 2026-12-31), not by this run.
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync, rmSync, renameSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

const args = process.argv.slice(2)
const mode = args[0]
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined }
const LIVE = flag('--live') || '/sporta/site/api'
const SRC = flag('--src')
const BACKUP = flag('--backup')

const BLOCK_START = '// ------------------------------------------------------- call log\n'
const BLOCK_END = '// ------------------------------------------------------ customer profiles\n'
// Anchor 1: the line the block goes in front of. Anchor 2: the activity list's last CRM entry, a new line after it.
const ANCHOR_BLOCK = BLOCK_END
const ANCHOR_ACTIVITY = "'crm_save', 'crm_create', 'crm_note',\n"
const ACTIVITY_NEW = "'crm_save', 'crm_create', 'crm_note',\n    'call_save', 'call_done',\n"

function count(hay, needle) {
  let n = 0, i = 0
  while ((i = hay.indexOf(needle, i)) >= 0) { n++; i += needle.length }
  return n
}

function sourceBlock(repoAdmin) {
  const a = repoAdmin.indexOf(BLOCK_START)
  const b = repoAdmin.indexOf(BLOCK_END)
  if (a < 0 || b < 0 || b < a || count(repoAdmin, BLOCK_START) !== 1 || count(repoAdmin, BLOCK_END) !== 1) {
    throw new Error('the repo admin.php does not hold the call-log block exactly once')
  }
  return repoAdmin.slice(a, b)
}

function check(live, repoAdmin) {
  const problems = []
  const liveAdmin = readFileSync(join(LIVE, 'admin.php'), 'utf8')
  if (count(liveAdmin, ANCHOR_BLOCK) !== 1) problems.push(`live admin.php: the block anchor occurs ${count(liveAdmin, ANCHOR_BLOCK)} times, need 1`)
  if (count(liveAdmin, ANCHOR_ACTIVITY) !== 1) problems.push(`live admin.php: the activity anchor occurs ${count(liveAdmin, ANCHOR_ACTIVITY)} times, need 1`)
  if (liveAdmin.includes("'call_list'")) problems.push('live admin.php already has the call routes')
  const block = sourceBlock(repoAdmin)
  const callsSrc = join(SRC, 'sporta-web/dropin/php-store/calls.php')
  if (!existsSync(callsSrc)) problems.push('calls.php is missing from --src')
  const liveCalls = join(LIVE, 'calls.php')
  if (existsSync(liveCalls)) problems.push('live calls.php already exists (a previous run or another file: stopped)')
  return { problems, liveAdmin, block, callsSrc, liveCalls }
}

function phpLint(file) {
  try { execFileSync('php', ['-l', file], { stdio: 'pipe' }) } catch (e) { throw new Error(`php -l failed for ${file}: ${String(e.stdout || e.stderr).slice(0, 300)}`) }
}

if (mode === 'plan' || mode === 'apply') {
  if (!SRC) { console.log('CALLS_API_FAIL --src is required'); process.exit(1) }
  const repoAdmin = readFileSync(join(SRC, 'sporta-web/dropin/php-store/admin.php'), 'utf8')
  const { problems, liveAdmin, block, callsSrc, liveCalls } = check(LIVE, repoAdmin)
  console.log(`block to insert: ${block.length} bytes; activity anchor found: ${count(liveAdmin, ANCHOR_ACTIVITY)}`)
  console.log(`live admin.php ${liveAdmin.length} bytes -> ${liveAdmin.length + block.length + (ACTIVITY_NEW.length - ANCHOR_ACTIVITY.length)} bytes after the patch`)
  if (problems.length) {
    for (const p of problems) console.log(`REFUSED ${p}`)
    console.log('CALLS_API_REFUSED nothing was written')
    process.exit(1)
  }
  if (mode === 'plan') { console.log('CALLS_API_PLAN_OK nothing was written'); process.exit(0) }

  if (!BACKUP) { console.log('CALLS_API_FAIL --backup is required for apply'); process.exit(1) }
  mkdirSync(BACKUP, { recursive: true })
  copyFileSync(join(LIVE, 'admin.php'), join(BACKUP, 'admin.php'))
  writeFileSync(join(BACKUP, 'ADDED'), 'calls.php\n')
  let patched = liveAdmin.replace(ANCHOR_BLOCK, block + ANCHOR_BLOCK)
  patched = patched.replace(ANCHOR_ACTIVITY, ACTIVITY_NEW)
  const tmp = join(LIVE, '.admin.php.calls-tmp')
  try {
    writeFileSync(tmp, patched)
    phpLint(tmp)
    copyFileSync(callsSrc, join(LIVE, 'calls.php.calls-tmp'))
    phpLint(join(LIVE, 'calls.php.calls-tmp'))
    renameSync(join(LIVE, 'calls.php.calls-tmp'), liveCalls)
    renameSync(tmp, join(LIVE, 'admin.php'))
    console.log('CALLS_API_APPLIED admin.php patched, calls.php added')
  } catch (e) {
    for (const f of [tmp, join(LIVE, 'calls.php.calls-tmp')]) if (existsSync(f)) rmSync(f)
    console.log(`CALLS_API_FAIL ${e.message}`)
    console.log('CALLS_API_NOTHING_CHANGED the live files are as they were')
    process.exit(1)
  }
  process.exit(0)
}

if (mode === 'undo') {
  if (!BACKUP || !existsSync(join(BACKUP, 'admin.php'))) { console.log('CALLS_API_UNDO_FAIL no backup admin.php'); process.exit(1) }
  copyFileSync(join(BACKUP, 'admin.php'), join(LIVE, 'admin.php'))
  if (existsSync(join(BACKUP, 'ADDED')) && existsSync(join(LIVE, 'calls.php'))) rmSync(join(LIVE, 'calls.php'))
  console.log('CALLS_API_UNDONE admin.php restored, calls.php removed')
  process.exit(0)
}

console.log('usage: plan | apply | undo (see the header)')
process.exit(1)
