#!/usr/bin/env node
// CATEGORY RENAME IN THE LIVE DATABASE. The owner (2026-12-18) chose "Hoodies & Jackets" / "هوديز وجواكيت" for the outerwear category in
// place of "Sporta Outlet" / "سبورتا أوتلت", and said yes to the database update after a backup.
//
//   node scripts/categories-rename-live.mjs --config /run/sporta-api-config.php                              plan (read-only)
//   node scripts/categories-rename-live.mjs --config /run/sporta-api-config.php --apply --backup-dir DIR     backup, update, verify
//   node scripts/categories-rename-live.mjs --config /run/sporta-api-config.php --restore DIR                put the backed-up value back
//
// WHAT IT CHANGES, AND ONLY THAT. The owner's saved category list is the `settings` row named `categories` (name varchar, value text):
// a JSON object {"list": [{slug, name_en, name_ar, hidden}, ...]} (categories.php). In that list it changes the two names of the
// `outerwear` entry and nothing else: name_en "Sporta Outlet" -> "Hoodies & Jackets", name_ar "سبورتا أوتلت" -> "هوديز وجواكيت". The order,
// the hidden flags, every other entry and every other key of the value stay as they are. No other row or table is written.
//
// NO ROW (the owner has never saved a list): nothing is written. The name is then the code default in categories.php, which the live
// shop takes with the next API release (a deploy the owner has not asked for yet).
//
// SAFETY.
//  - The value must hold the outerwear entry with EXACTLY the old names. Anything else is refused, and nothing is overwritten.
//  - The update is a compare-and-swap on the exact old bytes (BINARY value = the old bytes), so a list the owner saves while this runs
//    is not overwritten. The value is read back afterwards and must equal what was written.
//  - Before the write the raw value is kept in DIR/settings-categories.json (mode 0600, DIR mode 0700) and read back byte for byte.
//    It is a category list: no address, no password, no customer data.
//  - After the write, every other entry is compared with the backup, and the public content route is read (a 60 s cache, so the new
//    name may take a minute to show). The run ends with CATEGORY_RENAME_OK or CATEGORY_RENAME_FAIL.
//  - --restore DIR puts the backed-up value back, and only while the row still holds the renamed value.
//
// The MySQL client is the dependency-free one of db-schema-live-diff.mjs. The plan runs in a read-only session (Gate); the write path uses
// the plain client, the same as db-apply-migrations.mjs. Exit codes: 0 done, 1 failed, 2 refused (nothing written).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { MySQL, Gate, credentials, scrub } from './db-schema-live-diff.mjs'

export const OLD = { en: 'Sporta Outlet', ar: 'سبورتا أوتلت' }
export const NEW = { en: 'Hoodies & Jackets', ar: 'هوديز وجواكيت' }
export const SLUG = 'outerwear'
const PUBLIC_URL = process.env.CATEGORY_PUBLIC_URL || 'https://www.sporta.com.kw/api/api.php?r=content'
const BACKUP_FILE = 'settings-categories.json'
// the passwords this run has used, so an error message can never carry one
const SECRETS = []

const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex')
const hex = (s) => Buffer.from(s, 'utf8').toString('hex')
const out = (s = '') => console.log(s)

// The saved list, parsed. Throws when the value is not the list shape the store reads.
export function parseList(raw) {
  const v = JSON.parse(raw)
  if (!v || typeof v !== 'object' || !Array.isArray(v.list)) throw new Error('the value holds no "list" array')
  return v
}

// What the outerwear entry says: 'old' (the names to rename), 'new' (already renamed), or it throws (anything else is refused).
export function stateOf(raw) {
  const v = parseList(raw)
  const hits = v.list.filter((e) => e && e.slug === SLUG)
  if (hits.length !== 1) throw new Error(`the outerwear entry is listed ${hits.length} times (one expected); refused`)
  const e = hits[0]
  if (e.name_en === OLD.en && e.name_ar === OLD.ar) return 'old'
  if (e.name_en === NEW.en && e.name_ar === NEW.ar) return 'new'
  throw new Error('the outerwear names are neither the old ones nor the new ones; refused, nothing is changed')
}

