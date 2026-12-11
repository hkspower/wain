#!/usr/bin/env node
// BEST SELLERS (dropin/php-store/bestsellers.php): the ranking the home page's best-seller row is built from.
//
//   npm run test:bestsellers        needs the rig's MariaDB (bash scripts/sandbox.sh). Everything is written inside one transaction and
//                                   rolled back: the shop's data is not changed.
//
// WHAT IT HOLDS
//   1. THE RULE: units come from PAID, not-cancelled orders in the last 90 days (paid_at), ranked by units, ties by slug.
//   2. THE EXCLUSIONS: a cancelled, refunded, voided, pending or old order does not count; an inactive product and an unlisted one
//      (no price) never appear, however much they sold.
//   3. THE MINIMUM: with fewer than four listed products that sold, the answer is an empty list (the home page then shows nothing).
//   4. THE LIMIT: at most eight slugs, best first, and nothing but slugs.
//   5. MUTANTS: each rule is cut in a copy of the file; each cut must turn at least one check red.
import { execFile } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)
const HERE = dirname(fileURLToPath(import.meta.url))
const STORE = join(HERE, '../dropin/php-store')
let pass = 0
let fail = 0
const is = (ok, msg, detail = '') => { if (ok) { pass++; console.log('ok   ' + msg) } else { fail++; console.log('FAIL ' + msg + (detail ? '  - ' + detail : '')) } }
const head = (t) => console.log(`\n=== ${t} ${'='.repeat(Math.max(0, 62 - t.length))}`)

// The PHP side: builds one case inside a transaction, asks the ranking, and rolls back.
const DRIVER = `
$in = json_decode(stream_get_contents(STDIN), true);
require $in['dir'] . '/store.php';
require_once $in['dir'] . '/bestsellers.php';
$db = store_db();
$db->beginTransaction();
// The rig's database already holds orders from other suites. Inside this transaction (rolled back below) every existing order is
// parked as pending, so only the fixtures of each case can sell: the ranking is then exactly what the case wrote.
$db->exec("update orders set payment_status = 'pending'");
$now = time();
function at(int $daysAgo): string { global $now; return gmdate('Y-m-d H:i:s', $now - $daysAgo * 86400); }
function place(PDO $db, string $track, string $slug, int $qty, string $payment, string $fulfil, string $paidAt): void {
  $db->prepare('insert into orders (track_id, amount, subtotal, payment_status, payment_method, fulfilment_status, paid_at, created_at, customer_name, customer_phone) values (?,?,?,?,?,?,?,?,?,?)')
     ->execute([$track, 10, 10, $payment, 'cod', $fulfil, $paidAt, $paidAt, 'Test', '96500000000']);
  $oid = (int)$db->lastInsertId();
  $pid = $db->prepare('select id from products where slug = ?'); $pid->execute([$slug]); $pid = (int)$pid->fetchColumn();
  $db->prepare('insert into order_items (order_id, product_id, qty, unit_price, size) values (?,?,?,?,?)')->execute([$oid, $pid, $qty, 10, 'M']);
}
$out = [];
try {
  $seed = array_keys(store_listable_slugs($db));
  sort($seed);
  $s = array_slice($seed, 0, 12);
  $case = $in['case'];
  if ($case === 'ranking') {
    // A PROBE product, named to sort first and added last, so it has the highest id. The database returns the rows in id order, so a
    // sort that broke ties by input order alone would put the earlier-id product (tieB) first; the check below then fails.
    $db->exec("insert into products (slug, name_en, name_ar, price, category, active, image) values ('aaa-bsprobe', 'Probe', 'Probe', 5, 'men', 1, '/images/products/aaa-bsprobe.jpg')");
    $db->exec("insert into product_variants (sku, slug, size, stock) values ('BSPROBE-M', 'aaa-bsprobe', 'M', 5)");
    $tieA = 'aaa-bsprobe'; $tieB = $s[0];
    $rest = array_values(array_diff($s, [$tieB]));
    [$top, $low, $cx, $rf, $pd, $vd, $old, $inact, $unpr] = array_slice($rest, 0, 9);
    place($db, 'BSA1', $top, 6, 'paid', 'delivered', at(5));
    place($db, 'BSA2', $top, 4, 'paid', 'shipped', at(20));     // top: 10 units
    place($db, 'BSA3', $tieA, 7, 'paid', 'delivered', at(3));   // tie: 7
    place($db, 'BSA4', $tieB, 7, 'paid', 'delivered', at(3));   // tie: 7, the alphabetically later name
    place($db, 'BSA5', $low, 3, 'paid', 'packed', at(1));       // 3 units
    place($db, 'BSC1', $cx, 50, 'paid', 'cancelled', at(2));    // cancelled: out
    place($db, 'BSC2', $rf, 40, 'refunded', 'delivered', at(2)); // refunded: out
    place($db, 'BSC3', $pd, 30, 'pending', 'delivered', at(2)); // not paid: out
    place($db, 'BSC4', $vd, 25, 'voided', 'delivered', at(2));  // voided: out
    place($db, 'BSC5', $old, 20, 'paid', 'delivered', at(100)); // older than 90 days: out
    $db->prepare("update products set active = 0 where slug = ?")->execute([$inact]);
    place($db, 'BSC6', $inact, 60, 'paid', 'delivered', at(2)); // inactive product: out
    $db->prepare("update products set price = 0 where slug = ?")->execute([$unpr]);
    place($db, 'BSC7', $unpr, 60, 'paid', 'delivered', at(2)); // unlisted (no price): out
    $out['result'] = store_bestseller_slugs($db, 90, 8, $now);
    $out['expect'] = [$top, $tieA, $tieB, $low];
  } elseif ($case === 'few') {
    place($db, 'BSF1', $s[0], 5, 'paid', 'delivered', at(2));
    place($db, 'BSF2', $s[1], 4, 'paid', 'delivered', at(2));
    place($db, 'BSF3', $s[2], 3, 'paid', 'delivered', at(2));
    $out['result'] = store_bestseller_slugs($db, 90, 8, $now);
  } elseif ($case === 'limit') {
    for ($i = 0; $i < 10; $i++) place($db, 'BSL' . $i, $s[$i], 10 - $i, 'paid', 'delivered', at(2));
    $out['result'] = store_bestseller_slugs($db, 90, 8, $now);
    $out['expect'] = array_slice($s, 0, 8);
  } elseif ($case === 'empty') {
    $out['result'] = store_bestseller_slugs($db, 90, 8, $now);
  }
} finally { $db->rollBack(); }
echo json_encode($out, JSON_UNESCAPED_UNICODE);
`

