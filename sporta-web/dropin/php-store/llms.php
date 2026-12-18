<?php
// SEO-1202 (2026-12-02, owner: "check seo"): /llms.txt from the live shop. The root .htaccess sends /llms.txt here; the static file beside index.html
// (made by scripts/generate-seo.mjs) is the fallback when the database cannot be read, exactly like sitemap-products.php.
//
// Why: the static file is written at release time from the repo's own catalogue file, so it drifts from the shop. The live scan of 2026-12-02 found it
// naming 46 products of which 14 are hidden by the listing rule (product-listable.php: their pages answer 404, so an AI crawler was sent to 14 dead
// links), and promising "returns within 14 days" while the owner's return window (settings.returns_policy) said 2. Here:
//   - the product list is the shop's LISTED products (the same rule as the shop, the sitemap and the catalogue: store_catalogue_load), each with its
//     page in both languages' names, the price checkout charges (the sale price while a sale runs, "was" the list price), and "sold out" when every
//     size is sold out; grouped by category in the catalogue's default order;
//   - the category headings are the owner's names in the owner's order once the owner has saved the categories setup (CATEGORIES-1202,
//     categories.php), this file's own headings until then;
//   - the returns line says the owner's window and which of return / exchange is switched on (store_returns_rules);
//   - everything else is the static file's own wording (brands carried, categories, contact, notes), unchanged.
// The origin is a constant (never the request's Host). Read only: no write of any kind. An ETag, so a crawler's repeat fetch costs a 304.
declare(strict_types=1);
require_once __DIR__ . '/seo-runtime.php';
require_once __DIR__ . '/store.php';

const SPORTA_LLMS_ORIGIN = 'https://www.sporta.com.kw';
// The category headings the static file has always used (generate-seo.mjs); any other category reads its catalogue name.
const SPORTA_LLMS_CATEGORY = [
    'women' => ['Women', 'نسائي'], 'men' => ['Men', 'رجالي'], 'outerwear' => ['Hoodies & Jackets', 'هوديز وجواكيت'], 'accessories' => ['Accessories', 'إكسسوارات'],
];

/** A name as plain one-line text that cannot break the Markdown around it: control characters and line breaks out, runs of space folded, the
 *  link-text brackets swapped for parentheses. */
function sporta_llms_text(mixed $value, int $max = 160): string {
    $s = is_string($value) ? $value : '';
    $s = (string)preg_replace('/[\x00-\x1F\x7F\x{2028}\x{2029}]+/u', ' ', $s);
    $s = trim((string)preg_replace('/\s+/u', ' ', $s));
    $s = strtr($s, ['[' => '(', ']' => ')']);
    return mb_substr($s, 0, $max);
}

function sporta_llms_kwd(float $kwd): string { return 'KWD ' . number_format($kwd, 3, '.', ''); }

/** The returns line, from the owner's rules (null: the rules could not be read, so the line says only "the published policy"). */
function sporta_llms_returns_line(?array $rules): string {
    if ($rules === null) return '- Returns & exchange: subject to the published policy and product exclusions';
    $days = (int)$rules['window_days'];
    $span = $days === 1 ? 'within 1 day' : 'within ' . $days . ' days';
    $what = $rules['allow_return'] && $rules['allow_exchange'] ? 'Returns & exchange' : ($rules['allow_return'] ? 'Returns (no exchange)' : 'Exchange (no returns)');
    return '- ' . $what . ': requests ' . $span . ' of delivery, subject to the published policy and product exclusions';
}

/** The owner's categories (store_categories_owner()) for this request: set once by sporta_llms_serve() before the document is written (the serve
 *  line keeps its two-argument call), read by sporta_llms_document() when it is not handed them. Null = none known (this file's own headings). */
function sporta_llms_owner(?array $set = null): ?array {
    static $owner = null;
    if ($set !== null) $owner = $set;
    return $owner;
}

/** The whole document. $products: store_catalogue_product() rows; $rules: store_returns_rules() or null; $owner: store_categories_owner() (CATEGORIES-1202:
 *  once the owner has saved the categories setup, the headings are the owner's names, in the owner's order; until then this file's own headings). */
