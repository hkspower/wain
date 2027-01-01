<?php
// Render the built SPA shell with metadata that a crawler can read without JS.
// The body and its hashed assets remain the exact release build; only the
// route's initial <head> changes. Database failures leave that shell available.
declare(strict_types=1);
require_once __DIR__ . '/store.php';
require_once __DIR__ . '/seo-runtime.php';

const SPORTA_SEO_ORIGIN = 'https://www.sporta.com.kw';

function sporta_seo_escape(string $value): string {
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE | ENT_HTML5, 'UTF-8');
}

function sporta_seo_text(mixed $value, int $limit): string {
    if (!is_string($value)) return '';
    $value = trim(preg_replace('/\s+/u', ' ', strip_tags($value)) ?? '');
    return mb_substr($value, 0, $limit);
}

function sporta_seo_image(mixed $raw): string {
    // Only same-origin raster images make useful, safe social cards. Product
    // data may carry a data URI or a generated placeholder; neither is a
    // crawler-fetchable image URL.
    $path = store_seo_image_path($raw);
    return SPORTA_SEO_ORIGIN . ($path !== '' ? $path : '/og-image.png');
}

function sporta_seo_defaults(string $path): array {
    $pages = [
        // META-1216 (owner 2026-12-16: "increase sporta metatags at google"): the words a shopper in Kuwait searches (ملابس رياضية الكويت, ملابس جيم
        // رجالي ونسائي, ليقنز, هوديز) in titles and descriptions, and only what the shop already says: delivery within 24 hours for 1 KWD, payment
        // options at checkout, free returns within 2 days (owner 2026-12-12). sporta-features.js META-1216 keeps the same words after the app loads.
        '/' => ['ملابس رياضية في الكويت | تيشرت، بنطلون وملابس تمرين — سبورتا', 'Sportswear in Kuwait | Men\'s & Women\'s Gym Wear — Sporta',
            'تسوق ملابس رياضية وملابس تمرين رجالية ونسائية أونلاين في الكويت: تيشرت رياضي، بنطلون ليقنز، شورت، جاكيتات وهوديز. توصيل خلال ٢٤ ساعة بدينار واحد وإرجاع مجاني خلال يومين.',
            'Shop men\'s and women\'s sportswear and gym wear in Kuwait: leggings, tops and jackets. Delivery in 24 hours for 1 KWD, free returns within 2 days.'],
        '/shop' => ['تسوق ملابس رياضية وملابس تمرين أونلاين في الكويت', 'Shop Sportswear & Gym Wear Online in Kuwait',
            'تسوق كل منتجات سبورتا: ملابس رياضية رجالية ونسائية، تيشرت، بنطلون ليقنز، شورت وجاكيتات تمرين. الأسعار بالدينار الكويتي والتوصيل خلال ٢٤ ساعة بدينار واحد.',
            'Every Sporta product in one place: men\'s and women\'s sportswear, leggings, tops, shorts and jackets. Prices in KWD, delivery in 24 hours for 1 KWD.'],
'/size-guide' => ['دليل المقاسات | سبورتا', 'Size Guide S-5XL | Sporta',
    'دليل مقاسات سبورتا من S إلى 5XL للملابس الرياضية في الكويت. توصيل خلال 24 ساعة بـ 1 د.ك.', 'Sporta size guide for sizes S to 5XL. Sportswear in Kuwait with delivery in 24 hours for 1 KWD.'],
        '/about' => ['من نحن — متجر ملابس رياضية وملابس تمرين أونلاين في الكويت', 'About Us — Online Sportswear Store in Kuwait',
            'سبورتا متجر كويتي للملابس الرياضية أونلاين: تسوق ملابس تمرين رجالية ونسائية، توصيل خلال ٢٤ ساعة بدينار واحد، طرق الدفع تظهر عند إتمام الشراء، وإرجاع مجاني خلال يومين.',
            'Sporta is a Kuwaiti online sportswear store for men\'s and women\'s gym wear. Delivery in 24 hours for 1 KWD and free returns within 2 days.'],
        '/contact' => ['تواصل معنا — خدمة العملاء في الكويت', 'Contact Us — Customer Service in Kuwait',
            'تواصل مع سبورتا عبر واتساب ‎+965 2209 1914 أو البريد cs@sporta.com.kw — نرد بالعربي والإنجليزي.',
            'Contact Sporta on WhatsApp +965 2209 1914 or cs@sporta.com.kw — we answer in Arabic and English.'],
        '/support' => ['كيف نساعدك؟', 'How can we help?',
            'افتح تذكرة للدعم بشأن التوصيل أو الطلب أو المنتجات أو الدفع أو أي استفسار آخر. احتفظ برقم التذكرة وبريدك لمتابعة الردود.',
            'Open a support ticket for delivery, an order, products, payment or anything else. Keep your ticket number and email to follow the conversation.'],
        '/track' => ['تتبع طلبك — التوصيل داخل الكويت', 'Track Your Order — Delivery in Kuwait',
            'أدخل رقم الطلب من رسالة التأكيد لتعرف حالة الدفع والتوصيل لطلبك من سبورتا في الكويت.',
            'Enter the order number from your confirmation to see the payment and delivery status of your Sporta order in Kuwait.'],
        '/returns' => ['الإرجاع والاستبدال — إرجاع مجاني خلال يومين', 'Returns & Exchange — Free Returns Within 2 Days',
            'إرجاع مجاني خلال يومين ونستلم المنتج منك. ابدأ برقم طلب سبورتا ورقم الهاتف المستخدم عند الشراء، وسنعرض المنتجات التي اشتريتها لمراجعة طلبك.',
            'Free returns within 2 days, and we collect the item from you. Start with your Sporta order number and the phone used at checkout to see the items you bought.'],
        '/terms' => ['الشروط والأحكام', 'Terms & conditions',
            'توضّح هذه الشروط آلية الطلب والدفع والتوصيل والإرجاع عند الشراء من سبورتا في الكويت. وبتقديم الطلب فإنك توافق عليها.',
            'How orders, payment, delivery and returns work when you shop with Sporta in Kuwait. Placing an order means you accept these terms.'],
        '/privacy' => ['سياسة الخصوصية', 'Privacy policy',
            'توضّح هذه الصفحة البيانات التي تسجّلها سبورتا عند الشراء أو التواصل معنا، وكيف نستخدمها، وخياراتك بشأنها.',
            'This explains what Sporta records when you shop or contact us, how we use it, and the choices available to you.'],
        // CATALOGUE-1118: the live catalogue page (the page itself is drawn by sporta-catalogue.js; these are what a crawler reads first)
        '/catalogue' => ['كتالوج الملابس الرياضية بالأسعار والمقاسات', 'Sportswear Catalogue with Prices & Sizes',
            'جميع منتجات سبورتا الحالية بأسعار اليوم والمقاسات المتوفرة، مع كتالوج PDF يُنشأ من المتجر مباشرةً عند كل تحميل.',
            'Every current Sporta product with today’s price and the sizes in stock, and a PDF catalogue made from the live shop each time you download it.'],
    ];
    return $pages[$path] ?? ['سبورتا', 'Sporta', 'متجر سبورتا للملابس الرياضية في الكويت.', 'Sporta sportswear store in Kuwait.'];
}

