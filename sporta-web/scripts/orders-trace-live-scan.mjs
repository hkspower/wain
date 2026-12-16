#!/usr/bin/env node
// ORDERS TRACE LIVE SCAN - read-only, order-level rows for the failed cash orders and the paid card orders without bank IDs.
//
//   node scripts/orders-trace-live-scan.mjs --config /run/sporta-api-config.php      (the one-shot VPS job)
//
// PRINTS: the order number, dates, amount, payment and fulfilment state, the bank's status word and message, and whether the bank IDs are
// present. NEVER selects a customer_* column, a phone, a name, an address or a note. READ-ONLY: the gate refuses anything that is not SELECT/SHOW.
import { MySQL, Gate, credentials, scrub } from './db-schema-live-diff.mjs'
import { pathToFileURL } from 'node:url'

const arg = (name) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : undefined }
const out = (s = '') => console.log(s)

export const QUERIES = [
  ['FAILED CASH ORDERS: when, how much, and what state (order-level columns only, no customer data)',
    `select track_id, created_at, amount, payment_status, fulfilment_status, cbk_status, cbk_message, fulfilled_at from orders where payment_method = 'cod' and payment_status = 'failed' order by created_at`],
  ['FAILED CASH ORDERS BY MONTH AND FULFILMENT STATE',
    `select date_format(created_at, '%Y-%m') as month, fulfilment_status, count(*) as orders, round(sum(amount), 3) as kwd from orders where payment_method = 'cod' and payment_status = 'failed' group by month, fulfilment_status order by month`],
  ['PAID KNET ORDERS: bank IDs present or not',
    `select track_id, created_at, paid_at, amount, fulfilment_status, cbk_status, cbk_message, (cbk_paymentid is null or cbk_paymentid = '') as no_payment_id, (cbk_transaction is null or cbk_transaction = '') as no_transaction_id, (cbk_reference is null or cbk_reference = '') as no_reference, (cbk_authcode is null or cbk_authcode = '') as no_auth from orders where payment_method = 'knet' and payment_status = 'paid' order by created_at`],
  ['KNET ORDERS BY STATUS (all)',
    `select payment_status, cbk_status, count(*) as orders, min(created_at) as first_at, max(created_at) as last_at from orders where payment_method = 'knet' group by payment_status, cbk_status order by orders desc`],
  ['CASH ORDERS: the pending one',
    `select track_id, created_at, amount, fulfilment_status from orders where payment_method = 'cod' and payment_status = 'pending'`],
]

async function main() {
  const args = { config: arg('config') }
  let cred
  try { cred = credentials(args) } catch (e) { console.error('orders-trace-live-scan: ' + e.message); return 2 }
  const secrets = [cred.password, cred.user]
  const conn = new MySQL(cred)
  try { await conn.connect() } catch (e) { console.error('orders-trace-live-scan: cannot connect: ' + scrub(e.message, secrets)); return 2 }
  const gate = new Gate(conn)
  try { await gate.readOnly() } catch (e) { console.error('orders-trace-live-scan: ' + scrub(e.message, secrets)); await gate.end(); return 2 }
  out(`ORDERS TRACE LIVE SCAN (read-only, ${QUERIES.length} SELECTs)`)
  for (const [title, sql] of QUERIES) {
    out(`\n== ${title}`)
    try {
      const r = await gate.query(sql)
      if (!r.rows.length) { out('  (no rows)'); continue }
      out('  ' + r.columns.join(' | '))
      for (const row of r.rows) out('  ' + row.map((c) => (c === null ? 'NULL' : c)).join(' | '))
    } catch (e) { out('  (could not run: ' + scrub(e.message, secrets).slice(0, 160) + ')') }
  }
  await gate.end()
  out('\nORDERS_TRACE_DONE')
  return 0
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().then((c) => process.exit(c), (e) => { console.error('orders-trace-live-scan: ' + e.message); process.exit(2) })
