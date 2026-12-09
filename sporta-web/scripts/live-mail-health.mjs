#!/usr/bin/env node
// LIVE MAIL HEALTH - is the shop's outgoing mail working? Read-only; prints counts, key PRESENCE and masked tails only.
//
//   node scripts/live-mail-health.mjs [--config /run/sporta-api-config.php] [--cron-log /run/cron.log]
//
// WHAT IT READS (SELECT only, in a READ ONLY session, the same gate as the other live scans):
//   * fulfilment_outbox: how many warehouse messages are waiting, how many are older than an hour, how many have failed
//     five times or more, the oldest unsent one's age and its `last_error` (truncated, never an address);
//   * admin_activity_log: the mail-related action keys of the last 30 days (warehouse_mail_failed_*, warehouse_mail_gave_up_*,
//     admin_login_alert*, anything with "mail" in it) with counts and the latest time;
//   * the store config FILE (text only, never sourced): for each mail key, whether it is present, empty or filled, and whether a
//     "from" address ends in @sporta.com.kw. The VALUES are never printed;
//   * the tail of the host cron log (mounted read-only), only the lines that name the fulfilment or mail jobs, cut to 160 characters.
// WHAT IT NEVER PRINTS: an address, a password, a config value, an order's customer data.
import { MySQL, Gate, credentials, scrub } from './db-schema-live-diff.mjs'
import { readFileSync, existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const out = (s = '') => console.log(s)

// ---- config keys: presence only -------------------------------------------------------------------------------------------
export const MAIL_KEYS = ['mail_from', 'mail_reply_to', 'customer_mail_from', 'warehouse_email', 'admin_alert_email']

// 'absent' | 'empty' | 'set' | 'dynamic' (a non-literal value such as an expression or a file read: present, not readable here)
export function keyState(src, key) {
  const re = new RegExp(`['"]${key}['"]\\s*=>\\s*([^\\n]*)`)
  const m = src.match(re)
  if (!m) return 'absent'
  const v = m[1].trim()
  if (/^(?:''|"")\s*[,\]]?/.test(v)) return 'empty'
  if (/^(?:'(?:[^'\\]|\\.)+'|"(?:[^"\\]|\\.)+")\s*[,\]]/.test(v)) return 'set'
  return 'dynamic'
}
// true / false / null (null = not a readable literal). Only whether the literal ends in @sporta.com.kw; the address is not returned.
export function endsInShop(src, key) {
  const m = src.match(new RegExp(`['"]${key}['"]\\s*=>\\s*(?:'((?:[^'\\\\]|\\\\.)*)'|"((?:[^"\\\\]|\\\\.)*)")\\s*[,\\]]`))
  if (!m) return null
  return /@(?:www\.)?sporta\.com\.kw$/i.test((m[1] ?? m[2]).trim())
}
export function configReport(src) {
  const rows = MAIL_KEYS.map((k) => ({ key: k, state: keyState(src, k), shop: k.endsWith('_from') ? endsInShop(src, k) : undefined }))
  const by = Object.fromEntries(rows.map((r) => [r.key, r]))
  const notes = []
  // cron-fulfilment.php sporta_send_mail refuses (returns false) unless BOTH mail_from and mail_reply_to are valid addresses,
  // and the "from" ends in the shop's domain; store_send_admin_mail falls back to the from address for an empty Reply-To.
  if (by.mail_from.state !== 'set') notes.push('mail_from is not a plain literal: every send path needs it')
  if (by.mail_reply_to.state === 'absent' || by.mail_reply_to.state === 'empty') notes.push('mail_reply_to is ' + by.mail_reply_to.state + ': the warehouse mail (cron-fulfilment.php) refuses to send; the admin alert mail falls back to the from address')
  if (by.mail_from.shop === false) notes.push('mail_from does not end in @sporta.com.kw: the warehouse mail refuses it')
  if (by.warehouse_email.state === 'absent' || by.warehouse_email.state === 'empty') notes.push('warehouse_email is ' + by.warehouse_email.state + ': nothing is sent to the logistics company')
  return { rows, notes }
}

// ---- outbox -----------------------------------------------------------------------------------------------------------------
export function ageText(sec) {
  if (sec == null || Number.isNaN(Number(sec))) return 'n/a'
  const s = Number(sec)
  if (s < 90) return `${s}s`
  if (s < 5400) return `${Math.round(s / 60)} min`
  if (s < 172800) return `${(s / 3600).toFixed(1)} h`
  return `${(s / 86400).toFixed(1)} days`
}
// Never let an address into the report, whatever the error text carried.
export function cleanError(t) {
  return String(t ?? '').replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g, '***@***').replace(/\s+/g, ' ').slice(0, 140)
}

