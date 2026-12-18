<?php
// CATEGORIES-1202 (owner, 2026-12-02: "make catogories setup at backends"). The contract is sporta-web/CATEGORIES-1202.md; this file is its server
// side. An include, never an endpoint: store.php requires it, admin.php calls it for the routes `categories`, `categories_save` and
// `categories_move`, api.php for `?r=content`, catalogue.php and llms.php for the owner's names and order. The api .htaccess denies a direct request
// for it by name.
//
// THE SETTING is ONE `settings` row, `categories` (no table, no column, no migration): {"list": [{slug, name_en, name_ar, hidden}, ...]}, the
// array order being the owner's order. NO ROW = the four categories the compiled shop filters natively, in the build's order, with the build's
// names, none hidden. A product's category stays free text in products.category; a product belongs to category S when
// store_catalogue_category_slug(products.category) === S (lower case, any run outside [a-z0-9_-] becomes "-").
//
// READING NEVER FAILS. A stored row is read entry by entry: an entry that does not match the rules is dropped, a second entry with the same slug is
// dropped, at most 30 are kept, and a BUILT-IN (one of the four the compiled shop filters by itself) that a damaged row lost comes back at the end
// with its default names. Built-ins can be renamed, reordered and hidden, never removed, and the save refuses a list without one, so a read
// that let one go missing would leave the owner with a screen whose every save is refused. A junk `hidden` reads as "shown" (a typo cannot take a
// filter off the shop). A row that is not JSON, or has no list, reads as the defaults.
//
// SAVING IS ALL OR NOTHING. The whole list is validated before anything is written; the first problem is refused with its token (see
// store_categories_validate()) and the row is left exactly as it was.
//
// UNTIL THE OWNER SAVES, EVERY READER KEEPS WHAT IT SHOWS TODAY. The catalogue's default category order and the llms.txt headings take the owner's
// order and names only once a row is saved (store_categories_owner()): with no row the catalogue keeps its own order (men first, the order its own
// suite pins) and llms.txt its own headings. The public list (?r=content) and the admin read always answer the list, defaults included.
declare(strict_types=1);

const STORE_CATEGORIES_MAX = 30;
const STORE_CATEGORIES_NAME_MAX = 40;
const STORE_CATEGORIES_SLUG_MAX = 40;
// A slug the owner may give a category (no underscore: the shop's address and the chips use it as is).
// no trailing hyphen: the membership rule (store_catalogue_category_slug) trims one, so 'kids-' could never hold a product
const STORE_CATEGORIES_SLUG_RE = '/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/D';
// Any slug a product's category can fold to (store_catalogue_category_slug(): [a-z0-9_-], never a leading "-", at most 40): what `from` of a move may be.
const STORE_CATEGORIES_FOLD_RE = '/^[a-z0-9_][a-z0-9_-]{0,39}$/D';
// "all" is the shop's own "everything" chip and /shop?category=all.
const STORE_CATEGORIES_RESERVED = 'all';
// The four ids the compiled shop filters natively, in the build's chip order.
const STORE_CATEGORIES_BUILTIN = ['women', 'men', 'outerwear', 'accessories'];
const STORE_CATEGORIES_DEFAULT_NAMES = [
    'women' => ['Women', 'نساء'],
    'men' => ['Men', 'رجال'],
    'outerwear' => ['Hoodies & Jackets', 'هوديز وجواكيت'],
    'accessories' => ['Accessories', 'إكسسوارات'],
];

/** The list when the owner has set nothing up: the build's four, in the build's order, with the build's names, none hidden.
 *  @return list<array{slug: string, name_en: string, name_ar: string, hidden: bool}> */
function store_categories_defaults(): array {
    $out = [];
    foreach (STORE_CATEGORIES_BUILTIN as $slug) {
        $out[] = ['slug' => $slug, 'name_en' => STORE_CATEGORIES_DEFAULT_NAMES[$slug][0], 'name_ar' => STORE_CATEGORIES_DEFAULT_NAMES[$slug][1], 'hidden' => false];
    }
    return $out;
}

function store_categories_is_builtin(string $slug): bool {
    return in_array($slug, STORE_CATEGORIES_BUILTIN, true);
}

/** A category name as stored: trimmed (Unicode spaces too), 1-40 characters, valid UTF-8, no control character and no line or paragraph separator.
 *  Null when it does not pass. Nothing is cut or rewritten beyond the trim: a name that is too long is refused, not shortened. */
