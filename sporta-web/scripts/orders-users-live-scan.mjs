#!/usr/bin/env node
// ORDERS AND USERS LIVE SCAN - the shop's orders, the admin and customer accounts, read-only, aggregates only.
//
//   node scripts/orders-users-live-scan.mjs --config /run/sporta-api-config.php        (the one-shot VPS job)
//   node scripts/orders-users-live-scan.mjs --db-name sporta --db-user x --db-pass y --db-host 127.0.0.1   (a private test database)
//
// WHAT IT READS: orders, order_items (counts only), admin_users, customer_accounts, customer_email_verifications, admin_activity_log
// (failed sign-ins, counted), fulfilment_outbox (counted by state). WHAT IT PRINTS: counts, sums, date ranges and the order number of a
// row only where a row IS the finding (an order number names an order; it is not personal). NO name, phone, e-mail, address, password
// hash, TOTP secret or token is selected: the statements never name those columns, and the gate refuses any statement that is not a
// SELECT / SHOW. Exit 0 = scanned, 2 = could not.
import { MySQL, Gate, credentials, scrub } from './db-schema-live-diff.mjs'
import { pathToFileURL } from 'node:url'

const arg = (name) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : undefined }
const L = []
const out = (s = '') => { L.push(s); console.log(s) }
const head = (t) => out(`\n== ${t}`)

export const QUERIES = [
  ['TABLE SIZES', `select table_name, table_rows, round(data_length/1024) as data_kb from information_schema.tables where table_schema = database() and table_name in ('orders','order_items','admin_users','customer_accounts','customer_email_verifications','admin_activity_log','fulfilment_outbox') order by table_name`],
  ['ORDERS: total and date range', `select count(*) as orders, min(created_at) as first_at, max(created_at) as last_at, sum(created_at >= now() - interval 7 day) as last_7_days, sum(created_at >= now() - interval 30 day) as last_30_days from orders`],
  ['ORDERS BY PAYMENT STATUS AND METHOD', `select payment_status, payment_method, count(*) as orders, round(coalesce(sum(amount),0), 3) as amount_kwd from orders group by payment_status, payment_method order by orders desc`],
  ['ORDERS BY FULFILMENT STATUS', `select fulfilment_status, count(*) as orders from orders group by fulfilment_status order by orders desc`],
  ['ORDERS PER MONTH (count, paid, cancelled)', `select date_format(created_at, '%Y-%m') as month, count(*) as orders, sum(payment_status = 'paid') as paid, sum(fulfilment_status = 'cancelled') as cancelled from orders group by month order by month desc limit 14`],
  ['PENDING PAYMENTS OLDER THAN 1 DAY (never settled: a card left open, or a cash order not yet confirmed)', `select count(*) as orders, min(created_at) as oldest, sum(payment_method = 'knet') as knet, sum(payment_method = 'cod') as cod from orders where payment_status = 'pending' and created_at < now() - interval 1 day`],
  ['PAID ORDERS WITH NO paid_at (a settlement that did not stamp its time)', `select count(*) as orders from orders where payment_status = 'paid' and paid_at is null`],
  ['PAID ORDERS NOT YET FULFILLED, OLDER THAN 3 DAYS (the warehouse queue)', `select count(*) as orders, min(created_at) as oldest from orders where payment_status = 'paid' and fulfilment_status = 'unfulfilled' and created_at < now() - interval 3 day`],
  ['SHIPPED OR DELIVERED WITHOUT A PAID STATUS (should be none)', `select payment_status, fulfilment_status, count(*) as orders from orders where fulfilment_status in ('shipped','delivered') and payment_status not in ('paid','refunded','voided') group by payment_status, fulfilment_status`],
  ['CANCELLED ORDERS THAT ARE STILL PAID (a refund may be owed; see the refunds table, not read here)', `select count(*) as orders, round(coalesce(sum(amount),0), 3) as amount_kwd from orders where fulfilment_status = 'cancelled' and payment_status = 'paid'`],
  ['ORDERS WITH A ZERO OR MISSING AMOUNT', `select count(*) as orders, sum(amount = 0) as zero_amount from orders where amount is null or amount <= 0`],
  ['ORDERS WITH NO LINE ROWS (their items cannot be traced)', `select count(*) as orders from orders o where not exists (select 1 from order_items i where i.order_id = o.id)`],
  ['LINE ROWS: count and units', `select count(*) as line_rows, coalesce(sum(qty),0) as units from order_items`],
  ['CARD ORDERS: CALLBACK DETAILS PRESENT FOR THE SETTLED ONES', `select payment_status, count(*) as orders, sum(cbk_paymentid is null or cbk_paymentid = '') as no_payment_id, sum(cbk_transaction is null or cbk_transaction = '') as no_transaction_id from orders where payment_method in ('knet','tpay') and payment_status in ('paid','refunded','voided') group by payment_status`],
  ['CARD ORDERS THAT FAILED OR SIT IN REVIEW (count only)', `select payment_status, count(*) as orders from orders where payment_method in ('knet','tpay') and payment_status in ('failed','review') group by payment_status`],
  ['CUSTOMER ACCOUNTS: total, verified, created per month', `select count(*) as accounts, sum(email_verified_at is not null) as verified, sum(email_verified_at is null) as unverified, min(created_at) as first_at, max(created_at) as last_at from customer_accounts`],
  ['CUSTOMER ACCOUNTS WITH ORDERS', `select count(distinct o.customer_account_id) as accounts_with_orders, count(*) as orders_on_accounts, sum(o.customer_account_id is null) as guest_orders from orders o`],
  ['CUSTOMER E-MAIL VERIFICATIONS: open (unused, not expired) and used', `select count(*) as rows_total, sum(used_at is not null) as used, sum(used_at is null and expires_at > now()) as open_now, sum(used_at is null and expires_at <= now()) as expired_unused from customer_email_verifications`],
  ['ADMIN ACCOUNTS: total, MFA on, locked now, must change password, last sign-in', `select count(*) as admins, sum(totp_enabled = 1) as mfa_on, sum(locked_until is not null and locked_until > now()) as locked_now, sum(must_change_password = 1) as must_change_password, sum(google_sub is not null) as google_linked, max(last_login_at) as last_sign_in from admin_users`],
  ['ADMIN SIGN-IN EVENTS (activity log, last 7 days, counted by action_key)', `select action_key, count(*) as events from admin_activity_log where created_at >= now() - interval 7 day and (action_key like '%login%' or action_key like '%sign%') group by action_key order by events desc limit 10`],
  ['ADMIN ACTIVITY (last 7 days, counted by action_key)', `select action_key, count(*) as events from admin_activity_log where created_at >= now() - interval 7 day group by action_key order by events desc limit 25`],
  ['WAREHOUSE OUTBOX (fulfilment_outbox): sent, unsent, failed', `select count(*) as rows_total, sum(sent_at is not null) as sent, sum(sent_at is null) as unsent, max(sent_at) as last_sent from fulfilment_outbox`],
]

