<?php
// Public sitemap index. Each child carries a <lastmod> taken from CONTENT, not
// from the deploy: the products child from max(products.updated_at), the pages
// child from the newest <lastmod> written inside sitemap-pages.xml. A child
// whose date cannot be established is listed without one rather than guessed.
declare(strict_types=1);
require_once __DIR__ . '/seo-runtime.php';

function sporta_sitemap_index_dates(): array {
    $dates = ['sitemap-pages.xml' => '', 'sitemap-products.xml' => '', 'sitemap-categories.xml' => ''];
    $pages = sporta_seo_public_path('sitemap-pages.xml');
    if ($pages !== null && preg_match_all('#<lastmod>(\d{4}-\d{2}-\d{2})#', (string)file_get_contents($pages), $m)) {
        $dates['sitemap-pages.xml'] = max($m[1]);
    }
    $db = sporta_seo_db();
    if ($db !== null) {
        try {
            if ($db->query("show columns from products like 'updated_at'")->fetch()) {
                $max = $db->query('select max(updated_at) from products where active = 1')->fetchColumn();
                // never a day that has not happened yet (a row with a clock that ran ahead must not publish a future date)
                $day = sporta_seo_lastmod_day(is_string($max) ? $max : null);
                if ($day !== '') $dates['sitemap-products.xml'] = $day;
                // The category pages show the same products, so their child is dated the same way (sitemap-categories.php computes it too).
                if ($day !== '') $dates['sitemap-categories.xml'] = $day;
            }
        } catch (Throwable $e) {
            error_log('Sporta sitemap index database unavailable: ' . get_class($e));
        }
    }
    return $dates;
}

header('Content-Type: application/xml; charset=utf-8');
header('Cache-Control: public, max-age=1800');
$xml = '<?xml version="1.0" encoding="UTF-8"?>' . "\n"
    . '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' . "\n";
foreach (sporta_sitemap_index_dates() as $child => $lastmod) {
    $xml .= "  <sitemap><loc>https://www.sporta.com.kw/{$child}</loc>"
        . ($lastmod !== '' ? "<lastmod>{$lastmod}</lastmod>" : '') . "</sitemap>\n";
}
$xml .= "</sitemapindex>\n";
sporta_seo_send_validated($xml);
