<?php
/*
 * INSTAGRAM AUTO-POST. Posts prepared in /backends -> Instagram go out by themselves at the shop's own times.
 * cron-instagram.php calls ig_run() every five minutes; the admin routes are in admin.php; the pictures are rows, served to
 * Meta by api.php?r=instagram_image. Denied by name in the .htaccess beside it. The owner's steps are in INSTAGRAM.md.
 *
 * OFF UNTIL THE OWNER CONNECTS THE ACCOUNT: the row settings.instagram. The key is written and never read back to a browser.
 *
 * THREE RULES
 *   1. Nothing goes out that the owner did not approve, and changing a post takes its approval away.
 *   2. What the pictures say must still be true when the post goes out: each product on them is on sale, at that price, in
 *      those sizes. If not, the post is held and the owner is told.
 *   3. Never twice. Meta's id for the prepared post is saved before it is published, and a run that was cut off asks Meta what
 *      became of it before anything else. When Meta cannot say, the post stops and the owner looks.
 */

declare(strict_types=1);

const IG_SETTING = 'instagram';
const IG_API = 'https://graph.instagram.com/v25.0';
const IG_SHOP_API = 'https://www.sporta.com.kw/api';
const IG_DAYS = [0, 2, 4];          // Sunday, Tuesday, Thursday
const IG_TIME = '20:00';            // Kuwait time
const IG_LATE = 10800;              // three hours late is no longer that evening: the post moves to the next free time
const IG_TRIES = 3;
const IG_POLLS = 8;                 // looks at a picture Meta is still preparing
const IG_PAUSE = 3;                 // seconds between them
const IG_STUCK = 3600;              // a prepared post Meta will not release for an hour is given up; nothing of it is public
const IG_MAX_IMAGES = 10;
const IG_IMAGE_CHARS = 1400000;     // of base64, about 1 MB of picture (Meta takes up to 8 MB)
const IG_BODY = 15728640;
const IG_KEY_DAY = 90000;           // Meta renews a key that is at least a day old
const IG_KEY_WEEK = 604800;
const IG_STALL = 1200;              // the cron runs every five minutes; twenty without it and the screen says so
const IG_KEEP = 2592000;            // a month after a post went out only its first picture stays here (the list shows it)

// ------------------------------------------------------------------ settings

function ig_settings(PDO $db, array $cfg): array
{
    $row = store_setting_row($db, IG_SETTING);
    $str = static fn (string $k): string => is_string($row[$k] ?? null) ? $row[$k] : '';
    $days = array_values(array_unique(array_filter((array) ($row['days'] ?? IG_DAYS), static fn (mixed $d): bool => is_int($d) && $d >= 0 && $d <= 6)));
    sort($days);
    return [
        'on'        => ($row['on'] ?? false) === true,
        'token'     => $str('token'),
        'user_id'   => $str('user_id'),
        'username'  => $str('username'),
        'broken'    => ($row['broken'] ?? false) === true,      // Meta no longer accepts the key
        'key_at'    => (int) ($row['key_at'] ?? 0),             // when it was given or last renewed
        'key_until' => (int) ($row['key_until'] ?? 0),          // 0 until Meta has said
        'key_tried' => (int) ($row['key_tried'] ?? 0),
        'run_at'    => (int) ($row['run_at'] ?? 0),             // when the cron last looked
        'days'      => $days ?: IG_DAYS,
        'time'      => preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/D', $str('time')) === 1 ? $str('time') : IG_TIME,
        'api'       => rtrim((string) ($cfg['instagram_api_base'] ?? IG_API), '/'),
        'media'     => rtrim((string) ($cfg['instagram_media_base'] ?? IG_SHOP_API), '/'),
    ];
}

/** Changes some of the row and keeps the rest as it is NOW: the cron renews the key while the owner changes the days. */
function ig_patch(PDO $db, array $patch): void
{
    $db->beginTransaction();
    $q = $db->prepare('select value from settings where name = ? for update');
    $q->execute([IG_SETTING]);
    $row = json_decode((string) ($q->fetchColumn() ?: ''), true);
    store_setting_save($db, IG_SETTING, $patch + (is_array($row) ? $row : []));
    $db->commit();
}

/** Asks Meta whose key this is, and keeps it only when it belongs to an account that can post. */
function ig_connect(PDO $db, array $cfg, array $in): array
{
    $token = trim(store_input_string($in['token'] ?? null, 'token', 2048));
    if (preg_match('/^[A-Za-z0-9_|.\-]{20,2000}$/D', $token) !== 1) store_fail('invalid_token', 422);
    [$code, $b] = ig_http(['token' => $token] + ig_settings($db, $cfg), 'GET', '/me?fields=user_id,username,account_type');
    $me = is_array($b['data'][0] ?? null) ? $b['data'][0] : $b;       // Meta's guide shows it inside a list, its server sends it bare
    $user = (string) ($me['user_id'] ?? '');
    $name = (string) ($me['username'] ?? '');
    if ($code !== 200 || preg_match('/^\d{5,25}$/D', $user) !== 1) {
        return ['refused' => $code === 0 ? 'no_answer' : (ig_reason($b) ?: 'HTTP ' . $code)];
    }
    ig_patch($db, [
        'token' => $token, 'user_id' => $user, 'username' => preg_match('/^[A-Za-z0-9._]{1,40}$/D', $name) === 1 ? $name : '',
        // Nothing goes out without an approval, so a connected account may as well be ready.
        'on' => true, 'broken' => false, 'key_at' => time(), 'key_until' => 0, 'key_tried' => 0,
    ]);
    return ig_view($db, $cfg);
}