/** CAT-1219 (owner 2026-12-19: "Fix all three"): the shop's category pages /shop/<slug>. The app already draws them (its Shop landing list:
 *  women and men by the product's category, leggings, tops and jackets by the garment word in the product's name, accessories by category),
 *  but the server sent them the home page's head (title, no description, canonical "/"), so Google saw every one as a copy of the home page.
 *  Same slugs and the same matching rules as the app; titles are the app's own, descriptions say only what the shop already says.
 *  @return array<string, array{0:string,1:string,2:string,3:string,4:string,5:string,6:string}> slug => [title ar, title en, desc ar, desc en, crumb ar, crumb en, rule] */
function sporta_seo_landings(): array {
    return [
        'women' => ['ملابس رياضية نسائية في الكويت',
            'Women\'s activewear in Kuwait',
            'تسوّق الملابس الرياضية النسائية من سبورتا في الكويت: ليقنز وتوبات تمرين. الدفع نقدًا عند الاستلام، والتوصيل خلال ٢٤ ساعة بدينار واحد.',
            'Shop women\'s activewear from Sporta in Kuwait: leggings and training tops. Cash on delivery, delivered within 24 hours for 1 KWD.',
            'ملابس رياضية نسائية', 'Women\'s activewear', 'cat:women'],
        'men' => ['ملابس رياضية رجالية في الكويت',
            'Men\'s sportswear in Kuwait',
            'تسوّق ملابس التمرين الرجالية من سبورتا في الكويت. الدفع نقدًا عند الاستلام، والتوصيل خلال ٢٤ ساعة بدينار واحد.',
            'Shop men\'s training wear from Sporta in Kuwait. Cash on delivery, delivered within 24 hours for 1 KWD.',
            'ملابس رياضية رجالية', 'Men\'s sportswear', 'cat:men'],
        'leggings' => ['ليقنز للتمرين في الكويت',
            'Leggings for training in Kuwait',
            'تسوّق ليقنز التمرين من سبورتا في الكويت بألوان متعددة. الدفع نقدًا عند الاستلام، والتوصيل خلال ٢٤ ساعة بدينار واحد.',
            'Shop training leggings from Sporta in Kuwait, in several colours. Cash on delivery, delivered within 24 hours for 1 KWD.',
            'ليقنز', 'Leggings', 'garment:leggings'],
        'tops' => ['توبات تمرين في الكويت',
            'Training tops in Kuwait',
            'تسوّق توبات التمرين والتيشيرتات من سبورتا في الكويت. الدفع نقدًا عند الاستلام، والتوصيل خلال ٢٤ ساعة بدينار واحد.',
            'Shop training tops and t-shirts from Sporta in Kuwait. Cash on delivery, delivered within 24 hours for 1 KWD.',
            'توبات تمرين', 'Training tops', 'garment:tops'],
        'jackets' => ['جاكيتات للتمرين في الكويت',
            'Jackets for training in Kuwait',
            'تسوّق الجاكيتات من سبورتا في الكويت للتمرين والاستخدام اليومي. الدفع نقدًا عند الاستلام، والتوصيل خلال ٢٤ ساعة بدينار واحد.',
            'Shop jackets from Sporta in Kuwait for training and everyday wear. Cash on delivery, delivered within 24 hours for 1 KWD.',
            'جاكيتات', 'Jackets', 'garment:jackets'],
        'accessories' => ['إكسسوارات رياضية للتمرين في الكويت',
            'Gym and sports accessories in Kuwait',
            'تسوّق الحقائب وإكسسوارات الصالة من سبورتا في الكويت. الدفع نقدًا عند الاستلام، والتوصيل خلال ٢٤ ساعة بدينار واحد.',
            'Shop bags and gym accessories from Sporta in Kuwait. Cash on delivery, delivered within 24 hours for 1 KWD.',
            'إكسسوارات رياضية', 'Accessories', 'cat:accessories'],
    ];
}

/** CAT-1219: the garment word of a product's name, read the way the app reads it (jackets, then leggings, then tops), or ''. */
function sporta_seo_garment(array $p): string {
    $en = (string)($p['name_en'] ?? ''); $ar = (string)($p['name_ar'] ?? '');
    $rules = [
        'jackets' => ['~\bjackets?\b~i', '~(?:^|\s)(?:جاكيتات|جاكيت|جاكت|جواكيت)(?=$|\s|[-—–])~u'],
        'leggings' => ['~\bleggings?\b~i', '~(?:^|\s)(?:ليقنز|ليجنز|ليغنز)(?=$|\s|[-—–])~u'],
        'tops' => ['~\b(?:tops?|tanks?|t-?shirts?|tees?)\b~i', '~(?:^|\s)(?:توبات|توب|تيشرت|تيشيرت|تي شيرت|تانك)(?=$|\s|[-—–])~u'],
    ];
    foreach ($rules as $g => [$reEn, $reAr]) if (preg_match($reEn, $en) || preg_match($reAr, $ar)) return $g;
    return '';
}

