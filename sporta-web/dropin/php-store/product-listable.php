<?php
// Which products the shop LISTS. One rule, used by the product list (api.php r=products), the stock list, the brand tiles, the assistant,
// the product page's SEO head and the sitemap.
//
// A product is hidden automatically when it lacks any of the four things a card needs (owner, 2026-11-18: "make auto hide any products
// without price 0 and sku and name and image"):
//
//   name   a name in English or Arabic                                   always
//   price  a price above zero (a sale price never rescues a missing one) always
//   sku    at least one size row with a SKU (product_variants)           ON, config hide_products_without_sku => false turns it off
//   photo  a photograph (image / images column, or a file by the slug)   ON, config hide_products_without_photo => false turns it off
//
// Nothing is deleted and the `active` flag is not changed: the row stays exactly as it is, and the product comes back the moment the
// missing part is supplied. store_product_hidden_reasons() says which parts are missing; the admin's product list shows them.
//
// THE SWITCHES FAIL TOWARDS HIDING. Both rules are ON unless the store config says exactly `false` for the key: a typo, a string "false", 0 or a
// missing key cannot make an incomplete product appear in the shop by accident. (The photo rule was OFF by default from 2026-11-18 morning, after
// a read-only probe found 14 of the 46 live products with no photo file; the owner then asked for those to be hidden, so it is ON. To keep
// photo-less products listed for a while: 'hide_products_without_photo' => false in api/config.php.)
//
// THE PHOTO. On the live catalogue products.image and products.images are empty and the photographs are FILES
// named after the slug (/images/products/<slug>.<ext>, <slug>-view-<n>.<ext>); the sitemap has always read them
// that way. An admin upload sets products.image to its path. A product has a photo when either is true.
//
// THE SKU. A SKU is a product_variants row (a size with its stock count). The live catalogue gives the accessories one row, size ONE, so every
// product has one; a product with no row at all cannot have its stock counted, and checkout would let it be bought without limit.
declare(strict_types=1);

const STORE_PRODUCT_PHOTO_DIR = '/images/products';

// The slugs, out of $slugs, that have a photo file on disk. The folder is the document root's images/products,
// which is where the sitemap and the admin upload both put photos (dirname of the api folder).
// @return array<string, true>
//
// THE FOLDER MUST BE READABLE AND HOLD AT LEAST ONE PHOTO, OR THE RULE CANNOT BE JUDGED (independent review 2026-11-18). On the live catalogue the
// image columns are empty and these files are the ONLY evidence a product has a photo; if the folder is missing, unmounted, unreadable or empty
// for a reason that is not "no product has a photo", answering "no product has one" would hide the whole shop (list, stock, brands, assistant,
// every product page as a 404 to a crawler, an empty sitemap). So in that case every product is treated as having a photo, and the fact is
// logged once per request (the log line is the signal). A shop whose folder really holds no photo at all is the one case this lets through; a
// product that has an image / images column value never depended on the folder.
function store_product_photo_slugs(array $slugs): array {
    $dir = dirname(__DIR__) . STORE_PRODUCT_PHOTO_DIR;
    $files = is_dir($dir) ? scandir($dir) : false;
    $want = array_fill_keys(array_map('strval', $slugs), true);
    $found = [];
    $any = false;
    foreach (is_array($files) ? $files : [] as $file) {
        if (!preg_match('/^([a-z0-9-]+?)(?:-view-\d+)?\.(jpe?g|png|webp)$/D', $file, $m)) continue;
        $any = true;
        if (isset($want[$m[1]])) $found[$m[1]] = true;
    }
    if (!$any) {
        static $said = false;
        if (!$said) { $said = true; error_log('Sporta listing: ' . (is_array($files) ? 'no product photo file in ' : 'cannot read ') . STORE_PRODUCT_PHOTO_DIR . '; the photo rule is not applied'); }
        return $want;   // every product counts as having a photo
    }
    return $found;
}