function ig_disconnect(PDO $db, array $cfg): array
{
    ig_patch($db, ['token' => '', 'user_id' => '', 'username' => '', 'on' => false, 'broken' => false, 'key_at' => 0, 'key_until' => 0, 'key_tried' => 0]);
    // Without the key nobody can ask what became of a post that was half way.
    $db->exec("update instagram_posts set status = 'failed', post_at = null, container_id = null, note = 'check_instagram', version = version + 1 where status = 'posting'");
    return ig_view($db, $cfg);
}

function ig_schedule(PDO $db, array $cfg, array $in): array
{
    $days = $in['days'] ?? null;
    $time = store_input_string($in['time'] ?? null, 'time', 8);
    if (!is_bool($in['on'] ?? null) || !is_array($days)) store_fail('bad_request', 422);
    foreach ($days as $d) if (!is_int($d) || $d < 0 || $d > 6) store_fail('invalid_days', 422);
    if ($days === []) store_fail('invalid_days', 422);
    if (preg_match('/^(?:[01]\d|2[0-3]):[0-5]\d$/D', $time) !== 1) store_fail('invalid_time', 422);
    if ($in['on'] && ig_settings($db, $cfg)['token'] === '') store_fail('not_connected', 422);
    $days = array_values(array_unique($days));
    sort($days);
    ig_patch($db, ['on' => $in['on'], 'days' => $days, 'time' => $time]);
    return ig_view($db, $cfg);
}

// --------------------------------------------------------------------- times

function ig_utc(int $at): string
{
    return gmdate('Y-m-d H:i:s', $at);
}

/** The next of the shop's posting times that no other approved post has. UTC. */
function ig_next_slot(PDO $db, array $s): string
{
    $taken = [];
    foreach ($db->query("select post_at from instagram_posts where status = 'approved' and post_at is not null")->fetchAll() as $r) $taken[(string) $r['post_at']] = true;
    $tz = new DateTimeZone(STORE_SHOP_TZ);
    $from = time() + 600;
    $day = (new DateTimeImmutable('@' . $from))->setTimezone($tz);
    for ($i = 0; $i < 800; $i++, $day = $day->modify('+1 day')) {
        if (!in_array((int) $day->format('w'), $s['days'], true)) continue;
        $at = (new DateTimeImmutable($day->format('Y-m-d') . ' ' . $s['time'] . ':00', $tz))->getTimestamp();
        if ($at >= $from && !isset($taken[ig_utc($at)])) return ig_utc($at);
    }
    store_fail('no_free_time', 422);
}

/** A day and time as the owner typed it (Kuwait time), in UTC. */
function ig_local(string $raw): string
{
    $tz = new DateTimeZone(STORE_SHOP_TZ);
    $at = DateTimeImmutable::createFromFormat('!Y-m-d\TH:i', $raw, $tz);
    if ($at === false || $at->format('Y-m-d\TH:i') !== $raw) store_fail('invalid_time', 422);
    if ($at->getTimestamp() < time() - 300 || $at->getTimestamp() > time() + 400 * 86400) store_fail('invalid_time', 422);
    return ig_utc($at->getTimestamp());
}

// ------------------------------------------------------- what the shop says now

/** The products the shop lists: the price a shopper pays today, and the sizes in stock. @return array<string, array> */
function ig_products(PDO $db): array
{
    require_once __DIR__ . '/product-listable.php';
    $sizes = [];
    foreach ($db->query('select slug, size, stock from product_variants where stock > 0')->fetchAll() as $v) {
        $sizes[(string) $v['slug']][store_size_canonical((string) $v['size'])] = true;
    }
    $rows = $db->query('select slug, name_en, name_ar, price, sale_price, sale_starts_at, sale_ends_at, image, images from products where active = 1 order by name_en, slug')->fetchAll();
    $out = [];
    foreach (store_filter_listable($db, $rows) as $p) {
        $slug = (string) $p['slug'];
        $out[$slug] = [
            'slug' => $slug, 'name_en' => (string) $p['name_en'], 'name_ar' => (string) $p['name_ar'],
            'price_fils' => store_effective_price($p)['fils'],
            'sizes' => array_values(array_filter(STORE_SIZES, static fn (string $z): bool => isset($sizes[$slug][$z]))),
        ];
    }
    return $out;
}

/** What the pictures say that is no longer true. Empty = the post may go out. */
function ig_problems(array $products, array $checks): array
{
    $out = [];
    foreach ($checks as $c) {
        $p = $products[$c['slug']] ?? null;
        if ($p === null) { $out[] = ['slug' => $c['slug'], 'why' => 'gone']; continue; }
        $name = ['slug' => $c['slug'], 'name_en' => $p['name_en'], 'name_ar' => $p['name_ar']];
        if ($p['sizes'] === []) { $out[] = $name + ['why' => 'sold_out']; continue; }
        if ($c['price_fils'] !== null && $c['price_fils'] !== $p['price_fils']) {
            $out[] = $name + ['why' => 'price', 'said' => store_kwd($c['price_fils']), 'now' => store_kwd($p['price_fils'])];
        }
        $missing = array_values(array_diff($c['sizes'], $p['sizes']));
        if ($missing !== []) $out[] = $name + ['why' => 'size', 'sizes' => $missing];
    }
    return $out;
}

/** @return list<array{slug:string, price_fils:?int, sizes:list<string>}> */
function ig_checks(mixed $json): array
{
    $list = is_string($json) ? json_decode($json, true) : null;
    return is_array($list) ? array_values(array_filter($list, static fn (mixed $c): bool => is_array($c) && is_string($c['slug'] ?? null) && is_array($c['sizes'] ?? null))) : [];
}