/** CAT-1219: the live catalogue cut to one category page's products (same order). */
function sporta_seo_landing_catalogue(array $catalogue, string $rule): array {
    [$type, $key] = explode(':', $rule, 2);
    $items = array_values(array_filter((array)($catalogue['products'] ?? []), static fn ($p): bool =>
        is_array($p) && ($type === 'cat' ? (string)($p['category'] ?? '') === $key : sporta_seo_garment($p) === $key)));
    $catalogue['products'] = $items;
    $catalogue['count'] = count($items);
    return $catalogue;
}

function sporta_seo_route(string $uri): array {
    $path = parse_url($uri, PHP_URL_PATH);
    if (!is_string($path)) $path = '/';
    if ($path !== '/') $path = rtrim($path, '/');
    if ($path === '/exchange') $path = '/returns';
    if (in_array($path, ['/', '/shop', '/size-guide', '/about', '/contact', '/support', '/track', '/returns', '/terms', '/privacy', '/catalogue'], true)) {
        return ['kind' => 'page', 'path' => $path, 'slug' => null, 'status' => 200];
    }
    // CAT-1219: the six category pages the app has (an unknown /shop/<word> stays a 404, as the app's own not-found page)
    if (preg_match('~^/shop/([a-z]+)$~D', $path, $match) && isset(sporta_seo_landings()[$match[1]])) {
        return ['kind' => 'category', 'path' => $path, 'slug' => $match[1], 'status' => 200];
    }
    if (preg_match('~^/product/([A-Za-z0-9][A-Za-z0-9_-]{0,79})$~D', $path, $match)) {
        return ['kind' => 'product', 'path' => $path, 'slug' => $match[1], 'status' => 200];
    }
    if (in_array($path, ['/cart', '/checkout', '/account', '/wishlist', '/payment/result', '/review'], true)
        || preg_match('~^/(?:backends(?:/.*)?|invoice/[A-Za-z0-9]{1,30})$~D', $path)) {
        return ['kind' => 'private', 'path' => $path, 'slug' => null, 'status' => 200];
    }
    return ['kind' => 'missing', 'path' => $path, 'slug' => null, 'status' => 404];
}

function sporta_seo_track_identified(string $uri): bool {
    $query = parse_url($uri, PHP_URL_QUERY);
    if (!is_string($query)) return false;
    $params = [];
    parse_str($query, $params);
    foreach (array_keys($params) as $key) {
        if (strcasecmp((string)$key, 'trackid') === 0) return true;
    }
    return false;
}

function sporta_seo_saved(array $overrides, string $field): string {
    // Admin copy is plain text, including literal angle brackets if an owner
    // types them. Keep it identical to React's savedText(); escape at output.
    $value = $overrides[$field] ?? '';
    if (!is_string($value)) return '';
    return trim(mb_substr($value, 0, str_starts_with($field, 'description') ? 320 : 120));
}

function sporta_seo_meta(array $route, string $lang, array $payload, ?array $product, ?array $catalogue = null): array {
    $path = $route['path'];
    $kind = $route['kind'];
    $defaults = sporta_seo_defaults($path);
    if ($kind === 'category') $defaults = array_slice(sporta_seo_landings()[$route['slug']], 0, 4);   // CAT-1219
    $override = [];
    if ($kind === 'page' || $kind === 'category') {
        $pages = (array)($payload['pages'] ?? []);
        $override = (array)($pages[$path] ?? []);
    }
    if ($kind === 'product') {
        $products = (array)($payload['products'] ?? []);
        $override = (array)($products[$route['slug']] ?? []);
    }
    $isArabic = $lang === 'ar';
    $title = $defaults[$isArabic ? 0 : 1];
    if (($kind === 'page' && $path !== '/') || $kind === 'category') $title .= $isArabic ? ' — سبورتا' : ' — Sporta';
    $description = $defaults[$isArabic ? 2 : 3];
    $image = sporta_seo_image($override['image'] ?? '');

    if ($kind === 'product' && $product !== null) {
        $name = sporta_seo_text($product[$isArabic ? 'name_ar' : 'name_en'] ?? '', 160);
        $title = ($name !== '' ? $name : ($isArabic ? 'منتج' : 'Product')) . ($isArabic ? ' | سبورتا الكويت' : ' | Sporta Kuwait');   // META-1216
        $description = sporta_seo_text($product[$isArabic ? 'desc_ar' : 'desc_en'] ?? '', 320);
        // 2026-12-03: a short product text (the shop's own one-line descriptions are often under 60 characters) is
        // completed with the product's name and price, both from the database. Nothing is invented.
        $priceText = isset($product['price']) && is_numeric($product['price']) && (float)$product['price'] > 0
            ? number_format((float)$product['price'], 3, '.', '') : '';
        if ($description === '') $description = $isArabic
            ? 'تسوّق هذا المنتج من سبورتا في الكويت. اطّلع على المقاسات والسعر وخيارات التوصيل.'
            : 'Shop this product at Sporta Kuwait. View sizes, price and delivery choices.';
        if (mb_strlen($description) < 60 && $name !== '') {
            $description = $isArabic
                ? rtrim($description, ' .') . '. تسوّق ' . $name . ' من سبورتا في الكويت' . ($priceText !== '' ? ' بسعر ' . $priceText . ' د.ك' : '') . '، واطّلع على المقاسات وخيارات التوصيل.'
                : rtrim($description, ' .') . '. Shop ' . $name . ' at Sporta Kuwait' . ($priceText !== '' ? ' for ' . $priceText . ' KWD' : '') . '. View sizes and delivery choices.';
            $description = sporta_seo_text($description, 320);
        }
        if (empty($override['image'])) $image = sporta_seo_image($product['image'] ?? '');
    }
    // /catalogue: the owner's own title and intro (settings.catalogue) are the page's wording, so a crawler that runs no script reads them too.
    // The SEO screen's override below still outranks them.
    if ($kind === 'page' && $path === '/catalogue' && $catalogue !== null) {
        $own = sporta_seo_text($catalogue['settings']['title_' . ($isArabic ? 'ar' : 'en')] ?? '', 120);
        if ($own !== '') $title = $own . ($isArabic ? ' — سبورتا' : ' — Sporta');
        $intro = sporta_seo_text($catalogue['settings']['intro_' . ($isArabic ? 'ar' : 'en')] ?? '', 320);
        if ($intro !== '') $description = $intro;
    }
    $title = sporta_seo_saved($override, $isArabic ? 'title_ar' : 'title_en') ?: $title;
    $description = sporta_seo_saved($override, $isArabic ? 'description_ar' : 'description_en') ?: $description;
    if ($kind === 'private') {
        $title = ($isArabic ? 'حسابك وطلباتك' : 'Your Account & Orders') . ($isArabic ? ' — سبورتا' : ' — Sporta');
        $description = $isArabic ? 'إدارة طلبك لدى سبورتا.' : 'Manage your Sporta order.';
    }
    if ($kind === 'missing') {
        $title = ($isArabic ? 'الصفحة غير موجودة' : 'Page Not Found') . ($isArabic ? ' — سبورتا' : ' — Sporta');
        $description = $isArabic ? 'لم نتمكن من العثور على هذه الصفحة.' : 'We could not find this page.';
    }
    $base = SPORTA_SEO_ORIGIN . $path;
    return [
        'title' => $title, 'description' => $description, 'image' => $image,
        'canonical' => $base . ($lang === 'en' ? '?lang=en' : ''),
        'ar' => $base, 'en' => $base . '?lang=en', 'type' => $kind === 'product' ? 'product' : 'website',
        // CAT-1219: a category page is indexed while it lists a product (or while the catalogue could not be read: an outage is no reason to drop it)
        'indexable' => $kind === 'page' || ($kind === 'product' && $product !== null) || ($kind === 'category' && ($catalogue === null || !empty($catalogue['products']))),
        'locale' => $isArabic ? 'ar_KW' : 'en_KW',
        'localeAlternate' => $isArabic ? 'en_KW' : 'ar_KW',
    ];
}

