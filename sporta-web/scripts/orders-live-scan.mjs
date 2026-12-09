#!/usr/bin/env node
// ORDERS LIVE SCAN - what the shop has been ordering lately, read-only, aggregates only.
//
//   node scripts/orders-live-scan.mjs --config /run/sporta-api-config.php        (the one-shot VPS job)
//   node scripts/orders-live-scan.mjs --db-name sporta --db-user x --db-pass y --db-host 127.0.0.1   (a private test database)
//
// WHAT IT READS: orders (counts, sums, dates, payment and fulfilment state, the governorate), order_items (units) and fulfilment_outbox (whether the
// warehouse mail went). WHAT IT NEVER SELECTS: a customer's name, phone, street, building, floor, flat, note, the order's track id (it is a key to
// the public invoice), the bank's payment id or any cbk_* column, and the outbox's payload and error text. An order is named by its numeric id only.
// Dates are the SHOP's day (Asia/Kuwait, UTC+3): the database stores UTC.
//
// READ-ONLY BY CONSTRUCTION: the session is READ ONLY at the server and every statement passes the same gate as db-schema-live-diff.mjs (SELECT / SHOW
// only). Exit 0 = scanned, 2 = could not.
import { MySQL, Gate, credentials, scrub } from './db-schema-live-diff.mjs'
import { pathToFileURL } from 'node:url'

const arg = (name) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : undefined }
const out = (s = '') => console.log(s)
const head = (t) => out(`\n== ${t}`)

const KW = `convert_tz(created_at, '+00:00', '+03:00')`

export const QUERIES = [
  ['ORDERS IN TOTAL', `select count(*) as orders, min(${KW}) as first_kuwait, max(${KW}) as last_kuwait, max(id) as highest_id, round(sum(case when payment_status in ('failed','voided') then 0 else amount end), 3) as kwd_not_failed from orders`],
  ['LAST 14 SHOP DAYS: ORDERS PER DAY (cash, card, KWD)', `select date(${KW}) as day, count(*) as orders, sum(payment_method = 'cod') as cash, sum(payment_method <> 'cod') as card, round(sum(case when payment_status in ('failed','voided') then 0 else amount end), 3) as kwd from orders where created_at >= utc_timestamp() - interval 14 day group by date(${KW}) order by day desc`],
  ['LAST 30 DAYS: PAYMENT STATE x FULFILMENT STATE', `select payment_method, payment_status, fulfilment_status, count(*) as orders, round(sum(amount), 3) as kwd from orders where created_at >= utc_timestamp() - interval 30 day group by payment_method, payment_status, fulfilment_status order by orders desc`],
  ['OPEN ORDERS: not shipped, not cancelled, not failed (how old, so a stuck one shows)', `select count(*) as open_orders, min(${KW}) as oldest_kuwait, sum(created_at < utc_timestamp() - interval 24 hour) as older_than_24h, sum(created_at < utc_timestamp() - interval 72 hour) as older_than_72h from orders where fulfilment_status in ('unfulfilled','packed') and payment_status not in ('failed','voided')`],
  ['THE 10 NEWEST ORDERS (id, when, how paid, state, KWD, units, governorate)', `select o.id, ${KW.replace('created_at', 'o.created_at')} as kuwait_time, o.payment_method, o.payment_status, o.fulfilment_status, o.amount, (select coalesce(sum(i.qty), 0) from order_items i where i.order_id = o.id) as units, o.customer_governorate as governorate from orders o order by o.id desc limit 10`],
  ['LAST 30 DAYS: UNITS ORDERED BY SIZE', `select coalesce(i.size, '-') as size, sum(i.qty) as units from order_items i join orders o on o.id = i.order_id where o.created_at >= utc_timestamp() - interval 30 day and o.payment_status not in ('failed','voided') group by i.size order by units desc`],
  ['LAST 30 DAYS: ORDERS BY GOVERNORATE', `select coalesce(customer_governorate, '-') as governorate, count(*) as orders from orders where created_at >= utc_timestamp() - interval 30 day and payment_status not in ('failed','voided') group by customer_governorate order by orders desc`],
  ['ORDERS WITH NO LINE ROWS (older orders kept no lines: the stock and the sales report cannot see their units)', `select count(*) as orders_without_lines, min(${KW}) as oldest, max(${KW}) as newest from orders o where not exists (select 1 from order_items i where i.order_id = o.id)`],
  ['WAREHOUSE MAIL (fulfilment_outbox): sent, waiting, tried and failed', `select kind, count(*) as messages, sum(sent_at is not null) as sent, sum(sent_at is null) as waiting, sum(sent_at is null and attempts > 0) as waiting_after_a_try, sum(last_error is not null) as with_an_error, max(attempts) as most_attempts, min(case when sent_at is null then ${KW.replace('created_at', 'created_at')} end) as oldest_waiting_kuwait from fulfilment_outbox group by kind order by kind`],
]

export async function scan({ gate }) {
  for (const [title, sql] of QUERIES) {
    head(title)
    let r
    try { r = await gate.query(sql) } catch (e) { out('  (could not run: ' + String(e.message).slice(0, 160) + ')'); continue }
    if (!r.rows.length) { out('  (no rows)'); continue }
    out('  ' + r.columns.join(' | '))
    for (const row of r.rows) out('  ' + row.map((c) => (c === null ? 'NULL' : c)).join(' | '))
  }
}

async function main() {
  const args = { config: arg('config') }
  let cred
  try { cred = credentials(args) } catch (e) { console.error('orders-live-scan: ' + e.message); return 2 }
  if (arg('db-name')) { cred.database = arg('db-name'); cred.user = arg('db-user') ?? cred.user; cred.password = arg('db-pass') ?? cred.password; cred.host = arg('db-host') ?? cred.host; if (arg('db-port')) cred.port = Number(arg('db-port')) }
  const secrets = [cred.password, cred.user]
  const conn = new MySQL(cred)
  try { await conn.connect() } catch (e) { console.error('orders-live-scan: cannot connect: ' + scrub(e.message, secrets)); return 2 }
  const gate = new Gate(conn)
  try { await gate.readOnly() } catch (e) { console.error('orders-live-scan: ' + scrub(e.message, secrets)); await gate.end(); return 2 }
  out(`ORDERS LIVE SCAN (read-only, ${QUERIES.length} SELECTs, database ${cred.database})`)
  await scan({ gate })
  await gate.end()
  out('\nORDERS_SCAN_DONE')
  return 0
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().then((c) => process.exit(c), (e) => { console.error('orders-live-scan: ' + e.message); process.exit(2) })
