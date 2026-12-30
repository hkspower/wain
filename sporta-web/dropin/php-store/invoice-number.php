<?php
// Invoice numbers, issued WHEN AN ORDER IS PAID (owner, 2026-12-30: "on payment, no gaps").
//
// The rule. An order gets the next number in ONE counter, at the moment its payment is recorded, inside the same
// database transaction that records the payment. Two things follow from doing it there and nowhere else:
//   - NO GAPS: the counter is incremented in the payment's own transaction. If the payment rolls back, the number
//     goes back with it, so the sequence never skips a number that was issued and then lost.
//   - NO TWO ORDERS SHARE A NUMBER: the counter row is locked by its UPDATE until that transaction ends, so two
//     payments settling at the same moment take numbers one after the other.
// An order keeps its number for life: a second call for the same order returns the number it already has, and a
// payment that is settled twice (a bank callback repeated) issues nothing the second time.
//
// A refund, a void or a cancellation does NOT give a number back: an invoice that was issued stays numbered, and a
// credit note, if one is ever needed, is a new document with its own number (not built here).
//
// Only ever called inside a transaction (see store_invoice_number_issue). Included by store.php, so the store, the
// admin and the KNET and T-Pay settlements (through the store library they already load) share one rule.
declare(strict_types=1);

// The number for an order, as the shopper and the accountant see it: "INV-" and six digits.
function store_invoice_label(int $number): string
{
    return 'INV-' . str_pad((string) $number, 6, '0', STR_PAD_LEFT);
}

// The number an order already holds, or null. Read-only; safe outside a transaction.
function store_invoice_number_for(PDO $db, int $orderId): ?int
{
    $q = $db->prepare('select number from invoice_numbers where order_id = ?');
    $q->execute([$orderId]);
    $n = $q->fetchColumn();
    return $n === false ? null : (int) $n;
}

// Issue the next number to an order that does not have one. Must run inside the caller's transaction, after the
// order has been marked paid. Throws if there is no transaction: a number issued outside the payment's transaction
// could survive a rolled-back payment, which is exactly the gap this rule exists to prevent.
function store_invoice_number_issue(PDO $db, int $orderId): int
{
    if (!$db->inTransaction()) {
        throw new RuntimeException('invoice numbers are issued inside the payment transaction');
    }
    $have = store_invoice_number_for($db, $orderId);
    if ($have !== null) return $have;

    // The counter row, created once. ON DUPLICATE KEY keeps it harmless to run again.
    $db->exec('insert into invoice_counter (id, last_no) values (1, 0) on duplicate key update last_no = last_no');
    // The UPDATE takes the row's lock until this transaction commits or rolls back: the next payment waits here.
    $db->exec('update invoice_counter set last_no = last_no + 1 where id = 1');
    $n = (int) $db->query('select last_no from invoice_counter where id = 1')->fetchColumn();
    if ($n < 1) throw new RuntimeException('invoice counter did not advance');

    $db->prepare('insert into invoice_numbers (order_id, number, issued_at) values (?, ?, ?)')
       ->execute([$orderId, $n, gmdate('Y-m-d H:i:s')]);
    return $n;
}

// NUMBER THE PAID ORDERS THAT PREDATE THE RULE. Run once, after the migration, by an owner-approved job; never by a
// request. Orders are numbered in the order they were paid (paid_at, then id), one transaction per order, so an
// interrupted run leaves a clean prefix and a second run continues where the first stopped. A dry run (the default)
// only counts. An order that already holds a number is never renumbered.
function store_invoice_backfill(PDO $db, bool $apply): array
{
    $pending = $db->query(
        'select id from orders where paid_at is not null and id not in (select order_id from invoice_numbers)
          order by paid_at, id'
    )->fetchAll(PDO::FETCH_COLUMN);
    if (!$apply) return ['dry_run' => true, 'would_number' => count($pending)];
    $numbered = 0;
    foreach ($pending as $orderId) {
        $db->beginTransaction();
        try {
            store_invoice_number_issue($db, (int) $orderId);
            $db->commit();
            $numbered++;
        } catch (Throwable $e) {
            if ($db->inTransaction()) $db->rollBack();
            throw $e;
        }
    }
    return ['dry_run' => false, 'numbered' => $numbered];
}