// The value with the two outerwear names changed. Only called when stateOf() says 'old'.
export function renamed(raw) {
  if (stateOf(raw) !== 'old') throw new Error('not in the old state; refused')
  const v = parseList(raw)
  const e = v.list.find((x) => x && x.slug === SLUG)
  e.name_en = NEW.en
  e.name_ar = NEW.ar
  return JSON.stringify(v)
}

// Every entry except outerwear, compared by value: what must be identical after the write.
export function othersOf(raw) {
  return parseList(raw).list.filter((e) => !(e && e.slug === SLUG))
}

function argsOf(argv) {
  const a = { config: null, apply: false, backupDir: null, restore: null }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--config') a.config = argv[++i]
    else if (argv[i] === '--apply') a.apply = true
    else if (argv[i] === '--backup-dir') a.backupDir = argv[++i]
    else if (argv[i] === '--restore') a.restore = argv[++i]
    else throw new Error(`unknown argument ${argv[i]}`)
  }
  if (a.apply && a.restore) throw new Error('use --apply or --restore, not both')
  if (a.apply && !a.backupDir) throw new Error('--apply needs --backup-dir DIR')
  return a
}

async function open(args, readOnly) {
  const creds = credentials(args)
  SECRETS.push(creds.password)
  const conn = new MySQL(creds)
  await conn.connect()
  // The text protocol answers in the connection's charset: without this the Arabic names come back as latin1 mojibake, and every
  // comparison (and the read-back after the write) would be wrong. Set before anything else is read.
  await conn.query('SET NAMES utf8mb4')
  const gate = new Gate(conn)
  if (readOnly) await gate.readOnly()
  return { conn, gate }
}

// The raw value of the row, or null when there is no row.
async function readRow(c) {
  const r = await c.gate.query("SELECT value FROM settings WHERE name = 'categories'")
  return r.rows.length ? r.rows[0][0] : null
}

// The public content route's view of the outerwear category name (null when the answer has no such entry).
async function publicName() {
  const res = await fetch(PUBLIC_URL, { headers: { accept: 'application/json' } })
  if (!res.ok) throw new Error(`the public route answered ${res.status}`)
  const body = await res.json()
  const cats = body.categories ?? body.content?.categories ?? []
  const e = Array.isArray(cats) ? cats.find((x) => x && x.slug === SLUG) : null
  return e ? { en: e.name_en, ar: e.name_ar } : null
}

async function waitForPublic() {
  for (let i = 0; i < 9; i++) {
    const p = await publicName().catch((e) => ({ error: e.message }))
    if (p && p.en === NEW.en && p.ar === NEW.ar) return { ok: true, seen: p }
    if (i === 8) return { ok: false, seen: p }
    await new Promise((r) => setTimeout(r, 12000))
  }
  return { ok: false, seen: null }
}

function describe(raw) {
  const v = parseList(raw)
  const e = v.list.find((x) => x && x.slug === SLUG)
  const order = v.list.map((x) => `${x.slug}${x.hidden ? '(hidden)' : ''}`).join(', ')
  return `${v.list.length} entries: ${order}. outerwear: name_en "${e.name_en}", name_ar "${e.name_ar}"`
}

async function plan(args) {
  const c = await open(args, true)
  try {
    const raw = await readRow(c)
    out(`settings row "categories": ${raw === null ? 'NONE (the owner has not saved a list)' : 'present'}`)
    if (raw === null) {
      const pub = await publicName().catch((e) => ({ error: e.message }))
      out(`public route now: ${JSON.stringify(pub)}`)
      out('CATEGORY_RENAME_PLAN: NO_ROW. Nothing to write here: the name is the code default, which the next API release changes.')
      return 0
    }
    out(describe(raw))
    const s = stateOf(raw)
    out(`state: ${s}`)
    const pub = await publicName().catch((e) => ({ error: e.message }))
    out(`public route now: ${JSON.stringify(pub)}`)
    out(s === 'old' ? 'CATEGORY_RENAME_PLAN: READY. Re-run with --apply --backup-dir DIR.' : 'CATEGORY_RENAME_PLAN: ALREADY_RENAMED. Nothing to write.')
    return 0
  } finally { c.conn.end() }
}