// THE PHOTO FILE OF EACH SLUG, as the browser asks for it: slug => "/images/products/<file>", for the slugs that have one.
// The same folder and the same name rule as store_product_photo_slugs(), but it keeps the FILE NAME, so the assistant's cards
// can show the photograph the shop shows (Sporta AI: "use products images"). A plain "<slug>.<ext>" wins over "<slug>-view-N.<ext>";
// among several views the lowest number wins. Nothing is read from inside a file.
// @return array<string, string>
function store_product_photo_urls(array $slugs): array {
    $dir = dirname(__DIR__) . STORE_PRODUCT_PHOTO_DIR;
    $files = is_dir($dir) ? scandir($dir) : false;
    if (!is_array($files)) return [];
    $want = array_fill_keys(array_map('strval', $slugs), true);
    $best = [];   // slug => [rank, file]; a lower rank wins
    $ext = ['jpg' => 0, 'jpeg' => 1, 'png' => 2, 'webp' => 3];
    foreach ($files as $file) {
        if (!preg_match('/^([a-z0-9-]+?)(?:-view-(\d+))?\.(jpe?g|png|webp)$/D', $file, $m)) continue;
        if (!isset($want[$m[1]])) continue;
        $view = isset($m[2]) && $m[2] !== '' ? 1 + (int)$m[2] : 0;
        $rank = $view * 10 + ($ext[strtolower($m[3])] ?? 9);
        if (!isset($best[$m[1]]) || $rank < $best[$m[1]][0]) $best[$m[1]] = [$rank, $file];
    }
    $out = [];
    foreach ($best as $slug => [$rank, $file]) $out[(string)$slug] = STORE_PRODUCT_PHOTO_DIR . '/' . $file;
    return $out;
}

// The slugs, out of $slugs, that have at least one size row with a SKU.
// @return array<string, true>
// THE PHOTO FILES OF EACH SLUG, as the browser asks for them: slug => ['/images/products/<file>', ...], the main file first,
// then view-2, view-3 ... in ascending order. Same folder and name rule as store_product_photo_urls(), but the whole file set, so
// the product gallery ('images') can show every view. Nothing is read from inside a file.
// @return array<string, list<string>>
function store_product_photo_lists(array $slugs): array {
    $dir = dirname(__DIR__) . STORE_PRODUCT_PHOTO_DIR;
    $files = is_dir($dir) ? scandir($dir) : false;
    if (!is_array($files)) return [];
    $want = array_fill_keys(array_map('strval', $slugs), true);
    $ranked = []; // slug => list of [rank, file]; a lower rank wins
    $ext = ['jpg' => 0, 'jpeg' => 1, 'png' => 2, 'webp' => 3];
    foreach ($files as $file) {
        if (!preg_match('/^([a-z0-9-]+?)(?:-view-(\d+))?\.(jpe?g|png|webp)$/D', $file, $m)) continue;
        if (!isset($want[$m[1]])) continue;
        $view = isset($m[2]) && $m[2] !== '' ? 1 + (int)$m[2] : 0;
        $rank = $view * 10 + ($ext[strtolower($m[3])] ?? 9);
        $ranked[$m[1]][] = [$rank, $file];
    }
    $out = [];
    foreach ($ranked as $slug => $list) {
        usort($list, static function ($a, $b) { return $a[0] <=> $b[0]; });
        $urls = [];
        foreach ($list as $pair) $urls[] = STORE_PRODUCT_PHOTO_DIR . '/' . $pair[1];
        $out[(string)$slug] = $urls;
    }
    return $out;
}

function store_product_sku_slugs(PDO $db, array $slugs): array {
    $want = array_fill_keys(array_map('strval', $slugs), true);
    $found = [];
    foreach ($db->query("select distinct slug from product_variants where sku <> ''")->fetchAll() as $r) {
        $slug = (string)($r['slug'] ?? '');
        if (isset($want[$slug])) $found[$slug] = true;
    }
    return $found;
}

// The store config, from wherever this file was loaded: the store API has store_config(); the sitemap and the SEO head load only the config
// resolver. Missing or unreadable means no switches were set, which means every rule is ON.
function store_listing_config(): array {
    static $cfg = null;
    if ($cfg !== null) return $cfg;
    $cfg = [];
    try {
        if (function_exists('store_config')) {
            $c = store_config();
        } elseif (function_exists('sporta_config_path')) {
            $path = sporta_config_path('api', __DIR__ . '/config.php');
            $c = is_string($path) && is_file($path) ? require $path : [];
        } else {
            $c = [];
        }
        if (is_array($c)) $cfg = $c;
    } catch (Throwable $e) {
        $cfg = [];
    }
    return $cfg;
}

// A rule is ON unless the config says exactly false for its key (see the note at the top).
function store_listing_rule_on(string $key): bool {
    // The suites swap the config between calls; a function that exists answers fresh, the static cache is only for the resolver path.
    $c = function_exists('store_config') ? store_config() : store_listing_config();
    return !(is_array($c) && array_key_exists($key, $c) && $c[$key] === false);
}

function store_hide_products_without_photo(): bool { return store_listing_rule_on('hide_products_without_photo'); }
function store_hide_products_without_sku(): bool { return store_listing_rule_on('hide_products_without_sku'); }