/** SEO-1202: the Product JSON-LD a crawler reads before any script runs (WhatsApp, Facebook and X previews, Bing, AI crawlers; Google renders the
 *  page and reads the app's own block, which sporta-features.js JSONLD-1202 holds to the same rules). Every claim comes from the shop's own data
 *  (store_catalogue_product_page) and is LEFT OUT when the shop does not know it:
 *    image   the photos of the product that exist (main first, at most 10), after the owner's own share image for it when one is set; never the
 *            generic share card;
 *    brand   the active brand the product is tagged with, in the page's language (the other language when that name is empty); none without a
 *            tag: the shop is the seller, not the maker (BRAND-1118);
 *    offers  the price checkout charges (KWD, 3 decimals; the sale price while a sale runs), new condition; InStock while a size is in stock,
 *            OutOfStock when every size is sold out, nothing when the product has no size rows; priceValidUntil = the sale's last day in Kuwait
 *            while a sale with an end date runs; the owner's return window while returns are switched on (no policy while they are off or the
 *            rules could not be read: no claim rather than a wrong one).
 *  @return array<string, mixed> */
function sporta_seo_product_schema(array $product, array $meta, string $lang): array {
    $ar = $lang === 'ar';
    $name = sporta_seo_text($product[$ar ? 'name_ar' : 'name_en'] ?? '', 160);
    if ($name === '') $name = sporta_seo_text($product[$ar ? 'name_en' : 'name_ar'] ?? '', 160);
    $schema = ['@context' => 'https://schema.org', '@type' => 'Product', 'name' => $name, 'description' => $meta['description'], 'url' => $meta['canonical']];
    $images = [];
    if ($meta['image'] !== SPORTA_SEO_ORIGIN . '/og-image.png') $images[] = $meta['image'];
    foreach ((array)($product['images'] ?? []) as $path) {
        $clean = store_seo_image_path($path);
        if ($clean !== '') $images[] = SPORTA_SEO_ORIGIN . $clean;
    }
    $images = array_slice(array_values(array_unique($images)), 0, 10);
    if ($images !== []) $schema['image'] = count($images) === 1 ? $images[0] : $images;
    $brand = sporta_seo_text($product[$ar ? 'brand_name_ar' : 'brand_name_en'] ?? '', 120);
    if ($brand === '') $brand = sporta_seo_text($product[$ar ? 'brand_name_en' : 'brand_name_ar'] ?? '', 120);
    if ($brand !== '') $schema['brand'] = ['@type' => 'Brand', 'name' => $brand];
    // SHIP-1219: the shop's own product code is the product's slug (the same value orders keep as its SKU, already public in its link)
    $sku = (string)($product['slug'] ?? '');
    if (preg_match('~^[A-Za-z0-9._-]{1,120}$~D', $sku)) $schema['sku'] = $sku;
    if (is_numeric($product['price'] ?? null) && (float)$product['price'] > 0) {
        $offer = ['@type' => 'Offer', 'priceCurrency' => 'KWD', 'price' => number_format((float)$product['price'], 3, '.', ''),
            'url' => $meta['canonical'], 'itemCondition' => 'https://schema.org/NewCondition'];
        if (!empty($product['stock_known'])) {
            $offer['availability'] = !empty($product['in_stock']) ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock';
        }
        // The sale ends at a UTC instant; its last valid moment, read in Kuwait (UTC+3, no daylight saving), is the last day of the sale price.
        $end = $product['sale_ends_at'] ?? null;
        $ts = is_string($end) && preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/D', $end) ? strtotime($end . ' UTC') : false;
        if (is_int($ts) && $ts > 0) $offer['priceValidUntil'] = gmdate('Y-m-d', $ts - 1 + 3 * 3600);
        $rules = $product['returns'] ?? null;
        if (is_array($rules) && ($rules['allow_return'] ?? false) === true && is_int($rules['window_days'] ?? null) && $rules['window_days'] >= 1) {
            $offer['hasMerchantReturnPolicy'] = ['@type' => 'MerchantReturnPolicy', 'applicableCountry' => 'KW',
                'returnPolicyCategory' => 'https://schema.org/MerchantReturnFiniteReturnWindow', 'merchantReturnDays' => $rules['window_days'],
            // RETURNS-1212 (owner 2026-12-12: free returns, 2 days, Sporta collects): ReturnByMail is Google's closest value to a collection
            'returnFees' => 'https://schema.org/FreeReturn', 'returnMethod' => 'https://schema.org/ReturnByMail'];
        }
        $ship = sporta_seo_shipping_details($product['shipping'] ?? null, (float)$product['price']);   // SHIP-1219
        if ($ship !== null) $offer['shippingDetails'] = $ship;
        $schema['offers'] = $offer;
    }
    return $schema;
}