async function php(input, dir = STORE) {
  const child = run('php', ['-d', 'memory_limit=512M', '-r', DRIVER], { maxBuffer: 16 << 20 })
  child.child.stdin.end(JSON.stringify({ dir, ...input }))
  const { stdout, stderr } = await child
  try { return JSON.parse(stdout) } catch (e) { throw new Error('php did not answer: ' + (stderr || stdout).slice(0, 400)) }
}

// Mutants: each cut is a plain text replacement in a copy of bestsellers.php. Each must fail at least one check.
const MUTANTS = [
  ['cancelled orders count', "and o.fulfilment_status <> 'cancelled' and o.paid_at", 'and o.paid_at'],
  ['refunded orders count', "where o.payment_status = 'paid' and o.fulfilment_status", "where o.payment_status in ('paid','refunded') and o.fulfilment_status"],
  ['unlisted products show', '$ranked = [];\n    foreach (store_filter_listable($db, $rows) as $p) {', '$ranked = [];\n    foreach ($rows as $p) {'],
  ['no minimum', 'if (count($ranked) < STORE_BESTSELLER_MIN_SHOWN) return [];', ''],
  ['no tie-break by slug', "($b['units'] <=> $a['units']) ?: strcmp($a['slug'], $b['slug'])", "($b['units'] <=> $a['units'])"],
  ['no 90-day window', "$cut = gmdate('Y-m-d H:i:s', ($now ?? time()) - max(1, $days) * 86400);", "$cut = '1970-01-01 00:00:00';"],
  ['inactive products show', 'where active = 1 and id in', 'where id in'],
]

// ------------------------------------------------------------------------------------------------ 1-2. the rule and the exclusions
head('1-2. the rule: paid, not cancelled, 90 days, ranked by units; the exclusions')
const r = await php({ case: 'ranking' })
const exp = r.expect
is(JSON.stringify(r.result) === JSON.stringify(exp), 'ranking: most units first, ties by slug, only paid orders in the window, the inactive and the unlisted left out',
  `got ${JSON.stringify(r.result)} expected ${JSON.stringify(exp)}`)
is(Array.isArray(r.result) && r.result.every((x) => typeof x === 'string'), 'the answer is a list of slugs (strings), nothing else')

// ------------------------------------------------------------------------------------------------ 3. the minimum
head('3. the minimum: fewer than four listed products with sales shows nothing')
const few = await php({ case: 'few' })
is(Array.isArray(few.result) && few.result.length === 0, 'three products with sales: the answer is an empty list', JSON.stringify(few.result))
const none = await php({ case: 'empty' })
is(Array.isArray(none.result) && none.result.length === 0, 'no orders at all: an empty list, not an error', JSON.stringify(none.result))

// ------------------------------------------------------------------------------------------------ 4. the limit
head('4. the limit: at most eight, best first')
const lim = await php({ case: 'limit' })
is(JSON.stringify(lim.result) === JSON.stringify(lim.expect), 'ten sellers: exactly the eight best, in order', `got ${lim.result.length}`)

// ------------------------------------------------------------------------------------------------ 5. mutants
head('5. mutants: each rule cut in a copy turns a check red')
const tmp = mkdtempSync(join(tmpdir(), 'bestsellers-mut-'))
try {
  const original = readFileSync(join(STORE, 'bestsellers.php'), 'utf8')
  for (const [name, from, to] of MUTANTS) {
    if (!original.includes(from)) { is(false, `MUTANT ${name}: the cut text is in the file`, from.slice(0, 60)); continue }
    const copy = join(tmp, name.replace(/\W+/g, '-'))
    cpSync(STORE, copy, { recursive: true })
    writeFileSync(join(copy, 'bestsellers.php'), original.replace(from, to))
    const a = await php({ case: 'ranking' }, copy)
    const b = await php({ case: 'few' }, copy)
    const c = await php({ case: 'limit' }, copy)
    const red = JSON.stringify(a.result) !== JSON.stringify(a.expect) || b.result.length !== 0 || JSON.stringify(c.result) !== JSON.stringify(c.expect)
    is(red, `MUTANT ${name}: a check goes red with the rule cut`)
  }
} finally { rmSync(tmp, { recursive: true, force: true }) }

console.log(`\n${pass} ok, ${fail} FAIL`)
process.exit(fail ? 1 : 0)