function store_categories_name(mixed $v): ?string {
    if (!is_string($v) || strlen($v) > STORE_CATEGORIES_NAME_MAX * 8) return null;
    if (!mb_check_encoding($v, 'UTF-8')) return null;
    $v = (string)preg_replace('/^[\s\p{Z}]+|[\s\p{Z}]+$/u', '', $v);
    if ($v === '' || preg_match('/[\p{Cc}\x{2028}\x{2029}]/u', $v) === 1) return null;
    if (mb_strlen($v, 'UTF-8') > STORE_CATEGORIES_NAME_MAX) return null;
    return $v;
}

/** One stored entry, for a READ: the clean entry, or null when it does not pass (the reader drops it).
 *  @return array{slug: string, name_en: string, name_ar: string, hidden: bool}|null */
function store_categories_read_entry(mixed $e): ?array {
    if (!is_array($e)) return null;
    $slug = $e['slug'] ?? null;
    if (!is_string($slug) || preg_match(STORE_CATEGORIES_SLUG_RE, $slug) !== 1 || $slug === STORE_CATEGORIES_RESERVED) return null;
    $en = store_categories_name($e['name_en'] ?? null);
    $ar = store_categories_name($e['name_ar'] ?? null);
    if ($en === null || $ar === null) return null;
    $hidden = $e['hidden'] ?? false;
    return ['slug' => $slug, 'name_en' => $en, 'name_ar' => $ar, 'hidden' => $hidden === true || $hidden === 1];
}

/** The list a stored row describes (see "READING NEVER FAILS" at the top).
 *  @return list<array{slug: string, name_en: string, name_ar: string, hidden: bool}> */
function store_categories_from_row(array $row): array {
    $raw = $row['list'] ?? null;
    $out = [];
    $seen = [];
    if (is_array($raw) && array_is_list($raw)) {
        foreach ($raw as $e) {
            $one = store_categories_read_entry($e);
            if ($one === null || isset($seen[$one['slug']])) continue;
            $seen[$one['slug']] = true;
            $out[] = $one;
        }
    }
    // A built-in is never removed: one the row lost comes back with its default names, after the owner's entries, in the build's order.
    foreach (store_categories_defaults() as $d) {
        if (isset($seen[$d['slug']])) continue;
        $seen[$d['slug']] = true;
        $out[] = $d;
    }
    // The cap holds with them back: custom entries go from the end.
    for ($i = count($out) - 1; $i >= 0 && count($out) > STORE_CATEGORIES_MAX; $i--) {
        if (!store_categories_is_builtin($out[$i]['slug'])) array_splice($out, $i, 1);
    }
    return array_values($out);
}

/** The owner's list (the defaults when no row is saved).
 *  @return list<array{slug: string, name_en: string, name_ar: string, hidden: bool}> */
function store_categories(PDO $db): array {
    return store_categories_from_row(store_setting_row($db, 'categories'));
}

/** What the storefront reads (?r=content `categories`): the same list. */
function store_categories_public(PDO $db): array {
    return store_categories($db);
}

/** True when the owner has saved a list that has at least one readable entry. */
function store_categories_saved(PDO $db): bool {
    $raw = store_setting_row($db, 'categories')['list'] ?? null;
    if (!is_array($raw) || !array_is_list($raw)) return false;
    foreach ($raw as $e) if (store_categories_read_entry($e) !== null) return true;
    return false;
}

/** The owner's order and names, for the readers that keep their own until the owner saves (catalogue.php, llms.php).
 *  @return array{saved: bool, order: list<string>, names: array<string, array{ar: string, en: string}>} */
function store_categories_owner(PDO $db): array {
    if (!store_categories_saved($db)) return ['saved' => false, 'order' => [], 'names' => []];
    $order = [];
    $names = [];
    foreach (store_categories($db) as $c) {
        $order[] = $c['slug'];
        $names[$c['slug']] = ['ar' => $c['name_ar'], 'en' => $c['name_en']];
    }
    return ['saved' => true, 'order' => $order, 'names' => $names];
}

/** The set-up category a typed value names: equal, trimmed and ignoring case, to a set-up slug, English name or Arabic name. Slugs are matched
 *  first (a custom category may be named like another one's slug). Null when none. Used by store_admin_category() (admin.php). */
