#!/usr/bin/env node
// ONE APPROVED WRITE: the English and Arabic descriptions of the 46 active products (ops/db/product-descriptions.json), and nothing else.
//
//   node scripts/db-apply-descriptions.mjs --config /run/sporta-api-config.php --file ops/db/product-descriptions.json   (plan: read-only)
//   node scripts/db-apply-descriptions.mjs --config /run/sporta-api-config.php --file ops/db/product-descriptions.json --apply --backup-dir DIR
//
// WHAT IT CHANGES: products.desc_en and products.desc_ar, for a listed slug that is active and whose CURRENT English text is still the
// one-line stub (under 60 characters). A product whose English text the owner has already written at length is never overwritten, and
// no other column, row or table is touched. The guard is in the UPDATE itself, so a text changed between the plan and the write is kept.
//
// BEFORE THE FIRST WRITE: every row of `products` (slug, desc_en, desc_ar, active) is copied to DIR/products-before.json (mode 0600,
// directory 0700) and READ BACK; a copy that does not read back stops the run before any write.
// AFTER: every listed product is read again and must carry exactly the text the file gives it, or the run ends DESCRIPTIONS_FAIL.
// Ends with DESCRIPTIONS_OK or DESCRIPTIONS_FAIL. Running it again changes nothing once the texts are in place.
//
// UNDO (only if ever needed): DIR/products-before.json holds the old texts; each row can be set back with
//   update products set desc_en = <old>, desc_ar = <old> where slug = <slug>;
//
// It uses the same no-dependency MySQL client as the other one-shot jobs (db-schema-live-diff.mjs), so it runs in a bare node image.
import { mkdirSync, readFileSync, writeFileSync, chmodSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MySQL, credentials, scrub } from './db-schema-live-diff.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const MAX_STUB = 60

function args(argv) {
  const out = { config: null, file: join(HERE, '../ops/db/product-descriptions.json'), apply: false, backupDir: null }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--config') out.config = argv[++i]
    else if (a === '--file') out.file = resolve(argv[++i])
    else if (a === '--apply') out.apply = true
    else if (a === '--backup-dir') out.backupDir = argv[++i]
    else throw new Error(`unknown argument ${a}`)
  }
  if (!out.config) throw new Error('--config is required')
  if (out.apply && !out.backupDir) throw new Error('--apply needs --backup-dir')
  return out
}

// A string literal for a SQL statement the MySQL client sends. Escapes the characters that end a literal or start an escape.
export function sqlStr(s) {
  return "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\0/g, '\\0').replace(/\r/g, '\\r').replace(/\n/g, '\\n') + "'"
}

// The plan is the same whether or not it writes: which listed products exist, are active, and still carry the one-line stub.
export function planRows(listed, current) {
  const byslug = new Map(current.map((r) => [r.slug, r]))
  return listed.map((row) => {
    const now = byslug.get(row.slug)
    if (!now) return { slug: row.slug, action: 'skip', why: 'not in products' }
    if (Number(now.active) !== 1) return { slug: row.slug, action: 'skip', why: 'not active' }
    if ((now.desc_en ?? '').length >= MAX_STUB) return { slug: row.slug, action: 'skip', why: 'owner text already written' }
    if (now.desc_en === row.desc_en && now.desc_ar === row.desc_ar) return { slug: row.slug, action: 'same', why: 'already in place' }
    return { slug: row.slug, action: 'update', why: 'stub' }
  })
}

async function main() {
  const a = args(process.argv.slice(2))
  const listed = JSON.parse(readFileSync(a.file, 'utf8'))
  if (!Array.isArray(listed) || listed.length !== 46) throw new Error('the file must hold the 46 rows')
  const secrets = []
  const creds = credentials({ config: a.config })
  for (const v of Object.values(creds)) if (typeof v === 'string' && v.length > 3) secrets.push(v)
  const log = (l) => console.log(scrub(l, secrets))
  const conn = new MySQL(creds)
  await conn.connect()
  try {
    await conn.query('set names utf8mb4')
    const rows = (await conn.query("select slug, desc_en, desc_ar, active from products")).rows.map((r) => ({ slug: String(r[0]), desc_en: r[1] == null ? null : String(r[1]), desc_ar: r[2] == null ? null : String(r[2]), active: r[3] }))
    const plan = planRows(listed, rows)
    const count = (k) => plan.filter((p) => p.action === k).length
    log(`PLAN products=${rows.length} listed=${listed.length} update=${count('update')} same=${count('same')} skip=${count('skip')}`)
    for (const p of plan.filter((x) => x.action === 'skip')) log(`SKIP ${p.slug}: ${p.why}`)
    if (!a.apply) { log('DESCRIPTIONS_PLAN_ONLY (nothing written)'); return }

    mkdirSync(a.backupDir, { recursive: true, mode: 0o700 })
    const backup = join(a.backupDir, 'products-before.json')
    writeFileSync(backup, JSON.stringify(rows, null, 1), { mode: 0o600 })
    chmodSync(backup, 0o600)
    const back = JSON.parse(readFileSync(backup, 'utf8'))
    if (back.length !== rows.length) throw new Error('backup did not read back')
    log(`BACKUP ${back.length} rows read back`)

    let done = 0
    for (const p of plan.filter((x) => x.action === 'update')) {
    const row = listed.find((r) => r.slug === p.slug)
      await conn.query(`update products set desc_en = ${sqlStr(row.desc_en)}, desc_ar = ${sqlStr(row.desc_ar)} where slug = ${sqlStr(row.slug)} and active = 1 and char_length(desc_en) < ${MAX_STUB}`)
      done++
    }
    log(`WROTE ${done} rows`)

    const after = (await conn.query("select slug, desc_en, desc_ar from products")).rows.map((r) => ({ slug: String(r[0]), desc_en: String(r[1] ?? ''), desc_ar: String(r[2] ?? '') }))
    const bad = []
    for (const row of listed) {
      const now = after.find((r) => r.slug === row.slug)
      const planned = plan.find((p) => p.slug === row.slug)
      if (!now) continue
      if (planned.action === 'skip') continue
      if (now.desc_en !== row.desc_en || now.desc_ar !== row.desc_ar) bad.push(row.slug)
    }
    if (bad.length) { log(`MISMATCH ${bad.join(', ')}`); log('DESCRIPTIONS_FAIL'); process.exitCode = 1; return }
    log('DESCRIPTIONS_OK')
  } finally {
    conn.end()
  }
}

if (process.argv[1] && process.argv[1].endsWith('db-apply-descriptions.mjs')) {
  main().catch((e) => { console.log('DESCRIPTIONS_FAIL ' + (e && e.message ? e.message : e)); process.exitCode = 1 })
}
