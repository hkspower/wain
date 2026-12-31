<?php
// Call log for the shop's phone line: the back-office record of who rang, why,
// which order it concerned, and any callback owed. It is an internal record only:
// nothing here dials a number, records audio or talks to a telephone provider.
//
// Times: a callback is typed in Kuwait time (UTC+3, no daylight saving) and stored
// in UTC, the same rule the discounts and sales follow.

const CALL_REASONS = ['order', 'delivery', 'return', 'product', 'payment', 'other'];
const CALL_OUTCOMES = ['answered', 'callback', 'missed', 'closed'];
const CALL_NOTES_MAX = 1000;
const CALL_NAME_MAX = 80;

// Validates a call from the admin's JSON body. Returns the clean row or ['error' => code].
// Only the fields a person may set come back: the editor and the time are set by the server.
function call_input(array $body): array {
    $phone = $body['caller_phone'] ?? '';
    if (!is_string($phone)) return ['error' => 'invalid_phone'];
    $digits = preg_replace('/\D/', '', $phone) ?? '';
    if (strlen($digits) === 11 && str_starts_with($digits, '965')) $digits = substr($digits, 3);
    // A Kuwait mobile is 8 digits starting 5, 6 or 9 (the same rule the checkout uses); a landline is 8 digits starting 2.
    if (!preg_match('/^[2569][0-9]{7}$/', $digits)) return ['error' => 'invalid_phone'];

    $name = $body['caller_name'] ?? '';
    if (!is_string($name) || mb_strlen(trim($name)) > CALL_NAME_MAX || preg_match('/[\x00-\x1f\x7f]/u', $name)) {
        return ['error' => 'invalid_name'];
    }

    $reason = $body['reason'] ?? '';
    if (!is_string($reason) || !in_array($reason, CALL_REASONS, true)) return ['error' => 'invalid_reason'];

    $order = $body['order_ref'] ?? '';
    if (!is_string($order) || !preg_match('/^[A-Za-z0-9-]{0,40}$/D', trim($order))) return ['error' => 'invalid_order'];

    $outcome = $body['outcome'] ?? '';
    if (!is_string($outcome) || !in_array($outcome, CALL_OUTCOMES, true)) return ['error' => 'invalid_outcome'];

    $notes = $body['notes'] ?? '';
    if (!is_string($notes) || mb_strlen($notes) > CALL_NOTES_MAX || preg_match('/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u', $notes)) {
        return ['error' => 'invalid_notes'];
    }

    $due = null;
    if ($outcome === 'callback') {
        $typed = $body['callback_due'] ?? '';
        if (!is_string($typed) || !preg_match('/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/D', $typed)) {
            return ['error' => 'callback_due_required'];
        }
        // Kuwait wall time -> UTC. The checkdate() guards a 31 February.
        [$y, $mo, $d, $h, $mi] = array_map('intval', [substr($typed, 0, 4), substr($typed, 5, 2), substr($typed, 8, 2), substr($typed, 11, 2), substr($typed, 14, 2)]);
        if (!checkdate($mo, $d, $y) || $h > 23 || $mi > 59) return ['error' => 'callback_due_required'];
        $utc = (new DateTimeImmutable(sprintf('%04d-%02d-%02d %02d:%02d:00', $y, $mo, $d, $h, $mi), new DateTimeZone('Asia/Kuwait')))
            ->setTimezone(new DateTimeZone('UTC'));
        $due = $utc->format('Y-m-d H:i:s');
    }

    return [
        'caller_phone' => $digits,
        'caller_name' => trim($name) === '' ? null : trim($name),
        'reason' => $reason,
        'order_ref' => trim($order) === '' ? null : strtoupper(trim($order)),
        'outcome' => $outcome,
        'notes' => trim($notes) === '' ? null : trim($notes),
        'callback_due' => $due,
    ];
}

// Writes one call. Returns its id and the saved row (the callback time comes back in UTC).
function call_save(PDO $db, array $input, string $editor): array {
    // created_by is varchar(120): a longer admin e-mail is cut here, so a save never fails on length.
    $editor = mb_substr($editor, 0, 120);
    $st = $db->prepare(
        'insert into call_logs (caller_name, caller_phone, reason, order_ref, outcome, notes, callback_due, callback_done, created_by)
         values (?, ?, ?, ?, ?, ?, ?, 0, ?)'
    );
    $st->execute([$input['caller_name'], $input['caller_phone'], $input['reason'], $input['order_ref'],
        $input['outcome'], $input['notes'], $input['callback_due'], $editor]);
    $id = (int)$db->lastInsertId();
    return call_row($db, $id) ?? ['id' => $id];
}

function call_row(PDO $db, int $id): ?array {
    $st = $db->prepare('select id, caller_name, caller_phone, reason, order_ref, outcome, notes, callback_due, callback_done, created_by, created_at
                        from call_logs where id = ?');
    $st->execute([$id]);
    $row = $st->fetch(PDO::FETCH_ASSOC);
    if (!$row) return null;
    return [
        'id' => (int)$row['id'],
        'caller_name' => $row['caller_name'],
        'caller_phone' => $row['caller_phone'],
        'reason' => $row['reason'],
        'order_ref' => $row['order_ref'],
        'outcome' => $row['outcome'],
        'notes' => $row['notes'],
        'callback_due' => $row['callback_due'],
        'callback_done' => (bool)$row['callback_done'],
        'created_by' => $row['created_by'],
        'created_at' => $row['created_at'],
    ];
}

// The list the screen shows: every callback still owed (earliest due first), then the latest calls.
// Nothing is changed by reading.
function call_list(PDO $db): array {
    $owed = $db->query("select id from call_logs where outcome = 'callback' and callback_done = 0 order by callback_due asc, id asc limit 200")
        ->fetchAll(PDO::FETCH_COLUMN);
    $recent = $db->query('select id from call_logs order by created_at desc, id desc limit 50')->fetchAll(PDO::FETCH_COLUMN);
    $rows = static fn(array $ids): array => array_values(array_filter(array_map(
        static fn($id): ?array => call_row($db, (int)$id), $ids)));
    return ['owed' => $rows($owed), 'recent' => $rows($recent)];
}

// Marks a callback as done. Only a call whose outcome is 'callback' can be marked; anything else is refused.
// $editor is not stored on the row (the row keeps who logged the call); the admin's activity log records who marked it.
function call_done(PDO $db, int $id, string $editor): array {
    $st = $db->prepare("update call_logs set callback_done = 1
                        where id = ? and outcome = 'callback' and callback_done = 0");
    $st->execute([$id]);
    if ($st->rowCount() === 0) {
        $exists = $db->prepare('select outcome, callback_done from call_logs where id = ?');
        $exists->execute([$id]);
        $row = $exists->fetch(PDO::FETCH_ASSOC);
        if (!$row) throw new InvalidArgumentException('not_found');
        throw new InvalidArgumentException('not_a_callback');
    }
    return call_row($db, $id) ?? ['id' => $id];
}