// --------------------------------------------------------------------- posts

function ig_view(PDO $db, array $cfg): array
{
    $s = ig_settings($db, $cfg);
    $products = ig_products($db);
    $iso = static fn (?string $t): ?string => $t === null ? null : str_replace(' ', 'T', $t) . 'Z';
    $pics = [];
    foreach ($db->query('select post_id, position, alt, width, height, hash from instagram_images order by post_id, position')->fetchAll() as $i) {
        $pics[(int) $i['post_id']][] = ['alt' => $i['alt'], 'width' => (int) $i['width'], 'height' => (int) $i['height'], 'src' => ig_image_url('', (int) $i['post_id'], $i)];
    }
    $posts = [];
    foreach ($db->query('select id, kind, title, caption, checks, status, post_at, note, permalink, posted_at, version from instagram_posts order by id desc limit 200')->fetchAll() as $p) {
        $checks = ig_checks($p['checks']);
        $posts[] = [
            'id' => (int) $p['id'], 'kind' => $p['kind'], 'title' => $p['title'], 'caption' => $p['caption'], 'checks' => $checks,
            'status' => $p['status'], 'post_at' => $iso($p['post_at']), 'posted_at' => $iso($p['posted_at']), 'note' => (string) $p['note'],
            'permalink' => (string) $p['permalink'], 'version' => (int) $p['version'], 'images' => $pics[(int) $p['id']] ?? [],
            'problems' => $p['status'] === 'posted' ? [] : ig_problems($products, $checks),
        ];
    }
    return [
        'connected' => $s['token'] !== '' && !$s['broken'], 'broken' => $s['broken'], 'username' => $s['username'],
        'key_until' => $s['key_until'] > 0 ? gmdate('Y-m-d\TH:i:s\Z', $s['key_until']) : null,
        'on' => $s['on'], 'days' => $s['days'], 'time' => $s['time'], 'posts' => $posts,
        // The host's timer is set up by hand; without it approved posts would wait for ever and nothing would say why.
        'stalled' => $s['on'] && $s['token'] !== '' && max($s['run_at'], $s['key_at']) < time() - IG_STALL,
        'products' => array_values($products), 'next_time' => $iso(ig_next_slot($db, $s)),
    ];
}

/** Text as typed: line breaks stay, other control characters go. */
function ig_text(mixed $raw, string $field, int $max): string
{
    $t = str_replace(["\r\n", "\r"], "\n", store_input_string($raw, $field, $max * 4 + 64));
    $t = trim(preg_replace('/[\x{00}-\x{09}\x{0B}-\x{1F}\x{7F}-\x{9F}]/u', '', $t) ?? '');
    // Counted the way Instagram counts: an emoji is two.
    if (strlen(mb_convert_encoding($t, 'UTF-16LE', 'UTF-8')) / 2 > $max) store_fail($field . '_too_long', 422);
    return $t;
}

/** One picture: a JPEG Instagram takes, in the shape its place needs. @return array{image:string,width:int,height:int,hash:string} */
function ig_image(mixed $raw, string $kind): array
{
    if (is_string($raw) && strlen($raw) > IG_IMAGE_CHARS) store_fail('picture_too_large', 413);
    if (!is_string($raw) || preg_match('#^data:image/jpeg;base64,([A-Za-z0-9+/]++={0,2})$#D', $raw, $m) !== 1) store_fail('invalid_picture', 422);
    $bytes = base64_decode($m[1], true);
    $size = $bytes !== false && str_starts_with($bytes, "\xff\xd8\xff") ? @getimagesizefromstring($bytes) : false;
    if ($size === false || $size[2] !== IMAGETYPE_JPEG) store_fail('invalid_picture', 422);
    [$w, $h] = $size;
    if ($w < 320 || $w > 1440) store_fail('picture_size', 422);
    $ratio = $w / $h;
    // Instagram's own range for the feed is 4:5 to 1.91:1; a story fills a phone screen, 9:16.
    if ($kind === 'story' ? abs($ratio - 0.5625) > 0.02 : ($ratio < 0.795 || $ratio > 1.915)) store_fail($kind === 'story' ? 'story_shape' : 'picture_shape', 422);
    return ['image' => $raw, 'width' => $w, 'height' => $h, 'hash' => hash('sha256', $bytes)];
}

/** What each product on the pictures is said to cost and which sizes it is said to have. */
function ig_checks_in(PDO $db, mixed $raw): array
{
    if (!is_array($raw) || count($raw) > 10) store_fail('invalid_products', 422);
    $q = $db->prepare('select 1 from products where slug = ?');
    $out = [];
    foreach ($raw as $c) {
        if (!is_array($c) || !is_string($c['slug'] ?? null) || !is_array($c['sizes'] ?? null)) store_fail('invalid_products', 422);
        $q->execute([$c['slug']]);
        if ($q->fetchColumn() === false || isset($out[$c['slug']])) store_fail('invalid_products', 422);
        $price = $c['price_fils'] ?? null;
        if ($price !== null && (!is_int($price) || $price < 1 || $price > 10000000)) store_fail('invalid_products', 422);
        foreach ($c['sizes'] as $z) if (!in_array($z, STORE_SIZES, true)) store_fail('invalid_products', 422);
        $out[$c['slug']] = ['slug' => $c['slug'], 'price_fils' => $price, 'sizes' => array_values(array_filter(STORE_SIZES, static fn (string $z): bool => in_array($z, $c['sizes'], true)))];
    }
    return array_values($out);
}