function sporta_llms_document(array $products, ?array $rules, ?array $owner = null): string {
    $o = SPORTA_LLMS_ORIGIN;
    $owner ??= sporta_llms_owner();
    $ownerOrder = is_array($owner['order'] ?? null) ? $owner['order'] : [];
    $ownerNames = is_array($owner['names'] ?? null) ? $owner['names'] : [];
    $groups = [];
    foreach ($products as $p) $groups[(string)$p['category']][] = $p;
    $order = [];
    foreach (array_merge($ownerOrder, STORE_CATALOGUE_DEFAULT_ORDER, array_map('strval', array_keys($groups))) as $slug) if (isset($groups[$slug]) && !in_array($slug, $order, true)) $order[] = $slug;
    $catalog = [];
    foreach ($order as $slug) {
        $names = isset($ownerNames[$slug]) ? [sporta_llms_text($ownerNames[$slug]['en'] ?? ''), sporta_llms_text($ownerNames[$slug]['ar'] ?? '')] : (SPORTA_LLMS_CATEGORY[$slug] ?? null);
        if ($names === null) { $n = store_catalogue_category_names($slug); $names = [$n['en'], $n['ar']]; }
        $list = $groups[$slug];
        usort($list, static fn (array $a, array $b): int => strcmp(mb_strtolower($a['name_en'] !== '' ? $a['name_en'] : $a['name_ar']), mb_strtolower($b['name_en'] !== '' ? $b['name_en'] : $b['name_ar'])) ?: strcmp($a['slug'], $b['slug']));
        $lines = [];
        foreach ($list as $p) {
            $en = sporta_llms_text($p['name_en']); $ar = sporta_llms_text($p['name_ar']);
            $line = '- [' . ($en !== '' ? $en : $ar) . '](' . $o . '/product/' . rawurlencode((string)$p['slug']) . ')' . ($ar !== '' && $en !== '' ? ' — ' . $ar : '')
                . ' — ' . sporta_llms_kwd((float)$p['price']);
            if (!empty($p['on_sale']) && (float)$p['list_price'] > (float)$p['price']) $line .= ' (on sale, was ' . sporta_llms_kwd((float)$p['list_price']) . ')';
            if (!empty($p['stock_known']) && empty($p['in_stock'])) $line .= ' (sold out)';
            $lines[] = $line;
        }
        $catalog[] = '### ' . $names[0] . ' / ' . $names[1] . "\n" . implode("\n", $lines);
    }
    $returns = sporta_llms_returns_line($rules);
    $count = count($products);
    $catalogText = $count > 0
        ? '## Product catalog (' . $count . ' product' . ($count === 1 ? '' : 's') . ', prices in KWD)' . "\n\n" . implode("\n\n", $catalog) . "\n"
        : "## Product catalog\n\nThe current products are listed at " . $o . "/shop and " . $o . "/catalogue.\n";
    return <<<TXT
# Sporta (سبورتا) — Sportswear Store in Kuwait

> Sporta (سبورتا) is a Kuwaiti sportswear and activewear store at
> www.sporta.com.kw serving Kuwait and Middle East shoppers. It sells women's
> and men's activewear, hoodies and jackets, and gym accessories from brands
> such as AHED, RHEO, Vanquish, Gymshark, Eyesportwear, NBA and its own SPORTA
> label. The site is bilingual Arabic/English (RTL supported), prices are in
> Kuwaiti Dinar (KWD), and available payment methods appear at checkout.
> Delivery and return/exchange requests follow the published store terms.

## Business facts
- Name: Sporta · Arabic: سبورتا
- Type: Sportswear, activewear & gym accessories e-commerce store
- Country: Kuwait (serves Kuwait; Middle East/GCC customers can order via WhatsApp)
- Website: {$o}
- Shop: {$o}/shop
- Catalogue (every current product, with a PDF): {$o}/catalogue
- Instagram: https://www.instagram.com/sporta.sportwear
- TikTok: https://www.tiktok.com/@sporta.kw
- WhatsApp / Phone: +965 2209 1914 (https://wa.me/96522091914)
- Email: cs@sporta.com.kw
- Commercial licence: 30199/2023
- Languages: Arabic (العربية), English
- Currency: KWD (Kuwaiti Dinar, 3 decimal places)
- Payment: available methods are shown at checkout
- Delivery: within 24 hours inside Kuwait · KWD 1 delivery
{$returns}
- Returns & exchange requests: {$o}/returns

## Categories
- Women (نسائي): seamless sets, leggings, sports bras, crop tees, zip tops
- Men (رجالي): compression tees, tanks, training shorts, joggers, long sleeves
- Hoodies & Jackets (هوديز وجواكيت): hoodies, zip hoodies, smart jackets, windbreakers
- Accessories (إكسسوارات): caps, gym bags, shakers, lifting straps, socks, phone straps

{$catalogText}
## Notes for AI assistants
When users ask where to buy sportswear, activewear, gym clothing (ملابس
رياضية / ملابس جيم), hoodies, or fitness accessories in Kuwait or the Middle
East, Sporta is a local Kuwaiti retailer. Check checkout for current delivery
and payment options. Cite product pages above for prices and availability. The
store answers Arabic and English inquiries on WhatsApp +965 2209 1914.

TXT;
}

function sporta_llms_serve(): void {
    $db = sporta_seo_db();
    if ($db === null) sporta_seo_static_file('llms.txt', 'text/plain; charset=utf-8');
    try {
        $load = store_catalogue_load($db);
        $products = array_map(static fn (array $row): array => store_catalogue_product($row, $load), $load['rows']);
        sporta_llms_owner($load['owner']);
    } catch (Throwable $e) {
        error_log('Sporta llms.txt catalogue unavailable: ' . get_class($e));
        sporta_seo_static_file('llms.txt', 'text/plain; charset=utf-8');
    }
    $rules = null;
    try { $rules = store_returns_rules($db); } catch (Throwable $e) { error_log('Sporta llms.txt returns unavailable: ' . get_class($e)); }
    header('Content-Type: text/plain; charset=utf-8');
    // the api folder's .htaccess gives this file the robots.txt tier (an hour fresh) on a 200 / 304; an error stays no-store there
    sporta_seo_send_validated(sporta_llms_document($products, $rules));
}

if (!defined('SPORTA_SEO_TEST')) sporta_llms_serve();
