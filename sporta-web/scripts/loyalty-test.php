<?php
// Loyalty points, phase 1 (dropin/php-store/loyalty.php): points earned on a paid order.
//
//   php scripts/loyalty-test.php
//
// Pure rules first (the arithmetic, the settings check, the defaults), then the database: a
// PRIVATE database (sporta_loyalty_test, created and dropped here) built from install.mysql.sql,
// so the rig's data is never touched. Needs the MariaDB socket the rig uses, as root.
declare(strict_types=1);

$root = dirname(__DIR__);
require_once $root . '/dropin/php-store/store.php';
require_once $root . '/dropin/php-store/loyalty.php';

$fails = 0;
$ok = static function (string $name, bool $cond, string $detail = '') use (&$fails): void {
    if ($cond) { echo "ok   {$name}\n"; return; }
    $fails++;
    echo "FAIL {$name}" . ($detail !== '' ? "  — {$detail}" : '') . "\n";
};

// ---------------------------------------------------------------- the arithmetic
$ok('1 KWD paid at 1 point per KWD is 1 point', store_loyalty_points_for(1000, 1) === 1);
$ok('12.500 KWD at 1 per KWD is 12 points (rounded down)', store_loyalty_points_for(12500, 1) === 12);
$ok('999 fils is 0 points', store_loyalty_points_for(999, 1) === 0);
$ok('a rate of 0 gives no points', store_loyalty_points_for(50000, 0) === 0);
$ok('a zero amount gives no points', store_loyalty_points_for(0, 5) === 0);
$ok('3 points per KWD on 10.000 KWD is 30 points', store_loyalty_points_for(10000, 3) === 30);
$ok('a negative amount gives no points', store_loyalty_points_for(-5000, 1) === 0);

// ---------------------------------------------------------------- the settings check (strict)
$good = store_loyalty_clean(['enabled' => true, 'earn_per_kwd' => 2]);
$ok('a valid setting is accepted', $good['ok'] === true && $good['value'] === ['enabled' => true, 'earn_per_kwd' => 2]);
$ok('a numeric string rate is accepted', store_loyalty_clean(['enabled' => false, 'earn_per_kwd' => '5'])['ok'] === true);
$ok('a rate above the maximum is refused', store_loyalty_clean(['enabled' => true, 'earn_per_kwd' => STORE_LOYALTY_MAX_EARN + 1])['error'] === 'invalid_loyalty_earn');
$ok('a negative rate is refused', store_loyalty_clean(['enabled' => true, 'earn_per_kwd' => -1])['error'] === 'invalid_loyalty_earn');
$ok('a fractional rate is refused, not rounded', store_loyalty_clean(['enabled' => true, 'earn_per_kwd' => 1.5])['error'] === 'invalid_loyalty_earn');
$ok('a text rate with letters is refused', store_loyalty_clean(['enabled' => true, 'earn_per_kwd' => '2x'])['error'] === 'invalid_loyalty_earn');
$ok('a missing enabled flag is refused', store_loyalty_clean(['earn_per_kwd' => 1])['error'] === 'invalid_loyalty_enabled');
$ok('an enabled flag that is not a boolean is refused', store_loyalty_clean(['enabled' => 'yes', 'earn_per_kwd' => 1])['error'] === 'invalid_loyalty_enabled');