function store_categories_match(PDO $db, string $typed): ?string {
    if (!mb_check_encoding($typed, 'UTF-8')) return null;
    $t = mb_strtolower((string)preg_replace('/^[\s\p{Z}]+|[\s\p{Z}]+$/u', '', $typed), 'UTF-8');
    if ($t === '') return null;
    $list = store_categories($db);
    foreach ($list as $c) if ($t === $c['slug']) return $c['slug'];
    foreach ($list as $c) {
        if ($t === mb_strtolower($c['name_en'], 'UTF-8') || $t === mb_strtolower($c['name_ar'], 'UTF-8')) return $c['slug'];
    }
    // The names an outerwear category was saved under before the owner renamed it. A typed old name still means that category (an old
    // suggestion, a habit), and nothing shows these: the owner's own names above win, and the defaults shown are the current names.
    $legacy = ['outerwear' => ['Sporta Outlet', 'سبورتا أوتلت']];
    foreach ($legacy as $slug => $names) {
        foreach ($names as $n) if ($t === mb_strtolower($n, 'UTF-8')) return $slug;
    }
    return null;
}

/** Every product, folded onto its category slug: how many there are, how many are switched on, how many the shop LISTS (the shop's own rule,
 *  store_filter_listable(): a name, a price above zero, a SKU row, a photo), and the stored spellings that fold to the slug (most used first).
 *  @return array<string, array{total: int, active: int, listed: int, spellings: list<string>}> keyed by slug (cast to string by the reader) */
function store_categories_stats(PDO $db): array {
    require_once __DIR__ . '/product-listable.php';
    $rows = $db->query('select slug, name_en, name_ar, price, image, images, category, active from products')->fetchAll();
    $on = array_values(array_filter($rows, static fn (array $r): bool => (int)$r['active'] === 1));
    $listed = array_fill_keys(array_map(static fn (array $r): string => (string)$r['slug'], store_filter_listable($db, $on)), true);
    $stats = [];
    $spell = [];
    foreach ($rows as $r) {
        $slug = store_catalogue_category_slug($r['category'] ?? '');
        $stats[$slug] ??= ['total' => 0, 'active' => 0, 'listed' => 0, 'spellings' => []];
        $stats[$slug]['total']++;
        if ((int)$r['active'] === 1) $stats[$slug]['active']++;
        if ((int)$r['active'] === 1 && isset($listed[(string)$r['slug']])) $stats[$slug]['listed']++;
        $text = $r['category'] ?? null;
        if (is_string($text) && trim($text) !== '') $spell[$slug][$text] = ($spell[$slug][$text] ?? 0) + 1;
    }
    foreach ($spell as $slug => $texts) {
        $list = array_map('strval', array_keys($texts));
        usort($list, static fn (string $a, string $b): int => $texts[$b] <=> $texts[$a] ?: strcmp($a, $b));
        $stats[$slug]['spellings'] = $list;
    }
    return $stats;
}

/** The owner's read (GET categories): set-up categories in the owner's order, then the categories products carry that are not set up (names = the
 *  slug), by slug. No price, SKU, quantity or product name: counts and spellings only. */
function store_categories_admin(PDO $db): array {
    $stats = store_categories_stats($db);
    $empty = ['total' => 0, 'active' => 0, 'listed' => 0, 'spellings' => []];
    $out = [];
    $setUp = [];
    foreach (store_categories($db) as $c) {
        $setUp[$c['slug']] = true;
        $s = $stats[$c['slug']] ?? $empty;
        $out[] = $c + ['set_up' => true, 'builtin' => store_categories_is_builtin($c['slug']),
            'products' => ['total' => $s['total'], 'active' => $s['active'], 'listed' => $s['listed']], 'spellings' => $s['spellings']];
    }
    $rest = [];
    foreach (array_keys($stats) as $slug) if (!isset($setUp[(string)$slug])) $rest[] = (string)$slug;
    sort($rest, SORT_STRING);
    foreach ($rest as $slug) {
        $s = $stats[$slug];
        $out[] = ['slug' => $slug, 'name_en' => $slug, 'name_ar' => $slug, 'hidden' => false, 'set_up' => false, 'builtin' => false,
            'products' => ['total' => $s['total'], 'active' => $s['active'], 'listed' => $s['listed']], 'spellings' => $s['spellings']];
    }
    return ['categories' => $out, 'limits' => ['max' => STORE_CATEGORIES_MAX, 'name' => STORE_CATEGORIES_NAME_MAX, 'slug' => STORE_CATEGORIES_SLUG_MAX]];
}

/** A refusal that says which entry (and slug) it is about. Never returns. */
function store_categories_refuse(string $token, int $code = 400, ?int $index = null, ?string $slug = null): never {
    $body = ['error' => $token];
    if ($index !== null) $body['index'] = $index;
    if ($slug !== null) $body['slug'] = $slug;
    store_out($body, $code);
    exit;
}

