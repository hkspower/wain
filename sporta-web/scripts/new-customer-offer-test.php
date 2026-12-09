<?php
// The new-customer offer (dropin/php-store/store.php: store_new_customer_offer, store_discounts_for): a signed-in account's first
// N orders get P% off the goods.
//
//   php scripts/new-customer-offer-test.php
//
// A PRIVATE database (sporta_offer_test, created and dropped here) built from install.mysql.sql, so the rig's data is never
// touched. Needs the MariaDB socket the rig uses, as root.
declare(strict_types=1);

$root = dirname(__DIR__);
require_once $root . '/dropin/php-store/store.php';

$fails = 0;
$ok = static function (string $name, bool $cond, string $detail = '') use (&$fails): void {
    if ($cond) { echo "ok   {$name}\n"; return; }
    $fails++;
    echo "FAIL {$name}" . ($detail !== '' ? "  — {$detail}" : '') . "\n";
};

$admin = new PDO('mysql:unix_socket=/run/mysqld/mysqld.sock;charset=utf8mb4', 'root', '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$admin->exec('drop database if exists sporta_offer_test');
$admin->exec('create database sporta_offer_test character set utf8mb4 collate utf8mb4_unicode_ci');
$install = $root . '/dropin/php-store/install.mysql.sql';
exec('mariadb --socket=/run/mysqld/mysqld.sock -uroot sporta_offer_test < ' . escapeshellarg($install) . ' 2>&1', $out, $code);
$ok('the install file loads into the private database', $code === 0, implode(' ', array_slice($out, -2)));

$db = new PDO('mysql:unix_socket=/run/mysqld/mysqld.sock;dbname=sporta_offer_test;charset=utf8mb4', 'root', '', [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
$db->exec("insert into customer_accounts (name, email, password_hash) values ('New', 'new@example.test', 'x')");
$acct = (int)$db->lastInsertId();
$db->exec("insert into customer_accounts (name, email, password_hash) values ('Old', 'old@example.test', 'x')");
$other = (int)$db->lastInsertId();

// an order row with the columns the offer reads (payment and fulfilment), the rest taking the install's defaults
$order = static function (PDO $db, ?int $account, string $pay, string $ful): void {
    $st = $db->prepare("insert into orders (track_id, amount, subtotal, delivery_fee, discount_amount, refunded_amount,
        payment_status, payment_method, fulfilment_status, customer_account_id, customer_name, customer_phone,
        customer_governorate, customer_area, customer_block, customer_street, customer_building, customer_email, created_at)
        values (?, 10, 10, 0, 0, 0, ?, 'cod', ?, ?, 'T', '0', 'Capital', 'Kuwait City', 'x', 'y', '1', 't@example.test', utc_timestamp())");
    $st->execute([bin2hex(random_bytes(6)), $pay, $ful, $account]);
};
$setting = static function (PDO $db, ?string $json): void {
    $db->exec("delete from settings where name = 'new_customer_offer'");
    if ($json !== null) {
        $st = $db->prepare("insert into settings (name, value) values ('new_customer_offer', ?)");
        $st->execute([$json]);
    }
    // one request reads a setting once (store_setting_row caches it); a test changes it between checks, so it clears the cache
    store_setting_row($db, 'new_customer_offer', true);
};
$lines = [['line_fils' => 10000, 'category' => 'men']]; // 10.000 KWD of goods
$offerOf = static function (array $res): ?array {
    foreach ($res['applied'] as $a) if ((int)$a['id'] === 0) return $a;
    return null;
};

// ---------------------------------------------------------------- the defaults (no settings row)
$setting($db, null);
$ok('the defaults are on, 30 percent, 3 orders', store_new_customer_offer_config($db) === ['enabled' => true, 'percent' => 30, 'orders' => 3]);

// ---------------------------------------------------------------- who qualifies
$res = store_discounts_for($db, $lines, 10000, null, null);
$ok('a guest (no account) gets no offer', $offerOf($res) === null && $res['total_fils'] === 0);

$res = store_discounts_for($db, $lines, 10000, null, $acct);
$o = $offerOf($res);
$ok('a new account with no orders gets 30 percent of the goods: 3.000 KWD', $o !== null && $o['fils'] === 3000 && $res['total_fils'] === 3000, json_encode($res));
$ok('the offer is labelled as the new-customer offer', $o !== null && str_starts_with((string)$o['label'], 'New customer: 30%'), (string)($o['label'] ?? ''));

// two placed orders: still the first three
$order($db, $acct, 'paid', 'delivered');
$order($db, $acct, 'pending', 'packed');
$ok('an account with 2 placed orders still gets it', $offerOf(store_discounts_for($db, $lines, 10000, null, $acct)) !== null);

// a failed payment and a cancelled order do not count: the third placed order is the last one
$order($db, $acct, 'failed', 'unfulfilled');
$order($db, $acct, 'pending', 'cancelled');
$ok('a failed payment and a cancelled order do not use up the offer', $offerOf(store_discounts_for($db, $lines, 10000, null, $acct)) !== null);

// three placed: no more
$order($db, $acct, 'paid', 'unfulfilled');
$ok('after 3 placed orders there is no offer', $offerOf(store_discounts_for($db, $lines, 10000, null, $acct)) === null);

// a different account is unaffected by this one's history
$ok('another account with no orders still gets it', $offerOf(store_discounts_for($db, $lines, 10000, null, $other)) !== null);

// ---------------------------------------------------------------- the settings
$setting($db, '{"enabled":false,"percent":30,"orders":3}');
$ok('switched off: no offer for anyone', $offerOf(store_discounts_for($db, $lines, 10000, null, $other)) === null);

$setting($db, '{"enabled":true,"percent":20,"orders":1}');
$ok('a setting of 20 percent and 1 order gives 20 percent', ($offerOf(store_discounts_for($db, $lines, 10000, null, $other))['fils'] ?? -1) === 2000);
$ok('a setting of 1 order: an account with 1 placed order gets none', $offerOf(store_discounts_for($db, $lines, 10000, null, $acct)) === null);

$setting($db, '{"enabled":true,"percent":"x","orders":99}');
$ok('a malformed setting reads as the defaults (30 percent, 3 orders)', store_new_customer_offer_config($db) === ['enabled' => true, 'percent' => 30, 'orders' => 3]);

$setting($db, 'not json');
$ok('a setting that is not JSON reads as the defaults', store_new_customer_offer_config($db) === ['enabled' => true, 'percent' => 30, 'orders' => 3]);

$setting($db, null);

// ---------------------------------------------------------------- the cap, with a typed code
$db->exec("insert into discounts (kind, code, label, type, value, min_order, active) values ('code', 'HALF', 'Half off', 'percent', 50, 0, 1)");
$res = store_discounts_for($db, $lines, 10000, 'HALF', $other);
$total = $res['total_fils'];
$ok('a 50 percent code plus the offer is capped at 60 percent of the goods', $total === 6000, "total {$total}");
$ok('the offer, the best rule, survives the cap intact', ($offerOf($res)['fils'] ?? -1) === 3000, json_encode($res['applied']));

// ---------------------------------------------------------------- the usage claim
$claimed = store_discounts_claim($db, [['id' => 0, 'code' => null, 'label' => 'x', 'fils' => 3000]]);
$ok('a claim with only the virtual offer succeeds and counts nothing', $claimed === true);
$uses = (int)$db->query("select used_count from discounts where code = 'HALF'")->fetchColumn();
$ok('the code is not counted by an offer-only claim', $uses === 0, "used {$uses}");
$claimed = store_discounts_claim($db, [['id' => 0, 'code' => null, 'label' => 'x', 'fils' => 3000], ['id' => (int)$db->query("select id from discounts where code = 'HALF'")->fetchColumn(), 'code' => 'HALF', 'label' => 'Half', 'fils' => 1000]]);
$uses = (int)$db->query("select used_count from discounts where code = 'HALF'")->fetchColumn();
$ok('a claim with the offer and a code counts the code once', $claimed === true && $uses === 1, "used {$uses}");

// ---------------------------------------------------------------- done
$admin->exec('drop database if exists sporta_offer_test');
echo $fails === 0 ? "\nnew-customer-offer: all checks passed\n" : "\nnew-customer-offer: {$fails} check(s) failed\n";
exit($fails === 0 ? 0 : 1);