/** SHIP-1219 (owner 19 Dec: "Add them"): the shipping claim Google's merchant listings ask for, from the owner's own Shipping settings
 *  (/backends -> Shipping, store_shipping_public, the same document api.php?r=shipping serves): one rate for Kuwait while every open area
 *  charges the same fee (an area with its own fee would make one country-wide rate wrong for someone, so then NO claim), and 0 when this
 *  product alone reaches the free-delivery threshold. No delivery time: the settings keep it as free text per area, which cannot be turned
 *  into days without guessing. sporta-features.js SHIP-1219 writes the same claim into the app's block, the one Google renders.
 *  @return array<string, mixed>|null */
function sporta_seo_shipping_details(mixed $ship, float $price): ?array {
    if (!is_array($ship) || !is_array($ship['zones'] ?? null) || $price <= 0) return null;
    $fee = null;
    foreach ($ship['zones'] as $z) {
        if (!is_array($z) || ($z['enabled'] ?? false) !== true) continue;
        if (!is_int($z['fee_fils'] ?? null) || $z['fee_fils'] < 0) return null;
        if ($fee !== null && $fee !== $z['fee_fils']) return null;
        $fee = $z['fee_fils'];
    }
    if ($fee === null) return null;
    $free = is_int($ship['free_over_fils'] ?? null) ? $ship['free_over_fils'] : 0;
    if ($free > 0 && (int)round($price * 1000) >= $free) $fee = 0;
    return ['@type' => 'OfferShippingDetails',
        'shippingRate' => ['@type' => 'MonetaryAmount', 'value' => number_format($fee / 1000, 3, '.', ''), 'currency' => 'KWD'],
        'shippingDestination' => ['@type' => 'DefinedRegion', 'addressCountry' => 'KW']];
}

// The shop's Organization block for the HOME page (SEO 1212, owner: "add all social media accounts and fav icon as seo"): the name, the address, the
// logo, the telephone and e-mail the owner saved in Site content, and sameAs = every social account saved there. The logo is the owner's favicon
// (the 192 px picture from /backends -> SEO) when one is set, else the shop's logo.png. Only links the store itself writes are kept: a social
// value that is not one of the four network address shapes is dropped rather than printed, so a stale or hand-edited value cannot reach a crawler.
const SPORTA_SEO_SOCIAL_RE = [
    'instagram' => '~^https://www\.instagram\.com/[A-Za-z0-9._]{1,30}$~D',
    'tiktok'    => '~^https://www\.tiktok\.com/@[A-Za-z0-9._]{2,24}$~D',
    'snapchat'  => '~^https://www\.snapchat\.com/add/[A-Za-z0-9._\-]{3,15}$~D',
    'x'         => '~^https://x\.com/[A-Za-z0-9_]{1,15}$~D',
];
function sporta_seo_organization(array $contact, ?array $icon): array {
    $logo = $icon !== null && isset($icon['urls']['192'])
        ? SPORTA_SEO_ORIGIN . (string)$icon['urls']['192']
        : SPORTA_SEO_ORIGIN . '/logo.png';
    $org = [
        '@context' => 'https://schema.org',
        '@type' => 'Organization',
        'name' => 'Sporta',
        'alternateName' => 'سبورتا',
        'url' => SPORTA_SEO_ORIGIN . '/',
        'logo' => $logo,
    ];
    $phone = preg_replace('/[\s\-().]/', '', (string)($contact['phone'] ?? '')) ?? '';
    if (preg_match('/^\+?[0-9]{6,15}$/D', $phone)) $org['telephone'] = $phone;
    $email = trim((string)($contact['email'] ?? ''));
    if ($email !== '' && strlen($email) <= 120 && filter_var($email, FILTER_VALIDATE_EMAIL) !== false) $org['email'] = $email;
    $same = [];
    foreach (SPORTA_SEO_SOCIAL_RE as $network => $re) {
        $url = trim((string)($contact[$network] ?? ''));
        if ($url !== '' && preg_match($re, $url)) $same[] = $url;
    }
    if ($same !== []) $org['sameAs'] = $same;
    return $org;
}

/** META-1216: the BreadcrumbList a search result shows as the page's path (Sporta › Shop › product). The page names are the shop's own menu
 *  words and the product name comes from the database. Nothing for the home page, a private or missing page, or a page that is not indexed. */
