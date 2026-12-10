<?php
declare(strict_types=1);

// CRM keys describe two different kinds of operational contact. A registered
// account is identified by its database ID; a guest is identified only by the
// phone captured with an order. Matching phone strings never merge the two.
function crm_parse_key(string $key): ?array {
    if (preg_match('/^account:([1-9][0-9]{0,17})$/D', $key, $m)) {
        $id = filter_var($m[1], FILTER_VALIDATE_INT);
        return $id === false ? null : ['source' => 'account', 'id' => $id, 'key' => $key];
    }
    if (preg_match('/^phone:(965[569][0-9]{7})$/D', $key, $m)) {
        return ['source' => 'phone', 'phone' => $m[1], 'key' => $key];
    }
    if (preg_match('/^email:([^@\s]{1,64}@[^@\s]{1,190})$/D', $key, $m)) {
        return ['source' => 'email', 'email' => $m[1], 'key' => $key];
    }
    return null;
}

/**
 * The contact a guest order belongs to: its valid phone; when it has none (an old order imported from OpenCart, or one typed without a
 * number), its e-mail address, lower-cased. Null when it has neither, so the order stays in Orders only.
 * @return array{key: string, source: string, phone: string, email: string}|null
 */
function crm_guest_key(mixed $rawPhone, mixed $rawEmail): ?array {
    $phone = store_phone((string)($rawPhone ?? ''));
    if ($phone !== null) return ['key' => 'phone:' . $phone, 'source' => 'phone', 'phone' => $phone, 'email' => ''];
    $email = strtolower(trim((string)($rawEmail ?? '')));
    if ($email !== '' && strlen($email) <= 190 && filter_var($email, FILTER_VALIDATE_EMAIL) !== false) {
        return ['key' => 'email:' . $email, 'source' => 'email', 'phone' => '', 'email' => $email];
    }
    return null;
}

function crm_fils($amount): int {
    $value = (string)$amount;
    if (!preg_match('/^([0-9]+)(?:\.([0-9]{1,3}))?$/D', $value, $m)) return 0;
    return ((int)$m[1] * 1000) + (int)str_pad($m[2] ?? '0', 3, '0');
}

// PHONES (2026-11-18, owner: "fix crm phone numbers"). A contact's number reached the screen as it was stored: a guest's
// as store_phone() canonicalises it (965 + 8 digits), a registered account's as whatever its row held (an account saved
// before the number was validated, or one made by Google or Apple sign-in, can hold "98765432", "+965 9876-5432" or
// Arabic digits). The admin's WhatsApp button only appears for exactly 965 + 8 digits, so those accounts got no button, a
// number was shown three different ways, and a search typed any other way than it was stored found nothing.
// Now every number goes through ONE rule: the canonical form when it is a Kuwaiti mobile (what the screen's WhatsApp
// button and its keys expect), the text as written (digits made ASCII, control characters removed) when it is not, and a
// readable "+965 9876 5432" beside it.
function crm_phone_display(string $canonical): string {
    return '+965 ' . substr($canonical, 3, 4) . ' ' . substr($canonical, 7, 4);
}

function crm_phone_fields(string $raw): array {
    $canonical = store_phone($raw);
    if ($canonical !== null) return ['phone' => $canonical, 'phone_display' => crm_phone_display($canonical), 'phone_valid' => true];
    $text = store_clean_free_text(store_ascii_digits($raw));
    return ['phone' => $text, 'phone_display' => $text, 'phone_valid' => false];
}

// What a search box holds when it is a phone number: the digits, however they were typed ("9876 5432", "+965 9876-5432",
// "٩٨٧٦٥٤٣٢", "00965..."), or null when it is anything else (a name, an order number, an area).
function crm_phone_needle(string $query): ?string {
    $ascii = store_ascii_digits(trim($query));
    if (!preg_match('/^[+0-9 ().\-]{3,24}$/D', $ascii)) return null;
    $d = preg_replace('/\D/', '', $ascii);
    if (str_starts_with($d, '00965')) $d = substr($d, 2);
    return strlen($d) >= 3 ? $d : null;
}

function crm_empty_contact(string $key, string $source, string $name = '', string $phone = '', string $email = ''): array {
    return [
        'key' => $key, 'source' => $source, 'name' => $name, 'display_name' => '',
        'phone' => $phone, 'email' => $email, 'order_count' => 0,
        'order_total' => 0.0, 'paid_total' => 0.0,
        'open_cod_count' => 0, 'open_cod_total' => 0.0,
        'last_order_at' => null, 'last_area' => '', 'last_track_id' => '',
        'status' => 'new', 'tags' => [], 'follow_up_at' => null,
        'note_count' => 0, 'updated_at' => null, 'updated_by' => null,
        '_order_fils' => 0, '_paid_fils' => 0, '_open_cod_fils' => 0, '_last_id' => 0,
    ];
}