// ---------------------------------------------------------------- the database
$admin = new PDO('mysql:unix_socket=/run/mysqld/mysqld.sock;charset=utf8mb4', 'root', '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$admin->exec('drop database if exists sporta_loyalty_test');
$admin->exec('create database sporta_loyalty_test character set utf8mb4 collate utf8mb4_unicode_ci');
$install = $root . '/dropin/php-store/install.mysql.sql';
$cmd = 'mariadb --socket=/run/mysqld/mysqld.sock -uroot sporta_loyalty_test < ' . escapeshellarg($install) . ' 2>&1';
exec($cmd, $out, $code);
$ok('the install file imports into the private database', $code === 0, implode(' | ', array_slice($out, -3)));

$db = new PDO('mysql:unix_socket=/run/mysqld/mysqld.sock;dbname=sporta_loyalty_test;charset=utf8mb4', 'root', '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);

$db->exec("insert into customer_accounts (name, email, password_hash) values ('Loyal', 'loyal@example.test', 'x')");
$acct = (int)$db->lastInsertId();
$guest = null;

// an order is seeded with only the columns the loyalty rule reads, the rest taking their defaults
$order = static function (PDO $db, string $amount, ?int $account, string $status): int {
    // The columns the orders table needs (the others take their defaults). refunded_amount and
    // discount_released have defaults in the install; the money columns are written here.
    $st = $db->prepare("insert into orders (track_id, amount, subtotal, delivery_fee, discount_amount, refunded_amount,
        payment_status, payment_method, fulfilment_status, customer_account_id, customer_name, customer_phone,
        customer_governorate, customer_area, customer_block, customer_street, customer_building, customer_email, created_at)
        values (?, ?, ?, 0, 0, 0, ?, 'cod', 'unfulfilled', ?, 'T', '0', 'Capital', 'Kuwait City', 'x', 'y', '1', 't@example.test', utc_timestamp())");
    $st->execute([bin2hex(random_bytes(6)), $amount, $amount, $status, $account]);
    return (int)$db->lastInsertId();
};
$points = static function (PDO $db, int $order): int {
    $q = $db->prepare('select coalesce(sum(points),0) from loyalty_points where order_id = ?');
    $q->execute([$order]);
    return (int)$q->fetchColumn();
};

// a paid order from a signed-in customer earns its points, once
$paid = $order($db, '12.500', $acct, 'paid');
$ok('a paid order earns 12 points at the default rate', store_loyalty_earn($db, $paid) === 12 && $points($db, $paid) === 12);
$ok('a second credit of the same order is a no-op', store_loyalty_earn($db, $paid) === 0 && $points($db, $paid) === 12);

// nothing earned without a signed-in customer, an unpaid order, or a sub-KWD total
$guestPaid = $order($db, '20.000', null, 'paid');
$ok('a guest order earns nothing', store_loyalty_earn($db, $guestPaid) === 0 && $points($db, $guestPaid) === 0);
$pending = $order($db, '20.000', $acct, 'pending');
$ok('an unpaid order earns nothing', store_loyalty_earn($db, $pending) === 0 && $points($db, $pending) === 0);
$tiny = $order($db, '0.900', $acct, 'paid');
$ok('a total under 1 KWD earns nothing', store_loyalty_earn($db, $tiny) === 0);
$ok('a missing order id earns nothing and does not throw', store_loyalty_earn($db, 0) === 0);

// the balance is the sum of the credits
$second = $order($db, '7.300', $acct, 'paid');
store_loyalty_earn($db, $second);
$ok('the balance is every credit so far (12 + 7 = 19)', store_loyalty_balance($db, $acct) === 19);
$ok('a customer with no credits has a balance of 0', store_loyalty_balance($db, 999999) === 0);

// the settings change the rate, and a disabled switch stops the credits
$db->exec("insert into settings (name, value) values ('loyalty', '{\"enabled\":true,\"earn_per_kwd\":3}')");
store_setting_row($db, 'loyalty', true);
$three = $order($db, '10.000', $acct, 'paid');
$ok('a changed rate applies to the next order (3 per KWD on 10 KWD = 30)', store_loyalty_earn($db, $three) === 30);
$db->exec("update settings set value = '{\"enabled\":false,\"earn_per_kwd\":3}' where name = 'loyalty'");
store_setting_row($db, 'loyalty', true);
$off = $order($db, '10.000', $acct, 'paid');
$ok('a disabled switch earns nothing', store_loyalty_earn($db, $off) === 0);
$db->exec("update settings set value = 'not json' where name = 'loyalty'");
store_setting_row($db, 'loyalty', true);
$cfg = store_loyalty_config($db);
$ok('a malformed setting reads as the defaults (enabled, 1 per KWD)', $cfg['enabled'] === true && $cfg['earn_per_kwd'] === 1);
$db->exec("delete from settings where name = 'loyalty'");
store_setting_row($db, 'loyalty', true);

// the settled-payment hook (store.php) credits the order too: the admin and the cash path use it
$viaHook = $order($db, '5.000', $acct, 'paid');
store_payment_settled($db, $viaHook, 'paid', 'unfulfilled');
$ok('store_payment_settled credits a paid order', $points($db, $viaHook) === 5);
store_payment_settled($db, $viaHook, 'paid', 'unfulfilled');
$ok('and credits it only once when settled again', $points($db, $viaHook) === 5);

// a migration not yet imported must cost the credit, never the payment
$db->exec('rename table loyalty_points to loyalty_points_away');
$missing = $order($db, '9.000', $acct, 'paid');
$thrown = false;
try { $n = store_loyalty_earn($db, $missing); } catch (Throwable $e) { $thrown = true; $n = -1; }
$ok('without the table the credit is skipped and nothing throws', !$thrown && $n === 0);
$ok('and the balance reads 0 without the table', store_loyalty_balance($db, $acct) === 0);
$db->exec('rename table loyalty_points_away to loyalty_points');

$admin->exec('drop database if exists sporta_loyalty_test');
echo $fails === 0 ? "\nall loyalty checks passed\n" : "\n{$fails} loyalty check(s) FAILED\n";
exit($fails === 0 ? 0 : 1);
