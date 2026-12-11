<?php
// BEST SELLERS (owner, 2026-12-11: "sales ranking"): which listed products sold the most, for the home page's best-seller grid.
//
// WHAT COUNTS AS A SALE. A unit counts when its order is PAID and not cancelled: orders.payment_status = 'paid' and
// fulfilment_status <> 'cancelled', the same rule the owner's revenue figures, loyalty points and abandoned-order checks use. A
// refunded or voided order is not paid any more and drops out; a cash order counts once the owner has marked it paid (admin.php).
// The window is the last STORE_BESTSELLER_DAYS days by paid_at (UTC; the database is UTC).
//
// WHAT IS SHOWN. Only products the shop LISTS (product-listable.php: name, price, a size with a SKU, a photo), and only when
// at least STORE_BESTSELLER_MIN_SHOWN of them have a sale in the window. Below that the answer is an empty list: a "best
// sellers" row with one or two cards looks broken, and the home page then simply shows nothing (the same rule as the
// Featured row, which never shows fewer than four). The answer is the slugs in rank order, nothing else: no unit counts, no
// money, no customer data. Ties are broken by slug so the order is the same on every request.
//
// Include-only: /api/.htaccess denies this file by name (the route is api.php?r=bestsellers). Read-only; no migration.
// Proof: npm run test:bestsellers.

declare(strict_types=1);

require_once __DIR__ . '/product-listable.php';

const STORE_BESTSELLER_DAYS = 90;
const STORE_BESTSELLER_LIMIT = 8;
const STORE_BESTSELLER_MIN_SHOWN = 4;

/**
 * The slugs of the best-selling listed products, best first, for the last $days days.
 * Empty when fewer than STORE_BESTSELLER_MIN_SHOWN listed products have a sale in the window.
 *
 * @return list<string>
 */
function store_bestseller_slugs(PDO $db, int $days = STORE_BESTSELLER_DAYS, int $limit = STORE_BESTSELLER_LIMIT, ?int $now = null): array {
    $cut = gmdate('Y-m-d H:i:s', ($now ?? time()) - max(1, $days) * 86400);
    $sold = $db->prepare(
        "select i.product_id, sum(i.qty) as units
           from orders o
           join order_items i on i.order_id = o.id
          where o.payment_status = 'paid' and o.fulfilment_status <> 'cancelled' and o.paid_at >= ?
          group by i.product_id"
    );
    $sold->execute([$cut]);
    $units = [];
    foreach ($sold->fetchAll(PDO::FETCH_ASSOC) as $r) {
        $units[(int)$r['product_id']] = (int)$r['units'];
    }
    $units = array_filter($units, static fn (int $n): bool => $n > 0);
    if ($units === []) return [];

    // Ids are cast to int before they go into the IN list: nothing from the request is in this query.
    $ids = implode(',', array_map('intval', array_keys($units)));
    $rows = $db->query(
        "select id, slug, name_en, name_ar, price, image, images from products where active = 1 and id in ({$ids})"
    )->fetchAll(PDO::FETCH_ASSOC);

    $ranked = [];
    foreach (store_filter_listable($db, $rows) as $p) {
        $ranked[] = ['slug' => (string)$p['slug'], 'units' => $units[(int)$p['id']]];
    }
    if (count($ranked) < STORE_BESTSELLER_MIN_SHOWN) return [];

    usort($ranked, static fn (array $a, array $b): int => ($b['units'] <=> $a['units']) ?: strcmp($a['slug'], $b['slug']));
    return array_map(static fn (array $r): string => $r['slug'], array_slice($ranked, 0, max(1, $limit)));
}
