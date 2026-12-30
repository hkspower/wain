#!/usr/bin/env node
// INVOICE NUMBERS (2026-12-30, owner: "make invoice system", "on payment, no gaps").
//
// dropin/php-store/invoice-number.php is the one place an invoice number is issued. It runs INSIDE the payment's own
// transaction (the KNET and T-Pay settlements, the admin's two paid paths). This suite drives the REAL function against
// a private MariaDB built from the shop's own install file, and holds:
//   THE SEQUENCE            the first paid order gets 1, the next 2; the label is INV- and six digits
//   ONE NUMBER PER ORDER    asking again for the same order returns the number it already has, and takes no new one
//   NO GAPS                 a payment that rolls back takes its number back with it: the next order gets the next number
//   THE TRANSACTION RULE    a number cannot be issued outside a transaction (it could survive a rolled-back payment)
//   THE COUNTER AGREES      the counter equals the highest number issued, and every order that holds a number holds one
//
// Run: npm run test:invoice-numbers        (needs MariaDB and PHP: the rig, race-rig.mjs)
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const WEB = join(here, '..')
const { startRig } = await import('./lib/race-rig.mjs')
const LIB = join(WEB, 'dropin', 'php-store', 'invoice-number.php')
const MIGRATION = join(WEB, 'dropin', 'php-store', 'invoice.mysql.sql')

let pass = 0, fail = 0
const ok = (cond, label, detail = '') => {
  if (cond) { pass++; console.log(`ok   ${label}`) }
  else { fail++; console.log(`FAIL ${label}${detail ? `  — ${detail}` : ''}`) }
}

const rig = await startRig({ workers: 2 })
if (rig.skip) {
  console.log(`${rig.broken ? 'NOT RUN' : 'SKIP'} invoice-numbers: ${rig.skip}`)
  process.exit(rig.broken ? 1 : 0)
}

// The PHP driver: it opens the rig's database as root over the socket and calls the real functions. It prints one JSON
// object with what happened at each step, so the assertions below read plain facts.
const driver = (lib) => `<?php
declare(strict_types=1);
require ${JSON.stringify(lib)};
$db = new PDO('mysql:unix_socket=${rig.SOCK};dbname=race;charset=utf8mb4', 'root', '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$r = [];
$id = fn(string $t) => (int) $db->query("select id from orders where track_id = '" . $t . "'")->fetchColumn();
$A = $id('INVA0001'); $B = $id('INVB0001'); $C = $id('INVC0001'); $D = $id('INVD0001');

$db->beginTransaction();
$r['A_first'] = store_invoice_number_issue($db, $A);
$r['A_label'] = store_invoice_label($r['A_first']);
$r['A_again'] = store_invoice_number_issue($db, $A);
$db->commit();

$db->beginTransaction();
$r['B_rolled'] = store_invoice_number_issue($db, $B);
$db->rollBack();

$db->beginTransaction();
$r['C_next'] = store_invoice_number_issue($db, $C);
$db->commit();

try { store_invoice_number_issue($db, $D); $r['outside_tx'] = 'issued'; }
catch (RuntimeException $e) { $r['outside_tx'] = 'refused'; }

$r['counter'] = (int) $db->query('select last_no from invoice_counter where id = 1')->fetchColumn();
$r['max_issued'] = (int) $db->query('select max(number) from invoice_numbers')->fetchColumn();
$r['holders'] = (int) $db->query('select count(*) from invoice_numbers')->fetchColumn();
$r['B_holds'] = store_invoice_number_for($db, $B);
echo json_encode($r);
`