async function scan({ gate }) {
  for (const [title, sql] of QUERIES) {
    head(title)
    const r = await gate.query(sql)
    if (!r.rows.length) { out('  (no rows)'); continue }
    out('  ' + r.columns.join(' | '))
    for (const row of r.rows.slice(0, 40)) out('  ' + row.map((c) => (c === null ? 'NULL' : c)).join(' | '))
  }
  return true
}

async function main() {
  const args = { config: arg('config') }
  let cred
  try { cred = credentials(args) } catch (e) { console.error('orders-users-live-scan: ' + e.message); return 2 }
  if (arg('db-name')) { cred.database = arg('db-name'); cred.user = arg('db-user') ?? cred.user; cred.password = arg('db-pass') ?? cred.password; cred.host = arg('db-host') ?? cred.host; if (arg('db-port')) cred.port = Number(arg('db-port')) }
  const secrets = [cred.password, cred.user]
  const conn = new MySQL(cred)
  try { await conn.connect() } catch (e) { console.error('orders-users-live-scan: cannot connect: ' + scrub(e.message, secrets)); return 2 }
  const gate = new Gate(conn)
  try { await gate.readOnly() } catch (e) { console.error('orders-users-live-scan: ' + scrub(e.message, secrets)); await gate.end(); return 2 }
  out(`ORDERS AND USERS LIVE SCAN (read-only, ${QUERIES.length} SELECTs, database ${cred.database})`)
  try { await scan({ gate }) } catch (e) { console.error('orders-users-live-scan: ' + scrub(e.message, secrets)); await gate.end(); return 2 }
  await gate.end()
  out('\nORDERS_USERS_SCAN_DONE')
  return 0
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().then((c) => process.exit(c), (e) => { console.error('orders-users-live-scan: ' + e.message); process.exit(2) })