/** The list a save sends, validated whole (strict): the clean list, or a 400 with the first problem's token. Keys an entry carries beyond slug,
 *  name_en, name_ar and hidden (the admin read's set_up, builtin, products, spellings) are ignored.
 *  @return list<array{slug: string, name_en: string, name_ar: string, hidden: bool}> */
function store_categories_validate(mixed $list): array {
    if (!is_array($list) || !array_is_list($list)) store_categories_refuse('invalid_categories');
    if (count($list) > STORE_CATEGORIES_MAX) store_categories_refuse('too_many_categories');
    $out = [];
    $seen = [];
    foreach ($list as $i => $e) {
        // an entry is an object ({} decodes to [], which is let through to the slug check)
        if (!is_array($e) || ($e !== [] && array_is_list($e))) store_categories_refuse('invalid_categories', 400, $i);
        $slug = $e['slug'] ?? null;
        if (!is_string($slug) || preg_match(STORE_CATEGORIES_SLUG_RE, $slug) !== 1) store_categories_refuse('invalid_category_slug', 400, $i);
        if ($slug === STORE_CATEGORIES_RESERVED) store_categories_refuse('reserved_category', 400, $i, $slug);
        if (isset($seen[$slug])) store_categories_refuse('duplicate_category', 400, $i, $slug);
        $seen[$slug] = true;
        $en = store_categories_name($e['name_en'] ?? null);
        $ar = store_categories_name($e['name_ar'] ?? null);
        if ($en === null || $ar === null) store_categories_refuse('invalid_category_name', 400, $i, $slug);
        $hidden = array_key_exists('hidden', $e) ? $e['hidden'] : false;
        if (!is_bool($hidden) && $hidden !== 0 && $hidden !== 1) store_categories_refuse('invalid_categories', 400, $i, $slug);
        $out[] = ['slug' => $slug, 'name_en' => $en, 'name_ar' => $ar, 'hidden' => (bool)$hidden];
    }
    return $out;
}

/** POST categories_save: {"list": [...]}. Validated whole (400s first, then 409 category_builtin for a built-in left out and 409 category_in_use
 *  for a set-up category that still has products left out); nothing is written unless every check passes. Answers the admin read. */
function store_categories_save(PDO $db, array $body): array {
    $list = store_categories_validate($body['list'] ?? null);
    $slugs = array_fill_keys(array_column($list, 'slug'), true);
    foreach (STORE_CATEGORIES_BUILTIN as $b) {
        if (!isset($slugs[$b])) store_categories_refuse('category_builtin', 409, null, $b);
    }
    $stats = store_categories_stats($db);
    foreach (store_categories($db) as $c) {
        if (isset($slugs[$c['slug']])) continue;
        if (($stats[$c['slug']]['total'] ?? 0) > 0) store_categories_refuse('category_in_use', 409, null, $c['slug']);
    }
    store_setting_save($db, 'categories', ['list' => $list]);
    return store_categories_admin($db);
}

/** POST categories_move: {"from": slug, "to": slug}. Every product whose category folds to `from` gets the `to` slug as its category, in one
 *  transaction (the rows are locked while they are read). `from` need not be set up (it may be a spelling nobody set up, or "other" for products
 *  with no category); `to` must be. Answers {"moved": n} + the admin read. */
function store_categories_move(PDO $db, array $body): array {
    $from = $body['from'] ?? null;
    $to = $body['to'] ?? null;
    if (!is_string($from) || preg_match(STORE_CATEGORIES_FOLD_RE, $from) !== 1) store_categories_refuse('invalid_category_slug');
    if (!is_string($to) || preg_match(STORE_CATEGORIES_SLUG_RE, $to) !== 1) store_categories_refuse('invalid_category_slug');
    if ($from === $to) store_categories_refuse('same_category', 400, null, $to);
    if (!in_array($to, array_column(store_categories($db), 'slug'), true)) store_categories_refuse('unknown_category', 404, null, $to);
    $moved = 0;
    try {
        $db->beginTransaction();
        $rows = $db->query('select id, category from products for update')->fetchAll();
        $set = $db->prepare('update products set category = ? where id = ?');
        foreach ($rows as $r) {
            if (store_catalogue_category_slug($r['category'] ?? '') !== $from) continue;
            $set->execute([$to, (int)$r['id']]);
            $moved++;
        }
        $db->commit();
    } catch (Throwable $e) {
        if ($db->inTransaction()) $db->rollBack();
        throw $e;
    }
    return ['moved' => $moved] + store_categories_admin($db);
}
