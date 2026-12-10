<?php
// Loyalty points, phase 1: EARNING on a paid order.
//
// The rule (owner, 2026-12-04): a signed-in customer earns points on what they paid, at
// `earn_per_kwd` points per 1 KWD (default 1). The rate is a setting in /backends, so it
// changes without a code change. Redeeming points at checkout is phase 2 and is NOT here:
// nothing in this file changes a price, a discount or an order total.
//
// Where the points are written. An order is credited when it becomes PAID, from the four
// places that set payment_status = 'paid':
//   - store_payment_settled() (store.php): cash collected and bank settled in /backends;
//   - knet.php and callback.php (T-Pay): the gateway's own paid transition, in its own
//     transaction, beside the fulfilment queue.
// Each call is idempotent: loyalty_points has one row per order (unique on order_id), so
// a callback that repeats, or an admin who settles twice, credits the order once.
//
// Never throws into a payment: a missing table (migration not yet imported) or a bad
// setting returns 0 and the payment goes on. A customer who checked out signed out earns
// nothing (no account to credit).
//
// Open, for phase 2: a REFUNDED or VOIDED order keeps its points for now. Reversing them
// belongs with the refund routes (payment-records.php) and is a decision for the owner.

const STORE_LOYALTY_DEFAULT_EARN = 1;   // points per 1 KWD paid
const STORE_LOYALTY_MAX_EARN = 100;     // a sane upper bound for the setting

// The stored setting, sanitised. A missing or malformed row reads as the defaults, so a
// hand-edited settings row can never stop a payment.
function store_loyalty_config(PDO $db): array {
    $raw = [];
    try {
        $raw = store_setting_row($db, 'loyalty');
    } catch (Throwable $e) {
        $raw = [];
    }
    $enabled = array_key_exists('enabled', $raw) ? $raw['enabled'] : true;
    if (!is_bool($enabled)) $enabled = !($enabled === 0 || $enabled === '0' || $enabled === 'false');
    $earn = array_key_exists('earn_per_kwd', $raw) ? $raw['earn_per_kwd'] : STORE_LOYALTY_DEFAULT_EARN;
    if (!is_numeric($earn)) $earn = STORE_LOYALTY_DEFAULT_EARN;
    $earn = (int)$earn;
    if ($earn < 0 || $earn > STORE_LOYALTY_MAX_EARN) $earn = STORE_LOYALTY_DEFAULT_EARN;
    return ['enabled' => $enabled, 'earn_per_kwd' => $earn];
}

// Checks a settings save. Returns ['ok' => true, 'value' => [...]] or ['ok' => false, 'error' => token].
// Strict: a value the admin typed that is not a whole number in range is refused, not rounded.
function store_loyalty_clean(array $in): array {
    if (!array_key_exists('enabled', $in) || !is_bool($in['enabled'])) {
        return ['ok' => false, 'error' => 'invalid_loyalty_enabled'];
    }
    $earn = $in['earn_per_kwd'] ?? null;
    if (is_string($earn) && preg_match('/^\d{1,3}$/', trim($earn))) $earn = (int)trim($earn);
    if (!is_int($earn) || $earn < 0 || $earn > STORE_LOYALTY_MAX_EARN) {
        return ['ok' => false, 'error' => 'invalid_loyalty_earn'];
    }
    return ['ok' => true, 'value' => ['enabled' => $in['enabled'], 'earn_per_kwd' => $earn]];
}

// Points for an amount in fils. Integer arithmetic, rounded DOWN: the customer never gets a
// point the shop did not mean to give (the same rule the discounts use).
function store_loyalty_points_for(int $fils, int $earnPerKwd): int {
    if ($fils <= 0 || $earnPerKwd <= 0) return 0;
    return intdiv($fils * $earnPerKwd, 1000);
}

// Credit one paid order. Returns the points written now (0 when nothing was credited).
function store_loyalty_earn(PDO $db, int $orderId): int {
    try {
        $cfg = store_loyalty_config($db);
        if (!$cfg['enabled'] || $orderId <= 0) return 0;
        $q = $db->prepare(
            'select amount, customer_account_id, payment_status from orders where id = ?'
        );
        $q->execute([$orderId]);
        $o = $q->fetch(PDO::FETCH_ASSOC);
        if (!$o || (string)$o['payment_status'] !== 'paid') return 0;
        $account = (int)($o['customer_account_id'] ?? 0);
        if ($account <= 0) return 0;
        $points = store_loyalty_points_for(store_fils($o['amount']), $cfg['earn_per_kwd']);
        if ($points <= 0) return 0;
        // INSERT IGNORE: the unique order_id makes a second credit a no-op.
        $ins = $db->prepare(
            'insert ignore into loyalty_points (order_id, customer_account_id, points) values (?, ?, ?)'
        );
        $ins->execute([$orderId, $account, $points]);
        return $ins->rowCount() === 1 ? $points : 0;
    } catch (Throwable $e) {
        // The migration is not imported yet, or the database hiccupped: the payment is
        // already settled, and a missed credit is repaired by a later read of the order,
        // never by failing the money path.
        error_log('loyalty earn skipped for order ' . $orderId . ': ' . get_class($e));
        return 0;
    }
}

// The customer's balance: every point they were credited, minus nothing (phase 1 has no
// redemption). 0 when the migration is not imported yet.
function store_loyalty_balance(PDO $db, int $customerId): int {
    if ($customerId <= 0) return 0;
    try {
        $q = $db->prepare('select coalesce(sum(points), 0) from loyalty_points where customer_account_id = ?');
        $q->execute([$customerId]);
        return (int)$q->fetchColumn();
    } catch (Throwable $e) {
        return 0;
    }
}