// Let SQL aggregate order rows before PHP sees them. The result is one row per
// account/guest-phone combination, rather than every order ever placed. PHP
// then folds historical phone formats and multiple account delivery phones
// into their typed operational contact. Pagination bounds the API response.
function crm_all_contacts(PDO $db): array {
    $contacts = [];
    $accounts = $db->query('select id, name, email, phone from customer_accounts order by id');
    while ($row = $accounts->fetch(PDO::FETCH_ASSOC)) {
        $key = 'account:' . (int)$row['id'];
        $contacts[$key] = crm_empty_contact($key, 'account', (string)$row['name'],
            (string)($row['phone'] ?? ''), (string)$row['email']);
    }

    $orders = $db->query("select g.customer_account_id, g.customer_phone, g.customer_email, g.order_count,
                                g.order_total, g.paid_total, g.open_cod_count,
                                g.open_cod_total, o.customer_name,
                                o.customer_area, o.track_id, o.created_at, o.id as latest_order_id
                           from (
                             select customer_account_id, customer_phone, customer_email,
                                    count(*) as order_count,
                                    sum(amount) as order_total,
                                    sum(case when payment_status = 'paid' then amount else 0 end) as paid_total,
                                    sum(case when payment_method = 'cod' and payment_status = 'pending'
                                                   and fulfilment_status <> 'cancelled' then 1 else 0 end) as open_cod_count,
                                    sum(case when payment_method = 'cod' and payment_status = 'pending'
                                                   and fulfilment_status <> 'cancelled' then amount else 0 end) as open_cod_total,
                                    max(created_at) as latest_at
                               from orders group by customer_account_id, customer_phone, customer_email
                           ) g join orders o on o.id = (
                             select max(o2.id) from orders o2
                              where (o2.customer_account_id = g.customer_account_id
                                     or (o2.customer_account_id is null and g.customer_account_id is null))
                                and (o2.customer_phone = g.customer_phone
                                     or (o2.customer_phone is null and g.customer_phone is null))
                                and (o2.customer_email <=> g.customer_email)
                                and o2.created_at = g.latest_at
                           )");
    while ($row = $orders->fetch(PDO::FETCH_ASSOC)) {
        $accountId = (int)($row['customer_account_id'] ?? 0);
        if ($accountId > 0) {
            $key = 'account:' . $accountId;
            if (!isset($contacts[$key])) {
                // Retain an orphaned historical account-order group without
                // guessing its email or merging it into a phone contact.
                $contacts[$key] = crm_empty_contact($key, 'account', (string)($row['customer_name'] ?? ''));
            }
        } else {
            // A valid phone is the contact; an order with no usable phone is keyed by its e-mail. With neither it stays in Orders only.
            $guest = crm_guest_key($row['customer_phone'] ?? null, $row['customer_email'] ?? null);
            if ($guest === null) continue;
            $key = $guest['key'];
            if (!isset($contacts[$key])) {
                $contacts[$key] = crm_empty_contact($key, $guest['source'], (string)($row['customer_name'] ?? ''), $guest['phone'], $guest['email']);
            }
        }
        $contact = &$contacts[$key];
        $dateCompare = $contact['last_order_at'] === null ? 1
            : strcmp((string)$row['created_at'], $contact['last_order_at']);
        if ($dateCompare > 0 || ($dateCompare === 0 && (int)$row['latest_order_id'] > $contact['_last_id'])) {
            $contact['last_order_at'] = (string)$row['created_at'];
            $contact['_last_id'] = (int)$row['latest_order_id'];
            $contact['last_area'] = (string)($row['customer_area'] ?? '');
            $contact['last_track_id'] = (string)$row['track_id'];
            if ($contact['source'] === 'phone') {
                $contact['name'] = (string)($row['customer_name'] ?? '');
            }
        }
        $contact['order_count'] += (int)$row['order_count'];
        $contact['_order_fils'] += crm_fils($row['order_total']);
        $contact['_paid_fils'] += crm_fils($row['paid_total']);
        $contact['open_cod_count'] += (int)$row['open_cod_count'];
        $contact['_open_cod_fils'] += crm_fils($row['open_cod_total']);
        unset($contact);
    }

    $metadata = $db->query('select contact_key, display_name, status, tags_json,
                                  follow_up_at, updated_at, updated_by from crm_contacts');
    while ($row = $metadata->fetch(PDO::FETCH_ASSOC)) {
        $key = (string)$row['contact_key'];
        $parsed = crm_parse_key($key);
        if ($parsed === null) continue;
        if (!isset($contacts[$key])) {
            if ($parsed['source'] !== 'phone') continue; // An account was deleted; an e-mail contact exists only through its orders.
            $contacts[$key] = crm_empty_contact($key, 'phone', '', $parsed['phone']);
        }
        $c = &$contacts[$key];
        $c['display_name'] = (string)($row['display_name'] ?? '');
        $c['status'] = (string)$row['status'];
        $tags = json_decode((string)($row['tags_json'] ?? '[]'), true);
        $c['tags'] = is_array($tags) ? array_values(array_filter($tags, 'is_string')) : [];
        $c['follow_up_at'] = $row['follow_up_at'];
        $c['updated_at'] = $row['updated_at'];
        $c['updated_by'] = $row['updated_by'];
        unset($c);
    }

    $counts = $db->query('select contact_key, count(*) as note_count from crm_notes group by contact_key');
    while ($row = $counts->fetch(PDO::FETCH_ASSOC)) {
        $key = (string)$row['contact_key'];
        if (isset($contacts[$key])) $contacts[$key]['note_count'] = (int)$row['note_count'];
    }

    foreach ($contacts as &$contact) {
        if ($contact['updated_at'] === null && ($contact['_paid_fils'] > 0 || $contact['open_cod_count'] > 0)) {
            $contact['status'] = 'active';
        }
        $contact = array_merge($contact, crm_phone_fields((string)$contact['phone']));
        $contact['name'] = $contact['display_name'] !== '' ? $contact['display_name']
            : ($contact['name'] !== '' ? $contact['name'] : 'Unnamed contact');
        $contact['order_total'] = $contact['_order_fils'] / 1000;
        $contact['paid_total'] = $contact['_paid_fils'] / 1000;
        $contact['open_cod_total'] = $contact['_open_cod_fils'] / 1000;
        unset($contact['_order_fils'], $contact['_paid_fils'], $contact['_open_cod_fils'], $contact['_last_id']);
    }
    unset($contact);
    return $contacts;
}

// INTERESTS (2026-11-18, owner: "improve crm about interset"). What a customer is interested in, worked out from what they ordered: no new table, no new
// column, nothing typed in by hand and nothing stored. One query over the order lines (orders -> order_items -> products), folded onto the same contact keys as
// the list (a registered account by its id, a guest by the canonical phone), counting UNITS (qty) so a customer who bought three of one thing leans that way:
//   categories   what kind of thing (men, women, outerwear, accessories ...), most units first
//   brands       which maker, with the names the shop shows (brands.name_en / name_ar), most units first
//   sizes        the sizes they wear (S, M, L ...), most units first
//   price        the lowest, highest and average price they paid for a unit
//   rhythm       first and last order, and "every N days" when there are two orders or more
// An order that was cancelled by the shop, a card payment that failed and a voided one are NOT interest (the customer did not take it); a refunded one is
// (they wanted it). A contact with no order line has `interests: null`.
//
// Used three ways, all by the same function: the list rows carry a short `interest_labels` (so the screen can show chips and the search box can find them),
// the contact page carries the whole `interests` and a few `suggested_tags` (the existing tag editor takes them; this never writes a tag by itself), and the
// list's summary carries `top_interests` across the contacts that match the filters (a click on one fills the search box).
const CRM_INTEREST_AR = ['men' => 'رجال', 'women' => 'نساء', 'kids' => 'أطفال', 'outerwear' => 'ملابس خارجية', 'accessories' => 'إكسسوارات', 'footwear' => 'أحذية', 'shoes' => 'أحذية'];

function crm_interest_category_ar(string $key): string { return CRM_INTEREST_AR[mb_strtolower($key)] ?? ''; }

/** @return array<string, array> contact key => interests (only contacts that have order lines) */
function crm_interests_map(PDO $db): array {
    $names = [];
    foreach ($db->query('select slug, name_en, name_ar from brands') as $b) $names[(string)$b['slug']] = ['en' => (string)$b['name_en'], 'ar' => (string)$b['name_ar']];
    $rows = $db->query("select o.customer_account_id, o.customer_phone, o.customer_email, p.category, p.brand_slug, i.size,
                               sum(i.qty) as qty, sum(i.qty * i.unit_price) as spend,
                               min(i.unit_price) as price_min, max(i.unit_price) as price_max,
                               min(o.created_at) as first_at, max(o.created_at) as last_at
                          from orders o
                          join order_items i on i.order_id = o.id
                          join products p on p.id = i.product_id
                         where o.fulfilment_status <> 'cancelled' and o.payment_status not in ('failed', 'voided')
                         group by o.customer_account_id, o.customer_phone, o.customer_email, p.category, p.brand_slug, i.size");
    $acc = [];
    while ($r = $rows->fetch(PDO::FETCH_ASSOC)) {
        $accountId = (int)($r['customer_account_id'] ?? 0);
        if ($accountId > 0) $key = 'account:' . $accountId;
        else {
            $guest = crm_guest_key($r['customer_phone'] ?? null, $r['customer_email'] ?? null);
            if ($guest === null) continue;
            $key = $guest['key'];
        }
        $a = &$acc[$key];
        $a ??= ['cat' => [], 'brand' => [], 'size' => [], 'items' => 0, 'spend' => 0, 'pmin' => null, 'pmax' => null, 'first' => null, 'last' => null];
        $qty = (int)$r['qty'];
        $cat = trim((string)($r['category'] ?? ''));
        if ($cat !== '') $a['cat'][$cat] = ($a['cat'][$cat] ?? 0) + $qty;
        $brand = trim((string)($r['brand_slug'] ?? ''));
        if ($brand !== '') $a['brand'][$brand] = ($a['brand'][$brand] ?? 0) + $qty;
        $size = trim((string)($r['size'] ?? ''));
        if ($size !== '' && $size !== 'ONE') $a['size'][$size] = ($a['size'][$size] ?? 0) + $qty;
        $a['items'] += $qty;
        $a['spend'] += crm_fils($r['spend']);
        $lo = crm_fils($r['price_min']); $hi = crm_fils($r['price_max']);
        $a['pmin'] = $a['pmin'] === null ? $lo : min($a['pmin'], $lo);
        $a['pmax'] = $a['pmax'] === null ? $hi : max($a['pmax'], $hi);
        $first = (string)$r['first_at']; $last = (string)$r['last_at'];
        if ($a['first'] === null || strcmp($first, $a['first']) < 0) $a['first'] = $first;
        if ($a['last'] === null || strcmp($last, $a['last']) > 0) $a['last'] = $last;
        unset($a);
    }
    $top = static function (array $counts, int $n): array {
        uksort($counts, static fn ($x, $y): int => ($counts[$y] <=> $counts[$x]) ?: strcmp((string)$x, (string)$y));
        return array_slice($counts, 0, $n, true);
    };
    $out = [];
    foreach ($acc as $key => $a) {
        if ($a['items'] <= 0) continue;
        $cats = [];
        foreach ($top($a['cat'], 4) as $k => $q) $cats[] = ['key' => (string)$k, 'name_ar' => crm_interest_category_ar((string)$k), 'qty' => $q, 'share' => round($q / $a['items'], 2)];
        $brands = [];
        foreach ($top($a['brand'], 4) as $k => $q) $brands[] = ['slug' => (string)$k, 'name_en' => $names[$k]['en'] ?? (string)$k, 'name_ar' => $names[$k]['ar'] ?? '', 'qty' => $q];
        $sizes = [];
        foreach ($top($a['size'], 3) as $k => $q) $sizes[] = ['size' => (string)$k, 'qty' => $q];
        $out[$key] = [
            'categories' => $cats, 'brands' => $brands, 'sizes' => $sizes, 'items' => $a['items'],
            'price_min' => $a['pmin'] / 1000, 'price_max' => $a['pmax'] / 1000, 'price_avg' => round($a['spend'] / $a['items'] / 1000, 3),
            'first_order_at' => $a['first'], 'last_order_at' => $a['last'],
        ];
    }
    return $out;
}

/** Which contact an order row belongs to, named the same way crm_all_contacts names one: the account first, else the guest key. */
function crm_row_contact_key(array $r): ?string {
    $accountId = (int)($r['customer_account_id'] ?? 0);
    if ($accountId > 0) return 'account:' . $accountId;
    $guest = crm_guest_key($r['customer_phone'] ?? null, $r['customer_email'] ?? null);
    return $guest === null ? null : $guest['key'];
}

/**
 * What each contact bought, product by product, for the contact page (owner request 2026-12-10: "add at crm what shopper bought as interest"):
 * the shop's name for the product, the sizes and units taken, and the day it was last bought. The same rows as crm_interests_map (an order the
 * shop cancelled, a failed or a voided payment is not counted). Nothing is stored and nothing is written by reading it.
 * Returns, per contact key: { count: products bought in all, items: the 20 most recently bought }.
 */
function crm_purchases_map(PDO $db): array {
    $rows = $db->query("select o.customer_account_id, o.customer_phone, o.customer_email, p.id as product_id, p.slug,
                               p.name_en, p.name_ar, i.size, sum(i.qty) as qty, max(o.created_at) as last_at
                          from orders o
                          join order_items i on i.order_id = o.id
                          join products p on p.id = i.product_id
                         where o.fulfilment_status <> 'cancelled' and o.payment_status not in ('failed', 'voided')
                         group by o.customer_account_id, o.customer_phone, o.customer_email, p.id, p.slug, p.name_en, p.name_ar, i.size");
    $acc = [];
    while ($r = $rows->fetch(PDO::FETCH_ASSOC)) {
        $key = crm_row_contact_key($r);
        if ($key === null) continue;
        $pid = (int)$r['product_id'];
        $a = &$acc[$key][$pid];
        $a ??= ['slug' => (string)$r['slug'], 'name_en' => (string)$r['name_en'], 'name_ar' => (string)$r['name_ar'], 'sizes' => [], 'qty' => 0, 'last_at' => null];
        $qty = (int)$r['qty'];
        $size = trim((string)($r['size'] ?? ''));
        if ($size !== '' && $size !== 'ONE') $a['sizes'][$size] = ($a['sizes'][$size] ?? 0) + $qty;
        $a['qty'] += $qty;
        $last = (string)$r['last_at'];
        if ($a['last_at'] === null || strcmp($last, $a['last_at']) > 0) $a['last_at'] = $last;
        unset($a);
    }
    $out = [];
    foreach ($acc as $key => $products) {
        $list = [];
        foreach ($products as $p) {
            $list[] = [
                'slug' => $p['slug'], 'name_en' => $p['name_en'], 'name_ar' => $p['name_ar'],
                'sizes' => array_values(array_map('strval', array_keys($p['sizes']))), 'qty' => $p['qty'], 'last_at' => $p['last_at'],
            ];
        }
        usort($list, static fn ($x, $y): int => (strcmp((string)$y['last_at'], (string)$x['last_at'])) ?: strcmp((string)$x['slug'], (string)$y['slug']));
        $out[$key] = ['count' => count($list), 'items' => array_slice($list, 0, 20)];
    }
    return $out;
}

/** The short labels a row shows and the search box finds: the top two categories and the top two brands, as the shop writes them. */
function crm_interest_labels(?array $i): array {
    if ($i === null) return [];
    $labels = [];
    foreach (array_slice($i['categories'], 0, 2) as $c) $labels[] = $c['key'];
    foreach (array_slice($i['brands'], 0, 2) as $b) $labels[] = $b['name_en'] !== '' ? $b['name_en'] : $b['slug'];
    return array_values(array_unique($labels));
}

/** Every word the search box matches for a contact's interests (English and Arabic names), as one string. */
function crm_interest_haystack(?array $i): string {
    if ($i === null) return '';
    $w = [];
    foreach ($i['categories'] as $c) { $w[] = $c['key']; if ($c['name_ar'] !== '') $w[] = $c['name_ar']; }
    foreach ($i['brands'] as $b) { $w[] = $b['name_en']; $w[] = $b['name_ar']; $w[] = $b['slug']; }
    return implode(' ', array_filter($w, static fn ($x): bool => $x !== ''));
}

/** Tags the owner could add for this contact (valid under crm_save_input's tag rule, not already on the contact, six at most). */
function crm_interest_suggested_tags(?array $i, array $existing): array {
    if ($i === null) return [];
    $have = array_map('mb_strtolower', $existing);
    $out = [];
    $words = array_merge(array_map(static fn (array $c): string => $c['key'], $i['categories']), array_map(static fn (array $b): string => $b['name_en'], $i['brands']));
    foreach ($words as $w) {
        $w = trim($w);
        if (mb_strlen($w) < 2 || mb_strlen($w) > 24 || !preg_match('/^[\pL\pN][\pL\pN _-]*$/uD', $w)) continue;
        if (in_array(mb_strtolower($w), $have, true) || isset($out[mb_strtolower($w)])) continue;
        $out[mb_strtolower($w)] = $w;
        if (count($out) >= 6) break;
    }
    return array_values($out);
}

function crm_list(PDO $db, string $query, int $page, string $status, string $source, bool $due): array {
    $contacts = array_values(crm_all_contacts($db));
    // what each contact is interested in (see crm_interests_map): a short label list on every row, and the words of it for the search box
    $interests = crm_interests_map($db);
    foreach ($contacts as &$contactRow) {
        $mine = $interests[$contactRow['key']] ?? null;
        $contactRow['interest_labels'] = crm_interest_labels($mine);
        $contactRow['_interest_words'] = crm_interest_haystack($mine);
    }
    unset($contactRow);
    $needle = mb_strtolower(trim($query));
    $digits = crm_phone_needle($query);
    $today = (new DateTimeImmutable('now', new DateTimeZone('Asia/Kuwait')))->format('Y-m-d');
    $contacts = array_values(array_filter($contacts, static function (array $c) use ($needle, $digits, $status, $source, $due, $today): bool {
        if ($source !== 'all' && $c['source'] !== $source) return false;
        if ($status !== 'all' && $c['status'] !== $status) return false;
        if ($due && (!$c['follow_up_at'] || $c['follow_up_at'] > $today)) return false;
        if ($needle === '') return true;
        $haystack = implode(' ', [$c['name'], $c['phone'], $c['email'], $c['last_area'],
            $c['last_track_id'], implode(' ', $c['tags']), $c['_interest_words']]);
        if (mb_stripos($haystack, $needle) !== false) return true;
        // a number typed any way matches the number however it was stored
        return $digits !== null && str_contains(preg_replace('/\D/', '', (string)$c['phone']) ?? '', $digits);
    }));
    usort($contacts, static function (array $a, array $b): int {
        $aDate = (string)($a['last_order_at'] ?? $a['updated_at'] ?? '');
        $bDate = (string)($b['last_order_at'] ?? $b['updated_at'] ?? '');
        return strcmp($bDate, $aDate) ?: strcmp($a['key'], $b['key']);
    });
    $summary = ['contacts' => count($contacts), 'orders' => 0, 'order_total' => 0.0,
                'paid_total' => 0.0, 'open_cod_count' => 0, 'open_cod_total' => 0.0,
                'due_followups' => 0];
    foreach ($contacts as $c) {
        $summary['orders'] += $c['order_count'];
        $summary['order_total'] += $c['order_total'];
        $summary['paid_total'] += $c['paid_total'];
        $summary['open_cod_count'] += $c['open_cod_count'];
        $summary['open_cod_total'] += $c['open_cod_total'];
        if ($c['follow_up_at'] && $c['follow_up_at'] <= $today) $summary['due_followups']++;
    }
    $summary['order_total'] = round($summary['order_total'], 3);
    $summary['paid_total'] = round($summary['paid_total'], 3);
    $summary['open_cod_total'] = round($summary['open_cod_total'], 3);
    // what the contacts that match the filters have in common: how many of them lean to each category and each brand (their top two of each)
    $tally = [];
    foreach ($contacts as $c) {
        $mine = $interests[$c['key']] ?? null;
        if ($mine === null) continue;
        foreach (array_slice($mine['categories'], 0, 2) as $cat) {
            $k = 'category:' . mb_strtolower($cat['key']);
            $tally[$k] ??= ['kind' => 'category', 'key' => $cat['key'], 'label_en' => $cat['key'], 'label_ar' => $cat['name_ar'], 'contacts' => 0];
            $tally[$k]['contacts']++;
        }
        foreach (array_slice($mine['brands'], 0, 2) as $br) {
            $k = 'brand:' . $br['slug'];
            $tally[$k] ??= ['kind' => 'brand', 'key' => $br['slug'], 'label_en' => $br['name_en'], 'label_ar' => $br['name_ar'], 'contacts' => 0];
            $tally[$k]['contacts']++;
        }
    }
    uasort($tally, static fn (array $x, array $y): int => ($y['contacts'] <=> $x['contacts']) ?: strcmp($x['kind'] . $x['key'], $y['kind'] . $y['key']));
    $summary['top_interests'] = array_slice(array_values($tally), 0, 8);
    foreach ($contacts as &$contactRow) unset($contactRow['_interest_words']);
    unset($contactRow);
    $perPage = 20;
    return ['contacts' => array_slice($contacts, ($page - 1) * $perPage, $perPage),
            'page' => $page, 'has_more' => count($contacts) > $page * $perPage,
            'total' => count($contacts), 'summary' => $summary];
}

function crm_detail(PDO $db, string $key, int $ordersPage, int $notesPage): ?array {
    $contact = crm_all_contacts($db)[$key] ?? null;
    if ($contact === null) return null;
    $parsed = crm_parse_key($key);
    if ($parsed === null) return null;
    // what this contact is interested in, and the tags the owner could add for it (never saved here)
    $interests = crm_interests_map($db)[$key] ?? null;
    $contact['interests'] = $interests;
    $contact['interest_labels'] = crm_interest_labels($interests);
    // the products they bought, one line each (the contact page's "What they bought"); an empty list when no line was bought
    $contact['purchases'] = crm_purchases_map($db)[$key] ?? ['count' => 0, 'items' => []];
    $contact['suggested_tags'] = crm_interest_suggested_tags($interests, $contact['tags']);
    $ordersOffset = ($ordersPage - 1) * 20;
    if ($parsed['source'] === 'account') {
        $orders = $db->prepare('select id, track_id, created_at, amount, payment_method,
                                       payment_status, fulfilment_status, customer_name,
                                       customer_phone, customer_area, customer_governorate
                                  from orders where customer_account_id = ?
                                 order by created_at desc, id desc limit 21 offset ?');
        $orders->bindValue(1, $parsed['id'], PDO::PARAM_INT);
        $orders->bindValue(2, $ordersOffset, PDO::PARAM_INT);
        $orders->execute();
        $orderRows = $orders->fetchAll(PDO::FETCH_ASSOC);
    } else {
        // Match with the exact same normalization used by crm_all_contacts.
        // Historical orders may contain '+965 5522-2759' or Arabic digits;
        // an exact SQL IN list would count them in the summary and omit them
        // from the detail. Stream rows and stop after this bounded page.
        $orders = $db->query('select id, track_id, created_at, amount, payment_method,
                                    payment_status, fulfilment_status, customer_name,
                                    customer_phone, customer_email, customer_area, customer_governorate
                               from orders where customer_account_id is null or customer_account_id = 0
                              order by created_at desc, id desc');
        $orderRows = [];
        $seen = 0;
        while ($row = $orders->fetch(PDO::FETCH_ASSOC)) {
            // The same contact rule as crm_all_contacts: this order's phone, or its e-mail when it has no usable phone.
            $guest = crm_guest_key($row['customer_phone'] ?? null, $row['customer_email'] ?? null);
            if ($guest === null || $guest['key'] !== $key) continue;
            if ($seen++ < $ordersOffset) continue;
            $orderRows[] = $row;
            if (count($orderRows) === 21) break;
        }
    }
    $ordersHasMore = count($orderRows) > 20;
    if ($ordersHasMore) $orderRows = array_slice($orderRows, 0, 20);
    foreach ($orderRows as &$order) { $order['id'] = (int)$order['id']; $order['amount'] = (float)$order['amount']; }
    unset($order);

    $notes = $db->prepare('select id, note, created_at, created_by from crm_notes
                             where contact_key = ? order by id desc limit 21 offset ?');
    $notes->bindValue(1, $key);
    $notes->bindValue(2, ($notesPage - 1) * 20, PDO::PARAM_INT);
    $notes->execute();
    $noteRows = $notes->fetchAll(PDO::FETCH_ASSOC);
    $notesHasMore = count($noteRows) > 20;
    if ($notesHasMore) $noteRows = array_slice($noteRows, 0, 20);
    foreach ($noteRows as &$note) $note['id'] = (int)$note['id'];
    unset($note);
    return ['contact' => $contact, 'orders' => $orderRows,
        'orders_has_more' => $ordersHasMore, 'orders_page' => $ordersPage,
        'notes' => $noteRows, 'notes_has_more' => $notesHasMore, 'notes_page' => $notesPage];
}

function crm_save_input(array $body): array {
    $key = $body['key'] ?? null;
    if (!is_string($key) || crm_parse_key($key) === null) return ['error' => 'invalid_contact'];
    // REVIEW 2026-12-03 (major 3): crm_contacts.contact_key is varchar(40): a longer key is refused here, before the insert. Reads are not
    // affected: an e-mail contact that orders created can be listed and opened whatever its key length.
    if (strlen($key) > 40) return ['error' => 'invalid_contact'];
    $name = $body['display_name'] ?? '';
    if (!is_string($name)) return ['error' => 'invalid_name'];
    $name = trim($name);
    if ($name !== '' && (mb_strlen($name) < 2 || mb_strlen($name) > 80 || preg_match('/[<>\x00-\x1f\x7f]/u', $name))) return ['error' => 'invalid_name'];
    $status = $body['status'] ?? 'new';
    if (!is_string($status) || !in_array($status, ['new','active','follow_up','vip','inactive'], true)) return ['error' => 'invalid_status'];
    $tags = $body['tags'] ?? [];
    if (!is_array($tags) || count($tags) > 8 || array_is_list($tags) === false) return ['error' => 'invalid_tags'];
    $cleanTags = [];
    foreach ($tags as $tag) {
        if (!is_string($tag)) return ['error' => 'invalid_tags'];
        $tag = trim($tag);
        if (mb_strlen($tag) < 2 || mb_strlen($tag) > 24 || !preg_match('/^[\pL\pN][\pL\pN _-]*$/uD', $tag)) return ['error' => 'invalid_tags'];
        $cleanTags[mb_strtolower($tag)] = $tag;
    }
    $date = $body['follow_up_at'] ?? null;
    if ($date === '') $date = null;
    if ($date !== null) {
        if (!is_string($date) || !preg_match('/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/D', $date)) return ['error' => 'invalid_follow_up'];
        $parsed = DateTimeImmutable::createFromFormat('!Y-m-d', $date);
        if (!$parsed || $parsed->format('Y-m-d') !== $date) return ['error' => 'invalid_follow_up'];
    }
    return ['key' => $key, 'display_name' => $name ?: null, 'status' => $status,
        'tags_json' => json_encode(array_values($cleanTags), JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR),
        'follow_up_at' => $date];
}

function crm_note_input(array $body): array {
    $key = $body['key'] ?? null;
    $note = $body['note'] ?? null;
    if (!is_string($key) || crm_parse_key($key) === null) return ['error' => 'invalid_contact'];
    if (strlen($key) > 40) return ['error' => 'invalid_contact']; // crm_notes.contact_key is varchar(40) too
    if (!is_string($note)) return ['error' => 'invalid_note'];
    $note = trim($note);
    if (mb_strlen($note) < 2 || mb_strlen($note) > 2000 || preg_match('/[<>\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u', $note)) return ['error' => 'invalid_note'];
    return ['key' => $key, 'note' => $note];
}

function crm_key_exists(PDO $db, string $key): bool {
    $parsed = crm_parse_key($key);
    if ($parsed === null) return false;
    if ($parsed['source'] === 'account') {
        $q = $db->prepare('select 1 from customer_accounts where id = ? limit 1');
        $q->execute([$parsed['id']]);
        if ($q->fetchColumn()) return true;
        $q = $db->prepare('select 1 from orders where customer_account_id = ? limit 1');
        $q->execute([$parsed['id']]);
        return (bool)$q->fetchColumn();
    }
    if ($parsed['source'] === 'email') {
        $q = $db->prepare('select 1 from orders where lower(trim(customer_email)) = ? limit 1');
        $q->execute([$parsed['email']]);
        return (bool)$q->fetchColumn();
    }
    return true; // A new manual phone contact is permitted.
}

function crm_save(PDO $db, array $input, string $editor): array {
    if (!crm_key_exists($db, $input['key'])) throw new InvalidArgumentException('not_found');
    $q = $db->prepare('insert into crm_contacts
            (contact_key, display_name, status, tags_json, follow_up_at, created_by, updated_by)
            values (?, ?, ?, ?, ?, ?, ?)
            on duplicate key update display_name = values(display_name), status = values(status),
              tags_json = values(tags_json), follow_up_at = values(follow_up_at),
              updated_by = values(updated_by), updated_at = current_timestamp');
    $q->execute([$input['key'], $input['display_name'], $input['status'], $input['tags_json'],
        $input['follow_up_at'], $editor, $editor]);
    return crm_all_contacts($db)[$input['key']];
}

// A manually added phone contact must never overwrite a contact derived from
// an existing guest order or an earlier CRM entry. Edits use crm_save instead.
function crm_create(PDO $db, array $input, string $editor): array {
    $parsed = crm_parse_key($input['key']);
    if (!$parsed || $parsed['source'] !== 'phone') throw new InvalidArgumentException('invalid_contact');
    if (isset(crm_all_contacts($db)[$input['key']])) throw new InvalidArgumentException('contact_exists');
    $q = $db->prepare('insert into crm_contacts
            (contact_key, display_name, status, tags_json, follow_up_at, created_by, updated_by)
            values (?, ?, ?, ?, ?, ?, ?)');
    try {
        $q->execute([$input['key'], $input['display_name'], $input['status'], $input['tags_json'],
            $input['follow_up_at'], $editor, $editor]);
    } catch (PDOException $e) {
        if (($e->errorInfo[1] ?? null) == 1062) throw new InvalidArgumentException('contact_exists', 0, $e);
        throw $e;
    }
    return crm_all_contacts($db)[$input['key']];
}

function crm_add_note(PDO $db, array $input, string $editor): array {
    if (!crm_key_exists($db, $input['key'])) throw new InvalidArgumentException('not_found');
    $existing = crm_all_contacts($db)[$input['key']] ?? null;
    $defaultStatus = $existing && ($existing['paid_total'] > 0 || $existing['open_cod_count'] > 0)
        ? 'active' : 'new';
    $db->beginTransaction();
    try {
        $insert = $db->prepare('insert ignore into crm_contacts
            (contact_key, status, created_by, updated_by) values (?, ?, ?, ?)');
        $insert->execute([$input['key'], $defaultStatus, $editor, $editor]);
        $write = $db->prepare('insert into crm_notes (contact_key, note, created_by) values (?, ?, ?)');
        $write->execute([$input['key'], $input['note'], $editor]);
        $id = (int)$db->lastInsertId();
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        throw $e;
    }
    $q = $db->prepare('select id, note, created_at, created_by from crm_notes where id = ?');
    $q->execute([$id]);
    $note = $q->fetch(PDO::FETCH_ASSOC);
    if (!$note) throw new RuntimeException('CRM note was not found after save');
    $note['id'] = (int)$note['id'];
    return $note;
}