async function apply(args) {
  const c = await open(args, false)
  try {
    const raw = await readRow(c)
    if (raw === null) { out('CATEGORY_RENAME_REFUSED: no saved list; nothing written (the name is the code default).'); return 2 }
    let s
    try { s = stateOf(raw) } catch (e) { out(`CATEGORY_RENAME_REFUSED: ${e.message}`); return 2 }
    if (s === 'new') { out('CATEGORY_RENAME_OK: already renamed; nothing written.'); return 0 }
    const next = renamed(raw)
    const dir = args.backupDir
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const file = join(dir, BACKUP_FILE)
    writeFileSync(file, JSON.stringify({
      table: 'settings', name: 'categories', taken_at: new Date().toISOString(),
      value_sha256: sha(raw), value_raw: raw, old: OLD, new: NEW,
    }, null, 2), { mode: 0o600 })
    const back = JSON.parse(readFileSync(file, 'utf8'))
    if (back.value_raw !== raw || sha(back.value_raw) !== sha(raw)) throw new Error('the backup does not read back the same bytes; nothing written')
    out(`backup: ${file} (${raw.length} characters, sha256 ${sha(raw).slice(0, 16)})`)
    // compare-and-swap on the exact old bytes
    await c.conn.query(`UPDATE settings SET value = CONVERT(X'${hex(next)}' USING utf8mb4) WHERE name = 'categories' AND BINARY value = X'${hex(raw)}'`)
    const after = await readRow(c)
    if (after !== next) {
      out('CATEGORY_RENAME_FAIL: the row does not hold the new value after the update.')
      out(`undo: node scripts/categories-rename-live.mjs --config <file> --restore ${dir}`)
      return 1
    }
    const a = othersOf(raw), b = othersOf(after)
    if (JSON.stringify(a) !== JSON.stringify(b)) {
      out('CATEGORY_RENAME_FAIL: another entry changed.')
      return 1
    }
    out(`written: ${describe(after)}`)
    const pub = await waitForPublic()
    out(`public route: ${pub.ok ? 'shows the new names' : `does not show them yet (${JSON.stringify(pub.seen)}); the cache is 60 s`}`)
    out('CATEGORY_RENAME_OK: database updated and read back; the other entries are unchanged.')
    return 0
  } finally { c.conn.end() }
}

async function restore(args) {
  const file = join(args.restore, BACKUP_FILE)
  const back = JSON.parse(readFileSync(file, 'utf8'))
  if (sha(back.value_raw) !== back.value_sha256) throw new Error('the backup file does not match its own checksum; nothing restored')
  const expectNow = renamed(back.value_raw)
  const c = await open(args, false)
  try {
    const now = await readRow(c)
    if (now === back.value_raw) { out('CATEGORY_RESTORE_OK: already the backed-up value.'); return 0 }
    if (now !== expectNow) { out('CATEGORY_RESTORE_FAIL: the row is neither the renamed value nor the backup; nothing changed.'); return 1 }
    await c.conn.query(`UPDATE settings SET value = CONVERT(X'${hex(back.value_raw)}' USING utf8mb4) WHERE name = 'categories' AND BINARY value = X'${hex(expectNow)}'`)
    const after = await readRow(c)
    if (after !== back.value_raw) { out('CATEGORY_RESTORE_FAIL: the row does not hold the backed-up value.'); return 1 }
    out(`restored: ${describe(after)}`)
    out('CATEGORY_RESTORE_OK')
    return 0
  } finally { c.conn.end() }
}

export async function main(argv = process.argv.slice(2)) {
  let args
  try { args = argsOf(argv) } catch (e) { out(`CATEGORY_RENAME_REFUSED: ${e.message}`); return 2 }
  try {
    if (args.restore) return await restore(args)
    if (args.apply) return await apply(args)
    return await plan(args)
  } catch (e) {
    const msg = scrub(e.message || String(e), SECRETS)
    const marker = args.restore ? 'CATEGORY_RESTORE_FAIL' : args.apply ? 'CATEGORY_RENAME_FAIL' : 'CATEGORY_RENAME_PLAN_FAIL'
    out(`${marker}: ${msg}`)
    return 1
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().then((code) => process.exit(code))
}