try {
  // The shop's own migration, then three orders to number (the rig's schema is the install file's).
  await rig.sql(readFileSync(MIGRATION, 'utf8'))
  for (const t of ['INVA0001', 'INVB0001', 'INVC0001', 'INVD0001']) {
    await rig.sql(`insert into orders (track_id, amount, subtotal, payment_status, payment_method, fulfilment_status, customer_name, customer_phone, customer_governorate, customer_area, created_at) values ('${t}', 1.000, 1.000, 'paid', 'knet', 'unfulfilled', 'Test', '99001122', 'capital', 'Kaifan', '2026-12-30 08:00:00')`)
  }

  const dir = mkdtempSync(join(tmpdir(), 'invoice-numbers-'))
  const file = join(dir, 'driver.php')
  writeFileSync(file, driver(LIB))
  const raw = execFileSync('php', [file], { encoding: 'utf8' }).trim()
  const r = JSON.parse(raw)

  ok(r.A_first === 1 && r.C_next === 2, `the sequence: the first paid order is 1, the next 2 (got ${r.A_first} and ${r.C_next})`)
  ok(r.A_label === 'INV-000001', `the label is INV- and six digits (got ${r.A_label})`)
  ok(r.A_again === 1, `one number per order: asking again for the same order gives 1 back (got ${r.A_again})`)
  ok(r.B_rolled === 2 && r.B_holds === null, `a payment that rolls back does not keep its number (B was given 2 and then rolled back; B holds ${r.B_holds})`)
  ok(r.C_next === 2, `no gaps: after the rollback the next order gets 2, not 4 (got ${r.C_next})`)
  ok(r.outside_tx === 'refused', `a number cannot be issued outside a transaction (got ${r.outside_tx})`)
  ok(r.counter === 2 && r.max_issued === 2, `the counter (${r.counter}) equals the highest number issued (${r.max_issued})`)
  ok(r.holders === 2, `two orders hold a number, and only those (got ${r.holders})`)

  // BACKFILL: the paid orders that predate the rule are numbered in the order they were paid; an unpaid one is not.
  for (const [t, paid] of [['INVE0001', "'2026-12-29 10:00:00'"], ['INVF0001', "'2026-12-29 09:00:00'"], ['INVG0001', 'null']]) {
    await rig.sql(`insert into orders (track_id, amount, subtotal, payment_status, payment_method, fulfilment_status, customer_name, customer_phone, customer_governorate, customer_area, created_at, paid_at) values ('${t}', 1.000, 1.000, '${paid === 'null' ? 'pending' : 'paid'}', 'cod', 'unfulfilled', 'Test', '99001122', 'capital', 'Kaifan', '2026-12-29 08:00:00', ${paid})`)
  }
  const bfFile = join(dir, 'backfill.php')
  writeFileSync(bfFile, `<?php
declare(strict_types=1);
require ${JSON.stringify(LIB)};
$db = new PDO('mysql:unix_socket=${rig.SOCK};dbname=race;charset=utf8mb4', 'root', '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$num = fn(string $t) => $db->query("select n.number from invoice_numbers n join orders o on o.id = n.order_id where o.track_id = '" . $t . "'")->fetchColumn();
$out = [];
$out['dry'] = store_invoice_backfill($db, false);
$out['holders_after_dry'] = (int) $db->query('select count(*) from invoice_numbers')->fetchColumn();
$out['apply'] = store_invoice_backfill($db, true);
$out['F'] = $num('INVF0001'); $out['E'] = $num('INVE0001'); $out['G'] = $num('INVG0001');
$out['again'] = store_invoice_backfill($db, true);
echo json_encode($out);
`)
  const bf = JSON.parse(execFileSync('php', [bfFile], { encoding: 'utf8' }).trim())
  ok(bf.dry.would_number === 2 && bf.holders_after_dry === 2, `backfill dry run counts the two paid orders without a number and writes nothing (got ${bf.dry.would_number}, holders ${bf.holders_after_dry})`)
  ok(bf.apply.numbered === 2 && Number(bf.F) === 3 && Number(bf.E) === 4, `backfill numbers them in the order they were paid: the earlier payment (INVF) gets 3, the later (INVE) 4 (got F=${bf.F}, E=${bf.E})`)
  ok(bf.G === null || bf.G === false, `an unpaid order is not numbered (got ${JSON.stringify(bf.G)})`)
  ok(bf.again.numbered === 0, `a second backfill numbers nothing (got ${bf.again.numbered})`)
  // BACKFILL FILTERS (review of 2026-12-30): a pending order with a stray date, a paid order with no date and a date in
  // the future are never numbered; the paid-without-date and future counts are reported.
  for (const [t, status, paid] of [
    ['INVJ0001', 'pending', "'2026-12-29 11:00:00'"],
    ['INVK0001', 'paid', 'null'],
    ['INVL0001', 'paid', 'utc_timestamp() + interval 2 day'],
  ]) {
    await rig.sql(`insert into orders (track_id, amount, subtotal, payment_status, payment_method, fulfilment_status, customer_name, customer_phone, customer_governorate, customer_area, created_at, paid_at) values ('${t}', 1.000, 1.000, '${status}', 'cod', 'unfulfilled', 'Test', '99001122', 'capital', 'Kaifan', '2026-12-29 08:00:00', ${paid})`)
  }
  const fltFile = join(dir, 'filters.php')
  writeFileSync(fltFile, `<?php
declare(strict_types=1);
require ${JSON.stringify(LIB)};
$db = new PDO('mysql:unix_socket=${rig.SOCK};dbname=race;charset=utf8mb4', 'root', '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$out = [];
$out['dry'] = store_invoice_backfill($db, false);
$out['J'] = (int) $db->query("select count(*) from invoice_numbers n join orders o on o.id = n.order_id where o.track_id = 'INVJ0001'")->fetchColumn();
$out['L'] = (int) $db->query("select count(*) from invoice_numbers n join orders o on o.id = n.order_id where o.track_id = 'INVL0001'")->fetchColumn();
$out['K'] = (int) $db->query("select count(*) from invoice_numbers n join orders o on o.id = n.order_id where o.track_id = 'INVK0001'")->fetchColumn();
echo json_encode($out);
`)
  const flt = JSON.parse(execFileSync('php', [fltFile], { encoding: 'utf8' }).trim())
  ok(flt.dry.would_number === 0, `backfill: no pending order with a stray date, a future date or a missing date is numbered (would number ${flt.dry.would_number})`)
  // Paid with no date: B and D from the first fixture (they were paid, but the fixture never set a date) and K here.
  ok(flt.dry.paid_without_date === 3 && flt.dry.paid_in_future === 1, `backfill: paid orders with no date (B, D, K: ${flt.dry.paid_without_date}) and one dated in the future (L: ${flt.dry.paid_in_future}) are reported`)
  ok(flt.J === 0 && flt.L === 0 && flt.K === 0, `backfill: none of those three holds a number (J ${flt.J}, K ${flt.K}, L ${flt.L})`)

  // FAIL-SOFT (review of 2026-12-30): a missing invoice table must not leave a paid order unpaid. The payment transaction
  // still commits, the number is simply not issued, and the public read returns null instead of an error.
  await rig.sql("insert into orders (track_id, amount, subtotal, payment_status, payment_method, fulfilment_status, customer_name, customer_phone, customer_governorate, customer_area, created_at) values ('INVM0001', 1.000, 1.000, 'pending', 'knet', 'unfulfilled', 'Test', '99001122', 'capital', 'Kaifan', '2026-12-29 08:00:00')")
  const sfFile = join(dir, 'softfail.php')
  writeFileSync(sfFile, `<?php
declare(strict_types=1);
require ${JSON.stringify(LIB)};
$db = new PDO('mysql:unix_socket=${rig.SOCK};dbname=race;charset=utf8mb4', 'root', '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$m = (int) $db->query("select id from orders where track_id = 'INVM0001'")->fetchColumn();
$db->exec('rename table invoice_numbers to invoice_numbers_away');
$out = [];
$before = (int) $db->query('select last_no from invoice_counter where id = 1')->fetchColumn();
$db->beginTransaction();
$db->exec("update orders set payment_status = 'paid', paid_at = utc_timestamp() where id = $m");
$out['number'] = store_invoice_number_try($db, $m);
$db->commit();
$out['status'] = $db->query("select payment_status from orders where id = $m")->fetchColumn();
$out['read'] = store_invoice_number_read($db, $m);
$db->exec('rename table invoice_numbers_away to invoice_numbers');
$out['counter_delta'] = (int) $db->query('select last_no from invoice_counter where id = 1')->fetchColumn() - $before;
echo json_encode($out);
`)
  const sf = JSON.parse(execFileSync('php', [sfFile], { encoding: 'utf8' }).trim())
  ok(sf.status === 'paid', `fail-soft: the payment commits when the invoice table is missing (status ${sf.status})`)
  ok(sf.number === null && sf.read === null, `fail-soft: no number is issued and the read answers null (number ${JSON.stringify(sf.number)}, read ${JSON.stringify(sf.read)})`)
  ok(sf.counter_delta === 0, `fail-soft: the counter does not move on the failed attempt (moved by ${sf.counter_delta})`)

  // RETRY AND ERROR CLASSES (review of 322dd502): a deadlock or a lock timeout rolls back the whole payment, so the
  // numbering must rethrow it for the caller to retry; a missing table is the only error the payment carries on past.
  await rig.sql('drop trigger if exists invoice_numbers_deadlock')
  await rig.sql("insert into orders (track_id, amount, subtotal, payment_status, payment_method, fulfilment_status, customer_name, customer_phone, customer_governorate, customer_area, created_at) values ('INVM0002', 1.000, 1.000, 'pending', 'knet', 'unfulfilled', 'Test', '99001122', 'capital', 'Kaifan', '2026-12-29 08:00:00')")
  const rtFile = join(dir, 'retry.php')
  writeFileSync(rtFile, `<?php
declare(strict_types=1);
require ${JSON.stringify(LIB)};
$db = new PDO('mysql:unix_socket=${rig.SOCK};dbname=race;charset=utf8mb4', 'root', '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$out = [];
$mk = function (string $state, int $code): PDOException { $e = new PDOException('x'); $e->errorInfo = [$state, $code, 'x']; return $e; };
$out['c_deadlock'] = store_invoice_is_retryable($mk('40001', 1213));
$out['c_lockwait'] = store_invoice_is_retryable($mk('HY000', 1205));
$out['c_dup'] = store_invoice_is_retryable($mk('23000', 1062));
$out['m_missing'] = store_invoice_is_missing_table($mk('42S02', 1146));
$out['m_dup'] = store_invoice_is_missing_table($mk('23000', 1062));
$m = (int) $db->query("select id from orders where track_id = 'INVM0002'")->fetchColumn();
$db->exec("create trigger invoice_numbers_deadlock before insert on invoice_numbers for each row signal sqlstate '40001' set message_text = 'simulated deadlock'");
$db->beginTransaction();
$db->exec("update orders set payment_status = 'paid', paid_at = utc_timestamp() where id = $m");
try { store_invoice_number_try($db, $m); $out['rethrown'] = false; }
catch (PDOException $e) { $out['rethrown'] = store_invoice_is_retryable($e); }
if ($db->inTransaction()) $db->rollBack();
$db->exec('drop trigger invoice_numbers_deadlock');
echo json_encode($out);
`)
  const rt = JSON.parse(execFileSync('php', [rtFile], { encoding: 'utf8' }).trim())
  ok(rt.c_deadlock === true && rt.c_lockwait === true, `retry: a deadlock (1213) and a lock wait timeout (1205) are retryable (${rt.c_deadlock}, ${rt.c_lockwait})`)
  ok(rt.c_dup === false && rt.m_dup === false && rt.m_missing === true, `retry: a duplicate key is not retryable and not a missing table; a missing table is (dup ${rt.c_dup}, missing ${rt.m_missing})`)
  ok(rt.rethrown === true, `retry: a deadlock during numbering is rethrown so the payment is retried, not carried on (${rt.rethrown})`)
  await rig.sql('drop trigger if exists invoice_numbers_deadlock')

  // A mutant: the transaction refusal removed. The same driver must then report "issued" outside a transaction.
  const mut = readFileSync(LIB, 'utf8').replace("if (!$db->inTransaction()) {", 'if (false) {')
  const mutFile = join(dir, 'mutant.php')
  writeFileSync(join(dir, 'invoice-number.php'), mut)
  writeFileSync(mutFile, driver(join(dir, 'invoice-number.php')))
  const mr = JSON.parse(execFileSync('php', [mutFile], { encoding: 'utf8' }).trim())
  ok(mr.outside_tx === 'issued', 'mutant (transaction refusal removed): the outside-transaction case goes red, as it should')
  rmSync(dir, { recursive: true, force: true })
} finally {
  rig.stop()
}

console.log(`\n${pass} ok, ${fail} FAIL`)
process.exit(fail ? 1 : 0)