// What is missing from a product, as a list of 'name', 'price', 'sku', 'photo' (empty = the shop lists it).
// $row needs slug, name_en, name_ar, price, image and images; $photoSlugs is store_product_photo_slugs()'s answer for the catalogue and
// $skuSlugs store_product_sku_slugs()'s. $skuSlugs null means "the SKU rule cannot be checked here" (a caller with no database) and the rule is
// skipped: every caller that has a database passes it.
// @return list<string>
function store_product_hidden_reasons(array $row, array $photoSlugs, ?array $skuSlugs = null): array {
    $why = [];
    if (trim((string)($row['name_en'] ?? '')) === '' && trim((string)($row['name_ar'] ?? '')) === '') $why[] = 'name';
    if (!(is_numeric($row['price'] ?? null) && (float)$row['price'] > 0)) $why[] = 'price';
    if ($skuSlugs !== null && store_hide_products_without_sku() && !isset($skuSlugs[(string)($row['slug'] ?? '')])) $why[] = 'sku';
    if (store_hide_products_without_photo()
        && trim((string)($row['image'] ?? '')) === ''
        && trim((string)($row['images'] ?? '')) === ''
        && !isset($photoSlugs[(string)($row['slug'] ?? '')])) $why[] = 'photo';
    return $why;
}

// WARNINGS, NOT HIDING. What a product lacks that does NOT take it off the shop, so the owner can see it in /backends and fill it in:
// an Arabic name, a description in each language, a brand, a category, and a sale that makes no sense (a sale price at or above the
// base price, or a sale that ends before it starts). Listing is decided by store_product_hidden_reasons() alone; nothing here changes it.
//   name_ar   no Arabic name (the shop shows the Arabic name on the Arabic pages)
//   desc_en   no English description (the product page and the search copy use it)
//   desc_ar   no Arabic description
//   brand     no brand tag (the product page then shows no brand line)
//   category  no category (the product is in no category page)
//   sale      a sale price that is not below the base price (it would show a "sale" that costs more, or the same)
//   sale_dates a sale that ends before it starts
// @return list<string>
function store_product_missing_values(array $row): array {
    $why = [];
    if (trim((string)($row['name_ar'] ?? '')) === '') $why[] = 'name_ar';
    if (trim((string)($row['desc_en'] ?? '')) === '') $why[] = 'desc_en';
    if (trim((string)($row['desc_ar'] ?? '')) === '') $why[] = 'desc_ar';
    if (trim((string)($row['brand_slug'] ?? '')) === '') $why[] = 'brand';
    if (trim((string)($row['category'] ?? '')) === '') $why[] = 'category';
    $sale = $row['sale_price'] ?? null;
    if ($sale !== null && trim((string)$sale) !== '' && is_numeric($sale) && (float)$sale > 0
        && is_numeric($row['price'] ?? null) && (float)$sale >= (float)$row['price']) {
        $why[] = 'sale';
    }
    $start = trim((string)($row['sale_starts_at'] ?? ''));
    $end = trim((string)($row['sale_ends_at'] ?? ''));
    if ($start !== '' && $end !== '' && strtotime($end) !== false && strtotime($start) !== false && strtotime($end) < strtotime($start)) {
        $why[] = 'sale_dates';
    }
    return $why;
}

// True when the product is listed. Price is the shop's own column (a sale price never rescues a product that has no base price).
function store_product_listable(array $row, array $photoSlugs, ?array $skuSlugs = null): bool {
    return store_product_hidden_reasons($row, $photoSlugs, $skuSlugs) === [];
}

// The rows the shop lists, out of $rows (each with slug, name_en, name_ar, price, image, images): the one call every public reader makes.
function store_filter_listable(PDO $db, array $rows): array {
    $slugs = array_column($rows, 'slug');
    $photos = store_product_photo_slugs($slugs);
    $skus = store_hide_products_without_sku() ? store_product_sku_slugs($db, $slugs) : null;
    return array_values(array_filter($rows, static fn (array $r): bool => store_product_listable($r, $photos, $skus)));
}

// Every slug the shop lists right now (active products that pass the rule): what the stock list and the brand tiles are cut to.
// @return array<string, true>
function store_listable_slugs(PDO $db): array {
    $rows = $db->query('select slug, name_en, name_ar, price, image, images from products where active = 1')->fetchAll();
    return array_fill_keys(array_map(static fn (array $r): string => (string)$r['slug'], store_filter_listable($db, $rows)), true);
}