function sporta_seo_breadcrumb(array $route, array $meta, string $lang, ?array $product = null): ?array {
    if (empty($meta['indexable']) || !in_array($route['kind'] ?? '', ['page', 'product', 'category'], true)) return null;
    $path = (string)($route['path'] ?? '/');
    if ($path === '/') return null;
    $ar = $lang === 'ar';
    $names = [
        '/shop' => ['المتجر', 'Shop'], '/about' => ['من نحن', 'About us'], '/contact' => ['تواصل معنا', 'Contact us'],
        '/support' => ['الدعم', 'Support'], '/track' => ['تتبع الطلب', 'Track order'], '/returns' => ['الإرجاع والاستبدال', 'Returns & exchange'],
        '/terms' => ['الشروط والأحكام', 'Terms & conditions'], '/privacy' => ['سياسة الخصوصية', 'Privacy policy'], '/catalogue' => ['الكتالوج', 'Catalogue'],
    ];
    $url = static fn(string $p): string => SPORTA_SEO_ORIGIN . $p . ($ar ? '' : '?lang=en');
    $items = [[$ar ? 'الرئيسية' : 'Home', $url('/')]];
    if ($route['kind'] === 'product') {
        if ($product === null) return null;
        $name = sporta_seo_text($product[$ar ? 'name_ar' : 'name_en'] ?? '', 160);
        if ($name === '') return null;
        $items[] = [$names['/shop'][$ar ? 0 : 1], $url('/shop')];
        $items[] = [$name, (string)$meta['canonical']];
    } elseif ($route['kind'] === 'category') {   // CAT-1219: Sporta › Shop › the category, as the app's own breadcrumb
        $l = sporta_seo_landings()[$route['slug']] ?? null;
        if ($l === null) return null;
        $items[] = [$names['/shop'][$ar ? 0 : 1], $url('/shop')];
        $items[] = [$l[$ar ? 4 : 5], (string)$meta['canonical']];
    } else {
        if (!isset($names[$path])) return null;
        $items[] = [$names[$path][$ar ? 0 : 1], (string)$meta['canonical']];
    }
    $list = [];
    foreach ($items as $i => $it) $list[] = ['@type' => 'ListItem', 'position' => $i + 1, 'name' => $it[0], 'item' => $it[1]];
    return ['@context' => 'https://schema.org', '@type' => 'BreadcrumbList', 'itemListElement' => $list];
}
/** KW-1216 (owner 2026-12-16: "make this key tags seo ملابس رياضه بنطلون تيشرت تمرين الكويت تسوق"): the keywords tag, in the page's
 * language. It replaces the shell's fixed tag (which also named KNET and a brand the shop does not list). Google does not rank on this tag;
 * the same words are in the Arabic titles and descriptions (sporta_seo_defaults), which it does read. Leggings stand for بنطلون. */
