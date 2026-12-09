#!/usr/bin/env node
// ADD ONE COLUMN TO THE LIVE DATABASE: orders.customer_email varchar(120) null, and nothing else.
//
//   node scripts/db-add-customer-email.mjs --config /run/sporta-api-config.php                              (plan: read-only)
//   node scripts/db-add-customer-email.mjs --config /run/sporta-api-config.php --apply --backup-dir DIR      (backup, add, verify)
//
// WHY. The release of 2026-12-03 reads orders.customer_email in crm.php and admin.php (the CRM contact for an order with no usable
// phone). The live orders table does not have it, so those reads would fail. The owner approved this step ("migrateion").
//
// WHAT IT TOUCHES. One nullable column, appended with no AFTER clause (the rule of every column in this database). No row is read for
// writing, changed or deleted. The statement is `ADD COLUMN IF NOT EXISTS`, so a second run changes nothing.
//
// BEFORE THE WRITE (apply only): the orders table is copied whole to DIR as JSON (mode 0600, directory 0700) with its CREATE TABLE text.
// The copy is READ BACK and its row count compared with the table; a copy that does not read back stops the run before the ALTER.
// The copy holds customer names, phones and addresses: nothing in it is printed.
//
// AFTER: the column is looked up again, the row count must equal the count before, and the run ends with MIGRATION_OK or MIGRATION_FAIL.
//
// UNDO (only if ever needed; nothing outside the CRM and admin order-contact reads it):
//   alter table orders drop column customer_email;
//
// It runs with NO dependencies (the MySQL text client of db-schema-live-diff.mjs), so it works in a bare node:24-alpine job.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { MySQL, credentials, scrub } from './db-schema-live-diff.mjs'

export const STATEMENT = 'alter table orders add column if not exists customer_email varchar(120) null'
const MAX_ROWS = 200000

/** Read-only checks. Returns { problems, rows, hasColumn, version }. */
export async function preflight(q) {
  const problems = []
  const one = async (sql) => (await q(sql)).rows
  const exists = (await one(`select count(*) from information_schema.tables where table_schema = database() and table_name = 'orders'`))[0][0]
  if (Number(exists) !== 1) problems.push('the orders table does not exist in this database')
  const col = (await one(`select count(*) from information_schema.columns where table_schema = database() and table_name = 'orders' and column_name = 'customer_email'`))[0][0]
  const hasColumn = Number(col) === 1
  let rows = null
  if (!problems.length) {
    rows = Number((await one('select count(*) from `orders`'))[0][0])
    if (rows > MAX_ROWS) problems.push(`orders has ${rows} rows, more than the ${MAX_ROWS} this tool backs up as JSON`)
  }
  const version = (await one('select version()'))[0][0]
  return { problems, rows, hasColumn, version }
}

/** Copy orders whole to DIR and read the copy back. Returns the manifest text. */
export async function backup(q, dir, count) {
  if (existsSync(dir)) throw new Error(`refused: ${dir} already exists (a backup is never written over)`)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const { columns, rows } = await q('select * from `orders`')
  const body = JSON.stringify({ table: 'orders', columns, rows })
  const file = join(dir, 'orders.json')
  writeFileSync(file, body, { mode: 0o600 })
  const back = JSON.parse(readFileSync(file, 'utf8'))
  if (back.rows.length !== count || rows.length !== count) {
    throw new Error(`the copy of orders does not match the table (${back.rows.length} rows read back, ${count} counted)`)
  }
  const schema = (await q('show create table `orders`')).rows[0][1]
  writeFileSync(join(dir, 'schema.txt'), schema + '\n', { mode: 0o600 })
  const manifest = `pre-migration copy of orders; written by scripts/db-add-customer-email.mjs\n` +
    `orders.json  ${back.rows.length} rows  sha256 ${createHash('sha256').update(body).digest('hex')}\n`
  writeFileSync(join(dir, 'MANIFEST.txt'), manifest, { mode: 0o600 })
  return manifest
}

export async function run(q, { apply = false, backupDir = null, log = console.log } = {}) {
  const pre = await preflight(q)
  log(`database: ${pre.version}; orders ${pre.rows ?? '?'} rows; customer_email ${pre.hasColumn ? 'already there' : 'MISSING'}`)
  if (pre.problems.length) { for (const p of pre.problems) log(`PREFLIGHT FAIL ${p}`); return { ok: false, reason: 'preflight' } }
  if (pre.hasColumn) {
    log('nothing to do: orders.customer_email is already there')
    return { ok: true, todo: 0 }
  }
  if (!apply) {
    log(`PLAN ONLY: nothing was changed. Would run: ${STATEMENT}`)
    return { ok: true, plan: true, todo: 1 }
  }
  if (!backupDir) { log('refused: --apply needs --backup-dir'); return { ok: false, reason: 'no backup dir' } }
  const manifest = await backup(q, backupDir, pre.rows)
  log('backup written and read back:')
  for (const line of manifest.trim().split('\n').slice(1)) log(`  ${line}`)
  await q(STATEMENT)
  const after = await preflight(q)
  if (after.problems.length) { for (const p of after.problems) log(`VERIFY FAIL ${p}`); return { ok: false, reason: 'verify' } }
  if (!after.hasColumn) { log('VERIFY FAIL orders.customer_email is still missing'); return { ok: false, reason: 'verify' } }
  if (after.rows !== pre.rows) { log(`VERIFY FAIL orders has ${after.rows} rows, was ${pre.rows}`); return { ok: false, reason: 'rows' } }
  log(`added: orders.customer_email; orders still ${after.rows} rows`)
  return { ok: true, todo: 0, applied: true }
}

async function main(argv) {
  const args = { config: null, apply: false, backupDir: null }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--config') args.config = argv[++i]
    else if (argv[i] === '--apply') args.apply = true
    else if (argv[i] === '--backup-dir') args.backupDir = argv[++i]
    else throw new Error(`unknown argument: ${argv[i]}`)
  }
  const creds = credentials({ config: args.config })
  const conn = new MySQL(creds)
  const secrets = [creds.password]
  try {
    await conn.connect()
    if (!args.apply) await conn.query('set session transaction read only')
    const r = await run((sql) => conn.query(sql), { apply: args.apply, backupDir: args.backupDir, log: (l) => console.log(scrub(l, secrets)) })
    console.log(r.ok ? (r.plan ? 'PLAN_OK' : 'MIGRATION_OK') : `MIGRATION_FAIL (${r.reason})`)
    return r.ok ? 0 : 1
  } catch (e) {
    console.log(`MIGRATION_FAIL ${scrub(e.message, secrets)}`)
    return 1
  } finally { try { conn.end() } catch { /* closed */ } }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code }, (e) => { console.log(`MIGRATION_FAIL ${e.message}`); process.exitCode = 1 })
}
