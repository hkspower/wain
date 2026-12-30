<?php
// INVOICE BACKFILL, run on the live server (owner, 2026-12-30: "update old order with sporta invoice system").
//
// Gives an invoice number to every PAID order that has none, in the order they were paid, through the same function the
// payment path uses (store_invoice_backfill -> store_invoice_number_issue). Nothing else is written: orders are read only.
//
//   php invoice-backfill.php plan  <invoice-number.php> <secrets dir> <backup dir>
//   php invoice-backfill.php apply <invoice-number.php> <secrets dir> <backup dir>
//
// plan  : reads everything, prints counts, writes nothing.
// apply : first saves the invoice tables and the paid-order dates to <backup dir> (mode 0600), then numbers the orders,
//         then checks the result (every order numbered once, no shared number, the counter ahead of the highest number).
//
// The secrets dir holds three files, db_name, db_user and db_pass (the shop's own database account, the same files the
// store reads). Nothing secret is printed. Exit 0 on success, 1 on any failure.
declare(strict_types=1);

const PAID_STATES = "('paid','refunded','voided')";

function out(string $line): void { fwrite(STDOUT, $line . "\n"); }
function fail(string $why): never { fwrite(STDERR, "BACKFILL_FAIL $why\n"); exit(1); }

if ($argc !== 5 || !in_array($argv[1], ['plan', 'apply'], true)) {
    fail('usage: php invoice-backfill.php plan|apply <invoice-number.php> <secrets dir> <backup dir>');
}
[, $mode, $lib, $secretsDir, $backupDir] = $argv;
if (!is_file($lib)) fail('invoice-number.php not found');
require_once $lib;

function secret(string $dir, string $name): string
{
    $path = $dir . '/' . $name;
    if (!is_file($path)) fail("secret file missing: $name");
    $value = trim((string) file_get_contents($path));
    if ($value === '') fail("secret file empty: $name");
    return $value;
}

try {
    $dsn = 'mysql:host=mariadb;port=3306;dbname=' . secret($secretsDir, 'db_name') . ';charset=utf8mb4';
    $db = new PDO($dsn, secret($secretsDir, 'db_user'), secret($secretsDir, 'db_pass'), [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
} catch (Throwable $e) {
    fail('database connection refused (' . get_class($e) . ')');
}

// The state before anything is written.
$before = [
    'orders_paid' => (int) $db->query("select count(*) from orders where payment_status in " . PAID_STATES)->fetchColumn(),
    'invoice_numbers' => (int) $db->query('select count(*) from invoice_numbers')->fetchColumn(),
    'counter' => (int) $db->query('select coalesce(max(last_no), 0) from invoice_counter')->fetchColumn(),
];
out('before: ' . json_encode($before));

if ($mode === 'plan') {
    $plan = store_invoice_backfill($db, false);
    out('plan: ' . json_encode($plan));
    out('BACKFILL_PLAN_OK nothing was written');
    exit(0);
}

// APPLY. Backup first; the run stops if the backup cannot be written.
$stamp = gmdate('Ymd\THis\Z');
$dir = rtrim($backupDir, '/') . '/invoice-backfill-' . $stamp;
if (!is_dir($dir) && !mkdir($dir, 0700, true)) fail('cannot create backup folder');
$backup = [
    'taken' => $stamp,
    'invoice_numbers' => $db->query('select * from invoice_numbers order by order_id')->fetchAll(),
    'invoice_counter' => $db->query('select * from invoice_counter')->fetchAll(),
    'paid_orders' => $db->query("select id, payment_status, paid_at from orders where payment_status in " . PAID_STATES . " order by id")->fetchAll(),
];
$file = $dir . '/before.json';
if (file_put_contents($file, json_encode($backup, JSON_PRETTY_PRINT)) === false) fail('cannot write backup');
chmod($file, 0600);
out("backup: $dir (" . count($backup['paid_orders']) . ' paid orders)');

$result = store_invoice_backfill($db, true);
out('apply: ' . json_encode($result));

// Verify.
$checks = [];
$checks['every paid order with a date is numbered'] = (int) $db->query(
    "select count(*) from orders where payment_status in " . PAID_STATES . " and paid_at is not null
       and unix_timestamp(paid_at) <= unix_timestamp() and id not in (select order_id from invoice_numbers)")->fetchColumn() === 0;
$checks['no number is shared'] = (int) $db->query(
    'select count(*) from (select number from invoice_numbers group by number having count(*) > 1) d')->fetchColumn() === 0;
$checks['one number per order'] = (int) $db->query(
    'select count(*) from (select order_id from invoice_numbers group by order_id having count(*) > 1) d')->fetchColumn() === 0;
$maxNumber = (int) $db->query('select coalesce(max(number), 0) from invoice_numbers')->fetchColumn();
$counter = (int) $db->query('select coalesce(max(last_no), 0) from invoice_counter')->fetchColumn();
$checks['counter is not behind the highest number'] = $counter >= $maxNumber;
$after = [
    'invoice_numbers' => (int) $db->query('select count(*) from invoice_numbers')->fetchColumn(),
    'highest_number' => $maxNumber,
    'counter' => $counter,
    'paid_without_date' => $result['paid_without_date'] ?? null,
    'paid_in_future' => $result['paid_in_future'] ?? null,
];
out('after: ' . json_encode($after));
$failed = array_keys(array_filter($checks, fn($ok) => !$ok));
foreach ($checks as $name => $ok) out(($ok ? 'ok   ' : 'FAIL ') . $name);
if ($failed) fail('checks failed: ' . implode('; ', $failed) . ". Restore from $file if needed.");
out("BACKFILL_APPLY_OK backup $dir");
exit(0);