function sporta_seo_keywords(string $lang): string {
    if ($lang === 'ar') {
        return 'ملابس رياضية, ملابس رياضه, ملابس رياضية الكويت, ملابس تمرين, ملابس جيم, ملابس رياضية رجالية, ملابس رياضية نسائية, '
            . 'تيشرت, تيشرت رياضي, بنطلون, بنطلون رياضي, بنطلون ليقنز, ليقنز, شورت رياضي, جاكيت رياضي, هوديز, رياضه, تمرين, '
            . 'تسوق, تسوق ملابس رياضية, تسوق اونلاين الكويت, الكويت, سبورتا, Sporta';
    }
    return 'Sporta, sportswear Kuwait, sports clothes Kuwait, training clothes, workout clothes, gym wear Kuwait, activewear Kuwait, '
        . 't-shirt, sports t-shirt, sports pants, leggings, shorts, sports jacket, hoodies, shop sportswear online Kuwait, Kuwait, سبورتا';
}
function sporta_seo_render(string $html, array $meta, string $lang, ?array $payload, ?array $product = null, ?array $icon = null, ?array $catalogue = null, ?array $organization = null, ?array $breadcrumb = null): string {
    // The built shell still contains home metadata. Remove only SEO tags so
    // crawlers never have to guess which duplicate title/canonical wins.
    $html = preg_replace('~<title\b[^>]*>.*?</title\s*>~is', '', $html, 1) ?? $html;
    $html = preg_replace_callback('~<meta\b[^>]*>~is', static function (array $match): string {
        if (preg_match('~\b(?:name|property)\s*=\s*["\'](description|keywords|robots|twitter:[^"\']+|og:[^"\']+)["\']~i', $match[0])) return '';
        return $match[0];
    }, $html) ?? $html;
    $html = preg_replace_callback('~<link\b[^>]*>~is', static function (array $match) use ($icon): string {
        if (preg_match('~\brel\s*=\s*["\']canonical["\']~i', $match[0])) return '';
        // the owner's favicon (site-icon.php) replaces the shell's own icon links, and only then
        if ($icon !== null && preg_match('~\brel\s*=\s*["\'](?:icon|shortcut icon|apple-touch-icon)["\']~i', $match[0])) return '';
        if (preg_match('~\brel\s*=\s*["\']alternate["\']~i', $match[0])
            && preg_match('~\bhreflang\s*=~i', $match[0])) return '';
        return $match[0];
    }, $html) ?? $html;
    $html = preg_replace('~<html\b[^>]*>~i', '<html lang="' . $lang . '" dir="' . ($lang === 'ar' ? 'rtl' : 'ltr') . '">', $html, 1) ?? $html;

    $esc = 'sporta_seo_escape';
    $robots = $meta['indexable']
        ? 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
        : 'noindex, follow';
    $tags = [
        '<title>' . $esc($meta['title']) . '</title>',
        '<meta name="description" content="' . $esc($meta['description']) . '">',
        '<meta name="keywords" content="' . $esc(sporta_seo_keywords($lang)) . '">',   // KW-1216
        '<meta name="robots" content="' . $robots . '">',
        // Google Search Console ownership (owner, 2026-11-19): on every page this renderer serves, the home page included.
        '<meta name="google-site-verification" content="GtTy-oE9D8wJ-8O9YuK7VPvnHfV2cdDy1myMFAptl14" />',
        '<meta property="og:type" content="' . $meta['type'] . '">',
        '<meta property="og:site_name" content="Sporta">',
        '<meta property="og:title" content="' . $esc($meta['title']) . '">',
        '<meta property="og:description" content="' . $esc($meta['description']) . '">',
        '<meta property="og:url" content="' . $esc($meta['canonical']) . '">',
        '<meta property="og:image" content="' . $esc($meta['image']) . '">',
        '<meta property="og:image:alt" content="' . $esc($meta['title']) . '">',
        '<meta property="og:locale" content="' . $meta['locale'] . '">',
        '<meta property="og:locale:alternate" content="' . $meta['localeAlternate'] . '">',
        '<meta name="twitter:card" content="summary_large_image">',
        '<meta name="twitter:title" content="' . $esc($meta['title']) . '">',
        '<meta name="twitter:description" content="' . $esc($meta['description']) . '">',
        '<meta name="twitter:image" content="' . $esc($meta['image']) . '">',
        '<meta name="twitter:image:alt" content="' . $esc($meta['title']) . '">',
    ];
    if ($icon !== null) {
        $tags[] = '<link rel="icon" type="image/png" sizes="32x32" href="' . $esc($icon['urls']['32']) . '">';
        $tags[] = '<link rel="icon" type="image/png" sizes="192x192" href="' . $esc($icon['urls']['192']) . '">';
        $tags[] = '<link rel="apple-touch-icon" sizes="180x180" href="' . $esc($icon['urls']['180']) . '">';
    }
    if ($meta['indexable']) {
        $tags[] = '<link rel="canonical" href="' . $esc($meta['canonical']) . '">';
        foreach (['ar' => $meta['ar'], 'en' => $meta['en'], 'x-default' => $meta['ar']] as $code => $url) {
            $tags[] = '<link rel="alternate" hreflang="' . $code . '" href="' . $esc($url) . '">';
        }
    }
    $jsonFlags = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
        | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_INVALID_UTF8_SUBSTITUTE;
    if ($payload !== null) {
        $tags[] = '<script type="application/json" id="sporta-seo-data">'
            . json_encode($payload, $jsonFlags) . '</script>';
    }
    if ($product !== null) {
        $tags[] = '<script type="application/ld+json" data-sporta-ssr-product="true">'
            . json_encode(sporta_seo_product_schema($product, $meta, $lang), $jsonFlags) . '</script>';
    }
    // /catalogue: CollectionPage + ItemList of the same products and order as ?r=catalogue (store_catalogue_jsonld; nothing when the shop lists none)
    if ($catalogue !== null) {
        $ld = store_catalogue_jsonld($catalogue, $lang, $meta['title'], $meta['description']);
        if ($ld !== null) $ld['url'] = $meta['canonical'];   // CAT-1219: /catalogue or the category page itself
        if ($ld !== null && $meta['indexable']) $tags[] = '<script type="application/ld+json" data-sporta-ssr-catalogue="true">' . json_encode($ld, $jsonFlags) . '</script>';
    }
    // SEO 1212: the home page declares the business (name, address, logo, telephone, e-mail and sameAs), read before any script runs.
    if ($organization !== null && $meta['indexable']) {
        $tags[] = '<script type="application/ld+json" data-sporta-ssr-organization="true">' . json_encode($organization, $jsonFlags) . '</script>';
    }
    // META-1216: the BreadcrumbList (sporta_seo_breadcrumb). sporta-features.js META-1216 takes it out when the shopper opens another page.
    if ($breadcrumb !== null && $meta['indexable']) {
        $tags[] = '<script type="application/ld+json" data-sporta-ssr-breadcrumb="true" data-path="' . $esc((string)(parse_url((string)$meta['canonical'], PHP_URL_PATH) ?: '/')) . '">' . json_encode($breadcrumb, $jsonFlags) . '</script>';
    }
    $html = str_replace('</head>', implode("\n    ", $tags) . "\n  </head>", $html);
    // THE PAGE HEADING (2026-12-03, owner: "fix google index issues", answer "yes h1"): the app draws each page's heading after
    // JavaScript runs, so the HTML the server sends had no <h1> on any page and a crawler that does not run scripts saw none.
    // A visually hidden <h1> with the page's own title (in the page's language, already used for <title>) goes at the start of
    // the app root. The app replaces the root's contents when it loads, so the heading is only there before that, and it is
    // not drawn (sporta-shadows.css, .sporta-ssr-h1). It carries the same words as <title>, so it is not hidden text.
    $heading = trim((string) preg_replace('/\s*(?:[—–-]|\|)\s*(?:Sporta Kuwait|سبورتا الكويت|Sporta|سبورتا)\s*$/u', '', (string) $meta['title']));
    if ($heading !== '' && preg_match('~<div id="root"[^>]*>~i', $html)) {
        // preg_replace_callback, not a replacement string: a "$1" or "\2" in a product name would be read as a back-reference.
        $h1 = '<h1 class="sporta-ssr-h1">' . $esc($heading) . '</h1>';
        $html = preg_replace_callback('~(<div id="root"[^>]*>)~i', static fn (array $m): string => $m[1] . $h1, $html, 1) ?? $html;
    }
    return $html;
}