// warehouse_mail_failed_<kind>_<track> carries the order's track id in its key: fold those onto the kind so one failing
// order is one line, and say how many different orders it touched.
export function foldActivity(rows) {
  const m = new Map()
  for (const { key, at } of rows) {
    const k = String(key)
    const f = k.match(/^(warehouse_mail_(?:failed|gave_up)_(?:new|payment|cancel|reinstate))_(.+)$/)
    const name = f ? f[1] : k
    const e = m.get(name) ?? { key: name, n: 0, latest: String(at), orders: new Set() }
    e.n++
    if (String(at) > e.latest) e.latest = String(at)
    if (f) e.orders.add(f[2])
    m.set(name, e)
  }
  return [...m.values()].map((e) => ({ key: e.key, n: e.n, latest: e.latest, distinct: e.orders.size || '-' })).sort((a, b) => b.n - a.n).slice(0, 25)
}

const val = (r, c) => { const i = r.columns.indexOf(c); return i < 0 ? undefined : r.rows[0]?.[i] }

async function main() {
  const argv = process.argv.slice(2)
  const arg = (k, d) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : d }
  const cfgFile = arg('--config', process.env.SPORTA_API_CONFIG_FILE || '/run/sporta-api-config.php')
  const cronLog = arg('--cron-log', '/run/cron.log')
  let cred
  try { cred = credentials({ config: cfgFile }) } catch (e) { console.error('live-mail-health: ' + e.message); return 2 }
  const secrets = [cred.password, cred.user]
  out('LIVE MAIL HEALTH (read-only)')

  // 1. config: presence only
  out('\n== STORE CONFIG (key presence only, no value printed)')
  try {
    const rep = configReport(readFileSync(cfgFile, 'utf8'))
    for (const r of rep.rows) out(`  ${r.key.padEnd(20)} ${r.state}${r.shop === undefined || r.shop === null ? '' : r.shop ? ' · ends in @sporta.com.kw' : ' · does NOT end in @sporta.com.kw'}`)
    if (rep.notes.length) for (const n of rep.notes) out('  ! ' + n)
    else out('  all mail keys look usable')
  } catch (e) { out('  (config file not readable: ' + scrub(e.message, secrets).slice(0, 100) + ')') }

  // 2. database
  const conn = new MySQL(cred)
  try { await conn.connect() } catch (e) { console.error('live-mail-health: cannot connect: ' + scrub(e.message, secrets)); return 2 }
  const gate = new Gate(conn)
  try { await gate.readOnly() } catch (e) { console.error('live-mail-health: ' + scrub(e.message, secrets)); await gate.end(); return 2 }
  try {
    out('\n== WAREHOUSE OUTBOX (fulfilment_outbox)')
    const tot = await gate.query(`select count(*) as total, sum(sent_at is null) as unsent, sum(sent_at is null and attempts >= 5) as failing, sum(sent_at is null and attempts >= 24) as gave_up, sum(sent_at is null and created_at < now() - interval 1 hour) as older_than_hour, max(sent_at) as last_sent, min(case when sent_at is null then created_at end) as oldest_unsent from fulfilment_outbox`)
    const g = (c) => val(tot, c)
    out(`  messages ${g('total')} · unsent ${g('unsent') ?? 0} · failed 5+ times ${g('failing') ?? 0} · gave up (24) ${g('gave_up') ?? 0} · unsent older than 1 h ${g('older_than_hour') ?? 0}`)
    out(`  last sent (UTC) ${g('last_sent') ?? 'never'} · oldest unsent (UTC) ${g('oldest_unsent') ?? 'none'}`)
    const age = await gate.query(`select timestampdiff(second, min(created_at), now()) as age_s from fulfilment_outbox where sent_at is null`)
    out(`  oldest unsent waiting ${ageText(val(age, 'age_s'))}`)
    const kinds = await gate.query(`select kind, count(*) as n, sum(sent_at is null) as unsent from fulfilment_outbox group by kind order by kind`)
    for (const row of kinds.rows) out(`  kind ${row[0]}: ${row[1]} (unsent ${row[2] ?? 0})`)
    const errs = await gate.query(`select last_error, count(*) as n, max(attempts) as top_attempts from fulfilment_outbox where sent_at is null and last_error is not null group by last_error order by n desc limit 5`)
    if (errs.rows.length) { out('  last_error of unsent rows:'); for (const row of errs.rows) out(`    ${row[1]} x (max attempts ${row[2]}): ${cleanError(row[0])}`) }
    else out('  no unsent row carries an error')
    const recent = await gate.query(`select date(created_at) as d, count(*) as n, sum(sent_at is null) as unsent from fulfilment_outbox where created_at > now() - interval 14 day group by date(created_at) order by d desc limit 14`)
    out('  last 14 days (date: messages / unsent):  ' + (recent.rows.map((r) => `${String(r[0]).slice(5, 10)} ${r[1]}/${r[2] ?? 0}`).join(' · ') || 'none'))
  } catch (e) { out('  (outbox could not be read: ' + scrub(e.message, secrets).slice(0, 140) + ')') }

  try {
    out('\n== ORDERS vs WAREHOUSE MESSAGES (does every order get its picking list?)')
    const o = await gate.query(`select count(*) as total, sum(o.created_at > now() - interval 30 day) as last30, max(o.created_at) as latest, sum(o.created_at > now() - interval 30 day and not exists (select 1 from fulfilment_outbox f where f.order_id = o.id and f.kind = 'new')) as last30_without_message, sum(not exists (select 1 from fulfilment_outbox f where f.order_id = o.id and f.kind = 'new')) as all_without_message from orders o`)
    const g = (c) => val(o, c)
    out(`  orders ${g('total')} · last 30 days ${g('last30') ?? 0} · latest order (UTC) ${g('latest') ?? 'none'}`)
    out(`  with no 'new' warehouse message: last 30 days ${g('last30_without_message') ?? 0} · ever ${g('all_without_message') ?? 0}`)
    const by = await gate.query(`select o.payment_method, o.payment_status, o.fulfilment_status, count(*) as n, max(o.created_at) as latest from orders o where o.created_at > now() - interval 60 day group by o.payment_method, o.payment_status, o.fulfilment_status order by latest desc limit 12`)
    for (const r of by.rows) out(`  last 60 days: ${r[0]} / pay ${r[1]} / ${r[2]}: ${r[3]} (latest ${r[4]})`)
  } catch (e) { out('  (orders could not be read: ' + scrub(e.message, secrets).slice(0, 140) + ')') }

  try {
    out('\n== MAIL-RELATED ACTIVITY (admin_activity_log, last 30 days)')
    const act = await gate.query(`select action_key, created_at from admin_activity_log where created_at > now() - interval 30 day and (action_key like '%mail%' or action_key like '%alert%') order by id desc limit 2000`)
    const folded = foldActivity(act.rows.map((r) => ({ key: r[0], at: r[1] })))
    if (!folded.length) out('  none')
    for (const f of folded) out(`  ${f.key}: ${f.n} (latest ${f.latest}, distinct orders ${f.distinct})`)
  } catch (e) { out('  (activity log could not be read: ' + scrub(e.message, secrets).slice(0, 140) + ')') }

  try {
    out('\n== OTHER MAIL QUEUES')
    const wa = await gate.query(`select count(*) as n, sum(sent_at is null) as unsent from whatsapp_outbox`)
    out(`  whatsapp_outbox: ${val(wa, 'n')} · unsent ${val(wa, 'unsent') ?? 0}`)
  } catch { out('  (no whatsapp_outbox table)') }
  try {
    const v = await gate.query(`select count(*) as n, sum(used_at is null) as open_links, max(created_at) as latest from customer_email_verifications`)
    out(`  customer_email_verifications: ${val(v, 'n')} · open links ${val(v, 'open_links') ?? 0} · latest ${val(v, 'latest') ?? 'none'}`)
  } catch { out('  (no customer_email_verifications table)') }
  await gate.end()

  // 3. host cron log tail
  out('\n== HOST CRON LOG (lines naming the fulfilment or mail jobs, last 8)')
  try {
    if (!existsSync(cronLog)) out('  (log not mounted)')
    else {
      const lines = readFileSync(cronLog, 'utf8').split('\n').filter((l) => /fulfil|mail|smtp|msmtp|birthday/i.test(l))
      for (const l of lines.slice(-8)) out('  ' + cleanError(l).slice(0, 160))
      if (!lines.length) out('  none')
    }
  } catch (e) { out('  (log not readable: ' + String(e.message).slice(0, 80) + ')') }
  out('\nLIVE_MAIL_HEALTH_DONE')
  return 0
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().then((c) => process.exit(c), (e) => { console.error('live-mail-health: ' + e.message); process.exit(2) })