/** The post a request names, only while it is still the version the screen showed. */
function ig_post(PDO $db, array $in, array $allowed): array
{
    $q = $db->prepare('select id, kind, title, caption, checks, status, version from instagram_posts where id = ? for update');
    $q->execute([is_int($in['id'] ?? null) ? $in['id'] : 0]);
    $p = $q->fetch();
    if ($p === false || (int) $p['version'] !== ($in['version'] ?? null) || !in_array($p['status'], $allowed, true)) {
        if ($db->inTransaction()) $db->rollBack();
        store_fail('changed', 409);
    }
    return $p;
}

/** Adds a post, or changes one. Either way it waits for approval afterwards. Returns its id. */
function ig_save(PDO $db, array $in): int
{
    $kind = $in['kind'] ?? null;
    if ($kind !== 'feed' && $kind !== 'story') store_fail('bad_request', 422);
    $title = str_replace("\n", ' ', ig_text($in['title'] ?? '', 'title', 80));
    $caption = $kind === 'story' ? '' : ig_text($in['caption'] ?? '', 'caption', 2200);
    if (preg_match_all('/#[\p{L}\p{N}_]+/u', $caption) > 30) store_fail('too_many_hashtags', 422);
    if (preg_match_all('/(?<![\w@.])@[A-Za-z0-9._]+/u', $caption) > 20) store_fail('too_many_mentions', 422);
    if (isset($in['id']) && !is_int($in['id'])) store_fail('bad_request', 422);
    $checks = ig_checks_in($db, $in['checks'] ?? []);
    $images = $in['images'] ?? null;
    if (!is_array($images) || $images === []) store_fail('picture_needed', 422);
    if (count($images) > ($kind === 'story' ? 1 : IG_MAX_IMAGES)) store_fail('too_many_pictures', 422);

    $new = [];
    foreach (array_values($images) as $i) {
        if (!is_array($i)) store_fail('bad_request', 422);
        $alt = str_replace("\n", ' ', ig_text($i['alt'] ?? '', 'alt', 500));
        $new[] = is_int($i['keep'] ?? null) ? ['keep' => $i['keep'], 'alt' => $alt] : ig_image($i['image'] ?? null, $kind) + ['alt' => $alt];
    }

    $db->beginTransaction();
    try {
        $id = $in['id'] ?? 0;
        $old = [];
        if ($id > 0) {
            ig_post($db, $in, ['waiting', 'approved', 'held', 'failed']);
            $q = $db->prepare('select position, width, height, hash, image from instagram_images where post_id = ?');
            $q->execute([$id]);
            foreach ($q->fetchAll() as $r) $old[(int) $r['position']] = $r;
            $db->prepare("update instagram_posts set kind = ?, title = ?, caption = ?, checks = ?, status = 'waiting', post_at = null, approved_by = null,
                          approved_at = null, container_id = null, attempts = 0, note = null, version = version + 1 where id = ?")
               ->execute([$kind, $title, $caption, json_encode($checks), $id]);
            $db->prepare('delete from instagram_images where post_id = ?')->execute([$id]);
        } else {
            $db->prepare("insert into instagram_posts (kind, title, caption, checks, status) values (?, ?, ?, ?, 'waiting')")
               ->execute([$kind, $title, $caption, json_encode($checks)]);
            $id = (int) $db->lastInsertId();
        }
        $add = $db->prepare('insert into instagram_images (post_id, position, alt, width, height, hash, image) values (?, ?, ?, ?, ?, ?, ?)');
        $shape = null;
        foreach ($new as $n => $i) {
            if (isset($i['keep'])) {
                if (!isset($old[$i['keep']])) throw new InvalidArgumentException('changed');
                $i = $old[$i['keep']] + $i;
                $r = (int) $i['width'] / (int) $i['height'];
                if ($kind === 'story' ? abs($r - 0.5625) > 0.02 : ($r < 0.795 || $r > 1.915)) throw new InvalidArgumentException($kind === 'story' ? 'story_shape' : 'picture_shape');
            }
            $ratio = (int) $i['width'] / (int) $i['height'];
            // Instagram crops every picture of a carousel to the shape of the first one.
            if ($shape !== null && abs($ratio - $shape) > 0.01) throw new InvalidArgumentException('mixed_shapes');
            $shape ??= $ratio;
            $add->execute([$id, $n, $i['alt'], (int) $i['width'], (int) $i['height'], $i['hash'], $i['image']]);
        }
        $db->commit();
    } catch (InvalidArgumentException $e) {
        $db->rollBack();
        store_fail($e->getMessage(), $e->getMessage() === 'changed' ? 409 : 422);
    }
    return $id;
}

/** The owner's yes. The post gets the next free time, the time the owner typed, or now. */
function ig_approve(PDO $db, array $cfg, int $adminId, array $in): void
{
    $db->beginTransaction();
    $p = ig_post($db, $in, ['waiting', 'approved', 'held', 'failed']);
    $q = $db->prepare('select count(*) from instagram_images where post_id = ?');
    $q->execute([(int) $p['id']]);
    $fault = (int) $q->fetchColumn() === 0 ? 'picture_needed' : (ig_problems(ig_products($db), ig_checks($p['checks'])) !== [] ? 'not_true' : '');
    if ($fault !== '') { $db->rollBack(); store_fail($fault, 422); }
    $at = is_string($in['at'] ?? null) ? $in['at'] : '';
    $when = ($in['now'] ?? null) === true ? ig_utc(time()) : ($at !== '' ? ig_local($at) : ig_next_slot($db, ig_settings($db, $cfg)));
    $db->prepare("update instagram_posts set status = 'approved', post_at = ?, approved_by = ?, approved_at = ?, attempts = 0, note = null,
                  container_id = null, version = version + 1 where id = ?")
       ->execute([$when, $adminId, ig_utc(time()), (int) $p['id']]);
    $db->commit();
}

function ig_unapprove(PDO $db, array $in): void
{
    $db->beginTransaction();
    $p = ig_post($db, $in, ['approved']);
    $db->prepare("update instagram_posts set status = 'waiting', post_at = null, approved_by = null, approved_at = null, version = version + 1 where id = ?")->execute([(int) $p['id']]);
    $db->commit();
}

/** Removes the post from this list. What is already on Instagram stays there. */
function ig_delete(PDO $db, array $in): void
{
    $db->beginTransaction();
    $p = ig_post($db, $in, ['waiting', 'approved', 'held', 'failed', 'posted']);
    $db->prepare('delete from instagram_posts where id = ?')->execute([(int) $p['id']]);
    $db->commit();
}

function ig_image_url(string $base, int $post, array $i): string
{
    return ($base === '' ? '' : $base . '/') . 'api.php?r=instagram_image&f=' . $post . '-' . (int) $i['position'] . '-' . substr((string) $i['hash'], 0, 16) . '.jpg';
}

// ---------------------------------------------------------------------- Meta

/** @return array{0:int,1:array} the HTTP code (0 = no answer) and the answer */
function ig_http(array $s, string $method, string $path, array $fields = []): array
{
    $ch = curl_init($s['api'] . $path);
    $opt = [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_TIMEOUT => 60,
            CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $s['token'], 'Accept: application/json']];
    if ($method === 'POST') {
        $opt[CURLOPT_POST] = true;
        $opt[CURLOPT_POSTFIELDS] = http_build_query($fields);
    }
    curl_setopt_array($ch, $opt);
    $res = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $b = is_string($res) ? json_decode($res, true, 32, JSON_BIGINT_AS_STRING) : null;
    return [is_string($res) ? $code : 0, is_array($b) ? $b : []];
}

/** Meta's own sentence, short, and never with anything that looks like a key in it. */
function ig_reason(array $b): string
{
    $m = (string) ($b['error']['error_user_msg'] ?? '') ?: (string) ($b['error']['message'] ?? '');
    return mb_substr(trim(preg_replace(['/[A-Za-z0-9_\-|]{40,}/', '/\s+/u'], ['…', ' '], $m) ?? ''), 0, 200);
}

/** What went wrong, in one word the screen can explain, and whether the same try may work a little later. @return array{0:string,1:bool} */
function ig_fault(int $http, array $b): array
{
    $code = (int) ($b['error']['code'] ?? 0);
    $sub = (int) ($b['error']['error_subcode'] ?? 0);
    return match (true) {
        $code === 190 => ['reconnect', false],
        $sub === 2207051 || $code === 25 => ['refused', false],                 // Instagram has restricted the account or the action
        $sub === 2207042 || $code === 9 => ['daily_limit', true],
        $sub === 2207027 => ['not_ready', true],
        $sub === 2207052 || $code === 9004 => ['picture_unreachable', true],
        $sub === 2207009 || $code === 36003 => ['picture_shape', false],
        in_array($code, [3, 10, 200], true) => ['no_permission', false],
        $http === 0 || $http >= 500 || in_array($code, [-2, -1, 1, 2, 4, 17, 24, 32, 613], true) => ['instagram_busy', true],
        default => ['refused', false],
    };
}

/** What became of a prepared post: IN_PROGRESS, FINISHED (ready), PUBLISHED, ERROR, EXPIRED, or '' when Meta does not say. */
function ig_state(array $s, string $container): string
{
    [$code, $b] = ig_http($s, 'GET', '/' . $container . '?fields=status_code');
    // A new container has been known to be readable only this way round (Meta's developer forum, May 2026).
    if ($code !== 200) $b = ig_http($s, 'GET', '/?ids=' . $container . '&fields=status_code')[1][$container] ?? [];
    $st = is_array($b) ? (string) ($b['status_code'] ?? '') : '';
    return in_array($st, ['IN_PROGRESS', 'FINISHED', 'PUBLISHED', 'ERROR', 'EXPIRED'], true) ? $st : '';
}

function ig_wait(array $s, string $container): string
{
    for ($i = 0, $st = ''; $i < IG_POLLS; $i++) {
        if ($i > 0) sleep(IG_PAUSE);
        $st = ig_state($s, $container);
        if ($st !== 'IN_PROGRESS') break;
    }
    return $st;
}

/** Hands the pictures and the text to Meta. Nothing is public yet. @return array{0:string,1:string,2:bool,3:string} id, or why not, may it work later, Meta's words */
function ig_prepare(PDO $db, array $s, array $p): array
{
    $q = $db->prepare('select position, alt, hash from instagram_images where post_id = ? order by position');
    $q->execute([(int) $p['id']]);
    $pics = $q->fetchAll();
    if ($pics === []) return ['', 'picture_needed', false, ''];
    $make = static function (array $f) use ($s): array {
        [$code, $b] = ig_http($s, 'POST', '/' . $s['user_id'] . '/media', $f);
        $id = (string) ($b['id'] ?? '');
        if ($code === 200 && preg_match('/^\d{5,40}$/D', $id) === 1) return [$id, '', false, ''];
        return ['', ...ig_fault($code, $b), ig_reason($b)];
    };
    $pic = static fn (array $i): array => ['image_url' => ig_image_url($s['media'], (int) $p['id'], $i)];
    $alt = static fn (array $i): array => (string) $i['alt'] !== '' ? ['alt_text' => (string) $i['alt']] : [];
    if ($p['kind'] === 'story') return $make(['media_type' => 'STORIES'] + $pic($pics[0]));
    if (count($pics) === 1) return $make($pic($pics[0]) + ['caption' => (string) $p['caption']] + $alt($pics[0]));
    $children = [];
    foreach ($pics as $i) {
        $r = $make($pic($i) + ['is_carousel_item' => 'true'] + $alt($i));
        if ($r[0] === '') return $r;
        if (in_array(ig_wait($s, $r[0]), ['ERROR', 'EXPIRED', 'IN_PROGRESS'], true)) return ['', 'not_ready', true, ''];
        $children[] = $r[0];
    }
    return $make(['media_type' => 'CAROUSEL', 'children' => implode(',', $children), 'caption' => (string) $p['caption']]);
}

// ------------------------------------------------------------------- one run

/** Renews the key every week. A key Meta no longer accepts stops the posting and tells the owner once. */
function ig_renew(PDO $db, array $cfg, array $s): array
{
    $age = time() - $s['key_at'];
    if ($s['broken'] || $age < IG_KEY_DAY || ($s['key_until'] > 0 && $age < IG_KEY_WEEK) || time() - $s['key_tried'] < 21600) return $s;
    ig_patch($db, ['key_tried' => time()]);
    $root = ['api' => preg_replace('#/v\d+\.\d+$#D', '', $s['api'])] + $s;
    [$code, $b] = ig_http($root, 'GET', '/refresh_access_token?' . http_build_query(['grant_type' => 'ig_refresh_token', 'access_token' => $s['token']]));
    $token = (string) ($b['access_token'] ?? '');
    if ($code === 200 && preg_match('/^[A-Za-z0-9_|.\-]{20,2000}$/D', $token) === 1 && (int) ($b['expires_in'] ?? 0) > 0) {
        ig_patch($db, ['token' => $token, 'key_at' => time(), 'key_until' => time() + (int) $b['expires_in']]);
    } elseif (ig_fault($code, $b)[0] === 'reconnect') {
        ig_broken($db, $cfg);
    }
    return ig_settings($db, $cfg);
}

function ig_broken(PDO $db, array $cfg): void
{
    ig_patch($db, ['broken' => true]);
    store_system_event($db, 'instagram_reconnect');
    ig_mail($cfg, 'Instagram: connect the account again',
        ['Instagram no longer accepts the shop’s key, so no post goes out.', 'Open /backends, Instagram, and connect the account again. Approved posts stay in the list.'],
        ['لم يعد إنستغرام يقبل مفتاح المتجر، ولن يُنشر أي منشور.', 'افتح ‎/backends ثم إنستغرام واربط الحساب من جديد. المنشورات المعتمدة تبقى في القائمة.']);
}

/** Called by the cron. Sends at most one post. */
function ig_run(PDO $db, array $cfg): array
{
    $lock = $db->prepare('select get_lock(?, 0)');
    $lock->execute(['sporta_instagram']);
    if ((string) $lock->fetchColumn() !== '1') return ['result' => 'busy'];
    $s = ig_settings($db, $cfg);
    if ($s['token'] === '') return ['result' => 'not_connected'];
    ig_patch($db, ['run_at' => time()]);
    $s = ig_renew($db, $cfg, $s);
    if ($s['broken']) return ['result' => 'reconnect'];

    // A run that was cut off comes first: what became of that post is settled before another one starts.
    $p = $db->query("select id, kind, title, caption, checks, attempts, container_id, started_at, version from instagram_posts where status = 'posting' order by id limit 1")->fetch();
    if ($p !== false) return ['id' => (int) $p['id'], 'result' => ig_resume($db, $cfg, $s, $p)];
    if (!$s['on']) return ['result' => 'off'];
    $db->prepare("delete i from instagram_images i join instagram_posts p on p.id = i.post_id where p.status = 'posted' and p.posted_at < ? and i.position > 0")
       ->execute([ig_utc(time() - IG_KEEP)]);

    // Posts whose evening has passed (the server was down, or posting was switched off) move on instead of going out at three in the morning.
    $late = $db->prepare("select id from instagram_posts where status = 'approved' and post_at < ? order by post_at, id");
    $late->execute([ig_utc(time() - IG_LATE)]);
    foreach ($late->fetchAll() as $r) {
        $db->prepare("update instagram_posts set post_at = ?, version = version + 1 where id = ? and status = 'approved'")->execute([ig_next_slot($db, $s), (int) $r['id']]);
    }

    $q = $db->prepare("select id, kind, title, caption, checks, attempts, container_id, started_at, version from instagram_posts where status = 'approved' and post_at <= ? order by post_at, id limit 1");
    $q->execute([ig_utc(time())]);
    $p = $q->fetch();
    if ($p === false) return ['result' => 'nothing_due'];

    $wrong = ig_problems(ig_products($db), ig_checks($p['checks']));
    if ($wrong !== []) {
        $q = $db->prepare("update instagram_posts set status = 'held', post_at = null, note = 'not_true', version = version + 1 where id = ? and version = ? and status = 'approved'");
        $q->execute([(int) $p['id'], (int) $p['version']]);
        if ($q->rowCount() === 1) ig_tell($db, $cfg, $p, 'held', $wrong);
        return ['id' => (int) $p['id'], 'result' => 'held'];
    }
    $p['started_at'] = ig_utc(time());
    $q = $db->prepare("update instagram_posts set status = 'posting', started_at = ?, container_id = null, version = version + 1 where id = ? and version = ? and status = 'approved'");
    $q->execute([$p['started_at'], (int) $p['id'], (int) $p['version']]);
    if ($q->rowCount() !== 1) return ['id' => (int) $p['id'], 'result' => 'changed'];
    $p['container_id'] = null;
    return ['id' => (int) $p['id'], 'result' => ig_send($db, $cfg, $s, $p)];
}

function ig_send(PDO $db, array $cfg, array $s, array $p): string
{
    $box = (string) $p['container_id'];
    if ($box === '') {
        [$box, $why, $again, $said] = ig_prepare($db, $s, $p);
        if ($box === '') return ig_stop($db, $cfg, $s, $p, $why, $again, $said);
        $db->prepare('update instagram_posts set container_id = ? where id = ?')->execute([$box, (int) $p['id']]);
    }
    $st = ig_wait($s, $box);
    if ($st === 'PUBLISHED') return ig_done($db, $s, $p, '');
    if ($st === 'IN_PROGRESS') return 'preparing';                               // the next run goes on from here
    if ($st === 'ERROR' || $st === 'EXPIRED') return ig_stop($db, $cfg, $s, $p, 'not_ready', true, '');

    [$code, $b] = ig_http($s, 'POST', '/' . $s['user_id'] . '/media_publish', ['creation_id' => $box]);
    $media = (string) ($b['id'] ?? '');
    if ($code === 200 && preg_match('/^\d{5,40}$/D', $media) === 1) return ig_done($db, $s, $p, $media);
    // Not a clear yes: it may be public all the same. Never sent again on a guess: Meta is asked first, now and in the next run.
    $clear = $code >= 400 && $code < 500 && isset($b['error']);
    if (!$clear) sleep(IG_PAUSE);
    if (ig_state($s, $box) === 'PUBLISHED') return ig_done($db, $s, $p, '');
    if (!$clear) return ig_unsure($db, $cfg, $p);
    [$why, $again] = ig_fault($code, $b);
    return $why === 'not_ready' ? 'preparing' : ig_stop($db, $cfg, $s, $p, $why, $again, ig_reason($b));
}

/** A post an earlier run left half way. */
function ig_resume(PDO $db, array $cfg, array $s, array $p): string
{
    // It was cut off before Meta had the whole post, so nothing is public.
    if ((string) $p['container_id'] === '') return ig_stop($db, $cfg, $s, $p, 'instagram_busy', true, '');
    $st = ig_state($s, (string) $p['container_id']);
    if ($st === 'PUBLISHED') return ig_done($db, $s, $p, '');
    if ($st === '') return ig_unsure($db, $cfg, $p);
    $stuck = strtotime((string) $p['started_at'] . ' UTC') < time() - IG_STUCK;
    if ($st === 'ERROR' || $st === 'EXPIRED' || $stuck) return ig_stop($db, $cfg, $s, $p, 'not_ready', true, '');
    // Posting was switched off meanwhile: it is not public, so it goes back to the approved ones.
    return $s['on'] ? ig_send($db, $cfg, $s, $p) : ig_stop($db, $cfg, $s, $p, 'instagram_busy', true, '');
}

/** Meta did not say whether the post went out. Asked again by the next runs; then it stops, and the owner looks before anything is sent again. */
function ig_unsure(PDO $db, array $cfg, array $p): string
{
    $tries = (int) $p['attempts'] + 1;
    if ($tries < IG_TRIES) {
        $db->prepare('update instagram_posts set attempts = ? where id = ?')->execute([$tries, (int) $p['id']]);
        return 'unsure';
    }
    $db->prepare("update instagram_posts set status = 'failed', post_at = null, note = 'check_instagram', attempts = ?, version = version + 1 where id = ?")->execute([$tries, (int) $p['id']]);
    ig_tell($db, $cfg, $p, 'check_instagram');
    return 'failed';
}

/** This try is over and nothing is public: back in the queue when another one may work, else failed and the owner is told. */
function ig_stop(PDO $db, array $cfg, array $s, array $p, string $why, bool $again, string $said): string
{
    $id = (int) $p['id'];
    if ($why === 'reconnect') {
        $db->prepare("update instagram_posts set status = 'approved', container_id = null, version = version + 1 where id = ?")->execute([$id]);
        ig_broken($db, $cfg);
        return 'reconnect';
    }
    if ($why === 'daily_limit') {
        $db->prepare("update instagram_posts set status = 'approved', container_id = null, attempts = 0, post_at = ?, version = version + 1 where id = ?")->execute([ig_next_slot($db, $s), $id]);
        return 'moved';
    }
    $tries = (int) $p['attempts'] + 1;
    if ($again && $tries < IG_TRIES) {
        $db->prepare("update instagram_posts set status = 'approved', container_id = null, attempts = ?, version = version + 1 where id = ?")->execute([$tries, $id]);
        return 'again';
    }
    $note = mb_substr($said !== '' ? $why . ': ' . $said : $why, 0, 250);
    $db->prepare("update instagram_posts set status = 'failed', post_at = null, container_id = null, attempts = ?, note = ?, version = version + 1 where id = ?")->execute([$tries, $note, $id]);
    ig_tell($db, $cfg, $p, $why, [], $said);
    return 'failed';
}

/** It is on Instagram. $media is '' when Meta said so only through the prepared post. */
function ig_done(PDO $db, array $s, array $p, string $media): string
{
    $link = '';
    if ($media !== '') {
        $link = (string) (ig_http($s, 'GET', '/' . $media . '?fields=permalink')[1]['permalink'] ?? '');
    } elseif ($p['kind'] === 'feed') {
        $last = ig_http($s, 'GET', '/' . $s['user_id'] . '/media?fields=id,permalink,timestamp&limit=1')[1]['data'][0] ?? [];
        if (is_array($last) && strtotime((string) ($last['timestamp'] ?? '')) >= strtotime((string) $p['started_at'] . ' UTC') - 60) {
            $media = preg_match('/^\d{5,40}$/D', (string) ($last['id'] ?? '')) === 1 ? (string) $last['id'] : '';
            $link = (string) ($last['permalink'] ?? '');
        }
    }
    if (preg_match('#^https://www\.instagram\.com/[A-Za-z0-9/_.\-]{1,200}$#D', $link) !== 1) $link = '';
    $db->prepare("update instagram_posts set status = 'posted', posted_at = ?, media_id = ?, permalink = ?, container_id = null, note = null, version = version + 1 where id = ?")
       ->execute([ig_utc(time()), $media !== '' ? $media : null, $link !== '' ? $link : null, (int) $p['id']]);
    store_system_event($db, 'instagram_posted_' . (int) $p['id']);
    return 'posted';
}

// ---------------------------------------------------------- telling the owner

function ig_tell(PDO $db, array $cfg, array $p, string $why, array $wrong = [], string $said = ''): void
{
    store_system_event($db, 'instagram_' . ($why === 'held' ? 'held' : 'failed') . '_' . (int) $p['id']);
    $en = ['held' => 'What the picture says is no longer true, so the post was not sent:',
           'check_instagram' => 'Instagram did not say whether this post went out. Look at the account before you approve it again, or it could appear twice.',
           'picture_unreachable' => 'Instagram could not fetch the picture from the shop.', 'picture_shape' => 'Instagram does not accept the shape of the picture.',
           'no_permission' => 'The key may not post. In Meta, give it permission to publish content, then connect again.',
           'picture_needed' => 'The post has no picture.', 'instagram_busy' => 'Instagram did not answer after three tries.',
           'not_ready' => 'Instagram could not prepare the picture.'][$why] ?? 'Instagram refused the post.';
    $ar = ['held' => 'ما تقوله الصورة لم يعد صحيحًا، لذلك لم يُنشر المنشور:',
           'check_instagram' => 'لم يوضح إنستغرام إن كان المنشور قد نُشر. راجع الحساب قبل اعتماده من جديد حتى لا يظهر مرتين.',
           'picture_unreachable' => 'لم يتمكن إنستغرام من جلب الصورة من المتجر.', 'picture_shape' => 'إنستغرام لا يقبل أبعاد الصورة.',
           'no_permission' => 'المفتاح لا يملك صلاحية النشر. امنحه صلاحية نشر المحتوى في Meta ثم اربط الحساب من جديد.',
           'picture_needed' => 'المنشور بلا صورة.', 'instagram_busy' => 'لم يرد إنستغرام بعد ثلاث محاولات.',
           'not_ready' => 'لم يتمكن إنستغرام من تجهيز الصورة.'][$why] ?? 'رفض إنستغرام المنشور.';
    $lines = [[$en], [$ar]];
    foreach ($wrong as $w) {
        $n = [($w['name_en'] ?? '') ?: $w['slug'], ($w['name_ar'] ?? '') ?: $w['slug']];
        $z = implode(' ', $w['sizes'] ?? []);
        $lines[0][] = '- ' . match ($w['why']) { 'gone' => "$n[0] is not in the shop now.", 'sold_out' => "$n[0] is sold out.",
            'price' => "$n[0]: the post says KWD {$w['said']}, the shop says KWD {$w['now']}.", default => "$n[0] has no $z left." };
        $lines[1][] = '- ' . match ($w['why']) { 'gone' => "$n[1]: غير موجود في المتجر الآن.", 'sold_out' => "$n[1]: نفدت الكمية.",
            'price' => "$n[1]: المنشور يقول {$w['said']} د.ك والمتجر يقول {$w['now']} د.ك.", default => "$n[1]: نفد المقاس $z." };
    }
    if ($said !== '') { $lines[0][] = 'Instagram says: ' . $said; $lines[1][] = 'رد إنستغرام: ' . $said; }
    $name = (string) $p['title'] !== '' ? (string) $p['title'] : '#' . (int) $p['id'];
    ig_mail($cfg, 'Instagram: a post was not sent', ["Post: $name", ...$lines[0], 'Open /backends, Instagram, to change it or approve it again.'],
        ["المنشور: $name", ...$lines[1], 'افتح ‎/backends ثم إنستغرام لتعديله أو اعتماده من جديد.']);
}

function ig_mail(array $cfg, string $subject, array $en, array $ar): void
{
    $to = store_admin_alert_recipient($cfg);
    if ($to === '') return;
    $h = static fn (array $l): string => implode('', array_map(static fn (string $x): string => '<p>' . htmlspecialchars($x, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8') . '</p>', $l));
    try {
        store_send_admin_mail($cfg, $to, $subject, implode("\n\n", [...$en, '', ...$ar]),
            '<div style="font-family:Arial,sans-serif;line-height:1.6"><div dir="ltr">' . $h($en) . '</div><hr><div dir="rtl">' . $h($ar) . '</div></div>');
    } catch (Throwable $e) {
        error_log('Sporta Instagram: the owner could not be mailed');
    }
}