function sporta_seo_serve(): void {
    $file = sporta_seo_public_path('index.html');
    if ($file === null) { http_response_code(503); header('Cache-Control: no-store'); return; }
    $html = file_get_contents($file);
    if ($html === false) { http_response_code(503); header('Cache-Control: no-store'); return; }
    $route = sporta_seo_route((string)($_SERVER['REQUEST_URI'] ?? '/'));
    $lang = ($_GET['lang'] ?? '') === 'en' ? 'en' : 'ar';
    $payload = null;
    $product = null;
    // Every known shell embeds the same sanitized overrides so a subsequent
    // client-side navigation can reuse them. Missing URLs need no catalogue.
    $db = $route['kind'] !== 'missing' ? sporta_seo_db() : null;
    if ($db !== null && $route['kind'] === 'product') {
        try {
            // SEO-1202: the catalogue's own reading of the product (catalogue.php): the listing rule (no name, price, SKU or photo = no page: the crawler
            // gets the same 404 the app shows), the price checkout charges (the sale price while a sale runs), the photos that exist, the sizes' stock
            // state and the brand. The page head's og:image and the Product JSON-LD below say what this says, and nothing it does not know.
            $product = store_catalogue_product_page($db, $route['slug']);
            if ($product === null) {
                // REDIRECT-1219: two products that never had a photo move to the shop (owner's pick, 19 Dec), so Google stops reporting them as 404.
                // Only while they are not listable: once one is completed in the admin, its own page is served again.
                if (in_array($route['slug'], ['flash-shorts-red', 'cheetahs-rugby-t-shirt'], true)) {
                    header('Location: ' . SPORTA_SEO_ORIGIN . '/shop' . ($lang === 'en' ? '?lang=en' : ''), true, 301);
                    header('Cache-Control: no-cache, must-revalidate');
                    return;
                }
                $route['kind'] = 'missing';
                $route['status'] = 404;
            }
        } catch (Throwable $e) {
            error_log('Sporta SEO product unavailable: ' . get_class($e));
            $db = null;
            $product = null;
        }
        // The owner's return rules (settings.returns_policy, the same read /returns and the order lookup use). A failed read costs the JSON-LD its
        // return policy, never the page: no policy is claimed rather than a wrong one.
        if ($product !== null && $db !== null) {
            try { $product['returns'] = store_returns_rules($db); } catch (Throwable $e) { error_log('Sporta SEO returns unavailable: ' . get_class($e)); }
            try { $product['shipping'] = store_shipping_public($db); } catch (Throwable $e) { error_log('Sporta SEO shipping unavailable: ' . get_class($e)); }   // SHIP-1219
        }
    }
    if ($db !== null && $route['kind'] !== 'missing') {
        try {
            $payload = store_seo_public($db);
        } catch (Throwable $e) {
            // Missing/corrupt SEO settings must not hide a valid product.
            error_log('Sporta SEO overrides unavailable: ' . get_class($e));
        }
    }
    // The favicon the owner picked in the SEO screen (settings rows); null leaves the shell's own icon links alone. A failed read never costs the page.
    $icon = null;
    if ($db !== null && $route['kind'] !== 'missing') {
        try { $icon = store_site_icon_urls($db); } catch (Throwable $e) { error_log('Sporta site icon unavailable: ' . get_class($e)); }
    }
    // The live catalogue behind /catalogue (catalogue.php), only for that path; a failed read costs the head its JSON-LD, never the page.
    $catalogue = null;
    if ($db !== null && $route['kind'] === 'page' && $route['path'] === '/catalogue') {
        try { $catalogue = store_catalogue_build($db); } catch (Throwable $e) { error_log('Sporta catalogue unavailable: ' . get_class($e)); }
    }
    // CAT-1219: a category page's own products (its list in the head, and whether it is indexed); a failed read leaves it indexable with no list.
    if ($db !== null && $route['kind'] === 'category') {
        try { $catalogue = sporta_seo_landing_catalogue(store_catalogue_build($db), sporta_seo_landings()[$route['slug']][6]); }
        catch (Throwable $e) { error_log('Sporta category catalogue unavailable: ' . get_class($e)); $catalogue = null; }
    }
    $meta = sporta_seo_meta($route, $lang, $payload ?? [], $product, $catalogue);
    // The track page is a one-field page with nothing to rank: noindex for every address, with or without a tracking id
    // (was only noindex when the link carried an id; a bare /track was indexable). The React page says the same.
    if ($route['path'] === '/track') {
        $meta['indexable'] = false;
    }
    // A temporary database outage is not evidence a product disappeared.
    // Serve the shell for shoppers, but ask crawlers to retry the URL rather
    // than deindexing it on an invented noindex/404 response.
    $productUnavailable = $db === null && $route['kind'] === 'product';
    if ($productUnavailable) {
        $meta['indexable'] = true;
        header('Retry-After: 300');
    }
    http_response_code($productUnavailable ? 503 : $route['status']);
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: ' . ($productUnavailable ? 'no-store' : 'no-cache, must-revalidate'));
    if (!$meta['indexable']) header('X-Robots-Tag: noindex, follow');
    // SEO 1212: the home page's Organization block. The saved contact (Site content) and the owner's favicon; a failed read costs the block, never the page.
    $organization = null;
    if ($db !== null && $route['kind'] === 'page' && $route['path'] === '/') {
        try { $organization = sporta_seo_organization(store_site_content($db)['contact'] ?? [], $icon); } catch (Throwable $e) { error_log('Sporta organization unavailable: ' . get_class($e)); }
    }
    // META-1216: the page's breadcrumb; a failure costs the block, never the page.
    $breadcrumb = null;
    try { $breadcrumb = sporta_seo_breadcrumb($route, $meta, $lang, $product); } catch (Throwable $e) { error_log('Sporta breadcrumb unavailable: ' . get_class($e)); }
    $body = sporta_seo_render($html, $meta, $lang, $payload, $product, $icon, $catalogue, $organization, $breadcrumb);
    // A validator, so "no-cache" costs a 304 instead of the whole page. The
    // hash is of the exact bytes, so any change to the shell, the SEO text or
    // a product's price is a new ETag. mod_deflate/mod_brotli append -gzip/-br
    // to the header on the way out and browsers echo that back, so strip it
    // (and a weak W/ prefix) before comparing.
    if (http_response_code() === 200) {
        $etag = '"' . substr(hash('sha256', $body), 0, 32) . '"';
        header('ETag: ' . $etag);
        foreach (explode(',', (string)($_SERVER['HTTP_IF_NONE_MATCH'] ?? '')) as $tag) {
            $tag = preg_replace('~^W/~', '', trim($tag));
            $tag = preg_replace('~-(gzip|br)"$~', '"', (string)$tag);
            if ($tag === $etag || $tag === '*') { http_response_code(304); return; }
        }
    }
    echo $body;
}

if (!defined('SPORTA_SEO_TEST')) sporta_seo_serve();
